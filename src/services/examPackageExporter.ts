import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import JSZip from 'jszip';
import type {ExamMatrixV2, ListeningProjectRecord, QuestionBankItemV2} from '../types/education';
import {getQuestionTypeMeta} from '../data/questionTypes30';
import {educationStore} from './educationStore';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function dataUrlToUint8Array(dataUrl: string): Promise<{bytes: Uint8Array; type: 'png' | 'jpg'}> {
  if (dataUrl.startsWith('data:image/svg+xml')) {
    // Rasterize SVG to PNG via canvas so Microsoft Word opens it reliably
    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Không thể chuyển ảnh SVG sang PNG'));
    });
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, 240, 240);
    const pngBlob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/png'));
    return {bytes: new Uint8Array(await pngBlob.arrayBuffer()), type: 'png'};
  }
  const resp = await fetch(dataUrl);
  const blob = await resp.blob();
  const isJpg = blob.type.includes('jpeg') || blob.type.includes('jpg');
  return {bytes: new Uint8Array(await blob.arrayBuffer()), type: isJpg ? 'jpg' : 'png'};
}

/**
 * Generates an editable A4 DOCX document with embedded images (NO broken external URLs).
 */
export async function buildExamDocxBlob(opts: {
  title: string;
  subtitle?: string;
  questions: QuestionBankItemV2[];
  includeAnswerKey: boolean;
  includeScript: boolean;
  matrix?: ExamMatrixV2 | null;
}): Promise<Blob> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({text: opts.title, bold: true, size: 32, font: 'Times New Roman'})],
      spacing: {after: 120},
    }),
  ];

  if (opts.subtitle) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({text: opts.subtitle, italics: true, size: 22, font: 'Times New Roman'})],
        spacing: {after: 200},
      }),
    );
  }

  for (let i = 0; i < opts.questions.length; i++) {
    const q = opts.questions[i];
    const meta = getQuestionTypeMeta(q.typeId);

    children.push(
      new Paragraph({
        keepNext: true,
        spacing: {before: 160, after: 60},
        children: [
          new TextRun({text: `Question ${i + 1} (${meta.nameEn} — ${q.points} pts): `, bold: true, size: 22, font: 'Times New Roman'}),
          new TextRun({text: q.promptEn.replace(/<[^>]+>/g, ''), size: 22, font: 'Times New Roman'}),
        ],
      }),
    );

    // Embed image directly into DOCX when available
    if (q.imageDataUrl) {
      try {
        const imgData = await dataUrlToUint8Array(q.imageDataUrl);
        children.push(
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: {after: 80},
            children: [
              new ImageRun({
                data: imgData.bytes,
                type: imgData.type,
                transformation: {width: 180, height: 140},
              }),
            ],
          }),
        );
      } catch {
        // Skip broken image gracefully without crashing DOCX export
      }
    }

    if (q.options && q.options.length > 0) {
      for (const opt of q.options) {
        children.push(
          new Paragraph({
            indent: {left: 360},
            spacing: {after: 40},
            children: [
              new TextRun({text: `${opt.label}. `, bold: true, size: 22, font: 'Times New Roman'}),
              new TextRun({text: opt.text.replace(/<[^>]+>/g, ''), size: 22, font: 'Times New Roman'}),
            ],
          }),
        );
      }
    }

    if (q.pairs && q.pairs.length > 0) {
      const rows = q.pairs.map(
        (p) =>
          new TableRow({
            children: [
              new TableCell({width: {size: 50, type: WidthType.PERCENTAGE}, children: [new Paragraph(p.left)]}),
              new TableCell({width: {size: 50, type: WidthType.PERCENTAGE}, children: [new Paragraph(p.right)]}),
            ],
          }),
      );
      children.push(new Table({width: {size: 100, type: WidthType.PERCENTAGE}, rows}));
    }

    if (opts.includeAnswerKey) {
      children.push(
        new Paragraph({
          indent: {left: 240},
          spacing: {after: 60},
          children: [
            new TextRun({text: `→ Đáp án: ${q.correctAnswer}. `, bold: true, color: '1D4ED8', size: 20, font: 'Times New Roman'}),
            new TextRun({text: q.explanation?.whyCorrectVi || '', italics: true, size: 20, font: 'Times New Roman'}),
          ],
        }),
      );
    }

    if (opts.includeScript && q.audioScript) {
      children.push(
        new Paragraph({
          indent: {left: 240},
          spacing: {after: 60},
          children: [
            new TextRun({text: `Audio Script: `, bold: true, color: '0F766E', size: 20, font: 'Times New Roman'}),
            new TextRun({text: q.audioScript, italics: true, size: 20, font: 'Times New Roman'}),
          ],
        }),
      );
    }
  }

  if (opts.matrix && opts.matrix.cells.length > 0) {
    children.push(new Paragraph({heading: HeadingLevel.HEADING_2, text: 'Ma trận đề kiểm tra', spacing: {before: 280, after: 100}}));
    const header = new TableRow({
      children: ['Unit', 'Kỹ năng', 'Dạng câu hỏi', 'Mức độ', 'Số câu', 'Điểm'].map(
        (h) =>
          new TableCell({
            children: [new Paragraph({children: [new TextRun({text: h, bold: true, size: 20})]})],
          }),
      ),
    });
    const body = opts.matrix.cells.map(
      (c) =>
        new TableRow({
          children: [c.unitLabel, c.skill, c.typeId, c.cognitiveLevel, String(c.questionCount), String(c.points)].map(
            (v) => new TableCell({children: [new Paragraph({children: [new TextRun({text: v, size: 20})]})]}),
          ),
        }),
    );
    children.push(new Table({width: {size: 100, type: WidthType.PERCENTAGE}, rows: [header, ...body]}));
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {width: 11906, height: 16838}, // A4
            margin: {top: 1000, right: 900, bottom: 1000, left: 900},
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportCompleteExamZipPackage(opts: {
  title: string;
  questions: QuestionBankItemV2[];
  matrix?: ExamMatrixV2 | null;
  listeningProject?: ListeningProjectRecord | null;
}): Promise<void> {
  const zip = new JSZip();
  const slug = opts.title.replace(/[^a-zA-Z0-9\u00C0-\u1EF9_-]/g, '_').slice(0, 40) || 'ELS_Exam';

  const studentDocx = await buildExamDocxBlob({
    title: opts.title,
    subtitle: 'ĐỀ HỌC SINH — English Lesson Studio (Chế độ Offline)',
    questions: opts.questions,
    includeAnswerKey: false,
    includeScript: false,
  });
  zip.file(`01_De_Hoc_Sinh_${slug}.docx`, studentDocx);

  const teacherDocx = await buildExamDocxBlob({
    title: `${opts.title} (TÀI LIỆU GIÁO VIÊN)`,
    subtitle: 'Đáp án, Lời giải, Ma trận & Script',
    questions: opts.questions,
    includeAnswerKey: true,
    includeScript: true,
    matrix: opts.matrix,
  });
  zip.file(`02_Tai_Lieu_Giao_Vien_${slug}.docx`, teacherDocx);

  const scriptText = opts.questions
    .filter((q) => q.audioScript)
    .map((q, i) => `Q${i + 1}: ${q.audioScript}`)
    .join('\n\n');
  if (scriptText) {
    zip.file(`03_Listening_Script_${slug}.txt`, scriptText);
  }

  if (opts.listeningProject) {
    for (const seg of opts.listeningProject.segments) {
      if (seg.audioBlobId) {
        const rec = await educationStore.getAudioSegmentBlob(seg.audioBlobId);
        if (rec) {
          zip.file(`audio/${seg.order + 1}_${seg.taskLabel.replace(/\s+/g, '_')}.wav`, rec.blob);
        }
      }
    }
  }

  zip.file(
    'README.txt',
    [
      `Gói tài liệu: ${opts.title}`,
      `Ngày xuất: ${new Date().toLocaleString('vi-VN')}`,
      'Gồm: Đề học sinh (.docx nhúng sẵn ảnh), Tài liệu giáo viên có đáp án & ma trận (.docx), Script nghe (.txt), và tệp audio WAV thật (nếu đã ghi âm/tải lên).',
      'Copyright © 2025 - Phát triển bởi Thầy Hồ Nguyễn Đa Thiện',
    ].join('\n'),
  );

  const zipBlob = await zip.generateAsync({type: 'blob'});
  triggerDownload(zipBlob, `ELS_Goi_De_${slug}.zip`);
}
