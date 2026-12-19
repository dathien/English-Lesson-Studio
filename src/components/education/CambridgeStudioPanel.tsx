import React, {useState} from 'react';
import {Award, Headphones, Info, Send} from 'lucide-react';
import type {CambridgeLevelId, CambridgeLevelSpec} from '../../types/education';
import {ALL_GRADES, type Grade} from '../../types/lesson';

const CAMBRIDGE_LEVELS: CambridgeLevelSpec[] = [
  {
    id: 'starters',
    title: 'Pre A1 Starters',
    cefr: 'Pre A1',
    ageGroupVi: 'Thiếu nhi',
    disclaimerVi: 'Đề luyện tập mô phỏng định dạng tham khảo, không phải đề thi Cambridge chính thức.',
    papers: [
      {id: 'st-l', name: 'Listening', parts: 4, questionCount: 20, durationMin: 20, noteVi: 'Nghe nối, viết tên/số, tích chọn, tô màu.'},
      {id: 'st-rw', name: 'Reading & Writing', parts: 5, questionCount: 25, durationMin: 20, noteVi: 'Đánh dấu đúng/sai, Yes/No, xếp chữ, điền từ.'},
      {id: 'st-s', name: 'Speaking', parts: 4, questionCount: 4, durationMin: 5, noteVi: 'Chỉ đồ vật, trả lời câu hỏi ngắn theo tranh.'},
    ],
  },
  {
    id: 'movers',
    title: 'A1 Movers',
    cefr: 'A1',
    ageGroupVi: 'Thiếu nhi',
    disclaimerVi: 'Đề luyện tập mô phỏng định dạng tham khảo, không phải đề thi Cambridge chính thức.',
    papers: [
      {id: 'mv-l', name: 'Listening', parts: 5, questionCount: 25, durationMin: 25, noteVi: 'Nghe nối, điền mẫu, chọn tranh, tô màu và viết.'},
      {id: 'mv-rw', name: 'Reading & Writing', parts: 6, questionCount: 35, durationMin: 30, noteVi: 'Định nghĩa, hội thoại, truyện ngắn, hoàn thành câu.'},
      {id: 'mv-s', name: 'Speaking', parts: 4, questionCount: 4, durationMin: 7, noteVi: 'Tìm điểm khác nhau, kể chuyện 4 tranh, Odd one out.'},
    ],
  },
  {
    id: 'flyers',
    title: 'A2 Flyers',
    cefr: 'A2',
    ageGroupVi: 'Thiếu nhi',
    disclaimerVi: 'Đề luyện tập mô phỏng định dạng tham khảo, không phải đề thi Cambridge chính thức.',
    papers: [
      {id: 'fl-l', name: 'Listening', parts: 5, questionCount: 25, durationMin: 25, noteVi: 'Nghe nối, điền form, chọn tranh, tô màu.'},
      {id: 'fl-rw', name: 'Reading & Writing', parts: 7, questionCount: 44, durationMin: 40, noteVi: 'Đọc điền, hoàn thành thư/nhật ký, viết truyện từ 3 tranh.'},
      {id: 'fl-s', name: 'Speaking', parts: 4, questionCount: 4, durationMin: 9, noteVi: 'Trao đổi thông tin, kể chuyện theo tranh, hội thoại cá nhân.'},
    ],
  },
  {
    id: 'key_a2',
    title: 'A2 Key (KET)',
    cefr: 'A2',
    ageGroupVi: 'THCS / THPT',
    disclaimerVi: 'Đề luyện tập mô phỏng định dạng tham khảo, không phải đề thi Cambridge chính thức.',
    papers: [
      {id: 'k-l', name: 'Listening', parts: 5, questionCount: 25, durationMin: 30, noteVi: 'Trắc nghiệm tranh, điền thông tin, nối ý kiến.'},
      {id: 'k-rw', name: 'Reading & Writing', parts: 7, questionCount: 32, durationMin: 60, noteVi: 'Biển báo, đọc hiểu, cloze, email và truyện ngắn.'},
      {id: 'k-s', name: 'Speaking', parts: 2, questionCount: 2, durationMin: 10, noteVi: 'Hỏi đáp cá nhân & thảo luận theo thẻ chủ đề.'},
    ],
  },
  {
    id: 'preliminary_b1',
    title: 'B1 Preliminary (PET)',
    cefr: 'B1',
    ageGroupVi: 'THCS / THPT',
    disclaimerVi: 'Đề luyện tập mô phỏng định dạng tham khảo, không phải đề thi Cambridge chính thức.',
    papers: [
      {id: 'p-l', name: 'Listening', parts: 4, questionCount: 25, durationMin: 30, noteVi: 'Tình huống ngắn, điền từ, phỏng vấn.'},
      {id: 'p-r', name: 'Reading', parts: 6, questionCount: 32, durationMin: 45, noteVi: 'Biển báo, ghép hồ sơ, đọc hiểu, cloze mở.'},
      {id: 'p-w', name: 'Writing', parts: 2, questionCount: 2, durationMin: 45, noteVi: 'Email và bài viết/truyện (~100 từ).'},
      {id: 'p-s', name: 'Speaking', parts: 4, questionCount: 4, durationMin: 12, noteVi: 'Mô tả tranh, thảo luận hợp tác.'},
    ],
  },
  {
    id: 'first_b2',
    title: 'B2 First (FCE)',
    cefr: 'B2',
    ageGroupVi: 'THPT',
    disclaimerVi: 'Đề luyện tập mô phỏng định dạng tham khảo, không phải đề thi Cambridge chính thức.',
    papers: [
      {id: 'f-l', name: 'Listening', parts: 4, questionCount: 30, durationMin: 40, noteVi: 'Nghe suy luận, hoàn thành câu, đa lựa chọn.'},
      {id: 'f-r', name: 'Reading & Use of English', parts: 7, questionCount: 52, durationMin: 75, noteVi: 'Cloze, Word formation, Transformation, Đọc hiểu.'},
      {id: 'f-w', name: 'Writing', parts: 2, questionCount: 2, durationMin: 80, noteVi: 'Essay bắt buộc và 1 bài lựa chọn.'},
      {id: 'f-s', name: 'Speaking', parts: 4, questionCount: 4, durationMin: 14, noteVi: 'So sánh 2 bức ảnh và thảo luận chuyên sâu.'},
    ],
  },
];

