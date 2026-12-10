import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Archive,
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HardDrive,
  Mic,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {useAuth} from '../../contexts/AuthContext';
import type {Grade, LessonProject, SkillCategory} from '../../types/lesson';
import {SKILL_SHORT_LABELS} from '../../types/lesson';
import type {
  AssignmentSubmission,
  AttendanceSession,
  ClassAssignment,
  ClassMember,
  Classroom,
  LessonAssignmentSource,
  SemesterCode,
  StudentEnrollment,
  TeachingScheduleItem,
  UserProfile,
  UserRole,
} from '../../types/classroom';
import {ROLE_LABELS, SEMESTER_LABELS, SUBMISSION_STATUS_META} from '../../types/classroom';
import {
  addStudentToClass,
  adminUpdateUserRole,
  createClassroom,
  deleteClassAssignment,
  deleteClassMember,
  deleteClassroom,
  exportLocalClassroomBackupFile,
  importLocalClassroomBackupFile,
  joinClassByCode,
  linkParentByCode,
  listAllUsersAdmin,
  listClassAssignments,
  listClassAttendance,
  listClassMembers,
  listClassSubmissions,
  listStudentEnrollments,
  listTeacherClasses,
  listTeacherSchedules,
  listUserPronunciationAttempts,
  regenerateClassJoinCode,
  returnSubmissionsBulk,
  savePronunciationAttempt,
  studentCheckInWithAttendanceCode,
  transferStudentToClass,
  updateClassAssignmentStatus,
  updateClassMember,
  updateClassroom,
  type StoredPronunciationAttempt,
} from '../../services/classroomStore';
import {
  downloadStudentImportTemplate,
  exportStudentRosterExcel,
  parseStudentsFromSpreadsheet,
} from '../../services/classroomExporters';
import {generateQRCodeDataUrl} from '../../utils/qrCode';
import {TeachingScheduleTab} from './TeachingScheduleTab';
import {AttendanceTab} from './AttendanceTab';
import {LearningAnalyticsTab} from './LearningAnalyticsTab';
import {GradingWorkspaceModal} from './GradingWorkspaceModal';
import {StudentAssignmentModal} from './StudentAssignmentModal';
import {AIPronunciationWidget} from '../pronunciation/AIPronunciationWidget';

type TeacherSubTab =
  | 'roster'
  | 'assignments'
  | 'schedule'
  | 'attendance'
  | 'analytics'
  | 'pronunciation'
  | 'admin';

interface ClassroomHubProps {
  allLessons: LessonProject[];
  onPresentLesson: (lesson: LessonProject) => void;
  onRequestAssignSource: (source: LessonAssignmentSource) => void;
  onOpenSettings: () => void;
}

const GRADES: Grade[] = [10, 11, 12, 6, 7, 8, 9, 3, 4, 5];

