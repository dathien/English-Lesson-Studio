export type SupportedUploadFormat =
  | 'DOCX'
  | 'PDF'
  | 'JPG'
  | 'JPEG'
  | 'PNG'
  | 'WEBP'
  | 'MP3'
  | 'WAV';

export interface ValidatedUploadFile {
  file: File;
  id: string;
  name: string;
  format: SupportedUploadFormat;
  size: number;
  sizeLabel: string;
  kind: 'document' | 'image' | 'audio';
}

export interface RejectedUploadFile {
  name: string;
  reason: string;
}

export interface FileExtractionResult {
  files: File[];
  rejected: RejectedUploadFile[];
}

export const MAX_UPLOAD_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export const SUPPORTED_FILE_ACCEPT =
  '.docx,.pdf,.jpg,.jpeg,.png,.webp,.mp3,.wav,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,image/jpeg,image/png,image/webp,audio/mpeg,audio/wav';

export const SUPPORTED_FORMATS_TEXT = 'Word (.docx), PDF, JPG, JPEG, PNG, WebP, MP3, WAV';

const EXTENSION_TO_FORMAT: Record<string, {format: SupportedUploadFormat; kind: ValidatedUploadFile['kind']}> = {
  docx: {format: 'DOCX', kind: 'document'},
  pdf: {format: 'PDF', kind: 'document'},
  jpg: {format: 'JPG', kind: 'image'},
  jpeg: {format: 'JPEG', kind: 'image'},
  png: {format: 'PNG', kind: 'image'},
  webp: {format: 'WEBP', kind: 'image'},
  mp3: {format: 'MP3', kind: 'audio'},
  wav: {format: 'WAV', kind: 'audio'},
};

