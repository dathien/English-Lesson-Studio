import React, {useMemo, useState} from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  List,
  MapPin,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CalendarEventType,
  ClassAssignment,
  Classroom,
  TeachingScheduleItem,
} from '../../types/classroom';
import {CALENDAR_EVENT_META} from '../../types/classroom';
import type {LessonProject} from '../../types/lesson';
import {
  deleteTeachingSchedule,
  saveTeachingSchedule,
} from '../../services/classroomStore';
import {
  exportSchedulesExcel,
  exportSchedulesICS,
} from '../../services/classroomExporters';

interface TeachingScheduleTabProps {
  teacherId: string;
  classes: Classroom[];
  allLessons: LessonProject[];
  schedules: TeachingScheduleItem[];
  assignments?: ClassAssignment[];
  defaultClassId?: string;
  onRefresh: () => Promise<void>;
  onPresentLesson: (lesson: LessonProject) => void;
}

type CalendarViewMode = 'month' | 'week' | 'day' | 'list';

interface CalendarDisplayEvent {
  id: string;
  source: 'schedule' | 'assignment_deadline';
  eventType: CalendarEventType;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  title: string;
  classId?: string;
  className?: string;
  room?: string;
  notes?: string;
  lessonId?: string;
  lessonTitle?: string;
  status?: TeachingScheduleItem['status'];
  recurrence?: 'none' | 'weekly';
  rawSchedule?: TeachingScheduleItem;
  rawAssignment?: ClassAssignment;
}

