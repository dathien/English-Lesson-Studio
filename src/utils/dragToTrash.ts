export const SLIDE_DRAG_MIME = 'application/x-els-slide-id';
export const SLIDE_DRAG_PREFIX = 'els-slide:';

export interface DeleteByIdResult<T> {
  deleted: boolean;
  reason?: 'not_found' | 'min_items_required';
  removedItem?: T;
  removedIndex?: number;
  nextItems: T[];
  nextSelectedIndex: number;
}

/**
 * Encodes a draggable slide ID into DataTransfer using both a custom MIME type
 * and a prefixed text/plain fallback so cross-browser drag/drop works reliably
 * without confusing external text drops with slide drags.
 */
export function writeSlideDragData(dataTransfer: DataTransfer | null, slideId: string): void {
  if (!dataTransfer) return;
  try {
    dataTransfer.effectAllowed = 'move';
    dataTransfer.setData(SLIDE_DRAG_MIME, slideId);
    dataTransfer.setData('text/plain', `${SLIDE_DRAG_PREFIX}${slideId}`);
  } catch {
    // Fallback state handles environments where DataTransfer is restricted
  }
}

/**
 * Checks whether a DragEvent belongs to an internal Slide drag (not an external file or arbitrary text).
 */
export function isSlideDragEvent(
  dataTransfer: DataTransfer | null | undefined,
  fallbackDraggingId: string | null,
): boolean {
  if (fallbackDraggingId) return true;
  if (!dataTransfer) return false;
  if (dataTransfer.types && Array.from(dataTransfer.types).includes(SLIDE_DRAG_MIME)) {
    return true;
  }
  return false;
}

/**
 * Extracts the dragged slide ID from DataTransfer with fallback to React ref/state.
 */
export function readSlideDragId(
  dataTransfer: DataTransfer | null | undefined,
  fallbackDraggingId: string | null,
): string | null {
  if (dataTransfer) {
    try {
      const custom = dataTransfer.getData(SLIDE_DRAG_MIME);
      if (custom) return custom;
      const plain = dataTransfer.getData('text/plain');
      if (plain && plain.startsWith(SLIDE_DRAG_PREFIX)) {
        return plain.slice(SLIDE_DRAG_PREFIX.length);
      }
    } catch {
      // Ignore DataTransfer read errors and fall back to tracked ID
    }
  }
  return fallbackDraggingId;
}

/**
 * Pure, shared deletion helper used by BOTH Drag-to-Trash and Delete Button clicks.
 * Validates existence, enforces minRemaining, removes only the target ID, and computes
 * the safe next selected index (first, middle, or last item deletion).
 */
export function deleteListItemById<T extends {id: string}>(
  items: T[],
  targetId: string,
  currentSelectedIndex: number,
  minRemaining = 1,
): DeleteByIdResult<T> {
  const idx = items.findIndex((item) => item.id === targetId);
  if (idx === -1) {
    return {
      deleted: false,
      reason: 'not_found',
      nextItems: items,
      nextSelectedIndex: Math.max(0, Math.min(currentSelectedIndex, Math.max(0, items.length - 1))),
    };
  }

  if (items.length <= minRemaining) {
    return {
      deleted: false,
      reason: 'min_items_required',
      nextItems: items,
      nextSelectedIndex: currentSelectedIndex,
    };
  }

  const removedItem = items[idx];
  const nextItems = [...items.slice(0, idx), ...items.slice(idx + 1)];

  let nextSelectedIndex = currentSelectedIndex;
  if (idx < currentSelectedIndex) {
    nextSelectedIndex = currentSelectedIndex - 1;
  } else if (idx === currentSelectedIndex) {
    nextSelectedIndex = Math.min(idx, nextItems.length - 1);
  }
  nextSelectedIndex = Math.max(0, Math.min(nextSelectedIndex, nextItems.length - 1));

  return {
    deleted: true,
    removedItem,
    removedIndex: idx,
    nextItems,
    nextSelectedIndex,
  };
}

/**
 * Maps 3D draggable object IDs to drop-zone action IDs (including Grade 10 Unit 2
 * Park Litter -> Recycling & Organic Trash Bins, Unit 1 Laundry -> Washer, Unit 5 Parts -> Workbench).
 */
export function resolve3DDropAction(draggableId: string, dropZoneId: string): string | null {
  // Grade 10 Unit 1: Laundry basket -> Washing machine
  if (
    (draggableId === 'laundry_basket' || draggableId === 'clothes_basket') &&
    (dropZoneId === 'washer' || dropZoneId === 'washing_machine')
  ) {
    return 'clothes_load';
  }
  // Grade 10 Unit 2: Park litter -> Recycling & Organic Trash Bins
  if (
    (draggableId === 'bottle_litter' || draggableId === 'litter_plastic') &&
    dropZoneId === 'bin_recycle'
  ) {
    return 'sort_plastic';
  }
  if (
    (draggableId === 'banana_litter' || draggableId === 'litter_organic') &&
    dropZoneId === 'bin_organic'
  ) {
    return 'sort_organic';
  }
  if (
    (draggableId === 'can_litter' || draggableId === 'litter_can') &&
    dropZoneId === 'bin_recycle'
  ) {
    return 'sort_can';
  }
  // Grade 10 Unit 5: Workbench components -> Assembly workbench
  if (draggableId === 'part_battery' && (dropZoneId === 'workbench' || dropZoneId === 'device_base')) {
    return 'mount_battery';
  }
  if (draggableId === 'part_chip' && (dropZoneId === 'workbench' || dropZoneId === 'device_base')) {
    return 'mount_chip';
  }
  if (draggableId === 'part_sensor' && (dropZoneId === 'workbench' || dropZoneId === 'device_base')) {
    return 'mount_sensor';
  }
  return null;
}