const MIME_TO_FORMAT: Record<string, {format: SupportedUploadFormat; kind: ValidatedUploadFile['kind']}> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    format: 'DOCX',
    kind: 'document',
  },
  'application/pdf': {format: 'PDF', kind: 'document'},
  'image/jpeg': {format: 'JPG', kind: 'image'},
  'image/jpg': {format: 'JPG', kind: 'image'},
  'image/png': {format: 'PNG', kind: 'image'},
  'image/webp': {format: 'WEBP', kind: 'image'},
  'audio/mpeg': {format: 'MP3', kind: 'audio'},
  'audio/mp3': {format: 'MP3', kind: 'audio'},
  'audio/wav': {format: 'WAV', kind: 'audio'},
  'audio/wave': {format: 'WAV', kind: 'audio'},
  'audio/x-wav': {format: 'WAV', kind: 'audio'},
};

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(2) : mb.toFixed(1)} MB`;
}

export function getFileFingerprint(file: Pick<File, 'name' | 'size' | 'lastModified'>): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export function detectSupportedUploadFormat(
  file: Pick<File, 'name' | 'type'>,
): {format: SupportedUploadFormat; kind: ValidatedUploadFile['kind']} | null {
  const name = (file.name || '').trim();
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx + 1).toLowerCase() : '';

  if (ext) {
    // If file has an explicit extension, validate strictly by extension so unsupported
    // extensions like .doc, .txt, .zip, .ogg, .m4a are never misclassified.
    return EXTENSION_TO_FORMAT[ext] ?? null;
  }

  // Fallback to MIME type only when filename has no extension
  const mime = (file.type || '').toLowerCase().split(';')[0].trim();
  return MIME_TO_FORMAT[mime] ?? null;
}

/**
 * Checks whether a DragEvent's DataTransfer carries external OS files rather than
 * selected text, links, or internal DOM elements.
 */
export function hasFileTransferPayload(dataTransfer: DataTransfer | null | undefined): boolean {
  if (!dataTransfer) return false;

  if (dataTransfer.types && dataTransfer.types.length > 0) {
    const types = Array.from(dataTransfer.types);
    if (types.includes('Files') || types.includes('application/x-moz-file')) {
      return true;
    }
  }

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      if (dataTransfer.items[i].kind === 'file') {
        return true;
      }
    }
  }

  return Boolean(dataTransfer.files && dataTransfer.files.length > 0);
}

/**
 * Extracts files reliably from DataTransfer across Chrome, Edge, Safari, Firefox on Windows & macOS.
 * Rejects dragged folders cleanly instead of crashing.
 */
export function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined,
): FileExtractionResult {
  if (!dataTransfer) return {files: [], rejected: []};

  const files: File[] = [];
  const rejected: RejectedUploadFile[] = [];
  const seen = new Set<string>();

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i];
      if (item.kind !== 'file') continue;

      const entry =
        typeof (item as DataTransferItem & {webkitGetAsEntry?: () => {isDirectory?: boolean; name?: string} | null})
          .webkitGetAsEntry === 'function'
          ? (
              item as DataTransferItem & {
                webkitGetAsEntry: () => {isDirectory?: boolean; name?: string} | null;
              }
            ).webkitGetAsEntry()
          : null;

      if (entry?.isDirectory) {
        rejected.push({
          name: entry.name || 'Thư mục',
          reason: `Không hỗ trợ tải cả thư mục "${entry.name || 'Thư mục'}". Vui lòng mở thư mục và chọn trực tiếp các tệp (${SUPPORTED_FORMATS_TEXT}).`,
        });
        continue;
      }

      const file = item.getAsFile();
      if (file) {
        const key = getFileFingerprint(file);
        if (!seen.has(key)) {
          seen.add(key);
          files.push(file);
        }
      }
    }
  }

  // Fallback for browsers or synthetic events where DataTransfer.files is populated without items
  if (files.length === 0 && dataTransfer.files && dataTransfer.files.length > 0) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      const file = dataTransfer.files[i];
      const key = getFileFingerprint(file);
      if (!seen.has(key)) {
        seen.add(key);
        files.push(file);
      }
    }
  }

  return {files, rejected};
}

/**
 * Verifies the browser can actually read bytes from a dropped/selected File
 * (catches locked files, broken OS handles, or dragged folders on browsers without webkitGetAsEntry).
 */
export async function verifyFileReadable(file: File): Promise<boolean> {
  try {
    const slice = file.slice(0, Math.min(64, Math.max(1, file.size)));
    if (typeof slice.arrayBuffer === 'function') {
      await slice.arrayBuffer();
      return true;
    }
    await new Promise<void>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve();
      reader.onerror = () => reject(reader.error || new Error('FileReader error'));
      reader.readAsArrayBuffer(slice);
    });
    return true;
  } catch {
    return false;
  }
}

export async function validateUploadFiles(
  rawFiles: File[],
  existingFingerprints: Set<string>,
): Promise<{
  accepted: ValidatedUploadFile[];
  rejected: RejectedUploadFile[];
  duplicateNames: string[];
}> {
  const accepted: ValidatedUploadFile[] = [];
  const rejected: RejectedUploadFile[] = [];
  const duplicateNames: string[] = [];
  const batchSeen = new Set<string>();

  for (const file of rawFiles) {
    const fingerprint = getFileFingerprint(file);
    if (batchSeen.has(fingerprint) || existingFingerprints.has(fingerprint)) {
      duplicateNames.push(file.name);
      continue;
    }
    batchSeen.add(fingerprint);

    const detected = detectSupportedUploadFormat(file);
    if (!detected) {
      rejected.push({
        name: file.name,
        reason: `Tệp "${file.name}" có định dạng chưa được hỗ trợ. Vui lòng chọn tệp khác thuộc định dạng: ${SUPPORTED_FORMATS_TEXT}.`,
      });
      continue;
    }

    if (file.size <= 0) {
      rejected.push({
        name: file.name,
        reason: `Tệp "${file.name}" đang trống (0 B) hoặc không có nội dung. Vui lòng chọn tệp hợp lệ khác.`,
      });
      continue;
    }

    if (file.size > MAX_UPLOAD_FILE_SIZE_BYTES) {
      rejected.push({
        name: file.name,
        reason: `Tệp "${file.name}" (${formatFileSize(file.size)}) vượt quá dung lượng tối đa 50 MB. Vui lòng nén nhỏ hoặc tách tệp trước khi tải lên.`,
      });
      continue;
    }

    const readable = await verifyFileReadable(file);
    if (!readable) {
      rejected.push({
        name: file.name,
        reason: `Không thể đọc tệp "${file.name}". Tệp có thể đang bị khóa hoặc lỗi quyền truy cập — vui lòng chọn lại tệp.`,
      });
      continue;
    }

    accepted.push({
      file,
      id: `${fingerprint}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      format: detected.format,
      size: file.size,
      sizeLabel: formatFileSize(file.size),
      kind: detected.kind,
    });
  }

  return {accepted, rejected, duplicateNames};
}
