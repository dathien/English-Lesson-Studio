import React, {useEffect, useMemo, useState} from 'react';
import {CheckCheck, Download, Plus, QrCode, XCircle} from 'lucide-react';
import type {
  AttendanceRecordEntry,
  AttendanceSession,
  AttendanceStatus,
  ClassMember,
  Classroom,
} from '../../types/classroom';
import {ATTENDANCE_STATUS_META} from '../../types/classroom';
import {
  closeAttendanceQRSession,
  createOrUpdateAttendanceSession,
  openAttendanceQRSession,
} from '../../services/classroomStore';
import {exportAttendanceExcel} from '../../services/classroomExporters';
import {generateQRCodeDataUrl} from '../../utils/qrCode';

interface AttendanceTabProps {
  classroom: Classroom;
  members: ClassMember[];
  sessions: AttendanceSession[];
  onRefresh: () => Promise<void>;
}

const STATUS_ORDER: AttendanceStatus[] = ['present', 'late', 'excused', 'absent', 'left_early'];

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  classroom,
  members,
  sessions,
  onRefresh,
}) => {
  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.id || '');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [qrImageUrl, setQrImageUrl] = useState<string | null>(null);
  const [qrMinutes, setQrMinutes] = useState(15);

  useEffect(() => {
    if (!selectedSessionId && sessions[0]) {
      setSelectedSessionId(sessions[0].id);
    }
  }, [sessions, selectedSessionId]);

  const currentSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId],
  );

  useEffect(() => {
    if (!currentSession?.qrActive || !currentSession.qrCode) {
      setQrImageUrl(null);
      return;
    }
    const url = `${window.location.origin}/?route=classroom&checkin=${encodeURIComponent(currentSession.qrCode)}`;
    generateQRCodeDataUrl(url, 220)
      .then(setQrImageUrl)
      .catch(() => setQrImageUrl(null));
  }, [currentSession?.qrActive, currentSession?.qrCode]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await createOrUpdateAttendanceSession(classroom, {
        date: newDate,
        lessonTitle: newLessonTitle.trim() || `Buổi học ngày ${newDate}`,
        records: {},
      });
      setNewLessonTitle('');
      await onRefresh();
      setSelectedSessionId(created.id);
    } finally {
      setCreating(false);
    }
  };

  const handleSetMemberStatus = async (member: ClassMember, status: AttendanceStatus) => {
    if (!currentSession) return;
    setSaving(true);
    try {
      const key = member.studentUid || member.id;
      const nextRecords: Record<string, AttendanceRecordEntry> = {
        ...currentSession.records,
        [key]: {
          status,
          checkedAtMs: Date.now(),
          method: 'manual',
        },
      };
      await createOrUpdateAttendanceSession(classroom, {
        id: currentSession.id,
        date: currentSession.date,
        lessonTitle: currentSession.lessonTitle,
        records: nextRecords,
      });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleMarkAllPresent = async () => {
    if (!currentSession) return;
    setSaving(true);
    try {
      const nextRecords: Record<string, AttendanceRecordEntry> = {...currentSession.records};
      const now = Date.now();
      for (const m of activeMembers) {
        const key = m.studentUid || m.id;
        nextRecords[key] = {status: 'present', checkedAtMs: now, method: 'manual'};
      }
      await createOrUpdateAttendanceSession(classroom, {
        id: currentSession.id,
        date: currentSession.date,
        lessonTitle: currentSession.lessonTitle,
        records: nextRecords,
      });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleQR = async () => {
    if (!currentSession) return;
    setSaving(true);
    try {
      if (currentSession.qrActive) {
        await closeAttendanceQRSession(classroom.id, currentSession);
      } else {
        await openAttendanceQRSession(classroom, currentSession, qrMinutes);
      }
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const sessionStats = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      present: 0,
      absent: 0,
      excused: 0,
      late: 0,
      left_early: 0,
    };
    if (!currentSession) return counts;
    for (const m of activeMembers) {
      const entry =
        currentSession.records[m.studentUid || ''] || currentSession.records[m.id];
      if (entry?.status) counts[entry.status]++;
    }
    return counts;
  }, [currentSession, activeMembers]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Điểm danh lớp {classroom.name}
          </h3>
          <p className="text-sm text-slate-600">
            Điểm danh thủ công, đánh dấu cả lớp hoặc mở mã QR có thời hạn cho học sinh trong lớp tự điểm danh.
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportAttendanceExcel(classroom, activeMembers, sessions)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Download className="w-4 h-4 text-[#059669]" />
          Xuất bảng điểm danh Excel
        </button>
      </div>

      {/* Create New Attendance Session */}
      <form
        onSubmit={handleCreateSession}
        className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-end gap-3 shadow-xs"
      >
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">Ngày học</label>
          <input
            type="date"
            required
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-base"
          />
        </div>
        <div className="flex-1 min-w-[220px]">
          <label className="block text-sm font-semibold text-slate-700 mb-1">Tên tiết học / Nội dung</label>
          <input
            value={newLessonTitle}
            onChange={(e) => setNewLessonTitle(e.target.value)}
            placeholder="Ví dụ: Tiết 12 – Unit 2: Humans and the Environment"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF]"
        >
          <Plus className="w-4 h-4" />
          Tạo buổi điểm danh
        </button>
      </form>

      {sessions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <p className="font-bold text-lg text-[#0F172A]">Chưa có buổi điểm danh nào cho lớp này.</p>
          <p className="text-sm text-slate-600">
            Tạo buổi điểm danh ở khung phía trên để bắt đầu ghi nhận chuyên cần hoặc mở mã QR.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Session selector + Actions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base font-bold min-w-[260px]"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.date} — {s.lessonTitle || 'Buổi học'}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleMarkAllPresent()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <CheckCheck className="w-4 h-4" />
                Tất cả Có mặt
              </button>

              {!currentSession?.qrActive && (
                <select
                  value={qrMinutes}
                  onChange={(e) => setQrMinutes(Number(e.target.value))}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                >
                  <option value={5}>QR 5 phút</option>
                  <option value={15}>QR 15 phút</option>
                  <option value={30}>QR 30 phút</option>
                </select>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleToggleQR()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold text-white ${
                  currentSession?.qrActive
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#1E40AF] hover:bg-blue-900'
                }`}
              >
                {currentSession?.qrActive ? (
                  <>
                    <XCircle className="w-4 h-4" />
                    Đóng phiên QR
                  </>
                ) : (
                  <>
                    <QrCode className="w-4 h-4" />
                    Mở điểm danh QR
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Live QR Banner */}
          {currentSession?.qrActive && currentSession.qrCode && (
            <div className="rounded-2xl border border-blue-300 bg-blue-50/70 p-5 flex flex-wrap items-center justify-between gap-5">
              <div className="space-y-1.5 flex-1 min-w-[240px]">
                <div className="text-sm font-bold text-[#1E40AF]">
                  Đang mở phiên điểm danh QR cho lớp {classroom.name}
                </div>
                <div className="text-3xl font-extrabold font-mono-tabular tracking-widest text-[#0F172A]">
                  {currentSession.qrCode}
                </div>
                <p className="text-sm text-slate-700">
                  Học sinh thuộc danh sách lớp quét mã QR hoặc nhập mã trên trong mục Quản lý lớp học để tự điểm danh. Hệ thống tự chặn trùng lặp và chỉ chấp nhận học sinh đúng lớp.
                </p>
                {currentSession.qrExpiresAtMs && (
                  <div className="text-sm font-semibold text-amber-900">
                    Hết hạn lúc: {new Date(currentSession.qrExpiresAtMs).toLocaleTimeString('vi-VN')}
                  </div>
                )}
              </div>
              {qrImageUrl && (
                <img
                  src={qrImageUrl}
                  alt="Mã QR điểm danh"
                  className="w-44 h-44 rounded-2xl border border-blue-200 bg-white p-2 shadow-sm"
                />
              )}
            </div>
          )}

          {/* Session Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {STATUS_ORDER.map((st) => (
              <div
                key={st}
                className={`rounded-xl border px-3.5 py-2.5 ${ATTENDANCE_STATUS_META[st].badgeClass}`}
              >
                <div className="text-xs font-semibold">{ATTENDANCE_STATUS_META[st].label}</div>
                <div className="text-2xl font-extrabold font-mono-tabular">{sessionStats[st]}</div>
              </div>
            ))}
          </div>

          {/* Roster Table */}
          {activeMembers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
              Lớp chưa có học sinh. Hãy thêm học sinh trong tab Danh sách học sinh trước khi điểm danh.
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-sm text-slate-600">
                    <th className="py-3 px-4 font-bold">STT</th>
                    <th className="py-3 px-4 font-bold">Học sinh</th>
                    <th className="py-3 px-4 font-bold">Nguồn</th>
                    <th className="py-3 px-4 font-bold">Trạng thái điểm danh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeMembers.map((m, idx) => {
                    const entry =
                      currentSession?.records[m.studentUid || ''] ||
                      currentSession?.records[m.id];
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-mono-tabular text-sm text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{m.fullName}</div>
                          {m.studentCode && (
                            <div className="text-xs text-slate-500">Mã HS: {m.studentCode}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-sm text-slate-600">
                          {entry ? (entry.method === 'qr' ? 'Quét QR' : 'Giáo viên') : 'Chưa điểm danh'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {STATUS_ORDER.map((st) => {
                              const active = entry?.status === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleSetMemberStatus(m, st)}
                                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                                    active
                                      ? `${ATTENDANCE_STATUS_META[st].badgeClass} ring-2 ring-offset-1 ring-blue-500`
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  {ATTENDANCE_STATUS_META[st].label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
