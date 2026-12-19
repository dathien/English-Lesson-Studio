import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import type {
  AdaptiveReviewPlanRecord,
  CurriculumUnitRecord,
  ErrorNotebookRecord,
  ExamMatrixV2,
  GameSessionRecord,
  ListeningProjectRecord,
  MediaAssetRecord,
  MediaCharacterProfile,
  QuestionBankItemV2,
  SourceDocumentRecord,
} from '../types/education';
import {INITIAL_CURRICULUM_1_12, INITIAL_SOURCE_DOCUMENTS} from '../data/curriculum1to12';
import {INITIAL_QUESTION_BANK_30} from '../data/questionBank30';
import {ORIGINAL_MEDIA_CHARACTERS} from '../data/mediaCharacters';

interface EducationSharedDB extends DBSchema {
  curriculumUnits: {
    key: string;
    value: CurriculumUnitRecord;
    indexes: {'by-grade': number};
  };
  sourceDocuments: {
    key: string;
    value: SourceDocumentRecord;
    indexes: {'by-grade': number};
  };
  questionBankV2: {
    key: string;
    value: QuestionBankItemV2;
    indexes: {'by-grade': number; 'by-type': string; 'by-skill': string; 'by-status': string};
  };
  examMatricesV2: {
    key: string;
    value: ExamMatrixV2;
    indexes: {'by-grade': number};
  };
  listeningProjects: {
    key: string;
    value: ListeningProjectRecord;
    indexes: {'by-grade': number};
  };
  mediaCharacters: {
    key: string;
    value: MediaCharacterProfile;
  };
  mediaAssets: {
    key: string;
    value: MediaAssetRecord;
    indexes: {'by-question': string};
  };
  gameSessions: {
    key: string;
    value: GameSessionRecord;
    indexes: {'by-game': string; 'by-created': number};
  };
  errorRecords: {
    key: string;
    value: ErrorNotebookRecord;
    indexes: {'by-student': string; 'by-class': string; 'by-resolved': string};
  };
  reviewPlans: {
    key: string;
    value: AdaptiveReviewPlanRecord;
    indexes: {'by-class': string};
  };
  audioSegmentBlobs: {
    key: string;
    value: {id: string; mimeType: string; blob: Blob; durationSec?: number; createdAtMs: number};
  };
}

const DB_NAME = 'english-lesson-studio-education-db';
const DB_VERSION = 1;

let eduDbPromise: Promise<IDBPDatabase<EducationSharedDB>> | null = null;

function getEduDB(): Promise<IDBPDatabase<EducationSharedDB>> {
  if (!eduDbPromise) {
    eduDbPromise = openDB<EducationSharedDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('curriculumUnits')) {
          const s = db.createObjectStore('curriculumUnits', {keyPath: 'id'});
          s.createIndex('by-grade', 'grade');
        }
        if (!db.objectStoreNames.contains('sourceDocuments')) {
          const s = db.createObjectStore('sourceDocuments', {keyPath: 'id'});
          s.createIndex('by-grade', 'grade');
        }
        if (!db.objectStoreNames.contains('questionBankV2')) {
          const s = db.createObjectStore('questionBankV2', {keyPath: 'id'});
          s.createIndex('by-grade', 'grade');
          s.createIndex('by-type', 'typeId');
          s.createIndex('by-skill', 'skill');
          s.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('examMatricesV2')) {
          const s = db.createObjectStore('examMatricesV2', {keyPath: 'id'});
          s.createIndex('by-grade', 'grade');
        }
        if (!db.objectStoreNames.contains('listeningProjects')) {
          const s = db.createObjectStore('listeningProjects', {keyPath: 'id'});
          s.createIndex('by-grade', 'grade');
        }
        if (!db.objectStoreNames.contains('mediaCharacters')) {
          db.createObjectStore('mediaCharacters', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('mediaAssets')) {
          const s = db.createObjectStore('mediaAssets', {keyPath: 'id'});
          s.createIndex('by-question', 'linkedQuestionId');
        }
        if (!db.objectStoreNames.contains('gameSessions')) {
          const s = db.createObjectStore('gameSessions', {keyPath: 'id'});
          s.createIndex('by-game', 'gameId');
          s.createIndex('by-created', 'createdAtMs');
        }
        if (!db.objectStoreNames.contains('errorRecords')) {
          const s = db.createObjectStore('errorRecords', {keyPath: 'id'});
          s.createIndex('by-student', 'studentId');
          s.createIndex('by-class', 'classId');
          s.createIndex('by-resolved', 'resolved');
        }
        if (!db.objectStoreNames.contains('reviewPlans')) {
          const s = db.createObjectStore('reviewPlans', {keyPath: 'id'});
          s.createIndex('by-class', 'classId');
        }
        if (!db.objectStoreNames.contains('audioSegmentBlobs')) {
          db.createObjectStore('audioSegmentBlobs', {keyPath: 'id'});
        }
      },
    });
  }
  return eduDbPromise;
}

