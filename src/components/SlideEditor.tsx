import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Mic,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  Play,
  Plus,
  Printer,
  Redo2,
  Save,
  Send,
  Trash2,
  Underline,
  Undo2,
  Video,
  Volume2,
} from 'lucide-react';
import type {
  ActivityType,
  Grade,
  LessonProject,
  QuestionItem,
  QuestionType,
  SkillCategory,
  Slide,
  SlideThemeId,
  VocabCardItem,
} from '../types/lesson';
import {
  ACTIVITY_LABELS,
  DEFAULT_SPEAKING_RUBRIC,
  DEFAULT_WRITING_RUBRIC,
  getEducationLevelFromGrade,
  SKILL_LABELS,
  SKILL_SHORT_LABELS,
} from '../types/lesson';
import {
  exportLessonToPowerPoint,
  exportLessonToWord,
  printLessonAsPDF,
} from '../services/exporters';
import {exportLessonAsScormZip} from '../services/scormExporter';
import {TransformationFieldsEditor} from './editor/TransformationFieldsEditor';
import {inferTransformationMeta} from '../services/sentenceTransformationEngine';
import {exportLessonAsJson} from '../services/storage';
import {
  deleteListItemById,
  isSlideDragEvent,
  readSlideDragId,
  writeSlideDragData,
} from '../utils/dragToTrash';
import {RenderFormattedText} from '../utils/richText';
import {ListeningWidget} from './interactive/ListeningWidget';
import {RichTextEditor} from './editor/RichTextEditor';
import {CompactAnswerEditor} from './editor/CompactAnswerEditor';
import {EnglishIPAPicker} from './editor/EnglishIPAPicker';
import {
  joinParagraphsToRichHtml,
  splitRichHtmlToParagraphs,
} from '../services/documentExportAdapter';

interface SlideEditorProps {
  lesson: LessonProject;
  onSave: (updated: LessonProject) => Promise<void>;
  onPresent: (lesson: LessonProject, startIndex: number) => void;
  onAssignLesson?: (lesson: LessonProject) => void;
  onBack: () => void;
}

type InspectorTab = 'slide' | 'passage' | 'questions' | 'audio' | 'vocab' | 'speaking' | 'writing' | 'media';

