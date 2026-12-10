import JSZip from 'jszip';
import type {LessonProject} from '../types/lesson';
import {stripHtmlToPlainText} from './documentExportAdapter';

export type ScormVersion = '1.2' | '2004';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildScormManifest(lesson: LessonProject, version: ScormVersion): string {
  const safeId = `ELS_${lesson.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const title = escapeXml(lesson.title);

  if (version === '2004') {
    return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${safeId}" version="1.0"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>2004 4th Edition</schemaversion>
  </metadata>
  <organizations default="ORG_${safeId}">
    <organization identifier="ORG_${safeId}">
      <title>${title}</title>
      <item identifier="ITEM_1" identifierref="RES_1" isvisible="true">
        <title>${title}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES_1" type="webcontent" adlcp:scormType="sco" href="index.html">
      <file href="index.html" />
      <file href="scorm-api.js" />
      <file href="lesson-data.js" />
    </resource>
  </resources>
</manifest>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${safeId}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="ORG_${safeId}">
    <organization identifier="ORG_${safeId}">
      <title>${title}</title>
      <item identifier="ITEM_1" identifierref="RES_1" isvisible="true">
        <title>${title}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES_1" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html" />
      <file href="scorm-api.js" />
      <file href="lesson-data.js" />
    </resource>
  </resources>
</manifest>`;
}

function buildScormApiJs(version: ScormVersion): string {
  return `// Self-contained SCORM ${version} Runtime Wrapper (English Lesson Studio)
(function (global) {
  var VERSION = "${version}";
  var api = null;
  var initialized = false;

  function findAPI(win) {
    var tries = 0;
    while (win && tries < 10) {
      if (VERSION === "2004" && win.API_1484_11) return win.API_1484_11;
      if (VERSION === "1.2" && win.API) return win.API;
      if (win.parent && win.parent !== win) {
        win = win.parent;
      } else {
        break;
      }
      tries++;
    }
    return null;
  }

  function init() {
    api = findAPI(window) || (window.opener ? findAPI(window.opener) : null);
    if (!api) return false;
    var ok = VERSION === "2004" ? api.Initialize("") : api.LMSInitialize("");
    initialized = ok === "true" || ok === true;
    return initialized;
  }

  function getValue(key) {
    if (!api || !initialized) return "";
    return VERSION === "2004" ? api.GetValue(key) : api.LMSGetValue(key);
  }

  function setValue(key, val) {
    if (!api || !initialized) return false;
    var ok = VERSION === "2004" ? api.SetValue(key, String(val)) : api.LMSSetValue(key, String(val));
    return ok === "true" || ok === true;
  }

  function commit() {
    if (!api || !initialized) return;
    if (VERSION === "2004") api.Commit("");
    else api.LMSCommit("");
  }

  function reportProgress(progressRatio, scoreRaw, scoreMax, passed, suspendState) {
    var pct = Math.max(0, Math.min(1, progressRatio));
    if (VERSION === "2004") {
      setValue("cmi.progress_measure", pct.toFixed(2));
      setValue("cmi.completion_status", pct >= 1 ? "completed" : "incomplete");
      if (scoreMax > 0) {
        setValue("cmi.score.raw", scoreRaw);
        setValue("cmi.score.min", 0);
        setValue("cmi.score.max", scoreMax);
        setValue("cmi.score.scaled", (scoreRaw / scoreMax).toFixed(2));
        setValue("cmi.success_status", passed ? "passed" : "failed");
      }
      if (suspendState) setValue("cmi.suspend_data", JSON.stringify(suspendState).slice(0, 4000));
    } else {
      setValue("cmi.core.lesson_status", pct >= 1 ? (passed ? "passed" : "completed") : "incomplete");
      if (scoreMax > 0) {
        setValue("cmi.core.score.raw", Math.round((scoreRaw / scoreMax) * 100));
        setValue("cmi.core.score.min", 0);
        setValue("cmi.core.score.max", 100);
      }
      if (suspendState) setValue("cmi.suspend_data", JSON.stringify(suspendState).slice(0, 4000));
    }
    commit();
  }

  function loadSuspendData() {
    try {
      var raw = getValue(VERSION === "2004" ? "cmi.suspend_data" : "cmi.suspend_data");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function terminate() {
    if (!api || !initialized) return;
    commit();
    if (VERSION === "2004") api.Terminate("");
    else api.LMSFinish("");
    initialized = false;
  }

  global.ELSScorm = {
    version: VERSION,
    init: init,
    reportProgress: reportProgress,
    loadSuspendData: loadSuspendData,
    terminate: terminate,
  };
})(window);
`;
}

