import * as XLSX from 'xlsx';
import {Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType} from 'docx';
import type {
  AssignmentSubmission,
  AttendanceSession,
  ClassAssignment,
  ClassMember,
  Classroom,
  TeachingScheduleItem,
} from '../types/classroom';
import {ATTENDANCE_STATUS_META, SUBMISSION_STATUS_META} from '../types/classroom';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeFileSlug(text: string): string {
  return (
    text
      .replace(/[^a-zA-Z0-9\u00C0-\u1EF9\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_') || 'bao_cao'
  );
}

// ============================================================================
// 1. Excel/CSV Student Roster Import & Export
// ============================================================================

export interface ImportedStudentRow {
  studentCode: string;
  fullName: string;
  email: string;
  groupName: string;
  notes: string;
}

export async function parseStudentsFromSpreadsheet(file: File): Promise<ImportedStudentRow[]> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, {type: 'array'});
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {defval: ''});

  const result: ImportedStudentRow[] = [];
  for (const row of rows) {
    const entries = Object.entries(row).map(([k, v]) => [
      k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(),
      String(v ?? '').trim(),
    ]);
    const findVal = (keys: string[]) => {
      for (const [k, v] of entries) {
        if (keys.some((target) => k.includes(target)) && v) return v;
      }
      return '';
    };
    const fullName = findVal(['ho ten', 'ho va ten', 'ten hoc sinh', 'name', 'fullname', 'hoc sinh']);
    if (!fullName) continue;
    result.push({
      studentCode: findVal(['ma hs', 'ma hoc sinh', 'sbd', 'code', 'id', 'stt']),
      fullName,
      email: findVal(['email', 'mail']),
      groupName: findVal(['nhom', 'to', 'group']),
      notes: findVal(['ghi chu', 'note']),
    });
  }
  return result;
}

