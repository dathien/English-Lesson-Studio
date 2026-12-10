import {doc, serverTimestamp, setDoc} from 'firebase/firestore';
import {db} from '../firebase';
import type {AssignmentSubmission, OfflineSyncQueueItem} from '../types/classroom';
import {LocalDatabaseProvider, type LocalPronunciationRecord} from './LocalDatabaseProvider';
import {isCloudSyncActive} from './FirebaseDatabaseProvider';
import {loadServicePreferences} from './ServiceConnectionsProvider';

export const SyncEngine = {
  async listQueue(): Promise<OfflineSyncQueueItem[]> {
    return LocalDatabaseProvider.listSyncQueue();
  },

  async enqueue(
    item: Omit<OfflineSyncQueueItem, 'status' | 'retries' | 'createdAtMs' | 'updatedAtMs'>,
  ): Promise<OfflineSyncQueueItem> {
    const existingList = await LocalDatabaseProvider.listSyncQueue();
    const existing = existingList.find((q) => q.id === item.id);
    const record: OfflineSyncQueueItem = {
      ...item,
      status: 'saved_local',
      retries: existing ? existing.retries : 0,
      createdAtMs: existing ? existing.createdAtMs : Date.now(),
      updatedAtMs: Date.now(),
    };
    await LocalDatabaseProvider.putSyncQueueItem(record);
    return record;
  },

  async clearSynced(): Promise<void> {
    await LocalDatabaseProvider.clearSyncedItems();
  },

  async flushNow(): Promise<{synced: number; failed: number; skippedReason?: string}> {
    if (!isCloudSyncActive()) {
      return {
        synced: 0,
        failed: 0,
        skippedReason: 'Đang ở chế độ cục bộ hoặc chưa kết nối đồng bộ Firebase.',
      };
    }

    const queue = await LocalDatabaseProvider.listSyncQueue();
    const pending = queue.filter((q) => q.status === 'saved_local' || q.status === 'retry_needed');
    if (pending.length === 0) return {synced: 0, failed: 0};

    let synced = 0;
    let failed = 0;

    for (const item of pending) {
      await LocalDatabaseProvider.putSyncQueueItem({
        ...item,
        status: 'syncing',
        updatedAtMs: Date.now(),
      });

      try {
        if (item.kind === 'submission') {
          const sub = item.payload.data as AssignmentSubmission;
          await setDoc(doc(db, 'classes', sub.classId, 'submissions', sub.id), {
            id: sub.id,
            classId: sub.classId,
            assignmentId: sub.assignmentId,
            assignmentTitle: sub.assignmentTitle || '',
            skill: sub.skill || 'reading',
            teacherId: sub.teacherId,
            studentUid: sub.studentUid,
            studentName: sub.studentName,
            parentUids: sub.parentUids || [],
            attemptNumber: sub.attemptNumber,
            status: sub.status,
            answers: sub.answers || {},
            writingText: sub.writingText || '',
            ...(sub.speakingAudioUrl ? {speakingAudioUrl: sub.speakingAudioUrl} : {}),
            ...(sub.pronunciationSummary ? {pronunciationSummary: sub.pronunciationSummary} : {}),
            ...(typeof sub.autoScore === 'number' ? {autoScore: sub.autoScore} : {}),
            maxScore: sub.maxScore,
            submittedAt: sub.submittedAtMs || Date.now(),
            durationSec: sub.durationSec || 0,
            isLate: Boolean(sub.isLate),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (item.kind === 'pronunciation_attempt') {
          const att = item.payload.attempt as LocalPronunciationRecord;
          await setDoc(doc(db, 'pronunciationAttempts', att.id), {
            id: att.id,
            userId: att.userId,
            mode: att.mode,
            targetText: att.targetText,
            evaluationType: att.evaluationType,
            ...(typeof att.overallScore === 'number' ? {overallScore: att.overallScore} : {}),
            ...(typeof att.scale10Score === 'number' ? {scale10Score: att.scale10Score} : {}),
            ...(att.transcript ? {transcript: att.transcript} : {}),
            ...(att.feedbackVi ? {feedbackVi: att.feedbackVi} : {}),
            createdAt: serverTimestamp(),
          });
        }

        await LocalDatabaseProvider.putSyncQueueItem({
          ...item,
          status: 'synced',
          lastError: undefined,
          updatedAtMs: Date.now(),
        });
        synced++;
      } catch (err) {
        await LocalDatabaseProvider.putSyncQueueItem({
          ...item,
          status: 'retry_needed',
          retries: item.retries + 1,
          lastError: err instanceof Error ? err.message : 'Đồng bộ thất bại',
          updatedAtMs: Date.now(),
        });
        failed++;
      }
    }

    return {synced, failed};
  },

  registerReconnectListener(): () => void {
    if (typeof window === 'undefined') return () => {};
    const onOnline = () => {
      const prefs = loadServicePreferences();
      if (prefs.autoSyncOnReconnect && isCloudSyncActive()) {
        void SyncEngine.flushNow();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  },
};
