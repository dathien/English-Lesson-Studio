import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import type {
  AssignmentSubmission,
  AttendanceSession,
  ClassAnnouncement,
  ClassAssignment,
  ClassMaterialLink,
  ClassMember,
  Classroom,
  OfflineSyncQueueItem,
  StudentEnrollment,
  SubmissionDraftRecord,
  TeachingScheduleItem,
} from '../types/classroom';

export interface LocalPronunciationRecord {
  id: string;
  userId: string;
  teacherId?: string;
  classId?: string;
  assignmentId?: string;
  mode: 'word' | 'sentence' | 'passage' | 'free';
  targetText: string;
  accent?: 'en-GB' | 'en-US';
  evaluationType: 'ai_pronunciation' | 'transcript_comparison' | 'offline_recording';
  overallScore?: number;
  scale10Score?: number;
  transcript?: string;
  feedbackVi?: string;
  audioBlobId?: string;
  createdAtMs: number;
}

export interface LocalAudioBlobRecord {
  id: string;
  mimeType: string;
  blob: Blob;
  createdAtMs: number;
}

interface ClassroomLocalDB extends DBSchema {
  classes: {
    key: string;
    value: Classroom;
    indexes: {'by-teacher': string; 'by-updated': number};
  };
  classMembers: {
    key: string;
    value: ClassMember;
    indexes: {'by-class': string; 'by-teacher': string};
  };
  enrollments: {
    key: string;
    value: StudentEnrollment;
    indexes: {'by-student': string; 'by-class': string};
  };
  assignments: {
    key: string;
    value: ClassAssignment;
    indexes: {'by-class': string; 'by-created': number};
  };
  classSubmissions: {
    key: string;
    value: AssignmentSubmission;
    indexes: {'by-class': string; 'by-assignment': string; 'by-student': string};
  };
  attendanceSessions: {
    key: string;
    value: AttendanceSession;
    indexes: {'by-class': string; 'by-date': string};
  };
  teachingSchedules: {
    key: string;
    value: TeachingScheduleItem;
    indexes: {'by-teacher': string; 'by-date': string};
  };
  pronunciationAttempts: {
    key: string;
    value: LocalPronunciationRecord;
    indexes: {'by-user': string; 'by-created': number};
  };
  audioBlobs: {
    key: string;
    value: LocalAudioBlobRecord;
    indexes: {'by-created': number};
  };
  syncQueue: {
    key: string;
    value: OfflineSyncQueueItem;
    indexes: {'by-status': string; 'by-updated': number};
  };
  classAnnouncements: {
    key: string;
    value: ClassAnnouncement;
    indexes: {'by-class': string; 'by-created': number};
  };
  classMaterials: {
    key: string;
    value: ClassMaterialLink;
    indexes: {'by-class': string; 'by-created': number};
  };
  submissionDrafts: {
    key: string;
    value: SubmissionDraftRecord;
    indexes: {'by-assignment': string};
  };
  submissionFiles: {
    key: string;
    value: {id: string; name: string; mimeType: string; blob: Blob; createdAtMs: number};
    indexes: {'by-created': number};
  };
}

const LOCAL_CLASSROOM_DB_NAME = 'english-lesson-studio-classroom-db';
const LOCAL_CLASSROOM_DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<ClassroomLocalDB>> | null = null;

