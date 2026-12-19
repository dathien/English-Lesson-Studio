import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  Download,
  Headphones,
  Mic,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type {
  AudioSegmentRecord,
  ListeningCueType,
  ListeningProjectRecord,
  ListeningToolId,
} from '../../types/education';
import {
  concatAudioBlobsToWav,
  simpleScriptHash,
  triggerAudioDownload,
} from '../../services/audioEncoder';
import {educationStore} from '../../services/educationStore';

const LISTENING_12_TOOLS: Array<{id: ListeningToolId; label: string}> = [
  {id: 'exercises', label: 'Exercises'},
  {id: 'script_editor', label: 'Script Editor'},
  {id: 'voices_audio', label: 'Voices & Audio'},
  {id: 'shadowing', label: 'Shadowing'},
  {id: 'role_play', label: 'Role-play'},
  {id: 'phrase_finder', label: 'Phrase Finder'},
  {id: 'sound_lab', label: 'Sound Lab'},
  {id: 'ipa_chart', label: 'IPA Chart'},
  {id: 'story_video', label: 'Story Video'},
  {id: 'media_tools', label: 'Media Tools'},
  {id: 'listening_online', label: 'Listening Online'},
  {id: 'example_dictionary', label: 'Example Dictionary'},
];

const CUE_LABELS: Record<ListeningCueType, string> = {
  introduction: 'Introduction',
  instructions: 'Instructions',
  example: 'Example (Q0)',
  question_number: 'Question number',
  listening_passage: 'Listening passage',
  now_listen_again: 'Now listen again',
  answering_time: 'Answering time',
  end_of_test: 'End of the test',
};

const IPA_QUICK_ROWS = [
  {group: 'Nguyên âm đơn (Monophthongs)', symbols: ['/iː/ see', '/ɪ/ sit', '/ʊ/ book', '/uː/ food', '/e/ bed', '/ə/ about', '/ɜː/ bird', '/ɔː/ door', '/æ/ cat', '/ʌ/ cup', '/ɑː/ car', '/ɒ/ hot']},
  {group: 'Nguyên âm đôi (Diphthongs)', symbols: ['/ɪə/ near', '/eɪ/ day', '/ʊə/ tour', '/ɔɪ/ boy', '/əʊ/ go', '/eə/ hair', '/aɪ/ my', '/aʊ/ now']},
  {group: 'Phụ âm tiêu biểu', symbols: ['/θ/ think', '/ð/ this', '/ʃ/ she', '/ʒ/ measure', '/tʃ/ chair', '/dʒ/ job', '/ŋ/ sing', '/j/ yes']},
];