interface CambridgeStudioPanelProps {
  onAssignPractice?: (title: string, grade: Grade, skill: 'listening' | 'reading' | 'speaking' | 'writing') => void;
}

export const CambridgeStudioPanel: React.FC<CambridgeStudioPanelProps> = ({
  onAssignPractice,
}) => {
  const [section, setSection] = useState<'cambridge' | 'ielts_listening'>('cambridge');
  const [levelId, setLevelId] = useState<CambridgeLevelId>('movers');
  const [selectedGrade, setSelectedGrade] = useState<Grade>(5);
  const [selectedUnitsText, setSelectedUnitsText] = useState('Unit 1–3');

  const spec = CAMBRIDGE_LEVELS.find((l) => l.id === levelId) || CAMBRIDGE_LEVELS[0];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <Award className="w-6 h-6 text-[#2563EB]" />
              Cambridge Studio &amp; IELTS Listening (riêng biệt)
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Chọn độc lập khối lớp, phạm vi Unit và cấp độ luyện tập — không ép đồng nhất Global Success lớp 3–5 với Starters/Movers/Flyers.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSection('cambridge')}
              className={`px-4 py-2 rounded-xl text-[14px] font-semibold border ${
                section === 'cambridge' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Cambridge Practice
            </button>
            <button
              type="button"
              onClick={() => setSection('ielts_listening')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[14px] font-semibold border ${
                section === 'ielts_listening' ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Headphones className="w-4 h-4" />
              IELTS Listening
            </button>
          </div>
        </div>

        {/* Independent Grade & Unit Scope */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
          <div>
            <label className="block text-[13px] font-semibold text-slate-600 mb-1">Khối lớp học sinh (chọn độc lập)</label>
            <select
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(Number(e.target.value) as Grade)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
            >
              {ALL_GRADES.map((g) => (
                <option key={g} value={g}>
                  Lớp {g}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-semibold text-slate-600 mb-1">Phạm vi Unit kết hợp từ vựng/kiến thức</label>
            <input
              value={selectedUnitsText}
              onChange={(e) => setSelectedUnitsText(e.target.value)}
              placeholder="VD: Unit 1, Unit 2, Unit 3"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[15px]"
            />
          </div>
        </div>
      </div>

      {section === 'cambridge' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {CAMBRIDGE_LEVELS.map((lv) => (
              <button
                key={lv.id}
                type="button"
                onClick={() => setLevelId(lv.id)}
                className={`px-4 py-2 rounded-xl text-[14px] font-bold border ${
                  levelId === lv.id
                    ? 'bg-blue-50 text-[#1D4ED8] border-blue-400'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {lv.title}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[14px] text-amber-900 flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>{spec.disclaimerVi}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {spec.papers.map((paper) => (
              <div key={paper.id} className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 shadow-xs">
                <div className="space-y-2">
                  <div className="text-[13px] font-bold text-blue-700">{spec.cefr} · {spec.ageGroupVi}</div>
                  <h3 className="text-lg font-bold text-[#0F172A]">{spec.title} — {paper.name}</h3>
                  <div className="text-[14px] text-slate-700">
                    {paper.parts} Parts · {paper.questionCount} câu · ~{paper.durationMin} phút
                  </div>
                  <p className="text-[14px] text-slate-600">{paper.noteVi}</p>
                </div>
                {onAssignPractice && (
                  <button
                    type="button"
                    onClick={() => {
                      const sk = paper.name.toLowerCase().includes('listen')
                        ? 'listening'
                        : paper.name.toLowerCase().includes('speak')
                          ? 'speaking'
                          : paper.name.toLowerCase().includes('writ') && !paper.name.toLowerCase().includes('read')
                            ? 'writing'
                            : 'reading';
                      onAssignPractice(
                        `Luyện tập ${spec.title} (${paper.name}) — Lớp ${selectedGrade} · ${selectedUnitsText}`,
                        selectedGrade,
                        sk,
                      );
                    }}
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold hover:bg-blue-700"
                  >
                    <Send className="w-4 h-4" />
                    Giao luyện tập cho lớp
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[14px] text-amber-900">
            Phân hệ IELTS Listening độc lập — không trộn với Cambridge Young Learners (Starters/Movers/Flyers). Đề tự biên soạn chỉ mang tính luyện tập mô phỏng.
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {part: 'Part 1', desc: 'Hội thoại đời sống (đặt phòng, đăng ký câu lạc bộ) — điền Form/Table.', q: 10},
              {part: 'Part 2', desc: 'Độc thoại thông tin công cộng — bản đồ / trắc nghiệm / nối.', q: 10},
              {part: 'Part 3', desc: 'Thảo luận học thuật 2–3 người — chọn đáp án / nối ý kiến.', q: 10},
              {part: 'Part 4', desc: 'Bài giảng học thuật — điền Note/Summary Completion.', q: 10},
            ].map((p) => (
              <div key={p.part} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-[#0F172A] text-[16px]">IELTS Listening — {p.part}</h3>
                  <div className="text-[13px] font-semibold text-blue-700">{p.q} câu hỏi</div>
                  <p className="text-[14px] text-slate-600 mt-1">{p.desc}</p>
                </div>
                {onAssignPractice && (
                  <button
                    type="button"
                    onClick={() =>
                      onAssignPractice(
                        `Luyện tập IELTS Listening ${p.part} (${selectedUnitsText})`,
                        selectedGrade,
                        'listening',
                      )
                    }
                    className="mt-3 w-full py-2 rounded-lg bg-[#0F172A] text-white text-[13px] font-semibold"
                  >
                    Giao luyện {p.part}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
