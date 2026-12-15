import type {Grade, LessonProject, RubricCriterion, RubricScoreEntry, SkillCategory} from './lesson';

export type UserRole = 'admin' | 'teacher' | 'student' | 'parent';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Quản trị viên',
  teacher: 'Giáo viên',
  student: 'Học sinh',
  parent: 'Phụ huynh',
};

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  schoolName?: string;
  photoURL?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SemesterCode = 'HK1' | 'HK2' | 'CaNam';

export const SEMESTER_LABELS: Record<SemesterCode, string> = {
  HK1: 'Học kỳ I',
  HK2: 'Học kỳ II',
  CaNam: 'Cả năm',
};

export type ClassroomProgram = 'global_success' | 'cambridge_movers_flyers' | 'general';

export const PROGRAM_LABELS: Record<ClassroomProgram, string> = {
  global_success: 'Global Success (GDPT 2018)',
  cambridge_movers_flyers: 'Cambridge Movers / Flyers',
  general: 'Tiếng Anh phổ thông tổng hợp',
};

export interface Classroom {
  id: string;
  name: string;
  code?: string;
  grade: Grade;
  program?: ClassroomProgram;
  academicYear: string;
  semester: SemesterCode;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  subject: string;
  teacherId: string;
  teacherName: string;
  joinCode: string;
  status?: 'active' | 'completed' | 'archived';
  archived: boolean;
  groups: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ClassMember {
  id: string;
  classId: string;
  teacherId: string;
  studentCode: string;
  fullName: string;
  studentUid?: string;
  email?: string;
  groupName?: string;
  parentCode?: string;
  parentUids?: string[];
  notes?: string;
  status: 'active' | 'transferred' | 'archived';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StudentEnrollment {
  id: string;
  classId: string;
  className: string;
  grade: Grade;
  teacherId: string;
  teacherName: string;
  memberId: string;
  studentUid?: string;
  studentName: string;
  parentUids?: string[];
  joinedAtMs: number;
}

export type AssignmentSourceType = 'lesson' | 'exam' | 'lab' | 'pronunciation' | 'document';
export type AnswerReleasePolicy = 'after_submit' | 'after_due' | 'teacher_manual';
export type GradingMode = 'auto' | 'manual' | 'hybrid';

export interface AssignmentQuestionSnapshot {
  id: string;
  number: number;
  type:
    | 'mcq'
    | 'true_false'
    | 'gap_fill'
    | 'matching'
    | 'ordering'
    | 'word_order'
    | 'error_correction'
    | 'transformation'
    | 'short_answer'
    | 'pronunciation_underlined';
  prompt: string;
  options?: Array<{id: string; label: string; text: string}>;
  correctAnswer?: string;
  acceptedAnswers?: string[];
  explanation?: string;
  points: number;
  passageTitle?: string;
  passageParagraphs?: string[];
  transformationMeta?: {
    sourceSentence?: string;
    cueWord?: string;
    prefix?: string;
    grammarTag?: string;
  };
}

export interface AssignmentContentSnapshot {
  snapshotVersion: 1;
  createdAtMs: number;
  sourceTitle: string;
  grade: Grade;
  skill: SkillCategory;
  instructions?: string;
  passage?: {title: string; paragraphs: string[]};
  audio?: {
    url?: string;
    transcript?: string;
    accent?: 'en-GB' | 'en-US';
    maxPlays?: number;
  };
  questions: AssignmentQuestionSnapshot[];
  speakingPrompt?: {
    prompt: string;
    cues?: string[];
    sampleSentences?: string[];
    rubricCriteria: RubricCriterion[];
  };
  writingPrompt?: {
    prompt: string;
    minWords?: number;
    maxWords?: number;
    outlineHints?: string[];
    rubricCriteria: RubricCriterion[];
  };
  pronunciationItems?: Array<{
    id: string;
    mode: 'word' | 'sentence' | 'passage';
    text: string;
    ipa?: string;
    meaningVi?: string;
    accent?: 'en-GB' | 'en-US';
  }>;
}

export type AssignmentCategory =
  | 'practice'
  | 'homework'
  | 'regular_test'
  | 'midterm'
  | 'final';

export const ASSIGNMENT_CATEGORY_LABELS: Record<AssignmentCategory, string> = {
  practice: 'Luyện tập (không tính điểm chính thức)',
  homework: 'Bài tập về nhà',
  regular_test: 'Kiểm tra thường xuyên',
  midterm: 'Kiểm tra giữa kỳ',
  final: 'Kiểm tra cuối kỳ',
};

export interface AttachmentFileMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  blobId?: string; // Binary stored in IndexedDB submissionFiles
  dataUrl?: string; // Only for small preview images
  uploadedAtMs: number;
}

export interface ClassAssignment {
  id: string;
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  title: string;
  description?: string;
  unitName?: string;
  category?: AssignmentCategory;
  isOfficialGrade?: boolean;
  grade: Grade;
  skill: SkillCategory;
  sourceType: AssignmentSourceType;
  sourceId?: string;
  targetScope: 'class' | 'group' | 'students';
  targetGroupName?: string;
  targetStudentIds?: string[];
  startAtMs?: number;
  dueAtMs?: number;
  timeLimitMin?: number;
  maxScore: number;
  maxAttempts: number;
  allowLate: boolean;
  allowRetry: boolean;
  showHints: boolean;
  answerReleasePolicy: AnswerReleasePolicy;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  gradingMode: GradingMode;
  listeningMaxPlays?: number;
  attachments?: AttachmentFileMeta[];
  status: 'draft' | 'published' | 'closed';
  shareCode: string;
  contentSnapshot: AssignmentContentSnapshot;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SubmissionStatus =
  | 'not_started'
  | 'in_progress'
  | 'waiting_sync'
  | 'submitted'
  | 'late'
  | 'pending_grade'
  | 'graded'
  | 'returned'
  | 'retry_requested'
  | 'resubmitted';

export const SUBMISSION_STATUS_META: Record<
  SubmissionStatus,
  {label: string; badgeClass: string}
> = {
  not_started: {label: 'Chưa bắt đầu', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200'},
  in_progress: {label: 'Đang làm', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200'},
  waiting_sync: {label: 'Chờ đồng bộ', badgeClass: 'bg-amber-50 text-amber-900 border-amber-200'},
  submitted: {label: 'Đã nộp', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200'},
  late: {label: 'Nộp muộn', badgeClass: 'bg-amber-50 text-amber-900 border-amber-200'},
  pending_grade: {label: 'Chờ chấm', badgeClass: 'bg-orange-50 text-orange-800 border-orange-200'},
  graded: {label: 'Đã chấm', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200'},
  returned: {label: 'Đã trả bài', badgeClass: 'bg-teal-50 text-teal-800 border-teal-200'},
  retry_requested: {label: 'Yêu cầu nộp lại', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200'},
  resubmitted: {label: 'Đã nộp lại', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200'},
};

export interface PronunciationSummaryRecord {
  evaluationType: 'ai_pronunciation' | 'transcript_comparison' | 'offline_recording';
  overallScore100?: number;
  scale10Score?: number;
  transcript?: string;
  feedbackVi?: string;
}

export interface GradeEditEntry {
  editedAtMs: number;
  editedBy: string;
  previousScore: number | null;
  newScore: number;
  reason?: string;
}

export interface SubmissionVersionSnapshot {
  attemptNumber: number;
  submittedAtMs: number;
  answers?: Record<string, string>;
  writingText?: string;
  autoScore?: number;
  teacherScore?: number;
  attachmentsCount?: number;
}

export interface AssignmentSubmission {
  id: string;
  classId: string;
  assignmentId: string;
  assignmentTitle?: string;
  skill?: SkillCategory;
  teacherId: string;
  studentUid: string;
  studentName: string;
  parentUids?: string[];
  attemptNumber: number;
  status: SubmissionStatus;
  syncState?: 'local_only' | 'pending_sync' | 'synced_cloud';
  answers?: Record<string, string>;
  writingText?: string;
  speakingAudioUrl?: string;
  attachments?: AttachmentFileMeta[];
  pronunciationSummary?: PronunciationSummaryRecord;
  autoScore?: number;
  aiSuggestedScore?: number;
  teacherScore?: number;
  maxScore: number;
  rubricScores?: RubricScoreEntry[];
  teacherFeedback?: string;
  teacherAudioFeedbackBlobId?: string;
  teacherCorrectionAttachment?: AttachmentFileMeta;
  annotationDataUrl?: string;
  gradeHistory?: GradeEditEntry[];
  versionHistory?: SubmissionVersionSnapshot[];
  submittedAtMs?: number;
  gradedAtMs?: number;
  returnedAtMs?: number;
  durationSec?: number;
  isLate?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SubmissionDraftRecord {
  id: string; // `${assignmentId}::${studentUid}`
  assignmentId: string;
  classId: string;
  studentUid: string;
  answers: Record<string, string>;
  writingText: string;
  attachments?: AttachmentFileMeta[];
  updatedAtMs: number;
}

export type AttendanceStatus = 'present' | 'absent' | 'excused' | 'late' | 'left_early';

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  {label: string; shortLabel: string; badgeClass: string}
> = {
  present: {
    label: 'Có mặt',
    shortLabel: 'CM',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  absent: {
    label: 'Vắng mặt',
    shortLabel: 'V',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  excused: {
    label: 'Vắng có phép',
    shortLabel: 'P',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  late: {
    label: 'Đi muộn',
    shortLabel: 'M',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  left_early: {
    label: 'Về sớm',
    shortLabel: 'VS',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
};

export interface AttendanceRecordEntry {
  status: AttendanceStatus;
  checkedAtMs: number;
  method: 'manual' | 'qr';
  note?: string;
}

export interface AttendanceSession {
  id: string;
  classId: string;
  teacherId: string;
  date: string; // YYYY-MM-DD
  lessonTitle: string;
  qrCode?: string;
  qrActive?: boolean;
  qrExpiresAtMs?: number;
  records: Record<string, AttendanceRecordEntry>; // keyed by memberId or studentUid
  createdAtMs: number;
  updatedAtMs: number;
}

export type CalendarEventType =
  | 'lesson'
  | 'review'
  | 'exam'
  | 'deadline'
  | 'return_work'
  | 'makeup'
  | 'class_activity'
  | 'parent_meeting';

export const CALENDAR_EVENT_META: Record<
  CalendarEventType,
  {label: string; dotClass: string; chipClass: string}
> = {
  lesson: {
    label: 'Buổi học',
    dotClass: 'bg-[#2563EB]',
    chipClass: 'bg-blue-50 text-[#1E40AF] border-blue-200',
  },
  review: {
    label: 'Buổi ôn tập',
    dotClass: 'bg-cyan-600',
    chipClass: 'bg-cyan-50 text-cyan-900 border-cyan-200',
  },
  exam: {
    label: 'Bài kiểm tra',
    dotClass: 'bg-rose-600',
    chipClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  deadline: {
    label: 'Hạn nộp bài',
    dotClass: 'bg-amber-600',
    chipClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  return_work: {
    label: 'Lịch trả bài',
    dotClass: 'bg-emerald-600',
    chipClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  makeup: {
    label: 'Lịch học bù',
    dotClass: 'bg-violet-600',
    chipClass: 'bg-violet-50 text-violet-900 border-violet-200',
  },
  class_activity: {
    label: 'Hoạt động lớp',
    dotClass: 'bg-teal-600',
    chipClass: 'bg-teal-50 text-teal-900 border-teal-200',
  },
  parent_meeting: {
    label: 'Lịch họp phụ huynh',
    dotClass: 'bg-slate-700',
    chipClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
};

export interface TeachingScheduleItem {
  id: string;
  teacherId: string;
  classId?: string;
  className?: string;
  lessonId?: string;
  lessonTitle?: string;
  eventType?: CalendarEventType;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  room?: string;
  notes?: string;
  recurrence?: 'none' | 'weekly';
  status: 'scheduled' | 'completed' | 'rescheduled' | 'cancelled';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ClassAnnouncementReply {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  content: string;
  createdAtMs: number;
}

export interface ClassAnnouncement {
  id: string;
  classId: string;
  teacherId: string;
  authorName: string;
  kind: 'announcement' | 'qa';
  targetScope: 'class' | 'student' | 'parent';
  targetStudentId?: string;
  targetStudentName?: string;
  lessonTitle?: string;
  title: string;
  content: string;
  deliveryStatus: 'draft_local' | 'sent_online';
  replies: ClassAnnouncementReply[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ClassMaterialLink {
  id: string;
  classId: string;
  program: ClassroomProgram;
  grade: Grade;
  unitName: string;
  skill: SkillCategory;
  kind: 'lesson' | 'lab_2d_3d' | 'game' | 'document';
  title: string;
  sourceId?: string;
  sessionDate?: string;
  note?: string;
  attachment?: AttachmentFileMeta;
  createdAtMs: number;
}

export type SyncItemStatus = 'saved_local' | 'syncing' | 'synced' | 'retry_needed';

export const SYNC_STATUS_LABELS: Record<SyncItemStatus, string> = {
  saved_local: 'Đã lưu trên thiết bị',
  syncing: 'Đang đồng bộ',
  synced: 'Đã đồng bộ',
  retry_needed: 'Cần thử lại',
};

export interface OfflineSyncQueueItem {
  id: string; // Idempotent operation key
  kind: 'submission' | 'pronunciation_attempt' | 'attendance_checkin';
  payload: Record<string, unknown>;
  status: SyncItemStatus;
  retries: number;
  lastError?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LessonOrganizationMeta {
  folder?: string;
  tags?: string[];
  favorite?: boolean;
}

export interface LessonAssignmentSource {
  sourceType: AssignmentSourceType;
  title: string;
  grade: Grade;
  skill: SkillCategory;
  sourceId?: string;
  lesson?: LessonProject;
  customSnapshot?: AssignmentContentSnapshot;
}

export interface RemoteAnnotationStroke {
  id: string;
  tool: 'pen' | 'highlight' | 'circle' | 'underline';
  color: string;
  width: number;
  points: Array<{x: number; y: number}>; // Normalized 0..1
}

export interface SmartRemoteState {
  sessionCode: string;
  teacherId: string;
  lessonId?: string;
  lessonTitle: string;
  slideIndex: number;
  totalSlides: number;
  showAnswers: boolean;
  showExplanations: boolean;
  timerRunning: boolean;
  timerSec: number;
  zoom: number;
  frozen: boolean;
  studentImageUrl: string | null;
  annotations: RemoteAnnotationStroke[];
  lastCommand?: {
    id: string;
    type:
      | 'next'
      | 'prev'
      | 'goto'
      | 'toggle_answers'
      | 'toggle_explanations'
      | 'play_audio'
      | 'timer_toggle'
      | 'timer_reset'
      | 'zoom'
      | 'clear_annotations'
      | 'freeze_toggle'
      | 'return_lesson';
    value?: number;
    ts: number;
  };
  updatedAtMs: number;
}