const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDateVi(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export const TeachingScheduleTab: React.FC<TeachingScheduleTabProps> = ({
  teacherId,
  classes,
  allLessons,
  schedules,
  assignments = [],
  defaultClassId,
  onRefresh,
  onPresentLesson,
}) => {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [filterClassId, setFilterClassId] = useState<string>(defaultClassId || 'all');
  const [filterType, setFilterType] = useState<string>('all');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<CalendarEventType>('lesson');
  const [classId, setClassId] = useState(defaultClassId || classes[0]?.id || '');
  const [lessonId, setLessonId] = useState('');
  const [date, setDate] = useState(() => toYmd(new Date()));
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('08:15');
  const [room, setRoom] = useState('');
  const [recurrence, setRecurrence] = useState<'none' | 'weekly'>('none');
  const [status, setStatus] = useState<TeachingScheduleItem['status']>('scheduled');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailEvent, setDetailEvent] = useState<CalendarDisplayEvent | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const todayYmd = toYmd(new Date());

  // Combine manual schedules + automatic assignment deadlines
  const allEvents = useMemo<CalendarDisplayEvent[]>(() => {
    const manual: CalendarDisplayEvent[] = schedules.map((s) => ({
      id: s.id,
      source: 'schedule',
      eventType: s.eventType || 'lesson',
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      title: s.title,
      classId: s.classId,
      className: s.className,
      room: s.room,
      notes: s.notes,
      lessonId: s.lessonId,
      lessonTitle: s.lessonTitle,
      status: s.status,
      recurrence: s.recurrence,
      rawSchedule: s,
    }));

    const deadlineEvents: CalendarDisplayEvent[] = assignments
      .filter((a) => typeof a.dueAtMs === 'number' && a.status === 'published')
      .map((a) => {
        const due = new Date(a.dueAtMs!);
        const hh = String(due.getHours()).padStart(2, '0');
        const mm = String(due.getMinutes()).padStart(2, '0');
        return {
          id: `deadline:${a.id}`,
          source: 'assignment_deadline',
          eventType: 'deadline',
          date: toYmd(due),
          startTime: `${hh}:${mm}`,
          endTime: `${hh}:${mm}`,
          title: `Hạn nộp: ${a.title}`,
          classId: a.classId,
          className: a.className,
          notes: a.description || 'Hạn nộp bài tập đã giao cho lớp.',
          rawAssignment: a,
        };
      });

    return [...manual, ...deadlineEvents]
      .filter((ev) => {
        if (filterClassId !== 'all' && ev.classId && ev.classId !== filterClassId) return false;
        if (filterType !== 'all' && ev.eventType !== filterType) return false;
        return true;
      })
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  }, [schedules, assignments, filterClassId, filterType]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarDisplayEvent[]>();
    for (const ev of allEvents) {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [allEvents]);

  const navigate = (delta: number) => {
    const next = new Date(anchorDate);
    if (viewMode === 'month') next.setMonth(next.getMonth() + delta);
    else if (viewMode === 'week') next.setDate(next.getDate() + delta * 7);
    else next.setDate(next.getDate() + delta);
    setAnchorDate(next);
  };

  const monthGridDays = useMemo(() => {
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const start = getMondayOfWeek(first);
    const days: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      days.push(d);
    }
    return days;
  }, [anchorDate]);

  const weekDays = useMemo(() => {
    const mon = getMondayOfWeek(anchorDate);
    return Array.from({length: 7}, (_, i) => {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      return d;
    });
  }, [anchorDate]);

  const headerLabel = useMemo(() => {
    if (viewMode === 'month') {
      return `Tháng ${anchorDate.getMonth() + 1} / ${anchorDate.getFullYear()}`;
    }
    if (viewMode === 'week') {
      const mon = weekDays[0];
      const sun = weekDays[6];
      return `${formatDateVi(toYmd(mon))} – ${formatDateVi(toYmd(sun))}`;
    }
    if (viewMode === 'day') {
      return `Ngày ${formatDateVi(toYmd(anchorDate))}`;
    }
    return `Danh sách sự kiện (${allEvents.length})`;
  }, [viewMode, anchorDate, weekDays, allEvents.length]);

  const openCreateForm = (prefillDate?: string) => {
    setEditingId(null);
    setTitle('');
    setEventType('lesson');
    setClassId(defaultClassId || classes[0]?.id || '');
    setLessonId('');
    setDate(prefillDate || toYmd(anchorDate));
    setStartTime('07:30');
    setEndTime('08:15');
    setRoom('');
    setRecurrence('none');
    setStatus('scheduled');
    setNotes('');
    setShowForm(true);
  };

  const openEditForm = (item: TeachingScheduleItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setEventType(item.eventType || 'lesson');
    setClassId(item.classId || '');
    setLessonId(item.lessonId || '');
    setDate(item.date);
    setStartTime(item.startTime);
    setEndTime(item.endTime);
    setRoom(item.room || '');
    setRecurrence(item.recurrence || 'none');
    setStatus(item.status || 'scheduled');
    setNotes(item.notes || '');
    setDetailEvent(null);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === classId);
      const lesson = allLessons.find((l) => l.id === lessonId);
      await saveTeachingSchedule({
        id: editingId || undefined,
        teacherId,
        classId: cls?.id || '',
        className: cls?.name || '',
        lessonId: lesson?.id || '',
        lessonTitle: lesson?.title || '',
        eventType,
        title: title.trim(),
        date,
        startTime,
        endTime,
        room: room.trim(),
        notes: notes.trim(),
        recurrence,
        status,
      });
      setShowForm(false);
      setEditingId(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirmed = async (id: string) => {
    await deleteTeachingSchedule(id);
    setConfirmDeleteId(null);
    setDetailEvent(null);
    await onRefresh();
  };

  const dayEvents = eventsByDate.get(toYmd(anchorDate)) || [];

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Lịch học &amp; Kế hoạch giảng dạy
          </h3>
          <p className="text-sm text-slate-600">
            Quản lý lịch dạy, lịch kiểm tra, tự động hiển thị hạn nộp bài tập và mở trình chiếu trực tiếp từ lịch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportSchedulesExcel(schedules)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-[#059669]" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportSchedulesICS(schedules)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CalendarIcon className="w-4 h-4 text-[#2563EB]" />
            Xuất .ics
          </button>
          <button
            type="button"
            onClick={() => openCreateForm()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
          >
            <Plus className="w-4 h-4" />
            Tạo sự kiện
          </button>
        </div>
      </div>

      {/* Calendar Navigation & Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAnchorDate(new Date())}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Hôm nay
            </button>
            <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="p-2 hover:bg-slate-100"
                aria-label="Trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate(1)}
                className="p-2 border-l border-slate-200 hover:bg-slate-100"
                aria-label="Tiếp"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="font-display text-base sm:text-lg font-extrabold text-[#0F172A] px-1">
              {headerLabel}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={toYmd(anchorDate)}
              onChange={(e) => {
                if (e.target.value) setAnchorDate(parseYmd(e.target.value));
              }}
              aria-label="Đi đến ngày"
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium"
            />

            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {(
                [
                  {id: 'month', label: 'Tháng'},
                  {id: 'week', label: 'Tuần'},
                  {id: 'day', label: 'Ngày'},
                  {id: 'list', label: 'Danh sách'},
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                    viewMode === v.id ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          {!defaultClassId && (
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold"
            >
              <option value="all">Tất cả các lớp</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Lớp {c.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold"
          >
            <option value="all">Tất cả loại sự kiện</option>
            {(Object.keys(CALENDAR_EVENT_META) as CalendarEventType[]).map((t) => (
              <option key={t} value={t}>
                {CALENDAR_EVENT_META[t].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Create / Edit Event Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-base text-[#1E40AF]">
              {editingId ? 'Chỉnh sửa sự kiện lịch' : 'Tạo sự kiện lịch học mới'}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1 rounded-lg text-slate-500 hover:bg-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Tiêu đề sự kiện</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Unit 3 – Music (Speaking & Practice)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Loại sự kiện</label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as CalendarEventType)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              >
                {(Object.keys(CALENDAR_EVENT_META) as CalendarEventType[]).map((t) => (
                  <option key={t} value={t}>
                    {CALENDAR_EVENT_META[t].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Lớp học</label>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              >
                <option value="">-- Không gắn lớp --</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Lớp {c.grade})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Ngày</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Khung giờ (24h)</label>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-base"
                />
                <span>–</span>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-base"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Phòng học</label>
              <input
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="VD: Phòng A201"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Lặp lại &amp; Trạng thái</label>
              <div className="flex items-center gap-2">
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as 'none' | 'weekly')}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  <option value="none">1 lần</option>
                  <option value="weekly">Hằng tuần</option>
                </select>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TeachingScheduleItem['status'])}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  <option value="scheduled">Đã lên lịch</option>
                  <option value="completed">Đã hoàn thành</option>
                  <option value="rescheduled">Đổi lịch</option>
                  <option value="cancelled">Đã hủy</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Gắn bài giảng trình chiếu</label>
              <select
                value={lessonId}
                onChange={(e) => setLessonId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">-- Tùy chọn --</option>
                {allLessons.slice(0, 80).map((l) => (
                  <option key={l.id} value={l.id}>
                    [Lớp {l.grade}] {l.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Ghi chú</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Chuẩn bị loa, phiếu bài tập nhóm, lưu ý cho tiết học..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#2563EB] px-5 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
            >
              {saving ? 'Đang lưu...' : editingId ? 'Cập nhật lịch' : 'Lưu vào lịch'}
            </button>
          </div>
        </form>
      )}

      {/* VIEW 1: MONTH GRID */}
      {viewMode === 'month' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <div className="min-w-[720px]">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
              {WEEKDAY_HEADERS.map((wd) => (
                <div
                  key={wd}
                  className="py-2.5 px-2 text-center text-xs font-extrabold uppercase tracking-wide text-slate-600"
                >
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
              {monthGridDays.map((dayDate) => {
                const ymd = toYmd(dayDate);
                const inMonth = dayDate.getMonth() === anchorDate.getMonth();
                const isToday = ymd === todayYmd;
                const list = eventsByDate.get(ymd) || [];
                return (
                  <div
                    key={ymd}
                    className={`min-h-[116px] p-2 flex flex-col gap-1 ${
                      inMonth ? 'bg-white' : 'bg-slate-50/70 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setAnchorDate(dayDate);
                          setViewMode('day');
                        }}
                        className={`w-7 h-7 rounded-lg text-xs font-bold font-mono-tabular flex items-center justify-center transition ${
                          isToday
                            ? 'bg-[#2563EB] text-white'
                            : inMonth
                              ? 'text-slate-800 hover:bg-slate-100'
                              : 'text-slate-400 hover:bg-slate-200/60'
                        }`}
                      >
                        {dayDate.getDate()}
                      </button>
                      <button
                        type="button"
                        onClick={() => openCreateForm(ymd)}
                        className="opacity-60 hover:opacity-100 text-xs font-bold text-[#2563EB] px-1"
                        title={`Thêm sự kiện ngày ${formatDateVi(ymd)}`}
                      >
                        +
                      </button>
                    </div>
                    <div className="space-y-1 flex-1">
                      {list.slice(0, 3).map((ev) => {
                        const meta = CALENDAR_EVENT_META[ev.eventType] || CALENDAR_EVENT_META.lesson;
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => setDetailEvent(ev)}
                            className={`w-full text-left rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-tight truncate block transition hover:opacity-90 ${meta.chipClass} ${
                              ev.status === 'cancelled' ? 'line-through opacity-60' : ''
                            }`}
                            title={`${ev.startTime} · ${ev.title}`}
                          >
                            <span className="font-mono-tabular mr-1">{ev.startTime}</span>
                            {ev.title}
                          </button>
                        );
                      })}
                      {list.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorDate(dayDate);
                            setViewMode('day');
                          }}
                          className="text-[11px] font-bold text-[#2563EB] hover:underline px-1"
                        >
                          +{list.length - 3} sự kiện nữa
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: WEEK GRID */}
      {viewMode === 'week' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
          <div className="grid grid-cols-7 min-w-[780px] divide-x divide-slate-200">
            {weekDays.map((dayDate, i) => {
              const ymd = toYmd(dayDate);
              const isToday = ymd === todayYmd;
              const list = eventsByDate.get(ymd) || [];
              return (
                <div key={ymd} className="min-h-[300px] flex flex-col">
                  <div
                    className={`p-3 border-b border-slate-200 text-center ${
                      isToday ? 'bg-blue-50' : 'bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-500">{WEEKDAY_HEADERS[i]}</div>
                    <div
                      className={`text-sm font-extrabold font-mono-tabular mt-0.5 ${
                        isToday ? 'text-[#2563EB]' : 'text-[#0F172A]'
                      }`}
                    >
                      {formatDateVi(ymd).slice(0, 5)}
                    </div>
                  </div>
                  <div className="p-2 space-y-2 flex-1">
                    {list.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => openCreateForm(ymd)}
                        className="w-full rounded-xl border border-dashed border-slate-200 py-4 text-xs text-slate-400 hover:border-blue-300 hover:text-[#2563EB]"
                      >
                        + Thêm lịch
                      </button>
                    ) : (
                      list.map((ev) => {
                        const meta = CALENDAR_EVENT_META[ev.eventType] || CALENDAR_EVENT_META.lesson;
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => setDetailEvent(ev)}
                            className={`w-full text-left rounded-xl border p-2 text-xs space-y-0.5 transition hover:shadow-xs ${meta.chipClass}`}
                          >
                            <div className="font-mono-tabular font-extrabold">
                              {ev.startTime}
                              {ev.endTime && ev.endTime !== ev.startTime ? `–${ev.endTime}` : ''}
                            </div>
                            <div className="font-bold line-clamp-2">{ev.title}</div>
                            {ev.room && <div className="opacity-80 truncate">P.{ev.room}</div>}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: DAY DETAIL */}
      {viewMode === 'day' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-base text-[#0F172A]">
              Lịch trình ngày {formatDateVi(toYmd(anchorDate))} ({dayEvents.length} sự kiện)
            </h4>
            <button
              type="button"
              onClick={() => openCreateForm(toYmd(anchorDate))}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-50 border border-blue-200 px-3 py-1.5 text-xs font-bold text-[#1E40AF] hover:bg-blue-100"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm trong ngày này
            </button>
          </div>
          {dayEvents.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Không có lịch dạy hoặc hạn nộp bài tập nào trong ngày này.
            </p>
          ) : (
            <div className="space-y-2.5">
              {dayEvents.map((ev) => {
                const meta = CALENDAR_EVENT_META[ev.eventType] || CALENDAR_EVENT_META.lesson;
                return (
                  <div
                    key={ev.id}
                    onClick={() => setDetailEvent(ev)}
                    className="cursor-pointer rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 hover:border-blue-300 hover:bg-slate-50/70 transition"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-md border px-2 py-0.5 font-bold ${meta.chipClass}`}>
                          {meta.label}
                        </span>
                        <span className="font-mono-tabular font-bold text-slate-700">
                          {ev.startTime}
                          {ev.endTime && ev.endTime !== ev.startTime ? ` – ${ev.endTime}` : ''}
                        </span>
                        {ev.className && (
                          <span className="font-semibold text-[#1E40AF]">Lớp {ev.className}</span>
                        )}
                      </div>
                      <div className="font-bold text-base text-[#0F172A]">{ev.title}</div>
                      {ev.notes && <div className="text-sm text-slate-600">{ev.notes}</div>}
                    </div>
                    <span className="text-xs font-bold text-[#2563EB]">Xem chi tiết →</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: LIST / AGENDA */}
      {viewMode === 'list' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          {allEvents.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <List className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-700">Chưa có sự kiện nào trong lịch.</p>
              <p className="text-sm text-slate-500">
                Bấm &ldquo;Tạo sự kiện&rdquo; để lên lịch dạy, lịch kiểm tra hoặc giao bài để tự động đồng bộ hạn nộp.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {allEvents.map((ev) => {
                const meta = CALENDAR_EVENT_META[ev.eventType] || CALENDAR_EVENT_META.lesson;
                return (
                  <div
                    key={ev.id}
                    onClick={() => setDetailEvent(ev)}
                    className="cursor-pointer p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-extrabold text-[#2563EB]">
                          {formatDateVi(ev.date)} · {ev.startTime}
                          {ev.endTime && ev.endTime !== ev.startTime ? `–${ev.endTime}` : ''}
                        </span>
                        <span className={`rounded-md border px-2 py-0.5 font-bold ${meta.chipClass}`}>
                          {meta.label}
                        </span>
                        {ev.className && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            Lớp {ev.className}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-base text-[#0F172A]">{ev.title}</div>
                      {ev.notes && <div className="text-sm text-slate-600">{ev.notes}</div>}
                    </div>
                    <span className="text-xs font-bold text-[#2563EB] shrink-0">Chi tiết</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Event Detail Modal */}
      {detailEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <span
                  className={`inline-block rounded-md border px-2.5 py-0.5 text-xs font-bold mb-1.5 ${
                    (CALENDAR_EVENT_META[detailEvent.eventType] || CALENDAR_EVENT_META.lesson)
                      .chipClass
                  }`}
                >
                  {(CALENDAR_EVENT_META[detailEvent.eventType] || CALENDAR_EVENT_META.lesson).label}
                </span>
                <h4 className="font-display text-lg font-extrabold text-[#0F172A]">
                  {detailEvent.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetailEvent(null);
                  setConfirmDeleteId(null);
                }}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#2563EB]" />
                <span>
                  Ngày <strong>{formatDateVi(detailEvent.date)}</strong> · {detailEvent.startTime}
                  {detailEvent.endTime && detailEvent.endTime !== detailEvent.startTime
                    ? ` – ${detailEvent.endTime}`
                    : ''}
                </span>
              </div>
              {detailEvent.className && (
                <div>
                  Lớp học: <strong>{detailEvent.className}</strong>
                </div>
              )}
              {detailEvent.room && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-slate-500" />
                  <span>Phòng học: {detailEvent.room}</span>
                </div>
              )}
              {detailEvent.lessonTitle && (
                <div>
                  Bài giảng gắn kèm: <strong>{detailEvent.lessonTitle}</strong>
                </div>
              )}
              {detailEvent.notes && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  {detailEvent.notes}
                </div>
              )}
            </div>

            {confirmDeleteId === detailEvent.id ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-bold text-rose-900">Xác nhận xóa sự kiện này khỏi lịch?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-bold"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConfirmed(detailEvent.id)}
                    className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white"
                  >
                    Xác nhận xóa
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                {detailEvent.lessonId &&
                  allLessons.find((l) => l.id === detailEvent.lessonId) && (
                    <button
                      type="button"
                      onClick={() => {
                        const l = allLessons.find((item) => item.id === detailEvent.lessonId);
                        if (l) {
                          setDetailEvent(null);
                          onPresentLesson(l);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
                    >
                      <Play className="w-4 h-4" />
                      Mở trình chiếu
                    </button>
                  )}
                {detailEvent.rawSchedule && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditForm(detailEvent.rawSchedule!)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-bold text-[#1E40AF] hover:bg-blue-100"
                    >
                      <Edit3 className="w-4 h-4" />
                      Sửa / Đổi lịch
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(detailEvent.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="w-4 h-4" />
                      Xóa
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
