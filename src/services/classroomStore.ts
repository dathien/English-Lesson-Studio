import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {db, handleFirestoreError, OperationType} from '../firebase';
import {LocalDatabaseProvider, type LocalPronunciationRecord} from '../providers/LocalDatabaseProvider';
import {isCloudSyncActive} from '../providers/FirebaseDatabaseProvider';
import {SyncEngine} from '../providers/SyncEngine';
import type {Grade, LessonProject, RubricScoreEntry, SkillCategory} from '../types/lesson';
import {DEFAULT_SPEAKING_RUBRIC, DEFAULT_WRITING_RUBRIC} from '../types/lesson';
import type {
  AssignmentContentSnapshot,
  AssignmentQuestionSnapshot,
  AssignmentSubmission,
  AttachmentFileMeta,
  AttendanceRecordEntry,
  AttendanceSession,
  AttendanceStatus,
  ClassAnnouncement,
  ClassAnnouncementReply,
  ClassAssignment,
  ClassMaterialLink,
  ClassMember,
  Classroom,
  ClassroomProgram,
  GradeEditEntry,
  OfflineSyncQueueItem,
  PronunciationSummaryRecord,
  SemesterCode,
  StudentEnrollment,
  SubmissionDraftRecord,
  SubmissionStatus,
  TeachingScheduleItem,
  UserProfile,
  UserRole,
} from '../types/classroom';
import {evaluateSentenceTransformation} from './sentenceTransformationEngine';
import {generateShortCode} from '../utils/qrCode';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// ============================================================================
// Offline Sync Queue Wrappers (IndexedDB-backed via SyncEngine)
// ============================================================================

export async function listOfflineSyncQueue(): Promise<OfflineSyncQueueItem[]> {
  return SyncEngine.listQueue();
}

export async function clearSyncedQueueItems(): Promise<void> {
  return SyncEngine.clearSynced();
}

export async function flushOfflineSyncQueue(): Promise<{
  synced: number;
  failed: number;
  skippedReason?: string;
}> {
  return SyncEngine.flushNow();
}

// ============================================================================
// Local Classroom Backup Export & Import (.json)
// ============================================================================

