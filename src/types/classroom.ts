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

export interface Classroom {
  id: string;
  name: string;
  grade: Grade;
  academicYear: string;
  semester: SemesterCode;
  subject: string;
  teacherId: string;
  teacherName: string;
  joinCode: string;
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

export interface ClassAssignment {
  id: string;
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  title: string;
  description?: string;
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
  status: 'draft' | 'published' | 'closed';
  shareCode: string;
  contentSnapshot: AssignmentContentSnapshot;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SubmissionStatus =
  | 'not_started'
  | 'in_progress'
  | 'submitted'
  | 'late'
  | 'pending_grade'
  | 'graded'
  | 'returned'
  | 'retry_requested';

export const SUBMISSION_STATUS_META: Record<
  SubmissionStatus,
  {label: string; badgeClass: string}
> = {
  not_started: {label: 'Chưa làm', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200'},
  in_progress: {label: 'Đang làm', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200'},
  submitted: {label: 'Đã nộp', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200'},
  late: {label: 'Nộp muộn', badgeClass: 'bg-amber-50 text-amber-900 border-amber-200'},
  pending_grade: {label: 'Chờ chấm', badgeClass: 'bg-orange-50 text-orange-800 border-orange-200'},
  graded: {label: 'Đã chấm', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200'},
  returned: {label: 'Đã trả bài', badgeClass: 'bg-teal-50 text-teal-800 border-teal-200'},
  retry_requested: {label: 'Yêu cầu làm lại', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200'},
};

export interface PronunciationSummaryRecord {
  evaluationType: 'ai_pronunciation' | 'transcript_comparison' | 'offline_recording';
  overallScore100?: number;
  scale10Score?: number;
  transcript?: string;
  feedbackVi?: string;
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
  answers?: Record<string, string>;
  writingText?: string;
  speakingAudioUrl?: string;
  pronunciationSummary?: PronunciationSummaryRecord;
  autoScore?: number;
  aiSuggestedScore?: number;
  teacherScore?: number;
  maxScore: number;
  rubricScores?: RubricScoreEntry[];
  teacherFeedback?: string;
  submittedAtMs?: number;
  gradedAtMs?: number;
  returnedAtMs?: number;
  durationSec?: number;
  isLate?: boolean;
  createdAtMs: number;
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

export interface TeachingScheduleItem {
  id: string;
  teacherId: string;
  classId?: string;
  className?: string;
  lessonId?: string;
  lessonTitle?: string;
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
