import React, {useEffect, useState} from 'react';
import {Camera, Gamepad2, Play, RotateCcw, Trophy} from 'lucide-react';
import type {GameSessionRecord, GameTemplateId, QuestionBankItemV2} from '../../types/education';
import {educationStore} from '../../services/educationStore';
import {HeadTiltQuizGame} from './HeadTiltQuizGame';

const GAME_TEMPLATES: Array<{
  id: GameTemplateId;
  title: string;
  descVi: string;
  compatibleTypes: string;
}> = [
  {id: 'head_tilt_quiz', title: 'Head Tilt Quiz', descVi: 'Nghiêng đầu chọn 2 đáp án (hỗ trợ camera tùy chọn hoặc phím ← →).', compatibleTypes: 'Yes/No, T/F, Listening, Vocab'},
  {id: 'vocabulary_match', title: 'Vocabulary Match', descVi: 'Ghép nhanh từ vựng và nghĩa tương ứng từ ngân hàng.', compatibleTypes: 'Word Matching, Picture Matching'},
  {id: 'listening_challenge', title: 'Listening Challenge', descVi: 'Nghe nhanh và phản xạ câu trả lời.', compatibleTypes: 'Listen & Tick/Circle/Complete'},
  {id: 'picture_quiz', title: 'Picture Quiz', descVi: 'Đoán từ/câu dựa trên hình minh họa.', compatibleTypes: 'Picture Selection, Look & Write'},
  {id: 'word_race', title: 'Word Race', descVi: 'Đua tốc độ trả lời câu hỏi ngắn.', compatibleTypes: 'Gap Filling, Short Answer'},
  {id: 'english_quest', title: 'English Quest', descVi: 'Hành trình vượt thử thách theo từng Unit.', compatibleTypes: 'MCQ, Reading, Grammar'},
  {id: 'memory_cards', title: 'Memory Cards', descVi: 'Lật thẻ nhớ cặp từ/nghĩa tiếng Anh.', compatibleTypes: 'Word Matching, Vocabulary'},
  {id: 'sentence_builder', title: 'Sentence Builder', descVi: 'Sắp xếp các mảnh từ thành câu hoàn chỉnh.', compatibleTypes: 'Sentence Reordering'},
  {id: 'escape_room', title: 'Escape Room', descVi: 'Giải mã mật khẩu kiến thức để mở cửa.', compatibleTypes: 'Reading Cloze, Error ID'},
  {id: 'millionaire', title: 'Millionaire', descVi: 'Trắc nghiệm leo thang theo độ khó nhận thức.', compatibleTypes: 'MCQ, Pronunciation'},
  {id: 'lucky_wheel', title: 'Lucky Wheel', descVi: 'Quay số chọn ngẫu nhiên câu hỏi lớp học.', compatibleTypes: 'Đa dạng câu hỏi đã duyệt'},
  {id: 'bingo', title: 'Bingo', descVi: 'Ô chữ Bingo từ vựng cho hoạt động tập thể.', compatibleTypes: 'Vocabulary, Listening'},
];