function getLocalDB(): Promise<IDBPDatabase<ClassroomLocalDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ClassroomLocalDB>(LOCAL_CLASSROOM_DB_NAME, LOCAL_CLASSROOM_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('classes')) {
          const s = db.createObjectStore('classes', {keyPath: 'id'});
          s.createIndex('by-teacher', 'teacherId');
          s.createIndex('by-updated', 'updatedAtMs');
        }
        if (!db.objectStoreNames.contains('classMembers')) {
          const s = db.createObjectStore('classMembers', {keyPath: 'id'});
          s.createIndex('by-class', 'classId');
          s.createIndex('by-teacher', 'teacherId');
        }
        if (!db.objectStoreNames.contains('enrollments')) {
          const s = db.createObjectStore('enrollments', {keyPath: 'id'});
          s.createIndex('by-student', 'studentUid');
          s.createIndex('by-class', 'classId');
        }
        if (!db.objectStoreNames.contains('assignments')) {
          const s = db.createObjectStore('assignments', {keyPath: 'id'});
          s.createIndex('by-class', 'classId');
          s.createIndex('by-created', 'createdAtMs');
        }
        if (!db.objectStoreNames.contains('classSubmissions')) {
          const s = db.createObjectStore('classSubmissions', {keyPath: 'id'});
          s.createIndex('by-class', 'classId');
          s.createIndex('by-assignment', 'assignmentId');
          s.createIndex('by-student', 'studentUid');
        }
        if (!db.objectStoreNames.contains('attendanceSessions')) {
          const s = db.createObjectStore('attendanceSessions', {keyPath: 'id'});
          s.createIndex('by-class', 'classId');
          s.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('teachingSchedules')) {
          const s = db.createObjectStore('teachingSchedules', {keyPath: 'id'});
          s.createIndex('by-teacher', 'teacherId');
          s.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('pronunciationAttempts')) {
          const s = db.createObjectStore('pronunciationAttempts', {keyPath: 'id'});
          s.createIndex('by-user', 'userId');
          s.createIndex('by-created', 'createdAtMs');
        }
        if (!db.objectStoreNames.contains('audioBlobs')) {
          const s = db.createObjectStore('audioBlobs', {keyPath: 'id'});
          s.createIndex('by-created', 'createdAtMs');
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          const s = db.createObjectStore('syncQueue', {keyPath: 'id'});
          s.createIndex('by-status', 'status');
          s.createIndex('by-updated', 'updatedAtMs');
        }
        if (!db.objectStoreNames.contains('classAnnouncements')) {
          const s = db.createObjectStore('classAnnouncements', {keyPath: 'id'});
          s.createIndex('by-class', 'classId');
          s.createIndex('by-created', 'createdAtMs');
        }
        if (!db.objectStoreNames.contains('classMaterials')) {
          const s = db.createObjectStore('classMaterials', {keyPath: 'id'});
          s.createIndex('by-class', 'classId');
          s.createIndex('by-created', 'createdAtMs');
        }
        if (!db.objectStoreNames.contains('submissionDrafts')) {
          const s = db.createObjectStore('submissionDrafts', {keyPath: 'id'});
          s.createIndex('by-assignment', 'assignmentId');
        }
        if (!db.objectStoreNames.contains('submissionFiles')) {
          const s = db.createObjectStore('submissionFiles', {keyPath: 'id'});
          s.createIndex('by-created', 'createdAtMs');
        }
      },
    });
  }
  return dbPromise;
}