export const ListeningStudioPanel: React.FC = () => {
  const [tool, setTool] = useState<ListeningToolId>('script_editor');
  const [project, setProject] = useState<ListeningProjectRecord>(() => {
    const now = Date.now();
    const t1 = 'Part 1. Listen and choose the correct answer. There is one example.';
    const t2 = 'Now look at question 1. Lan goes to school by bicycle every morning.';
    const t3 = 'Now listen again.';
    return {
      id: `lst-${now}`,
      title: 'Bài nghe mẫu — Lớp 10 (Cần thẩm định script)',
      grade: 10,
      sourceMode: 'custom_script',
      listenCount: 2,
      includeExampleZero: true,
      sampleRateHz: 22050,
      linkedQuestionIds: [],
      createdAtMs: now,
      updatedAtMs: now,
      segments: [
        {
          id: 'seg-1',
          projectId: `lst-${now}`,
          order: 0,
          taskLabel: 'Task 1',
          cueType: 'instructions',
          speaker: 'Narrator',
          accent: 'en-GB',
          voiceGender: 'female',
          speed: 0.95,
          pauseAfterMs: 800,
          text: t1,
          scriptHash: simpleScriptHash(t1),
          sourceKind: 'none',
          updatedAtMs: now,
        },
        {
          id: 'seg-2',
          projectId: `lst-${now}`,
          order: 1,
          taskLabel: 'Task 1',
          cueType: 'listening_passage',
          speaker: 'Speaker A',
          accent: 'en-GB',
          voiceGender: 'male',
          speed: 0.95,
          pauseAfterMs: 1000,
          text: t2,
          scriptHash: simpleScriptHash(t2),
          sourceKind: 'none',
          updatedAtMs: now,
        },
        {
          id: 'seg-3',
          projectId: `lst-${now}`,
          order: 2,
          taskLabel: 'Task 1',
          cueType: 'now_listen_again',
          speaker: 'Narrator',
          accent: 'en-GB',
          voiceGender: 'female',
          speed: 0.95,
          pauseAfterMs: 700,
          text: t3,
          scriptHash: simpleScriptHash(t3),
          sourceKind: 'none',
          updatedAtMs: now,
        },
      ],
    };
  });

  const [savedProjects, setSavedProjects] = useState<ListeningProjectRecord[]>([]);
  const [recordingSegId, setRecordingSegId] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [phraseQuery, setPhraseQuery] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    void educationStore.listListeningProjects().then(setSavedProjects);
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const outOfSyncCount = project.segments.filter(
    (s) => s.audioBlobId && s.audioScriptHash !== s.scriptHash,
  ).length;

  const speakWebSpeech = (seg: AudioSegmentRecord) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setStatusMsg('Trình duyệt không hỗ trợ Web Speech API. Vui lòng ghi âm hoặc tải tệp audio thật.');
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(seg.text);
    u.lang = seg.accent;
    u.rate = seg.speed;
    window.speechSynthesis.speak(u);
  };

  const speakAllSequence = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    project.segments.forEach((seg) => {
      const u = new SpeechSynthesisUtterance(seg.text);
      u.lang = seg.accent;
      u.rate = seg.speed;
      window.speechSynthesis.speak(u);
    });
  };

  const updateSegment = (segId: string, patch: Partial<AudioSegmentRecord>) => {
    setProject((prev) => ({
      ...prev,
      segments: prev.segments.map((s) => {
        if (s.id !== segId) return s;
        const nextText = patch.text !== undefined ? patch.text : s.text;
        return {
          ...s,
          ...patch,
          text: nextText,
          scriptHash: simpleScriptHash(nextText),
          updatedAtMs: Date.now(),
        };
      }),
    }));
  };

  const addSegment = () => {
    const now = Date.now();
    const text = 'New listening line.';
    setProject((prev) => ({
      ...prev,
      segments: [
        ...prev.segments,
        {
          id: `seg-${now}`,
          projectId: prev.id,
          order: prev.segments.length,
          taskLabel: 'Task 1',
          cueType: 'listening_passage',
          speaker: 'Speaker',
          accent: 'en-GB',
          voiceGender: 'female',
          speed: 0.95,
          pauseAfterMs: 700,
          text,
          scriptHash: simpleScriptHash(text),
          sourceKind: 'none',
          updatedAtMs: now,
        },
      ],
    }));
  };

  const startRecord = async (seg: AudioSegmentRecord) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      recorderRef.current = mr;
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        const blob = new Blob(chunksRef.current, {type: mr.mimeType || 'audio/webm'});
        const blobId = `segblob-${seg.id}-${Date.now()}`;
        await educationStore.saveAudioSegmentBlob(blobId, blob);
        updateSegment(seg.id, {
          audioBlobId: blobId,
          audioScriptHash: seg.scriptHash,
          sourceKind: 'recorded',
        });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecordingSegId(null);
        setStatusMsg(`Đã lưu bản ghi âm thật cho đoạn "${seg.speaker}".`);
      };
      mr.start();
      setRecordingSegId(seg.id);
      setStatusMsg('Đang ghi âm từ microphone — nhấn Dừng để lưu.');
    } catch {
      setStatusMsg('Không thể mở microphone. Vui lòng cấp quyền hoặc tải tệp audio từ máy.');
    }
  };

  const stopRecord = () => {
    recorderRef.current?.stop();
  };

  const handleUploadSegmentAudio = async (seg: AudioSegmentRecord, file: File | null) => {
    if (!file) return;
    const blobId = `segup-${seg.id}-${Date.now()}`;
    await educationStore.saveAudioSegmentBlob(blobId, file);
    updateSegment(seg.id, {
      audioBlobId: blobId,
      audioScriptHash: seg.scriptHash,
      sourceKind: 'uploaded',
    });
    setStatusMsg(`Đã gắn tệp audio thật "${file.name}" cho đoạn "${seg.speaker}".`);
  };

  const playSavedSegmentBlob = async (seg: AudioSegmentRecord) => {
    if (!seg.audioBlobId) return;
    const rec = await educationStore.getAudioSegmentBlob(seg.audioBlobId);
    if (!rec) return;
    const url = URL.createObjectURL(rec.blob);
    const audio = new Audio(url);
    audio.onended = () => URL.revokeObjectURL(url);
    void audio.play();
  };

  const handleExportFullWav = async () => {
    setExporting(true);
    setStatusMsg(null);
    try {
      const items: Array<{blob: Blob; pauseAfterMs: number}> = [];
      for (const seg of project.segments) {
        if (seg.audioBlobId) {
          const rec = await educationStore.getAudioSegmentBlob(seg.audioBlobId);
          if (rec) items.push({blob: rec.blob, pauseAfterMs: seg.pauseAfterMs});
        }
      }
      if (items.length === 0) {
        setStatusMsg(
          'Chưa có đoạn audio thật (ghi âm hoặc tải tệp). Hệ thống KHÔNG giả lập xuất WAV/MP3 từ Web Speech API.',
        );
        return;
      }
      const {wavBlob, durationSec} = await concatAudioBlobsToWav(items, project.sampleRateHz);
      triggerAudioDownload(wavBlob, `ELS_Listening_${project.sampleRateHz}Hz.wav`);
      setStatusMsg(`Đã ghép và xuất tệp WAV PCM thật (${durationSec}s · ${project.sampleRateHz} Hz · 16-bit).`);
    } catch (err) {
      setStatusMsg(`Lỗi xuất WAV: ${err instanceof Error ? err.message : 'Không xác định'}`);
    } finally {
      setExporting(false);
    }
  };

  const handleSaveProject = async () => {
    await educationStore.saveListeningProject(project);
    setSavedProjects(await educationStore.listListeningProjects());
    setStatusMsg('Đã lưu dự án Listening Studio vào bộ nhớ cục bộ.');
  };

  const phraseMatches = project.segments.filter(
    (s) => !phraseQuery.trim() || s.text.toLowerCase().includes(phraseQuery.trim().toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <Headphones className="w-6 h-6 text-[#2563EB]" />
              Listening Studio (12 công cụ) &amp; Audio Engine
            </h2>
            <p className="text-[15px] text-slate-600 mt-1">
              Phát trực tiếp bằng Web Speech API hoặc ghi âm / tải tệp audio thật để ghép và xuất <strong>WAV PCM 16-bit thực tế</strong>. Không giả lập MP3/WAV từ Web Speech API.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={speakAllSequence}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-50 text-cyan-800 border border-cyan-200 text-[14px] font-semibold"
            >
              <Play className="w-4 h-4" />
              Nghe trực tiếp toàn bài
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportFullWav()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] text-white text-[14px] font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Đang ghép WAV...' : 'Xuất WAV PCM thật'}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveProject()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] text-white text-[14px] font-semibold"
            >
              <Save className="w-4 h-4" />
              Lưu
            </button>
          </div>
        </div>

        {/* 12 Internal Listening Tools Strip */}
        <div className="flex overflow-x-auto gap-1.5 pb-1">
          {LISTENING_12_TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTool(t.id)}
              className={`px-3 py-1.5 rounded-lg text-[13.5px] font-semibold whitespace-nowrap border shrink-0 transition-colors ${
                tool === t.id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {outOfSyncCount > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-[14px] text-amber-900 flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Cảnh báo đồng bộ: Có {outOfSyncCount} đoạn audio cũ không còn khớp với script vừa chỉnh sửa. Vui lòng ghi âm/tải lại audio mới trước khi sử dụng.
          </div>
        )}

        {statusMsg && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-[14px] text-blue-900">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Main Tool Workspace */}
      {tool === 'ipa_chart' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-lg font-bold text-[#0F172A]">Bảng phiên âm quốc tế IPA (chạm để nghe mẫu)</h3>
          {IPA_QUICK_ROWS.map((row) => (
            <div key={row.group} className="space-y-2">
              <div className="text-[14px] font-bold text-slate-700">{row.group}</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                {row.symbols.map((sym) => {
                  const word = sym.split(' ').slice(1).join(' ');
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => {
                        if ('speechSynthesis' in window) {
                          const u = new SpeechSynthesisUtterance(word);
                          u.lang = 'en-GB';
                          u.rate = 0.85;
                          window.speechSynthesis.speak(u);
                        }
                      }}
                      className="rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 hover:bg-blue-50 px-3 py-2 text-[15px] font-semibold text-slate-800"
                    >
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : tool === 'phrase_finder' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <input
            value={phraseQuery}
            onChange={(e) => setPhraseQuery(e.target.value)}
            placeholder="Tìm từ hoặc cụm từ trong script nghe..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[15px]"
          />
          <div className="space-y-2">
            {phraseMatches.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
                <div className="text-[15px] text-slate-800">
                  <strong>{s.speaker} ({CUE_LABELS[s.cueType]}):</strong> {s.text}
                </div>
                <button
                  type="button"
                  onClick={() => speakWebSpeech(s)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-[13px] font-semibold shrink-0"
                >
                  Nghe
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Audio config strip */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              value={project.title}
              onChange={(e) => setProject({...project, title: e.target.value})}
              className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-[15px] font-semibold"
              placeholder="Tên bài nghe..."
            />
            <select
              value={project.sampleRateHz}
              onChange={(e) => setProject({...project, sampleRateHz: Number(e.target.value) as 16000 | 22050 | 44100})}
              className="rounded-xl border border-slate-300 px-3 py-2 text-[14px]"
            >
              <option value={16000}>16 kHz (Giọng nói nhẹ)</option>
              <option value={22050}>22.05 kHz (Chuẩn học liệu)</option>
              <option value={44100}>44.1 kHz (Không làm tăng chất lượng nguồn gốc)</option>
            </select>
            <select
              value={project.listenCount}
              onChange={(e) => setProject({...project, listenCount: Number(e.target.value) as 1 | 2 | 3})}
              className="rounded-xl border border-slate-300 px-3 py-2 text-[14px]"
            >
              <option value={1}>Nghe 1 lượt</option>
              <option value={2}>Nghe 2 lượt</option>
              <option value={3}>Nghe 3 lượt</option>
            </select>
          </div>

          {/* Segments Editor */}
          <div className="space-y-3">
            {project.segments.map((seg) => {
              const outOfSync = Boolean(seg.audioBlobId && seg.audioScriptHash !== seg.scriptHash);
              return (
                <div
                  key={seg.id}
                  className={`rounded-2xl border p-4 bg-white space-y-3 ${
                    outOfSync ? 'border-amber-400 bg-amber-50/30' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={seg.cueType}
                      onChange={(e) => updateSegment(seg.id, {cueType: e.target.value as ListeningCueType})}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[13px] font-semibold"
                    >
                      {Object.entries(CUE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <input
                      value={seg.speaker}
                      onChange={(e) => updateSegment(seg.id, {speaker: e.target.value})}
                      className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[13px]"
                      placeholder="Vai nói"
                    />
                    <select
                      value={seg.accent}
                      onChange={(e) => updateSegment(seg.id, {accent: e.target.value as 'en-GB' | 'en-US'})}
                      className="rounded-lg border border-slate-200 px-2 py-1.5 text-[13px]"
                    >
                      <option value="en-GB">Anh–Anh (en-GB)</option>
                      <option value="en-US">Anh–Mỹ (en-US)</option>
                    </select>
                    <span className="text-[13px] text-slate-600 ml-auto">
                      Nghỉ sau:
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={seg.pauseAfterMs}
                        onChange={(e) => updateSegment(seg.id, {pauseAfterMs: Math.max(0, Number(e.target.value) || 0)})}
                        className="w-16 mx-1 rounded-lg border border-slate-200 px-1.5 py-1 text-center"
                      />
                      ms
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setProject((prev) => ({
                          ...prev,
                          segments: prev.segments.filter((x) => x.id !== seg.id),
                        }))
                      }
                      className="text-slate-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <textarea
                    rows={2}
                    value={seg.text}
                    onChange={(e) => updateSegment(seg.id, {text: e.target.value})}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[15px]"
                  />

                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <button
                      type="button"
                      onClick={() => speakWebSpeech(seg)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-50 text-cyan-800 border border-cyan-200 font-semibold"
                    >
                      <Volume2 className="w-4 h-4" />
                      Nghe thử (Web Speech)
                    </button>

                    {recordingSegId === seg.id ? (
                      <button
                        type="button"
                        onClick={stopRecord}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                      >
                        <Square className="w-3.5 h-3.5" />
                        Dừng ghi âm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void startRecord(seg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold hover:bg-slate-50"
                      >
                        <Mic className="w-4 h-4 text-rose-600" />
                        Ghi âm đoạn này
                      </button>
                    )}

                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold cursor-pointer hover:bg-slate-50">
                      <Upload className="w-4 h-4 text-blue-600" />
                      Tải audio lên
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => void handleUploadSegmentAudio(seg, e.target.files?.[0] || null)}
                      />
                    </label>

                    {seg.audioBlobId && (
                      <button
                        type="button"
                        onClick={() => void playSavedSegmentBlob(seg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Phát audio thật ({seg.sourceKind})
                      </button>
                    )}

                    {outOfSync && (
                      <span className="text-amber-800 font-semibold">⚠ Script đã đổi — cần cập nhật audio</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={addSegment}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-dashed border-blue-400 bg-blue-50/40 text-blue-800 text-[15px] font-semibold hover:bg-blue-50"
          >
            <Plus className="w-4 h-4" />
            Thêm đoạn / lời dẫn
          </button>

          {savedProjects.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-[13px] font-bold text-slate-600 mb-2">Dự án bài nghe đã lưu:</div>
              <div className="flex flex-wrap gap-2">
                {savedProjects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProject(structuredClone(p))}
                    className="px-3 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[13px] hover:border-blue-400"
                  >
                    {p.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