export const educationStore = {
  // Curriculum 1–12
  async listCurriculumUnits(): Promise<CurriculumUnitRecord[]> {
    const db = await getEduDB();
    const custom = await db.getAll('curriculumUnits');
    const byId = new Map<string, CurriculumUnitRecord>();
    for (const u of INITIAL_CURRICULUM_1_12) byId.set(u.id, u);
    for (const u of custom) byId.set(u.id, u);
    return Array.from(byId.values()).sort((a, b) => a.grade - b.grade || a.unitNumber - b.unitNumber);
  },
  async saveCurriculumUnit(unit: CurriculumUnitRecord): Promise<CurriculumUnitRecord> {
    const db = await getEduDB();
    const next = {...unit, updatedAtMs: Date.now()};
    await db.put('curriculumUnits', next);
    return next;
  },
  async deleteCurriculumUnit(id: string): Promise<void> {
    const db = await getEduDB();
    await db.delete('curriculumUnits', id);
  },

  // Source Documents
  async listSourceDocuments(): Promise<SourceDocumentRecord[]> {
    const db = await getEduDB();
    const saved = await db.getAll('sourceDocuments');
    const byId = new Map<string, SourceDocumentRecord>();
    for (const s of INITIAL_SOURCE_DOCUMENTS) byId.set(s.id, s);
    for (const s of saved) byId.set(s.id, s);
    return Array.from(byId.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async saveSourceDocument(doc: SourceDocumentRecord): Promise<SourceDocumentRecord> {
    const db = await getEduDB();
    const next = {...doc, updatedAtMs: Date.now()};
    await db.put('sourceDocuments', next);
    return next;
  },
  async deleteSourceDocument(id: string): Promise<void> {
    const db = await getEduDB();
    await db.delete('sourceDocuments', id);
  },

  // Shared Question Bank (30 types)
  async listQuestions(): Promise<QuestionBankItemV2[]> {
    const db = await getEduDB();
    const saved = await db.getAll('questionBankV2');
    const byId = new Map<string, QuestionBankItemV2>();
    for (const q of INITIAL_QUESTION_BANK_30) byId.set(q.id, q);
    for (const q of saved) byId.set(q.id, q);
    return Array.from(byId.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async saveQuestion(item: QuestionBankItemV2): Promise<QuestionBankItemV2> {
    const db = await getEduDB();
    const next = {...item, updatedAtMs: Date.now()};
    await db.put('questionBankV2', next);
    return next;
  },
  async deleteQuestion(id: string): Promise<void> {
    const db = await getEduDB();
    await db.delete('questionBankV2', id);
  },

  // Exam Matrices V2
  async listMatrices(): Promise<ExamMatrixV2[]> {
    const db = await getEduDB();
    const list = await db.getAll('examMatricesV2');
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async saveMatrix(matrix: ExamMatrixV2): Promise<ExamMatrixV2> {
    const db = await getEduDB();
    const next = {...matrix, updatedAtMs: Date.now()};
    await db.put('examMatricesV2', next);
    return next;
  },
  async deleteMatrix(id: string): Promise<void> {
    const db = await getEduDB();
    await db.delete('examMatricesV2', id);
  },

  // Listening Projects & Audio Blobs
  async listListeningProjects(): Promise<ListeningProjectRecord[]> {
    const db = await getEduDB();
    const list = await db.getAll('listeningProjects');
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async saveListeningProject(project: ListeningProjectRecord): Promise<ListeningProjectRecord> {
    const db = await getEduDB();
    const next = {...project, updatedAtMs: Date.now()};
    await db.put('listeningProjects', next);
    return next;
  },
  async deleteListeningProject(id: string): Promise<void> {
    const db = await getEduDB();
    await db.delete('listeningProjects', id);
  },
  async saveAudioSegmentBlob(
    id: string,
    blob: Blob,
    durationSec?: number,
  ): Promise<string> {
    const db = await getEduDB();
    await db.put('audioSegmentBlobs', {
      id,
      mimeType: blob.type || 'audio/wav',
      blob,
      durationSec,
      createdAtMs: Date.now(),
    });
    return id;
  },
  async getAudioSegmentBlob(id: string): Promise<{blob: Blob; mimeType: string; durationSec?: number} | null> {
    const db = await getEduDB();
    const rec = await db.get('audioSegmentBlobs', id);
    return rec ? {blob: rec.blob, mimeType: rec.mimeType, durationSec: rec.durationSec} : null;
  },

  // Media Characters & Assets
  async listCharacters(): Promise<MediaCharacterProfile[]> {
    const db = await getEduDB();
    const saved = await db.getAll('mediaCharacters');
    const byId = new Map<string, MediaCharacterProfile>();
    for (const c of ORIGINAL_MEDIA_CHARACTERS) byId.set(c.id, c);
    for (const c of saved) byId.set(c.id, c);
    return Array.from(byId.values());
  },
  async saveCharacter(char: MediaCharacterProfile): Promise<MediaCharacterProfile> {
    const db = await getEduDB();
    await db.put('mediaCharacters', char);
    return char;
  },
  async listMediaAssets(): Promise<MediaAssetRecord[]> {
    const db = await getEduDB();
    const list = await db.getAll('mediaAssets');
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  },
  async saveMediaAsset(asset: MediaAssetRecord): Promise<MediaAssetRecord> {
    const db = await getEduDB();
    await db.put('mediaAssets', asset);
    return asset;
  },
  async deleteMediaAsset(id: string): Promise<void> {
    const db = await getEduDB();
    await db.delete('mediaAssets', id);
  },

  // Game Sessions
  async listGameSessions(): Promise<GameSessionRecord[]> {
    const db = await getEduDB();
    const list = await db.getAll('gameSessions');
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  },
  async saveGameSession(session: GameSessionRecord): Promise<GameSessionRecord> {
    const db = await getEduDB();
    await db.put('gameSessions', session);
    return session;
  },

  // Error Notebook & Adaptive Review Plans
  async listErrorRecords(): Promise<ErrorNotebookRecord[]> {
    const db = await getEduDB();
    const list = await db.getAll('errorRecords');
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  },
  async saveErrorRecord(rec: ErrorNotebookRecord): Promise<ErrorNotebookRecord> {
    const db = await getEduDB();
    await db.put('errorRecords', rec);
    return rec;
  },
  async resolveErrorRecord(id: string, resolved: boolean): Promise<void> {
    const db = await getEduDB();
    const rec = await db.get('errorRecords', id);
    if (rec) {
      await db.put('errorRecords', {...rec, resolved});
    }
  },
  async listReviewPlans(): Promise<AdaptiveReviewPlanRecord[]> {
    const db = await getEduDB();
    const list = await db.getAll('reviewPlans');
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },
  async saveReviewPlan(plan: AdaptiveReviewPlanRecord): Promise<AdaptiveReviewPlanRecord> {
    const db = await getEduDB();
    const next = {...plan, updatedAtMs: Date.now()};
    await db.put('reviewPlans', next);
    return next;
  },
  async deleteReviewPlan(id: string): Promise<void> {
    const db = await getEduDB();
    await db.delete('reviewPlans', id);
  },
};