export async function exportLocalClassroomBackupFile(): Promise<void> {
  const json = await LocalDatabaseProvider.exportFullBackup();
  const blob = new Blob([json], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `english-lesson-studio-lop-hoc-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importLocalClassroomBackupFile(file: File): Promise<{
  classes: number;
  members: number;
  assignments: number;
  submissions: number;
  schedules: number;
  attendance: number;
}> {
  const text = await file.text();
  return LocalDatabaseProvider.importFullBackup(text);
}

// ============================================================================
// Immutable Assignment Content Snapshot Builder
// ============================================================================

export function buildAssignmentSnapshotFromLesson(
  lesson: LessonProject,
  listeningMaxPlays?: number,
): AssignmentContentSnapshot {
  const questions: AssignmentQuestionSnapshot[] = [];
  let qNum = 1;
  let passage: {title: string; paragraphs: string[]} | undefined;
  let audio: AssignmentContentSnapshot['audio'] | undefined;
  let speakingPrompt: AssignmentContentSnapshot['speakingPrompt'] | undefined;
  let writingPrompt: AssignmentContentSnapshot['writingPrompt'] | undefined;
  const pronunciationItems: NonNullable<AssignmentContentSnapshot['pronunciationItems']> = [];

  for (const slide of lesson.slides) {
    if (slide.passage && !passage) {
      passage = {
        title: slide.passage.title || '',
        paragraphs: [...slide.passage.paragraphs],
      };
    }
    if (slide.audio && !audio) {
      audio = {
        url: slide.audio.dataUrl,
        transcript: slide.audio.transcript,
        accent: slide.audio.voiceAccent || 'en-GB',
        maxPlays: listeningMaxPlays,
      };
    }
    if (slide.speakingTask && !speakingPrompt) {
      speakingPrompt = {
        prompt: slide.speakingTask.prompt,
        cues: slide.speakingTask.cues ? [...slide.speakingTask.cues] : undefined,
        sampleSentences: slide.speakingTask.sampleDialogue?.map((d) => d.line),
        rubricCriteria:
          slide.speakingTask.rubricCriteria?.length > 0
            ? structuredClone(slide.speakingTask.rubricCriteria)
            : structuredClone(DEFAULT_SPEAKING_RUBRIC),
      };
      if (slide.speakingTask.ipaFocus?.length) {
        for (const item of slide.speakingTask.ipaFocus) {
          pronunciationItems.push({
            id: makeId('pron'),
            mode: item.text.trim().includes(' ') ? 'sentence' : 'word',
            text: item.text,
            ipa: item.ipa,
            meaningVi: item.note,
            accent: 'en-GB',
          });
        }
      }
    }
    if (slide.writingTask && !writingPrompt) {
      writingPrompt = {
        prompt: slide.writingTask.prompt,
        minWords: slide.writingTask.minWords,
        maxWords: slide.writingTask.maxWords,
        outlineHints: slide.writingTask.outlineHints ? [...slide.writingTask.outlineHints] : undefined,
        rubricCriteria:
          slide.writingTask.rubricCriteria?.length > 0
            ? structuredClone(slide.writingTask.rubricCriteria)
            : structuredClone(DEFAULT_WRITING_RUBRIC),
      };
    }
    if (slide.vocabItems?.length) {
      for (const v of slide.vocabItems.slice(0, 12)) {
        pronunciationItems.push({
          id: makeId('pron'),
          mode: 'word',
          text: v.word,
          ipa: v.ipa,
          meaningVi: v.meaningVi,
          accent: 'en-GB',
        });
      }
    }
    if (slide.questions?.length) {
      for (const q of slide.questions) {
        questions.push({
          id: q.id || makeId('q'),
          number: qNum++,
          type: q.type,
          prompt: q.prompt,
          options: q.options?.map((o) => ({id: o.id, label: o.label, text: o.text})),
          correctAnswer: typeof q.correctAnswer === 'string' ? q.correctAnswer : undefined,
          acceptedAnswers: q.acceptedAnswers ? [...q.acceptedAnswers] : undefined,
          explanation: q.explanation,
          points: 1,
          passageTitle: slide.passage?.title,
          passageParagraphs: slide.passage?.paragraphs ? [...slide.passage.paragraphs] : undefined,
          transformationMeta:
            q.type === 'transformation'
              ? {
                  sourceSentence: q.transformation?.originalSentence,
                  cueWord: q.transformation?.keyword,
                  prefix: q.transformation?.givenStart,
                  grammarTag: q.transformation?.grammarTopic,
                }
              : undefined,
        });
      }
    }
  }

  return {
    snapshotVersion: 1,
    createdAtMs: Date.now(),
    sourceTitle: lesson.title,
    grade: lesson.grade,
    skill: lesson.skill,
    instructions: lesson.description,
    ...(passage ? {passage} : {}),
    ...(audio ? {audio} : {}),
    questions,
    ...(speakingPrompt ? {speakingPrompt} : {}),
    ...(writingPrompt ? {writingPrompt} : {}),
    ...(pronunciationItems.length > 0 ? {pronunciationItems} : {}),
  };
}

// ============================================================================
// Shared Auto-Grading Engine (Objective + Sentence Transformation)
// ============================================================================

export function evaluateAssignmentSubmission(
  assignment: ClassAssignment,
  answers: Record<string, string>,
): {
  autoScore: number;
  correctCount: number;
  autoGradedCount: number;
  needsManualGrading: boolean;
  questionResults: Record<string, {correct: boolean | null; feedback: string}>;
} {
  const questions = assignment.contentSnapshot.questions || [];
  let correctCount = 0;
  let autoGradedCount = 0;
  let needsManualGrading =
    Boolean(assignment.contentSnapshot.writingPrompt) ||
    Boolean(assignment.contentSnapshot.speakingPrompt) ||
    assignment.gradingMode === 'manual';

  const questionResults: Record<string, {correct: boolean | null; feedback: string}> = {};

  for (const q of questions) {
    const rawAns = (answers[q.id] || '').trim();
    if (q.type === 'transformation') {
      autoGradedCount++;
      const evalRes = evaluateSentenceTransformation(
        {
          id: q.id,
          prompt: q.prompt,
          correctAnswer: q.correctAnswer || '',
          acceptedAnswers: q.acceptedAnswers || [],
          explanation: q.explanation,
          transformation: q.transformationMeta
            ? {
                subtype: q.transformationMeta.cueWord
                  ? 'keyword'
                  : q.transformationMeta.prefix
                    ? 'given_start'
                    : 'full_rewrite',
                originalSentence: q.transformationMeta.sourceSentence || q.prompt,
                keyword: q.transformationMeta.cueWord,
                givenStart: q.transformationMeta.prefix,
                grammarTopic: q.transformationMeta.grammarTag,
              }
            : undefined,
        },
        rawAns,
      );
      if (evalRes.status === 'correct') {
        correctCount++;
        questionResults[q.id] = {correct: true, feedback: evalRes.summaryVi};
      } else if (evalRes.status === 'needs_teacher_review') {
        needsManualGrading = true;
        questionResults[q.id] = {correct: null, feedback: evalRes.summaryVi};
      } else {
        questionResults[q.id] = {correct: false, feedback: evalRes.summaryVi};
      }
      continue;
    }

    if (
      q.type === 'short_answer' &&
      !q.correctAnswer &&
      (!q.acceptedAnswers || q.acceptedAnswers.length === 0)
    ) {
      needsManualGrading = true;
      questionResults[q.id] = {correct: null, feedback: 'Chờ giáo viên chấm tự luận.'};
      continue;
    }

    if (q.correctAnswer || (q.acceptedAnswers && q.acceptedAnswers.length > 0)) {
      autoGradedCount++;
      const norm = rawAns.toLowerCase().replace(/\s+/g, ' ').trim();
      const accepted = [
        ...(q.correctAnswer ? [q.correctAnswer] : []),
        ...(q.acceptedAnswers || []),
      ].map((a) => a.toLowerCase().replace(/\s+/g, ' ').trim());
      const isRight = norm.length > 0 && accepted.includes(norm);
      if (isRight) correctCount++;
      questionResults[q.id] = {
        correct: isRight,
        feedback: isRight ? 'Chính xác' : `Đáp án đúng: ${q.correctAnswer || accepted[0] || ''}`,
      };
    }
  }

  const autoScore =
    autoGradedCount > 0
      ? Number(((correctCount / autoGradedCount) * assignment.maxScore).toFixed(2))
      : 0;

  return {
    autoScore,
    correctCount,
    autoGradedCount,
    needsManualGrading,
    questionResults,
  };
}

// ============================================================================
// Classes CRUD (Local-First IndexedDB + Optional Firebase Cloud Mirror)
// ============================================================================

export async function listTeacherClasses(teacherId: string, isAdmin = false): Promise<Classroom[]> {
  const localList = await LocalDatabaseProvider.listClasses();

  if (!isCloudSyncActive()) {
    return localList;
  }

  try {
    const q = isAdmin
      ? query(collection(db, 'classes'), limit(100))
      : query(collection(db, 'classes'), where('teacherId', '==', teacherId), limit(100));
    const snap = await getDocs(q);
    const cloudMap = new Map<string, Classroom>();
    for (const d of snap.docs) {
      const data = d.data();
      const item: Classroom = {
        id: d.id,
        name: String(data.name || ''),
        grade: (Number(data.grade) || 10) as Grade,
        academicYear: String(data.academicYear || '2025-2026'),
        semester: (data.semester as SemesterCode) || 'HK1',
        subject: String(data.subject || 'Tiếng Anh'),
        teacherId: String(data.teacherId || ''),
        teacherName: String(data.teacherName || ''),
        joinCode: String(data.joinCode || ''),
        archived: Boolean(data.archived),
        groups: Array.isArray(data.groups) ? data.groups.map(String) : [],
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
      cloudMap.set(item.id, item);
      await LocalDatabaseProvider.putClass(item);
    }
    for (const loc of localList) {
      if (!cloudMap.has(loc.id)) cloudMap.set(loc.id, loc);
    }
    return Array.from(cloudMap.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch {
    return localList;
  }
}

export async function createClassroom(input: {
  name: string;
  code?: string;
  grade: Grade;
  program?: ClassroomProgram;
  academicYear: string;
  semester: SemesterCode;
  startDate?: string;
  endDate?: string;
  subject?: string;
  teacherId: string;
  teacherName: string;
}): Promise<Classroom> {
  const id = makeId('cls');
  const joinCode = generateShortCode('', 6);
  const now = Date.now();
  const created: Classroom = {
    id,
    name: input.name.trim().slice(0, 100),
    code: (input.code || joinCode).trim().slice(0, 24),
    grade: input.grade,
    program: input.program || 'global_success',
    academicYear: input.academicYear.trim().slice(0, 20),
    semester: input.semester,
    startDate: input.startDate || '',
    endDate: input.endDate || '',
    subject: (input.subject || 'Tiếng Anh').trim().slice(0, 80),
    teacherId: input.teacherId,
    teacherName: input.teacherName.trim().slice(0, 120),
    joinCode,
    status: 'active',
    archived: false,
    groups: ['Nhóm 1', 'Nhóm 2'],
    createdAtMs: now,
    updatedAtMs: now,
  };

  // 1. Always persist locally immediately
  await LocalDatabaseProvider.putClass(created);

  // 2. Optionally mirror to Firebase when connected & opted-in
  if (isCloudSyncActive()) {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'classes', id), {
        ...created,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'joinCodes', joinCode), {
        code: joinCode,
        classId: id,
        className: created.name,
        grade: created.grade,
        teacherId: created.teacherId,
        teacherName: created.teacherName,
        active: true,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch {
      // Local write already succeeded
    }
  }

  return created;
}

export async function duplicateClassroom(
  source: Classroom,
  options?: {includeStudents?: boolean},
): Promise<Classroom> {
  const copy = await createClassroom({
    name: `${source.name} (Bản sao)`,
    grade: source.grade,
    program: source.program || 'global_success',
    academicYear: source.academicYear,
    semester: source.semester,
    startDate: source.startDate,
    endDate: source.endDate,
    subject: source.subject,
    teacherId: source.teacherId,
    teacherName: source.teacherName,
  });
  await updateClassroom(copy.id, {groups: [...source.groups]});
  if (options?.includeStudents) {
    const members = await LocalDatabaseProvider.listMembersByClass(source.id);
    for (const m of members.filter((x) => x.status === 'active')) {
      await addStudentToClass(copy, {
        fullName: m.fullName,
        studentCode: m.studentCode,
        email: m.email,
        groupName: m.groupName,
        notes: m.notes,
      });
    }
  }
  return {...copy, groups: [...source.groups]};
}

export async function updateClassroom(
  classId: string,
  patch: Partial<
    Pick<
      Classroom,
      | 'name'
      | 'code'
      | 'grade'
      | 'program'
      | 'academicYear'
      | 'semester'
      | 'startDate'
      | 'endDate'
      | 'subject'
      | 'status'
      | 'archived'
      | 'groups'
    >
  >,
): Promise<void> {
  const existing = (await LocalDatabaseProvider.listClasses()).find((c) => c.id === classId);
  if (existing) {
    await LocalDatabaseProvider.putClass({
      ...existing,
      ...patch,
      updatedAtMs: Date.now(),
    });
  }

  if (isCloudSyncActive()) {
    try {
      await updateDoc(doc(db, 'classes', classId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Local copy updated cleanly
    }
  }
}

export async function regenerateClassJoinCode(classroom: Classroom): Promise<string> {
  const nextCode = generateShortCode('', 6);
  await LocalDatabaseProvider.putClass({
    ...classroom,
    joinCode: nextCode,
    updatedAtMs: Date.now(),
  });

  if (isCloudSyncActive()) {
    try {
      const batch = writeBatch(db);
      if (classroom.joinCode) {
        batch.delete(doc(db, 'joinCodes', classroom.joinCode));
      }
      batch.update(doc(db, 'classes', classroom.id), {
        joinCode: nextCode,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'joinCodes', nextCode), {
        code: nextCode,
        classId: classroom.id,
        className: classroom.name,
        grade: classroom.grade,
        teacherId: classroom.teacherId,
        teacherName: classroom.teacherName,
        active: true,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch {
      // Keep local code
    }
  }
  return nextCode;
}

export async function deleteClassroom(classroom: Classroom): Promise<void> {
  await LocalDatabaseProvider.deleteClass(classroom.id);

  if (isCloudSyncActive()) {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'classes', classroom.id));
      if (classroom.joinCode) {
        batch.delete(doc(db, 'joinCodes', classroom.joinCode));
      }
      await batch.commit();
    } catch {
      // Deleted locally
    }
  }
}

// ============================================================================
// Class Members / Students Roster + Online Join Code + Parent Linking
// ============================================================================

export async function listClassMembers(classId: string): Promise<ClassMember[]> {
  const localMembers = await LocalDatabaseProvider.listMembersByClass(classId);

  if (!isCloudSyncActive()) {
    return localMembers;
  }

  try {
    const snap = await getDocs(query(collection(db, `classes/${classId}/members`), limit(200)));
    const merged = new Map<string, ClassMember>();
    for (const d of snap.docs) {
      const data = d.data();
      const item: ClassMember = {
        id: d.id,
        classId: String(data.classId || classId),
        teacherId: String(data.teacherId || ''),
        studentCode: String(data.studentCode || ''),
        fullName: String(data.fullName || ''),
        studentUid: typeof data.studentUid === 'string' ? data.studentUid : '',
        email: typeof data.email === 'string' ? data.email : '',
        groupName: typeof data.groupName === 'string' ? data.groupName : '',
        parentCode: typeof data.parentCode === 'string' ? data.parentCode : '',
        parentUids: Array.isArray(data.parentUids) ? data.parentUids.map(String) : [],
        notes: typeof data.notes === 'string' ? data.notes : '',
        status: (data.status as ClassMember['status']) || 'active',
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
      merged.set(item.id, item);
      await LocalDatabaseProvider.putMember(item);
    }
    for (const loc of localMembers) {
      if (!merged.has(loc.id)) merged.set(loc.id, loc);
    }
    return Array.from(merged.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  } catch {
    return localMembers;
  }
}

export async function addStudentToClass(
  classroom: Classroom,
  input: {
    fullName: string;
    studentCode?: string;
    email?: string;
    groupName?: string;
    notes?: string;
  },
): Promise<ClassMember> {
  const memberId = makeId('stu');
  const enrollmentId = `${classroom.id}_${memberId}`;
  const parentCode = generateShortCode('PH', 6);
  const now = Date.now();
  const member: ClassMember = {
    id: memberId,
    classId: classroom.id,
    teacherId: classroom.teacherId,
    studentCode: (input.studentCode || '').trim().slice(0, 40),
    fullName: input.fullName.trim().slice(0, 120),
    studentUid: '',
    email: (input.email || '').trim().slice(0, 200),
    groupName: (input.groupName || '').trim().slice(0, 60),
    parentCode,
    parentUids: [],
    notes: (input.notes || '').trim().slice(0, 500),
    status: 'active',
    createdAtMs: now,
    updatedAtMs: now,
  };

  await LocalDatabaseProvider.putMember(member);
  await LocalDatabaseProvider.putEnrollment({
    id: enrollmentId,
    classId: classroom.id,
    className: classroom.name,
    grade: classroom.grade,
    teacherId: classroom.teacherId,
    teacherName: classroom.teacherName,
    memberId,
    studentUid: '',
    studentName: member.fullName,
    parentUids: [],
    joinedAtMs: now,
  });

  if (isCloudSyncActive()) {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'classes', classroom.id, 'members', memberId), {
        ...member,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'studentEnrollments', enrollmentId), {
        id: enrollmentId,
        classId: classroom.id,
        className: classroom.name,
        grade: classroom.grade,
        teacherId: classroom.teacherId,
        teacherName: classroom.teacherName,
        memberId,
        studentUid: '',
        studentName: member.fullName,
        parentUids: [],
        joinedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'parentCodes', parentCode), {
        code: parentCode,
        classId: classroom.id,
        memberId,
        enrollmentId,
        studentName: member.fullName,
        teacherId: classroom.teacherId,
        active: true,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch {
      // Saved locally cleanly
    }
  }

  return member;
}

export async function updateClassMember(
  classId: string,
  memberId: string,
  patch: Partial<
    Pick<ClassMember, 'fullName' | 'studentCode' | 'email' | 'groupName' | 'notes' | 'status'>
  >,
): Promise<void> {
  const members = await LocalDatabaseProvider.listMembersByClass(classId);
  const existing = members.find((m) => m.id === memberId);
  if (existing) {
    await LocalDatabaseProvider.putMember({
      ...existing,
      ...patch,
      updatedAtMs: Date.now(),
    });
  }

  if (isCloudSyncActive()) {
    try {
      await updateDoc(doc(db, 'classes', classId, 'members', memberId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Local copy updated
    }
  }
}

export async function deleteClassMember(classId: string, member: ClassMember): Promise<void> {
  await LocalDatabaseProvider.deleteMember(member.id);

  if (isCloudSyncActive()) {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'classes', classId, 'members', member.id));
      batch.delete(doc(db, 'studentEnrollments', `${classId}_${member.id}`));
      if (member.parentCode) {
        batch.delete(doc(db, 'parentCodes', member.parentCode));
      }
      await batch.commit();
    } catch {
      // Deleted locally
    }
  }
}

export async function transferStudentToClass(
  member: ClassMember,
  fromClass: Classroom,
  toClass: Classroom,
): Promise<ClassMember> {
  const created = await addStudentToClass(toClass, {
    fullName: member.fullName,
    studentCode: member.studentCode,
    email: member.email,
    groupName: '',
    notes: `Chuyển từ lớp ${fromClass.name}. ${member.notes || ''}`.trim(),
  });
  await updateClassMember(fromClass.id, member.id, {
    status: 'transferred',
    notes: `Đã chuyển sang lớp ${toClass.name}.`,
  });
  return created;
}

export async function joinClassByCode(
  codeRaw: string,
  student: UserProfile,
): Promise<{classId: string; className: string}> {
  if (!isCloudSyncActive()) {
    throw new Error(
      'Chức năng tham gia lớp trực tuyến qua mã lớp yêu cầu bật kết nối đám mây Firebase và đăng nhập tài khoản trong Cài đặt → Kết nối dịch vụ.',
    );
  }
  const code = codeRaw.trim().toUpperCase();
  const codePath = `joinCodes/${code}`;
  try {
    const codeSnap = await getDoc(doc(db, 'joinCodes', code));
    if (!codeSnap.exists() || !codeSnap.data().active) {
      throw new Error('Mã tham gia lớp không tồn tại hoặc đã hết hiệu lực.');
    }
    const info = codeSnap.data();
    const classId = String(info.classId);
    const teacherId = String(info.teacherId);
    const className = String(info.className || 'Lớp học');
    const grade = (Number(info.grade) || 10) as Grade;
    const teacherName = String(info.teacherName || 'Giáo viên');
    const enrollmentId = `${classId}_${student.uid}`;

    const batch = writeBatch(db);
    batch.set(doc(db, 'classes', classId, 'members', student.uid), {
      id: student.uid,
      classId,
      teacherId,
      studentCode: '',
      fullName: student.displayName,
      studentUid: student.uid,
      email: student.email,
      groupName: '',
      parentCode: '',
      parentUids: [],
      notes: '',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'studentEnrollments', enrollmentId), {
      id: enrollmentId,
      classId,
      className,
      grade,
      teacherId,
      teacherName,
      memberId: student.uid,
      studentUid: student.uid,
      studentName: student.displayName,
      parentUids: [],
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    return {classId, className};
  } catch (err) {
    if (err instanceof Error && err.message.includes('Mã tham gia lớp')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, codePath);
  }
}

export async function linkParentByCode(
  codeRaw: string,
  parentUid: string,
): Promise<{studentName: string; classId: string}> {
  if (!isCloudSyncActive()) {
    throw new Error(
      'Chức năng liên kết phụ huynh trực tuyến yêu cầu bật kết nối đám mây Firebase và đăng nhập tài khoản trong Cài đặt → Kết nối dịch vụ.',
    );
  }
  const code = codeRaw.trim().toUpperCase();
  const codePath = `parentCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'parentCodes', code));
    if (!snap.exists() || !snap.data().active) {
      throw new Error('Mã liên kết phụ huynh không tồn tại hoặc đã bị thu hồi.');
    }
    const info = snap.data();
    const classId = String(info.classId);
    const memberId = String(info.memberId);
    const enrollmentId = String(info.enrollmentId);
    const studentName = String(info.studentName || 'Học sinh');

    const batch = writeBatch(db);
    batch.update(doc(db, 'classes', classId, 'members', memberId), {
      parentUids: arrayUnion(parentUid),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'studentEnrollments', enrollmentId), {
      parentUids: arrayUnion(parentUid),
    });
    await batch.commit();
    return {studentName, classId};
  } catch (err) {
    if (err instanceof Error && err.message.includes('Mã liên kết')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, codePath);
  }
}

