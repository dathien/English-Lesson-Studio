import React, {useEffect, useMemo, useState} from 'react';
import {Check, Copy, Eraser, MonitorSmartphone, QrCode, RefreshCw, X} from 'lucide-react';
import {generateQRCodeDataUrl} from '../../utils/qrCode';

interface SmartRemoteModalProps {
  sessionCode: string;
  connected: boolean;
  hasStudentImage: boolean;
  annotationCount: number;
  onReturnToLesson: () => void;
  onClearAnnotations: () => void;
  onEndSession: () => void;
  onClose: () => void;
}

export const SmartRemoteModal: React.FC<SmartRemoteModalProps> = ({
  sessionCode,
  connected,
  hasStudentImage,
  annotationCount,
  onReturnToLesson,
  onClearAnnotations,
  onEndSession,
  onClose,
}) => {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const remoteUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/?remote=${encodeURIComponent(sessionCode)}`;
  }, [sessionCode]);

  useEffect(() => {
    if (!remoteUrl) return;
    generateQRCodeDataUrl(remoteUrl, 230)
      .then(setQrUrl)
      .catch(() => setQrUrl(null));
  }, [remoteUrl]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
              <MonitorSmartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-extrabold text-[#0F172A]">
                Điều khiển trình chiếu bằng điện thoại
              </h3>
              <p className="text-sm text-slate-600">
                Quét mã QR bằng điện thoại để chuyển slide, chụp bài học sinh và vẽ chú thích trực tiếp.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3 text-center">
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-sm font-semibold">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                connected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
              }`}
            />
            <span>
              {connected ? 'Phiên điều khiển đang hoạt động' : 'Đang kết nối phiên điều khiển...'}
            </span>
          </div>

          {qrUrl ? (
            <img
              src={qrUrl}
              alt="Mã QR điều khiển điện thoại"
              className="w-56 h-56 rounded-2xl border border-slate-200 p-2 bg-white shadow-xs"
            />
          ) : (
            <div className="w-56 h-56 rounded-2xl border border-slate-200 flex items-center justify-center text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin" />
            </div>
          )}

          <div className="text-sm text-slate-600 flex items-center gap-1.5">
            <QrCode className="w-4 h-4 text-[#2563EB]" />
            Mã phiên: <strong className="font-mono-tabular text-base text-[#0F172A]">{sessionCode}</strong>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
          <input
            readOnly
            value={remoteUrl}
            className="flex-1 bg-transparent text-xs font-mono-tabular outline-none truncate px-1"
          />
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(remoteUrl).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Đã chép' : 'Sao chép link'}
          </button>
        </div>

        {(hasStudentImage || annotationCount > 0) && (
          <div className="flex flex-wrap gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3">
            {annotationCount > 0 && (
              <button
                type="button"
                onClick={onClearAnnotations}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Eraser className="w-3.5 h-3.5" />
                Xóa nét chú thích ({annotationCount})
              </button>
            )}
            {hasStudentImage && (
              <button
                type="button"
                onClick={onReturnToLesson}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white"
              >
                Quay lại bài giảng
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onEndSession}
            className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
          >
            Ngắt kết nối phiên
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#0F172A] px-5 py-2 text-sm font-bold text-white hover:bg-slate-800"
          >
            Thu gọn &amp; Tiếp tục trình chiếu
          </button>
        </div>
      </div>
    </div>
  );
};