export const ClassroomHub: React.FC<ClassroomHubProps> = ({
  allLessons,
  onPresentLesson,
  onRequestAssignSource,
  onOpenSettings,
}) => {
  const {
    profile,
    isCloudSignedIn,
    isAdmin,
    isStudent,
    isParent,
    needsRoleSetup,
    completeOnboarding,
    loadingAction,
  } = useAuth();

  // Teacher / Local Workspace State
  const [activeTab, setActiveTab] = useState<TeacherSubTab>('roster');
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [showArchived, setShowArchived] = useState(false);

  const [members, setMembers] = useState<ClassMember[]>([]);
  const [assignments, setAssignments] = useState<ClassAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [attendanceSessions, setAttendanceSessions] = useState<AttendanceSession[]>([]);
  const [schedules, setSchedules] = useState<TeachingScheduleItem[]>([]);
  const [pronHistory, setPronHistory] = useState<StoredPronunciationAttempt[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);

  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{type: 'success' | 'error' | 'info'; text: string} | null>(
    null,
  );

  // Create Class Form
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState<Grade>(10);
  const [newClassYear, setNewClassYear] = useState('2025-2026');
  const [newClassSemester, setNewClassSemester] = useState<SemesterCode>('HK1');

  // Add Student Form
  const [stuName, setStuName] = useState('');
  const [stuCode, setStuCode] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [stuGroup, setStuGroup] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [transferMember, setTransferMember] = useState<ClassMember | null>(null);
  const [transferTargetClassId, setTransferTargetClassId] = useState('');

  // QR Code for active class join code (only when cloud sync is active)
  const [joinQrUrl, setJoinQrUrl] = useState<string | null>(null);

  // Active modals
  const [gradingTarget, setGradingTarget] = useState<{
    assignment: ClassAssignment;
    submissions: AssignmentSubmission[];
  } | null>(null);
  const [studentRunnerAssignment, setStudentRunnerAssignment] = useState<ClassAssignment | null>(
    null,
  );
  const [runnerStudentName, setRunnerStudentName] = useState<string>('Học sinh thực hành');

  // Cloud Student / Parent Portal State
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [attendanceCodeInput, setAttendanceCodeInput] = useState('');
  const [parentCodeInput, setParentCodeInput] = useState('');
  const [onboardingRole, setOnboardingRole] = useState<'teacher' | 'student' | 'parent'>('teacher');
  const [onboardingName, setOnboardingName] = useState(profile.displayName);
  const [onboardingSchool, setOnboardingSchool] = useState('');

  const importExcelInputRef = useRef<HTMLInputElement | null>(null);
  const importBackupInputRef = useRef<HTMLInputElement | null>(null);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId],
  );

  const visibleClasses = useMemo(
    () => classes.filter((c) => (showArchived ? true : !c.archived)),
    [classes, showArchived],
  );

  const flashNotice = (type: 'success' | 'error' | 'info', text: string) => {
    setNotice({type, text});
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  };

  // Load top-level classes & schedules
  const loadWorkspaceOverview = useCallback(async () => {
    setLoading(true);
    try {
      if (isCloudSignedIn && (isStudent || isParent)) {
        const list = await listStudentEnrollments(profile.uid, isStudent ? 'student' : 'parent');
        setEnrollments(list);
        if (list[0] && !selectedClassId) {
          setSelectedClassId(list[0].classId);
        }
      } else {
        const [clsList, schList, pronList] = await Promise.all([
          listTeacherClasses(profile.uid, isAdmin && isCloudSignedIn),
          listTeacherSchedules(profile.uid),
          listUserPronunciationAttempts(profile.uid),
        ]);
        setClasses(clsList);
        setSchedules(schList);
        setPronHistory(pronList);
        if (clsList.length > 0 && !clsList.some((c) => c.id === selectedClassId)) {
          const firstActive = clsList.find((c) => !c.archived) || clsList[0];
          setSelectedClassId(firstActive.id);
        }
        if (isAdmin && isCloudSignedIn) {
          const users = await listAllUsersAdmin().catch(() => []);
          setAdminUsers(users);
        }
      }
    } catch {
      flashNotice('error', 'Không thể tải dữ liệu lớp học lúc này.');
    } finally {
      setLoading(false);
    }
  }, [profile.uid, isAdmin, isCloudSignedIn, isStudent, isParent, selectedClassId]);

  const loadSelectedClassDetails = useCallback(async () => {
    if (!selectedClassId) {
      setMembers([]);
      setAssignments([]);
      setSubmissions([]);
      setAttendanceSessions([]);
      return;
    }
    try {
      const [memList, asgList, subList, attList] = await Promise.all([
        isStudent || isParent ? Promise.resolve([]) : listClassMembers(selectedClassId),
        listClassAssignments(selectedClassId, isStudent || isParent),
        listClassSubmissions(
          selectedClassId,
          isStudent
            ? {studentUid: profile.uid}
            : isParent
              ? {parentUid: profile.uid}
              : undefined,
        ),
        isStudent || isParent ? Promise.resolve([]) : listClassAttendance(selectedClassId),
      ]);
      setMembers(memList);
      setAssignments(asgList);
      setSubmissions(subList);
      setAttendanceSessions(attList);
    } catch {
      flashNotice('error', 'Không thể tải chi tiết lớp học.');
    }
  }, [selectedClassId, isStudent, isParent, profile.uid]);

  useEffect(() => {
    void loadWorkspaceOverview();
  }, [loadWorkspaceOverview]);

  useEffect(() => {
    void loadSelectedClassDetails();
  }, [loadSelectedClassDetails]);

  useEffect(() => {
    if (!isCloudSignedIn || !selectedClass?.joinCode || typeof window === 'undefined') {
      setJoinQrUrl(null);
      return;
    }
    const url = `${window.location.origin}/?route=classroom&join=${encodeURIComponent(selectedClass.joinCode)}`;
    generateQRCodeDataUrl(url, 180)
      .then(setJoinQrUrl)
      .catch(() => setJoinQrUrl(null));
  }, [isCloudSignedIn, selectedClass?.joinCode]);

  // Handlers
  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    try {
      const created = await createClassroom({
        name: newClassName.trim(),
        grade: newClassGrade,
        academicYear: newClassYear.trim() || '2025-2026',
        semester: newClassSemester,
        teacherId: profile.uid,
        teacherName: profile.displayName,
      });
      setClasses((prev) => [created, ...prev]);
      setSelectedClassId(created.id);
      setNewClassName('');
      setShowCreateClass(false);
      flashNotice('success', `Đã tạo lớp ${created.name} thành công.`);
    } catch {
      flashNotice('error', 'Không thể tạo lớp học.');
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClass || !stuName.trim()) return;
    try {
      await addStudentToClass(selectedClass, {
        fullName: stuName.trim(),
        studentCode: stuCode.trim(),
        email: stuEmail.trim(),
        groupName: stuGroup,
      });
      setStuName('');
      setStuCode('');
      setStuEmail('');
      await loadSelectedClassDetails();
      flashNotice('success', 'Đã thêm học sinh vào danh sách lớp.');
    } catch {
      flashNotice('error', 'Không thể thêm học sinh.');
    }
  };

  const handleImportExcelRoster = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedClass) return;
    try {
      const rows = await parseStudentsFromSpreadsheet(file);
      if (rows.length === 0) {
        flashNotice('error', 'Không tìm thấy cột "Họ và tên" hợp lệ trong tệp Excel/CSV.');
        return;
      }
      for (const row of rows) {
        await addStudentToClass(selectedClass, row);
      }
      await loadSelectedClassDetails();
      flashNotice('success', `Đã nhập thành công ${rows.length} học sinh vào lớp ${selectedClass.name}.`);
    } catch {
      flashNotice('error', 'Không thể đọc tệp danh sách học sinh. Hãy kiểm tra đúng định dạng .xlsx/.csv.');
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const summary = await importLocalClassroomBackupFile(file);
      await loadWorkspaceOverview();
      await loadSelectedClassDetails();
      flashNotice(
        'success',
        `Đã khôi phục ${summary.classes} lớp, ${summary.members} học sinh, ${summary.assignments} bài tập và ${summary.submissions} bài nộp.`,
      );
    } catch (err) {
      flashNotice(
        'error',
        err instanceof Error ? err.message : 'Tệp sao lưu không hợp lệ.',
      );
    }
  };

  const handleAddGroup = async () => {
    if (!selectedClass || !newGroupName.trim()) return;
    const clean = newGroupName.trim();
    if (selectedClass.groups.includes(clean)) return;
    const nextGroups = [...selectedClass.groups, clean];
    await updateClassroom(selectedClass.id, {groups: nextGroups});
    setClasses((prev) =>
      prev.map((c) => (c.id === selectedClass.id ? {...c, groups: nextGroups} : c)),
    );
    setNewGroupName('');
  };

  const handleConfirmTransfer = async () => {
    if (!transferMember || !selectedClass || !transferTargetClassId) return;
    const target = classes.find((c) => c.id === transferTargetClassId);
    if (!target) return;
    await transferStudentToClass(transferMember, selectedClass, target);
    setTransferMember(null);
    setTransferTargetClassId('');
    await loadSelectedClassDetails();
    flashNotice('success', `Đã chuyển ${transferMember.fullName} sang lớp ${target.name}.`);
  };

  // If newly signed into Firebase Cloud and awaiting role selection
  if (needsRoleSetup) {
    return (
      <div className="max-w-xl mx-auto my-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-[#0F172A]">
            Chọn vai trò tài khoản đám mây
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Vui lòng chọn đúng vai trò để hệ thống áp dụng quyền truy cập phù hợp cho dữ liệu lớp học.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {(['teacher', 'student', 'parent'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setOnboardingRole(r)}
              className={`rounded-xl border p-3 text-center font-bold text-sm transition ${
                onboardingRole === r
                  ? 'border-[#2563EB] bg-blue-50 text-[#1E40AF]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">Họ và tên hiển thị</label>
            <input
              value={onboardingName}
              onChange={(e) => setOnboardingName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base"
            />
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">Trường học (tùy chọn)</label>
            <input
              value={onboardingSchool}
              onChange={(e) => setOnboardingSchool(e.target.value)}
              placeholder="Ví dụ: Trường THPT Nguyễn Du"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={loadingAction}
          onClick={() => void completeOnboarding(onboardingRole, onboardingName, onboardingSchool)}
          className="w-full rounded-xl bg-[#2563EB] py-3 text-base font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
        >
          {loadingAction ? 'Đang lưu hồ sơ...' : 'Hoàn tất thiết lập tài khoản'}
        </button>
      </div>
    );
  }

  // Dedicated Student / Parent Cloud View (never shows Teacher/Admin/Service Settings)
  if (isCloudSignedIn && (isStudent || isParent)) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1E40AF]">
              <GraduationCap className="w-4 h-4" />
              {ROLE_LABELS[profile.role]}
            </span>
            <h1 className="font-display text-2xl font-extrabold text-[#0F172A] mt-1">
              Xin chào, {profile.displayName}
            </h1>
            <p className="text-sm text-slate-600">
              {isStudent
                ? 'Tham gia lớp học, làm bài tập được giao, điểm danh QR và luyện phát âm trực tiếp.'
                : 'Theo dõi lớp học, điểm số bài tập và nhận xét của giáo viên dành cho con em.'}
            </p>
          </div>
        </div>

        {notice && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : notice.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-blue-200 bg-blue-50 text-blue-900'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Quick Join / Check-in / Link Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {isStudent && (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                <h3 className="font-bold text-base text-[#0F172A]">Tham gia lớp bằng mã lớp</h3>
                <div className="flex gap-2">
                  <input
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã lớp (VD: A8K2P9)"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base font-mono-tabular uppercase"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!joinCodeInput.trim()) return;
                      try {
                        const res = await joinClassByCode(joinCodeInput, profile);
                        setJoinCodeInput('');
                        await loadWorkspaceOverview();
                        flashNotice('success', `Đã tham gia lớp ${res.className} thành công!`);
                      } catch (err) {
                        flashNotice(
                          'error',
                          err instanceof Error ? err.message : 'Không thể tham gia lớp.',
                        );
                      }
                    }}
                    className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
                  >
                    Tham gia
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                <h3 className="font-bold text-base text-[#0F172A]">Điểm danh bằng mã QR buổi học</h3>
                <div className="flex gap-2">
                  <input
                    value={attendanceCodeInput}
                    onChange={(e) => setAttendanceCodeInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã điểm danh (VD: DD-84K2)"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base font-mono-tabular uppercase"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!attendanceCodeInput.trim()) return;
                      try {
                        const res = await studentCheckInWithAttendanceCode(
                          attendanceCodeInput,
                          profile.uid,
                        );
                        setAttendanceCodeInput('');
                        flashNotice(
                          'success',
                          `Đã điểm danh Có mặt cho lớp ${res.className} (${res.lessonTitle}).`,
                        );
                      } catch (err) {
                        flashNotice(
                          'error',
                          err instanceof Error ? err.message : 'Điểm danh chưa thành công.',
                        );
                      }
                    }}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700"
                  >
                    Điểm danh
                  </button>
                </div>
              </div>
            </>
          )}

          {isParent && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 md:col-span-2">
              <h3 className="font-bold text-base text-[#0F172A]">
                Liên kết theo dõi học sinh bằng mã phụ huynh
              </h3>
              <div className="flex gap-2">
                <input
                  value={parentCodeInput}
                  onChange={(e) => setParentCodeInput(e.target.value.toUpperCase())}
                  placeholder="Nhập mã liên kết do giáo viên cung cấp (VD: PH-92K8)"
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base font-mono-tabular uppercase"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!parentCodeInput.trim()) return;
                    try {
                      const res = await linkParentByCode(parentCodeInput, profile.uid);
                      setParentCodeInput('');
                      await loadWorkspaceOverview();
                      flashNotice('success', `Đã liên kết theo dõi học sinh ${res.studentName}.`);
                    } catch (err) {
                      flashNotice(
                        'error',
                        err instanceof Error ? err.message : 'Liên kết chưa thành công.',
                      );
                    }
                  }}
                  className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
                >
                  Liên kết ngay
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Enrolled Classes & Assignments */}
        {enrollments.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
            Chưa có lớp học nào được liên kết. Hãy nhập mã lớp hoặc mã phụ huynh ở trên để bắt đầu.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {enrollments.map((en) => (
                <button
                  key={en.id}
                  type="button"
                  onClick={() => setSelectedClassId(en.classId)}
                  className={`rounded-xl border px-4 py-2 text-sm font-bold ${
                    selectedClassId === en.classId
                      ? 'border-[#2563EB] bg-blue-50 text-[#1E40AF]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {en.className} (Lớp {en.grade}) · {en.studentName}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {assignments.map((asg) => {
                const mySubs = submissions.filter((s) => s.assignmentId === asg.id);
                const latest = mySubs[0];
                return (
                  <div
                    key={asg.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wide text-[#2563EB]">
                          {SKILL_SHORT_LABELS[asg.skill]} · Lớp {asg.grade}
                        </span>
                        {latest && (
                          <span
                            className={`rounded-lg border px-2 py-0.5 text-xs font-bold ${SUBMISSION_STATUS_META[latest.status].badgeClass}`}
                          >
                            {SUBMISSION_STATUS_META[latest.status].label}
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-lg text-[#0F172A]">{asg.title}</h4>
                      {asg.dueAtMs && (
                        <p className="text-sm text-slate-600">
                          Hạn nộp: {new Date(asg.dueAtMs).toLocaleString('vi-VN')}
                        </p>
                      )}
                      {latest && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-sm space-y-1">
                          <div>
                            Điểm:{' '}
                            <strong>
                              {typeof latest.teacherScore === 'number'
                                ? `${latest.teacherScore}/${latest.maxScore} (GV chấm)`
                                : typeof latest.autoScore === 'number'
                                  ? `${latest.autoScore}/${latest.maxScore} (Tự động)`
                                  : 'Đang chờ giáo viên chấm'}
                            </strong>
                          </div>
                          {latest.teacherFeedback && (
                            <div className="text-slate-700">
                              Nhận xét: {latest.teacherFeedback}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {isStudent && (
                      <button
                        type="button"
                        onClick={() => setStudentRunnerAssignment(asg)}
                        className="w-full rounded-xl bg-[#2563EB] py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF]"
                      >
                        {mySubs.length > 0 ? 'Làm lại bài tập' : 'Bắt đầu làm bài'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {isStudent && (
          <AIPronunciationWidget
            initialMode="sentence"
            initialText="Protecting the environment is everyone's responsibility."
            allowFreePractice={true}
            showMinimalPairs={true}
            onAssessmentComplete={(res) => {
              void savePronunciationAttempt({
                userId: profile.uid,
                mode: 'sentence',
                targetText: res.targetText,
                evaluationType: res.evaluationType,
                overallScore: res.overallScore100,
                scale10Score: res.scale10Score,
                transcript: res.heardTranscript,
                feedbackVi: res.summaryVi,
                audioBlobId: res.audioBlobId,
              });
            }}
          />
        )}

        {studentRunnerAssignment && (
          <StudentAssignmentModal
            assignment={studentRunnerAssignment}
            studentUid={profile.uid}
            studentName={profile.displayName}
            existingAttemptsCount={
              submissions.filter((s) => s.assignmentId === studentRunnerAssignment.id).length
            }
            onClose={() => setStudentRunnerAssignment(null)}
            onSubmitted={() => {
              void loadSelectedClassDetails();
            }}
          />
        )}
      </div>
    );
  }

  // ============================================================================
  // Main Teacher / Local-First Workspace View
  // ============================================================================
  const tabs: Array<{id: TeacherSubTab; label: string; icon: React.ReactNode}> = [
    {id: 'roster', label: 'Học sinh & Nhóm', icon: <Users className="w-4 h-4" />},
    {id: 'assignments', label: 'Bài tập & Chấm bài', icon: <ClipboardCheck className="w-4 h-4" />},
    {id: 'schedule', label: 'Lịch giảng dạy', icon: <Calendar className="w-4 h-4" />},
    {id: 'attendance', label: 'Điểm danh', icon: <CheckCircle2 className="w-4 h-4" />},
    {id: 'analytics', label: 'Phân tích & Báo cáo', icon: <BarChart3 className="w-4 h-4" />},
    {id: 'pronunciation', label: 'Luyện phát âm', icon: <Mic className="w-4 h-4" />},
    ...(isAdmin && isCloudSignedIn
      ? [{id: 'admin' as const, label: 'Quản trị phân quyền', icon: <Shield className="w-4 h-4" />}]
      : []),
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Workspace Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold text-[#0F172A]">
                Quản lý Lớp học &amp; Đánh giá
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${
                  isCloudSignedIn
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-blue-200 bg-blue-50 text-[#1E40AF]'
                }`}
              >
                {isCloudSignedIn ? (
                  <>
                    <Cloud className="w-3.5 h-3.5" />
                    Đồng bộ đám mây ({profile.displayName})
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3.5 h-3.5" />
                    Lưu trữ cục bộ trên thiết bị
                  </>
                )}
              </span>
            </div>
            <p className="text-sm text-slate-600">
              Quản lý lớp học, danh sách học sinh, giao bài tập, chấm bài theo tiêu chí, lịch dạy, điểm danh và thống kê kết quả học tập.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreateClass((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:opacity-95"
            >
              <Plus className="w-4 h-4" />
              Tạo lớp mới
            </button>
            <button
              type="button"
              onClick={() => void exportLocalClassroomBackupFile()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-4 h-4" />
              Sao lưu lớp học
            </button>
            <button
              type="button"
              onClick={() => importBackupInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="w-4 h-4" />
              Khôi phục
            </button>
            <input
              ref={importBackupInputRef}
              type="file"
              accept=".json"
              onChange={handleImportBackup}
              className="hidden"
            />
            {!isCloudSignedIn && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm font-semibold text-[#1E40AF] hover:bg-blue-100"
              >
                <Cloud className="w-4 h-4" />
                Kết nối đám mây
              </button>
            )}
          </div>
        </div>

        {/* Create Class Collapsible Form */}
        {showCreateClass && (
          <form
            onSubmit={handleCreateClass}
            className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
          >
            <input
              required
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder="Tên lớp (VD: 10A1, 11A2, 12A1)"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base lg:col-span-2"
            />
            <select
              value={newClassGrade}
              onChange={(e) => setNewClassGrade(Number(e.target.value) as Grade)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
            >
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  Lớp {g}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                value={newClassYear}
                onChange={(e) => setNewClassYear(e.target.value)}
                placeholder="2025-2026"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base"
              />
              <select
                value={newClassSemester}
                onChange={(e) => setNewClassSemester(e.target.value as SemesterCode)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
              >
                <option value="HK1">HK1</option>
                <option value="HK2">HK2</option>
                <option value="CaNam">Cả năm</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
              >
                Lưu lớp
              </button>
              <button
                type="button"
                onClick={() => setShowCreateClass(false)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
              >
                Hủy
              </button>
            </div>
          </form>
        )}

        {/* Class Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            {visibleClasses.length === 0 ? (
              <span className="text-sm text-slate-600">
                Chưa có lớp học nào. Nhấn <strong>&ldquo;Tạo lớp mới&rdquo;</strong> để bắt đầu ngay (không cần đăng nhập).
              </span>
            ) : (
              visibleClasses.map((cls) => {
                const active = cls.id === selectedClassId;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClassId(cls.id)}
                    className={`rounded-xl border px-3.5 py-2 text-sm font-bold transition ${
                      active
                        ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-xs'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white hover:border-blue-300'
                    }`}
                  >
                    {cls.name} · Lớp {cls.grade}
                    {cls.archived ? ' (Lưu trữ)' : ''}
                  </button>
                );
              })
            )}
          </div>

          <label className="inline-flex items-center gap-1.5 text-sm text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="accent-[#2563EB]"
            />
            Hiện lớp lưu trữ
          </label>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition ${
                activeTab === t.id
                  ? 'bg-blue-50 text-[#1E40AF] border border-blue-200'
                  : 'text-slate-600 hover:bg-slate-100 border border-transparent'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : notice.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading && (
        <div className="text-sm text-slate-500 flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" />
          Đang đồng bộ dữ liệu lớp học...
        </div>
      )}

      {/* TAB 1: ROSTER & GROUPS */}
      {activeTab === 'roster' && (
        selectedClass ? (
          <div className="space-y-5">
            {/* Class Info + Actions Strip */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-extrabold text-[#0F172A]">
                    Lớp {selectedClass.name}
                  </h2>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-sm font-semibold text-slate-700">
                    Khối {selectedClass.grade} · {selectedClass.academicYear} ·{' '}
                    {SEMESTER_LABELS[selectedClass.semester]}
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Sĩ số đang học: <strong>{members.filter((m) => m.status === 'active').length}</strong> học sinh ·{' '}
                  Số nhóm: <strong>{selectedClass.groups.length}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadStudentImportTemplate()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  Tải file mẫu Excel
                </button>
                <button
                  type="button"
                  onClick={() => importExcelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-[#1E40AF] hover:bg-blue-100"
                >
                  <Upload className="w-4 h-4" />
                  Nhập Excel/CSV
                </button>
                <input
                  ref={importExcelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportExcelRoster}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => exportStudentRosterExcel(selectedClass, members)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-4 h-4" />
                  Xuất Excel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await updateClassroom(selectedClass.id, {archived: !selectedClass.archived});
                    await loadWorkspaceOverview();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Archive className="w-4 h-4" />
                  {selectedClass.archived ? 'Mở lại lớp' : 'Lưu trữ'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteClassroom(selectedClass);
                    setSelectedClassId('');
                    await loadWorkspaceOverview();
                    flashNotice('info', `Đã xóa lớp ${selectedClass.name}.`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                  Xóa lớp
                </button>
              </div>
            </div>

            {/* Online Join Code Card (ONLY active when Firebase Cloud Sync is enabled) */}
            {isCloudSignedIn && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#1E40AF] flex items-center gap-1.5">
                    <QrCode className="w-4 h-4" />
                    Mã tham gia lớp trực tuyến
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-2xl font-extrabold tracking-widest text-[#0F172A]">
                      {selectedClass.joinCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(selectedClass.joinCode).catch(() => {});
                        flashNotice('success', 'Đã sao chép mã tham gia lớp.');
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Sao chép
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = await regenerateClassJoinCode(selectedClass);
                        setClasses((prev) =>
                          prev.map((c) => (c.id === selectedClass.id ? {...c, joinCode: next} : c)),
                        );
                        flashNotice('success', `Đã tạo mã lớp mới: ${next}`);
                      }}
                      className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#1E40AF] hover:bg-blue-50"
                    >
                      Đổi mã mới
                    </button>
                  </div>
                </div>
                {joinQrUrl && (
                  <img
                    src={joinQrUrl}
                    alt="Mã QR tham gia lớp"
                    className="w-24 h-24 rounded-xl border border-slate-200 bg-white p-1"
                  />
                )}
              </div>
            )}

            {/* Groups Management + Add Student Form */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <form
                onSubmit={handleAddStudent}
                className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <h3 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#2563EB]" />
                  Thêm học sinh vào lớp {selectedClass.name}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    required
                    value={stuName}
                    onChange={(e) => setStuName(e.target.value)}
                    placeholder="Họ và tên học sinh *"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                  />
                  <input
                    value={stuCode}
                    onChange={(e) => setStuCode(e.target.value)}
                    placeholder="Mã HS / SBD"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={stuGroup}
                    onChange={(e) => setStuGroup(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">-- Nhóm --</option>
                    {selectedClass.groups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <input
                    value={stuEmail}
                    onChange={(e) => setStuEmail(e.target.value)}
                    placeholder="Email (tùy chọn)"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-3"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
                  >
                    Thêm học sinh
                  </button>
                </div>
              </form>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="font-bold text-base text-[#0F172A]">Nhóm học tập</h3>
                <div className="flex flex-wrap gap-1.5">
                  {selectedClass.groups.map((g) => (
                    <span
                      key={g}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700"
                    >
                      {g}
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Tên nhóm mới..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddGroup()}
                    className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-bold text-[#1E40AF]"
                  >
                    Thêm
                  </button>
                </div>
              </div>
            </div>

            {/* Students Table */}
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-600">
                    <tr>
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Mã HS</th>
                      <th className="py-3 px-4">Họ và tên</th>
                      <th className="py-3 px-4">Nhóm</th>
                      {isCloudSignedIn && <th className="py-3 px-4">Mã phụ huynh</th>}
                      <th className="py-3 px-4">Trạng thái</th>
                      <th className="py-3 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {members.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isCloudSignedIn ? 7 : 6}
                          className="py-8 text-center text-slate-500"
                        >
                          Chưa có học sinh nào trong lớp {selectedClass.name}. Thêm trực tiếp ở trên hoặc nhập từ tệp Excel/CSV.
                        </td>
                      </tr>
                    ) : (
                      members.map((m, idx) => (
                        <tr key={m.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-4 font-mono-tabular text-slate-500">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-mono-tabular">{m.studentCode || '—'}</td>
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-[#0F172A]">{m.fullName}</div>
                            {m.email && <div className="text-xs text-slate-500">{m.email}</div>}
                          </td>
                          <td className="py-2.5 px-4">
                            <select
                              value={m.groupName || ''}
                              onChange={async (e) => {
                                await updateClassMember(selectedClass.id, m.id, {
                                  groupName: e.target.value,
                                });
                                await loadSelectedClassDetails();
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                            >
                              <option value="">Chưa phân nhóm</option>
                              {selectedClass.groups.map((g) => (
                                <option key={g} value={g}>
                                  {g}
                                </option>
                              ))}
                            </select>
                          </td>
                          {isCloudSignedIn && (
                            <td className="py-2.5 px-4 font-mono-tabular text-xs font-bold text-[#1E40AF]">
                              {m.parentCode || '—'}
                            </td>
                          )}
                          <td className="py-2.5 px-4">
                            <span
                              className={`inline-block rounded-lg px-2 py-0.5 text-xs font-bold ${
                                m.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {m.status === 'active'
                                ? 'Đang học'
                                : m.status === 'transferred'
                                  ? 'Đã chuyển lớp'
                                  : 'Lưu trữ'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {classes.length > 1 && m.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTransferMember(m);
                                  const other = classes.find((c) => c.id !== selectedClass.id && !c.archived);
                                  setTransferTargetClassId(other?.id || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                Chuyển lớp
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteClassMember(selectedClass.id, m);
                                await loadSelectedClassDetails();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Xóa
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <BookOpen className="w-10 h-10 text-[#2563EB] mx-auto" />
            <h3 className="font-display text-lg font-bold text-[#0F172A]">
              Bắt đầu quản lý lớp học của bạn ngay
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Tạo lớp học đầu tiên (ví dụ 10A1, 11A2, 12A1) để quản lý danh sách học sinh, giao bài giảng, chấm bài và theo dõi tiến độ. Toàn bộ dữ liệu được lưu an toàn ngay trên thiết bị.
            </p>
            <button
              type="button"
              onClick={() => setShowCreateClass(true)}
              className="rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF]"
            >
              Tạo lớp học đầu tiên
            </button>
          </div>
        )
      )}

      {/* TAB 2: ASSIGNMENTS & GRADING */}
      {activeTab === 'assignments' && (
        selectedClass ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#0F172A]">
                  Bài tập đã giao – Lớp {selectedClass.name}
                </h2>
                <p className="text-sm text-slate-600">
                  Mỗi bài tập đều lưu bản sao đóng băng nội dung để không bị ảnh hưởng khi chỉnh sửa bài giảng gốc.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {allLessons[0] && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestAssignSource({
                        sourceType: 'lesson',
                        sourceId: allLessons[0].id,
                        title: allLessons[0].title,
                        grade: allLessons[0].grade,
                        skill: allLessons[0].skill,
                        lesson: allLessons[0],
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white hover:bg-[#1E40AF]"
                  >
                    <Plus className="w-4 h-4" />
                    Giao bài từ Kho bài giảng
                  </button>
                )}
              </div>
            </div>

            {assignments.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600 space-y-2">
                <p className="font-bold text-[#0F172A]">Chưa có bài tập nào được giao cho lớp {selectedClass.name}.</p>
                <p className="text-sm">
                  Bạn có thể bấm nút <strong>&ldquo;Giao bài&rdquo;</strong> trên bất kỳ bài giảng nào trong Kho bài mẫu, Bài của tôi hoặc Trình biên tập slide.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {assignments.map((asg) => {
                  const asgSubs = submissions.filter((s) => s.assignmentId === asg.id);
                  const gradedCount = asgSubs.filter(
                    (s) => s.status === 'graded' || s.status === 'returned',
                  ).length;
                  const unreturnedIds = asgSubs
                    .filter((s) => s.status === 'graded' || s.status === 'submitted')
                    .map((s) => s.id);
                  return (
                    <div
                      key={asg.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-[#1E40AF]">
                              {SKILL_SHORT_LABELS[asg.skill]} · Lớp {asg.grade}
                            </span>
                            <span
                              className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
                                asg.status === 'published'
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {asg.status === 'published' ? 'Đang mở' : 'Đã đóng'}
                            </span>
                            <span className="text-xs text-slate-500">
                              {asg.contentSnapshot.questions.length} câu hỏi · Thang {asg.maxScore} điểm
                            </span>
                          </div>
                          <h3 className="font-bold text-lg text-[#0F172A]">{asg.title}</h3>
                          <div className="text-sm text-slate-600 flex flex-wrap gap-3">
                            <span>
                              Đã nộp: <strong>{asgSubs.length}</strong> bài
                            </span>
                            <span>
                              Đã chấm/trả: <strong>{gradedCount}</strong> bài
                            </span>
                            {asg.dueAtMs && (
                              <span>Hạn nộp: {new Date(asg.dueAtMs).toLocaleString('vi-VN')}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const firstMember = members.find((m) => m.status === 'active');
                              setRunnerStudentName(firstMember?.fullName || 'Học sinh thực hành');
                              setStudentRunnerAssignment(asg);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-[#1E40AF] hover:bg-blue-100"
                          >
                            <Play className="w-4 h-4" />
                            Làm bài trực tiếp
                          </button>
                          <button
                            type="button"
                            disabled={asgSubs.length === 0}
                            onClick={() =>
                              setGradingTarget({assignment: asg, submissions: asgSubs})
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                          >
                            <ClipboardCheck className="w-4 h-4" />
                            Chấm bài ({asgSubs.length})
                          </button>
                          {unreturnedIds.length > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                await returnSubmissionsBulk(selectedClass.id, unreturnedIds);
                                await loadSelectedClassDetails();
                                flashNotice(
                                  'success',
                                  `Đã trả bài hàng loạt cho ${unreturnedIds.length} bài nộp.`,
                                );
                              }}
                              className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800 hover:bg-teal-100"
                            >
                              Trả bài hàng loạt
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await updateClassAssignmentStatus(
                                selectedClass.id,
                                asg.id,
                                asg.status === 'published' ? 'closed' : 'published',
                              );
                              await loadSelectedClassDetails();
                            }}
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {asg.status === 'published' ? 'Đóng bài' : 'Mở lại'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteClassAssignment(selectedClass.id, asg.id);
                              await loadSelectedClassDetails();
                            }}
                            className="rounded-xl border border-rose-200 p-2 text-rose-700 hover:bg-rose-50"
                            aria-label="Xóa bài tập"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
            Vui lòng tạo hoặc chọn một lớp học để xem và chấm bài tập.
          </div>
        )
      )}

      {/* TAB 3: TEACHING SCHEDULE */}
      {activeTab === 'schedule' && (
        <TeachingScheduleTab
          teacherId={profile.uid}
          classes={classes}
          allLessons={allLessons}
          schedules={schedules}
          onRefresh={loadWorkspaceOverview}
          onPresentLesson={onPresentLesson}
        />
      )}

      {/* TAB 4: ATTENDANCE */}
      {activeTab === 'attendance' && (
        selectedClass ? (
          <AttendanceTab
            classroom={selectedClass}
            members={members}
            sessions={attendanceSessions}
            onRefresh={loadSelectedClassDetails}
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
            Vui lòng chọn một lớp học để điểm danh.
          </div>
        )
      )}

      {/* TAB 5: LEARNING ANALYTICS */}
      {activeTab === 'analytics' && (
        selectedClass ? (
          <LearningAnalyticsTab
            classroom={selectedClass}
            members={members}
            assignments={assignments}
            submissions={submissions}
            onQuickAssignRemedial={(skill, studentName) => {
              const matchingLesson =
                allLessons.find((l) => l.skill === skill && l.grade === selectedClass.grade) ||
                allLessons.find((l) => l.skill === skill) ||
                allLessons[0];
              if (matchingLesson) {
                onRequestAssignSource({
                  sourceType: 'lesson',
                  sourceId: matchingLesson.id,
                  title: studentName
                    ? `Ôn tập ${SKILL_SHORT_LABELS[skill]} – ${studentName}`
                    : `Bài tập củng cố ${SKILL_SHORT_LABELS[skill]} – ${selectedClass.name}`,
                  grade: selectedClass.grade,
                  skill,
                  lesson: matchingLesson,
                });
              }
            }}
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
            Vui lòng chọn một lớp học để xem thống kê và báo cáo kết quả học tập.
          </div>
        )
      )}

      {/* TAB 6: AI PRONUNCIATION STUDIO & HISTORY */}
      {activeTab === 'pronunciation' && (
        <div className="space-y-5">
          <AIPronunciationWidget
            initialMode="sentence"
            initialText="Renewable energy helps reduce carbon footprints and protect our planet."
            allowFreePractice={true}
            showMinimalPairs={true}
            onAssessmentComplete={async (res) => {
              await savePronunciationAttempt({
                userId: profile.uid,
                classId: selectedClass?.id,
                mode: 'sentence',
                targetText: res.targetText,
                evaluationType: res.evaluationType,
                overallScore: res.overallScore100,
                scale10Score: res.scale10Score,
                transcript: res.heardTranscript,
                feedbackVi: res.summaryVi,
                audioBlobId: res.audioBlobId,
              });
              const updated = await listUserPronunciationAttempts(profile.uid);
              setPronHistory(updated);
            }}
            onAssignCustomText={(text, mode, accent) => {
              onRequestAssignSource({
                sourceType: 'pronunciation',
                title: `Luyện phát âm: ${text.slice(0, 50)}`,
                grade: selectedClass?.grade || 10,
                skill: 'pronunciation',
                customSnapshot: {
                  snapshotVersion: 1,
                  createdAtMs: Date.now(),
                  sourceTitle: 'Bài tập luyện phát âm',
                  grade: selectedClass?.grade || 10,
                  skill: 'pronunciation',
                  questions: [],
                  pronunciationItems: [
                    {
                      id: `pron_${Date.now()}`,
                      mode: mode === 'free' ? 'sentence' : mode,
                      text,
                      accent,
                    },
                  ],
                },
              });
            }}
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="font-bold text-base text-[#0F172A]">
              Lịch sử luyện phát âm gần đây ({pronHistory.length})
            </h3>
            {pronHistory.length === 0 ? (
              <p className="text-sm text-slate-500">
                Chưa có bản ghi luyện phát âm nào. Hãy bấm &ldquo;Bắt đầu đọc &amp; Ghi âm&rdquo; ở trên để lưu lịch sử tiến bộ.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {pronHistory.slice(0, 12).map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F172A] truncate max-w-xl">
                        {item.targetText}
                      </div>
                      <div className="text-xs text-slate-500">
                        {new Date(item.createdAtMs).toLocaleString('vi-VN')} ·{' '}
                        {item.evaluationType === 'ai_pronunciation'
                          ? 'AI phân tích âm thanh'
                          : item.evaluationType === 'transcript_comparison'
                            ? 'Đối chiếu nội dung nói'
                            : 'Ghi âm cục bộ'}
                      </div>
                    </div>
                    {typeof item.overallScore === 'number' && (
                      <span className="font-mono-tabular font-bold text-[#2563EB]">
                        {item.overallScore}/100 ({item.scale10Score ?? (item.overallScore / 10).toFixed(1)}/10)
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: ADMIN RBAC (ONLY when signed in as verified Admin) */}
      {activeTab === 'admin' && isAdmin && isCloudSignedIn && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#0F172A]">
              Quản trị phân quyền người dùng (Cloud)
            </h2>
            <p className="text-sm text-slate-600">
              Cập nhật vai trò Quản trị viên, Giáo viên, Học sinh hoặc Phụ huynh trực tiếp trên hệ thống.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Họ tên</th>
                  <th className="py-2.5 px-3">Email</th>
                  <th className="py-2.5 px-3">Vai trò hiện tại</th>
                  <th className="py-2.5 px-3">Điều chỉnh vai trò</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adminUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 px-3 font-semibold">{u.displayName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{u.email}</td>
                    <td className="py-2.5 px-3 font-bold text-[#1E40AF]">{ROLE_LABELS[u.role]}</td>
                    <td className="py-2.5 px-3">
                      <select
                        value={u.role}
                        onChange={async (e) => {
                          const nextRole = e.target.value as UserRole;
                          await adminUpdateUserRole(u, nextRole);
                          await loadWorkspaceOverview();
                          flashNotice('success', `Đã cập nhật vai trò của ${u.displayName}.`);
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm"
                      >
                        <option value="teacher">Giáo viên</option>
                        <option value="student">Học sinh</option>
                        <option value="parent">Phụ huynh</option>
                        <option value="admin">Quản trị viên</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Transfer Student Modal */}
      {transferMember && selectedClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xl">
            <h3 className="font-bold text-lg text-[#0F172A]">
              Chuyển lớp cho học sinh {transferMember.fullName}
            </h3>
            <select
              value={transferTargetClassId}
              onChange={(e) => setTransferTargetClassId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base"
            >
              <option value="">-- Chọn lớp đích --</option>
              {classes
                .filter((c) => c.id !== selectedClass.id && !c.archived)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Lớp {c.grade})
                  </option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferMember(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!transferTargetClassId}
                onClick={() => void handleConfirmTransfer()}
                className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                Xác nhận chuyển lớp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grading Workspace Modal */}
      {gradingTarget && (
        <GradingWorkspaceModal
          assignment={gradingTarget.assignment}
          submissions={gradingTarget.submissions}
          onClose={() => setGradingTarget(null)}
          onUpdated={loadSelectedClassDetails}
        />
      )}

      {/* Student Assignment Runner Modal (Works 100% Offline too!) */}
      {studentRunnerAssignment && (
        <StudentAssignmentModal
          assignment={studentRunnerAssignment}
          studentUid={`local_stu_${Date.now().toString(36)}`}
          studentName={runnerStudentName}
          existingAttemptsCount={0}
          onClose={() => setStudentRunnerAssignment(null)}
          onSubmitted={async () => {
            await loadSelectedClassDetails();
          }}
        />
      )}
    </div>
  );
};