function buildScormPlayerHtml(lesson: LessonProject, version: ScormVersion): string {
  const safeTitle = escapeXml(lesson.title);
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — SCORM ${version}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.5; }
    header { background: linear-gradient(90deg, #1e40af, #2563eb, #0284c7); color: #fff; padding: 16px 24px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; }
    header h1 { margin: 0; font-size: 20px; }
    .meta { font-size: 14px; opacity: 0.9; }
    main { max-width: 960px; margin: 24px auto; padding: 0 16px 48px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; box-shadow: 0 4px 16px rgba(15,23,42,.05); }
    .slide-title { font-size: 22px; font-weight: 700; margin: 0 0 8px; color: #0f172a; }
    .instruction { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 12px 16px; margin: 12px 0 18px; font-size: 15px; }
    .passage { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 18px; }
    .q-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; }
    .q-prompt { font-weight: 600; margin-bottom: 8px; }
    .opt-btn { display: block; width: 100%; text-align: left; padding: 10px 14px; margin: 6px 0; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-size: 15px; cursor: pointer; }
    .opt-btn.selected { background: #dbeafe; border-color: #2563eb; font-weight: 600; }
    .opt-btn.correct { background: #d1fae5; border-color: #10b981; }
    .opt-btn.wrong { background: #ffe4e6; border-color: #f43f5e; }
    .input-ans { width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 15px; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 20px; flex-wrap: wrap; }
    .btn { padding: 10px 18px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; font-size: 15px; cursor: pointer; }
    .btn-primary { background: #2563eb; color: #fff; border-color: #2563eb; }
    .btn-success { background: #059669; color: #fff; border-color: #059669; }
    .progress-bar { height: 8px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin-bottom: 16px; }
    .progress-fill { height: 100%; background: #2563eb; transition: width .2s; }
    .score-box { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 12px; padding: 14px 16px; margin-top: 14px; font-weight: 600; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${safeTitle}</h1>
      <div class="meta">English Lesson Studio · Gói học liệu chuẩn SCORM ${version} (Không chứa dữ liệu cá nhân học sinh)</div>
    </div>
    <div id="slide-counter" class="meta"></div>
  </header>
  <main>
    <div class="progress-bar"><div id="progress-fill" class="progress-fill" style="width:0%"></div></div>
    <div id="stage" class="card"></div>
    <div class="toolbar">
      <button class="btn" id="btn-prev" type="button">← Slide trước</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-success" id="btn-check" type="button">Kiểm tra &amp; Gửi điểm LMS</button>
        <button class="btn btn-primary" id="btn-next" type="button">Slide tiếp theo →</button>
      </div>
    </div>
    <div id="score-box" class="score-box" style="display:none"></div>
  </main>
  <script src="lesson-data.js"></script>
  <script src="scorm-api.js"></script>
  <script>
    (function(){
      var lesson = window.ELS_SCORM_LESSON;
      var slides = lesson.slides || [];
      var idx = 0;
      var answers = {};
      var checked = false;
      ELSScorm.init();
      var saved = ELSScorm.loadSuspendData();
      if (saved && typeof saved.idx === "number") idx = Math.min(Math.max(0, saved.idx), Math.max(0, slides.length - 1));
      if (saved && saved.answers) answers = saved.answers;

      function esc(s) {
        return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
      }

      function computeScore() {
        var total = 0, correct = 0;
        slides.forEach(function(sl){
          (sl.questions || []).forEach(function(q){
            if (!q.correctAnswer) return;
            total++;
            var userVal = String(answers[q.id] || "").trim().toLowerCase();
            var rightVal = String(q.correctAnswer || "").trim().toLowerCase();
            if (userVal && userVal === rightVal) correct++;
          });
        });
        return {correct: correct, total: total};
      }

      function syncScorm() {
        var sc = computeScore();
        var ratio = slides.length ? (idx + 1) / slides.length : 1;
        var passed = sc.total === 0 ? ratio >= 1 : (sc.correct / sc.total) >= 0.5;
        ELSScorm.reportProgress(ratio, sc.correct, sc.total, passed, {idx: idx, answers: answers});
      }

      function render() {
        var sl = slides[idx];
        document.getElementById("slide-counter").textContent = "Slide " + (idx + 1) + " / " + slides.length;
        document.getElementById("progress-fill").style.width = Math.round(((idx + 1) / Math.max(1, slides.length)) * 100) + "%";
        var html = '<h2 class="slide-title">' + esc(sl.title) + '</h2>';
        if (sl.instruction) html += '<div class="instruction"><strong>Yêu cầu:</strong> ' + esc(sl.instruction) + '</div>';
        if (sl.bullets && sl.bullets.length) {
          html += '<ul>' + sl.bullets.map(function(b){ return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>';
        }
        if (sl.passage && sl.passage.paragraphs) {
          html += '<div class="passage"><strong>' + esc(sl.passage.title) + '</strong>' + sl.passage.paragraphs.map(function(p){ return '<p>' + esc(p) + '</p>'; }).join('') + '</div>';
        }
        if (sl.audio && sl.audio.transcript) {
          html += '<div class="passage"><strong>Audio / Transcript</strong><p>' + esc(sl.audio.transcript) + '</p></div>';
        }
        if (sl.vocabItems && sl.vocabItems.length) {
          html += '<div>' + sl.vocabItems.map(function(v){
            return '<div class="q-box"><strong>' + esc(v.word) + '</strong> ' + esc(v.ipa || '') + ' — ' + esc(v.meaning || '') + '</div>';
          }).join('') + '</div>';
        }
        (sl.questions || []).forEach(function(q, qi){
          html += '<div class="q-box"><div class="q-prompt">Câu ' + (q.number || qi + 1) + '. ' + esc(q.prompt) + '</div>';
          if (q.options && q.options.length) {
            q.options.forEach(function(opt){
              var chosen = answers[q.id] === opt.label;
              var cls = 'opt-btn' + (chosen ? ' selected' : '');
              if (checked && opt.label === q.correctAnswer) cls += ' correct';
              else if (checked && chosen && opt.label !== q.correctAnswer) cls += ' wrong';
              html += '<button type="button" class="' + cls + '" data-qid="' + esc(q.id) + '" data-val="' + esc(opt.label) + '">' + esc(opt.label) + '. ' + esc(opt.text) + '</button>';
            });
          } else {
            html += '<input class="input-ans" data-input-qid="' + esc(q.id) + '" value="' + esc(answers[q.id] || '') + '" placeholder="Nhập câu trả lời của bạn..." />';
          }
          if (checked && q.explanation) {
            html += '<div style="margin-top:8px;font-size:14px;color:#0f766e"><strong>Giải thích:</strong> ' + esc(q.explanation) + '</div>';
          }
          html += '</div>';
        });
        var stage = document.getElementById("stage");
        stage.innerHTML = html;

        stage.querySelectorAll("[data-qid]").forEach(function(btn){
          btn.addEventListener("click", function(){
            answers[btn.getAttribute("data-qid")] = btn.getAttribute("data-val");
            syncScorm();
            render();
          });
        });
        stage.querySelectorAll("[data-input-qid]").forEach(function(inp){
          inp.addEventListener("input", function(){
            answers[inp.getAttribute("data-input-qid")] = inp.value;
            syncScorm();
          });
        });
        document.getElementById("btn-prev").disabled = idx === 0;
        document.getElementById("btn-next").disabled = idx >= slides.length - 1;
        syncScorm();
      }

      document.getElementById("btn-prev").addEventListener("click", function(){ if (idx > 0) { idx--; render(); } });
      document.getElementById("btn-next").addEventListener("click", function(){ if (idx < slides.length - 1) { idx++; render(); } });
      document.getElementById("btn-check").addEventListener("click", function(){
        checked = true;
        var sc = computeScore();
        var box = document.getElementById("score-box");
        box.style.display = "block";
        box.textContent = sc.total > 0
          ? "Kết quả: Đúng " + sc.correct + "/" + sc.total + " câu (" + Math.round((sc.correct / sc.total) * 100) + "%). Đã đồng bộ trạng thái hoàn thành với LMS."
          : "Đã ghi nhận hoàn thành bài học với hệ thống LMS.";
        syncScorm();
        render();
      });

      window.addEventListener("beforeunload", function(){ ELSScorm.terminate(); });
      render();
    })();
  </script>
</body>
</html>`;
}

// Sanitize lesson payload for SCORM: strip any student PII/recordings, keep clean pedagogical content
function sanitizeLessonForScorm(lesson: LessonProject): Record<string, unknown> {
  return {
    id: lesson.id,
    title: lesson.title,
    grade: lesson.grade,
    skill: lesson.skill,
    topic: lesson.topic,
    description: lesson.description,
    slides: lesson.slides.map((s) => ({
      id: s.id,
      title: stripHtmlToPlainText(s.title),
      subtitle: s.subtitle ? stripHtmlToPlainText(s.subtitle) : undefined,
      instruction: s.instruction ? stripHtmlToPlainText(s.instruction) : undefined,
      bullets: s.bullets?.map((b) => stripHtmlToPlainText(b)),
      passage: s.passage
        ? {
            title: stripHtmlToPlainText(s.passage.title || ''),
            paragraphs: s.passage.paragraphs.map((p) => stripHtmlToPlainText(p)),
          }
        : undefined,
      audio: s.audio?.transcript
        ? {transcript: stripHtmlToPlainText(s.audio.transcript), accent: s.audio.voiceAccent}
        : undefined,
      vocabItems: s.vocabItems?.map((v) => ({
        word: stripHtmlToPlainText(v.word),
        ipa: v.ipa,
        meaning: stripHtmlToPlainText(v.meaningVi),
      })),
      questions: s.questions?.map((q) => ({
        id: q.id,
        number: q.number,
        type: q.type,
        prompt: stripHtmlToPlainText(q.prompt),
        options: q.options?.map((o) => ({label: o.label, text: stripHtmlToPlainText(o.text)})),
        correctAnswer: typeof q.correctAnswer === 'string' ? q.correctAnswer : undefined,
        explanation: q.explanation ? stripHtmlToPlainText(q.explanation) : undefined,
      })),
    })),
  };
}

export async function exportLessonAsScormZip(
  lesson: LessonProject,
  version: ScormVersion = '1.2',
): Promise<void> {
  const zip = new JSZip();
  const cleanLesson = sanitizeLessonForScorm(lesson);

  zip.file('imsmanifest.xml', buildScormManifest(lesson, version));
  zip.file('scorm-api.js', buildScormApiJs(version));
  zip.file(
    'lesson-data.js',
    `window.ELS_SCORM_LESSON = ${JSON.stringify(cleanLesson, null, 2)};`,
  );
  zip.file('index.html', buildScormPlayerHtml(lesson, version));

  const blob = await zip.generateAsync({type: 'blob'});
  const safeName =
    lesson.title
      .replace(/[^a-zA-Z0-9\u00C0-\u1EF9\s_-]/g, '')
      .trim()
      .replace(/\s+/g, '_') || 'bai_giang';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}_SCORM_${version}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