export const LocalDatabaseProvider = {
  // Classes
  async listClasses(): Promise<Classroom[]> {
    const db = await getLocalDB();
    const list = await db.getAll('classes');
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async putClass(cls: Classroom): Promise<Classroom> {
    const db = await getLocalDB();
    await db.put('classes', cls);
    return cls;
  },
  async deleteClass(classId: string): Promise<void> {
    const db = await getLocalDB();
    await db.delete('classes', classId);
  },

  // Class Members
  async listMembersByClass(classId: string): Promise<ClassMember[]> {
    const db = await getLocalDB();
    const list = await db.getAllFromIndex('classMembers', 'by-class', classId);
    return list.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  },
  async putMember(member: ClassMember): Promise<ClassMember> {
    const db = await getLocalDB();
    await db.put('classMembers', member);
    return member;
  },
  async deleteMember(memberId: string): Promise<void> {
    const db = await getLocalDB();
    await db.delete('classMembers', memberId);
  },

  // Enrollments
  async listEnrollments(): Promise<StudentEnrollment[]> {
    const db = await getLocalDB();
    return db.getAll('enrollments');
  },
  async putEnrollment(item: StudentEnrollment): Promise<void> {
    const db = await getLocalDB();
    await db.put('enrollments', item);
  },

  // Assignments
  async listAssignmentsByClass(classId: string): Promise<ClassAssignment[]> {
    const db = await getLocalDB();
    const list = await db.getAllFromIndex('assignments', 'by-class', classId);
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  },
  async putAssignment(item: ClassAssignment): Promise<ClassAssignment> {
    const db = await getLocalDB();
    await db.put('assignments', item);
    return item;
  },
  async deleteAssignment(assignmentId: string): Promise<void> {
    const db = await getLocalDB();
    await db.delete('assignments', assignmentId);
  },

  // Submissions
  async listSubmissionsByClass(classId: string): Promise<AssignmentSubmission[]> {
    const db = await getLocalDB();
    const list = await db.getAllFromIndex('classSubmissions', 'by-class', classId);
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async putSubmission(item: AssignmentSubmission): Promise<AssignmentSubmission> {
    const db = await getLocalDB();
    await db.put('classSubmissions', item);
    return item;
  },

  // Attendance
  async listAttendanceByClass(classId: string): Promise<AttendanceSession[]> {
    const db = await getLocalDB();
    const list = await db.getAllFromIndex('attendanceSessions', 'by-class', classId);
    return list.sort((a, b) => b.date.localeCompare(a.date));
  },
  async putAttendance(item: AttendanceSession): Promise<AttendanceSession> {
    const db = await getLocalDB();
    await db.put('attendanceSessions', item);
    return item;
  },

  // Teaching Schedules
  async listSchedules(): Promise<TeachingScheduleItem[]> {
    const db = await getLocalDB();
    const list = await db.getAll('teachingSchedules');
    return list.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  },
  async putSchedule(item: TeachingScheduleItem): Promise<TeachingScheduleItem> {
    const db = await getLocalDB();
    await db.put('teachingSchedules', item);
    return item;
  },
  async deleteSchedule(id: string): Promise<void> {
    const db = await getLocalDB();
    await db.delete('teachingSchedules', id);
  },

  // Pronunciation Attempts & Binary Audio Storage (NEVER localStorage)
  async listPronunciationAttempts(): Promise<LocalPronunciationRecord[]> {
    const db = await getLocalDB();
    const list = await db.getAll('pronunciationAttempts');
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  },
  async putPronunciationAttempt(item: LocalPronunciationRecord): Promise<LocalPronunciationRecord> {
    const db = await getLocalDB();
    await db.put('pronunciationAttempts', item);
    return item;
  },
  async saveAudioBlob(id: string, blob: Blob): Promise<string> {
    const db = await getLocalDB();
    await db.put('audioBlobs', {
      id,
      mimeType: blob.type || 'audio/webm',
      blob,
      createdAtMs: Date.now(),
    });
    return id;
  },
  async getAudioBlob(id: string): Promise<Blob | null> {
    const db = await getLocalDB();
    const rec = await db.get('audioBlobs', id);
    return rec?.blob || null;
  },

  // Offline Sync Queue (IndexedDB-backed)
  async listSyncQueue(): Promise<OfflineSyncQueueItem[]> {
    const db = await getLocalDB();
    const list = await db.getAll('syncQueue');
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async putSyncQueueItem(item: OfflineSyncQueueItem): Promise<void> {
    const db = await getLocalDB();
    await db.put('syncQueue', item);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('els-sync-queue-changed'));
    }
  },
  async clearSyncedItems(): Promise<void> {
    const db = await getLocalDB();
    const all = await db.getAll('syncQueue');
    const tx = db.transaction('syncQueue', 'readwrite');
    for (const item of all) {
      if (item.status === 'synced') {
        await tx.store.delete(item.id);
      }
    }
    await tx.done;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('els-sync-queue-changed'));
    }
  },

  // Announcements & Lesson Q&A
  async listAnnouncementsByClass(classId: string): Promise<ClassAnnouncement[]> {
    const db = await getLocalDB();
    const list = await db.getAllFromIndex('classAnnouncements', 'by-class', classId);
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async putAnnouncement(item: ClassAnnouncement): Promise<ClassAnnouncement> {
    const db = await getLocalDB();
    await db.put('classAnnouncements', item);
    return item;
  },
  async deleteAnnouncement(id: string): Promise<void> {
    const db = await getLocalDB();
    await db.delete('classAnnouncements', id);
  },

  // Class Materials Links
  async listMaterialsByClass(classId: string): Promise<ClassMaterialLink[]> {
    const db = await getLocalDB();
    const list = await db.getAllFromIndex('classMaterials', 'by-class', classId);
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  },
  async putMaterial(item: ClassMaterialLink): Promise<ClassMaterialLink> {
    const db = await getLocalDB();
    await db.put('classMaterials', item);
    return item;
  },
  async deleteMaterial(id: string): Promise<void> {
    const db = await getLocalDB();
    await db.delete('classMaterials', id);
  },

  // Student Submission Drafts
  async getSubmissionDraft(id: string): Promise<SubmissionDraftRecord | null> {
    const db = await getLocalDB();
    return (await db.get('submissionDrafts', id)) || null;
  },
  async putSubmissionDraft(draft: SubmissionDraftRecord): Promise<void> {
    const db = await getLocalDB();
    await db.put('submissionDrafts', draft);
  },
  async deleteSubmissionDraft(id: string): Promise<void> {
    const db = await getLocalDB();
    await db.delete('submissionDrafts', id);
  },

  // Binary Submission & Teacher Audio/File Blobs (IndexedDB only)
  async saveSubmissionFileBlob(
    id: string,
    name: string,
    blob: Blob,
  ): Promise<{id: string; name: string; mimeType: string; sizeBytes: number}> {
    const db = await getLocalDB();
    const mimeType = blob.type || 'application/octet-stream';
    await db.put('submissionFiles', {
      id,
      name,
      mimeType,
      blob,
      createdAtMs: Date.now(),
    });
    return {id, name, mimeType, sizeBytes: blob.size};
  },
  async getSubmissionFileBlob(
    id: string,
  ): Promise<{id: string; name: string; mimeType: string; blob: Blob} | null> {
    const db = await getLocalDB();
    const rec = await db.get('submissionFiles', id);
    return rec || null;
  },

  // Full Local Database Backup Export & Import (.json)
  async exportFullBackup(): Promise<string> {
    const db = await getLocalDB();
    const [
      classes,
      classMembers,
      enrollments,
      assignments,
      classSubmissions,
      attendanceSessions,
      teachingSchedules,
      pronunciationAttempts,
      classAnnouncements,
      classMaterials,
    ] = await Promise.all([
      db.getAll('classes'),
      db.getAll('classMembers'),
      db.getAll('enrollments'),
      db.getAll('assignments'),
      db.getAll('classSubmissions'),
      db.getAll('attendanceSessions'),
      db.getAll('teachingSchedules'),
      db.getAll('pronunciationAttempts'),
      db.getAll('classAnnouncements'),
      db.getAll('classMaterials'),
    ]);

    return JSON.stringify(
      {
        format: 'english-lesson-studio-classroom-backup',
        version: 2,
        exportedAt: new Date().toISOString(),
        data: {
          classes,
          classMembers,
          enrollments,
          assignments,
          classSubmissions,
          attendanceSessions,
          teachingSchedules,
          pronunciationAttempts,
          classAnnouncements,
          classMaterials,
        },
      },
      null,
      2,
    );
  },

  async importFullBackup(jsonText: string): Promise<{
    classes: number;
    members: number;
    assignments: number;
    submissions: number;
    schedules: number;
    attendance: number;
  }> {
    const parsed = JSON.parse(jsonText);
    const data = parsed?.data;
    if (!data || typeof data !== 'object') {
      throw new Error('Tệp sao lưu dữ liệu lớp học không đúng định dạng.');
    }
    const db = await getLocalDB();
    const putAll = async <K extends keyof ClassroomLocalDB>(
      storeName: K,
      items: unknown,
    ): Promise<number> => {
      if (!Array.isArray(items) || items.length === 0) return 0;
      const tx = db.transaction(storeName as never, 'readwrite');
      for (const item of items) {
        if (item && typeof item === 'object' && 'id' in item) {
          await tx.store.put(item as never);
        }
      }
      await tx.done;
      return items.length;
    };

    const [classes, members, assignments, submissions, schedules, attendance] = await Promise.all([
      putAll('classes', data.classes),
      putAll('classMembers', data.classMembers),
      putAll('assignments', data.assignments),
      putAll('classSubmissions', data.classSubmissions),
      putAll('teachingSchedules', data.teachingSchedules),
      putAll('attendanceSessions', data.attendanceSessions),
    ]);
    await putAll('enrollments', data.enrollments);
    await putAll('pronunciationAttempts', data.pronunciationAttempts);
    await putAll('classAnnouncements', data.classAnnouncements);
    await putAll('classMaterials', data.classMaterials);

    return {classes, members, assignments, submissions, schedules, attendance};
  },
};
