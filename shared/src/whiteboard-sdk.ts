export interface InjectSDKOptions {
  mode?: 'preview' | 'play' | 'export';
  title?: string;
}

/**
 * Generates the zero-dependency, offline-ready Whiteboard Runtime SDK.
 * Baked into both live preview, whiteboard /play/:code, and exported standalone .html files.
 */
function buildSDKSnippet(options: InjectSDKOptions = {}): string {
  const mode = options.mode ?? 'play';
  const safeTitle = (options.title ?? '小学课堂互动游戏').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return `<!-- Whiteboard Classroom Runtime SDK -->
<style id="wb-sdk-style">
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }
  input, textarea {
    user-select: text;
    -webkit-user-select: text;
    touch-action: auto;
  }
  #wb-ctrl-root {
    position: fixed;
    top: 12px;
    right: 12px;
    z-index: 2147483640;
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  }
  #wb-ctrl-toggle {
    width: 44px;
    height: 44px;
    border-radius: 9999px;
    border: 2px solid rgba(255,255,255,0.75);
    background: rgba(15, 23, 42, 0.55);
    color: #fff;
    font-size: 20px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    backdrop-filter: blur(8px);
    box-shadow: 0 4px 14px rgba(0,0,0,0.2);
    transition: transform 0.15s ease, background 0.15s ease;
  }
  #wb-ctrl-toggle:hover, #wb-ctrl-toggle:active {
    background: rgba(15, 23, 42, 0.82);
    transform: scale(1.06);
  }
  #wb-ctrl-panel {
    display: none;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 9999px;
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(255,255,255,0.25);
    backdrop-filter: blur(10px);
    box-shadow: 0 8px 24px rgba(0,0,0,0.28);
  }
  #wb-ctrl-panel.open {
    display: flex;
  }
  .wb-ctrl-btn {
    border: none;
    background: rgba(255,255,255,0.14);
    color: #fff;
    padding: 8px 12px;
    border-radius: 9999px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }
  .wb-ctrl-btn:hover, .wb-ctrl-btn:active {
    background: rgba(255,255,255,0.28);
  }
  .wb-ctrl-badge {
    background: #ef4444;
    color: #fff;
    font-size: 12px;
    min-width: 18px;
    height: 18px;
    border-radius: 9999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 5px;
  }
  #wb-pause-overlay, #wb-summary-overlay {
    position: fixed;
    inset: 0;
    z-index: 2147483635;
    background: rgba(15, 23, 42, 0.78);
    backdrop-filter: blur(8px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 24px;
    font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  }
  #wb-pause-overlay.open, #wb-summary-overlay.open {
    display: flex;
  }
  .wb-modal-card {
    background: #ffffff;
    color: #0f172a;
    border-radius: 24px;
    padding: 28px 32px;
    max-width: 760px;
    width: 100%;
    max-height: 86vh;
    overflow-y: auto;
    box-shadow: 0 24px 60px rgba(0,0,0,0.35);
    text-align: center;
    touch-action: pan-y;
  }
  .wb-modal-title {
    font-size: 32px;
    font-weight: 800;
    margin: 0 0 8px 0;
  }
  .wb-modal-sub {
    font-size: 20px;
    color: #475569;
    margin: 0 0 20px 0;
  }
  .wb-mistake-list {
    text-align: left;
    margin: 16px 0 24px 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .wb-mistake-item {
    background: #fff7ed;
    border: 2px solid #fed7aa;
    border-radius: 14px;
    padding: 12px 16px;
    font-size: 20px;
    line-height: 1.5;
  }
  .wb-mistake-q {
    font-weight: 700;
    color: #1e293b;
  }
  .wb-mistake-meta {
    margin-top: 4px;
    font-size: 18px;
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }
  .wb-wrong-tag { color: #dc2626; font-weight: 600; }
  .wb-right-tag { color: #16a34a; font-weight: 700; }
  .wb-primary-btn {
    border: none;
    background: #2563eb;
    color: #fff;
    font-size: 22px;
    font-weight: 700;
    padding: 14px 32px;
    border-radius: 16px;
    cursor: pointer;
    margin: 6px;
  }
  .wb-secondary-btn {
    border: 2px solid #cbd5e1;
    background: #f8fafc;
    color: #334155;
    font-size: 20px;
    font-weight: 700;
    padding: 12px 26px;
    border-radius: 16px;
    cursor: pointer;
    margin: 6px;
  }
</style>
<script id="wb-sdk-script">
(function () {
  if (window.__WB_SDK_LOADED__) return;
  window.__WB_SDK_LOADED__ = true;

  var MODE = ${JSON.stringify(mode)};
  var GAME_TITLE = ${JSON.stringify(safeTitle)};
  var audioCtx = null;
  var restartHandler = null;
  var pauseHandler = null;
  var state = {
    muted: false,
    paused: false,
    mistakes: [],
    hasReportedError: false
  };

  function postHost(type, payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(Object.assign({ source: 'WB_SDK', type: type }, payload || {}), '*');
      }
    } catch (_) {}
  }

  // Prevent modal alert/confirm from locking iframe
  if (MODE === 'preview') {
    window.alert = function (msg) { postHost('WB_LOG', { message: String(msg) }); };
    window.confirm = function () { return true; };
    window.prompt = function () { return ''; };
  }

  // Runtime error probe
  window.addEventListener('error', function (ev) {
    state.hasReportedError = true;
    postHost('WB_RUNTIME_ERROR', {
      message: ev.message || 'Unknown script error',
      stack: ev.error && ev.error.stack ? String(ev.error.stack) : (ev.filename ? ev.filename + ':' + ev.lineno : '')
    });
  });

  window.addEventListener('unhandledrejection', function (ev) {
    state.hasReportedError = true;
    var reason = ev.reason;
    postHost('WB_RUNTIME_ERROR', {
      message: reason && reason.message ? String(reason.message) : String(reason || 'Unhandled promise rejection'),
      stack: reason && reason.stack ? String(reason.stack) : ''
    });
  });

  // Web Audio API zero-dependency synthesized SFX
  function getAudioCtx() {
    if (state.muted) return null;
    try {
      if (!audioCtx) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () {});
      }
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playTone(freq, startOffset, duration, type, volume) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var now = ctx.currentTime + (startOffset || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.22, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  var sfx = {
    click: function () { playTone(520, 0, 0.06, 'triangle', 0.14); },
    pop: function () { playTone(660, 0, 0.08, 'sine', 0.16); },
    tick: function () { playTone(880, 0, 0.04, 'square', 0.08); },
    correct: function () {
      playTone(523.25, 0, 0.12, 'sine', 0.24);
      playTone(659.25, 0.09, 0.14, 'sine', 0.24);
      playTone(783.99, 0.18, 0.22, 'triangle', 0.26);
    },
    wrong: function () {
      playTone(260, 0, 0.16, 'triangle', 0.2);
      playTone(205, 0.14, 0.24, 'triangle', 0.2);
    },
    win: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach(function (n, idx) {
        playTone(n, idx * 0.11, idx === 3 ? 0.45 : 0.16, 'triangle', 0.26);
      });
    }
  };

  function speak(text, lang) {
    if (state.muted || !text) return;
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      var utter = new SpeechSynthesisUtterance(String(text));
      utter.lang = lang || (/^[a-zA-Z0-9\\s.,?!'-]+$/.test(String(text)) ? 'en-US' : 'zh-CN');
      utter.rate = 0.92;
      utter.pitch = 1.05;
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function updateMistakeBadge() {
    var badge = document.getElementById('wb-mistake-badge');
    if (badge) {
      badge.textContent = String(state.mistakes.length);
      badge.style.display = state.mistakes.length > 0 ? 'inline-flex' : 'none';
    }
  }

  function renderSummaryModal(info) {
    var overlay = document.getElementById('wb-summary-overlay');
    if (!overlay) return;
    var card = overlay.querySelector('.wb-modal-card');
    if (!card) return;

    var hasScore = info && (info.score !== undefined || info.total !== undefined);
    var titleText = (info && info.title) || (hasScore ? '🎉 课堂挑战完成！' : '📋 本轮错题复盘');
    var subText = (info && info.message) || (hasScore
      ? ('本轮得分：' + (info.score ?? 0) + (info.total ? (' / ' + info.total) : ''))
      : (state.mistakes.length === 0 ? '太棒了！本轮还没有错题记录。' : ('共记录 ' + state.mistakes.length + ' 道易错题，一起来讲评吧：')));

    var listHtml = '';
    if (state.mistakes.length > 0) {
      listHtml = '<div class="wb-mistake-list">' + state.mistakes.map(function (m, idx) {
        return '<div class="wb-mistake-item">' +
          '<div class="wb-mistake-q">' + (idx + 1) + '. ' + escapeHtml(m.question) + '</div>' +
          '<div class="wb-mistake-meta">' +
            (m.chosen !== undefined ? '<span class="wb-wrong-tag">学生选择：' + escapeHtml(m.chosen) + '</span>' : '') +
            (m.answer !== undefined ? '<span class="wb-right-tag">正确答案：' + escapeHtml(m.answer) + '</span>' : '') +
          '</div>' +
          (m.note ? '<div style="margin-top:4px;font-size:16px;color:#475569;">提示：' + escapeHtml(m.note) + '</div>' : '') +
        '</div>';
      }).join('') + '</div>';
    } else if (hasScore) {
      listHtml = '<div style="font-size:22px;color:#16a34a;font-weight:700;margin:16px 0 24px;">🌟 全对零失误，给同学们鼓掌！</div>';
    }

    card.innerHTML =
      '<h2 class="wb-modal-title">' + escapeHtml(titleText) + '</h2>' +
      '<p class="wb-modal-sub">' + escapeHtml(subText) + '</p>' +
      listHtml +
      '<div>' +
        '<button type="button" class="wb-primary-btn" id="wb-sum-restart">🔄 再来一局</button>' +
        '<button type="button" class="wb-secondary-btn" id="wb-sum-close">关闭弹窗</button>' +
      '</div>';

    overlay.classList.add('open');

    var restartBtn = document.getElementById('wb-sum-restart');
    var closeBtn = document.getElementById('wb-sum-close');
    if (restartBtn) restartBtn.onclick = function () { overlay.classList.remove('open'); WB.restart(); };
    if (closeBtn) closeBtn.onclick = function () { overlay.classList.remove('open'); };
  }

  function setPaused(nextPaused) {
    state.paused = !!nextPaused;
    var overlay = document.getElementById('wb-pause-overlay');
    if (overlay) overlay.classList.toggle('open', state.paused);
    var pauseBtn = document.getElementById('wb-btn-pause');
    if (pauseBtn) pauseBtn.textContent = state.paused ? '▶️ 继续' : '⏸️ 暂停';
    if (typeof pauseHandler === 'function') {
      try { pauseHandler(state.paused); } catch (_) {}
    }
    postHost('WB_PAUSE_CHANGE', { paused: state.paused });
  }

  function setMuted(nextMuted) {
    state.muted = !!nextMuted;
    if (state.muted && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    var muteBtn = document.getElementById('wb-btn-mute');
    if (muteBtn) muteBtn.textContent = state.muted ? '🔇 已静音' : '🔊 声音';
    postHost('WB_MUTE_CHANGE', { muted: state.muted });
  }

  function requestFullscreen() {
    if (MODE === 'preview') {
      postHost('WB_REQUEST_FULLSCREEN', {});
      return;
    }
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
      } else {
        document.exitFullscreen && document.exitFullscreen();
      }
    } catch (_) {}
  }

  var WB = {
    sfx: sfx,
    speak: speak,
    get muted() { return state.muted; },
    get paused() { return state.paused; },
    get mistakes() { return state.mistakes.slice(); },
    recordMistake: function (item) {
      if (!item || !item.question) return;
      state.mistakes.push({
        question: String(item.question),
        chosen: item.chosen !== undefined ? String(item.chosen) : undefined,
        answer: item.answer !== undefined ? String(item.answer) : undefined,
        note: item.note ? String(item.note) : undefined
      });
      updateMistakeBadge();
      postHost('WB_MISTAKE', { count: state.mistakes.length, item: item });
    },
    clearMistakes: function () {
      state.mistakes = [];
      updateMistakeBadge();
    },
    showSummary: function (info) {
      sfx.win();
      renderSummaryModal(info || {});
      postHost('WB_GAME_OVER', { score: info && info.score, total: info && info.total, mistakeCount: state.mistakes.length });
    },
    reportScore: function (score, total) {
      postHost('WB_SCORE', { score: score, total: total });
    },
    onRestart: function (fn) { restartHandler = fn; },
    onPauseChange: function (fn) { pauseHandler = fn; },
    toggleMute: function () { setMuted(!state.muted); },
    togglePause: function () { setPaused(!state.paused); },
    restart: function () {
      setPaused(false);
      state.mistakes = [];
      updateMistakeBadge();
      var sum = document.getElementById('wb-summary-overlay');
      if (sum) sum.classList.remove('open');
      if (typeof restartHandler === 'function') {
        try { restartHandler(); return; } catch (_) {}
      }
      if (MODE === 'preview') {
        postHost('WB_REQUEST_RELOAD', {});
      } else {
        window.location.reload();
      }
    }
  };

  window.WB = WB;

  function mountControlBar() {
    if (document.getElementById('wb-ctrl-root')) return;

    var root = document.createElement('div');
    root.id = 'wb-ctrl-root';
    root.innerHTML =
      '<div id="wb-ctrl-panel">' +
        '<button type="button" class="wb-ctrl-btn" id="wb-btn-mute">🔊 声音</button>' +
        '<button type="button" class="wb-ctrl-btn" id="wb-btn-pause">⏸️ 暂停</button>' +
        '<button type="button" class="wb-ctrl-btn" id="wb-btn-mistakes">📋 错题 <span class="wb-ctrl-badge" id="wb-mistake-badge" style="display:none">0</span></button>' +
        '<button type="button" class="wb-ctrl-btn" id="wb-btn-restart">🔄 重来</button>' +
        '<button type="button" class="wb-ctrl-btn" id="wb-btn-fs">⛶ 全屏</button>' +
      '</div>' +
      '<button type="button" id="wb-ctrl-toggle" title="教师控场条">⚙️</button>';

    var pauseOverlay = document.createElement('div');
    pauseOverlay.id = 'wb-pause-overlay';
    pauseOverlay.innerHTML =
      '<div class="wb-modal-card" style="max-width:460px;">' +
        '<h2 class="wb-modal-title">⏸️ 课堂暂停中</h2>' +
        '<p class="wb-modal-sub">' + escapeHtml(GAME_TITLE) + ' · 老师讲解时间</p>' +
        '<button type="button" class="wb-primary-btn" id="wb-resume-btn">▶️ 继续游戏</button>' +
      '</div>';

    var summaryOverlay = document.createElement('div');
    summaryOverlay.id = 'wb-summary-overlay';
    summaryOverlay.innerHTML = '<div class="wb-modal-card"></div>';

    document.body.appendChild(root);
    document.body.appendChild(pauseOverlay);
    document.body.appendChild(summaryOverlay);

    var panel = document.getElementById('wb-ctrl-panel');
    var toggle = document.getElementById('wb-ctrl-toggle');
    toggle.onclick = function (e) {
      e.stopPropagation();
      panel.classList.toggle('open');
    };
    document.getElementById('wb-btn-mute').onclick = function () { WB.toggleMute(); };
    document.getElementById('wb-btn-pause').onclick = function () { WB.togglePause(); };
    document.getElementById('wb-resume-btn').onclick = function () { setPaused(false); };
    document.getElementById('wb-btn-mistakes').onclick = function () { renderSummaryModal({}); };
    document.getElementById('wb-btn-restart').onclick = function () { WB.restart(); };
    document.getElementById('wb-btn-fs').onclick = function () { requestFullscreen(); };
  }

  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== 'WB_HOST') return;
    if (d.type === 'SET_MUTE') setMuted(!!d.muted);
    if (d.type === 'TOGGLE_PAUSE') WB.togglePause();
    if (d.type === 'RESTART') WB.restart();
    if (d.type === 'SHOW_MISTAKES') renderSummaryModal({});
  });

  function onReady() {
    mountControlBar();
    // Blank-screen health probe for preview mode
    setTimeout(function () {
      if (state.hasReportedError) return;
      var textLen = (document.body.innerText || '').replace(/⚙️|声音|暂停|错题|重来|全屏|课堂暂停中|继续游戏/g, '').trim().length;
      var visualNodes = document.querySelectorAll('canvas, svg, button').length;
      if (textLen === 0 && visualNodes <= 6) {
        postHost('WB_BLANK_SCREEN', { message: '游戏画布加载后为空白，未检测到可交互内容。' });
      } else {
        postHost('WB_READY', { ok: true });
      }
    }, 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }
})();
</script>`;
}

export function injectWhiteboardSDK(html: string, options: InjectSDKOptions = {}): string {
  const sdk = buildSDKSnippet(options);
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, () => `${sdk}\n</head>`);
  }
  if (/<body[^>]*>/i.test(html)) {
    return html.replace(/<body[^>]*>/i, (m) => `${m}\n${sdk}`);
  }
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no">${sdk}</head><body>${html}</body></html>`;
}
