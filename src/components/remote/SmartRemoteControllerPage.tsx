import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Eraser,
  Eye,
  Highlighter,
  Lock,
  Minus,
  PenTool,
  RotateCcw,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {RemoteAnnotationStroke, SmartRemoteState} from '../../types/classroom';

interface SmartRemoteControllerPageProps {
  sessionCode: string;
}

const PEN_COLORS = ['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#FFFFFF'];

async function compressImageFile(file: File, maxDim = 1360): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc ảnh đã chọn.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Tệp ảnh không hợp lệ.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const SmartRemoteControllerPage: React.FC<SmartRemoteControllerPageProps> = ({
  sessionCode,
}) => {
  const code = sessionCode.trim().toUpperCase();
  const [state, setState] = useState<SmartRemoteState | null>(null);
  const [connected, setConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [tool, setTool] = useState<RemoteAnnotationStroke['tool']>('pen');
  const [color, setColor] = useState('#EF4444');
  const [draftPoints, setDraftPoints] = useState<Array<{x: number; y: number}>>([]);
  const drawingRef = useRef(false);
  const padRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const sendCommand = useCallback(
    async (payload: Record<string, unknown>) => {
      try {
        const resp = await fetch(`/api/remote/sessions/${encodeURIComponent(code)}/command`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(payload),
        });
        const json = await resp.json();
        if (json?.ok && json.state) {
          setState(json.state as SmartRemoteState);
          setErrorMsg(null);
        } else if (json?.error) {
          setErrorMsg(String(json.error));
        }
      } catch {
        setErrorMsg('Mất kết nối tạm thời với màn hình trình chiếu.');
      }
    },
    [code],
  );

  // Initial fetch + real-time WebSocket with SSE fallback
  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let sse: EventSource | null = null;

    fetch(`/api/remote/sessions/${encodeURIComponent(code)}`)
      .then((r) => r.json())
      .then((json) => {
        if (closed) return;
        if (json?.ok && json.state) {
          setState(json.state as SmartRemoteState);
          setConnected(true);
        } else {
          setErrorMsg(json?.error || 'Không tìm thấy phiên trình chiếu.');
        }
      })
      .catch(() => {
        if (!closed) setErrorMsg('Không thể kết nối tới máy chủ trình chiếu.');
      });

    const startSSE = () => {
      if (closed || sse) return;
      try {
        sse = new EventSource(`/api/remote/sessions/${encodeURIComponent(code)}/events`);
        sse.onopen = () => setConnected(true);
        sse.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(ev.data);
            if (parsed?.type === 'state' && parsed.state) {
              setState(parsed.state as SmartRemoteState);
              setConnected(true);
            }
          } catch {
            // Ignore malformed event
          }
        };
        sse.onerror = () => setConnected(false);
      } catch {
        // Ignore SSE init failure
      }
    };

    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/remote?session=${encodeURIComponent(code)}`);
      ws.onopen = () => setConnected(true);
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data));
          if (parsed?.type === 'state' && parsed.state) {
            setState(parsed.state as SmartRemoteState);
            setConnected(true);
          }
        } catch {
          // Ignore
        }
      };
      ws.onerror = () => {
        startSSE();
      };
      ws.onclose = () => {
        if (!closed) startSSE();
      };
    } catch {
      startSSE();
    }

    return () => {
      closed = true;
      ws?.close();
      sse?.close();
    };
  }, [code]);

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageFile(file);
      await sendCommand({type: 'student_image', studentImageUrl: dataUrl});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gửi ảnh bài học sinh.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const getNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return {x: Number(x.toFixed(4)), y: Number(y.toFixed(4))};
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    drawingRef.current = true;
    setDraftPoints([pt]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    setDraftPoints((prev) => {
      if (tool === 'circle' || tool === 'underline') {
        return prev.length > 0 ? [prev[0], pt] : [pt];
      }
      return prev.length < 180 ? [...prev, pt] : prev;
    });
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (draftPoints.length >= 2) {
      const stroke: RemoteAnnotationStroke = {
        id: `st_${Date.now().toString(36)}`,
        tool,
        color,
        width: tool === 'highlight' ? 14 : 4,
        points: draftPoints,
      };
      void sendCommand({type: 'add_stroke', stroke});
    }
    setDraftPoints([]);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 max-w-lg mx-auto flex flex-col gap-4 select-none">
      {/* Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-400">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
              }`}
            />
            Smart Remote · {code}
          </div>
          <h1 className="font-bold text-base truncate mt-0.5">
            {state?.lessonTitle || 'Điều khiển trình chiếu Tiếng Anh'}
          </h1>
        </div>
        {state && (
          <div className="rounded-xl bg-blue-600/20 border border-blue-500/40 px-3 py-1.5 font-mono-tabular text-sm font-extrabold text-blue-200 shrink-0">
            {state.slideIndex + 1} / {state.totalSlides}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Primary Prev / Next Controls */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => void sendCommand({type: 'prev'})}
          className="h-20 rounded-2xl bg-slate-800 border border-slate-700 active:scale-95 flex flex-col items-center justify-center gap-1 font-bold text-base"
        >
          <ChevronLeft className="w-7 h-7" />
          Slide trước
        </button>
        <button
          type="button"
          onClick={() => void sendCommand({type: 'next'})}
          className="h-20 rounded-2xl bg-[#2563EB] active:scale-95 flex flex-col items-center justify-center gap-1 font-bold text-base shadow-lg shadow-blue-900/40"
        >
          <ChevronRight className="w-7 h-7" />
          Slide tiếp
        </button>
      </div>

      {/* Classroom Action Grid */}
      <div className="grid grid-cols-2 gap-2.5 text-sm font-bold">
        <button
          type="button"
          onClick={() => void sendCommand({type: 'toggle_answers'})}
          className={`rounded-xl border px-3 py-3 flex items-center justify-center gap-2 ${
            state?.showAnswers
              ? 'border-emerald-400 bg-emerald-600/30 text-emerald-200'
              : 'border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          <Eye className="w-4 h-4" />
          {state?.showAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}
        </button>

        <button
          type="button"
          onClick={() => void sendCommand({type: 'toggle_explanations'})}
          className={`rounded-xl border px-3 py-3 flex items-center justify-center gap-2 ${
            state?.showExplanations
              ? 'border-sky-400 bg-sky-600/30 text-sky-200'
              : 'border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          <Eye className="w-4 h-4" />
          {state?.showExplanations ? 'Ẩn giải thích' : 'Hiện giải thích'}
        </button>

        <button
          type="button"
          onClick={() => void sendCommand({type: 'timer_toggle'})}
          className={`rounded-xl border px-3 py-3 flex items-center justify-center gap-2 ${
            state?.timerRunning
              ? 'border-amber-400 bg-amber-600/30 text-amber-200'
              : 'border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          <Clock className="w-4 h-4" />
          {state?.timerRunning ? 'Tạm dừng giờ' : 'Chạy đồng hồ'}
        </button>

        <button
          type="button"
          onClick={() => void sendCommand({type: 'freeze_toggle'})}
          className={`rounded-xl border px-3 py-3 flex items-center justify-center gap-2 ${
            state?.frozen
              ? 'border-rose-400 bg-rose-600/30 text-rose-200'
              : 'border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          <Lock className="w-4 h-4" />
          {state?.frozen ? 'Bỏ đóng băng' : 'Đóng băng màn'}
        </button>
      </div>

      {/* Zoom & Reset Row */}
      <div className="grid grid-cols-3 gap-2 text-xs font-bold">
        <button
          type="button"
          onClick={() => void sendCommand({type: 'zoom', value: Math.max(0.8, (state?.zoom || 1) - 0.15)})}
          className="rounded-xl border border-slate-700 bg-slate-900 py-2.5 flex items-center justify-center gap-1"
        >
          <ZoomOut className="w-4 h-4" /> Thu nhỏ
        </button>
        <button
          type="button"
          onClick={() => void sendCommand({type: 'zoom', value: 1})}
          className="rounded-xl border border-slate-700 bg-slate-900 py-2.5 font-mono-tabular"
        >
          {Math.round((state?.zoom || 1) * 100)}%
        </button>
        <button
          type="button"
          onClick={() => void sendCommand({type: 'zoom', value: Math.min(2.2, (state?.zoom || 1) + 0.15)})}
          className="rounded-xl border border-slate-700 bg-slate-900 py-2.5 flex items-center justify-center gap-1"
        >
          <ZoomIn className="w-4 h-4" /> Phóng to
        </button>
      </div>

      {/* Student Work Capture & Live Annotation Board */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-sm text-blue-200">
            Chụp bài học sinh &amp; Chú thích trực tiếp
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
            >
              <Camera className="w-4 h-4" />
              {uploadingPhoto ? 'Đang gửi...' : 'Chụp / Chọn ảnh'}
            </button>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoCapture}
              className="hidden"
            />
            {state?.studentImageUrl && (
              <button
                type="button"
                onClick={() => void sendCommand({type: 'return_lesson'})}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-700 px-3 py-1.5 text-xs font-bold text-white"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Về bài giảng
              </button>
            )}
          </div>
        </div>

        {/* Drawing Tools */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1">
            {[
              {id: 'pen' as const, icon: <PenTool className="w-4 h-4" />, label: 'Bút'},
              {id: 'highlight' as const, icon: <Highlighter className="w-4 h-4" />, label: 'Tô sáng'},
              {id: 'circle' as const, icon: <Circle className="w-4 h-4" />, label: 'Khoanh'},
              {id: 'underline' as const, icon: <Minus className="w-4 h-4" />, label: 'Gạch chân'},
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 ${
                  tool === t.id ? 'bg-[#2563EB] text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded-full border-2 ${
                  color === c ? 'border-white scale-110' : 'border-slate-600'
                }`}
                style={{backgroundColor: c}}
                aria-label={`Màu ${c}`}
              />
            ))}
            <button
              type="button"
              onClick={() => void sendCommand({type: 'clear_annotations'})}
              className="ml-1 rounded-lg bg-slate-800 px-2 py-1 text-xs font-bold text-rose-300 inline-flex items-center gap-1"
            >
              <Eraser className="w-3.5 h-3.5" />
              Xóa nét
            </button>
          </div>
        </div>

        {/* Interactive Touch Annotation Pad */}
        <div
          ref={padRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative w-full aspect-video rounded-xl border border-slate-700 bg-slate-950 overflow-hidden touch-none"
        >
          {state?.studentImageUrl ? (
            <img
              src={state.studentImageUrl}
              alt="Bài làm học sinh"
              className="w-full h-full object-contain pointer-events-none"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-500 px-4 text-center pointer-events-none">
              Chạm và vẽ trực tiếp tại đây để chú thích lên màn hình trình chiếu PC
            </div>
          )}

          <svg
            viewBox="0 0 1000 562"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            {[...(state?.annotations || []), ...(draftPoints.length >= 2 ? [{id: 'draft', tool, color, width: tool === 'highlight' ? 14 : 4, points: draftPoints}] : [])].map(
              (st) => {
                if (st.tool === 'circle' && st.points.length >= 2) {
                  const p0 = st.points[0];
                  const p1 = st.points[st.points.length - 1];
                  const cx = ((p0.x + p1.x) / 2) * 1000;
                  const cy = ((p0.y + p1.y) / 2) * 562;
                  const rx = Math.max(8, (Math.abs(p1.x - p0.x) / 2) * 1000);
                  const ry = Math.max(8, (Math.abs(p1.y - p0.y) / 2) * 562);
                  return (
                    <ellipse
                      key={st.id}
                      cx={cx}
                      cy={cy}
                      rx={rx}
                      ry={ry}
                      fill="none"
                      stroke={st.color}
                      strokeWidth={st.width}
                    />
                  );
                }
                if (st.tool === 'underline' && st.points.length >= 2) {
                  const p0 = st.points[0];
                  const p1 = st.points[st.points.length - 1];
                  return (
                    <line
                      key={st.id}
                      x1={p0.x * 1000}
                      y1={p0.y * 562}
                      x2={p1.x * 1000}
                      y2={p0.y * 562}
                      stroke={st.color}
                      strokeWidth={st.width}
                      strokeLinecap="round"
                    />
                  );
                }
                const pts = st.points.map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 562).toFixed(1)}`).join(' ');
                return (
                  <polyline
                    key={st.id}
                    fill="none"
                    stroke={st.color}
                    strokeWidth={st.width}
                    strokeOpacity={st.tool === 'highlight' ? 0.45 : 1}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={pts}
                  />
                );
              },
            )}
          </svg>
        </div>

        <button
          type="button"
          onClick={() => void sendCommand({type: 'timer_reset', value: 180})}
          className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-2 text-xs font-bold text-slate-300 flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Đặt lại đồng hồ lớp học (3 phút)
        </button>
      </div>
    </div>
  );
};