export const GameStudioPanel: React.FC = () => {
  const [questions, setQuestions] = useState<QuestionBankItemV2[]>([]);
  const [sessions, setSessions] = useState<GameSessionRecord[]>([]);
  const [activeGame, setActiveGame] = useState<GameTemplateId | null>(null);
  const [quickIdx, setQuickIdx] = useState(0);
  const [quickScore, setQuickScore] = useState(0);
  const [quickWrong, setQuickWrong] = useState(0);
  const [wheelPicked, setWheelPicked] = useState<QuestionBankItemV2 | null>(null);
  const [gameStartedAt, setGameStartedAt] = useState(0);
  const [matchLeft, setMatchLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);

  const load = async () => {
    const [q, s] = await Promise.all([
      educationStore.listQuestions(),
      educationStore.listGameSessions(),
    ]);
    setQuestions(q);
    setSessions(s);
  };

  useEffect(() => {
    void load();
  }, []);

  const mcqPool = questions.filter((q) => q.options && q.options.length >= 2).slice(0, 6);
  const activeMeta = GAME_TEMPLATES.find((g) => g.id === activeGame);

  const launchGame = (id: GameTemplateId) => {
    setActiveGame(id);
    setQuickIdx(0);
    setQuickScore(0);
    setQuickWrong(0);
    setWheelPicked(null);
    setMatchLeft(null);
    setMatchedPairs([]);
    setGameStartedAt(Date.now());
  };

  const finishQuickSession = async (finalCorrect: number, finalWrong: number) => {
    if (!activeMeta) return;
    const total = Math.max(1, finalCorrect + finalWrong);
    await educationStore.saveGameSession({
      id: `gs-${Date.now()}`,
      gameId: activeMeta.id,
      gameTitle: activeMeta.title,
      grade: mcqPool[0]?.grade || 10,
      questionCount: total,
      correctCount: finalCorrect,
      wrongCount: finalWrong,
      score: Math.round((finalCorrect / total) * 100),
      durationSec: Math.round((Date.now() - gameStartedAt) / 1000),
      inputMode: 'standard',
      createdAtMs: Date.now(),
    });
    setSessions(await educationStore.listGameSessions());
  };

  if (activeGame === 'head_tilt_quiz') {
    return (
      <HeadTiltQuizGame
        questions={questions}
        onClose={() => {
          setActiveGame(null);
          void load();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 shadow-xs">
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
          <Gamepad2 className="w-6 h-6 text-[#2563EB]" />
          Game Studio — 12 trò chơi kết nối Ngân hàng câu hỏi
        </h2>
        <p className="text-[15px] text-slate-600">
          Chuyển câu hỏi từ ngân hàng dùng chung thành trò chơi tương tác phù hợp. Điểm chơi game được lưu tách biệt để không thay thế điểm kiểm tra kiến thức chính thức.
        </p>
      </div>

      {activeGame ? (
        <div className="rounded-2xl border border-blue-200 bg-white p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-xl font-bold text-[#0F172A]">{activeMeta?.title}</h3>
            <button
              type="button"
              onClick={() => setActiveGame(null)}
              className="px-3.5 py-1.5 rounded-xl border border-slate-300 text-[14px] font-semibold"
            >
              ← Chọn trò chơi khác
            </button>
          </div>

          {activeGame === 'lucky_wheel' ? (
            <div className="text-center py-6 space-y-4">
              <button
                type="button"
                onClick={() => {
                  const pick = questions[Math.floor(Math.random() * questions.length)];
                  setWheelPicked(pick || null);
                }}
                className="px-6 py-3 rounded-2xl bg-[#2563EB] text-white font-bold text-lg hover:bg-blue-700"
              >
                Quay chọn câu hỏi ngẫu nhiên
              </button>
              {wheelPicked && (
                <div className="max-w-xl mx-auto rounded-2xl border border-blue-200 bg-blue-50 p-5 text-left space-y-2">
                  <div className="text-[13px] font-bold text-blue-800">Lớp {wheelPicked.grade} · {wheelPicked.typeId}</div>
                  <div className="text-[17px] font-bold text-[#0F172A]">{wheelPicked.promptEn.replace(/<[^>]+>/g, '')}</div>
                  <div className="text-[14px] text-slate-600">Đáp án: <strong>{wheelPicked.correctAnswer}</strong></div>
                </div>
              )}
            </div>
          ) : activeGame === 'vocabulary_match' || activeGame === 'memory_cards' ? (
            <div className="space-y-4">
              <p className="text-[15px] text-slate-600">Chọn cặp từ tiếng Anh bên trái và nghĩa tiếng Việt bên phải:</p>
              <div className="grid grid-cols-2 gap-3 max-w-xl">
                {['environment', 'healthy', 'volunteer', 'recycle'].map((word, idx) => {
                  const meanings = ['tình nguyện viên', 'tái chế', 'môi trường', 'khỏe mạnh'];
                  const pairMap: Record<string, string> = {
                    environment: 'môi trường',
                    healthy: 'khỏe mạnh',
                    volunteer: 'tình nguyện viên',
                    recycle: 'tái chế',
                  };
                  const m = meanings[idx];
                  const leftDone = matchedPairs.includes(word);
                  const rightDone = Object.entries(pairMap).some(([k, v]) => v === m && matchedPairs.includes(k));
                  return (
                    <React.Fragment key={word}>
                      <button
                        type="button"
                        disabled={leftDone}
                        onClick={() => setMatchLeft(word)}
                        className={`p-3 rounded-xl border font-bold text-[15px] ${
                          leftDone
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : matchLeft === word
                              ? 'bg-blue-100 border-blue-500'
                              : 'bg-white border-slate-200'
                        }`}
                      >
                        {word}
                      </button>
                      <button
                        type="button"
                        disabled={rightDone}
                        onClick={() => {
                          if (matchLeft && pairMap[matchLeft] === m) {
                            const next = [...matchedPairs, matchLeft];
                            setMatchedPairs(next);
                            setMatchLeft(null);
                            if (next.length === 4) void finishQuickSession(4, 0);
                          }
                        }}
                        className={`p-3 rounded-xl border text-[15px] ${
                          rightDone ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-slate-50 border-slate-200 hover:bg-blue-50'
                        }`}
                      >
                        {m}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
              {matchedPairs.length === 4 && (
                <div className="text-emerald-700 font-bold text-[16px]">Hoàn thành ghép đủ 4/4 cặp!</div>
              )}
            </div>
          ) : quickIdx >= mcqPool.length ? (
            <div className="text-center py-6 space-y-3">
              <Trophy className="w-12 h-12 text-amber-500 mx-auto" />
              <div className="text-2xl font-extrabold text-[#0F172A]">
                Kết quả: {quickScore}/{mcqPool.length} câu đúng
              </div>
              <button
                type="button"
                onClick={() => launchGame(activeGame)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white font-semibold"
              >
                <RotateCcw className="w-4 h-4" />
                Chơi lại
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="text-[14px] font-semibold text-slate-600">
                Câu {quickIdx + 1}/{mcqPool.length} · Đúng: {quickScore} · Sai: {quickWrong}
              </div>
              <div className="text-lg font-bold text-[#0F172A]">
                {mcqPool[quickIdx].promptEn.replace(/<[^>]+>/g, '')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mcqPool[quickIdx].options?.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      const isOk = o.label.toLowerCase() === mcqPool[quickIdx].correctAnswer.toLowerCase();
                      const nextOk = quickScore + (isOk ? 1 : 0);
                      const nextWrong = quickWrong + (isOk ? 0 : 1);
                      setQuickScore(nextOk);
                      setQuickWrong(nextWrong);
                      if (quickIdx + 1 >= mcqPool.length) {
                        void finishQuickSession(nextOk, nextWrong);
                      }
                      setQuickIdx((i) => i + 1);
                    }}
                    className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-500 hover:bg-blue-50 text-[15px]"
                  >
                    <strong>{o.label}.</strong> {o.text.replace(/<[^>]+>/g, '')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {GAME_TEMPLATES.map((g) => (
            <div
              key={g.id}
              className={`rounded-2xl border p-5 bg-white flex flex-col justify-between gap-4 shadow-xs ${
                g.id === 'head_tilt_quiz' ? 'border-blue-300 ring-1 ring-blue-100' : 'border-slate-200'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[17px] font-bold text-[#0F172A]">{g.title}</h3>
                  {g.id === 'head_tilt_quiz' && <Camera className="w-5 h-5 text-blue-600" />}
                </div>
                <p className="text-[14px] text-slate-600">{g.descVi}</p>
                <div className="text-[12.5px] font-semibold text-blue-700 pt-1">
                  Tương thích: {g.compatibleTypes}
                </div>
              </div>
              <button
                type="button"
                onClick={() => launchGame(g.id)}
                className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold hover:bg-blue-700"
              >
                <Play className="w-4 h-4" />
                Bắt đầu chơi
              </button>
            </div>
          ))}
        </div>
      )}

      {sessions.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
          <h3 className="text-lg font-bold text-[#0F172A]">Lịch sử lượt chơi ({sessions.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead className="text-left text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2">Trò chơi</th>
                  <th className="py-2">Đúng / Sai</th>
                  <th className="py-2">Điểm</th>
                  <th className="py-2">Thời gian</th>
                  <th className="py-2">Chế độ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.slice(0, 8).map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 font-semibold">{s.gameTitle}</td>
                    <td className="py-2">{s.correctCount} / {s.wrongCount}</td>
                    <td className="py-2 font-bold text-blue-700">{s.score}%</td>
                    <td className="py-2">{s.durationSec}s</td>
                    <td className="py-2 text-slate-600">{s.inputMode === 'camera_head_tilt' ? 'Camera nghiêng đầu' : 'Chuột / Bàn phím'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