function createTemplateSlide(type: SkillCategory, order: number): Slide {
  const id = `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (type === 'listening') {
    return {
      id,
      order,
      title: 'Listening Comprehension Activity',
      skill: 'listening',
      activityType: 'listening_mcq',
      instruction: 'Listen to the recording and choose the best answer.',
      audio: {
        sourceMode: 'builtin',
        voiceAccent: 'en-GB',
        isSynthesized: true,
        skillObjective: '',
        transcript: '',
        showTranscriptDefault: false,
        timestamps: [],
      },
      questions: [
        {
          id: `q-${Date.now()}`,
          number: 1,
          type: 'mcq',
          prompt: 'What is the main topic of the conversation?',
          options: [
            {id: 'a', label: 'A', text: 'Option A'},
            {id: 'b', label: 'B', text: 'Option B'},
            {id: 'c', label: 'C', text: 'Option C'},
            {id: 'd', label: 'D', text: 'Option D'},
          ],
          correctAnswer: 'A',
          explanation: '',
        },
      ],
    };
  }
  if (type === 'speaking') {
    return {
      id,
      order,
      title: 'Speaking Practice & Rubric',
      skill: 'speaking',
      activityType: 'speaking_discussion',
      instruction: 'Work in pairs and record your 1-minute response.',
      speakingTask: {
        prompt: 'Discuss your opinion on the lesson topic and provide two supporting reasons.',
        cues: ['State your opinion clearly', 'Give two specific examples', 'Conclude concisely'],
        ipaFocus: [{text: 'communication', ipa: '/kəˌmjuː.nɪˈkeɪ.ʃən/', note: 'Nhấn âm tiết 4'}],
        rubricCriteria: DEFAULT_SPEAKING_RUBRIC,
      },
    };
  }
  if (type === 'reading') {
    return {
      id,
      order,
      title: 'Reading Comprehension',
      skill: 'reading',
      activityType: 'reading_mcq',
      instruction: 'Read the passage on the left and answer the questions on the right.',
      passage: {
        title: 'Reading Passage Title',
        paragraphs: ['Nhập đoạn văn đọc hiểu gốc tại đây. Hệ thống giữ nguyên cấu trúc đoạn văn.'],
      },
      questions: [
        {
          id: `q-${Date.now()}`,
          number: 1,
          type: 'mcq',
          prompt: 'According to the passage, which statement is TRUE?',
          options: [
            {id: 'a', label: 'A', text: 'Option A'},
            {id: 'b', label: 'B', text: 'Option B'},
            {id: 'c', label: 'C', text: 'Option C'},
            {id: 'd', label: 'D', text: 'Option D'},
          ],
          correctAnswer: 'A',
          explanation: '',
        },
      ],
    };
  }
  if (type === 'writing') {
    return {
      id,
      order,
      title: 'Writing Practice',
      skill: 'writing',
      activityType: 'writing_paragraph',
      instruction: 'Write a coherent paragraph following the suggested outline.',
      writingTask: {
        prompt: 'Write a paragraph (120–150 words) on the topic of this unit.',
        minWords: 120,
        maxWords: 150,
        outlineHints: ['Topic sentence', 'Supporting idea 1 + example', 'Supporting idea 2 + example', 'Concluding sentence'],
        usefulExpressions: ['In my opinion,', 'Firstly,', 'In addition,', 'In conclusion,'],
        rubricCriteria: DEFAULT_WRITING_RUBRIC,
      },
    };
  }
  if (type === 'vocabulary') {
    return {
      id,
      order,
      title: 'Vocabulary Flashcards',
      skill: 'vocabulary',
      activityType: 'vocab_flashcards',
      instruction: 'Click each card to review IPA, meaning, and collocations.',
      vocabItems: [
        {
          id: `vc-${Date.now()}`,
          word: 'sustainable',
          ipa: '/səˈsteɪ.nə.bəl/',
          partOfSpeech: 'adj',
          meaningVi: 'bền vững',
          example: 'We should promote sustainable energy sources.',
          collocations: ['sustainable development'],
        },
      ],
    };
  }
  if (type === 'pronunciation') {
    return {
      id,
      order,
      title: 'Pronunciation & IPA Focus',
      skill: 'pronunciation',
      activityType: 'pron_vowels_consonants',
      instruction: 'Choose the word whose underlined part differs from the other three.',
      questions: [
        {
          id: `q-${Date.now()}`,
          number: 1,
          type: 'pronunciation_underlined',
          prompt: 'Choose the word whose underlined part is pronounced differently:',
          options: [
            {id: 'a', label: 'A', text: 'work<u>ed</u>', ipa: '/wɜːkt/'},
            {id: 'b', label: 'B', text: 'watch<u>ed</u>', ipa: '/wɒtʃt/'},
            {id: 'c', label: 'C', text: 'stopp<u>ed</u>', ipa: '/stɒpt/'},
            {id: 'd', label: 'D', text: 'play<u>ed</u>', ipa: '/pleɪd/'},
          ],
          correctAnswer: 'D',
          explanation: 'A, B, C đọc là /t/; D đọc là /d/.',
        },
      ],
    };
  }
  return {
    id,
    order,
    title: 'Grammar & Practice',
    skill: type,
    activityType: 'grammar_mcq',
    instruction: 'Choose the best answer to complete each sentence.',
    questions: [
      {
        id: `q-${Date.now()}`,
        number: 1,
        type: 'mcq',
        prompt: 'Complete the sentence with the correct grammatical structure.',
        options: [
          {id: 'a', label: 'A', text: 'Option A'},
          {id: 'b', label: 'B', text: 'Option B'},
          {id: 'c', label: 'C', text: 'Option C'},
          {id: 'd', label: 'D', text: 'Option D'},
        ],
        correctAnswer: 'A',
        explanation: '',
      },
    ],
  };
}

export const SlideEditor: React.FC<SlideEditorProps> = ({
  lesson: initialLesson,
  onSave,
  onPresent,
  onAssignLesson,
  onBack,
}) => {
  const [draft, setDraft] = useState<LessonProject>(() => structuredClone(initialLesson));
  const [history, setHistory] = useState<LessonProject[]>([]);
  const [future, setFuture] = useState<LessonProject[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('slide');
  const [draggingSlideId, setDraggingSlideId] = useState<string | null>(null);
  const [dragOverSlideId, setDragOverSlideId] = useState<string | null>(null);
  const [isTrashOver, setIsTrashOver] = useState(false);
  const [isToolbarTrashOver, setIsToolbarTrashOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusCanUndo, setStatusCanUndo] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [openIpaTarget, setOpenIpaTarget] = useState<string | null>(null);

  const draggingSlideIdRef = useRef<string | null>(null);
  const trashDepthRef = useRef(0);
  const toolbarTrashDepthRef = useRef(0);
  const lastDropDeleteRef = useRef<{id: string; ts: number}>({id: '', ts: 0});
  const statusTimerRef = useRef<number | null>(null);
  const draftRef = useRef(draft);
  const selectedIdxRef = useRef(selectedIdx);

  draftRef.current = draft;
  selectedIdxRef.current = selectedIdx;

  const activeSlide = draft.slides[selectedIdx] || draft.slides[0];

  const showTransientStatus = useCallback((msg: string, canUndo = false) => {
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
    }
    setStatusMessage(msg);
    setStatusCanUndo(canUndo);
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      setStatusCanUndo(false);
      statusTimerRef.current = null;
    }, 4500);
  }, []);

  const resetSlideDragState = useCallback(() => {
    draggingSlideIdRef.current = null;
    trashDepthRef.current = 0;
    toolbarTrashDepthRef.current = 0;
    setDraggingSlideId(null);
    setDragOverSlideId(null);
    setIsTrashOver(false);
    setIsToolbarTrashOver(false);
  }, []);

  useEffect(() => {
    const handleReset = () => resetSlideDragState();
    window.addEventListener('dragend', handleReset);
    window.addEventListener('blur', handleReset);
    return () => {
      window.removeEventListener('dragend', handleReset);
      window.removeEventListener('blur', handleReset);
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, [resetSlideDragState]);

  const commitChange = (updater: (prev: LessonProject) => LessonProject) => {
    setDraft((prev) => {
      const next = updater(structuredClone(prev));
      setHistory((h) => [...h.slice(-24), prev]);
      setFuture([]);
      return next;
    });
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [draft, ...f]);
    setDraft(previous);
    setSelectedIdx((idx) => Math.min(idx, Math.max(0, previous.slides.length - 1)));
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, draft]);
    setDraft(next);
    setSelectedIdx((idx) => Math.min(idx, Math.max(0, next.slides.length - 1)));
  };

  const updateCurrentSlide = (patch: Partial<Slide>) => {
    if (!activeSlide) return;
    commitChange((prev) => {
      prev.slides[selectedIdx] = {...prev.slides[selectedIdx], ...patch};
      return prev;
    });
  };

  const handleAddSlide = (skill: SkillCategory) => {
    const newSlide = createTemplateSlide(skill, draft.slides.length);
    commitChange((prev) => {
      prev.slides.push(newSlide);
      return prev;
    });
    setSelectedIdx(draft.slides.length);
    setShowAddMenu(false);
    if (skill === 'reading') setInspectorTab('passage');
    else if (skill === 'listening') setInspectorTab('audio');
    else if (skill === 'speaking') setInspectorTab('speaking');
    else if (skill === 'writing') setInspectorTab('writing');
    else if (skill === 'vocabulary') setInspectorTab('vocab');
    else setInspectorTab('questions');
  };

  const handleDuplicateSlide = (idx: number) => {
    commitChange((prev) => {
      const copy = structuredClone(prev.slides[idx]);
      copy.id = `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      copy.title = `${copy.title} (Bản sao)`;
      prev.slides.splice(idx + 1, 0, copy);
      prev.slides.forEach((s, i) => {
        s.order = i;
      });
      return prev;
    });
    setSelectedIdx(idx + 1);
  };

  const handleDeleteSlideById = useCallback(
    (slideId: string) => {
      const currentDraft = draftRef.current;
      const result = deleteListItemById(
        currentDraft.slides,
        slideId,
        selectedIdxRef.current,
        1,
      );

      if (!result.deleted) {
        if (result.reason === 'min_items_required') {
          showTransientStatus('Bài giảng cần giữ lại ít nhất 1 slide.', false);
        }
        return false;
      }

      const removedTitle = result.removedItem?.title || 'Slide';
      commitChange((prev) => {
        const inner = deleteListItemById(prev.slides, slideId, selectedIdxRef.current, 1);
        if (!inner.deleted) return prev;
        inner.nextItems.forEach((s, i) => {
          s.order = i;
        });
        prev.slides = inner.nextItems;
        return prev;
      });
      setSelectedIdx(result.nextSelectedIndex);
      showTransientStatus(`Đã xóa slide "${removedTitle}".`, true);
      return true;
    },
    [showTransientStatus],
  );

  const handleDeleteSlide = (idx: number) => {
    const target = draft.slides[idx];
    if (!target) return;
    handleDeleteSlideById(target.id);
  };

  const handleTrashDragEnter = (
    e: React.DragEvent<HTMLElement>,
    zone: 'sidebar' | 'toolbar',
  ) => {
    if (!isSlideDragEvent(e.dataTransfer, draggingSlideIdRef.current)) return;
    e.preventDefault();
    e.stopPropagation();
    if (draftRef.current.slides.length <= 1) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    e.dataTransfer.dropEffect = 'move';
    if (zone === 'sidebar') {
      trashDepthRef.current += 1;
      setIsTrashOver(true);
    } else {
      toolbarTrashDepthRef.current += 1;
      setIsToolbarTrashOver(true);
    }
  };

  const handleTrashDragOver = (
    e: React.DragEvent<HTMLElement>,
    zone: 'sidebar' | 'toolbar',
  ) => {
    if (!isSlideDragEvent(e.dataTransfer, draggingSlideIdRef.current)) return;
    e.preventDefault();
    e.stopPropagation();
    if (draftRef.current.slides.length <= 1) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    e.dataTransfer.dropEffect = 'move';
    if (zone === 'sidebar') {
      if (!isTrashOver) setIsTrashOver(true);
    } else {
      if (!isToolbarTrashOver) setIsToolbarTrashOver(true);
    }
  };

  const handleTrashDragLeave = (
    e: React.DragEvent<HTMLElement>,
    zone: 'sidebar' | 'toolbar',
  ) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && e.currentTarget.contains(nextTarget)) return;

    const resetZone = () => {
      if (zone === 'sidebar') {
        trashDepthRef.current = 0;
        setIsTrashOver(false);
      } else {
        toolbarTrashDepthRef.current = 0;
        setIsToolbarTrashOver(false);
      }
    };

    if (nextTarget && !e.currentTarget.contains(nextTarget)) {
      resetZone();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const hasCoords = e.clientX !== 0 || e.clientY !== 0;
    const outsideBox =
      !hasCoords ||
      e.clientX <= rect.left ||
      e.clientX >= rect.right ||
      e.clientY <= rect.top ||
      e.clientY >= rect.bottom;

    const depthRef = zone === 'sidebar' ? trashDepthRef : toolbarTrashDepthRef;
    depthRef.current = Math.max(0, depthRef.current - 1);
    if (outsideBox || depthRef.current === 0) {
      resetZone();
    }
  };

  const handleTrashDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!isSlideDragEvent(e.dataTransfer, draggingSlideIdRef.current)) return;
    e.preventDefault();
    e.stopPropagation();

    const targetSlideId = readSlideDragId(e.dataTransfer, draggingSlideIdRef.current);
    resetSlideDragState();

    if (!targetSlideId) return;

    // Prevent accidental double deletion from rapid duplicate drop events
    const now = Date.now();
    if (
      lastDropDeleteRef.current.id === targetSlideId &&
      now - lastDropDeleteRef.current.ts < 300
    ) {
      return;
    }
    lastDropDeleteRef.current = {id: targetSlideId, ts: now};

    handleDeleteSlideById(targetSlideId);
  };

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= draft.slides.length || from === to) return;
    commitChange((prev) => {
      const [moved] = prev.slides.splice(from, 1);
      prev.slides.splice(to, 0, moved);
      prev.slides.forEach((s, i) => {
        s.order = i;
      });
      return prev;
    });
    setSelectedIdx(to);
  };

  const handleSaveClick = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      showTransientStatus('Đã lưu bài giảng thành công.', false);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSlideImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateCurrentSlide({imageUrl: String(reader.result || ''), imageCaption: file.name});
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSlideVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateCurrentSlide({videoUrl: String(reader.result || '')});
    };
    reader.readAsDataURL(file);
  };

  const addQuestionToSlide = (qType: QuestionType) => {
    const existing = activeSlide.questions || [];
    const nextNum = existing.length > 0 ? Math.max(...existing.map((q) => q.number)) + 1 : 1;
    const base: QuestionItem = {
      id: `q-${Date.now()}`,
      number: nextNum,
      type: qType,
      prompt:
        qType === 'pronunciation_underlined'
          ? 'Choose the word whose underlined part is pronounced differently:'
          : qType === 'word_order'
            ? 'Arrange the words to make a meaningful sentence:'
            : qType === 'matching'
              ? 'Match the items in column A with column B:'
              : `Nội dung câu hỏi số ${nextNum}`,
      correctAnswer: qType === 'mcq' || qType === 'pronunciation_underlined' ? 'A' : qType === 'true_false' ? 'True' : '',
      explanation: '',
    };

    if (qType === 'mcq' || qType === 'pronunciation_underlined' || qType === 'error_correction') {
      base.options = [
        {id: 'a', label: 'A', text: qType === 'pronunciation_underlined' ? 'work<u>ed</u>' : 'Option A'},
        {id: 'b', label: 'B', text: qType === 'pronunciation_underlined' ? 'play<u>ed</u>' : 'Option B'},
        {id: 'c', label: 'C', text: qType === 'pronunciation_underlined' ? 'watch<u>ed</u>' : 'Option C'},
        {id: 'd', label: 'D', text: qType === 'pronunciation_underlined' ? 'stopp<u>ed</u>' : 'Option D'},
      ];
    } else if (qType === 'true_false') {
      base.options = [
        {id: 't', label: 'True', text: 'True'},
        {id: 'f', label: 'False', text: 'False'},
      ];
    } else if (qType === 'matching') {
      base.matchingPairs = [
        {id: 'p1', left: 'Term 1', right: 'Definition 1'},
        {id: 'p2', left: 'Term 2', right: 'Definition 2'},
      ];
      base.correctAnswer = 'Matched all pairs';
    } else if (qType === 'ordering' || qType === 'word_order') {
      base.orderItems = ['Step 1', 'Step 2', 'Step 3'];
      base.correctAnswer = 'Step 1 → Step 2 → Step 3';
    }

    updateCurrentSlide({questions: [...existing, base]});
    setInspectorTab('questions');
  };

  const updateQuestion = (qIdx: number, patch: Partial<QuestionItem>) => {
    const list = structuredClone(activeSlide.questions || []);
    list[qIdx] = {...list[qIdx], ...patch};
    updateCurrentSlide({questions: list});
  };

  const removeQuestion = (qIdx: number) => {
    const list = structuredClone(activeSlide.questions || []);
    list.splice(qIdx, 1);
    updateCurrentSlide({questions: list});
  };

  const addVocabCard = () => {
    const list = structuredClone(activeSlide.vocabItems || []);
    const item: VocabCardItem = {
      id: `vc-${Date.now()}`,
      word: 'new word',
      ipa: '/njuː wɜːd/',
      partOfSpeech: 'n',
      meaningVi: 'nghĩa tiếng Việt',
      example: 'Write an example sentence here.',
      collocations: [],
    };
    list.push(item);
    updateCurrentSlide({vocabItems: list});
    setInspectorTab('vocab');
  };

  const centerColClass =
    leftOpen && rightOpen
      ? 'lg:col-span-5 xl:col-span-6'
      : leftOpen && !rightOpen
        ? 'lg:col-span-9 xl:col-span-10'
        : !leftOpen && rightOpen
          ? 'lg:col-span-8'
          : 'lg:col-span-12';

  return (
    <div className="flex flex-col min-h-[calc(100vh-140px)] bg-[#F8FAFC]">
      {/* Editor Top Command Bar (Single Clean Row, Complete Controls, Collapsible Sidebars) */}
      <div className="border-b border-slate-200 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Quay lại
          </button>

          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            title={leftOpen ? 'Thu gọn danh sách slide' : 'Mở danh sách slide'}
            className="hidden lg:inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-600 hover:text-[#2563EB] hover:border-blue-200"
          >
            {leftOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={draft.title}
            onChange={(e) => commitChange((p) => ({...p, title: e.target.value}))}
            aria-label="Tiêu đề bài giảng"
            className="min-w-[180px] sm:w-64 xl:w-72 rounded-xl border border-transparent hover:border-slate-300 focus:border-[#2563EB] px-2.5 py-1.5 text-[15px] font-bold text-[#0F172A] outline-none"
          />

          <select
            value={draft.grade}
            onChange={(e) => {
              const g = Number(e.target.value) as Grade;
              commitChange((p) => ({
                ...p,
                grade: g,
                educationLevel: getEducationLevelFromGrade(g),
              }));
            }}
            aria-label="Khối lớp"
            className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-sm font-semibold text-[#0F172A]"
          >
            <optgroup label="THPT (Lớp 10–12)">
              <option value={10}>Lớp 10</option>
              <option value={11}>Lớp 11</option>
              <option value={12}>Lớp 12</option>
            </optgroup>
            <optgroup label="THCS (Lớp 6–9)">
              <option value={6}>Lớp 6</option>
              <option value={7}>Lớp 7</option>
              <option value={8}>Lớp 8</option>
              <option value={9}>Lớp 9</option>
            </optgroup>
            <optgroup label="Tiểu học (Lớp 1–5)">
              <option value={1}>Lớp 1</option>
              <option value={2}>Lớp 2</option>
              <option value={3}>Lớp 3</option>
              <option value={4}>Lớp 4</option>
              <option value={5}>Lớp 5</option>
            </optgroup>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Quick Slide Actions: Add, Duplicate, Delete */}
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => {
                setLeftOpen(true);
                setShowAddMenu((v) => !v);
              }}
              title="Thêm slide mới"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm
            </button>
            <button
              type="button"
              onClick={() => handleDuplicateSlide(selectedIdx)}
              title="Nhân bản slide đang chọn"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 border-l border-slate-200 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Nhân bản</span>
            </button>
            <button
              type="button"
              onClick={() => activeSlide && handleDeleteSlideById(activeSlide.id)}
              onDragEnter={(e) => handleTrashDragEnter(e, 'toolbar')}
              onDragOver={(e) => handleTrashDragOver(e, 'toolbar')}
              onDragLeave={(e) => handleTrashDragLeave(e, 'toolbar')}
              onDrop={handleTrashDrop}
              disabled={draft.slides.length <= 1}
              data-testid="toolbar-trash-dropzone"
              data-drag-over={isToolbarTrashOver ? 'true' : 'false'}
              title="Xóa slide đang chọn hoặc kéo slide vào đây để xóa"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border-l transition-colors whitespace-nowrap disabled:opacity-35 ${
                isToolbarTrashOver
                  ? 'bg-rose-600 text-white border-rose-600'
                  : draggingSlideId && draft.slides.length > 1
                    ? 'bg-rose-50 text-rose-700 border-rose-300 ring-2 ring-inset ring-rose-400/60'
                    : 'text-rose-600 hover:bg-rose-50 border-slate-200'
              }`}
            >
              <Trash2
                className={`w-3.5 h-3.5 pointer-events-none transition-transform ${
                  isToolbarTrashOver ? '-rotate-12 scale-110' : ''
                }`}
              />
              <span className="hidden xl:inline pointer-events-none">
                {isToolbarTrashOver ? 'Thả để xóa' : 'Xóa'}
              </span>
            </button>
          </div>

          {/* Undo / Redo */}
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Hoàn tác (Undo)"
              className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-35"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Làm lại (Redo)"
              className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-35 border-l border-slate-200"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSaveClick}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <Save className="w-4 h-4 text-[#10B981]" />
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>

          <button
            type="button"
            onClick={() => setPreviewMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors ${
              previewMode
                ? 'border-[#2563EB] bg-blue-50 text-[#1E40AF]'
                : 'border-slate-300 bg-white text-[#0F172A] hover:bg-slate-50'
            }`}
            title="Xem trước bài trình chiếu"
          >
            {previewMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4 text-[#2563EB]" />}
            Xem trước
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#0891B2]" />
              Xuất file
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl z-30 space-y-0.5 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportLessonToPowerPoint(draft);
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50 font-medium"
                >
                  <FileDown className="w-4 h-4 text-[#2563EB]" />
                  Xuất PowerPoint (.pptx)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportLessonToWord(draft, {includeAnswers: true});
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50 font-medium"
                >
                  <FileDown className="w-4 h-4 text-[#0891B2]" />
                  Xuất Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    printLessonAsPDF(draft, {includeAnswers: true});
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50 font-medium"
                >
                  <Printer className="w-4 h-4 text-slate-600" />
                  Xuất PDF / In bài tập
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void exportLessonAsScormZip(draft, '1.2');
                    showTransientStatus('Đang xuất gói SCORM 1.2 (.zip)...');
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50 font-medium"
                >
                  <Package className="w-4 h-4 text-indigo-600" />
                  Xuất SCORM 1.2 (.zip)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    void exportLessonAsScormZip(draft, '2004');
                    showTransientStatus('Đang xuất gói SCORM 2004 (.zip)...');
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50 font-medium"
                >
                  <Package className="w-4 h-4 text-violet-600" />
                  Xuất SCORM 2004 (.zip)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportLessonAsJson(draft);
                  }}
                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50 font-medium"
                >
                  <Download className="w-4 h-4 text-[#10B981]" />
                  Sao lưu dự án (.ess.json)
                </button>
              </div>
            )}
          </div>

          {onAssignLesson && (
            <button
              type="button"
              onClick={() => onAssignLesson(draft)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              title="Giao bài học này cho lớp"
            >
              <Send className="w-4 h-4" />
              Giao bài
            </button>
          )}

          <button
            type="button"
            onClick={() => onPresent(draft, selectedIdx)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            Trình chiếu
          </button>

          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            title={rightOpen ? 'Thu gọn bảng thuộc tính' : 'Mở bảng thuộc tính'}
            className="hidden lg:inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-600 hover:text-[#2563EB] hover:border-blue-200"
          >
            {rightOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
            {statusMessage}
          </span>
          {statusCanUndo && history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                handleUndo();
                setStatusMessage(null);
                setStatusCanUndo(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Hoàn tác
            </button>
          )}
        </div>
      )}

      {/* 3-Pane Studio Workspace: Left Slides | Center Canvas | Right Object Inspector */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* LEFT PANE: Collapsible Slide List with Drag-and-Drop Reorder */}
        {leftOpen && (
        <aside className="lg:col-span-3 xl:col-span-2 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col max-h-[300px] lg:max-h-[calc(100vh-190px)]">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2 relative">
            <span className="text-sm font-bold text-[#0F172A]">
              Slide ({draft.slides.length})
            </span>
            <button
              type="button"
              onClick={() => setShowAddMenu((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm slide
            </button>

            {showAddMenu && (
              <div className="absolute left-3 right-3 top-12 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-20 grid grid-cols-1 gap-0.5 text-xs">
                {(
                  [
                    'listening',
                    'speaking',
                    'reading',
                    'writing',
                    'vocabulary',
                    'grammar',
                    'pronunciation',
                    'review',
                  ] as SkillCategory[]
                ).map((sk) => (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => handleAddSlide(sk)}
                    className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-sky-50 hover:text-[#0F4C81] font-medium"
                  >
                    + {SKILL_LABELS[sk]}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-2.5 space-y-2">
            {draft.slides.map((s, idx) => {
              const isBeingDragged = draggingSlideId === s.id;
              const isReorderHover = dragOverSlideId === s.id && draggingSlideId !== s.id;
              return (
                <div
                  key={s.id}
                  draggable
                  data-slide-id={s.id}
                  onDragStart={(e) => {
                    e.stopPropagation();
                    draggingSlideIdRef.current = s.id;
                    setDraggingSlideId(s.id);
                    writeSlideDragData(e.dataTransfer, s.id);
                  }}
                  onDragOver={(e) => {
                    if (!isSlideDragEvent(e.dataTransfer, draggingSlideIdRef.current)) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverSlideId !== s.id) {
                      setDragOverSlideId(s.id);
                    }
                  }}
                  onDragLeave={(e) => {
                    const nextTarget = e.relatedTarget as Node | null;
                    if (nextTarget && e.currentTarget.contains(nextTarget)) return;
                    if (dragOverSlideId === s.id) setDragOverSlideId(null);
                  }}
                  onDrop={(e) => {
                    if (!isSlideDragEvent(e.dataTransfer, draggingSlideIdRef.current)) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const sourceId = readSlideDragId(e.dataTransfer, draggingSlideIdRef.current);
                    resetSlideDragState();
                    if (!sourceId || sourceId === s.id) return;
                    const fromIdx = draftRef.current.slides.findIndex((item) => item.id === sourceId);
                    if (fromIdx !== -1 && fromIdx !== idx) {
                      moveSlide(fromIdx, idx);
                    }
                  }}
                  onDragEnd={() => resetSlideDragState()}
                  onClick={() => setSelectedIdx(idx)}
                  className={`rounded-xl border p-2.5 cursor-pointer transition-colors ${
                    isBeingDragged
                      ? 'opacity-55 border-[#2563EB] bg-blue-50/70 ring-2 ring-blue-400/50'
                      : isReorderHover
                        ? 'border-[#2563EB] border-dashed bg-sky-50'
                        : idx === selectedIdx
                          ? 'border-[#0284C7] bg-sky-50/70 ring-1 ring-[#0284C7]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <GripVertical className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 cursor-grab active:cursor-grabbing" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {idx + 1}. {s.title}
                      </div>
                      <div className="text-[15px] text-slate-500 mt-0.5">
                        {SKILL_SHORT_LABELS[s.skill]}
                        {s.questions?.length ? ` · ${s.questions.length} câu` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1 mt-2 pt-1.5 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveSlide(idx, idx - 1);
                      }}
                      disabled={idx === 0}
                      className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      title="Đưa lên"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveSlide(idx, idx + 1);
                      }}
                      disabled={idx === draft.slides.length - 1}
                      className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                      title="Đưa xuống"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDuplicateSlide(idx);
                      }}
                      className="p-1 text-slate-500 hover:text-[#0284C7]"
                      title="Nhân bản slide"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSlideById(s.id);
                      }}
                      disabled={draft.slides.length <= 1}
                      className="p-1 text-slate-500 hover:text-rose-600 disabled:opacity-30"
                      title="Xóa slide"
                      aria-label={`Xóa slide ${s.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Full-Width Drag-to-Trash Drop Target for Slides */}
          <div className="p-2.5 border-t border-slate-200 bg-slate-50/70">
            <div
              role="region"
              aria-label="Thùng rác xóa slide"
              data-testid="slide-trash-dropzone"
              data-drag-active={draggingSlideId ? 'true' : 'false'}
              data-drag-over={isTrashOver ? 'true' : 'false'}
              onDragEnter={(e) => handleTrashDragEnter(e, 'sidebar')}
              onDragOver={(e) => handleTrashDragOver(e, 'sidebar')}
              onDragLeave={(e) => handleTrashDragLeave(e, 'sidebar')}
              onDrop={handleTrashDrop}
              className={`min-h-[60px] w-full rounded-xl border-2 border-dashed px-3 py-2.5 flex items-center justify-center gap-2 text-center transition-colors duration-150 select-none ${
                draft.slides.length <= 1
                  ? 'border-slate-200 bg-slate-100/80 text-slate-400'
                  : isTrashOver
                    ? 'border-rose-600 bg-rose-600 text-white shadow-md shadow-rose-600/20'
                    : draggingSlideId
                      ? 'border-rose-400 bg-rose-50 text-rose-700 ring-2 ring-rose-300/60'
                      : 'border-slate-300 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-600'
              }`}
            >
              <Trash2
                className={`w-4 h-4 shrink-0 pointer-events-none transition-transform duration-150 ${
                  isTrashOver ? '-rotate-12 scale-115' : ''
                }`}
              />
              <span className="text-xs font-semibold pointer-events-none leading-snug">
                {draft.slides.length <= 1
                  ? 'Cần ít nhất 1 slide'
                  : isTrashOver
                    ? 'Thả để xóa'
                    : draggingSlideId
                      ? 'Kéo vào đây để xóa slide'
                      : 'Kéo slide vào thùng rác để xóa'}
              </span>
            </div>
          </div>
        </aside>
        )}

        {/* CENTER PANE: Live Editable Slide Canvas */}
        <main className={`${centerColClass} p-4 sm:p-6 overflow-y-auto studio-scroll max-h-[calc(100vh-190px)]`}>
          {activeSlide && (
            <div className="max-w-4xl mx-auto space-y-4">
              {/* Quick Object Insert Strip (hidden in clean Preview Mode) */}
              {!previewMode && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 font-semibold">Chèn nhanh vào slide:</span>
                <button
                  type="button"
                  onClick={() => addQuestionToSlide('mcq')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Câu trắc nghiệm
                </button>
                <button
                  type="button"
                  onClick={() => addQuestionToSlide('gap_fill')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Điền từ
                </button>
                <button
                  type="button"
                  onClick={() => addQuestionToSlide('pronunciation_underlined')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Phát âm gạch chân
                </button>
                <button
                  type="button"
                  onClick={() => addQuestionToSlide('matching')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Nối cặp
                </button>
                <button
                  type="button"
                  onClick={() => addQuestionToSlide('ordering')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Kéo thả sắp xếp
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!activeSlide.passage) {
                      updateCurrentSlide({
                        passage: {title: 'Reading Passage', paragraphs: ['Nhập nội dung đoạn đọc tại đây...']},
                      });
                    }
                    setInspectorTab('passage');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Bài đọc
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!activeSlide.audio) {
                      updateCurrentSlide({audio: {transcript: '', timestamps: []}});
                    }
                    setInspectorTab('audio');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Âm thanh
                </button>
                <button
                  type="button"
                  onClick={addVocabCard}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#0284C7]"
                >
                  + Flashcard IPA
                </button>
              </div>
              )}

              {/* 16:9 Live Preview Canvas */}
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-5 py-3.5 text-white">
                  <div className="text-xs text-blue-100 mb-1">
                    Slide {selectedIdx + 1} · {SKILL_SHORT_LABELS[activeSlide.skill]} ·{' '}
                    {ACTIVITY_LABELS[activeSlide.activityType]}
                  </div>
                  <input
                    type="text"
                    value={activeSlide.title}
                    onChange={(e) => updateCurrentSlide({title: e.target.value})}
                    className="w-full bg-transparent text-lg font-bold text-white outline-none border-b border-transparent focus:border-sky-300"
                    placeholder="Tiêu đề slide..."
                  />
                </div>

                <div className="p-5 space-y-4">
                  {/* Direct Instruction Edit */}
                  <div onClick={() => setInspectorTab('slide')}>
                    <label className="text-xs font-semibold text-slate-500 block mb-1">
                      Hướng dẫn hoạt động (Instruction)
                    </label>
                    <CompactAnswerEditor
                      value={activeSlide.instruction || ''}
                      onChange={(nextHtml) => updateCurrentSlide({instruction: nextHtml})}
                      placeholder="Nhập hướng dẫn ngắn gọn cho học sinh..."
                      spellCheckLang="en-GB"
                    />
                  </div>

                  {/* Interactive 2D/3D World Embedded Reference Preview */}
                  {activeSlide.interactiveLabRef && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold uppercase tracking-wide text-blue-700">
                          Mô phỏng tương tác 2D/3D đã gắn ({activeSlide.interactiveLabRef.simulationId})
                        </div>
                        <div className="text-[15px] font-bold text-slate-900">
                          {activeSlide.interactiveLabRef.titleEn}
                        </div>
                        <div className="text-sm text-slate-600">
                          {activeSlide.interactiveLabRef.titleVi} · Lớp {activeSlide.interactiveLabRef.grade}
                          {activeSlide.interactiveLabRef.unitNumber
                            ? ` · Unit ${activeSlide.interactiveLabRef.unitNumber}`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPresent(draft, selectedIdx)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                      >
                        <Play className="w-4 h-4" />
                        Chạy mô phỏng khi trình chiếu
                      </button>
                    </div>
                  )}

                  {/* Media Preview */}
                  {activeSlide.imageUrl && (
                    <div
                      onClick={() => setInspectorTab('media')}
                      className="rounded-xl border border-slate-200 p-2 cursor-pointer hover:border-[#0284C7]"
                    >
                      <img
                        src={activeSlide.imageUrl}
                        alt={activeSlide.imageCaption || activeSlide.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-56 object-cover rounded-lg"
                      />
                      {activeSlide.imageCaption && (
                        <p className="text-xs text-slate-500 mt-1.5">{activeSlide.imageCaption}</p>
                      )}
                    </div>
                  )}

                  {/* Listening Audio Preview & 3-Source Teacher Manager */}
                  {activeSlide.audio && (
                    <div onClick={() => setInspectorTab('audio')}>
                      <ListeningWidget
                        audioConfig={activeSlide.audio}
                        grade={draft.grade}
                        lessonTitle={draft.title}
                        topic={draft.topic}
                        onUpdateAudio={(nextAudio) => updateCurrentSlide({audio: nextAudio})}
                        onAppendQuestions={(newQs) =>
                          updateCurrentSlide({
                            questions: [...(activeSlide.questions || []), ...newQs],
                          })
                        }
                      />
                    </div>
                  )}

                  {/* Reading Passage Preview */}
                  {activeSlide.passage && (
                    <div
                      onClick={() => setInspectorTab('passage')}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2 cursor-pointer hover:border-[#0284C7]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#0F4C81]">
                          {activeSlide.passage.title || 'Reading Passage'}
                        </span>
                        <span className="text-xs text-slate-500">Bấm để sửa ở khung phải</span>
                      </div>
                      {activeSlide.passage.paragraphs.map((p, idx) => (
                        <div key={idx} className="text-sm text-slate-700 leading-relaxed">
                          <RenderFormattedText text={p} />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Questions Preview */}
                  {activeSlide.questions && activeSlide.questions.length > 0 && (
                    <div
                      onClick={() => setInspectorTab('questions')}
                      className="space-y-2.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500">
                          Danh sách câu hỏi ({activeSlide.questions.length}) — bấm để chỉnh sửa bên phải
                        </span>
                      </div>
                      {activeSlide.questions.map((q) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-200 bg-white p-3.5 hover:border-[#0284C7] space-y-1.5"
                        >
                          <div className="text-sm font-medium text-slate-900">
                            <span className="font-bold text-[#0284C7] mr-1.5">Q{q.number}.</span>
                            <RenderFormattedText text={q.prompt} />
                          </div>
                          {q.options && q.options.length > 0 && (
                            <div className="grid grid-cols-2 gap-1.5 text-sm text-slate-700 pl-3">
                              {q.options.map((o) => (
                                <div key={o.id}>
                                  <span className="font-semibold">{o.label}. </span>
                                  <RenderFormattedText text={o.text} />
                                  {o.ipa && <span className="font-ipa text-xs text-slate-500 ml-1">{o.ipa}</span>}
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="text-xs text-emerald-700 font-medium pt-1">
                            Đáp án: <RenderFormattedText text={q.correctAnswer || '(Chưa nhập)'} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Vocab Cards Preview */}
                  {activeSlide.vocabItems && activeSlide.vocabItems.length > 0 && (
                    <div
                      onClick={() => setInspectorTab('vocab')}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 cursor-pointer"
                    >
                      {activeSlide.vocabItems.map((v) => (
                        <div
                          key={v.id}
                          className="rounded-xl border border-slate-200 p-3 hover:border-[#0284C7]"
                        >
                          <div className="font-semibold">
                            <RenderFormattedText text={v.word} />
                          </div>
                          <div className="font-ipa text-xs text-[#0284C7]">{v.ipa}</div>
                          <div className="text-xs text-slate-600 mt-1">
                            <RenderFormattedText text={v.meaningVi} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Speaking / Writing Summary Box */}
                  {activeSlide.speakingTask && (
                    <div
                      onClick={() => setInspectorTab('speaking')}
                      className="rounded-xl border border-slate-200 p-4 bg-slate-50/70 cursor-pointer hover:border-[#0284C7]"
                    >
                      <div className="text-xs font-semibold text-[#0F4C81] mb-1">Nhiệm vụ Speaking (6 tiêu chí Rubric)</div>
                      <div className="text-sm text-slate-800">
                        <RenderFormattedText text={activeSlide.speakingTask.prompt} />
                      </div>
                    </div>
                  )}
                  {activeSlide.writingTask && (
                    <div
                      onClick={() => setInspectorTab('writing')}
                      className="rounded-xl border border-slate-200 p-4 bg-slate-50/70 cursor-pointer hover:border-[#0284C7]"
                    >
                      <div className="text-xs font-semibold text-[#0F4C81] mb-1">
                        Đề bài Writing ({activeSlide.writingTask.minWords}–{activeSlide.writingTask.maxWords} từ)
                      </div>
                      <div className="text-sm text-slate-800">
                        <RenderFormattedText text={activeSlide.writingTask.prompt} />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT PANE: Collapsible Context-Sensitive Object Inspector */}
        {rightOpen && (
        <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white flex flex-col max-h-[calc(100vh-190px)]">
          {/* Inspector Object Selector Tabs */}
          <div className="p-2 border-b border-slate-200 flex flex-wrap gap-1 bg-slate-50">
            {(
              [
                {id: 'slide', label: 'Slide', icon: Layers},
                {id: 'questions', label: 'Câu hỏi', icon: PenLine},
                {id: 'passage', label: 'Bài đọc', icon: Underline},
                {id: 'audio', label: 'Âm thanh', icon: Volume2},
                {id: 'vocab', label: 'Từ vựng', icon: Plus},
                {id: 'speaking', label: 'Speaking', icon: Mic},
                {id: 'writing', label: 'Writing', icon: PenLine},
                {id: 'media', label: 'Ảnh/Video', icon: ImageIcon},
              ] as Array<{id: InspectorTab; label: string; icon: React.ComponentType<{className?: string}>}>
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    inspectorTab === tab.id
                      ? 'bg-white text-[#2563EB] shadow-xs border border-blue-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Context-Sensitive Inspector Body */}
          <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4 text-sm">
            {inspectorTab === 'slide' && activeSlide && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Kỹ năng slide</label>
                  <select
                    value={activeSlide.skill}
                    onChange={(e) => updateCurrentSlide({skill: e.target.value as SkillCategory})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {(Object.keys(SKILL_LABELS) as SkillCategory[]).map((sk) => (
                      <option key={sk} value={sk}>
                        {SKILL_LABELS[sk]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Dạng hoạt động</label>
                  <select
                    value={activeSlide.activityType}
                    onChange={(e) => updateCurrentSlide({activityType: e.target.value as ActivityType})}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {(Object.keys(ACTIVITY_LABELS) as ActivityType[]).map((at) => (
                      <option key={at} value={at}>
                        {ACTIVITY_LABELS[at]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Giao diện trình chiếu mặc định</label>
                  <select
                    value={draft.themeId}
                    onChange={(e) =>
                      commitChange((p) => ({...p, themeId: e.target.value as SlideThemeId}))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="light_classroom">Giao diện sáng</option>
                    <option value="dark_theater">Giao diện tối</option>
                    <option value="ocean_blue">Xanh biển</option>
                    <option value="emerald_fresh">Xanh lá</option>
                    <option value="bright_orange">Cam sáng</option>
                    <option value="projector_contrast">Máy chiếu tương phản cao</option>
                    <option value="warm_paper">Giấy ấm dịu mắt</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Hiệu ứng chuyển slide</label>
                  <select
                    value={activeSlide.transition || 'fade'}
                    onChange={(e) =>
                      updateCurrentSlide({transition: e.target.value as Slide['transition']})
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="none">Không hiệu ứng</option>
                    <option value="fade">Mờ dần (Fade)</option>
                    <option value="slide">Trượt ngang (Slide)</option>
                  </select>
                </div>

                <div>
                  <RichTextEditor
                    label="Các ý chính trình chiếu (hỗ trợ in đậm, gạch chân, danh sách, IPA)"
                    value={joinParagraphsToRichHtml(activeSlide.bullets)}
                    onChange={(nextHtml) =>
                      updateCurrentSlide({
                        bullets: splitRichHtmlToParagraphs(nextHtml),
                      })
                    }
                    placeholder="Nhập các ý chính trình chiếu..."
                    compactToolbar
                    minHeightClass="min-h-[96px]"
                    defaultSpellCheck="en-GB"
                  />
                </div>

                <div>
                  <RichTextEditor
                    label="Ghi chú giáo viên (Teacher Notes)"
                    value={activeSlide.teacherNotes || ''}
                    onChange={(nextHtml) => updateCurrentSlide({teacherNotes: nextHtml})}
                    placeholder="Gợi ý dẫn dắt, phân bổ thời gian trên lớp..."
                    compactToolbar
                    minHeightClass="min-h-[84px]"
                    defaultSpellCheck="vi"
                  />
                </div>
              </div>
            )}

            {inspectorTab === 'questions' && activeSlide && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">Chỉnh sửa câu hỏi trực quan</span>
                  <button
                    type="button"
                    onClick={() => addQuestionToSlide('mcq')}
                    className="rounded-lg bg-[#2563EB] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1E40AF]"
                  >
                    + Thêm câu
                  </button>
                </div>

                <p className="text-xs text-blue-900 bg-blue-50/70 border border-blue-200 rounded-lg p-2.5">
                  Bôi đen ký tự cần gạch chân (ví dụ <strong>br</strong> trong <strong>breadwinner</strong>) rồi bấm nút <strong>U</strong> hoặc <strong>Ctrl+U</strong>. Nhấn vào từng phương án A–D để hiện thanh định dạng và chèn phiên âm IPA.
                </p>

                {(activeSlide.questions || []).map((q, qIdx) => (
                  <div key={q.id} className="rounded-xl border border-slate-200 p-3 space-y-2.5 bg-slate-50/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#2563EB] text-xs">Câu #{q.number}</span>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={q.type}
                          onChange={(e) =>
                            updateQuestion(qIdx, {type: e.target.value as QuestionType})
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="mcq">Trắc nghiệm (MCQ)</option>
                          <option value="pronunciation_underlined">Phát âm gạch chân</option>
                          <option value="true_false">True / False</option>
                          <option value="gap_fill">Điền từ (Gap Fill)</option>
                          <option value="error_correction">Tìm lỗi sai</option>
                          <option value="transformation">Viết lại câu</option>
                          <option value="matching">Nối cặp</option>
                          <option value="ordering">Sắp xếp trình tự</option>
                          <option value="word_order">Sắp xếp từ</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => removeQuestion(qIdx)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          title="Xóa câu hỏi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {q.type === 'transformation' ? (
                      <TransformationFieldsEditor
                        compact
                        showGradeUnitFields={draft.grade >= 10}
                        value={{
                          prompt: q.prompt,
                          correctAnswer: q.correctAnswer,
                          acceptedAnswers: q.acceptedAnswers || [],
                          explanation: q.explanation || '',
                          cognitiveLevel: q.cognitiveLevel || 'comprehension',
                          grade: draft.grade >= 10 ? (draft.grade as 10 | 11 | 12) : 10,
                          unitId: q.transformation?.unitId,
                          transformation: inferTransformationMeta(q),
                        }}
                        onChange={(nextVal) =>
                          updateQuestion(qIdx, {
                            prompt: nextVal.prompt,
                            correctAnswer: nextVal.correctAnswer,
                            acceptedAnswers: nextVal.acceptedAnswers,
                            explanation: nextVal.explanation,
                            cognitiveLevel: nextVal.cognitiveLevel,
                            transformation: nextVal.transformation,
                          })
                        }
                      />
                    ) : (
                      <>
                        <RichTextEditor
                          value={q.prompt}
                          onChange={(nextHtml) => updateQuestion(qIdx, {prompt: nextHtml})}
                          placeholder="Nội dung câu hỏi..."
                          compactToolbar
                          allowFullscreen
                          minHeightClass="min-h-[72px]"
                          defaultSpellCheck={q.type === 'error_correction' ? 'off' : 'en-GB'}
                          disableProofreadHints={q.type === 'error_correction'}
                        />

                        {q.options && q.options.length > 0 && (
                          <div className="space-y-2">
                            {q.options.map((opt, oIdx) => (
                              <div key={opt.id} className="space-y-1">
                                <CompactAnswerEditor
                                  label={opt.label}
                                  value={opt.text}
                                  placeholder={`Phương án ${opt.label}...`}
                                  spellCheckLang="off"
                                  onChange={(nextHtml) => {
                                    const opts = structuredClone(q.options || []);
                                    opts[oIdx].text = nextHtml;
                                    updateQuestion(qIdx, {options: opts});
                                  }}
                                />
                                <div className="flex items-center gap-1.5 pl-7">
                                  <input
                                    type="text"
                                    value={opt.ipa || ''}
                                    onChange={(e) => {
                                      const opts = structuredClone(q.options || []);
                                      opts[oIdx].ipa = e.target.value;
                                      updateQuestion(qIdx, {options: opts});
                                    }}
                                    placeholder="Phiên âm /IPA/ (tùy chọn)"
                                    className="flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-ipa"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenIpaTarget(
                                        openIpaTarget === `q-${q.id}-opt-${opt.id}`
                                          ? null
                                          : `q-${q.id}-opt-${opt.id}`,
                                      )
                                    }
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[15px] font-bold text-[#2563EB] hover:bg-blue-50"
                                  >
                                    IPA
                                  </button>
                                </div>
                                {openIpaTarget === `q-${q.id}-opt-${opt.id}` && (
                                  <div className="pl-7 pt-1">
                                    <EnglishIPAPicker
                                      initialTab="ipa"
                                      onInsert={(sym) => {
                                        const opts = structuredClone(q.options || []);
                                        opts[oIdx].ipa = `${opts[oIdx].ipa || ''}${sym}`;
                                        updateQuestion(qIdx, {options: opts});
                                      }}
                                      onWrapSelection={(left: string, right: string) => {
                                        const opts = structuredClone(q.options || []);
                                        const curr = (opts[oIdx].ipa || '').trim();
                                        opts[oIdx].ipa = curr ? `${left}${curr}${right}` : `${left}${right}`;
                                        updateQuestion(qIdx, {options: opts});
                                      }}
                                      onClose={() => setOpenIpaTarget(null)}
                                    />
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2 pt-1">
                          <input
                            type="text"
                            value={q.correctAnswer}
                            onChange={(e) => updateQuestion(qIdx, {correctAnswer: e.target.value})}
                            placeholder="Đáp án đúng (VD: A, True, hoặc cụm từ)..."
                            className="w-full rounded border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-800"
                          />
                          <CompactAnswerEditor
                            value={q.explanation || ''}
                            onChange={(nextHtml) => updateQuestion(qIdx, {explanation: nextHtml})}
                            placeholder="Lời giải thích ngắn (hỗ trợ IPA, in đậm, gạch chân)..."
                            spellCheckLang="vi"
                          />
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}

            {inspectorTab === 'passage' && activeSlide && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Đoạn văn Reading</span>
                  {activeSlide.passage && (
                    <button
                      type="button"
                      onClick={() => updateCurrentSlide({passage: undefined})}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Gỡ bài đọc
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={activeSlide.passage?.title || ''}
                  onChange={(e) =>
                    updateCurrentSlide({
                      passage: {
                        title: e.target.value,
                        paragraphs: activeSlide.passage?.paragraphs || [''],
                        sourceNote: activeSlide.passage?.sourceNote,
                      },
                    })
                  }
                  placeholder="Tiêu đề bài đọc..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <RichTextEditor
                  value={joinParagraphsToRichHtml(activeSlide.passage?.paragraphs)}
                  onChange={(nextHtml) =>
                    updateCurrentSlide({
                      passage: {
                        title: activeSlide.passage?.title || 'Reading Passage',
                        paragraphs: splitRichHtmlToParagraphs(nextHtml),
                        sourceNote: activeSlide.passage?.sourceNote,
                      },
                    })
                  }
                  placeholder="Nhập hoặc dán nguyên văn bài đọc tiếng Anh (hỗ trợ bôi đậm, tô màu, gạch chân từ khóa)..."
                  allowFullscreen
                  minHeightClass="min-h-[220px]"
                  defaultSpellCheck="en-GB"
                />
              </div>
            )}

            {inspectorTab === 'audio' && activeSlide && (
              <div className="space-y-3.5">
                <span className="font-semibold text-slate-900 block">
                  Nguồn âm thanh &amp; Transcript (Listening)
                </span>

                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      {id: 'builtin', label: '1. Dùng bài nghe có sẵn'},
                      {id: 'uploaded', label: '2. Tải âm thanh của tôi (MP3/WAV)'},
                      {id: 'tts', label: '3. Tạo giọng đọc từ transcript'},
                    ] as const
                  ).map((opt) => {
                    const currentMode =
                      activeSlide.audio?.sourceMode ||
                      (activeSlide.audio?.dataUrl ? 'uploaded' : 'builtin');
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const hadTs = Boolean(activeSlide.audio?.timestamps?.length);
                          updateCurrentSlide({
                            audio: {
                              ...(activeSlide.audio || {}),
                              sourceMode: opt.id,
                              ...(opt.id === 'builtin'
                                ? {dataUrl: undefined, fileName: undefined, mimeType: undefined, isSynthesized: true}
                                : {}),
                              timestampsNeedReview: hadTs ? true : activeSlide.audio?.timestampsNeedReview,
                            },
                          });
                        }}
                        className={`rounded-lg border px-3 py-2 text-left text-xs font-medium ${
                          currentMode === opt.id
                            ? 'border-[#0284C7] bg-sky-50 text-[#0F4C81] font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">
                    Mục tiêu kỹ năng nghe
                  </label>
                  <input
                    type="text"
                    value={activeSlide.audio?.skillObjective || ''}
                    onChange={(e) =>
                      updateCurrentSlide({
                        audio: {
                          ...(activeSlide.audio || {}),
                          skillObjective: e.target.value,
                        },
                      })
                    }
                    placeholder="VD: Nghe hiểu ý chính & thông tin chi tiết..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-3.5 text-xs font-medium text-slate-700 hover:border-[#0284C7] cursor-pointer">
                  <Volume2 className="w-4 h-4 text-[#0284C7]" />
                  {activeSlide.audio?.fileName || 'Tải hoặc thay tệp MP3 / WAV từ máy tính'}
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const hadTs = Boolean(activeSlide.audio?.timestamps?.length);
                      const reader = new FileReader();
                      reader.onload = () => {
                        updateCurrentSlide({
                          audio: {
                            ...(activeSlide.audio || {}),
                            sourceMode: 'uploaded',
                            dataUrl: String(reader.result || ''),
                            fileName: file.name,
                            mimeType: file.type,
                            isSynthesized: false,
                            timestampsNeedReview: hadTs,
                          },
                        });
                      };
                      reader.readAsDataURL(file);
                    }}
                    className="hidden"
                  />
                </label>

                <div>
                  <RichTextEditor
                    label="Transcript bài nghe (dùng cho giọng đọc tổng hợp hoặc đối chiếu)"
                    value={activeSlide.audio?.transcript || ''}
                    onChange={(nextHtml) =>
                      updateCurrentSlide({
                        audio: {
                          ...(activeSlide.audio || {}),
                          transcript: nextHtml,
                        },
                      })
                    }
                    placeholder="Nhập hoặc dán transcript Tiếng Anh..."
                    allowAudio
                    allowFullscreen
                    compactToolbar
                    minHeightClass="min-h-[150px]"
                    defaultSpellCheck="en-GB"
                  />
                </div>
              </div>
            )}

            {inspectorTab === 'vocab' && activeSlide && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Thẻ từ vựng &amp; IPA</span>
                  <button
                    type="button"
                    onClick={addVocabCard}
                    className="rounded-lg bg-[#0F4C81] px-2.5 py-1 text-xs font-medium text-white"
                  >
                    + Thêm từ
                  </button>
                </div>
                {(activeSlide.vocabItems || []).map((v, vIdx) => (
                  <div key={v.id} className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/50">
                    <CompactAnswerEditor
                      value={v.word}
                      onChange={(nextHtml) => {
                        const list = structuredClone(activeSlide.vocabItems || []);
                        list[vIdx].word = nextHtml;
                        updateCurrentSlide({vocabItems: list});
                      }}
                      placeholder="Từ tiếng Anh (có thể gạch chân âm tiết / trọng âm)..."
                      spellCheckLang="en-GB"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={v.ipa}
                        onChange={(e) => {
                          const list = structuredClone(activeSlide.vocabItems || []);
                          list[vIdx].ipa = e.target.value;
                          updateCurrentSlide({vocabItems: list});
                        }}
                        placeholder="/IPA/"
                        className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-ipa"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setOpenIpaTarget(openIpaTarget === `vocab-${v.id}` ? null : `vocab-${v.id}`)
                        }
                        className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-[#2563EB] hover:bg-blue-100"
                      >
                        Bảng IPA
                      </button>
                    </div>
                    {openIpaTarget === `vocab-${v.id}` && (
                      <EnglishIPAPicker
                        initialTab="ipa"
                        onInsert={(sym) => {
                          const list = structuredClone(activeSlide.vocabItems || []);
                          list[vIdx].ipa = `${list[vIdx].ipa || ''}${sym}`;
                          updateCurrentSlide({vocabItems: list});
                        }}
                        onWrapSelection={(left: string, right: string) => {
                          const list = structuredClone(activeSlide.vocabItems || []);
                          const curr = (list[vIdx].ipa || '').trim();
                          list[vIdx].ipa = curr ? `${left}${curr}${right}` : `${left}${right}`;
                          updateCurrentSlide({vocabItems: list});
                        }}
                        onClose={() => setOpenIpaTarget(null)}
                      />
                    )}
                    <CompactAnswerEditor
                      value={v.meaningVi}
                      onChange={(nextHtml) => {
                        const list = structuredClone(activeSlide.vocabItems || []);
                        list[vIdx].meaningVi = nextHtml;
                        updateCurrentSlide({vocabItems: list});
                      }}
                      placeholder="Nghĩa tiếng Việt..."
                      spellCheckLang="vi"
                    />
                    <CompactAnswerEditor
                      value={v.example}
                      onChange={(nextHtml) => {
                        const list = structuredClone(activeSlide.vocabItems || []);
                        list[vIdx].example = nextHtml;
                        updateCurrentSlide({vocabItems: list});
                      }}
                      placeholder="Câu ví dụ minh họa..."
                      spellCheckLang="en-GB"
                    />
                  </div>
                ))}
              </div>
            )}

            {inspectorTab === 'speaking' && activeSlide && (
              <div className="space-y-3">
                <span className="font-semibold text-slate-900 block">Cấu hình hoạt động Speaking</span>
                <RichTextEditor
                  label="Đề bài Speaking / Tình huống giao tiếp"
                  value={activeSlide.speakingTask?.prompt || ''}
                  onChange={(nextHtml) =>
                    updateCurrentSlide({
                      speakingTask: {
                        ...(activeSlide.speakingTask || {rubricCriteria: DEFAULT_SPEAKING_RUBRIC}),
                        prompt: nextHtml,
                      },
                    })
                  }
                  placeholder="Nhập đề bài Speaking / Tình huống giao tiếp..."
                  compactToolbar
                  allowFullscreen
                  minHeightClass="min-h-[100px]"
                  defaultSpellCheck="en-GB"
                />
                <RichTextEditor
                  label="Các câu hỏi gợi ý triển khai ý"
                  value={joinParagraphsToRichHtml(activeSlide.speakingTask?.cues)}
                  onChange={(nextHtml) =>
                    updateCurrentSlide({
                      speakingTask: {
                        ...(activeSlide.speakingTask || {
                          prompt: '',
                          rubricCriteria: DEFAULT_SPEAKING_RUBRIC,
                        }),
                        cues: splitRichHtmlToParagraphs(nextHtml),
                      },
                    })
                  }
                  placeholder="Nhập các câu hỏi gợi ý (mỗi đoạn 1 ý)..."
                  compactToolbar
                  minHeightClass="min-h-[90px]"
                  defaultSpellCheck="en-GB"
                />
              </div>
            )}

            {inspectorTab === 'writing' && activeSlide && (
              <div className="space-y-3">
                <span className="font-semibold text-slate-900 block">Cấu hình hoạt động Writing</span>
                <RichTextEditor
                  label="Đề bài Writing"
                  value={activeSlide.writingTask?.prompt || ''}
                  onChange={(nextHtml) =>
                    updateCurrentSlide({
                      writingTask: {
                        ...(activeSlide.writingTask || {
                          minWords: 120,
                          maxWords: 160,
                          outlineHints: [],
                          usefulExpressions: [],
                          rubricCriteria: DEFAULT_WRITING_RUBRIC,
                        }),
                        prompt: nextHtml,
                      },
                    })
                  }
                  placeholder="Nhập đề bài Writing..."
                  compactToolbar
                  allowFullscreen
                  minHeightClass="min-h-[100px]"
                  defaultSpellCheck="en-GB"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-slate-500">Số từ tối thiểu</label>
                    <input
                      type="number"
                      value={activeSlide.writingTask?.minWords ?? 120}
                      onChange={(e) =>
                        updateCurrentSlide({
                          writingTask: {
                            ...(activeSlide.writingTask || {
                              prompt: '',
                              minWords: 120,
                              maxWords: 160,
                              outlineHints: [],
                              usefulExpressions: [],
                              rubricCriteria: DEFAULT_WRITING_RUBRIC,
                            }),
                            minWords: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">Số từ tối đa</label>
                    <input
                      type="number"
                      value={activeSlide.writingTask?.maxWords ?? 160}
                      onChange={(e) =>
                        updateCurrentSlide({
                          writingTask: {
                            ...(activeSlide.writingTask || {
                              prompt: '',
                              minWords: 120,
                              maxWords: 160,
                              outlineHints: [],
                              usefulExpressions: [],
                              rubricCriteria: DEFAULT_WRITING_RUBRIC,
                            }),
                            maxWords: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <RichTextEditor
                  label="Gợi ý dàn ý & cấu trúc viết"
                  value={joinParagraphsToRichHtml(activeSlide.writingTask?.outlineHints)}
                  onChange={(nextHtml) =>
                    updateCurrentSlide({
                      writingTask: {
                        ...(activeSlide.writingTask || {
                          prompt: '',
                          minWords: 120,
                          maxWords: 160,
                          outlineHints: [],
                          usefulExpressions: [],
                          rubricCriteria: DEFAULT_WRITING_RUBRIC,
                        }),
                        outlineHints: splitRichHtmlToParagraphs(nextHtml),
                      },
                    })
                  }
                  placeholder="Nhập các gợi ý dàn ý (mỗi đoạn 1 ý)..."
                  compactToolbar
                  minHeightClass="min-h-[90px]"
                  defaultSpellCheck="en-GB"
                />
              </div>
            )}

            {inspectorTab === 'media' && activeSlide && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <span className="font-semibold text-slate-900 block">Hình ảnh minh họa</span>
                  <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-4 text-xs font-medium text-slate-700 hover:border-[#0284C7] cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-[#0284C7]" />
                    Tải ảnh từ máy tính (JPG, PNG, WebP)
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadSlideImage}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={activeSlide.imageCaption || ''}
                    onChange={(e) => updateCurrentSlide({imageCaption: e.target.value})}
                    placeholder="Chú thích hình ảnh..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  {activeSlide.imageUrl && (
                    <button
                      type="button"
                      onClick={() => updateCurrentSlide({imageUrl: undefined, imageCaption: undefined})}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Xóa hình ảnh khỏi slide
                    </button>
                  )}
                </div>

                <div className="space-y-2 pt-3 border-t border-slate-200">
                  <span className="font-semibold text-slate-900 block">Video từ máy tính (MP4 / WebM)</span>
                  <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-4 text-xs font-medium text-slate-700 hover:border-[#0284C7] cursor-pointer">
                    <Video className="w-4 h-4 text-[#0284C7]" />
                    Chèn tệp video từ máy tính
                    <input
                      type="file"
                      accept="video/*"
                      onChange={handleUploadSlideVideo}
                      className="hidden"
                    />
                  </label>
                  {activeSlide.videoUrl && (
                    <button
                      type="button"
                      onClick={() => updateCurrentSlide({videoUrl: undefined})}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Gỡ video
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
        )}
      </div>
    </div>
  );
};
