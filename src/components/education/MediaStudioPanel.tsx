import React, {useEffect, useState} from 'react';
import {CheckCircle2, Image as ImageIcon, Shuffle, Trash2, Upload} from 'lucide-react';
import type {MediaArtStyle, MediaAssetRecord, MediaCharacterProfile} from '../../types/education';
import {educationStore} from '../../services/educationStore';

const STYLE_LABELS: Record<MediaArtStyle, string> = {
  realistic_photography: 'Realistic Photography',
  '3d_cartoon': '3D Cartoon',
  '2d_illustration': '2D Illustration',
};

export const MediaStudioPanel: React.FC = () => {
  const [style, setStyle] = useState<MediaArtStyle>('2d_illustration');
  const [characters, setCharacters] = useState<MediaCharacterProfile[]>([]);
  const [assets, setAssets] = useState<MediaAssetRecord[]>([]);
  const [shuffleItems, setShuffleItems] = useState<Array<{id: string; label: string; isCorrect: boolean}>>([
    {id: 'pic-id-alpha', label: 'Hình 1 (Đáp án đúng gắn ID pic-id-alpha)', isCorrect: true},
    {id: 'pic-id-beta', label: 'Hình 2 (Phương án nhiễu)', isCorrect: false},
    {id: 'pic-id-gamma', label: 'Hình 3 (Phương án nhiễu)', isCorrect: false},
  ]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const [c, a] = await Promise.all([
      educationStore.listCharacters(),
      educationStore.listMediaAssets(),
    ]);
    setCharacters(c);
    setAssets(a);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleUploadImage = async (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      await educationStore.saveMediaAsset({
        id: `img-${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        style,
        characterIds: [],
        dataUrl,
        mimeType: file.type || 'image/png',
        approvedByTeacher: false,
        source: 'teacher_upload',
        createdAtMs: Date.now(),
      });
      await load();
      setNotice(`Đã lưu ảnh "${file.name}" vào cache offline (chờ giáo viên duyệt).`);
      setTimeout(() => setNotice(null), 3000);
    };
    reader.readAsDataURL(file);
  };

  const shuffleById = () => {
    const next = [...shuffleItems];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setShuffleItems(next);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <ImageIcon className="w-6 h-6 text-[#2563EB]" />
              Media Studio &amp; Thư viện 9 nhân vật gốc
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Chọn phong cách trước khi sử dụng, duyệt ảnh trước khi công bố đề và lưu cache offline. Không giả lập tạo ảnh AI khi chưa kết nối dịch vụ.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold cursor-pointer hover:bg-blue-700">
            <Upload className="w-4 h-4" />
            Tải ảnh cục bộ lên
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleUploadImage(e.target.files?.[0] || null)}
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {(Object.keys(STYLE_LABELS) as MediaArtStyle[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStyle(st)}
              className={`px-4 py-2 rounded-xl text-[14px] font-bold border ${
                style === st
                  ? 'bg-blue-50 text-[#1D4ED8] border-blue-400'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {STYLE_LABELS[st]}
            </button>
          ))}
        </div>

        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-[14px] text-emerald-900">
            {notice}
          </div>
        )}
      </div>

      {/* 9 Original Characters */}
      <div className="space-y-3">
        <h3 className="text-lg font-bold text-[#0F172A]">
          Thư viện nhân vật gốc nhất quán ({characters.length} nhân vật — sẵn sàng offline)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {characters.map((ch) => (
            <div key={ch.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex gap-3.5 shadow-xs">
              <img
                src={ch.referenceDataUrl}
                alt={ch.name}
                className="w-20 h-20 rounded-xl border border-slate-200 shrink-0 object-cover"
              />
              <div className="text-[13.5px] space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#0F172A] text-[15px]">{ch.name}</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                    {ch.characterCode}
                  </span>
                </div>
                <div className="text-blue-700 font-semibold">{ch.ageGroup}</div>
                <div className="text-slate-600 line-clamp-1">{ch.hair}</div>
                <div className="text-slate-600 line-clamp-1">{ch.outfit}</div>
                <div className="text-slate-500 text-[12px]">{ch.traits}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Answer-ID-safe shuffle demo */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-[#0F172A]">Xáo trộn tranh giữ nguyên đáp án bằng ID ổn định</h3>
            <p className="text-[14px] text-slate-600">
              Khi đảo vị trí A/B/C, đáp án đúng luôn gắn với mã ID ổn định thay vì vị trí cố định.
            </p>
          </div>
          <button
            type="button"
            onClick={shuffleById}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 text-[14px] font-semibold hover:bg-slate-100"
          >
            <Shuffle className="w-4 h-4 text-blue-600" />
            Xáo trộn vị trí A/B/C
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {shuffleItems.map((it, idx) => (
            <div
              key={it.id}
              className={`rounded-xl border p-3.5 text-[14px] ${
                it.isCorrect ? 'border-emerald-300 bg-emerald-50/70' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="font-bold text-[#0F172A]">
                Vị trí {['A', 'B', 'C'][idx]} · <span className="font-mono text-[12px] text-slate-500">{it.id}</span>
              </div>
              <div className="text-slate-700 mt-1">{it.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Cached Teacher Images with Approval Gate */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-lg font-bold text-[#0F172A]">Kho ảnh đã lưu cache ({assets.length})</h3>
        {assets.length === 0 ? (
          <p className="text-[14px] text-slate-600">
            Chưa có ảnh giáo viên tải lên. Sử dụng nút &quot;Tải ảnh cục bộ lên&quot; để lưu ảnh offline và duyệt trước khi gắn vào đề.
          </p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {assets.map((asset) => (
              <div key={asset.id} className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                <img src={asset.dataUrl} alt={asset.title} className="w-full h-36 object-cover" />
                <div className="p-2.5 space-y-2 text-[13px]">
                  <div className="font-semibold text-slate-800 truncate">{asset.title}</div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await educationStore.saveMediaAsset({
                          ...asset,
                          approvedByTeacher: !asset.approvedByTeacher,
                        });
                        await load();
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-semibold ${
                        asset.approvedByTeacher
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {asset.approvedByTeacher ? 'Đã duyệt' : 'Chờ duyệt'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await educationStore.deleteMediaAsset(asset.id);
                        await load();
                      }}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
