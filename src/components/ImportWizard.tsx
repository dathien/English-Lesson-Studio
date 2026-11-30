import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileText,
  FolderOpen,
  Headphones,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type {
  ActivityType,
  EducationLevel,
  Grade,
  LessonProject,
  ParsedDocumentDraft,
  QuestionType,
  SkillCategory,
} from '../types/lesson';
import {
  ACTIVITY_LABELS,
  EDUCATION_LEVEL_SHORT,
  getEducationLevelFromGrade,
  GRADES_BY_LEVEL,
  SKILL_LABELS,
} from '../types/lesson';
import {
  convertDraftToLesson,
  parseStructuredEnglishText,
  processUploadedFiles,
} from '../services/documentParser';
import {
  extractFilesFromDataTransfer,
  getFileFingerprint,
  hasFileTransferPayload,
  SUPPORTED_FILE_ACCEPT,
  SUPPORTED_FORMATS_TEXT,
  validateUploadFiles,
  type RejectedUploadFile,
  type ValidatedUploadFile,
} from '../utils/fileUpload';
import {CompactAnswerEditor} from './editor/CompactAnswerEditor';
import {TransformationFieldsEditor} from './editor/TransformationFieldsEditor';
import {inferTransformationMeta} from '../services/sentenceTransformationEngine';

interface ImportWizardProps {
  defaultGrade: Grade;
  defaultSkill?: SkillCategory;
  aiAvailable: boolean;
  onLessonCreated: (lesson: LessonProject, openMode: 'editor' | 'present') => void;
  onGradeChange?: (grade: Grade) => void;
}

const LESSON_TYPE_OPTIONS: Array<{value: '' | ActivityType; label: string}> = [
  {value: '', label: 'Tự động theo cấu trúc tài liệu'},
  {value: 'reading_mcq', label: 'Đọc hiểu & Trắc nghiệm'},
  {value: 'listening_mcq', label: 'Nghe hiểu (Listening)'},
  {value: 'speaking_discussion', label: 'Luyện nói & Thảo luận'},
  {value: 'writing_essay', label: 'Luyện viết đoạn / Bài luận'},
  {value: 'grammar_mcq', label: 'Luyện tập Ngữ pháp'},
  {value: 'pron_ed_s', label: 'Phát âm gạch chân / Trọng âm'},
  {value: 'vocab_flashcards', label: 'Từ vựng & Flashcards IPA'},
  {value: 'vocab_matching', label: 'Ghép từ / Nối cặp (Matching)'},
  {value: 'writing_word_order', label: 'Kéo thả sắp xếp từ / câu'},
  {value: 'review_mixed', label: 'Đề ôn tập / Kiểm tra tổng hợp'},
];

const LEVEL_TABS: Array<{id: EducationLevel; label: string; range: string}> = [
  {id: 'primary', label: 'Tiểu học', range: 'Lớp 1–5'},
  {id: 'secondary', label: 'THCS', range: 'Lớp 6–9'},
  {id: 'high_school', label: 'THPT', range: 'Lớp 10–12'},
];

const SAMPLE_PASTE_TEXT = `UNIT 1: PRONUNCIATION & READING PRACTICE (Tiếng Anh 10)
Read the following passage and mark the letter A, B, C, or D on your answer sheet.
Urban rooftop gardens are transforming crowded high-rise districts into cooler, greener neighbourhoods. By collecting rainwater and shading concrete roofs, these shared spaces lower indoor temperatures during hot summer afternoons while giving students hands-on lessons in sustainable food growing.

1. What is one direct environmental benefit of rooftop gardens mentioned in the passage?
A. They increase traffic speed in crowded districts.
B. They lower indoor temperatures and collect rainwater.
C. They replace all public parks in major cities.
D. They eliminate the need for school science labs.
Answer: B
Explanation: Đoạn văn nêu rõ "By collecting rainwater and shading concrete roofs, these shared spaces lower indoor temperatures".

2. Choose the word whose underlined part is pronounced differently:
A. work<u>ed</u>   B. watch<u>ed</u>   C. stopp<u>ed</u>   D. play<u>ed</u>
Answer: D
Explanation: A, B, C phát âm đuôi -ed là /t/; riêng D (played) phát âm là /d/.`;

