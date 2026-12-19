import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type {
  QuestionBankItemV2,
  QuestionBankStatus,
  QuestionType30Id,
} from '../../types/education';
import {QUESTION_BANK_STATUS_LABELS} from '../../types/education';
import {EDUCATION_LEVEL_LABELS, type EducationLevel, type Grade} from '../../types/lesson';
import {getQuestionTypeMeta, getQuestionTypesForLevel} from '../../data/questionTypes30';
import {evaluateQuestionV2, runRuleBasedQuestionQA} from '../../services/questionGradingEngine';
import {educationStore} from '../../services/educationStore';
import {buildExamDocxBlob, exportCompleteExamZipPackage} from '../../services/examPackageExporter';
import {SmartExplanationCard} from '../classroom/SmartExplanationCard';

interface QuestionTypeEngineViewProps {
  onAssignQuestions?: (title: string, grade: Grade, questions: QuestionBankItemV2[]) => void;
}

export const QuestionTypeEngineView: React.FC<QuestionTypeEngineViewProps> = ({
  onAssignQuestions,
}) => {
  const [questions, setQuestions] = useState<QuestionBankItemV2[]>([]);
  const [levelFilter, setLevelFilter] = useState<EducationLevel>('primary');
  const [selectedType, setSelectedType] = useState<QuestionType30Id>('multiple_choice');
  const [statusFilter, setStatusFilter] = useState<'all' | QuestionBankStatus>('all');
  const [mode, setMode] = useState<'interactive' | 'print' | 'bank_qa'>('interactive');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [newPrompt, setNewPrompt] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [newExplain, setNewExplain] = useState('');
  const [newGrade, setNewGrade] = useState<Grade>(10);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setQuestions(await educationStore.listQuestions());
  };

  useEffect(() => {
    void load();
  }, []);

  const levelTypes = useMemo(() => getQuestionTypesForLevel(levelFilter), [levelFilter]);

  useEffect(() => {
    if (!levelTypes.some((t) => t.id === selectedType) && levelTypes.length > 0) {
      setSelectedType(levelTypes[0].id);
    }
  }, [levelTypes, selectedType]);

  const activeMeta = useMemo(() => getQuestionTypeMeta(selectedType), [selectedType]);

  const visibleItems = useMemo(() => {
    return questions.filter((q) => {
      if (q.typeId !== selectedType) return false;
      if (statusFilter !== 'all' && q.status !== statusFilter) return false;
      return true;
    });
  }, [questions, selectedType, statusFilter]);

  const qaIssues = useMemo(() => runRuleBasedQuestionQA(questions), [questions]);

  const speakPreview = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-GB';
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  };

  const handleStatusChange = async (item: QuestionBankItemV2, nextStatus: QuestionBankStatus) => {
    await educationStore.saveQuestion({...item, status: nextStatus, version: item.version + 1});
    await load();
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrompt.trim()) return;
    const now = Date.now();
    await educationStore.saveQuestion({
      id: `q-teacher-${now}`,
      version: 1,
      grade: newGrade,
      level: newGrade <= 5 ? 'primary' : newGrade <= 9 ? 'secondary' : 'high_school',
      bookSeries: 'Ngân hàng giáo viên',
      skill: activeMeta.skill,
      typeId: activeMeta.id,
      cognitiveLevel: 'comprehension',
      points: activeMeta.defaultPoints,
      promptEn: newPrompt.trim(),
      correctAnswer: newAnswer.trim() || 'Chấm theo rubric',
      explanation: {whyCorrectVi: newExplain.trim() || 'Giáo viên bổ sung giải thích.'},
      sourceLabel: 'Giáo viên biên soạn',
      isSampleTemplate: false,
      status: 'draft',
      tags: [activeMeta.id],
      createdAtMs: now,
      updatedAtMs: now,
    });
    setCreating(false);
    setNewPrompt('');
    setNewAnswer('');
    setNewExplain('');
    await load();
    setNotice('Đã thêm câu hỏi mới vào Ngân hàng dùng chung.');
    setTimeout(() => setNotice(null), 2500);
  };

  const handleExportDocx = async () => {
    const blob = await buildExamDocxBlob({
      title: `Bài tập ${activeMeta.nameEn} (${activeMeta.nameVi})`,
      subtitle: 'Xuất từ English Lesson Studio — Ngân hàng 30 dạng đề',
      questions: visibleItems,
      includeAnswerKey: true,
      includeScript: true,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ELS_${activeMeta.id}.docx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <Layers className="w-6 h-6 text-[#2563EB]" />
              Question Type Engine — 30 dạng đề &amp; Ngân hàng câu hỏi
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Lọc theo cấp học để chỉ hiển thị dạng phù hợp. Mỗi dạng có sẵn tối thiểu 3 học liệu mẫu (ghi rõ cần giáo viên thẩm định trước khi dùng chính thức).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('interactive')}
              className={`px-3.5 py-2 rounded-xl text-[14px] font-semibold border ${
                mode === 'interactive' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Làm bài tương tác
            </button>
            <button
              type="button"
              onClick={() => setMode('print')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[14px] font-semibold border ${
                mode === 'print' ? 'bg-[#2563EB] text-white border-[#2563EB]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Printer className="w-4 h-4" />
              Chế độ in
            </button>
            <button
              type="button"
              onClick={() => setMode('bank_qa')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[14px] font-semibold border ${
                mode === 'bank_qa' ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Thẩm định ({qaIssues.length})
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-[15px] text-emerald-900">
            {notice}
          </div>
        )}

        {/* Step 1: Filter by Education Level (never dump all 30 ungrouped) */}
        <div className="flex flex-wrap items-center gap-2">
          {(['primary', 'secondary', 'high_school'] as EducationLevel[]).map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => setLevelFilter(lv)}
              className={`px-4 py-2 rounded-xl text-[15px] font-bold border ${
                levelFilter === lv
                  ? 'bg-blue-50 text-[#1D4ED8] border-blue-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {EDUCATION_LEVEL_LABELS[lv]} ({getQuestionTypesForLevel(lv).length} dạng)
            </button>
          ))}
        </div>

        {/* Step 2: Pick a question type from the selected level */}
        <div className="flex flex-wrap gap-2">
          {levelTypes.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedType(t.id)}
              className={`px-3 py-1.5 rounded-lg text-[14px] font-medium border transition-colors ${
                selectedType === t.id
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-300'
              }`}
            >
              {t.number}. {t.nameEn}
            </button>
          ))}
        </div>
      </div>

      {mode === 'bank_qa' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-[#0F172A]">
              Kiểm tra quy tắc tự động (khác với thẩm định AI — giáo viên quyết định cuối cùng)
            </h3>
            <span className="text-[14px] text-slate-600">
              Tổng câu trong ngân hàng: <strong>{questions.length}</strong>
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
            {qaIssues.slice(0, 60).map((issue, idx) => (
              <div key={`${issue.questionId}-${idx}`} className="py-2.5 flex items-center justify-between gap-3 text-[15px]">
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 ${
                      issue.severity === 'error' ? 'text-rose-600' : 'text-amber-600'
                    }`}
                  />
                  <span className="font-mono text-[13px] text-slate-500">{issue.questionId}</span>
                  <span className="text-slate-800">{issue.messageVi}</span>
                </div>
                <span className="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {issue.rule}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active type bar */}
          <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[#0F172A]">
                {activeMeta.number}. {activeMeta.nameEn} — {activeMeta.nameVi}
              </h3>
              <p className="text-[14px] text-slate-700">{activeMeta.descriptionVi}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | QuestionBankStatus)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-[14px]"
              >
                <option value="all">Mọi trạng thái</option>
                {Object.entries(QUESTION_BANK_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setCreating((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-[14px] font-semibold hover:bg-slate-50"
              >
                <Plus className="w-4 h-4" />
                Thêm câu
              </button>
              <button
                type="button"
                onClick={() => void handleExportDocx()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-[14px] font-semibold hover:bg-slate-50"
              >
                <FileDown className="w-4 h-4" />
                Xuất DOCX
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportCompleteExamZipPackage({
                    title: activeMeta.nameEn,
                    questions: visibleItems,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-[14px] font-semibold hover:bg-slate-50"
              >
                <Download className="w-4 h-4" />
                Gói ZIP
              </button>
              {onAssignQuestions && visibleItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => onAssignQuestions(`Luyện tập ${activeMeta.nameEn}`, visibleItems[0].grade, visibleItems)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold hover:bg-blue-700"
                >
                  <Send className="w-4 h-4" />
                  Giao bài
                </button>
              )}
            </div>
          </div>

          {creating && (
            <form onSubmit={handleCreateQuestion} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-[14px] font-semibold text-slate-700 mb-1">Nội dung câu hỏi (Tiếng Anh)</label>
                  <input
                    required
                    value={newPrompt}
                    onChange={(e) => setNewPrompt(e.target.value)}
                    placeholder="Nhập đề bài câu hỏi..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-semibold text-slate-700 mb-1">Khối lớp</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newGrade}
                    onChange={(e) => setNewGrade(Math.min(12, Math.max(1, Number(e.target.value))) as Grade)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[14px] font-semibold text-slate-700 mb-1">Đáp án chuẩn</label>
                  <input
                    value={newAnswer}
                    onChange={(e) => setNewAnswer(e.target.value)}
                    placeholder="VD: A hoặc recycled"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-semibold text-slate-700 mb-1">Giải thích tiếng Việt</label>
                  <input
                    value={newExplain}
                    onChange={(e) => setNewExplain(e.target.value)}
                    placeholder="Vì sao đáp án đúng?"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCreating(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-[14px] font-semibold">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold">
                  Lưu vào ngân hàng
                </button>
              </div>
            </form>
          )}

          {/* Question Cards */}
          <div className="space-y-4">
            {visibleItems.map((item, idx) => {
              const studentVal = answers[item.id] || '';
              const isChecked = !!checkedMap[item.id];
              const result = isChecked ? evaluateQuestionV2(item, studentVal) : null;

              return (
                <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800">
                        Câu {idx + 1} · Lớp {item.grade}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800">
                        {item.points} điểm
                      </span>
                      {item.isSampleTemplate && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          Học liệu mẫu — cần giáo viên thẩm định
                        </span>
                      )}
                    </div>
                    <select
                      value={item.status}
                      onChange={(e) => void handleStatusChange(item, e.target.value as QuestionBankStatus)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-semibold"
                    >
                      {Object.entries(QUESTION_BANK_STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-start justify-between gap-3">
                    <p
                      className="text-[16px] font-semibold text-[#0F172A] leading-relaxed"
                      dangerouslySetInnerHTML={{__html: item.promptEn}}
                    />
                    {item.audioScript && (
                      <button
                        type="button"
                        onClick={() => speakPreview(item.audioScript!)}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-50 text-cyan-800 border border-cyan-200 text-[13px] font-semibold hover:bg-cyan-100"
                      >
                        <Volume2 className="w-4 h-4" />
                        Nghe mẫu
                      </button>
                    )}
                  </div>

                  {item.imageDataUrl && (
                    <img
                      src={item.imageDataUrl}
                      alt={item.promptEn}
                      className="w-40 h-40 object-cover rounded-xl border border-slate-200"
                    />
                  )}

                  {mode === 'print' ? (
                    <div className="text-[15px] text-slate-700 space-y-1 pl-3 border-l-2 border-slate-200">
                      {item.options?.map((o) => (
                        <div key={o.id}>
                          <strong>{o.label}.</strong>{' '}
                          <span dangerouslySetInnerHTML={{__html: o.text}} />
                        </div>
                      ))}
                      <div className="text-[14px] text-blue-700 pt-1">
                        <strong>Đáp án mẫu:</strong> {item.correctAnswer}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {item.options && item.options.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {item.options.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setAnswers((prev) => ({...prev, [item.id]: opt.label}))}
                              className={`text-left px-3.5 py-2.5 rounded-xl border text-[15px] transition-colors ${
                                studentVal === opt.label
                                  ? 'bg-blue-50 border-blue-500 text-blue-900 font-semibold'
                                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                              }`}
                            >
                              <strong className="mr-2">{opt.label}.</strong>
                              <span dangerouslySetInnerHTML={{__html: opt.text}} />
                            </button>
                          ))}
                        </div>
                      ) : activeMeta.scoringMode === 'rubric_manual' ? (
                        <div className="space-y-2">
                          <textarea
                            rows={3}
                            value={studentVal}
                            onChange={(e) => setAnswers((prev) => ({...prev, [item.id]: e.target.value}))}
                            placeholder="Nhập bài làm / ghi chú nói của học sinh (chấm theo rubric bên dưới)..."
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                          />
                          {item.rubric && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {item.rubric.map((r) => (
                                <div key={r.id} className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[13px]">
                                  <div className="font-bold text-slate-800">{r.label} ({r.maxPoints}đ)</div>
                                  <div className="text-slate-600">{r.descriptor}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <input
                          value={studentVal}
                          onChange={(e) => setAnswers((prev) => ({...prev, [item.id]: e.target.value}))}
                          placeholder={
                            item.typeId === 'listen_and_match' || item.typeId === 'picture_matching' || item.typeId === 'word_matching'
                              ? 'Nhập cặp nối (VD: Lan-Swimming, Minh-Chess)...'
                              : 'Nhập câu trả lời...'
                          }
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[15px]"
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCheckedMap((prev) => ({...prev, [item.id]: true}))}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold hover:bg-blue-700"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Chấm &amp; Xem lời giải
                        </button>
                        {isChecked && (
                          <button
                            type="button"
                            onClick={() => {
                              setCheckedMap((prev) => ({...prev, [item.id]: false}));
                              setAnswers((prev) => ({...prev, [item.id]: ''}));
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-[14px] font-semibold text-slate-700"
                          >
                            <RotateCcw className="w-4 h-4" />
                            Làm lại
                          </button>
                        )}
                      </div>

                      {result && (
                        <SmartExplanationCard
                          question={item}
                          studentAnswer={studentVal}
                          result={result}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
