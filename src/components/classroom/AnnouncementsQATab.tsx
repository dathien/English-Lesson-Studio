import React, {useMemo, useState} from 'react';
import {
  Check,
  Copy,
  HelpCircle,
  Megaphone,
  MessageSquarePlus,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  ClassAnnouncement,
  ClassMember,
  Classroom,
} from '../../types/classroom';
import {
  addAnnouncementReply,
  deleteClassAnnouncement,
  saveClassAnnouncement,
} from '../../services/classroomStore';
import {useAuth} from '../../contexts/AuthContext';

interface AnnouncementsQATabProps {
  classroom: Classroom;
  members: ClassMember[];
  announcements: ClassAnnouncement[];
  onRefresh: () => Promise<void>;
}

export const AnnouncementsQATab: React.FC<AnnouncementsQATabProps> = ({
  classroom,
  members,
  announcements,
  onRefresh,
}) => {
  const {profile, isCloudSignedIn} = useAuth();
  const [filterKind, setFilterKind] = useState<'all' | 'announcement' | 'qa'>('all');
  const [kind, setKind] = useState<'announcement' | 'qa'>('announcement');
  const [targetScope, setTargetScope] = useState<'class' | 'student' | 'parent'>('class');
  const [targetStudentId, setTargetStudentId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );

  const filtered = useMemo(
    () =>
      announcements.filter((item) => {
        if (filterKind !== 'all' && item.kind !== filterKind) return false;
        return true;
      }),
    [announcements, filterKind],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      const targetStu = activeMembers.find((m) => m.id === targetStudentId);
      await saveClassAnnouncement({
        classId: classroom.id,
        teacherId: classroom.teacherId,
        authorName: profile?.displayName || classroom.teacherName || 'Giáo viên',
        kind,
        targetScope,
        targetStudentId: targetScope === 'student' ? targetStu?.id : undefined,
        targetStudentName: targetScope === 'student' ? targetStu?.fullName : undefined,
        lessonTitle: lessonTitle.trim() || undefined,
        title: title.trim(),
        content: content.trim(),
        deliveryStatus: isCloudSignedIn ? 'sent_online' : 'draft_local',
      });
      setTitle('');
      setContent('');
      setLessonTitle('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleAddReply = async (item: ClassAnnouncement) => {
    const body = (replyDrafts[item.id] || '').trim();
    if (!body) return;
    await addAnnouncementReply(item, {
      authorId: profile?.uid || classroom.teacherId,
      authorName: profile?.displayName || classroom.teacherName || 'Giáo viên',
      authorRole: 'teacher',
      content: body,
    });
    setReplyDrafts((prev) => ({...prev, [item.id]: ''}));
    await onRefresh();
  };

  const handleCopyManual = (item: ClassAnnouncement) => {
    const header =
      item.kind === 'qa'
        ? `[HỎI ĐÁP - LỚP ${classroom.name}] ${item.title}`
        : `[THÔNG BÁO - LỚP ${classroom.name}] ${item.title}`;
    const targetText =
      item.targetScope === 'parent'
        ? 'Kính gửi Quý Phụ huynh'
        : item.targetScope === 'student' && item.targetStudentName
          ? `Gửi học sinh ${item.targetStudentName}`
          : `Gửi cả lớp ${classroom.name}`;
    const fullText = `${header}\n${targetText}\n\n${item.content}`;
    navigator.clipboard?.writeText(fullText).catch(() => {});
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDeleteConfirmed = async (id: string) => {
    await deleteClassAnnouncement(id);
    setConfirmDeleteId(null);
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-extrabold text-[#0F172A]">
            Hỏi đáp &amp; Thông báo — Lớp {classroom.name}
          </h3>
          <p className="text-sm text-slate-600">
            Soạn thông báo gửi lớp, học sinh hoặc phụ huynh và quản lý trao đổi hỏi đáp theo từng bài học.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
          {(
            [
              {id: 'all', label: `Tất cả (${announcements.length})`},
              {
                id: 'announcement',
                label: `Thông báo (${announcements.filter((a) => a.kind === 'announcement').length})`,
              },
              {
                id: 'qa',
                label: `Hỏi đáp (${announcements.filter((a) => a.kind === 'qa').length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterKind(f.id)}
              className={`px-3 py-1.5 rounded-lg transition ${
                filterKind === f.id ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Honest Offline Notice */}
      {!isCloudSignedIn && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-slate-700">
          Đang hoạt động ở chế độ <strong>cục bộ trên thiết bị</strong>. Các thông báo tạo mới sẽ được lưu ở trạng thái{' '}
          <strong>Bản nháp cục bộ (chưa gửi trực tuyến)</strong> — bạn có thể bấm{' '}
          <strong>Sao chép để gửi thủ công</strong> qua Zalo/Email hoặc bật kết nối đám mây trong Cài đặt khi cần gửi trực tuyến.
        </div>
      )}

      {/* Compose Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-2 font-bold text-base text-[#0F172A]">
          <MessageSquarePlus className="w-5 h-5 text-[#2563EB]" />
          Soạn thông báo hoặc chủ đề hỏi đáp mới
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Loại nội dung</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'announcement' | 'qa')}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
            >
              <option value="announcement">Thông báo lớp học</option>
              <option value="qa">Hỏi đáp theo bài học</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Đối tượng nhận</label>
            <select
              value={targetScope}
              onChange={(e) =>
                setTargetScope(e.target.value as 'class' | 'student' | 'parent')
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
            >
              <option value="class">Cả lớp {classroom.name}</option>
              <option value="parent">Phụ huynh lớp {classroom.name}</option>
              <option value="student">Một học sinh cụ thể</option>
            </select>
          </div>

          {targetScope === 'student' ? (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Chọn học sinh</label>
              <select
                value={targetStudentId}
                onChange={(e) => setTargetStudentId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">-- Chọn học sinh --</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Gắn tên bài học / Unit (tùy chọn)
              </label>
              <input
                value={lessonTitle}
                onChange={(e) => setLessonTitle(e.target.value)}
                placeholder="VD: Unit 2 – Humans & Environment"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="sm:col-span-3">
            <label className="block text-sm font-semibold text-slate-700 mb-1">Tiêu đề</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Nhắc nhở hoàn thành bài tập Reading Unit 2 trước Thứ Sáu"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-sm font-semibold text-slate-700 mb-1">Nội dung chi tiết</label>
            <textarea
              required
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Nhập nội dung thông báo, lưu ý ôn tập hoặc câu hỏi thảo luận..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {saving
              ? 'Đang lưu...'
              : isCloudSignedIn
                ? 'Đăng thông báo trực tuyến'
                : 'Lưu bản nháp thông báo'}
          </button>
        </div>
      </form>

      {/* Feed */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Megaphone className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="font-bold text-slate-700">Chưa có thông báo hoặc mục hỏi đáp nào.</p>
          <p className="text-sm text-slate-500">
            Sử dụng khung phía trên để tạo thông báo cho lớp, phụ huynh hoặc ghi lại câu hỏi theo bài học.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold ${
                        item.kind === 'qa'
                          ? 'bg-violet-50 border-violet-200 text-violet-800'
                          : 'bg-blue-50 border-blue-200 text-[#1E40AF]'
                      }`}
                    >
                      {item.kind === 'qa' ? (
                        <HelpCircle className="w-3.5 h-3.5" />
                      ) : (
                        <Megaphone className="w-3.5 h-3.5" />
                      )}
                      {item.kind === 'qa' ? 'Hỏi đáp' : 'Thông báo'}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                      {item.targetScope === 'parent'
                        ? 'Phụ huynh'
                        : item.targetScope === 'student'
                          ? `HS: ${item.targetStudentName || 'Cá nhân'}`
                          : 'Cả lớp'}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 font-semibold ${
                        item.deliveryStatus === 'sent_online'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {item.deliveryStatus === 'sent_online'
                        ? 'Đã gửi trực tuyến'
                        : 'Bản nháp cục bộ (chưa gửi trực tuyến)'}
                    </span>
                    <span className="text-slate-500">
                      {new Date(item.createdAtMs).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  <h4 className="font-display text-lg font-bold text-[#0F172A]">{item.title}</h4>
                  {item.lessonTitle && (
                    <div className="text-xs font-semibold text-[#2563EB]">
                      Bài học liên quan: {item.lessonTitle}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyManual(item)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Đã sao chép
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Sao chép gửi thủ công
                      </>
                    )}
                  </button>
                  {confirmDeleteId === item.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteConfirmed(item.id)}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white"
                      >
                        Xóa
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="p-1.5 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50"
                      title="Xóa"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-base text-slate-800 whitespace-pre-wrap leading-relaxed">
                {item.content}
              </p>

              {/* Replies Thread */}
              <div className="border-t border-slate-100 pt-3 space-y-2.5">
                {item.replies.length > 0 && (
                  <div className="space-y-2 pl-3 border-l-2 border-blue-200">
                    {item.replies.map((rep) => (
                      <div key={rep.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                        <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                          <span className="font-bold text-slate-800">{rep.authorName}</span>
                          <span>{new Date(rep.createdAtMs).toLocaleString('vi-VN')}</span>
                        </div>
                        <div className="text-slate-800">{rep.content}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    value={replyDrafts[item.id] || ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({...prev, [item.id]: e.target.value}))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddReply(item);
                      }
                    }}
                    placeholder="Viết phản hồi / giải đáp..."
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddReply(item)}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Phản hồi
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
