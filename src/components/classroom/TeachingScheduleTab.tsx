import React, {useMemo, useState} from 'react';
import {Calendar, Download, Play, Plus, Trash2} from 'lucide-react';
import type {Classroom, TeachingScheduleItem} from '../../types/classroom';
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
  onRefresh: () => Promise<void>;
  onPresentLesson: (lesson: LessonProject) => void;
}

export const TeachingScheduleTab: React.FC<TeachingScheduleTabProps> = ({
  teacherId,
  classes,
  allLessons,
  schedules,
  onRefresh,
  onPresentLesson,
}) => {
  const [viewMode, setViewMode] = useState<'week' | 'month' | 'class'>('week');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [lessonId, setLessonId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('08:15');
  const [room, setRoom] = useState('');
  const [recurrence, setRecurrence] = useState<'none' | 'weekly'>('none');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay() + 1);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    const curMonth = now.toISOString().slice(0, 7);

    return schedules.filter((item) => {
      if (filterClassId !== 'all' && item.classId !== filterClassId) return false;
      if (viewMode === 'week') {
        return item.date >= weekStart.toISOString().slice(0, 10) && item.date <= weekEnd.toISOString().slice(0, 10);
      }
      if (viewMode === 'month') {
        return item.date.startsWith(curMonth);
      }
      return true;
    });
  }, [schedules, filterClassId, viewMode]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const cls = classes.find((c) => c.id === classId);
      const lesson = allLessons.find((l) => l.id === lessonId);
      await saveTeachingSchedule({
        teacherId,
        classId: cls?.id || '',
        className: cls?.name || '',
        lessonId: lesson?.id || '',
        lessonTitle: lesson?.title || '',
        title: title.trim(),
        date,
        startTime,
        endTime,
        room: room.trim(),
        notes: notes.trim(),
        recurrence,
        status: 'scheduled',
      });
      setTitle('');
      setNotes('');
      setShowForm(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    item: TeachingScheduleItem,
    status: TeachingScheduleItem['status'],
  ) => {
    await saveTeachingSchedule({...item, status});
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await deleteTeachingSchedule(id);
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">Lịch giảng dạy</h3>
          <p className="text-sm text-slate-600">
            Lập kế hoạch tiết dạy, gắn trực tiếp bài giảng để mở trình chiếu ngay từ lịch và xuất tệp lịch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportSchedulesExcel(schedules)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-[#059669]" />
            Xuất Excel
          </button>
          <button
            type="button"
            onClick={() => exportSchedulesICS(schedules)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Calendar className="w-4 h-4 text-[#2563EB]" />
            Xuất lịch (.ics)
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
          >
            <Plus className="w-4 h-4" />
            Thêm buổi dạy
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {[
            {id: 'week', label: 'Tuần này'},
            {id: 'month', label: 'Tháng này'},
            {id: 'class', label: 'Tất cả buổi dạy'},
          ].map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setViewMode(v.id as 'week' | 'month' | 'class')}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition ${
                viewMode === v.id ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        <select
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold"
        >
          <option value="all">Tất cả các lớp</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              Lớp {c.name}
            </option>
          ))}
        </select>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 space-y-4"
        >
          <h4 className="font-bold text-base text-[#1E40AF]">Tạo lịch giảng dạy mới</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Tiêu đề tiết dạy</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Unit 1 – Family Life (Reading & Vocabulary)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base"
              />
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
              <label className="block text-sm font-semibold text-slate-700 mb-1">Ngày dạy</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Giờ bắt đầu – kết thúc</label>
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
              <label className="block text-sm font-semibold text-slate-700 mb-1">Phòng học &amp; lặp lại</label>
              <div className="flex items-center gap-2">
                <input
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="Phòng A201"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
                />
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as 'none' | 'weekly')}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  <option value="none">1 lần</option>
                  <option value="weekly">Hằng tuần</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Gắn bài giảng để mở trình chiếu nhanh từ lịch
              </label>
              <select
                value={lessonId}
                onChange={(e) => setLessonId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              >
                <option value="">-- Chọn bài giảng từ kho (tùy chọn) --</option>
                {allLessons.slice(0, 60).map((l) => (
                  <option key={l.id} value={l.id}>
                    [Lớp {l.grade}] {l.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Ghi chú tiết học</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Chuẩn bị loa, phiếu bài tập nhóm, kiểm tra miệng..."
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
              {saving ? 'Đang lưu...' : 'Lưu vào lịch'}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <p className="font-bold text-lg text-[#0F172A]">Chưa có buổi dạy nào trong khung thời gian này.</p>
          <p className="text-sm text-slate-600">
            Bấm &ldquo;Thêm buổi dạy&rdquo; để lên lịch giảng dạy theo tuần/tháng và gắn bài trình chiếu trực tiếp.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const linkedLesson = item.lessonId
              ? allLessons.find((l) => l.id === item.lessonId)
              : undefined;
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono-tabular font-bold text-[#2563EB]">
                      {item.date} · {item.startTime}–{item.endTime}
                    </span>
                    {item.className && (
                      <span className="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-0.5 font-bold text-[#1E40AF]">
                        Lớp {item.className}
                      </span>
                    )}
                    {item.room && <span className="text-slate-600">Phòng {item.room}</span>}
                    {item.recurrence === 'weekly' && (
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        Lặp hằng tuần
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-base text-[#0F172A]">{item.title}</div>
                  {item.notes && <div className="text-sm text-slate-600">{item.notes}</div>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {linkedLesson && (
                    <button
                      type="button"
                      onClick={() => onPresentLesson(linkedLesson)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-3.5 py-2 text-sm font-bold text-white"
                    >
                      <Play className="w-4 h-4" />
                      Mở trình chiếu
                    </button>
                  )}
                  <select
                    value={item.status}
                    onChange={(e) =>
                      void handleStatusChange(item, e.target.value as TeachingScheduleItem['status'])
                    }
                    className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                  >
                    <option value="scheduled">Đã lên lịch</option>
                    <option value="completed">Đã dạy xong</option>
                    <option value="rescheduled">Đổi lịch</option>
                    <option value="cancelled">Đã hủy</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="p-2 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50"
                    title="Xóa buổi dạy"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
