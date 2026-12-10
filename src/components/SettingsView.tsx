import React, {useEffect, useRef, useState} from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {AppSettings, Grade, LessonProject, SlideThemeId} from '../types/lesson';
import type {AIStatus} from '../services/aiService';
import {importLessonFromJsonFile} from '../services/storage';
import {PWAInstallButton} from './PWAInstallButton';
import {useAuth} from '../contexts/AuthContext';
import {ROLE_LABELS} from '../types/classroom';
import {
  checkServerServicesStatus,
  type ServerServicesStatus,
} from '../providers/ServiceConnectionsProvider';
import {
  isFirebaseConfigAvailable,
  verifyFirebaseConnectivity,
} from '../providers/FirebaseDatabaseProvider';
import {
  clearSyncedQueueItems,
  exportLocalClassroomBackupFile,
  flushOfflineSyncQueue,
  importLocalClassroomBackupFile,
  listOfflineSyncQueue,
} from '../services/classroomStore';

interface SettingsViewProps {
  settings: AppSettings;
  savedLessonsCount: number;
  aiStatus: AIStatus;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onLessonImported: (lesson: LessonProject) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  savedLessonsCount,
  aiStatus,
  onSaveSettings,
  onLessonImported,
}) => {
  const {
    profile,
    isCloudSignedIn,
    servicePrefs,
    updateServicePrefs,
    signInWithGoogle,
    signOut,
    updateOwnProfile,
    loadingAction,
    error: authError,
    clearError,
  } = useAuth();

  const [form, setForm] = useState<AppSettings>(settings);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const classroomBackupRef = useRef<HTMLInputElement | null>(null);

  // Service Connections panel state
  const [serverStatus, setServerStatus] = useState<ServerServicesStatus | null>(null);
  const [checkingServices, setCheckingServices] = useState(false);
  const [firebaseTestMsg, setFirebaseTestMsg] = useState<string | null>(null);
  const [syncCount, setSyncCount] = useState(0);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);

  const firebaseConfigPresent = isFirebaseConfigAvailable();

  const refreshServicesStatus = async () => {
    setCheckingServices(true);
    try {
      const [status, queue] = await Promise.all([
        checkServerServicesStatus(firebaseConfigPresent),
        listOfflineSyncQueue().catch(() => []),
      ]);
      setServerStatus(status);
      setSyncCount(queue.filter((q) => q.status !== 'synced').length);
    } finally {
      setCheckingServices(false);
    }
  };

  useEffect(() => {
    void refreshServicesStatus();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    await updateOwnProfile(form.teacherName, form.schoolName).catch(() => {});
    setSavedNotice('Đã lưu cài đặt hệ thống.');
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const lesson = await importLessonFromJsonFile(file);
      onLessonImported(lesson);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Không thể đọc tệp dự án. Vui lòng chọn đúng tệp sao lưu của English Lesson Studio.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleImportClassroomBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const sum = await importLocalClassroomBackupFile(file);
      setSyncNotice(
        `Đã khôi phục ${sum.classes} lớp, ${sum.members} học sinh, ${sum.assignments} bài tập và ${sum.submissions} bài nộp.`,
      );
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Tệp sao lưu lớp học không hợp lệ.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
          Cài đặt hệ thống &amp; Kết nối dịch vụ
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Tùy chỉnh thông số giảng dạy mặc định, quản lý kết nối dịch vụ tùy chọn, sao lưu dữ liệu và cài đặt ứng dụng ngoại tuyến.
        </p>
      </div>

      {/* 1. Teacher Defaults */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <h2 className="font-semibold text-base text-[#0F4C81]">Thông số mặc định cho giáo viên</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Tên giáo viên</label>
            <input
              type="text"
              value={form.teacherName}
              onChange={(e) => setForm({...form, teacherName: e.target.value})}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">
              Đơn vị / Trường THPT
            </label>
            <input
              type="text"
              value={form.schoolName}
              onChange={(e) => setForm({...form, schoolName: e.target.value})}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">
              Khối lớp mặc định
            </label>
            <select
              value={form.defaultGrade}
              onChange={(e) => setForm({...form, defaultGrade: Number(e.target.value) as Grade})}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value={10}>Lớp 10</option>
              <option value={11}>Lớp 11</option>
              <option value={12}>Lớp 12</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">
              Giao diện trình chiếu
            </label>
            <select
              value={form.defaultTheme}
              onChange={(e) => setForm({...form, defaultTheme: e.target.value as SlideThemeId})}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#2563EB] outline-none"
            >
              <option value="light_classroom">Giao diện sáng</option>
              <option value="dark_theater">Giao diện tối</option>
              <option value="ocean_blue">Xanh biển</option>
              <option value="emerald_fresh">Xanh lá</option>
              <option value="bright_orange">Cam sáng</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">
              Tỷ lệ chữ trình chiếu ({Math.round(form.presenterFontScale * 100)}%)
            </label>
            <input
              type="range"
              min={0.85}
              max={1.35}
              step={0.05}
              value={form.presenterFontScale}
              onChange={(e) => setForm({...form, presenterFontScale: Number(e.target.value)})}
              className="w-full mt-2 accent-[#2563EB]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.showTeacherNotesByDefault}
            onChange={(e) => setForm({...form, showTeacherNotesByDefault: e.target.checked})}
            className="accent-[#2563EB]"
          />
          Hiển thị sẵn khung Ghi chú giáo viên (Teacher Notes) khi bắt đầu trình chiếu
        </label>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 transition-opacity"
          >
            <Save className="w-4 h-4" />
            Lưu cài đặt
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-sm text-[#10B981] font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              {savedNotice}
            </span>
          )}
        </div>
      </form>

      {/* 2. Optional Service Connections Manager (Strictly inside Settings) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <h2 className="font-semibold text-base text-[#0F4C81] flex items-center gap-2">
              <Server className="w-5 h-5 text-[#2563EB]" />
              Kết nối dịch vụ (Tùy chọn)
            </h2>
            <p className="text-sm text-slate-600">
              Ứng dụng hoạt động đầy đủ ngay trên thiết bị mà không cần dịch vụ bên ngoài. Khi cần đồng bộ nhiều thiết bị hoặc tính năng trực tuyến, bạn có thể kích hoạt tại đây.
            </p>
          </div>
          <button
            type="button"
            disabled={checkingServices}
            onClick={() => void refreshServicesStatus()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingServices ? 'animate-spin' : ''}`} />
            Kiểm tra trạng thái
          </button>
        </div>

        {/* 2A. Firebase Cloud Sync & Account */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="font-bold text-sm text-[#0F172A] flex items-center gap-2">
                {isCloudSignedIn ? (
                  <Cloud className="w-4 h-4 text-emerald-600" />
                ) : (
                  <HardDrive className="w-4 h-4 text-[#2563EB]" />
                )}
                Firebase – Đồng bộ lớp học đám mây &amp; Phân quyền
              </div>
              <p className="text-xs text-slate-600">
                {isCloudSignedIn
                  ? `Đang kết nối tài khoản ${profile.displayName} (${ROLE_LABELS[profile.role]}). Đã mở khóa mã lớp trực tuyến, điểm danh QR và liên kết phụ huynh.`
                  : servicePrefs.firebaseSyncEnabled
                    ? 'Đã bật chế độ đồng bộ Firebase. Hãy đăng nhập Google để đồng bộ dữ liệu lớp học.'
                    : 'Đang dùng chế độ cục bộ (IndexedDB) — hoạt động hoàn toàn ngoại tuyến, không cần đăng nhập.'}
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={servicePrefs.firebaseSyncEnabled}
                onChange={(e) => updateServicePrefs({firebaseSyncEnabled: e.target.checked})}
                className="w-4 h-4 accent-[#2563EB]"
              />
              Bật đồng bộ Firebase
            </label>
          </div>

          {authError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center justify-between">
              <span>{authError}</span>
              <button type="button" onClick={clearError} className="font-bold underline">
                Đóng
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {isCloudSignedIn ? (
              <button
                type="button"
                disabled={loadingAction}
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
              >
                <LogOut className="w-4 h-4" />
                Ngắt kết nối &amp; Về chế độ cục bộ
              </button>
            ) : (
              <button
                type="button"
                disabled={loadingAction || !firebaseConfigPresent}
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                {loadingAction ? 'Đang đăng nhập...' : 'Đăng nhập Google để đồng bộ đám mây'}
              </button>
            )}

            <button
              type="button"
              onClick={async () => {
                setFirebaseTestMsg('Đang kiểm tra kết nối...');
                const res = await verifyFirebaseConnectivity();
                setFirebaseTestMsg(res.messageVi);
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Kiểm tra kết nối Firebase
            </button>
          </div>

          {firebaseTestMsg && (
            <p className="text-xs font-medium text-[#1E40AF]">{firebaseTestMsg}</p>
          )}
        </div>

        {/* 2B. Optional AI & Azure Speech Services (Server-Side Secrets Only) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-[#0F172A]">Dịch vụ AI hỗ trợ trực tuyến</div>
              <span
                className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                  serverStatus?.geminiConfigured
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {serverStatus?.geminiConfigured ? 'Sẵn sàng trên máy chủ' : 'Chưa kích hoạt'}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Hỗ trợ nhận diện chữ từ ảnh chụp, tạo giọng đọc WAV và phân tích phát âm nâng cao khi có mạng. Khi tắt, ứng dụng dùng hoàn toàn công cụ xử lý cục bộ trên trình duyệt.
            </p>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={servicePrefs.optionalAiEnabled}
                onChange={(e) => updateServicePrefs({optionalAiEnabled: e.target.checked})}
                className="w-4 h-4 accent-[#2563EB]"
              />
              Sử dụng dịch vụ AI khi có kết nối mạng
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-slate-500" />
                Azure Speech (Tùy chọn)
              </div>
              <span
                className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                  serverStatus?.azureEnabledOnServer
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {serverStatus?.azureEnabledOnServer ? 'Đã cấu hình máy chủ' : 'Tùy chọn – Chưa kích hoạt'}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Không bắt buộc để luyện phát âm. Chỉ kích hoạt khi quản trị viên đã cấu hình biến môi trường bảo mật phía máy chủ.
            </p>
            <label
              className={`inline-flex items-center gap-2 text-xs font-semibold ${
                serverStatus?.azureEnabledOnServer ? 'text-slate-800 cursor-pointer' : 'text-slate-400'
              }`}
            >
              <input
                type="checkbox"
                disabled={!serverStatus?.azureEnabledOnServer}
                checked={Boolean(serverStatus?.azureEnabledOnServer && servicePrefs.azureSpeechOptIn)}
                onChange={(e) => updateServicePrefs({azureSpeechOptIn: e.target.checked})}
                className="w-4 h-4 accent-[#2563EB]"
              />
              Ưu tiên chấm phát âm qua Azure Speech
            </label>
          </div>
        </div>

        {/* 2C. LMS / SCORM Default & Classroom Backup / Sync Queue */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
            <div className="font-bold text-sm text-[#0F172A]">Hệ thống LMS / Xuất gói SCORM</div>
            <p className="text-xs text-slate-600">
              Chọn chuẩn gói học liệu SCORM mặc định khi xuất bài giảng cho Moodle, LMS trường học hoặc cổng học liệu Sở GD&amp;ĐT.
            </p>
            <select
              value={servicePrefs.defaultScormVersion}
              onChange={(e) =>
                updateServicePrefs({defaultScormVersion: e.target.value as '1.2' | '2004'})
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
            >
              <option value="1.2">SCORM 1.2 (Tương thích rộng nhất)</option>
              <option value="2004">SCORM 2004 (4th Edition)</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
            <div className="font-bold text-sm text-[#0F172A] flex items-center justify-between">
              <span>Đồng bộ &amp; Sao lưu dữ liệu lớp học</span>
              <span className="font-mono-tabular text-xs text-slate-500">
                Hàng đợi: {syncCount}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={syncingNow}
                onClick={async () => {
                  setSyncingNow(true);
                  try {
                    const res = await flushOfflineSyncQueue();
                    if (res.skippedReason) {
                      setSyncNotice(res.skippedReason);
                    } else {
                      await clearSyncedQueueItems();
                      setSyncNotice(`Đã đồng bộ ${res.synced} mục (${res.failed} lỗi).`);
                    }
                    await refreshServicesStatus();
                  } finally {
                    setSyncingNow(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-[#1E40AF]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                Đồng bộ ngay
              </button>
              <button
                type="button"
                onClick={() => void exportLocalClassroomBackupFile()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                Xuất sao lưu lớp
              </button>
              <button
                type="button"
                onClick={() => classroomBackupRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Khôi phục
              </button>
              <input
                ref={classroomBackupRef}
                type="file"
                accept=".json"
                onChange={handleImportClassroomBackup}
                className="hidden"
              />
            </div>
            {syncNotice && <p className="text-xs font-medium text-[#1E40AF]">{syncNotice}</p>}
          </div>
        </div>
      </div>

      {/* 3. PWA & Offline Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-semibold text-base text-[#0F4C81]">
              Cài đặt ứng dụng độc lập (PWA) &amp; Hoạt động ngoại tuyến
            </h2>
            <p className="text-sm text-slate-600">
              Cài trên Windows hoặc macOS để mở nhanh từ Desktop/Start Menu và trình chiếu ổn định khi lớp học không có Wi-Fi.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-[15px]">
          <div className="space-y-1">
            <div className="font-semibold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0284C7]" />
              Dữ liệu lưu trên thiết bị
            </div>
            <p className="text-[15px] text-slate-600">
              Hiện đang lưu <strong className="font-mono-tabular">{savedLessonsCount}</strong> bài giảng cùng dữ liệu lớp học, bản ghi âm và bài viết ngay trong IndexedDB trình duyệt.
            </p>
          </div>

          <div className="space-y-1">
            <div className="font-semibold text-slate-900 flex items-center gap-2">
              {aiStatus.online ? (
                <Cloud className="w-4 h-4 text-emerald-600" />
              ) : (
                <CloudOff className="w-4 h-4 text-amber-600" />
              )}
              Trạng thái kết nối
            </div>
            <p className="text-[15px] text-slate-600">
              {!aiStatus.online
                ? 'Thiết bị đang ngoại tuyến — soạn bài, trình chiếu, quản lý lớp học và luyện phát âm cục bộ hoạt động bình thường.'
                : 'Đang hoạt động ổn định — sẵn sàng trình chiếu, xuất file và đồng bộ tùy chọn khi cần.'}
            </p>
          </div>
        </div>
      </div>

      {/* 4. Import Lesson Project Backup */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-semibold text-base text-slate-900">
            Nhập tệp bài giảng đã sao lưu (.ess.json)
          </h2>
          <p className="text-[15px] text-slate-600">
            Mở lại bài giảng đã sao lưu hoặc nhận chia sẻ từ đồng nghiệp trong tổ Tiếng Anh.
          </p>
          {importError && <p className="text-[15px] text-rose-700 font-medium">{importError}</p>}
        </div>
        <div>
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,.ess.json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-[15px] font-medium text-slate-800 hover:bg-slate-50"
          >
            <Upload className="w-4 h-4" />
            Nhập tệp dự án
          </button>
        </div>
      </div>
    </div>
  );
};