export async function listStudentEnrollments(
  uid: string,
  mode: 'student' | 'parent',
): Promise<StudentEnrollment[]> {
  if (!isCloudSyncActive()) {
    const local = await LocalDatabaseProvider.listEnrollments();
    return mode === 'student'
      ? local.filter((e) => e.studentUid === uid)
      : local.filter((e) => (e.parentUids || []).includes(uid));
  }
  try {
    const q =
      mode === 'student'
        ? query(collection(db, 'studentEnrollments'), where('studentUid', '==', uid), limit(50))
        : query(
            collection(db, 'studentEnrollments'),
            where('parentUids', 'array-contains', uid),
            limit(50),
          );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        classId: String(data.classId || ''),
        className: String(data.className || ''),
        grade: (Number(data.grade) || 10) as Grade,
        teacherId: String(data.teacherId || ''),
        teacherName: String(data.teacherName || ''),
        memberId: String(data.memberId || ''),
        studentUid: typeof data.studentUid === 'string' ? data.studentUid : '',
        studentName: String(data.studentName || ''),
        parentUids: Array.isArray(data.parentUids) ? data.parentUids.map(String) : [],
        joinedAtMs: tsToMs(data.joinedAt),
      };
    });
  } catch {
    return [];
  }
}

// ============================================================================
// Assignments CRUD (Immutable contentSnapshot, Local-First + Cloud Mirror)
// ============================================================================

