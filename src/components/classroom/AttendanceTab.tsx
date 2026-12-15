import React, {useEffect, useMemo, useState} from 'react';
import {CheckCheck, Download, Plus, Printer, QrCode, XCircle} from 'lucide-react';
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
import {
  exportAttendanceExcel,
  printAttendancePDF,
} from '../../services/classroomExporters';
import {generateQRCodeDataUrl} from '../../utils/qrCode';
import {useAuth} from '../../contexts/AuthContext';

interface AttendanceTabProps {
  classroom: Classroom;
  members: ClassMember[];
  sessions: AttendanceSession[];
  onRefresh: () => Promise<void>;
}

const STATUS_ORDER: AttendanceStatus[] = ['present', 'late', 'excused', 'absent', 'left_early'];

function formatDateVi(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  classroom,
  members,
  sessions,
  onRefresh,
}) => {
  const {isCloudSignedIn} = useAuth();
  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );
  const [periodFilter, setPeriodFilter] = useState<'all' | 'week' | 'month'>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.id || '');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [qrImageUrl, setQrImageUrl] = useState<string | null>(null);
  const [qrMinutes, setQrMinutes] = useState(15);
  const [qrNotice, setQrNotice] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const filteredSessions = useMemo(() => {
    const now = new Date();
    const curMonth = now.toISOString().slice(0, 7);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return sessions.filter((s) => {
      if (periodFilter === 'month') return s.date.startsWith(curMonth);
      if (periodFilter === 'week') return s.date >= weekAgo;
      return true;
    });
  }, [sessions, periodFilter]);

  useEffect(() => {
    if (
      filteredSessions.length > 0 &&
      !filteredSessions.some((s) => s.id === selectedSessionId)
    ) {
      setSelectedSessionId(filteredSessions[0].id);
    }
  }, [filteredSessions, selectedSessionId]);

  const currentSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId],
  );

  // Sync inline note drafts whenever selected session changes
  useEffect(() => {
    if (!currentSession) {
      setNoteDrafts({});
      return;
    }
    const next: Record<string, string> = {};
    for (const m of activeMembers) {
      const entry = currentSession.records[m.studentUid || ''] || currentSession.records[m.id];
      next[m.id] = entry?.note || '';
    }
    setNoteDrafts(next);
  }, [currentSession?.id, currentSession?.updatedAtMs, activeMembers]);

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
        lessonTitle: newLessonTitle.trim() || `Buổi học ngày ${formatDateVi(newDate)}`,
        records: {},
      });
      setNewLessonTitle('');
      await onRefresh();
      setSelectedSessionId(created.id);
    } finally {
      setCreating(false);
    }
  };

  const handleSetMemberRecord = async (
    member: ClassMember,
    status: AttendanceStatus,
    noteOverride?: string,
  ) => {
    if (!currentSession) return;
    setSaving(true);
    try {
      const key = member.studentUid || member.id;
      const existing = currentSession.records[key];
      const nextNote =
        noteOverride !== undefined ? noteOverride : (noteDrafts[member.id] ?? existing?.note ?? '');
      const nextRecords: Record<string, AttendanceRecordEntry> = {
        ...currentSession.records,
        [key]: {
          status,
          checkedAtMs: Date.now(),
          method: 'manual',
          note: nextNote.trim() || undefined,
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

  const handleSaveNoteBlur = async (member: ClassMember) => {
    if (!currentSession) return;
    const key = member.studentUid || member.id;
    const existing = currentSession.records[key];
    const draft = (noteDrafts[member.id] || '').trim();
    if (!existing && !draft) return;
    if ((existing?.note || '') === draft) return;
    await handleSetMemberRecord(member, existing?.status || 'present', draft);
  };

  const handleMarkAllPresent = async () => {
    if (!currentSession) return;
    setSaving(true);
    try {
      const nextRecords: Record<string, AttendanceRecordEntry> = {...currentSession.records};
      const now = Date.now();
      for (const m of activeMembers) {
        const key = m.studentUid || m.id;
        nextRecords[key] = {
          status: 'present',
          checkedAtMs: now,
          method: 'manual',
          note: noteDrafts[m.id]?.trim() || nextRecords[key]?.note,
        };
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
    setQrNotice(null);
    if (!isCloudSignedIn && !currentSession.qrActive) {
      setQrNotice(
        'Điểm danh thủ công hoạt động ngay cả khi ngoại tuyến. Để mở điểm danh QR trực tuyến cho học sinh tự quét, hãy bật kết nối đám mây trong Cài đặt → Kết nối dịch vụ.',
      );
      return;
    }
    setSaving(true);
    try {
      if (currentSession.qrActive) {
        await closeAttendanceQRSession(classroom.id, currentSession);
      } else {
        await openAttendanceQRSession(classroom, currentSession, qrMinutes);
      }
      await onRefresh();
    } catch (err) {
      setQrNotice(err instanceof Error ? err.message : 'Không thể mở phiên QR.');
    } finally {
      setSaving(false);
    }
  };

  const sessionStats = useMemo(() => {
    const counts: Record<AttendanceStatus | 'unmarked', number> = {
      present: 0,
      absent: 0,
      excused: 0,
      late: 0,
      left_early: 0,
      unmarked: 0,
    };
    if (!currentSession) return counts;
    for (const m of activeMembers) {
      const entry =
        currentSession.records[m.studentUid || ''] || currentSession.records[m.id];
      if (entry?.status) counts[entry.status]++;
      else counts.unmarked++;
    }
    return counts;
  }, [currentSession, activeMembers]);

  // Overall attendance rate per student in filtered period
  const studentRates = useMemo(() => {
    const map = new Map<string, number | null>();
    if (filteredSessions.length === 0) return map;
    for (const m of activeMembers) {
      let present = 0;
      let counted = 0;
      for (const s of filteredSessions) {
        const entry = s.records[m.studentUid || ''] || s.records[m.id];
        if (!entry) continue;
        counted++;
        if (
          entry.status === 'present' ||
          entry.status === 'late' ||
          entry.status === 'left_early'
        ) {
          present++;
        }
      }
      map.set(m.id, counted > 0 ? Math.round((present / counted) * 100) : null);
    }
    return map;
  }, [activeMembers, filteredSessions]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Điểm danh lớp {classroom.name}
          </h3>
          <p className="text-sm text-slate-600">
            Ghi nhận chuyên cần theo từng buổi học, lưu ghi chú cho từng học sinh và xuất báo cáo chuyên cần Excel / PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {(
              [
                {id: 'all', label: 'Tất cả'},
                {id: 'week', label: '7 ngày qua'},
                {id: 'month', label: 'Tháng này'},
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodFilter(p.id)}
                className={`px-3 py-1.5 rounded-lg transition ${
                  periodFilter === p.id ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => exportAttendanceExcel(classroom, activeMembers, filteredSessions)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-4 h-4 text-[#059669]" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => printAttendancePDF(classroom, activeMembers, filteredSessions)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="w-4 h-4 text-[#2563EB]" />
            PDF / In
          </button>
        </div>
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

      {qrNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {qrNotice}
        </div>
      )}

      {filteredSessions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <p className="font-bold text-lg text-[#0F172A]">Chưa có buổi điểm danh nào trong giai đoạn này.</p>
          <p className="text-sm text-slate-600">
            Tạo buổi điểm danh ở khung phía trên để bắt đầu ghi nhận chuyên cần cục bộ.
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
              {filteredSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatDateVi(s.date)} — {s.lessonTitle || 'Buổi học'}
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

              {isCloudSignedIn && !currentSession?.qrActive && (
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
                    : isCloudSignedIn
                      ? 'bg-[#1E40AF] hover:bg-blue-900'
                      : 'bg-slate-600 hover:bg-slate-700'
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
                    {isCloudSignedIn ? 'Mở điểm danh QR' : 'QR trực tuyến (tùy chọn)'}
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
                  Học sinh thuộc danh sách lớp quét mã QR hoặc nhập mã trên trong mục Lớp học để tự điểm danh.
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

          {/* Session Summary Strip (includes Chưa điểm danh) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {STATUS_ORDER.map((st) => (
              <div
                key={st}
                className={`rounded-xl border px-3.5 py-2.5 ${ATTENDANCE_STATUS_META[st].badgeClass}`}
              >
                <div className="text-xs font-semibold">{ATTENDANCE_STATUS_META[st].label}</div>
                <div className="text-2xl font-extrabold font-mono-tabular">{sessionStats[st]}</div>
              </div>
            ))}
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-700">
              <div className="text-xs font-semibold">Chưa điểm danh</div>
              <div className="text-2xl font-extrabold font-mono-tabular">{sessionStats.unmarked}</div>
            </div>
          </div>

          {/* Roster Table with Inline Notes */}
          {activeMembers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
              Lớp chưa có học sinh. Hãy thêm học sinh trong mục Học sinh trước khi điểm danh.
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-sm text-slate-600">
                    <th className="py-3 px-4 font-bold">STT</th>
                    <th className="py-3 px-4 font-bold">Học sinh</th>
                    <th className="py-3 px-4 font-bold text-center">Chuyên cần</th>
                    <th className="py-3 px-4 font-bold">Trạng thái buổi học</th>
                    <th className="py-3 px-4 font-bold">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeMembers.map((m, idx) => {
                    const entry =
                      currentSession?.records[m.studentUid || ''] ||
                      currentSession?.records[m.id];
                    const rate = studentRates.get(m.id);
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
                        <td className="py-3 px-4 text-center font-mono-tabular text-sm font-bold text-[#1E40AF]">
                          {rate !== null && rate !== undefined ? `${rate}%` : '—'}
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
                                  onClick={() => void handleSetMemberRecord(m, st)}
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
                        <td className="py-3 px-4 min-w-[180px]">
                          <input
                            value={noteDrafts[m.id] || ''}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({...prev, [m.id]: e.target.value}))
                            }
                            onBlur={() => void handleSaveNoteBlur(m)}
                            placeholder="VD: Xin phép nghỉ ốm..."
                            className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-xs outline-none focus:border-[#2563EB] focus:bg-white"
                          />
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