export const ImportWizard: React.FC<ImportWizardProps> = ({
  defaultGrade,
  defaultSkill,
  aiAvailable,
  onLessonCreated,
  onGradeChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const lastDropGuardRef = useRef<{sig: string; ts: number}>({sig: '', ts: 0});
  const selectedFilesRef = useRef<ValidatedUploadFile[]>([]);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedFiles, setSelectedFiles] = useState<ValidatedUploadFile[]>([]);
  const [pastedText, setPastedText] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [validatingFiles, setValidatingFiles] = useState(false);
  const [supportsDragDrop, setSupportsDragDrop] = useState(true);

  // Default strictly prioritizes THPT (High School) while supporting Primary (1–5) & Secondary (6–9)
  const initialLevel = getEducationLevelFromGrade(defaultGrade);
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(initialLevel);
  const [grade, setGrade] = useState<Grade>(defaultGrade);
  const [autoDetectGrade, setAutoDetectGrade] = useState(true);

  const [skillHint, setSkillHint] = useState<SkillCategory | ''>(defaultSkill || '');
  const [activityHint, setActivityHint] = useState<'' | ActivityType>('');
  const [useAIRefinement, setUseAIRefinement] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState('');
  const [processingProgress, setProcessingProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<ParsedDocumentDraft | null>(null);
  const [gradeConfirmed, setGradeConfirmed] = useState(true);

  useEffect(() => {
    selectedFilesRef.current = selectedFiles;
  }, [selectedFiles]);

  // Detect touch-only devices where desktop drag & drop is not applicable
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const fineMq = window.matchMedia('(any-pointer: fine)');
    const coarseMq = window.matchMedia('(pointer: coarse)');
    const updateCapability = () => {
      const isTouchOnly = coarseMq.matches && !fineMq.matches;
      setSupportsDragDrop(!isTouchOnly);
    };
    updateCapability();
    fineMq.addEventListener?.('change', updateCapability);
    coarseMq.addEventListener?.('change', updateCapability);
    return () => {
      fineMq.removeEventListener?.('change', updateCapability);
      coarseMq.removeEventListener?.('change', updateCapability);
    };
  }, []);

  // Global safeguards while Step 1 is mounted: prevent accidental browser navigation
  // on near-edge drops and guarantee drag highlight never gets stuck.
  useEffect(() => {
    if (step !== 1) {
      dragDepthRef.current = 0;
      setIsDragging(false);
      return;
    }

    const handleWindowDragOver = (e: DragEvent) => {
      if (hasFileTransferPayload(e.dataTransfer)) {
        e.preventDefault();
      }
    };

    const handleWindowDrop = (e: DragEvent) => {
      if (hasFileTransferPayload(e.dataTransfer)) {
        const dropZone = dropZoneRef.current;
        if (!dropZone || !dropZone.contains(e.target as Node | null)) {
          e.preventDefault();
        }
      }
      dragDepthRef.current = 0;
      setIsDragging(false);
    };

    const handleResetDrag = () => {
      dragDepthRef.current = 0;
      setIsDragging(false);
    };

    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('drop', handleWindowDrop);
    window.addEventListener('dragend', handleResetDrag);
    window.addEventListener('blur', handleResetDrag);

    return () => {
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('drop', handleWindowDrop);
      window.removeEventListener('dragend', handleResetDrag);
      window.removeEventListener('blur', handleResetDrag);
    };
  }, [step]);

  useEffect(() => {
    // Keep THPT default synced if settings update before user uploads
    if (step === 1 && selectedFiles.length === 0) {
      setGrade(defaultGrade);
      setEducationLevel(getEducationLevelFromGrade(defaultGrade));
    }
  }, [defaultGrade, step, selectedFiles.length]);

  const handleSelectLevel = (lvl: EducationLevel) => {
    setEducationLevel(lvl);
    const firstGradeInLevel = GRADES_BY_LEVEL[lvl][0];
    setGrade(firstGradeInLevel);
    if (lvl === 'high_school') {
      onGradeChange?.(firstGradeInLevel);
    }
  };

  const handleSelectGrade = (g: Grade) => {
    setGrade(g);
    setEducationLevel(getEducationLevelFromGrade(g));
    if (g >= 10) {
      onGradeChange?.(g);
    }
  };

  const ingestFiles = useCallback(
    async (rawFiles: File[], preRejected: RejectedUploadFile[] = []) => {
      if (processing || validatingFiles) return;
      if (rawFiles.length === 0 && preRejected.length === 0) return;

      setValidatingFiles(true);
      setErrorMsg(null);
      setNoticeMsg(null);

      try {
        const existingFingerprints = new Set(
          selectedFilesRef.current.map((item) => getFileFingerprint(item.file)),
        );
        const {accepted, rejected, duplicateNames} = await validateUploadFiles(
          rawFiles,
          existingFingerprints,
        );
        const allRejected = [...preRejected, ...rejected];

        if (accepted.length > 0) {
          setSelectedFiles((prev) => [...prev, ...accepted]);
        }

        if (allRejected.length > 0) {
          const messages = allRejected.map((r) => r.reason);
          setErrorMsg(messages.join(' '));
        }

        if (duplicateNames.length > 0) {
          const uniqueDupes = Array.from(new Set(duplicateNames));
          setNoticeMsg(
            `Tệp ${uniqueDupes.map((n) => `"${n}"`).join(', ')} đã có sẵn trong danh sách tải lên.`,
          );
        }
      } catch {
        setErrorMsg(
          'Không thể đọc tệp vừa chọn. Vui lòng kiểm tra lại tệp trên thiết bị và thử lại.',
        );
      } finally {
        setValidatingFiles(false);
      }
    },
    [processing, validatingFiles],
  );

  const openFilePicker = useCallback(() => {
    if (processing || validatingFiles) return;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }, [processing, validatingFiles]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    // Always reset value immediately so the user can re-select the exact same file later
    e.target.value = '';
    if (picked.length > 0) {
      void ingestFiles(picked, []);
    }
  };

  const handleDropZoneDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFileTransferPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    if (processing || validatingFiles) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    dragDepthRef.current += 1;
    e.dataTransfer.dropEffect = 'copy';
    setIsDragging(true);
  };

  const handleDropZoneDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFileTransferPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    if (processing || validatingFiles) {
      e.dataTransfer.dropEffect = 'none';
      if (isDragging) setIsDragging(false);
      return;
    }
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDropZoneDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFileTransferPayload(e.dataTransfer) && !isDragging) return;
    e.preventDefault();
    e.stopPropagation();

    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && e.currentTarget.contains(nextTarget)) {
      return;
    }

    if (nextTarget && !e.currentTarget.contains(nextTarget)) {
      dragDepthRef.current = 0;
      setIsDragging(false);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const hasCoords = e.clientX !== 0 || e.clientY !== 0;
    const outsideBox =
      !hasCoords ||
      e.clientX <= rect.left ||
      e.clientX >= rect.right ||
      e.clientY <= rect.top ||
      e.clientY >= rect.bottom;

    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (outsideBox || dragDepthRef.current === 0) {
      dragDepthRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDropZoneDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFileTransferPayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    if (processing || validatingFiles) return;

    const {files, rejected} = extractFilesFromDataTransfer(e.dataTransfer);
    if (files.length === 0 && rejected.length === 0) {
      setErrorMsg(
        `Không nhận diện được tệp hợp lệ từ thao tác kéo thả. Vui lòng nhấn "Chọn tệp" để chọn tệp (${SUPPORTED_FORMATS_TEXT}).`,
      );
      return;
    }

    // Re-entrancy guard against duplicate drop dispatch within 200ms
    const sig = [
      ...files.map((f) => getFileFingerprint(f)),
      ...rejected.map((r) => `rej:${r.name}`),
    ].join('|');
    const now = Date.now();
    if (sig && lastDropGuardRef.current.sig === sig && now - lastDropGuardRef.current.ts < 200) {
      return;
    }
    lastDropGuardRef.current = {sig, ts: now};

    void ingestFiles(files, rejected);
  };

  const handleAnalyze = async () => {
    if (processing || validatingFiles) return;
    if (selectedFiles.length === 0 && pastedText.trim().length < 20) {
      setErrorMsg(
        'Vui lòng tải lên tệp Word (.docx), PDF, ảnh chụp hoặc dán nội dung tài liệu (tối thiểu 20 ký tự).',
      );
      return;
    }

    setProcessing(true);
    setProcessingProgress(8);
    setErrorMsg(null);
    setNoticeMsg(null);
    setStep(2);

    try {
      let result: ParsedDocumentDraft;
      if (selectedFiles.length > 0) {
        const rawFiles = selectedFiles.map((item) => item.file);
        setProcessingStage(
          `Đang trích xuất & nhận diện cấu trúc từ ${selectedFiles.length} tệp (${selectedFiles.map((f) => f.name).join(', ')})...`,
        );
        result = await processUploadedFiles(
          rawFiles,
          grade,
          skillHint || undefined,
          useAIRefinement && aiAvailable,
          {
            gradeManuallyLocked: !autoDetectGrade,
            onProgress: (percent, stage) => {
              setProcessingProgress(percent);
              if (stage) setProcessingStage(stage);
            },
          },
        );
      } else {
        setProcessingProgress(45);
        setProcessingStage('Đang phân tích cấu trúc đoạn văn, câu hỏi, cấp học và đáp án...');
        result = parseStructuredEnglishText(pastedText, {
          grade,
          gradeManuallyLocked: !autoDetectGrade,
          skillHint: skillHint || undefined,
        });
        setProcessingProgress(100);
      }
      setDraft(result);
      setGradeConfirmed(!result.gradeNeedsConfirmation);
      setStep(3);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể đọc tệp tài liệu. Vui lòng kiểm tra lại định dạng DOCX/PDF/ảnh.',
      );
      setStep(1);
    } finally {
      setProcessing(false);
      setProcessingStage('');
      setProcessingProgress(0);
    }
  };

  const handleAttachAudioInStep3 = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    const reader = new FileReader();
    reader.onload = () => {
      setDraft({
        ...draft,
        attachedAudioDataUrl: String(reader.result || ''),
        attachedAudioName: file.name,
        attachedAudioMimeType: file.type || 'audio/mpeg',
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCreateLesson = (mode: 'editor' | 'present') => {
    if (!draft) return;
    const finalDraft: ParsedDocumentDraft = {
      ...draft,
      educationLevel: getEducationLevelFromGrade(draft.grade),
    };
    const lesson = convertDraftToLesson(finalDraft);
    if (activityHint) {
      lesson.activityFocus = activityHint;
    }
    onLessonCreated(lesson, mode);
  };

  const addEmptyQuestion = () => {
    if (!draft) return;
    const nextNum =
      draft.questions.length > 0
        ? Math.max(...draft.questions.map((q) => q.number)) + 1
        : 1;
    setDraft({
      ...draft,
      questions: [
        ...draft.questions,
        {
          id: `manual-q-${Date.now()}`,
          number: nextNum,
          type: 'mcq',
          prompt: `Nội dung câu hỏi ${nextNum}`,
          options: [
            {id: 'a', label: 'A', text: 'Phương án A'},
            {id: 'b', label: 'B', text: 'Phương án B'},
            {id: 'c', label: 'C', text: 'Phương án C'},
            {id: 'd', label: 'D', text: 'Phương án D'},
          ],
          correctAnswer: '',
          explanation: '',
          uncertain: true,
        },
      ],
    });
  };

  const levelGrades = GRADES_BY_LEVEL[educationLevel];

  return (
    <div className="h-full flex flex-col">
      {/* STEP 1: Elevated Hero Upload & Conversion Studio Card (Supports Grades 1–12, THPT Default) */}
      {step === 1 && (
        <div className="h-full rounded-[20px] border border-slate-200/90 bg-white p-5 sm:p-6 shadow-lg shadow-blue-950/5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#0F172A]">
                  Tải tài liệu &amp; Tạo bài trình chiếu
                </h2>
                <p className="text-[15px] text-[#475569] mt-0.5">
                  Hỗ trợ Tiếng Anh lớp 1–12 (Tiểu học · THCS · THPT)
                </p>
              </div>
              <span className="text-xs font-semibold text-[#2563EB] shrink-0">
                Bước 1 / 3
              </span>
            </div>

            {/* Real File Input placed outside Drop Zone to prevent synthetic click bubbling */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={SUPPORTED_FILE_ACCEPT}
              onChange={handleFileInputChange}
              disabled={processing || validatingFiles}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />

            {/* Full-Area Drag & Drop Dropzone */}
            <div
              ref={dropZoneRef}
              role="button"
              tabIndex={processing || validatingFiles ? -1 : 0}
              aria-disabled={processing || validatingFiles}
              aria-label={
                supportsDragDrop
                  ? 'Kéo thả tệp vào đây hoặc nhấn để chọn tệp'
                  : 'Nhấn để chọn tệp từ thiết bị'
              }
              data-testid="upload-dropzone"
              data-dragging={isDragging ? 'true' : 'false'}
              onDragEnter={handleDropZoneDragEnter}
              onDragOver={handleDropZoneDragOver}
              onDragLeave={handleDropZoneDragLeave}
              onDrop={handleDropZoneDrop}
              onClick={openFilePicker}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openFilePicker();
                }
              }}
              className={`relative w-full min-h-[192px] rounded-2xl border-2 border-dashed p-5 sm:p-6 text-center transition-colors duration-150 flex flex-col items-center justify-center gap-2.5 outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20 ${
                processing || validatingFiles
                  ? 'border-slate-300 bg-slate-50 cursor-wait opacity-85'
                  : isDragging
                    ? 'border-[#2563EB] bg-blue-50/90 ring-4 ring-blue-500/15 cursor-copy'
                    : 'border-blue-300 bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-blue-50/40 cursor-pointer'
              }`}
            >
              {/* Default / Normal Content — decorative nodes are pointer-events-none so they never break drop or dragleave */}
              <div
                className={`flex flex-col items-center justify-center gap-2 w-full ${
                  isDragging ? 'opacity-15 pointer-events-none' : ''
                }`}
              >
                <div className="pointer-events-none select-none w-12 h-12 rounded-2xl bg-blue-100/80 text-[#2563EB] flex items-center justify-center">
                  {validatingFiles ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <UploadCloud className="w-6 h-6" />
                  )}
                </div>
                <div className="pointer-events-none select-none font-semibold text-[15px] text-[#0F172A]">
                  {validatingFiles
                    ? 'Đang đọc và kiểm tra tệp...'
                    : supportsDragDrop
                      ? 'Kéo thả tệp vào đây hoặc nhấn để chọn tệp'
                      : 'Nhấn để chọn tài liệu từ thiết bị'}
                </div>
                <p className="pointer-events-none select-none text-xs text-[#475569] leading-relaxed max-w-md">
                  Word (.docx), PDF nhiều trang, ảnh chụp JPG/JPEG/PNG/WebP · Kèm tệp nghe MP3/WAV (tùy chọn)
                </p>
                <button
                  type="button"
                  disabled={processing || validatingFiles}
                  onClick={(e) => {
                    e.stopPropagation();
                    openFilePicker();
                  }}
                  className={`mt-1 inline-flex items-center gap-2 rounded-xl border border-[#2563EB]/30 bg-white px-4 py-2 text-sm font-semibold text-[#2563EB] shadow-2xs hover:bg-blue-50 hover:border-[#2563EB] transition-colors disabled:opacity-50 ${
                    isDragging ? 'pointer-events-none' : ''
                  }`}
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span>{supportsDragDrop ? 'Chọn tệp từ máy tính' : 'Chọn tệp từ thiết bị'}</span>
                </button>
              </div>

              {/* Active Drag Overlay — absolute inset-0 with pointer-events-none prevents layout jump and child dragleave */}
              {isDragging && !processing && !validatingFiles && (
                <div
                  aria-live="polite"
                  className="pointer-events-none select-none absolute inset-0 z-20 rounded-[14px] bg-blue-50/95 flex flex-col items-center justify-center gap-2 px-4 text-center"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center shadow-sm">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <div className="text-[16px] font-bold text-[#1E40AF]">
                    Thả tệp để tải lên
                  </div>
                  <p className="text-xs font-medium text-[#2563EB]">
                    Hỗ trợ tải nhiều tệp: DOCX, PDF, JPG, JPEG, PNG, WebP, MP3, WAV
                  </p>
                </div>
              )}
            </div>

            {/* Selected Files List with Name, Format Badge, File Size, and Status */}
            {selectedFiles.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto studio-scroll">
                {selectedFiles.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {item.kind === 'image' ? (
                        <ImageIcon className="w-4 h-4 text-[#06B6D4] shrink-0" />
                      ) : item.kind === 'audio' ? (
                        <Headphones className="w-4 h-4 text-[#10B981] shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#2563EB] shrink-0" />
                      )}
                      <span className="truncate font-semibold text-[#0F172A]" title={item.name}>
                        {item.name}
                      </span>
                      <span className="rounded-md bg-blue-50 border border-blue-200/80 px-1.5 py-0.5 text-xs font-bold text-[#1E40AF] shrink-0">
                        {item.format}
                      </span>
                      <span className="text-slate-500 font-mono-tabular shrink-0">
                        {item.sizeLabel}
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Đã nhận
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={processing || validatingFiles}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
                        setNoticeMsg(null);
                      }}
                      className="text-slate-400 hover:text-rose-600 p-1 shrink-0 disabled:opacity-40"
                      title="Xóa tệp"
                      aria-label={`Xóa tệp ${item.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Collapsible Direct Text Paste (Offline friendly) */}
            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC]/70">
              <button
                type="button"
                onClick={() => setPasteOpen((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#2563EB]" />
                  Hoặc dán trực tiếp nội dung văn bản / đề bài
                  {pastedText.trim().length > 0 && (
                    <span className="text-[#10B981]">({pastedText.trim().length} ký tự)</span>
                  )}
                </span>
                {pasteOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {pasteOpen && (
                <div className="px-3.5 pb-3 space-y-2 border-t border-slate-200/70 pt-2.5">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setPastedText(SAMPLE_PASTE_TEXT)}
                      className="text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      Điền thử văn bản mẫu
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Dán bài đọc, câu hỏi 1. 2. 3., các phương án A. B. C. D. và đáp án..."
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm outline-none focus:border-[#2563EB]"
                  />
                </div>
              )}
            </div>

            {/* Education Level & Grade Selector (Tiểu học 1-5 · THCS 6-9 · THPT 10-12, default THPT) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#475569]">
                  Cấp học &amp; Khối lớp
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#2563EB] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoDetectGrade}
                    onChange={(e) => setAutoDetectGrade(e.target.checked)}
                    className="accent-[#2563EB]"
                  />
                  <span>Tự đề xuất lớp theo tài liệu</span>
                </label>
              </div>

              {/* 3 Education Level Tabs */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {LEVEL_TABS.map((tab) => {
                  const active = educationLevel === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectLevel(tab.id)}
                      className={`py-2 px-2 text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                        active
                          ? 'bg-white text-[#2563EB] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="hidden sm:inline text-[15px] font-normal opacity-80 ml-1">
                        ({tab.range.replace('Lớp ', '')})
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Grade Buttons for Selected Level */}
              <div
                className={`grid gap-1.5 ${
                  levelGrades.length === 5
                    ? 'grid-cols-5'
                    : levelGrades.length === 4
                      ? 'grid-cols-4'
                      : 'grid-cols-3'
                }`}
              >
                {levelGrades.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleSelectGrade(g)}
                    className={`py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-all whitespace-nowrap ${
                      grade === g
                        ? 'border-[#2563EB] bg-blue-50 text-[#1E40AF] shadow-xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    Lớp {g}
                  </button>
                ))}
              </div>
            </div>

            {/* Skill & Lesson Type 2-Column Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1.5">
                  Chọn kỹ năng
                </label>
                <select
                  value={skillHint}
                  onChange={(e) => setSkillHint(e.target.value as SkillCategory | '')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#0F172A] outline-none focus:border-[#2563EB]"
                >
                  <option value="">Tự động nhận diện</option>
                  {(Object.keys(SKILL_LABELS) as SkillCategory[]).map((sk) => (
                    <option key={sk} value={sk}>
                      {SKILL_LABELS[sk]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1.5">
                  Chọn dạng bài
                </label>
                <select
                  value={activityHint}
                  onChange={(e) => setActivityHint(e.target.value as '' | ActivityType)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#0F172A] outline-none focus:border-[#2563EB]"
                >
                  {LESSON_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'auto'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Optional AI Structuring Toggle */}
            <label className="flex items-start gap-2.5 text-xs text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={useAIRefinement}
                disabled={!aiAvailable}
                onChange={(e) => setUseAIRefinement(e.target.checked)}
                className="mt-0.5 accent-[#2563EB]"
              />
              <span>
                <strong className="font-semibold text-[#0F172A]">Hỗ trợ nhận diện cấu trúc nâng cao</strong>{' '}
                ({aiAvailable ? 'đang sẵn sàng' : 'tự động nhận diện trên thiết bị'})
              </span>
            </label>
          </div>

          <div className="space-y-2.5 pt-2">
            {noticeMsg && (
              <p
                role="status"
                className="text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-xl p-2.5"
              >
                {noticeMsg}
              </p>
            )}

            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 leading-relaxed"
              >
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={processing || validatingFiles}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-5 py-3.5 text-[15px] font-bold text-white shadow-md shadow-blue-600/20 hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50"
            >
              {validatingFiles ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {validatingFiles ? 'Đang kiểm tra tệp...' : 'Tạo bài trình chiếu'}
              {!validatingFiles && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Real Async Processing & Determinate Progress State */}
      {step === 2 && (
        <div className="h-full rounded-[20px] border border-slate-200 bg-white p-6 sm:p-8 shadow-lg shadow-blue-950/5 flex flex-col justify-center space-y-5">
          <div className="text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <h3 className="text-lg font-bold text-[#0F172A]">
              Đang xử lý tài liệu...
            </h3>
            <p className="text-sm text-[#475569] max-w-md mx-auto">
              {processingStage || 'Hệ thống đang phân tích cấp học, khối lớp, bài đọc, hình ảnh và danh sách câu hỏi.'}
            </p>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
              <span>Tiến trình xử lý</span>
              <span className="font-mono-tabular text-[#2563EB]">{processingProgress}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#06B6D4] transition-all duration-300"
                style={{width: `${Math.max(8, processingProgress)}%`}}
              />
            </div>
          </div>

          {/* Active Files Summary during Processing */}
          {selectedFiles.length > 0 && (
            <div className="space-y-1.5 max-h-32 overflow-y-auto studio-scroll">
              {selectedFiles.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-3.5 h-3.5 text-[#2563EB] animate-spin shrink-0" />
                    <span className="truncate font-semibold text-[#0F172A]">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 font-bold text-[#1E40AF]">
                      {item.format}
                    </span>
                    <span className="text-slate-500 font-mono-tabular">{item.sizeLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3 pt-1">
            <div className="h-4 w-2/5 rounded-lg studio-skeleton" />
            <div className="h-14 w-full rounded-2xl studio-skeleton" />
          </div>
        </div>
      )}

      {/* STEP 3: Smart Recognition Verification & Teacher Override before Creating Slides */}
      {step === 3 && draft && (
        <div className="rounded-[20px] border border-slate-200 bg-white p-5 sm:p-6 shadow-lg shadow-blue-950/5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="text-xs font-bold text-[#2563EB]">Bước 3 / 3 · Xác nhận nhận diện &amp; nội dung</div>
              <h3 className="text-lg font-bold text-[#0F172A] mt-0.5">
                Kiểm tra đề xuất cấp học, khối lớp &amp; câu hỏi
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                {draft.sourceFiles.join(', ')}
                {draft.pageCount && draft.pageCount > 1 ? ` · ${draft.pageCount} trang` : ''}
                {draft.extractedImages.length > 0 ? ` · ${draft.extractedImages.length} ảnh` : ''}
                {' · '}
                {draft.passages.length} bài đọc · {draft.questions.length} câu hỏi
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Tải lại
              </button>
              <button
                type="button"
                onClick={() => handleCreateLesson('editor')}
                disabled={!gradeConfirmed}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2563EB] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#2563EB] hover:bg-blue-50 disabled:opacity-40 whitespace-nowrap"
              >
                <Layers className="w-4 h-4" />
                Mở Biên tập
              </button>
              <button
                type="button"
                onClick={() => handleCreateLesson('present')}
                disabled={!gradeConfirmed}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:opacity-95 disabled:opacity-40 whitespace-nowrap"
              >
                Trình chiếu ngay
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Smart Grade / Level / Skill Recognition Panel (Always Editable, Honest When Uncertain) */}
          <div
            className={`rounded-2xl border p-4 space-y-3 ${
              !gradeConfirmed
                ? 'border-amber-300 bg-amber-50/70'
                : 'border-blue-200 bg-blue-50/50'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
                  {!gradeConfirmed ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                  )}
                  <span>
                    {!gradeConfirmed
                      ? 'Cần giáo viên xác nhận cấp học & khối lớp'
                      : `Đề xuất nhận diện: ${EDUCATION_LEVEL_SHORT[draft.educationLevel]} · Lớp ${draft.grade}`}
                  </span>
                </div>
                {draft.gradeEvidence && (
                  <p className="text-xs text-[#475569] leading-relaxed">{draft.gradeEvidence}</p>
                )}
                {draft.detectedSkillEvidence && (
                  <p className="text-xs text-[#475569]">
                    <span className="font-semibold text-[#0F172A]">Kỹ năng &amp; dạng bài: </span>
                    {draft.detectedSkillEvidence}
                    {draft.detectedActivityType ? ` (${ACTIVITY_LABELS[draft.detectedActivityType]})` : ''}
                  </p>
                )}
              </div>

              {!gradeConfirmed && (
                <button
                  type="button"
                  onClick={() => setGradeConfirmed(true)}
                  className="rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
                >
                  Xác nhận Lớp {draft.grade}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1">Cấp học</label>
                <select
                  value={draft.educationLevel}
                  onChange={(e) => {
                    const nextLvl = e.target.value as EducationLevel;
                    const nextGrade = GRADES_BY_LEVEL[nextLvl][0];
                    setDraft({...draft, educationLevel: nextLvl, grade: nextGrade, gradeNeedsConfirmation: false});
                    setGradeConfirmed(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs sm:text-sm font-medium outline-none focus:border-[#2563EB]"
                >
                  <option value="primary">Tiểu học (Lớp 1–5)</option>
                  <option value="secondary">THCS (Lớp 6–9)</option>
                  <option value="high_school">THPT (Lớp 10–12)</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1">Khối lớp</label>
                <select
                  value={draft.grade}
                  onChange={(e) => {
                    const g = Number(e.target.value) as Grade;
                    setDraft({
                      ...draft,
                      grade: g,
                      educationLevel: getEducationLevelFromGrade(g),
                      gradeNeedsConfirmation: false,
                    });
                    setGradeConfirmed(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs sm:text-sm font-semibold outline-none focus:border-[#2563EB]"
                >
                  {GRADES_BY_LEVEL[draft.educationLevel].map((g) => (
                    <option key={g} value={g}>
                      Lớp {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1">Kỹ năng chính</label>
                <select
                  value={draft.skill}
                  onChange={(e) => setDraft({...draft, skill: e.target.value as SkillCategory})}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs sm:text-sm font-medium outline-none focus:border-[#2563EB]"
                >
                  {(Object.keys(SKILL_LABELS) as SkillCategory[]).map((sk) => (
                    <option key={sk} value={sk}>
                      {SKILL_LABELS[sk]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {draft.warnings.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 space-y-1.5 text-sm text-amber-950">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                Lưu ý kiểm tra nội dung
              </div>
              <ul className="list-disc pl-6 space-y-1 text-xs">
                {draft.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Title Edit */}
          <div>
            <label className="text-xs font-semibold text-[#475569] block mb-1">Tiêu đề bài giảng</label>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => setDraft({...draft, title: e.target.value})}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium outline-none focus:border-[#2563EB]"
            />
          </div>

          {/* Optional Listening Audio & Transcript Panel (Never fabricates transcript, never forces upload) */}
          {(draft.skill === 'listening' || draft.transcript.trim().length > 0 || draft.attachedAudioDataUrl) && (
            <div className="rounded-2xl border border-cyan-200 bg-cyan-50/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E7490]">
                  <Headphones className="w-4 h-4" />
                  Cấu hình âm thanh &amp; Transcript Listening (tùy chọn)
                </span>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#0E7490] hover:bg-cyan-50 cursor-pointer">
                  <span>{draft.attachedAudioName ? 'Đổi tệp âm thanh' : 'Tải MP3/WAV (tùy chọn)'}</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg"
                    onChange={handleAttachAudioInStep3}
                    className="hidden"
                  />
                </label>
              </div>
              {draft.attachedAudioName && (
                <p className="text-xs text-emerald-700 font-semibold">
                  Đã đính kèm tệp âm thanh: {draft.attachedAudioName}
                </p>
              )}
              <textarea
                rows={3}
                value={draft.transcript}
                onChange={(e) => setDraft({...draft, transcript: e.target.value})}
                placeholder="Nhập hoặc dán nội dung bài nghe (transcript) nếu có để tạo giọng đọc..."
                className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs leading-relaxed outline-none focus:border-[#2563EB]"
              />
            </div>
          )}

          {/* Extracted Images Preview */}
          {draft.extractedImages.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#475569]">
                Hình ảnh trích xuất ({draft.extractedImages.length} ảnh — sẽ được chèn trực quan vào slide):
              </span>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {draft.extractedImages.map((img, idx) => (
                  <img
                    key={idx}
                    src={img.dataUrl}
                    alt={img.name}
                    className="h-20 w-32 object-cover rounded-xl border border-slate-200 shrink-0"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Intact Reading Passages Review */}
          {draft.passages.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="font-bold text-[#1E40AF] text-sm">
                Đoạn đọc hiểu giữ nguyên văn ({draft.passages.length})
              </h4>
              {draft.passages.map((p, pIdx) => (
                <div key={pIdx} className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2">
                  <input
                    type="text"
                    value={p.title || ''}
                    onChange={(e) => {
                      const next = structuredClone(draft);
                      next.passages[pIdx].title = e.target.value;
                      setDraft(next);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold"
                  />
                  <textarea
                    rows={3}
                    value={p.paragraphs.join('\n\n')}
                    onChange={(e) => {
                      const next = structuredClone(draft);
                      next.passages[pIdx].paragraphs = e.target.value
                        .split(/\n{2,}/)
                        .map((x) => x.trim())
                        .filter(Boolean);
                      setDraft(next);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm leading-relaxed"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Extracted Questions Verification List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-[#1E40AF] text-sm">
                Câu hỏi đã nhận diện ({draft.questions.length})
              </h4>
              <button
                type="button"
                onClick={addEmptyQuestion}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm câu hỏi
              </button>
            </div>

            {draft.questions.length === 0 ? (
              <p className="text-sm text-[#475569] italic">
                Chưa có câu hỏi nào được trích xuất. Bạn có thể bấm "Thêm câu hỏi" hoặc tạo slide ngay từ bài đọc / ảnh đã trích xuất.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto studio-scroll pr-1">
                {draft.questions.map((q, qIdx) => (
                  <div
                    key={q.id}
                    className={`rounded-2xl border p-3.5 space-y-2.5 ${
                      q.uncertain
                        ? 'border-amber-300 bg-amber-50/40'
                        : 'border-slate-200 bg-[#F8FAFC]/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-[#2563EB]">Question {q.number}</span>
                        {q.uncertain ? (
                          <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Cần kiểm tra
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#10B981] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Đã xác nhận
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={q.type}
                          onChange={(e) => {
                            const next = structuredClone(draft);
                            next.questions[qIdx].type = e.target.value as QuestionType;
                            setDraft(next);
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="mcq">Trắc nghiệm (MCQ)</option>
                          <option value="pronunciation_underlined">Phát âm gạch chân</option>
                          <option value="true_false">True / False</option>
                          <option value="gap_fill">Điền từ</option>
                          <option value="matching">Ghép từ / Nối cặp</option>
                          <option value="ordering">Kéo thả sắp xếp</option>
                          <option value="word_order">Sắp xếp từ</option>
                          <option value="transformation">Viết lại câu</option>
                          <option value="error_correction">Tìm lỗi sai</option>
                          <option value="short_answer">Trả lời ngắn</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const next = structuredClone(draft);
                            next.questions.splice(qIdx, 1);
                            setDraft(next);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Xóa câu hỏi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {q.type === 'transformation' ? (
                      <TransformationFieldsEditor
                        compact
                        showGradeUnitFields={draft.grade >= 10}
                        value={{
                          prompt: q.prompt,
                          correctAnswer: q.correctAnswer,
                          acceptedAnswers: q.acceptedAnswers || [],
                          explanation: q.explanation || '',
                          cognitiveLevel: q.cognitiveLevel || 'comprehension',
                          grade: draft.grade >= 10 ? (draft.grade as 10 | 11 | 12) : 10,
                          unitId: q.transformation?.unitId,
                          transformation: inferTransformationMeta(q),
                        }}
                        onChange={(nextVal) => {
                          const next = structuredClone(draft);
                          next.questions[qIdx] = {
                            ...next.questions[qIdx],
                            prompt: nextVal.prompt,
                            correctAnswer: nextVal.correctAnswer,
                            acceptedAnswers: nextVal.acceptedAnswers,
                            explanation: nextVal.explanation,
                            cognitiveLevel: nextVal.cognitiveLevel,
                            transformation: nextVal.transformation,
                            uncertain: !nextVal.correctAnswer.trim(),
                          };
                          setDraft(next);
                        }}
                      />
                    ) : (
                      <>
                        <CompactAnswerEditor
                          value={q.prompt}
                          onChange={(nextHtml) => {
                            const next = structuredClone(draft);
                            next.questions[qIdx].prompt = nextHtml;
                            setDraft(next);
                          }}
                          placeholder="Nội dung câu hỏi..."
                          spellCheckLang="en-GB"
                        />

                        {q.options && q.options.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.options.map((opt, oIdx) => (
                              <CompactAnswerEditor
                                key={opt.id}
                                label={opt.label}
                                value={opt.text}
                                placeholder={`Phương án ${opt.label}...`}
                                spellCheckLang="off"
                                onChange={(nextHtml) => {
                                  const next = structuredClone(draft);
                                  if (next.questions[qIdx].options) {
                                    next.questions[qIdx].options![oIdx].text = nextHtml;
                                  }
                                  setDraft(next);
                                }}
                              />
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={q.correctAnswer}
                            onChange={(e) => {
                              const next = structuredClone(draft);
                              next.questions[qIdx].correctAnswer = e.target.value;
                              next.questions[qIdx].uncertain = !e.target.value.trim();
                              setDraft(next);
                            }}
                            placeholder="Đáp án đúng..."
                            className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-800"
                          />
                          <CompactAnswerEditor
                            value={q.explanation || ''}
                            onChange={(nextHtml) => {
                              const next = structuredClone(draft);
                              next.questions[qIdx].explanation = nextHtml;
                              setDraft(next);
                            }}
                            placeholder="Giải thích (tùy chọn)..."
                            spellCheckLang="vi"
                          />
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
