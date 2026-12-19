import type {CognitiveLevel, EducationLevel, Grade, SkillCategory} from './lesson';

// ============================================================================
// 1. GLOBAL SUCCESS 1–12 CURRICULUM & SOURCE DOCUMENTS
// ============================================================================

export type CurriculumVerificationStatus =
  | 'verified_toc'
  | 'teacher_verified'
  | 'pending_verification'
  | 'draft';

export interface CurriculumUnitRecord {
  id: string;
  grade: Grade;
  level: EducationLevel;
  bookSeries: string;
  edition?: string;
  unitNumber: number;
  semester: 'hk1' | 'hk2';
  titleEn: string;
  titleVi: string;
  theme?: string;
  lessons: string[];
  vocabularyFocus: string[];
  grammarFocus: string[];
  pronunciationFocus: string[];
  skillsFocus: SkillCategory[];
  learningOutcomes: string[];
  sourceDocId?: string;
  pageRange?: string;
  verificationStatus: CurriculumVerificationStatus;
  updatedAtMs: number;
}

export interface SourceDocumentRecord {
  id: string;
  title: string;
  bookSeries: string;
  grade: Grade;
  level: EducationLevel;
  edition: string;
  pageRange: string;
  fileName?: string;
  fileType: 'docx' | 'pdf' | 'xlsx' | 'image' | 'text';
  extractedPreview: string;
  linkedUnitIds: string[];
  verificationStatus: 'verified' | 'pending_review' | 'draft';
  uploadedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

// ============================================================================
// 2. QUESTION TYPE ENGINE (30 CANONICAL TYPES)
// ============================================================================

export type QuestionType30Id =
  | 'multiple_choice'
  | 'true_false'
  | 'listen_and_number'
  | 'listen_and_tick'
  | 'listen_and_match'
  | 'listen_and_complete'
  | 'listen_and_circle'
  | 'listen_and_write'
  | 'listen_and_colour'
  | 'picture_selection'
  | 'picture_matching'
  | 'look_and_write'
  | 'look_read_and_answer'
  | 'word_matching'
  | 'odd_one_out'
  | 'word_formation'
  | 'gap_filling'
  | 'reading_cloze'
  | 'reading_comprehension'
  | 'sentence_completion'
  | 'sentence_transformation'
  | 'sentence_reordering'
  | 'error_identification'
  | 'short_answer'
  | 'dialogue_completion'
  | 'table_form_completion'
  | 'mind_map_completion'
  | 'pronunciation_and_stress'
  | 'speaking_task'
  | 'guided_free_writing';

export type QuestionBankStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'needs_revision'
  | 'archived';

export const QUESTION_BANK_STATUS_LABELS: Record<QuestionBankStatus, string> = {
  draft: 'Nháp',
  pending_review: 'Chờ duyệt',
  approved: 'Đã duyệt',
  needs_revision: 'Cần sửa',
  archived: 'Lưu trữ',
};

export type ScoringMode30 = 'exact' | 'normalized_text' | 'pair_match' | 'sequence' | 'rubric_manual';

export interface QuestionTypeDefinition {
  id: QuestionType30Id;
  number: number;
  nameEn: string;
  nameVi: string;
  skill: SkillCategory;
  levels: EducationLevel[];
  scoringMode: ScoringMode30;
  defaultOptionCount: number;
  defaultPoints: number;
  needsAudio: boolean;
  needsImage: boolean;
  needsRubric: boolean;
  descriptionVi: string;
}

export interface BankOption30 {
  id: string; // Stable ID for answer linking across shuffles
  label: string;
  text: string;
  imageId?: string;
  imageDataUrl?: string;
  distractorExplanationVi?: string;
  matchKey?: string;
}

export interface SmartExplanationData {
  translationVi?: string;
  keyVocabulary?: Array<{word: string; ipa?: string; meaningVi: string}>;
  grammarStructure?: string;
  whyCorrectVi: string;
  distractorNotesVi?: Record<string, string>;
  evidenceQuote?: string; // Reading sentence or Listening script excerpt
  reviewFocusVi?: string;
  similarExercisePrompt?: string;
  similarExerciseAnswer?: string;
}

export interface QuestionRubricCriterion {
  id: string;
  label: string;
  maxPoints: number;
  descriptor: string;
}

export interface QuestionBankItemV2 {
  id: string;
  version: number;
  grade: Grade;
  level: EducationLevel;
  bookSeries: string;
  unitId?: string;
  unitLabel?: string;
  skill: SkillCategory;
  typeId: QuestionType30Id;
  cognitiveLevel: CognitiveLevel;
  points: number;
  promptEn: string;
  stimulusText?: string; // Reading passage / Listening script / Dialogue context
  stimulusTitle?: string;
  options?: BankOption30[];
  pairs?: Array<{id: string; left: string; right: string}>;
  correctAnswer: string; // Option ID(s), text, JSON sequence, or rubric note
  acceptedAnswers?: string[];
  explanation: SmartExplanationData;
  rubric?: QuestionRubricCriterion[];
  imageAssetId?: string;
  imageDataUrl?: string;
  audioSegmentId?: string;
  audioScript?: string;
  colourTarget?: string; // For listen_and_colour
  sourceLabel: string;
  isSampleTemplate: boolean;
  status: QuestionBankStatus;
  matrixCellId?: string;
  tags: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

// ============================================================================
// 3. MATRIX STUDIO V2
// ============================================================================

export interface MatrixCellV2 {
  id: string;
  unitId: string;
  unitLabel: string;
  topic: string;
  learningOutcome: string;
  skill: SkillCategory;
  typeId: QuestionType30Id;
  cognitiveLevel: CognitiveLevel;
  questionCount: number;
  points: number;
  estimatedMinutes: number;
  required: boolean;
  linkedQuestionIds: string[];
}

export interface ExamMatrixV2 {
  id: string;
  title: string;
  grade: Grade;
  level: EducationLevel;
  bookSeries: string;
  scopeMode: 'single_unit' | 'multi_unit' | 'midterm' | 'final' | 'custom';
  selectedUnitIds: string[];
  totalScoreTarget: number;
  durationMinutes: number;
  cells: MatrixCellV2[];
  locked: boolean;
  version: number;
  sourceDocName?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

// ============================================================================
// 4. CAMBRIDGE & IELTS LISTENING STUDIO
// ============================================================================

export type CambridgeLevelId =
  | 'starters'
  | 'movers'
  | 'flyers'
  | 'key_a2'
  | 'preliminary_b1'
  | 'first_b2';

export interface CambridgePaperSpec {
  id: string;
  name: string;
  parts: number;
  questionCount: number;
  durationMin: number;
  noteVi: string;
}

export interface CambridgeLevelSpec {
  id: CambridgeLevelId;
  title: string;
  cefr: string;
  ageGroupVi: string;
  papers: CambridgePaperSpec[];
  disclaimerVi: string;
}

// ============================================================================
// 5. LISTENING STUDIO (12 TOOLS) & AUDIO ENGINE
// ============================================================================

export type ListeningToolId =
  | 'exercises'
  | 'script_editor'
  | 'voices_audio'
  | 'shadowing'
  | 'role_play'
  | 'phrase_finder'
  | 'sound_lab'
  | 'ipa_chart'
  | 'story_video'
  | 'media_tools'
  | 'listening_online'
  | 'example_dictionary';

export type ListeningCueType =
  | 'introduction'
  | 'instructions'
  | 'example'
  | 'question_number'
  | 'listening_passage'
  | 'now_listen_again'
  | 'answering_time'
  | 'end_of_test';

export interface AudioSegmentRecord {
  id: string;
  projectId: string;
  order: number;
  taskLabel: string;
  cueType: ListeningCueType;
  speaker: string;
  accent: 'en-GB' | 'en-US';
  voiceGender: 'female' | 'male';
  speed: number;
  pauseAfterMs: number;
  text: string;
  scriptHash: string;
  audioBlobId?: string;
  audioScriptHash?: string; // If !== scriptHash, audio is OUT OF SYNC!
  durationSec?: number;
  sourceKind: 'none' | 'uploaded' | 'recorded' | 'tts_blob';
  updatedAtMs: number;
}

export interface ListeningProjectRecord {
  id: string;
  title: string;
  grade: Grade;
  unitLabel?: string;
  sourceMode: 'unit' | 'topic' | 'matrix' | 'passage' | 'dialogue' | 'exam' | 'custom_script' | 'audio_only';
  listenCount: 1 | 2 | 3;
  includeExampleZero: boolean;
  sampleRateHz: 16000 | 22050 | 44100;
  segments: AudioSegmentRecord[];
  linkedQuestionIds: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

// ============================================================================
// 6. MEDIA STUDIO & 9 ORIGINAL CHARACTERS
// ============================================================================

export type MediaArtStyle = 'realistic_photography' | '3d_cartoon' | '2d_illustration';

export interface MediaCharacterProfile {
  id: string;
  characterCode: string;
  name: string;
  ageGroup: string;
  hair: string;
  outfit: string;
  traits: string;
  style: MediaArtStyle;
  version: number;
  referenceDataUrl: string;
  isCustom?: boolean;
}

export interface MediaAssetRecord {
  id: string;
  title: string;
  style: MediaArtStyle;
  characterIds: string[];
  linkedQuestionId?: string;
  linkedOptionId?: string;
  dataUrl: string; // Small compressed data URL or preview; large blobs stored in submissionFiles
  blobId?: string;
  mimeType: string;
  approvedByTeacher: boolean;
  source: 'teacher_upload' | 'local_library' | 'character_ref' | 'ai_generated';
  createdAtMs: number;
}

// ============================================================================
// 7. GAME STUDIO (12 GAMES) & HEAD TILT QUIZ
// ============================================================================

export type GameTemplateId =
  | 'vocabulary_match'
  | 'listening_challenge'
  | 'picture_quiz'
  | 'word_race'
  | 'english_quest'
  | 'memory_cards'
  | 'sentence_builder'
  | 'escape_room'
  | 'millionaire'
  | 'lucky_wheel'
  | 'bingo'
  | 'head_tilt_quiz';

export interface GameSessionRecord {
  id: string;
  gameId: GameTemplateId;
  gameTitle: string;
  grade: Grade;
  unitLabel?: string;
  questionCount: number;
  correctCount: number;
  wrongCount: number;
  score: number;
  durationSec: number;
  inputMode: 'standard' | 'camera_head_tilt' | 'keyboard_fallback';
  createdAtMs: number;
}

// ============================================================================
// 8. ERROR NOTEBOOK & ADAPTIVE REVIEW
// ============================================================================

export interface ErrorNotebookRecord {
  id: string;
  classId?: string;
  studentId?: string;
  studentName?: string;
  assignmentId?: string;
  questionId: string;
  promptSnippet: string;
  unitLabel?: string;
  skill: SkillCategory;
  typeId?: QuestionType30Id | string;
  cognitiveLevel?: CognitiveLevel;
  studentAnswer: string;
  correctAnswer: string;
  mistakeNoteVi?: string;
  resolved: boolean;
  createdAtMs: number;
}

export interface AdaptiveReviewPlanRecord {
  id: string;
  title: string;
  classId?: string;
  targetStudentIds: string[];
  weakUnitLabels: string[];
  weakSkills: SkillCategory[];
  questionIds: string[];
  baselineAvgPct?: number;
  postReviewAvgPct?: number;
  status: 'draft' | 'assigned' | 'completed';
  createdAtMs: number;
  updatedAtMs: number;
}
