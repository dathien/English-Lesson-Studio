import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  RotateCcw,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type {QuestionBankItemV2} from '../../types/education';
import {educationStore} from '../../services/educationStore';

interface HeadTiltPairQuestion {
  id: string;
  prompt: string;
  leftLabel: string;
  rightLabel: string;
  correctSide: 'left' | 'right';
  audioScript?: string;
}

interface HeadTiltQuizGameProps {
  questions: QuestionBankItemV2[];
  onClose: () => void;
}

export const HeadTiltQuizGame: React.FC<HeadTiltQuizGameProps> = ({questions, onClose}) => {
  const quizItems: HeadTiltPairQuestion[] = React.useMemo(() => {
    const twoOpt = questions.filter((q) => q.options && q.options.length >= 2).slice(0, 8);
    if (twoOpt.length > 0) {
      return twoOpt.map((q) => {
        const correctOpt =
          q.options!.find(
            (o) =>
              o.label.toLowerCase() === q.correctAnswer.toLowerCase() ||
              o.id.toLowerCase() === q.correctAnswer.toLowerCase(),
          ) || q.options![0];
        const wrongOpt = q.options!.find((o) => o.id !== correctOpt.id) || q.options![1];
        const putLeft = Math.random() > 0.5;
        return {
          id: q.id,
          prompt: q.promptEn.replace(/<[^>]+>/g, ''),
          leftLabel: putLeft ? correctOpt.text.replace(/<[^>]+>/g, '') : wrongOpt.text.replace(/<[^>]+>/g, ''),
          rightLabel: putLeft ? wrongOpt.text.replace(/<[^>]+>/g, '') : correctOpt.text.replace(/<[^>]+>/g, ''),
          correctSide: putLeft ? 'left' : 'right',
          audioScript: q.audioScript,
        };
      });
    }
    return [
      {id: 'ht-1', prompt: 'True or False: "Solar energy is renewable."', leftLabel: 'True', rightLabel: 'False', correctSide: 'left'},
      {id: 'ht-2', prompt: 'Which is a fruit?', leftLabel: 'Table', rightLabel: 'Apple', correctSide: 'right'},
      {id: 'ht-3', prompt: 'She ______ to school every day.', leftLabel: 'goes', rightLabel: 'go', correctSide: 'left'},
    ];
  }, [questions]);

  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [finished, setFinished] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<{side: 'left' | 'right'; isCorrect: boolean} | null>(null);

  // Camera & on-device motion/centroid tilt state (NO identity recognition, NO saved images)
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [neutralCenterX, setNeutralCenterX] = useState<number | null>(null);
  const [tiltThreshold, setTiltThreshold] = useState(14); // % horizontal shift
  const [holdDurationMs, setHoldDurationMs] = useState(650);
  const [currentShiftPct, setCurrentShiftPct] = useState(0);
  const [mustReturnCenter, setMustReturnCenter] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdStartRef = useRef<{side: 'left' | 'right'; at: number} | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCurrentShiftPct(0);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const recordAnswer = useCallback(
    (side: 'left' | 'right', mode: 'camera_head_tilt' | 'keyboard_fallback') => {
      if (finished || feedback) return;
      const item = quizItems[index];
      const isCorrect = side === item.correctSide;
      if (isCorrect) setCorrect((c) => c + 1);
      else setWrong((w) => w + 1);
      setFeedback({side, isCorrect});
      setMustReturnCenter(true);

      setTimeout(() => {
        setFeedback(null);
        if (index + 1 >= quizItems.length) {
          setFinished(true);
          stopCamera();
          const finalCorrect = correct + (isCorrect ? 1 : 0);
          const finalWrong = wrong + (isCorrect ? 0 : 1);
          void educationStore.saveGameSession({
            id: `gs-ht-${Date.now()}`,
            gameId: 'head_tilt_quiz',
            gameTitle: 'Head Tilt Quiz',
            grade: questions[0]?.grade || 6,
            questionCount: quizItems.length,
            correctCount: finalCorrect,
            wrongCount: finalWrong,
            score: Math.round((finalCorrect / quizItems.length) * 100),
            durationSec: Math.round((Date.now() - startedAt) / 1000),
            inputMode: mode,
            createdAtMs: Date.now(),
          });
        } else {
          setIndex((i) => i + 1);
        }
      }, 900);
    },
    [correct, feedback, finished, index, questions, quizItems, startedAt, stopCamera, wrong],
  );

  // Keyboard fallback (ArrowLeft / ArrowRight)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (finished) return;
      if (e.key === 'ArrowLeft') recordAnswer('left', 'keyboard_fallback');
      if (e.key === 'ArrowRight') recordAnswer('right', 'keyboard_fallback');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finished, recordAnswer]);

  const computeCenterX = (): number | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return null;
    const w = 64;
    const h = 48;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) return null;
    // Mirror horizontally for intuitive user left/right
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(video, -w, 0, w, h);
    ctx.restore();
    const img = ctx.getImageData(0, 0, w, h).data;
    // Lightweight luminance-weighted centroid in upper-middle band (no identity data, never stored)
    let sumX = 0;
    let totalW = 0;
    for (let y = 6; y < h - 8; y++) {
      for (let x = 8; x < w - 8; x++) {
        const i = (y * w + x) * 4;
        const r = img[i];
        const g = img[i + 1];
        const b = img[i + 2];
        const weight = Math.max(0, r - b * 0.6) * (g > 40 ? 1 : 0.2);
        sumX += x * weight;
        totalW += weight;
      }
    }
    if (totalW <= 1) return null;
    return sumX / totalW / w; // 0..1
  };

  // Frame loop for head tilt hysteresis
  useEffect(() => {
    if (!cameraActive || finished) return;
    const tick = () => {
      const cx = computeCenterX();
      if (cx !== null && neutralCenterX !== null) {
        const shift = (cx - neutralCenterX) * 100;
        setCurrentShiftPct(Math.round(shift));
        if (Math.abs(shift) < tiltThreshold * 0.45) {
          setMustReturnCenter(false);
          holdStartRef.current = null;
        } else if (!mustReturnCenter && !feedback) {
          const side: 'left' | 'right' | null =
            shift <= -tiltThreshold ? 'left' : shift >= tiltThreshold ? 'right' : null;
          if (side) {
            if (!holdStartRef.current || holdStartRef.current.side !== side) {
              holdStartRef.current = {side, at: Date.now()};
            } else if (Date.now() - holdStartRef.current.at >= holdDurationMs) {
              holdStartRef.current = null;
              recordAnswer(side, 'camera_head_tilt');
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [cameraActive, feedback, finished, holdDurationMs, mustReturnCenter, neutralCenterX, recordAnswer, tiltThreshold]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video: {width: 320, height: 240, facingMode: 'user'}});
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setTimeout(() => {
        const c = computeCenterX();
        setNeutralCenterX(c ?? 0.5);
      }, 450);
    } catch {
      setCameraError('Không thể truy cập camera (bị từ chối hoặc thiết bị không có camera). Bạn vẫn có thể chơi bằng phím ← / →, chuột hoặc chạm.');
    }
  };

  const current = quizItems[index];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-xl font-extrabold text-[#0F172A]">Head Tilt Quiz — Điều khiển nghiêng đầu</h3>
          <p className="text-[14px] text-slate-600 flex items-center gap-1.5 mt-0.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Xử lý trực tiếp trên thiết bị — KHÔNG nhận diện danh tính, KHÔNG lưu ảnh khuôn mặt. Camera chỉ là tùy chọn.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {cameraActive ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-[14px] font-semibold"
            >
              <CameraOff className="w-4 h-4" />
              Tắt camera
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold"
            >
              <Camera className="w-4 h-4" />
              Bật camera (tùy chọn)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-[14px] font-semibold text-slate-700"
          >
            Thoát
          </button>
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[14px] text-amber-900">
          {cameraError}
        </div>
      )}

      {cameraActive && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center bg-slate-50 p-4 rounded-xl border border-slate-200">
          <video ref={videoRef} muted playsInline className="w-full max-w-[200px] rounded-xl border border-slate-300 scale-x-[-1]" />
          <canvas ref={canvasRef} className="hidden" />
          <div className="md:col-span-2 space-y-2 text-[14px]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const c = computeCenterX();
                  if (c !== null) setNeutralCenterX(c);
                  setMustReturnCenter(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold"
              >
                Hiệu chỉnh tư thế trung tâm
              </button>
              <span className="font-mono text-slate-700">Độ lệch: {currentShiftPct}%</span>
              {mustReturnCenter && <span className="text-amber-700 font-semibold">Vui lòng trở về giữa trước câu tiếp theo</span>}
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                Ngưỡng nghiêng ({tiltThreshold}%):
                <input type="range" min={8} max={28} value={tiltThreshold} onChange={(e) => setTiltThreshold(Number(e.target.value))} />
              </label>
              <label className="flex items-center gap-2">
                Giữ ({holdDurationMs}ms):
                <input type="range" min={350} max={1200} step={50} value={holdDurationMs} onChange={(e) => setHoldDurationMs(Number(e.target.value))} />
              </label>
            </div>
          </div>
        </div>
      )}

      {finished ? (
        <div className="text-center py-8 space-y-4">
          <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
          <h4 className="text-2xl font-extrabold text-[#0F172A]">
            Hoàn thành! {correct}/{quizItems.length} câu đúng ({Math.round((correct / quizItems.length) * 100)}%)
          </h4>
          <button
            type="button"
            onClick={() => {
              setIndex(0);
              setCorrect(0);
              setWrong(0);
              setFinished(false);
              setFeedback(null);
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#2563EB] text-white font-semibold"
          >
            <RotateCcw className="w-4 h-4" />
            Chơi lại
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between text-[14px] font-semibold text-slate-600">
            <span>Câu {index + 1} / {quizItems.length}</span>
            <span>Đúng: <strong className="text-emerald-700">{correct}</strong> · Sai: <strong className="text-rose-600">{wrong}</strong></span>
          </div>

          <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-6 text-center space-y-2">
            <div className="text-xl font-bold text-[#0F172A]">{current.prompt}</div>
            {current.audioScript && (
              <button
                type="button"
                onClick={() => {
                  if ('speechSynthesis' in window) {
                    const u = new SpeechSynthesisUtterance(current.audioScript!);
                    u.lang = 'en-GB';
                    window.speechSynthesis.speak(u);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-blue-300 text-[13px] font-semibold text-blue-800"
              >
                <Volume2 className="w-4 h-4" />
                Nghe gợi ý
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => recordAnswer('left', 'keyboard_fallback')}
              className={`rounded-2xl border-2 p-6 text-center text-lg font-bold transition-all ${
                feedback?.side === 'left'
                  ? feedback.isCorrect
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-rose-500 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 hover:border-blue-500 hover:bg-blue-50 text-[#0F172A]'
              }`}
            >
              <div className="text-[12px] font-semibold text-slate-500 mb-1">← Nghiêng trái / Phím ←</div>
              {current.leftLabel}
            </button>
            <button
              type="button"
              onClick={() => recordAnswer('right', 'keyboard_fallback')}
              className={`rounded-2xl border-2 p-6 text-center text-lg font-bold transition-all ${
                feedback?.side === 'right'
                  ? feedback.isCorrect
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-rose-500 bg-rose-50 text-rose-900'
                  : 'border-slate-200 bg-slate-50 hover:border-blue-500 hover:bg-blue-50 text-[#0F172A]'
              }`}
            >
              <div className="text-[12px] font-semibold text-slate-500 mb-1">Nghiêng phải / Phím → →</div>
              {current.rightLabel}
            </button>
          </div>

          <div className="text-center text-[13px] text-slate-500 flex items-center justify-center gap-1.5">
            <Keyboard className="w-4 h-4" />
            Có thể dùng chuột, chạm màn hình hoặc phím mũi tên trái/phải bất kỳ lúc nào.
          </div>
        </div>
      )}
    </div>
  );
};