export async function listClassAssignments(
  classId: string,
  publishedOnly = false,
): Promise<ClassAssignment[]> {
  const local = await LocalDatabaseProvider.listAssignmentsByClass(classId);
  const filteredLocal = publishedOnly ? local.filter((a) => a.status === 'published') : local;

  if (!isCloudSyncActive()) {
    return filteredLocal;
  }

  try {
    const path = `classes/${classId}/assignments`;
    const q = publishedOnly
      ? query(collection(db, path), where('status', '==', 'published'), limit(100))
      : query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    const merged = new Map<string, ClassAssignment>();
    for (const d of snap.docs) {
      const data = d.data();
      const item: ClassAssignment = {
        id: d.id,
        classId: String(data.classId || classId),
        className: String(data.className || ''),
        teacherId: String(data.teacherId || ''),
        teacherName: String(data.teacherName || ''),
        title: String(data.title || ''),
        description: typeof data.description === 'string' ? data.description : '',
        unitName: typeof data.unitName === 'string' ? data.unitName : undefined,
        category: (data.category as ClassAssignment['category']) || 'homework',
        isOfficialGrade:
          typeof data.isOfficialGrade === 'boolean' ? data.isOfficialGrade : true,
        grade: (Number(data.grade) || 10) as Grade,
        skill: (data.skill as SkillCategory) || 'reading',
        sourceType: data.sourceType || 'lesson',
        sourceId: typeof data.sourceId === 'string' ? data.sourceId : '',
        targetScope: data.targetScope || 'class',
        targetGroupName: typeof data.targetGroupName === 'string' ? data.targetGroupName : '',
        targetStudentIds: Array.isArray(data.targetStudentIds) ? data.targetStudentIds : [],
        startAtMs: typeof data.startAt === 'number' ? data.startAt : undefined,
        dueAtMs: typeof data.dueAt === 'number' ? data.dueAt : undefined,
        timeLimitMin: typeof data.timeLimitMin === 'number' ? data.timeLimitMin : undefined,
        maxScore: Number(data.maxScore) || 10,
        maxAttempts: Number(data.maxAttempts) || 1,
        allowLate: Boolean(data.allowLate),
        allowRetry: Boolean(data.allowRetry),
        showHints: Boolean(data.showHints),
        answerReleasePolicy: data.answerReleasePolicy || 'after_submit',
        shuffleQuestions: Boolean(data.shuffleQuestions),
        shuffleOptions: Boolean(data.shuffleOptions),
        gradingMode: data.gradingMode || 'hybrid',
        listeningMaxPlays:
          typeof data.listeningMaxPlays === 'number' ? data.listeningMaxPlays : undefined,
        status: data.status || 'published',
        shareCode: String(data.shareCode || ''),
        contentSnapshot: data.contentSnapshot as AssignmentContentSnapshot,
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
      merged.set(item.id, item);
      await LocalDatabaseProvider.putAssignment(item);
    }
    for (const loc of filteredLocal) {
      if (!merged.has(loc.id)) merged.set(loc.id, loc);
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return filteredLocal;
  }
}

export async function createClassAssignment(
  input: Omit<ClassAssignment, 'id' | 'shareCode' | 'createdAtMs' | 'updatedAtMs'>,
): Promise<ClassAssignment> {
  const id = makeId('asg');
  const shareCode = generateShortCode('BT', 6);
  const now = Date.now();
  const frozenSnapshot = JSON.parse(JSON.stringify(input.contentSnapshot)) as AssignmentContentSnapshot;

  const created: ClassAssignment = {
    ...input,
    id,
    shareCode,
    title: input.title.trim().slice(0, 200),
    description: (input.description || '').trim().slice(0, 1000),
    category: input.category || 'homework',
    isOfficialGrade:
      typeof input.isOfficialGrade === 'boolean'
        ? input.isOfficialGrade
        : (input.category || 'homework') !== 'practice',
    contentSnapshot: frozenSnapshot,
    createdAtMs: now,
    updatedAtMs: now,
  };

  await LocalDatabaseProvider.putAssignment(created);

  if (isCloudSyncActive()) {
    try {
      const cleanPayload: Record<string, unknown> = {
        id,
        classId: created.classId,
        className: created.className.slice(0, 100),
        teacherId: created.teacherId,
        teacherName: created.teacherName.slice(0, 120),
        title: created.title,
        description: created.description || '',
        unitName: created.unitName || '',
        category: created.category || 'homework',
        isOfficialGrade: Boolean(created.isOfficialGrade),
        grade: created.grade,
        skill: created.skill,
        sourceType: created.sourceType,
        sourceId: created.sourceId || '',
        targetScope: created.targetScope,
        targetGroupName: created.targetGroupName || '',
        targetStudentIds: (created.targetStudentIds || []).slice(0, 100),
        maxScore: created.maxScore,
        maxAttempts: created.maxAttempts,
        allowLate: created.allowLate,
        allowRetry: created.allowRetry,
        showHints: created.showHints,
        answerReleasePolicy: created.answerReleasePolicy,
        shuffleQuestions: created.shuffleQuestions,
        shuffleOptions: created.shuffleOptions,
        gradingMode: created.gradingMode,
        status: created.status,
        shareCode,
        contentSnapshot: frozenSnapshot,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof created.startAtMs === 'number') cleanPayload.startAt = created.startAtMs;
      if (typeof created.dueAtMs === 'number') cleanPayload.dueAt = created.dueAtMs;
      if (typeof created.timeLimitMin === 'number') cleanPayload.timeLimitMin = created.timeLimitMin;
      if (typeof created.listeningMaxPlays === 'number') {
        cleanPayload.listeningMaxPlays = created.listeningMaxPlays;
      }
      await setDoc(doc(db, 'classes', created.classId, 'assignments', id), cleanPayload);
    } catch {
      // Saved locally
    }
  }

  return created;
}

export async function updateClassAssignmentStatus(
  classId: string,
  assignmentId: string,
  status: ClassAssignment['status'],
): Promise<void> {
  const list = await LocalDatabaseProvider.listAssignmentsByClass(classId);
  const existing = list.find((a) => a.id === assignmentId);
  if (existing) {
    await LocalDatabaseProvider.putAssignment({...existing, status, updatedAtMs: Date.now()});
  }

  if (isCloudSyncActive()) {
    try {
      await updateDoc(doc(db, 'classes', classId, 'assignments', assignmentId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Updated locally
    }
  }
}

export async function deleteClassAssignment(classId: string, assignmentId: string): Promise<void> {
  await LocalDatabaseProvider.deleteAssignment(assignmentId);

  if (isCloudSyncActive()) {
    try {
      await deleteDoc(doc(db, 'classes', classId, 'assignments', assignmentId));
    } catch {
      // Deleted locally
    }
  }
}

// ============================================================================
// Submissions & Teacher Grading (Local-First + Optional Cloud Sync)
// ============================================================================

export async function listClassSubmissions(
  classId: string,
  scope?: {studentUid?: string; parentUid?: string},
): Promise<AssignmentSubmission[]> {
  const local = await LocalDatabaseProvider.listSubmissionsByClass(classId);
  const filteredLocal = scope?.studentUid
    ? local.filter((s) => s.studentUid === scope.studentUid)
    : scope?.parentUid
      ? local.filter((s) => (s.parentUids || []).includes(scope.parentUid!))
      : local;

  if (!isCloudSyncActive()) {
    return filteredLocal;
  }

  try {
    const path = `classes/${classId}/submissions`;
    const q = scope?.studentUid
      ? query(collection(db, path), where('studentUid', '==', scope.studentUid), limit(150))
      : scope?.parentUid
        ? query(collection(db, path), where('parentUids', 'array-contains', scope.parentUid), limit(150))
        : query(collection(db, path), limit(250));
    const snap = await getDocs(q);
    const merged = new Map<string, AssignmentSubmission>();
    for (const d of snap.docs) {
      const data = d.data();
      const item: AssignmentSubmission = {
        id: d.id,
        classId: String(data.classId || classId),
        assignmentId: String(data.assignmentId || ''),
        assignmentTitle: typeof data.assignmentTitle === 'string' ? data.assignmentTitle : '',
        skill: (data.skill as SkillCategory) || 'reading',
        teacherId: String(data.teacherId || ''),
        studentUid: String(data.studentUid || ''),
        studentName: String(data.studentName || ''),
        parentUids: Array.isArray(data.parentUids) ? data.parentUids.map(String) : [],
        attemptNumber: Number(data.attemptNumber) || 1,
        status: (data.status as SubmissionStatus) || 'submitted',
        answers: (data.answers as Record<string, string>) || {},
        writingText: typeof data.writingText === 'string' ? data.writingText : '',
        speakingAudioUrl: typeof data.speakingAudioUrl === 'string' ? data.speakingAudioUrl : '',
        pronunciationSummary: data.pronunciationSummary as PronunciationSummaryRecord | undefined,
        autoScore: typeof data.autoScore === 'number' ? data.autoScore : undefined,
        aiSuggestedScore:
          typeof data.aiSuggestedScore === 'number' ? data.aiSuggestedScore : undefined,
        teacherScore: typeof data.teacherScore === 'number' ? data.teacherScore : undefined,
        maxScore: Number(data.maxScore) || 10,
        rubricScores: Array.isArray(data.rubricScores)
          ? (data.rubricScores as RubricScoreEntry[])
          : undefined,
        teacherFeedback: typeof data.teacherFeedback === 'string' ? data.teacherFeedback : '',
        submittedAtMs: typeof data.submittedAt === 'number' ? data.submittedAt : undefined,
        gradedAtMs: typeof data.gradedAt === 'number' ? data.gradedAt : undefined,
        returnedAtMs: typeof data.returnedAt === 'number' ? data.returnedAt : undefined,
        durationSec: typeof data.durationSec === 'number' ? data.durationSec : undefined,
        isLate: Boolean(data.isLate),
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
      merged.set(item.id, item);
      await LocalDatabaseProvider.putSubmission(item);
    }
    for (const loc of filteredLocal) {
      if (!merged.has(loc.id)) merged.set(loc.id, loc);
    }
    return Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch {
    return filteredLocal;
  }
}

export async function submitStudentAssignment(input: {
  idempotencyId?: string;
  assignment: ClassAssignment;
  studentUid: string;
  studentName: string;
  parentUids?: string[];
  attemptNumber: number;
  answers: Record<string, string>;
  writingText?: string;
  speakingAudioUrl?: string;
  attachments?: AttachmentFileMeta[];
  pronunciationSummary?: PronunciationSummaryRecord;
  durationSec: number;
}): Promise<{submission: AssignmentSubmission; synced: boolean}> {
  const id = input.idempotencyId || makeId('sub');
  const now = Date.now();
  const isLate = Boolean(input.assignment.dueAtMs && now > input.assignment.dueAtMs);
  const evalRes = evaluateAssignmentSubmission(input.assignment, input.answers);
  const isResubmission = input.attemptNumber > 1;
  const hasRichAttachments = Boolean(input.attachments && input.attachments.length > 0);

  const existingAll = await LocalDatabaseProvider.listSubmissionsByClass(input.assignment.classId);
  const prevAttempts = existingAll
    .filter(
      (s) =>
        s.assignmentId === input.assignment.id &&
        (s.studentUid === input.studentUid || s.studentName === input.studentName),
    )
    .sort((a, b) => a.attemptNumber - b.attemptNumber);

  const versionHistory = prevAttempts.map((p) => ({
    attemptNumber: p.attemptNumber,
    submittedAtMs: p.submittedAtMs || p.createdAtMs,
    answers: p.answers,
    writingText: p.writingText,
    autoScore: p.autoScore,
    teacherScore: p.teacherScore,
    attachmentsCount: p.attachments?.length || 0,
  }));

  const status: SubmissionStatus = isLate
    ? 'late'
    : isResubmission
      ? 'resubmitted'
      : evalRes.needsManualGrading || hasRichAttachments
        ? 'pending_grade'
        : 'submitted';

  const record: AssignmentSubmission = {
    id,
    classId: input.assignment.classId,
    assignmentId: input.assignment.id,
    assignmentTitle: input.assignment.title,
    skill: input.assignment.skill,
    teacherId: input.assignment.teacherId,
    studentUid: input.studentUid,
    studentName: input.studentName,
    parentUids: (input.parentUids || []).slice(0, 5),
    attemptNumber: input.attemptNumber,
    status,
    syncState: 'local_only',
    answers: input.answers,
    writingText: (input.writingText || '').slice(0, 15000),
    speakingAudioUrl: input.speakingAudioUrl || '',
    attachments: input.attachments || [],
    pronunciationSummary: input.pronunciationSummary,
    autoScore: evalRes.autoGradedCount > 0 ? evalRes.autoScore : undefined,
    aiSuggestedScore: input.pronunciationSummary?.scale10Score,
    maxScore: input.assignment.maxScore,
    versionHistory,
    submittedAtMs: now,
    durationSec: input.durationSec,
    isLate,
    createdAtMs: now,
    updatedAtMs: now,
  };

  // Always save immediately to local IndexedDB & clear draft
  await LocalDatabaseProvider.putSubmission(record);
  await LocalDatabaseProvider.deleteSubmissionDraft(`${input.assignment.id}::${input.studentUid}`);

  if (!isCloudSyncActive()) {
    return {submission: record, synced: false};
  }

  const firestorePayload: Record<string, unknown> = {
    id: record.id,
    classId: record.classId,
    assignmentId: record.assignmentId,
    assignmentTitle: record.assignmentTitle,
    skill: record.skill,
    teacherId: record.teacherId,
    studentUid: record.studentUid,
    studentName: record.studentName,
    parentUids: record.parentUids || [],
    attemptNumber: record.attemptNumber,
    status: record.status,
    answers: record.answers || {},
    writingText: record.writingText || '',
    maxScore: record.maxScore,
    submittedAt: now,
    durationSec: record.durationSec || 0,
    isLate,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (record.speakingAudioUrl) firestorePayload.speakingAudioUrl = record.speakingAudioUrl;
  if (record.pronunciationSummary) {
    firestorePayload.pronunciationSummary = record.pronunciationSummary;
  }
  if (typeof record.autoScore === 'number') firestorePayload.autoScore = record.autoScore;
  if (typeof record.aiSuggestedScore === 'number') {
    firestorePayload.aiSuggestedScore = record.aiSuggestedScore;
  }

  try {
    await setDoc(doc(db, 'classes', record.classId, 'submissions', record.id), firestorePayload);
    const syncedRec: AssignmentSubmission = {...record, syncState: 'synced_cloud'};
    await LocalDatabaseProvider.putSubmission(syncedRec);
    return {submission: syncedRec, synced: true};
  } catch {
    const waitingRec: AssignmentSubmission = {
      ...record,
      status: 'waiting_sync',
      syncState: 'pending_sync',
    };
    await LocalDatabaseProvider.putSubmission(waitingRec);
    await SyncEngine.enqueue({
      id: `sub:${record.classId}:${record.id}`,
      kind: 'submission',
      payload: {classId: record.classId, submissionId: record.id, data: record},
    });
    return {submission: waitingRec, synced: false};
  }
}

export async function gradeSubmission(
  classId: string,
  submissionId: string,
  input: {
    teacherScore: number;
    teacherFeedback: string;
    rubricScores?: RubricScoreEntry[];
    status: 'graded' | 'returned' | 'retry_requested';
    teacherAudioFeedbackBlobId?: string;
    teacherCorrectionAttachment?: AttachmentFileMeta;
    annotationDataUrl?: string;
    editedBy?: string;
    editReason?: string;
  },
): Promise<void> {
  const now = Date.now();
  const list = await LocalDatabaseProvider.listSubmissionsByClass(classId);
  const existing = list.find((s) => s.id === submissionId);
  if (existing) {
    const prevScore =
      typeof existing.teacherScore === 'number'
        ? existing.teacherScore
        : typeof existing.autoScore === 'number'
          ? existing.autoScore
          : null;
    const history: GradeEditEntry[] = [...(existing.gradeHistory || [])];
    if (prevScore !== input.teacherScore || input.editReason) {
      history.push({
        editedAtMs: now,
        editedBy: input.editedBy || 'Giáo viên',
        previousScore: prevScore,
        newScore: input.teacherScore,
        reason: input.editReason?.trim() || undefined,
      });
    }

    await LocalDatabaseProvider.putSubmission({
      ...existing,
      teacherScore: input.teacherScore,
      teacherFeedback: input.teacherFeedback.trim().slice(0, 3000),
      rubricScores: input.rubricScores ?? existing.rubricScores,
      teacherAudioFeedbackBlobId:
        input.teacherAudioFeedbackBlobId !== undefined
          ? input.teacherAudioFeedbackBlobId
          : existing.teacherAudioFeedbackBlobId,
      teacherCorrectionAttachment:
        input.teacherCorrectionAttachment !== undefined
          ? input.teacherCorrectionAttachment
          : existing.teacherCorrectionAttachment,
      annotationDataUrl:
        input.annotationDataUrl !== undefined
          ? input.annotationDataUrl
          : existing.annotationDataUrl,
      gradeHistory: history,
      status: input.status,
      gradedAtMs: now,
      returnedAtMs: input.status === 'returned' ? now : existing.returnedAtMs,
      updatedAtMs: now,
    });
  }

  if (isCloudSyncActive()) {
    try {
      const patch: Record<string, unknown> = {
        teacherScore: input.teacherScore,
        teacherFeedback: input.teacherFeedback.trim().slice(0, 3000),
        status: input.status,
        gradedAt: now,
        updatedAt: serverTimestamp(),
      };
      if (input.rubricScores) patch.rubricScores = input.rubricScores;
      if (input.status === 'returned') patch.returnedAt = now;
      await updateDoc(doc(db, 'classes', classId, 'submissions', submissionId), patch);
    } catch {
      // Saved locally
    }
  }
}

export async function returnSubmissionsBulk(
  classId: string,
  submissionIds: string[],
): Promise<void> {
  if (submissionIds.length === 0) return;
  const now = Date.now();
  const list = await LocalDatabaseProvider.listSubmissionsByClass(classId);
  for (const subId of submissionIds) {
    const existing = list.find((s) => s.id === subId);
    if (existing) {
      await LocalDatabaseProvider.putSubmission({
        ...existing,
        status: 'returned',
        returnedAtMs: now,
        updatedAtMs: now,
      });
    }
  }

  if (isCloudSyncActive()) {
    try {
      const batch = writeBatch(db);
      for (const subId of submissionIds.slice(0, 100)) {
        batch.update(doc(db, 'classes', classId, 'submissions', subId), {
          status: 'returned',
          returnedAt: now,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch {
      // Returned locally
    }
  }
}

// ============================================================================
// Attendance Sessions & Optional Online QR Check-in
// ============================================================================

export async function listClassAttendance(classId: string): Promise<AttendanceSession[]> {
  const local = await LocalDatabaseProvider.listAttendanceByClass(classId);

  if (!isCloudSyncActive()) {
    return local;
  }

  try {
    const snap = await getDocs(query(collection(db, `classes/${classId}/attendance`), limit(100)));
    const merged = new Map<string, AttendanceSession>();
    for (const d of snap.docs) {
      const data = d.data();
      const item: AttendanceSession = {
        id: d.id,
        classId: String(data.classId || classId),
        teacherId: String(data.teacherId || ''),
        date: String(data.date || ''),
        lessonTitle: String(data.lessonTitle || ''),
        qrCode: typeof data.qrCode === 'string' ? data.qrCode : '',
        qrActive: Boolean(data.qrActive),
        qrExpiresAtMs: typeof data.qrExpiresAtMs === 'number' ? data.qrExpiresAtMs : undefined,
        records: (data.records as Record<string, AttendanceRecordEntry>) || {},
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
      merged.set(item.id, item);
      await LocalDatabaseProvider.putAttendance(item);
    }
    for (const loc of local) {
      if (!merged.has(loc.id)) merged.set(loc.id, loc);
    }
    return Array.from(merged.values()).sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return local;
  }
}

export async function createOrUpdateAttendanceSession(
  classroom: Classroom,
  session: {
    id?: string;
    date: string;
    lessonTitle: string;
    records: Record<string, AttendanceRecordEntry>;
  },
): Promise<AttendanceSession> {
  const isNew = !session.id;
  const id = session.id || makeId('att');
  const now = Date.now();
  const existing = !isNew
    ? (await LocalDatabaseProvider.listAttendanceByClass(classroom.id)).find((s) => s.id === id)
    : undefined;

  const full: AttendanceSession = {
    id,
    classId: classroom.id,
    teacherId: classroom.teacherId,
    date: session.date,
    lessonTitle: session.lessonTitle.trim().slice(0, 200),
    qrCode: existing?.qrCode || '',
    qrActive: existing?.qrActive || false,
    qrExpiresAtMs: existing?.qrExpiresAtMs,
    records: session.records,
    createdAtMs: existing?.createdAtMs || now,
    updatedAtMs: now,
  };

  await LocalDatabaseProvider.putAttendance(full);

  if (isCloudSyncActive()) {
    try {
      if (isNew) {
        await setDoc(doc(db, 'classes', classroom.id, 'attendance', id), {
          ...full,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'classes', classroom.id, 'attendance', id), {
          lessonTitle: full.lessonTitle,
          records: full.records,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Saved locally
    }
  }

  return full;
}

export async function openAttendanceQRSession(
  classroom: Classroom,
  session: AttendanceSession,
  durationMinutes = 15,
): Promise<{qrCode: string; expiresAtMs: number}> {
  if (!isCloudSyncActive()) {
    throw new Error(
      'Điểm danh bằng mã QR trực tuyến cần bật đồng bộ Firebase trong Cài đặt → Kết nối dịch vụ. Bạn vẫn có thể điểm danh thủ công ngoại tuyến ngay bây giờ.',
    );
  }
  const qrCode = generateShortCode('DD', 6);
  const expiresAtMs = Date.now() + durationMinutes * 60 * 1000;
  try {
    const batch = writeBatch(db);
    if (session.qrCode) {
      batch.delete(doc(db, 'attendanceCodes', session.qrCode));
    }
    batch.update(doc(db, 'classes', classroom.id, 'attendance', session.id), {
      qrCode,
      qrActive: true,
      qrExpiresAtMs: expiresAtMs,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'attendanceCodes', qrCode), {
      code: qrCode,
      classId: classroom.id,
      className: classroom.name,
      sessionId: session.id,
      teacherId: classroom.teacherId,
      lessonTitle: session.lessonTitle || `Buổi học ${session.date}`,
      expiresAtMs,
      active: true,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    await LocalDatabaseProvider.putAttendance({
      ...session,
      qrCode,
      qrActive: true,
      qrExpiresAtMs: expiresAtMs,
      updatedAtMs: Date.now(),
    });
    return {qrCode, expiresAtMs};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classes/${classroom.id}/attendance/${session.id}`);
  }
}

export async function closeAttendanceQRSession(
  classId: string,
  session: AttendanceSession,
): Promise<void> {
  await LocalDatabaseProvider.putAttendance({
    ...session,
    qrActive: false,
    updatedAtMs: Date.now(),
  });

  if (isCloudSyncActive()) {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'classes', classId, 'attendance', session.id), {
        qrActive: false,
        updatedAt: serverTimestamp(),
      });
      if (session.qrCode) {
        batch.delete(doc(db, 'attendanceCodes', session.qrCode));
      }
      await batch.commit();
    } catch {
      // Closed locally
    }
  }
}

export async function studentCheckInWithAttendanceCode(
  codeRaw: string,
  studentUid: string,
): Promise<{className: string; lessonTitle: string; status: AttendanceStatus}> {
  if (!isCloudSyncActive()) {
    throw new Error(
      'Điểm danh bằng mã QR yêu cầu kết nối đám mây Firebase và đăng nhập tài khoản học sinh.',
    );
  }
  const code = codeRaw.trim().toUpperCase();
  try {
    const codeSnap = await getDoc(doc(db, 'attendanceCodes', code));
    if (!codeSnap.exists() || !codeSnap.data().active) {
      throw new Error('Mã điểm danh không hợp lệ hoặc phiên điểm danh đã đóng.');
    }
    const info = codeSnap.data();
    const expiresAtMs = Number(info.expiresAtMs || 0);
    if (expiresAtMs > 0 && Date.now() > expiresAtMs) {
      throw new Error('Mã điểm danh QR đã hết thời hạn hiệu lực.');
    }
    const classId = String(info.classId);
    const sessionId = String(info.sessionId);

    const memberSnap = await getDoc(doc(db, 'classes', classId, 'members', studentUid));
    if (!memberSnap.exists()) {
      throw new Error('Tài khoản của bạn chưa thuộc danh sách lớp học này.');
    }

    const sessionSnap = await getDoc(doc(db, 'classes', classId, 'attendance', sessionId));
    if (!sessionSnap.exists() || !sessionSnap.data().qrActive) {
      throw new Error('Phiên điểm danh hiện không còn mở.');
    }
    const existingRecords = (sessionSnap.data().records || {}) as Record<
      string,
      AttendanceRecordEntry
    >;
    if (existingRecords[studentUid]) {
      throw new Error('Bạn đã điểm danh cho buổi học này rồi.');
    }

    await updateDoc(doc(db, 'classes', classId, 'attendance', sessionId), {
      [`records.${studentUid}`]: {
        status: 'present',
        checkedAtMs: Date.now(),
        method: 'qr',
      },
      updatedAt: serverTimestamp(),
    });

    return {
      className: String(info.className || 'Lớp học'),
      lessonTitle: String(info.lessonTitle || 'Buổi học'),
      status: 'present',
    };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Mã điểm danh') ||
        err.message.includes('Tài khoản của bạn') ||
        err.message.includes('Phiên điểm danh') ||
        err.message.includes('Bạn đã điểm danh'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `attendanceCodes/${code}`);
  }
}

// ============================================================================
// Teaching Schedules CRUD (Local-First + Cloud Mirror)
// ============================================================================

export async function listTeacherSchedules(teacherId: string): Promise<TeachingScheduleItem[]> {
  const local = await LocalDatabaseProvider.listSchedules();

  if (!isCloudSyncActive()) {
    return local;
  }

  try {
    const q = query(
      collection(db, 'teachingSchedules'),
      where('teacherId', '==', teacherId),
      limit(150),
    );
    const snap = await getDocs(q);
    const merged = new Map<string, TeachingScheduleItem>();
    for (const d of snap.docs) {
      const data = d.data();
      const item: TeachingScheduleItem = {
        id: d.id,
        teacherId: String(data.teacherId || teacherId),
        classId: typeof data.classId === 'string' ? data.classId : '',
        className: typeof data.className === 'string' ? data.className : '',
        lessonId: typeof data.lessonId === 'string' ? data.lessonId : '',
        lessonTitle: typeof data.lessonTitle === 'string' ? data.lessonTitle : '',
        title: String(data.title || ''),
        date: String(data.date || ''),
        startTime: String(data.startTime || '07:30'),
        endTime: String(data.endTime || '08:15'),
        room: typeof data.room === 'string' ? data.room : '',
        notes: typeof data.notes === 'string' ? data.notes : '',
        recurrence: (data.recurrence as 'none' | 'weekly') || 'none',
        status: (data.status as TeachingScheduleItem['status']) || 'scheduled',
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
      merged.set(item.id, item);
      await LocalDatabaseProvider.putSchedule(item);
    }
    for (const loc of local) {
      if (!merged.has(loc.id)) merged.set(loc.id, loc);
    }
    return Array.from(merged.values()).sort((a, b) =>
      `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
    );
  } catch {
    return local;
  }
}

export async function saveTeachingSchedule(
  item: Omit<TeachingScheduleItem, 'id' | 'createdAtMs' | 'updatedAtMs'> & {id?: string},
): Promise<TeachingScheduleItem> {
  const isNew = !item.id;
  const id = item.id || makeId('sch');
  const now = Date.now();
  const full: TeachingScheduleItem = {
    id,
    teacherId: item.teacherId,
    classId: item.classId || '',
    className: (item.className || '').slice(0, 100),
    lessonId: item.lessonId || '',
    lessonTitle: (item.lessonTitle || '').slice(0, 200),
    eventType: item.eventType || 'lesson',
    title: item.title.trim().slice(0, 200),
    date: item.date,
    startTime: item.startTime,
    endTime: item.endTime,
    room: (item.room || '').trim().slice(0, 80),
    notes: (item.notes || '').trim().slice(0, 1000),
    recurrence: item.recurrence || 'none',
    status: item.status || 'scheduled',
    createdAtMs: now,
    updatedAtMs: now,
  };

  await LocalDatabaseProvider.putSchedule(full);

  if (isCloudSyncActive()) {
    try {
      if (isNew) {
        await setDoc(doc(db, 'teachingSchedules', id), {
          ...full,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'teachingSchedules', id), {
          classId: full.classId,
          className: full.className,
          lessonId: full.lessonId,
          lessonTitle: full.lessonTitle,
          eventType: full.eventType,
          title: full.title,
          date: full.date,
          startTime: full.startTime,
          endTime: full.endTime,
          room: full.room,
          notes: full.notes,
          recurrence: full.recurrence,
          status: full.status,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Saved locally
    }
  }

  return full;
}

export async function deleteTeachingSchedule(scheduleId: string): Promise<void> {
  await LocalDatabaseProvider.deleteSchedule(scheduleId);

  if (isCloudSyncActive()) {
    try {
      await deleteDoc(doc(db, 'teachingSchedules', scheduleId));
    } catch {
      // Deleted locally
    }
  }
}

// ============================================================================
// Pronunciation Attempts Log (Local-First IndexedDB + Optional Cloud Sync)
// ============================================================================

export type StoredPronunciationAttempt = LocalPronunciationRecord;

export async function savePronunciationAttempt(
  attempt: Omit<StoredPronunciationAttempt, 'id' | 'createdAtMs'>,
): Promise<StoredPronunciationAttempt> {
  const id = makeId('pron');
  const full: StoredPronunciationAttempt = {...attempt, id, createdAtMs: Date.now()};

  await LocalDatabaseProvider.putPronunciationAttempt(full);

  if (!isCloudSyncActive()) {
    return full;
  }

  try {
    const payload: Record<string, unknown> = {
      id,
      userId: attempt.userId,
      mode: attempt.mode,
      targetText: attempt.targetText.slice(0, 1500),
      evaluationType: attempt.evaluationType,
      createdAt: serverTimestamp(),
    };
    if (attempt.teacherId) payload.teacherId = attempt.teacherId;
    if (attempt.classId) payload.classId = attempt.classId;
    if (attempt.assignmentId) payload.assignmentId = attempt.assignmentId;
    if (attempt.accent) payload.accent = attempt.accent;
    if (typeof attempt.overallScore === 'number') payload.overallScore = attempt.overallScore;
    if (typeof attempt.scale10Score === 'number') payload.scale10Score = attempt.scale10Score;
    if (attempt.transcript) payload.transcript = attempt.transcript.slice(0, 2000);
    if (attempt.feedbackVi) payload.feedbackVi = attempt.feedbackVi.slice(0, 2000);

    await setDoc(doc(db, 'pronunciationAttempts', id), payload);
    return full;
  } catch {
    await SyncEngine.enqueue({
      id: `pron:${id}`,
      kind: 'pronunciation_attempt',
      payload: {attempt: full},
    });
    return full;
  }
}

export async function listUserPronunciationAttempts(
  userId: string,
): Promise<StoredPronunciationAttempt[]> {
  const local = await LocalDatabaseProvider.listPronunciationAttempts();
  if (!isCloudSyncActive()) {
    return local;
  }
  try {
    const q = query(
      collection(db, 'pronunciationAttempts'),
      where('userId', '==', userId),
      limit(60),
    );
    const snap = await getDocs(q);
    const merged = new Map<string, StoredPronunciationAttempt>();
    for (const d of snap.docs) {
      const data = d.data();
      const item: StoredPronunciationAttempt = {
        id: d.id,
        userId: String(data.userId || userId),
        teacherId: typeof data.teacherId === 'string' ? data.teacherId : undefined,
        classId: typeof data.classId === 'string' ? data.classId : undefined,
        assignmentId: typeof data.assignmentId === 'string' ? data.assignmentId : undefined,
        mode: (data.mode as StoredPronunciationAttempt['mode']) || 'word',
        targetText: String(data.targetText || ''),
        accent: (data.accent as 'en-GB' | 'en-US') || 'en-GB',
        evaluationType:
          (data.evaluationType as StoredPronunciationAttempt['evaluationType']) ||
          'offline_recording',
        overallScore: typeof data.overallScore === 'number' ? data.overallScore : undefined,
        scale10Score: typeof data.scale10Score === 'number' ? data.scale10Score : undefined,
        transcript: typeof data.transcript === 'string' ? data.transcript : undefined,
        feedbackVi: typeof data.feedbackVi === 'string' ? data.feedbackVi : undefined,
        createdAtMs: tsToMs(data.createdAt),
      };
      merged.set(item.id, item);
    }
    for (const loc of local) {
      if (!merged.has(loc.id)) merged.set(loc.id, loc);
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return local;
  }
}

// ============================================================================
// Admin Management (Verified Admin Only via Cloud Mode)
// ============================================================================

export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  if (!isCloudSyncActive()) {
    return [];
  }
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: String(data.email || ''),
        displayName: String(data.displayName || ''),
        role: (data.role as UserRole) || 'student',
        schoolName: typeof data.schoolName === 'string' ? data.schoolName : '',
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateUserRole(targetUser: UserProfile, nextRole: UserRole): Promise<void> {
  if (!isCloudSyncActive()) {
    throw new Error('Phân quyền tài khoản yêu cầu đăng nhập Quản trị viên ở chế độ đám mây Firebase.');
  }
  const path = `users/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    if (nextRole === 'admin') {
      batch.set(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        createdAt: serverTimestamp(),
      });
    } else if (targetUser.role === 'admin') {
      batch.delete(doc(db, 'admins', targetUser.uid));
    }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

// ============================================================================
// Offline File Exchange, Drafts, Blobs, Announcements & Materials
// ============================================================================

export async function duplicateClassAssignment(
  source: ClassAssignment,
  targetClass: Classroom,
  titleOverride?: string,
): Promise<ClassAssignment> {
  return createClassAssignment({
    ...source,
    classId: targetClass.id,
    className: targetClass.name,
    title: titleOverride?.trim() || `${source.title} (${targetClass.name})`,
    targetScope: 'class',
    targetGroupName: undefined,
    targetStudentIds: undefined,
    status: 'published',
    contentSnapshot: structuredClone(source.contentSnapshot),
  });
}

export function exportAssignmentPackageFile(assignment: ClassAssignment): void {
  const payload = {
    format: 'english-lesson-studio-assignment-package',
    version: 1,
    exportedAt: new Date().toISOString(),
    assignment,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const slug =
    assignment.title
      .replace(/[^a-zA-Z0-9\u00C0-\u1EF9\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_') || 'bai_tap';
  a.download = `${slug}.els-task.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportSubmissionPackageFile(
  submission: AssignmentSubmission,
  assignmentTitle: string,
): void {
  const payload = {
    format: 'english-lesson-studio-submission-package',
    version: 1,
    exportedAt: new Date().toISOString(),
    assignmentTitle,
    submission,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const stuSlug =
    submission.studentName
      .replace(/[^a-zA-Z0-9\u00C0-\u1EF9\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_') || 'hoc_sinh';
  a.download = `BaiLam_${stuSlug}_L${submission.attemptNumber}.els-sub.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importSubmissionPackageFile(
  file: File,
  targetClassId: string,
  targetTeacherId: string,
): Promise<AssignmentSubmission> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const sub = parsed?.submission as AssignmentSubmission | undefined;
  if (!sub || typeof sub !== 'object' || !sub.assignmentId || !sub.studentName) {
    throw new Error('Tệp kết quả bài làm không đúng định dạng (.els-sub.json).');
  }
  const imported: AssignmentSubmission = {
    ...sub,
    id: sub.id || makeId('sub'),
    classId: targetClassId,
    teacherId: targetTeacherId,
    syncState: 'local_only',
    updatedAtMs: Date.now(),
  };
  await LocalDatabaseProvider.putSubmission(imported);
  return imported;
}

export async function saveSubmissionDraft(draft: SubmissionDraftRecord): Promise<void> {
  await LocalDatabaseProvider.putSubmissionDraft(draft);
}

export async function loadSubmissionDraft(
  assignmentId: string,
  studentUid: string,
): Promise<SubmissionDraftRecord | null> {
  return LocalDatabaseProvider.getSubmissionDraft(`${assignmentId}::${studentUid}`);
}

export async function saveSubmissionBinaryFile(
  file: File | Blob,
  name: string,
): Promise<AttachmentFileMeta> {
  const id = makeId('file');
  const saved = await LocalDatabaseProvider.saveSubmissionFileBlob(id, name, file);
  let dataUrl: string | undefined;
  if (saved.mimeType.startsWith('image/') && saved.sizeBytes <= 600_000) {
    dataUrl = await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(file);
    });
  }
  return {
    id,
    name: saved.name,
    mimeType: saved.mimeType,
    sizeBytes: saved.sizeBytes,
    blobId: id,
    dataUrl,
    uploadedAtMs: Date.now(),
  };
}

export async function loadSubmissionBinaryBlob(blobId: string): Promise<Blob | null> {
  const rec = await LocalDatabaseProvider.getSubmissionFileBlob(blobId);
  return rec?.blob || null;
}

export async function listClassAnnouncements(classId: string): Promise<ClassAnnouncement[]> {
  return LocalDatabaseProvider.listAnnouncementsByClass(classId);
}

export async function saveClassAnnouncement(
  input: Omit<ClassAnnouncement, 'id' | 'replies' | 'createdAtMs' | 'updatedAtMs'> & {
    id?: string;
    replies?: ClassAnnouncementReply[];
  },
): Promise<ClassAnnouncement> {
  const now = Date.now();
  const full: ClassAnnouncement = {
    id: input.id || makeId('ann'),
    classId: input.classId,
    teacherId: input.teacherId,
    authorName: input.authorName,
    kind: input.kind,
    targetScope: input.targetScope,
    targetStudentId: input.targetStudentId,
    targetStudentName: input.targetStudentName,
    lessonTitle: input.lessonTitle,
    title: input.title.trim().slice(0, 200),
    content: input.content.trim().slice(0, 3000),
    deliveryStatus: isCloudSyncActive() ? 'sent_online' : 'draft_local',
    replies: input.replies || [],
    createdAtMs: now,
    updatedAtMs: now,
  };
  await LocalDatabaseProvider.putAnnouncement(full);
  return full;
}

export async function addAnnouncementReply(
  announcement: ClassAnnouncement,
  reply: Omit<ClassAnnouncementReply, 'id' | 'createdAtMs'>,
): Promise<ClassAnnouncement> {
  const next: ClassAnnouncement = {
    ...announcement,
    replies: [
      ...announcement.replies,
      {
        ...reply,
        id: makeId('rep'),
        createdAtMs: Date.now(),
      },
    ],
    updatedAtMs: Date.now(),
  };
  await LocalDatabaseProvider.putAnnouncement(next);
  return next;
}

export async function deleteClassAnnouncement(id: string): Promise<void> {
  await LocalDatabaseProvider.deleteAnnouncement(id);
}

export async function listClassMaterials(classId: string): Promise<ClassMaterialLink[]> {
  return LocalDatabaseProvider.listMaterialsByClass(classId);
}

export async function saveClassMaterial(
  input: Omit<ClassMaterialLink, 'id' | 'createdAtMs'>,
): Promise<ClassMaterialLink> {
  const full: ClassMaterialLink = {
    ...input,
    id: makeId('mat'),
    createdAtMs: Date.now(),
  };
  await LocalDatabaseProvider.putMaterial(full);
  return full;
}

export async function deleteClassMaterial(id: string): Promise<void> {
  await LocalDatabaseProvider.deleteMaterial(id);
}
