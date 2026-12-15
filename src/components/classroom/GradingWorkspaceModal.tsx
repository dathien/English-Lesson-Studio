import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FileText,
  History,
  Highlighter,
  Mic,
  Paperclip,
  PenTool,
  RotateCcw,
  Save,
  Send,
  Square,
  X,
} from 'lucide-react';
import type {
  AssignmentSubmission,
  AttachmentFileMeta,
  ClassAssignment,
} from '../../types/classroom';
import {SUBMISSION_STATUS_META} from '../../types/classroom';
import {DEFAULT_SPEAKING_RUBRIC, DEFAULT_WRITING_RUBRIC} from '../../types/lesson';
import {
  gradeSubmission,
  loadSubmissionBinaryBlob,
  saveSubmissionBinaryFile,
} from '../../services/classroomStore';

interface GradingWorkspaceModalProps {
  assignment: ClassAssignment;
  submissions: AssignmentSubmission[];
  initialIndex?: number;
  teacherName?: string;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

const FEEDBACK_BANK = [
  'Bài làm tốt, nắm vững kiến thức trọng tâm và trình bày rõ ràng.',
  'Cần chú ý lại thì động từ và sự hòa hợp chủ ngữ – động từ.',
  'Phát âm khá rõ ràng, cần nhấn mạnh hơn âm cuối (/s/, /t/, /ed/) và trọng âm từ.',
  'Bài viết đủ ý, bố cục mạch lạc; nên dùng thêm từ nối (Moreover, However, Therefore).',
  'Cần đọc kỹ yêu cầu đề và kiểm tra lại các câu đã làm sai trước khi nộp lại.',
];

interface ResolvedAttachment {
  meta: AttachmentFileMeta;
  url: string;
}

export const GradingWorkspaceModal: React.FC<GradingWorkspaceModalProps> = ({
  assignment,
  submissions,
  initialIndex = 0,
  teacherName = 'Giáo viên',
  onClose,
  onUpdated,
}) => {
  const [idx, setIdx] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, submissions.length - 1)),
  );
  const current = submissions[idx];

  const rubricCriteria = useMemo(() => {
    if (assignment.contentSnapshot.speakingPrompt?.rubricCriteria?.length) {
      return assignment.contentSnapshot.speakingPrompt.rubricCriteria;
    }
    if (assignment.contentSnapshot.writingPrompt?.rubricCriteria?.length) {
      return assignment.contentSnapshot.writingPrompt.rubricCriteria;
    }
    if (assignment.skill === 'speaking') return DEFAULT_SPEAKING_RUBRIC;
    if (assignment.skill === 'writing') return DEFAULT_WRITING_RUBRIC;
    return [];
  }, [assignment]);

  const [teacherScore, setTeacherScore] = useState<number>(() =>
    typeof current?.teacherScore === 'number'
      ? current.teacherScore
      : (current?.autoScore ?? current?.aiSuggestedScore ?? 0),
  );
  const [teacherFeedback, setTeacherFeedback] = useState<string>(
    current?.teacherFeedback || '',
  );
  const [editReason, setEditReason] = useState('');
  const [rubricScores, setRubricScores] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const r of current?.rubricScores || []) {
      map[r.criterionId] = r.score;
    }
    return map;
  });

  // Rich teacher attachments, voice feedback & image annotation
  const [resolvedAttachments, setResolvedAttachments] = useState<ResolvedAttachment[]>([]);
  const [activeImageUrl, setActiveImageUrl] = useState<string | null>(null);
  const [annotationTool, setAnnotationTool] = useState<'pen' | 'highlight'>('pen');
  const [annotationDataUrl, setAnnotationDataUrl] = useState<string | undefined>(
    current?.annotationDataUrl,
  );
  const [teacherAudioBlobId, setTeacherAudioBlobId] = useState<string | undefined>(
    current?.teacherAudioFeedbackBlobId,
  );
  const [teacherAudioUrl, setTeacherAudioUrl] = useState<string | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [correctionAttachment, setCorrectionAttachment] = useState<AttachmentFileMeta | undefined>(
    current?.teacherCorrectionAttachment,
  );
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const correctionInputRef = useRef<HTMLInputElement | null>(null);

  // Load student binary attachments + teacher audio feedback blob for current submission
  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    const objectUrls: string[] = [];

    const loadMedia = async () => {
      const list: ResolvedAttachment[] = [];
      for (const meta of current.attachments || []) {
        let url = meta.dataUrl || '';
        if (!url && meta.blobId) {
          const blob = await loadSubmissionBinaryBlob(meta.blobId);
          if (blob) {
            url = URL.createObjectURL(blob);
            objectUrls.push(url);
          }
        }
        if (url) list.push({meta, url});
      }
      if (!cancelled) {
        setResolvedAttachments(list);
        const firstImg = list.find((item) => item.meta.mimeType.startsWith('image/'));
        setActiveImageUrl(firstImg ? firstImg.url : null);
      }

      if (current.teacherAudioFeedbackBlobId) {
        const blob = await loadSubmissionBinaryBlob(current.teacherAudioFeedbackBlobId);
        if (blob && !cancelled) {
          const u = URL.createObjectURL(blob);
          objectUrls.push(u);
          setTeacherAudioUrl(u);
        }
      } else if (!cancelled) {
        setTeacherAudioUrl(null);
      }
    };

    void loadMedia();
    return () => {
      cancelled = true;
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [current?.id]);

  // Draw active student image (+ saved annotation) onto annotation canvas
  useEffect(() => {
    if (!activeImageUrl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxW = 720;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = Math.max(320, Math.round(img.width * scale));
      canvas.height = Math.max(220, Math.round(img.height * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (annotationDataUrl) {
        const overlay = new Image();
        overlay.onload = () => ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height);
        overlay.src = annotationDataUrl;
      }
    };
    img.src = activeImageUrl;
  }, [activeImageUrl, current?.id]);

  const loadSubmissionAt = (nextIdx: number) => {
    const item = submissions[nextIdx];
    if (!item) return;
    setIdx(nextIdx);
    setTeacherScore(
      typeof item.teacherScore === 'number'
        ? item.teacherScore
        : (item.autoScore ?? item.aiSuggestedScore ?? 0),
    );
    setTeacherFeedback(item.teacherFeedback || '');
    setEditReason('');
    setAnnotationDataUrl(item.annotationDataUrl);
    setTeacherAudioBlobId(item.teacherAudioFeedbackBlobId);
    setCorrectionAttachment(item.teacherCorrectionAttachment);
    const map: Record<string, number> = {};
    for (const r of item.rubricScores || []) map[r.criterionId] = r.score;
    setRubricScores(map);
    setShowHistory(false);
    setToast(null);
  };

  if (!current) return null;

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleCanvasDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (annotationTool === 'pen') {
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 16;
      ctx.globalAlpha = 0.35;
    }
  };

  const handleCanvasMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleCanvasUp = () => {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) ctx.globalAlpha = 1;
    try {
      setAnnotationDataUrl(canvasRef.current.toDataURL('image/png'));
    } catch {
      // ignore tainted canvas
    }
  };

  const handleResetAnnotation = () => {
    setAnnotationDataUrl(undefined);
    if (!activeImageUrl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = activeImageUrl;
  };

  const toggleVoiceRecording = async () => {
    if (isRecordingVoice) {
      mediaRecorderRef.current?.stop();
      setIsRecordingVoice(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const rec = new MediaRecorder(stream);
      audioChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {type: rec.mimeType || 'audio/webm'});
        const saved = await saveSubmissionBinaryFile(
          blob,
          `NhanXet_${current.studentName}_${Date.now()}.webm`,
        );
        setTeacherAudioBlobId(saved.blobId);
        setTeacherAudioUrl(URL.createObjectURL(blob));
        setToast('Đã lưu bản ghi âm nhận xét của giáo viên.');
      };
      rec.start();
      mediaRecorderRef.current = rec;
      setIsRecordingVoice(true);
    } catch {
      setToast('Không thể truy cập micro. Hãy cấp quyền micro trên trình duyệt.');
    }
  };

  const handleUploadCorrectionFile = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const meta = await saveSubmissionBinaryFile(f, f.name);
    setCorrectionAttachment(meta);
    setToast(`Đã đính kèm tệp sửa bài: ${meta.name}`);
    if (correctionInputRef.current) correctionInputRef.current.value = '';
  };

  const handleSave = async (status: 'graded' | 'returned' | 'retry_requested') => {
    setSaving(true);
    setToast(null);
    try {
      const rubricArr = rubricCriteria.map((c) => ({
        criterionId: c.id,
        score: rubricScores[c.id] || 0,
      }));
      await gradeSubmission(current.classId, current.id, {
        teacherScore: Math.max(0, Math.min(current.maxScore, Number(teacherScore))),
        teacherFeedback,
        rubricScores: rubricArr.length > 0 ? rubricArr : undefined,
        status,
        teacherAudioFeedbackBlobId: teacherAudioBlobId,
        teacherCorrectionAttachment: correctionAttachment,
        annotationDataUrl,
        editedBy: teacherName,
        editReason: editReason.trim() || undefined,
      });
      await onUpdated();
      setEditReason('');
      setToast(
        status === 'returned'
          ? 'Đã lưu điểm và trả bài cho học sinh.'
          : status === 'retry_requested'
            ? 'Đã gửi yêu cầu sửa và nộp lại bài cho học sinh.'
            : 'Đã lưu nháp kết quả chấm của giáo viên.',
      );
    } finally {
      setSaving(false);
    }
  };

  const applyRubricTotal = (nextMap: Record<string, number>) => {
    setRubricScores(nextMap);
    const total = rubricCriteria.reduce((s, c) => s + (nextMap[c.id] || 0), 0);
    const maxRubric = rubricCriteria.reduce((s, c) => s + c.maxScore, 0);
    if (maxRubric > 0) {
      setTeacherScore(Number(((total / maxRubric) * current.maxScore).toFixed(1)));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F8FAFC]">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#2563EB]">
            Chấm bài tuần tự ({idx + 1}/{submissions.length}) · {assignment.title}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-0.5">
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">
              {current.studentName}
            </h2>
            <span
              className={`rounded-lg border px-2.5 py-0.5 text-xs font-bold ${SUBMISSION_STATUS_META[current.status].badgeClass}`}
            >
              {SUBMISSION_STATUS_META[current.status].label}
            </span>
            <span className="text-xs text-slate-500">
              Lần nộp #{current.attemptNumber} ·{' '}
              {new Date(current.submittedAtMs || current.createdAtMs).toLocaleString('vi-VN')}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {((current.versionHistory && current.versionHistory.length > 0) ||
            (current.gradeHistory && current.gradeHistory.length > 0)) && (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                showHistory
                  ? 'border-[#2563EB] bg-blue-50 text-[#1E40AF]'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <History className="w-4 h-4" />
              Lịch sử ({(current.versionHistory?.length || 0) + (current.gradeHistory?.length || 0)})
            </button>
          )}
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => loadSubmissionAt(idx - 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
            Bài trước
          </button>
          <button
            type="button"
            disabled={idx >= submissions.length - 1}
            onClick={() => loadSubmissionAt(idx + 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40"
          >
            Bài tiếp
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white"
          >
            <X className="w-4 h-4" />
            Đóng
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Student Work & Live Image Annotation */}
          <div className="lg:col-span-7 space-y-4">
            {showHistory && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 space-y-3 text-sm">
                <div className="font-bold text-[#1E40AF]">
                  Lịch sử phiên bản nộp bài & chỉnh sửa điểm
                </div>
                {current.versionHistory && current.versionHistory.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-700">Các lần nộp trước:</div>
                    {current.versionHistory.map((v, i) => (
                      <div key={i} className="rounded-lg bg-white border border-slate-200 px-3 py-1.5">
                        Lần #{v.attemptNumber} · {new Date(v.submittedAtMs).toLocaleString('vi-VN')} ·
                        Điểm: {typeof v.teacherScore === 'number' ? v.teacherScore : (v.autoScore ?? 'Chưa chấm')}
                      </div>
                    ))}
                  </div>
                )}
                {current.gradeHistory && current.gradeHistory.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-700">Lịch sử thay đổi điểm:</div>
                    {current.gradeHistory.map((g, i) => (
                      <div key={i} className="rounded-lg bg-white border border-slate-200 px-3 py-1.5">
                        {new Date(g.editedAtMs).toLocaleString('vi-VN')} · {g.editedBy}:{' '}
                        <strong>{g.previousScore ?? '—'} → {g.newScore}</strong>
                        {g.reason ? ` (${g.reason})` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <h3 className="font-bold text-base text-[#0F172A]">Chi tiết bài làm của học sinh</h3>

              {/* Student Image Annotation Canvas */}
              {activeImageUrl && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[#0F172A]">
                      Chấm trực tiếp trên ảnh bài làm
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAnnotationTool('pen')}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                          annotationTool === 'pen'
                            ? 'bg-rose-600 text-white'
                            : 'bg-white border border-slate-300 text-slate-700'
                        }`}
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        Bút đỏ
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnnotationTool('highlight')}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                          annotationTool === 'highlight'
                            ? 'bg-amber-400 text-slate-900'
                            : 'bg-white border border-slate-300 text-slate-700'
                        }`}
                      >
                        <Highlighter className="w-3.5 h-3.5" />
                        Tô sáng
                      </button>
                      <button
                        type="button"
                        onClick={handleResetAnnotation}
                        className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        Xóa nét vẽ
                      </button>
                    </div>
                  </div>
                  <div className="overflow-auto rounded-lg border border-slate-300 bg-white">
                    <canvas
                      ref={canvasRef}
                      onPointerDown={handleCanvasDown}
                      onPointerMove={handleCanvasMove}
                      onPointerUp={handleCanvasUp}
                      onPointerLeave={handleCanvasUp}
                      className="max-w-full h-auto cursor-crosshair touch-none block mx-auto"
                    />
                  </div>
                </div>
              )}

              {/* Student Uploaded Attachments */}
              {resolvedAttachments.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-bold text-slate-700">
                    Tệp bài làm học sinh đã nộp ({resolvedAttachments.length}):
                  </div>
                  <div className="space-y-2">
                    {resolvedAttachments.map(({meta, url}) => {
                      if (meta.mimeType.startsWith('image/')) {
                        return (
                          <div
                            key={meta.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5 bg-slate-50"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={url}
                                alt={meta.name}
                                className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                              />
                              <span className="text-sm font-semibold truncate">{meta.name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveImageUrl(url)}
                              className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white"
                            >
                              Chấm trên ảnh
                            </button>
                          </div>
                        );
                      }
                      if (meta.mimeType.startsWith('audio/')) {
                        return (
                          <div key={meta.id} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                            <div className="text-sm font-semibold">{meta.name}</div>
                            <audio controls src={url} className="w-full h-10" />
                          </div>
                        );
                      }
                      if (meta.mimeType.startsWith('video/')) {
                        return (
                          <div key={meta.id} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                            <div className="text-sm font-semibold">{meta.name}</div>
                            <video controls src={url} className="w-full max-h-64 rounded-lg bg-black" />
                          </div>
                        );
                      }
                      return (
                        <a
                          key={meta.id}
                          href={url}
                          download={meta.name}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-[#1E40AF] hover:bg-blue-50"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <FileText className="w-4 h-4 shrink-0" />
                            {meta.name}
                          </span>
                          <Download className="w-4 h-4 shrink-0" />
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {current.speakingAudioUrl && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-2">
                  <div className="text-sm font-bold text-[#1E40AF]">Bản ghi âm bài nói / phát âm:</div>
                  <audio controls src={current.speakingAudioUrl} className="w-full h-10" />
                  {current.pronunciationSummary && (
                    <div className="text-sm text-slate-700 space-y-1">
                      {typeof current.pronunciationSummary.overallScore100 === 'number' && (
                        <div>
                          Điểm gợi ý phát âm:{' '}
                          <strong>{current.pronunciationSummary.overallScore100}/100</strong> (
                          {current.pronunciationSummary.scale10Score}/10)
                        </div>
                      )}
                      {current.pronunciationSummary.transcript && (
                        <div>Nội dung nghe được: &ldquo;{current.pronunciationSummary.transcript}&rdquo;</div>
                      )}
                      {current.pronunciationSummary.feedbackVi && (
                        <div>Ghi chú phân tích: {current.pronunciationSummary.feedbackVi}</div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {current.writingText && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                  <div className="text-sm font-bold text-slate-700">
                    Bài viết ({current.writingText.trim().split(/\s+/).length} từ):
                  </div>
                  <div className="whitespace-pre-wrap text-base leading-relaxed text-slate-900">
                    {current.writingText}
                  </div>
                </div>
              )}

              {assignment.contentSnapshot.questions.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-sm font-bold text-slate-700">Câu trả lời của học sinh:</div>
                  {assignment.contentSnapshot.questions.map((q, qIdx) => {
                    const studentAns = current.answers?.[q.id] || '(Bỏ trống)';
                    return (
                      <div key={q.id} className="rounded-xl border border-slate-200 p-3 text-sm space-y-1">
                        <div className="font-semibold text-slate-900">
                          Câu {qIdx + 1}: {q.prompt.replace(/<[^>]+>/g, '')}
                        </div>
                        <div>
                          HS trả lời: <strong className="text-[#1E40AF]">{studentAns}</strong>
                        </div>
                        {q.correctAnswer && (
                          <div className="text-emerald-700">Đáp án chuẩn: {q.correctAnswer}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Official Teacher Grading, Rubric, Voice Feedback & Correction File */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <h3 className="font-bold text-base text-[#0F172A]">Chấm điểm chính thức của Giáo viên</h3>

              <div className="grid grid-cols-2 gap-2.5 text-sm">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-slate-600">Điểm tự động / Gợi ý</div>
                  <div className="text-lg font-extrabold font-mono-tabular text-slate-800 mt-0.5">
                    {typeof current.autoScore === 'number'
                      ? `${current.autoScore}/${current.maxScore}`
                      : typeof current.aiSuggestedScore === 'number'
                        ? `${current.aiSuggestedScore}/${current.maxScore}`
                        : 'Chưa có'}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <div className="text-[#1E40AF] font-semibold">Điểm chính thức GV</div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <input
                      type="number"
                      step={0.25}
                      min={0}
                      max={current.maxScore}
                      value={teacherScore}
                      onChange={(e) => setTeacherScore(Number(e.target.value))}
                      className="w-20 rounded-lg border border-blue-300 bg-white px-2 py-1 text-lg font-extrabold font-mono-tabular text-[#1E40AF]"
                    />
                    <span className="font-bold text-[#1E40AF]">/ {current.maxScore}</span>
                  </div>
                </div>
              </div>

              {rubricCriteria.length > 0 && (
                <div className="space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="text-sm font-bold text-slate-700">
                    Bảng tiêu chí chấm điểm ({rubricCriteria.length} tiêu chí):
                  </div>
                  {rubricCriteria.map((c) => (
                    <div key={c.id} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold">{c.name}</span>
                        <span className="font-mono-tabular font-bold text-[#2563EB]">
                          {(rubricScores[c.id] || 0).toFixed(1)}/{c.maxScore}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={c.maxScore}
                        step={0.5}
                        value={rubricScores[c.id] || 0}
                        onChange={(e) =>
                          applyRubricTotal({
                            ...rubricScores,
                            [c.id]: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#2563EB]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Reusable Feedback Bank */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-slate-700">Nhận xét của giáo viên</label>
                <div className="flex flex-wrap gap-1.5">
                  {FEEDBACK_BANK.map((tpl, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() =>
                        setTeacherFeedback((prev) => (prev ? `${prev}\n${tpl}` : tpl))
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 text-left"
                    >
                      + {tpl.slice(0, 42)}...
                    </button>
                  ))}
                </div>
                <textarea
                  rows={4}
                  value={teacherFeedback}
                  onChange={(e) => setTeacherFeedback(e.target.value)}
                  placeholder="Nhập nhận xét chi tiết và hướng dẫn cải thiện cho học sinh..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-base outline-none focus:border-[#2563EB]"
                />
              </div>

              {/* Teacher Voice Feedback & Correction File */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleVoiceRecording()}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                      isRecordingVoice
                        ? 'bg-rose-600 text-white'
                        : 'bg-white border border-slate-300 text-slate-700 hover:bg-blue-50'
                    }`}
                  >
                    {isRecordingVoice ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {isRecordingVoice ? 'Dừng ghi âm' : 'Ghi âm nhận xét'}
                  </button>
                  <button
                    type="button"
                    onClick={() => correctionInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-blue-50"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    Đính kèm tệp sửa bài
                  </button>
                  <input
                    ref={correctionInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,image/*,audio/*"
                    className="hidden"
                    onChange={(e) => void handleUploadCorrectionFile(e.target.files)}
                  />
                </div>
                {teacherAudioUrl && (
                  <audio controls src={teacherAudioUrl} className="w-full h-9" />
                )}
                {correctionAttachment && (
                  <div className="text-xs font-semibold text-[#1E40AF] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Tệp sửa bài: {correctionAttachment.name}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Ghi chú lý do chấm / điều chỉnh điểm (tùy chọn)
                </label>
                <input
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="VD: Cộng điểm ý tưởng sáng tạo ở đoạn kết..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#2563EB]"
                />
              </div>

              {toast && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {toast}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('graded')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2563EB] bg-blue-50 py-2.5 text-sm font-bold text-[#1E40AF] hover:bg-blue-100"
                >
                  <Save className="w-4 h-4" />
                  Lưu nháp chấm
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('returned')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <Send className="w-4 h-4" />
                  Trả bài cho HS
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('retry_requested')}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100"
                >
                  <RotateCcw className="w-4 h-4" />
                  Yêu cầu học sinh sửa và nộp lại
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