export function downloadStudentImportTemplate(): void {
  const rows = [
    {'Mã HS': 'HS01', 'Họ và tên': 'Nguyễn Minh Anh', Email: 'minhanh@example.com', Nhóm: 'Nhóm 1', 'Ghi chú': ''},
    {'Mã HS': 'HS02', 'Họ và tên': 'Trần Quốc Bảo', Email: 'quocbao@example.com', Nhóm: 'Nhóm 2', 'Ghi chú': ''},
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DanhSachHocSinh');
  XLSX.writeFile(wb, 'Mau_Nhap_Danh_Sach_Hoc_Sinh.xlsx');
}

export function exportStudentRosterExcel(classroom: Classroom, members: ClassMember[]): void {
  const rows = members.map((m, idx) => ({
    STT: idx + 1,
    'Mã HS': m.studentCode || '',
    'Họ và tên': m.fullName,
    Email: m.email || '',
    Nhóm: m.groupName || '',
    'Mã liên kết phụ huynh': m.parentCode || '',
    'Trạng thái': m.status === 'active' ? 'Đang học' : m.status === 'transferred' ? 'Đã chuyển lớp' : 'Lưu trữ',
    'Ghi chú': m.notes || '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'HocSinh');
  XLSX.writeFile(wb, `DanhSach_${safeFileSlug(classroom.name)}.xlsx`);
}

// ============================================================================
// 2. Class Results & Learning Report Exports (Excel, CSV, Word, PDF Print)
// ============================================================================

export function exportClassResultsExcel(
  classroom: Classroom,
  assignments: ClassAssignment[],
  submissions: AssignmentSubmission[],
): void {
  const assignMap = new Map(assignments.map((a) => [a.id, a]));
  const rows = submissions.map((s, idx) => {
    const asg = assignMap.get(s.assignmentId);
    const official = typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore;
    return {
      STT: idx + 1,
      Lớp: classroom.name,
      'Học sinh': s.studentName,
      'Bài tập': asg?.title || s.assignmentTitle || s.assignmentId,
      'Kỹ năng': s.skill || asg?.skill || '',
      'Trạng thái': SUBMISSION_STATUS_META[s.status]?.label || s.status,
      'Điểm tự động': typeof s.autoScore === 'number' ? s.autoScore : '',
      'Điểm gợi ý AI': typeof s.aiSuggestedScore === 'number' ? s.aiSuggestedScore : '',
      'Điểm chính thức GV': typeof s.teacherScore === 'number' ? s.teacherScore : '',
      'Điểm tổng kết': typeof official === 'number' ? `${official}/${s.maxScore}` : 'Chưa chấm',
      'Nhận xét giáo viên': s.teacherFeedback || '',
      'Thời gian nộp': s.submittedAtMs ? new Date(s.submittedAtMs).toLocaleString('vi-VN') : '',
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KetQuaHocTap');
  XLSX.writeFile(wb, `KetQua_${safeFileSlug(classroom.name)}.xlsx`);
}

export function exportClassResultsCSV(
  classroom: Classroom,
  assignments: ClassAssignment[],
  submissions: AssignmentSubmission[],
): void {
  const assignMap = new Map(assignments.map((a) => [a.id, a]));
  const headers = [
    'STT',
    'Lớp',
    'Học sinh',
    'Bài tập',
    'Trạng thái',
    'Điểm tự động',
    'Điểm chính thức GV',
    'Thang điểm',
    'Nhận xét giáo viên',
  ];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(','),
    ...submissions.map((s, idx) => {
      const asg = assignMap.get(s.assignmentId);
      return [
        idx + 1,
        classroom.name,
        s.studentName,
        asg?.title || s.assignmentTitle || '',
        SUBMISSION_STATUS_META[s.status]?.label || s.status,
        typeof s.autoScore === 'number' ? s.autoScore : '',
        typeof s.teacherScore === 'number' ? s.teacherScore : '',
        s.maxScore,
        s.teacherFeedback || '',
      ]
        .map(esc)
        .join(',');
    }),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], {type: 'text/csv;charset=utf-8'});
  downloadBlob(blob, `KetQua_${safeFileSlug(classroom.name)}.csv`);
}

export async function exportClassReportWord(
  classroom: Classroom,
  members: ClassMember[],
  assignments: ClassAssignment[],
  submissions: AssignmentSubmission[],
): Promise<void> {
  const scored = submissions
    .map((s) => (typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore))
    .filter((v): v is number => typeof v === 'number');
  const avg = scored.length > 0 ? (scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(2) : 'Chưa có dữ liệu';

  const headerRow = new TableRow({
    children: ['STT', 'Học sinh', 'Bài tập', 'Trạng thái', 'Điểm', 'Nhận xét'].map(
      (text) =>
        new TableCell({
          children: [new Paragraph({children: [new TextRun({text, bold: true})]})],
        }),
    ),
  });

  const dataRows = submissions.map((s, idx) => {
    const score = typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore;
    return new TableRow({
      children: [
        String(idx + 1),
        s.studentName,
        s.assignmentTitle || '',
        SUBMISSION_STATUS_META[s.status]?.label || s.status,
        typeof score === 'number' ? `${score}/${s.maxScore}` : 'Chờ chấm',
        s.teacherFeedback || '',
      ].map((t) => new TableCell({children: [new Paragraph(t)]})),
    });
  });

  const docObj = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: `BÁO CÁO KẾT QUẢ HỌC TẬP — LỚP ${classroom.name.toUpperCase()}`,
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({
            text: `Khối ${classroom.grade} · Năm học ${classroom.academicYear} · Giáo viên: ${classroom.teacherName}`,
          }),
          new Paragraph({
            text: `Sĩ số: ${members.length} học sinh · Số bài đã giao: ${assignments.length} · Số lượt nộp bài: ${submissions.length} · Điểm trung bình: ${avg}`,
          }),
          new Paragraph({text: ''}),
          new Table({
            width: {size: 100, type: WidthType.PERCENTAGE},
            rows: [headerRow, ...dataRows],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(docObj);
  downloadBlob(blob, `BaoCao_${safeFileSlug(classroom.name)}.docx`);
}

export function printClassReportPDF(
  classroom: Classroom,
  members: ClassMember[],
  assignments: ClassAssignment[],
  submissions: AssignmentSubmission[],
): void {
  const scored = submissions
    .map((s) => (typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore))
    .filter((v): v is number => typeof v === 'number');
  const avg = scored.length > 0 ? (scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(2) : 'Chưa có dữ liệu';

  const escHtml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rowsHtml = submissions
    .map((s, idx) => {
      const score = typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore;
      return `<tr>
        <td>${idx + 1}</td>
        <td>${escHtml(s.studentName)}</td>
        <td>${escHtml(s.assignmentTitle || '')}</td>
        <td>${escHtml(SUBMISSION_STATUS_META[s.status]?.label || s.status)}</td>
        <td>${typeof score === 'number' ? `${score}/${s.maxScore}` : 'Chờ chấm'}</td>
        <td>${escHtml(s.teacherFeedback || '')}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Báo cáo lớp ${escHtml(classroom.name)}</title>
  <style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}h1{font-size:20px;margin-bottom:4px}
  .meta{color:#475569;margin-bottom:16px;font-size:14px}table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}th{background:#f1f5f9}</style></head>
  <body><h1>BÁO CÁO KẾT QUẢ HỌC TẬP — LỚP ${escHtml(classroom.name)}</h1>
  <div class="meta">Khối ${classroom.grade} · Năm học ${escHtml(classroom.academicYear)} · Sĩ số: ${members.length} · Bài tập: ${assignments.length} · Điểm TB: ${avg}</div>
  <table><thead><tr><th>STT</th><th>Học sinh</th><th>Bài tập</th><th>Trạng thái</th><th>Điểm</th><th>Nhận xét</th></tr></thead>
  <tbody>${rowsHtml || '<tr><td colspan="6">Chưa có bài nộp nào trong lớp này.</td></tr>'}</tbody></table>
  <script>window.onload=function(){window.print();}</script></body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const docWin = iframe.contentWindow;
  if (docWin) {
    docWin.document.open();
    docWin.document.write(html);
    docWin.document.close();
    setTimeout(() => {
      try {
        document.body.removeChild(iframe);
      } catch {
        // Ignore cleanup
      }
    }, 30000);
  }
}

// ============================================================================
// 3. Attendance & Schedule Exports (Excel + .ics)
// ============================================================================

export function exportAttendanceExcel(
  classroom: Classroom,
  members: ClassMember[],
  sessions: AttendanceSession[],
): void {
  const rows = members.map((m, idx) => {
    const row: Record<string, unknown> = {
      STT: idx + 1,
      'Mã HS': m.studentCode || '',
      'Họ và tên': m.fullName,
    };
    let presentCount = 0;
    for (const s of sessions) {
      const entry = s.records[m.studentUid || ''] || s.records[m.id];
      const status = entry?.status;
      row[s.date] = status ? ATTENDANCE_STATUS_META[status].shortLabel : '-';
      if (status === 'present' || status === 'late' || status === 'left_early') presentCount++;
    }
    row['Tỷ lệ chuyên cần'] =
      sessions.length > 0 ? `${Math.round((presentCount / sessions.length) * 100)}%` : '0%';
    return row;
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DiemDanh');
  XLSX.writeFile(wb, `DiemDanh_${safeFileSlug(classroom.name)}.xlsx`);
}

export function exportSchedulesExcel(items: TeachingScheduleItem[]): void {
  const rows = items.map((s, idx) => ({
    STT: idx + 1,
    Ngày: s.date,
    'Giờ bắt đầu': s.startTime,
    'Giờ kết thúc': s.endTime,
    Lớp: s.className || '',
    'Tiêu đề buổi học': s.title,
    'Bài giảng gắn kèm': s.lessonTitle || '',
    Phòng: s.room || '',
    'Trạng thái':
      s.status === 'completed'
        ? 'Hoàn thành'
        : s.status === 'cancelled'
          ? 'Đã hủy'
          : s.status === 'rescheduled'
            ? 'Đã đổi lịch'
            : 'Đã lên lịch',
    'Ghi chú': s.notes || '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'LichGiangDay');
  XLSX.writeFile(wb, 'Lich_Giang_Day_English_Lesson_Studio.xlsx');
}

export function exportSchedulesICS(items: TeachingScheduleItem[]): void {
  const fmt = (date: string, time: string) => {
    const d = date.replace(/-/g, '');
    const t = time.replace(/:/g, '').padEnd(6, '0');
    return `${d}T${t}`;
  };
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const events = items
    .filter((i) => i.status !== 'cancelled')
    .map((s) =>
      [
        'BEGIN:VEVENT',
        `UID:${s.id}@english-lesson-studio`,
        `DTSTART:${fmt(s.date, s.startTime)}`,
        `DTEND:${fmt(s.date, s.endTime)}`,
        `SUMMARY:${esc(`${s.className ? `[${s.className}] ` : ''}${s.title}`)}`,
        `LOCATION:${esc(s.room || '')}`,
        `DESCRIPTION:${esc(`${s.lessonTitle ? `Bài giảng: ${s.lessonTitle}. ` : ''}${s.notes || ''}`)}`,
        ...(s.recurrence === 'weekly' ? ['RRULE:FREQ=WEEKLY;COUNT=16'] : []),
        'END:VEVENT',
      ].join('\r\n'),
    );

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//English Lesson Studio//Teaching Schedule//VI',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], {type: 'text/calendar;charset=utf-8'});
  downloadBlob(blob, 'Lich_Giang_Day_Tieng_Anh.ics');
}

// ============================================================================
// 4. Smart Gradebook, Attendance PDF & Individual Parent Report PDF
// ============================================================================

function openPrintIframeHtml(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const docWin = iframe.contentWindow;
  if (docWin) {
    docWin.document.open();
    docWin.document.write(html);
    docWin.document.close();
    setTimeout(() => {
      try {
        document.body.removeChild(iframe);
      } catch {
        // Ignore cleanup
      }
    }, 30000);
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportGradebookExcel(
  classroom: Classroom,
  members: ClassMember[],
  assignments: ClassAssignment[],
  submissions: AssignmentSubmission[],
  scale: 10 | 100 = 10,
): void {
  const rows = members.map((m, idx) => {
    const row: Record<string, unknown> = {
      STT: idx + 1,
      'Mã HS': m.studentCode || '',
      'Họ và tên': m.fullName,
      Nhóm: m.groupName || '',
    };
    const officialVals: number[] = [];
    for (const asg of assignments) {
      const sub = submissions.find(
        (s) =>
          s.assignmentId === asg.id &&
          (s.studentUid === (m.studentUid || m.id) || s.studentName === m.fullName),
      );
      if (!sub) {
        row[asg.title] = 'Chưa nộp';
      } else {
        const raw = typeof sub.teacherScore === 'number' ? sub.teacherScore : sub.autoScore;
        if (typeof raw !== 'number') {
          row[asg.title] = 'Chờ chấm';
        } else {
          const val = Number(((raw / Math.max(1, sub.maxScore)) * scale).toFixed(2));
          row[asg.title] = val;
          if (asg.category !== 'practice') {
            officialVals.push(val);
          }
        }
      }
    }
    row[`Điểm TB chính thức (thang ${scale})`] =
      officialVals.length > 0
        ? Number((officialVals.reduce((a, b) => a + b, 0) / officialVals.length).toFixed(2))
        : 'Chưa có';
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'BangDiem');
  XLSX.writeFile(wb, `BangDiem_${safeFileSlug(classroom.name)}_Thang${scale}.xlsx`);
}

export function printGradebookPDF(
  classroom: Classroom,
  members: ClassMember[],
  assignments: ClassAssignment[],
  submissions: AssignmentSubmission[],
  scale: 10 | 100 = 10,
): void {
  const headers = assignments
    .map((a) => `<th>${escapeHtml(a.title)}<br/><small>${a.category === 'practice' ? 'Luyện tập' : 'Chính thức'}</small></th>`)
    .join('');

  const body = members
    .map((m, idx) => {
      const officialVals: number[] = [];
      const cells = assignments
        .map((asg) => {
          const sub = submissions.find(
            (s) =>
              s.assignmentId === asg.id &&
              (s.studentUid === (m.studentUid || m.id) || s.studentName === m.fullName),
          );
          if (!sub) return '<td style="color:#64748b">—</td>';
          const raw = typeof sub.teacherScore === 'number' ? sub.teacherScore : sub.autoScore;
          if (typeof raw !== 'number') return '<td style="color:#d97706">Chờ chấm</td>';
          const val = Number(((raw / Math.max(1, sub.maxScore)) * scale).toFixed(2));
          if (asg.category !== 'practice') officialVals.push(val);
          return `<td><strong>${val}</strong></td>`;
        })
        .join('');
      const avg =
        officialVals.length > 0
          ? (officialVals.reduce((a, b) => a + b, 0) / officialVals.length).toFixed(2)
          : '—';
      return `<tr><td>${idx + 1}</td><td>${escapeHtml(m.fullName)}</td>${cells}<td><strong>${avg}</strong></td></tr>`;
    })
    .join('');

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Bảng điểm lớp ${escapeHtml(classroom.name)}</title>
  <style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}h1{font-size:19px;margin-bottom:4px}
  .meta{color:#475569;margin-bottom:16px;font-size:13px}table{width:100%;border-collapse:collapse;font-size:12px}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:center}td:nth-child(2),th:nth-child(2){text-align:left}th{background:#f1f5f9}</style></head>
  <body><h1>BẢNG ĐIỂM LỚP ${escapeHtml(classroom.name)} (THANG ${scale})</h1>
  <div class="meta">Khối ${classroom.grade} · Năm học ${escapeHtml(classroom.academicYear)} · Giáo viên: ${escapeHtml(classroom.teacherName)} · Ghi chú: Bài luyện tập không tự động tính vào điểm trung bình chính thức.</div>
  <table><thead><tr><th>STT</th><th>Họ và tên</th>${headers}<th>TB chính thức</th></tr></thead>
  <tbody>${body || '<tr><td colspan="4">Chưa có học sinh.</td></tr>'}</tbody></table>
  <script>window.onload=function(){window.print();}</script></body></html>`;
  openPrintIframeHtml(html);
}

export function printAttendancePDF(
  classroom: Classroom,
  members: ClassMember[],
  sessions: AttendanceSession[],
): void {
  const headers = sessions.map((s) => `<th>${escapeHtml(s.date)}</th>`).join('');
  const body = members
    .map((m, idx) => {
      let present = 0;
      const cells = sessions
        .map((s) => {
          const entry = s.records[m.studentUid || ''] || s.records[m.id];
          if (!entry) return '<td>—</td>';
          if (entry.status === 'present' || entry.status === 'late' || entry.status === 'left_early') {
            present++;
          }
          return `<td>${ATTENDANCE_STATUS_META[entry.status].shortLabel}</td>`;
        })
        .join('');
      const pct = sessions.length > 0 ? `${Math.round((present / sessions.length) * 100)}%` : '—';
      return `<tr><td>${idx + 1}</td><td>${escapeHtml(m.fullName)}</td>${cells}<td><strong>${pct}</strong></td></tr>`;
    })
    .join('');

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Điểm danh lớp ${escapeHtml(classroom.name)}</title>
  <style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}h1{font-size:19px;margin-bottom:4px}
  .meta{color:#475569;margin-bottom:14px;font-size:13px}table{width:100%;border-collapse:collapse;font-size:12px}
  th,td{border:1px solid #cbd5e1;padding:6px;text-align:center}td:nth-child(2),th:nth-child(2){text-align:left}th{background:#f1f5f9}</style></head>
  <body><h1>BÁO CÁO CHUYÊN CẦN — LỚP ${escapeHtml(classroom.name)}</h1>
  <div class="meta">Khối ${classroom.grade} · Năm học ${escapeHtml(classroom.academicYear)} · Chú thích: CM = Có mặt, M = Đi muộn, P = Vắng có phép, V = Vắng không phép, VS = Về sớm.</div>
  <table><thead><tr><th>STT</th><th>Họ và tên</th>${headers}<th>Chuyên cần</th></tr></thead>
  <tbody>${body || '<tr><td colspan="4">Chưa có dữ liệu điểm danh.</td></tr>'}</tbody></table>
  <script>window.onload=function(){window.print();}</script></body></html>`;
  openPrintIframeHtml(html);
}

export function printStudentParentReportPDF(
  classroom: Classroom,
  student: ClassMember,
  assignments: ClassAssignment[],
  submissions: AssignmentSubmission[],
  attendanceRatePct: number | null,
): void {
  const stuSubs = submissions.filter(
    (s) => s.studentUid === (student.studentUid || student.id) || s.studentName === student.fullName,
  );
  const scored10 = stuSubs
    .map((s) => {
      const raw = typeof s.teacherScore === 'number' ? s.teacherScore : s.autoScore;
      return typeof raw === 'number' && s.maxScore > 0 ? (raw / s.maxScore) * 10 : null;
    })
    .filter((v): v is number => v !== null);
  const avg = scored10.length > 0 ? (scored10.reduce((a, b) => a + b, 0) / scored10.length).toFixed(2) : 'Chưa có';

  const rows = assignments
    .map((asg, idx) => {
      const sub = stuSubs.find((s) => s.assignmentId === asg.id);
      const score =
        sub && typeof (sub.teacherScore ?? sub.autoScore) === 'number'
          ? `${sub.teacherScore ?? sub.autoScore}/${sub.maxScore}`
          : sub
            ? 'Chờ chấm'
            : 'Chưa nộp';
      return `<tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(asg.title)}</td>
        <td>${sub ? escapeHtml(SUBMISSION_STATUS_META[sub.status].label) : 'Chưa bắt đầu'}</td>
        <td><strong>${score}</strong></td>
        <td>${escapeHtml(sub?.teacherFeedback || '')}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu học tập ${escapeHtml(student.fullName)}</title>
  <style>body{font-family:Arial,sans-serif;padding:28px;color:#0f172a}h1{font-size:20px;margin:0 0 6px}
  .meta{color:#475569;margin-bottom:18px;font-size:14px;line-height:1.6}table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}th{background:#f1f5f9}</style></head>
  <body><h1>PHIẾU THEO DÕI KẾT QUẢ HỌC TẬP GỬI PHỤ HUYNH</h1>
  <div class="meta">
    Học sinh: <strong>${escapeHtml(student.fullName)}</strong> ${student.studentCode ? `(Mã HS: ${escapeHtml(student.studentCode)})` : ''}<br/>
    Lớp: <strong>${escapeHtml(classroom.name)}</strong> · Khối ${classroom.grade} · Năm học ${escapeHtml(classroom.academicYear)} · Giáo viên: ${escapeHtml(classroom.teacherName)}<br/>
    Số bài đã nộp: <strong>${stuSubs.length}/${assignments.length}</strong> · Điểm trung bình (thang 10): <strong>${avg}</strong> · Tỷ lệ chuyên cần: <strong>${attendanceRatePct !== null ? `${attendanceRatePct}%` : 'Chưa có dữ liệu'}</strong>
  </div>
  <table><thead><tr><th>STT</th><th>Bài tập / Kiểm tra</th><th>Trạng thái</th><th>Điểm</th><th>Nhận xét giáo viên</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="5">Chưa có bài tập nào được giao.</td></tr>'}</tbody></table>
  <script>window.onload=function(){window.print();}</script></body></html>`;
  openPrintIframeHtml(html);
}
