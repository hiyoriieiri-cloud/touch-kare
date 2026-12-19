'use strict';

// ===== タッチで反応する彼 =====
// 動きの中身(動画・セリフ・タイミング・段階)は config.json で決める。
// このファイルは「どう再生するか」だけを受け持つ。

const $ = (id) => document.getElementById(id);
const els = {
  stage: $('stage'), idle: $('idle'), react: $('react'), bubble: $('bubble'), bubbleImg: $('bubbleImg'),
  hint: $('hint'), promo: $('promo'), loading: $('loading'), debug: $('debug'),
};
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const SOAK = Number(params.get('soak')) || 0; // ?soak=8 → 8秒ごとに自動で反応(長時間テスト用)

let config = null;
const urls = {};          // 動画ファイル名 → メモリ上の動画(blob URL)
let busy = false;         // 反応中は true(タッチを無視)
const tapCounts = {};     // 段階(場所ごとに何回目のタッチか)
let lastTapAt = 0;
let reactionTotal = 0;    // 起動してからの反応回数
let currentSrc = '';
let promoTimer = 0;
const startedAt = Date.now();
const errors = [];

// ---------- 起動 ----------
start().catch((e) => {
  els.loading.textContent = '読み込みに失敗しました\n' + (e && e.message || e);
  logError(e);
});

async function start() {
  registerServiceWorker();
  config = await (await fetch('config.json', { cache: 'no-cache' })).json();

  document.documentElement.style.setProperty('--bg', config.background || '#ffe806');
  document.querySelector('meta[name="theme-color"]').content = config.background || '#ffe806';
  if (config.fit === 'cover') document.body.classList.add('cover');
  els.hint.textContent = config.hint || '';
  if (config.hintY != null) els.hint.style.top = config.hintY + '%';

  // 使う動画を全部メモリに読み込んでおく(切り替えが速く、ネットが切れても止まらない)
  const files = new Set([config.idle]);
  for (const r of Object.values(config.reactions)) {
    files.add(r.video);
    for (const l of r.lines || []) if (l.image) files.add(l.image);
  }
  let done = 0;
  await Promise.all([...files].map(async (f) => {
    urls[f] = await loadAsBlobUrl(f);
    els.loading.textContent = `読み込み中… ${++done}/${files.size}`;
  }));

  checkConfig();

  els.idle.src = urls[config.idle];
  els.idle.addEventListener('loadedmetadata', () => {
    const { videoWidth: w, videoHeight: h } = els.idle;
    if (w && h) document.documentElement.style.setProperty('--ar', `${w} / ${h}`);
  }, { once: true });
  await playSafe(els.idle);

  els.loading.hidden = true;
  showHint(true);
  bindInput();
  setInterval(watchdog, 3000);
  if (DEBUG) { els.debug.hidden = false; setInterval(updateDebug, 1000); updateDebug(); showAreas(); }
  if (SOAK) setInterval(() => react(), SOAK * 1000);
}

async function loadAsBlobUrl(file) {
  const res = await fetch(file);
  if (!res.ok) throw new Error(`${file} が見つかりません (${res.status})`);
  return URL.createObjectURL(await res.blob());
}

function checkConfig() {
  const ids = [...config.steps, ...((config.rare && config.rare.reactions) || [])];
  for (const a of config.areas || []) ids.push(...(a.steps || []));
  for (const id of ids.flat()) {
    if (!config.reactions[id]) throw new Error(`config.json: 反応「${id}」が reactions にありません`);
  }
  if (!config.steps.length) throw new Error('config.json: steps が空です');
}

// ---------- 入力 ----------
function bindInput() {
  els.stage.addEventListener('pointerdown', (e) => { e.preventDefault(); react(areaAt(e.clientX, e.clientY)); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); react(); }
  });
  // 拡大・長押しメニュー・スクロールを止める(アクセスガイド中の誤操作対策)
  for (const ev of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) {
    document.addEventListener(ev, (e) => e.preventDefault());
  }
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  // 画面が消えないように(対応している端末だけ)
  requestWakeLock();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      requestWakeLock();
      if (!busy) playSafe(els.idle);
    }
  });
}

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { /* 使えない端末では何もしない */ }
}

// ---------- 反応 ----------
// 触った場所が config.json の areas のどれに入っているか(動画の枠に対する%で判定)
function areaAt(clientX, clientY) {
  const box = document.getElementById('frame').getBoundingClientRect();
  const x = (clientX - box.left) / box.width * 100;
  const y = (clientY - box.top) / box.height * 100;
  return (config.areas || []).find((a) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) || null;
}

function pickReaction(area) {
  const now = Date.now();
  if (config.resetAfterSeconds && now - lastTapAt > config.resetAfterSeconds * 1000) {
    for (const k of Object.keys(tapCounts)) delete tapCounts[k];
  }
  lastTapAt = now;

  if (!area) {
    // 場所の決まっていないところ:レア反応 → 通常の段階
    const rare = config.rare || {};
    if (rare.reactions && rare.reactions.length && Math.random() < (rare.chance || 0)) {
      return rare.reactions[Math.floor(Math.random() * rare.reactions.length)];
    }
  }
  const key = area ? area.name : '';
  const steps = area ? area.steps : config.steps;
  const n = tapCounts[key] || 0;
  tapCounts[key] = n + 1;
  return pickOne(steps[Math.min(n, steps.length - 1)]);
}

// ["peek1", "peek2"] のように [ ] で囲んだところは、その中から完全にランダムで1つ選ぶ
// (同じものが続けて出ることもある)
function pickOne(step) {
  if (!Array.isArray(step)) return step;
  return step[Math.floor(Math.random() * step.length)];
}

function react(area = null) {
  if (busy) return;
  requestWakeLock();
  if (!els.promo.hidden) hidePromo();
  busy = true;

  const id = pickReaction(area);
  const r = config.reactions[id];
  const v = els.react;
  showHint(false);

  // play() はタッチの処理の中ですぐ呼ぶ(将来、音を入れたときにも再生が許可されるように)
  if (currentSrc !== r.video) { v.src = urls[r.video]; currentSrc = r.video; }
  else { v.currentTime = 0; }
  // 再生の速さ(1 = そのまま、0.8 = 少しゆっくり)
  v.defaultPlaybackRate = v.playbackRate = r.speed || 1;
  const fade = config.fadeSeconds ?? 0.3;
  v.style.transition = 'none';
  v.style.opacity = '0';

  let finished = false;
  let watchdogTimer = 0;
  let raf = 0;

  const finish = async () => {
    if (finished) return;
    finished = true;
    clearTimeout(watchdogTimer);
    cancelAnimationFrame(raf);
    v.removeEventListener('ended', finish);
    v.removeEventListener('error', finish);
    showBubble(null);

    // 待機ループを頭から再生 → 1コマ描かれてから反応動画を消す(フェードなし)
    els.idle.currentTime = 0;
    await playSafe(els.idle);
    await nextFrame(els.idle);
    v.style.transition = 'none';
    v.style.opacity = '0';
    v.pause();

    reactionTotal++;
    busy = false;
    const p = config.promo;
    if (p && p.enabled && reactionTotal % (p.everyNthReaction || 1) === 0) showPromo();
    else showHint(true);
  };

  v.addEventListener('ended', finish);
  v.addEventListener('error', finish);

  v.play().then(() => {
    v.style.transition = `opacity ${fade}s linear`;
    v.style.opacity = '1';
    // 再生が詰まって終わらない場合の保険(動画の長さ + 3秒)
    const limit = ((isFinite(v.duration) ? v.duration : 15) / (r.speed || 1) + 3) * 1000;
    watchdogTimer = setTimeout(() => { logError('反応動画が終わらないので打ち切り'); finish(); }, limit);
    const tick = () => {
      if (finished) return;
      updateBubble(r, v.currentTime);
      raf = requestAnimationFrame(tick);
    };
    tick();
  }).catch((e) => { logError(e); finish(); });
}

let shownLine = null;
function updateBubble(r, t) {
  const line = (r.lines || []).find((l) => t >= l.start && t < l.end) || null;
  if (line !== shownLine) showBubble(line);
}

// セリフを消すときは、ふわっと消す(style.css の fadeOut と同じ長さ)
const BUBBLE_FADE_MS = 450;
let bubbleFadeTimer = 0;

function showBubble(line) {
  shownLine = line;
  const b = els.bubble;
  const img = els.bubbleImg;
  clearTimeout(bubbleFadeTimer);
  if (!line) {
    const shown = [b, img].filter((e) => !e.hidden);
    for (const e of shown) e.classList.add('leaving');
    bubbleFadeTimer = setTimeout(() => {
      for (const e of shown) { e.hidden = true; e.classList.remove('leaving'); }
    }, BUBBLE_FADE_MS);
    return;
  }
  for (const e of [b, img]) { e.hidden = true; e.classList.remove('leaving'); }
  if (line.image) {
    // 画像の吹き出し
    img.src = urls[line.image];
    img.alt = line.text || '';
    img.style.left = (line.x ?? 66) + '%';
    img.style.top = (line.y ?? 6) + '%';
    img.style.width = (line.w ?? 30) + '%';
    img.hidden = false;
  } else {
    // 文字の吹き出し
    b.textContent = line.text;
    b.style.left = (line.x ?? 5) + '%';
    b.style.top = (line.y ?? 9) + '%';
    b.hidden = false;
  }
}

function showHint(on) { els.hint.hidden = !on || !config.hint; }

function showPromo() {
  const p = config.promo;
  els.promo.querySelector('.copy').textContent = p.copy || '';
  els.promo.querySelector('.title').textContent = p.title || '';
  const info = els.promo.querySelector('.info');
  info.replaceChildren(...(p.info || []).map((s) => Object.assign(document.createElement('div'), { textContent: s })));
  els.promo.hidden = false;
  promoTimer = setTimeout(hidePromo, (p.seconds || 6) * 1000);
}
function hidePromo() {
  clearTimeout(promoTimer);
  els.promo.hidden = true;
  if (!busy) showHint(true);
}

// ---------- 長時間運用の保険 ----------
// 待機ループが何かの拍子に止まっていたら再生し直す
function watchdog() {
  if (!busy && els.idle.paused && document.visibilityState === 'visible') {
    logError('待機ループが止まっていたので再開');
    playSafe(els.idle);
  }
}

async function playSafe(v) {
  try { await v.play(); } catch (e) { logError(e); }
}

function nextFrame(v) {
  return new Promise((resolve) => {
    if (v.requestVideoFrameCallback) {
      const t = setTimeout(resolve, 200);
      v.requestVideoFrameCallback(() => { clearTimeout(t); resolve(); });
    } else {
      setTimeout(resolve, 60);
    }
  });
}

// ---------- オフライン ----------
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('sw.js').catch(logError);
}

// ---------- 確認用表示(?debug) ----------
function logError(e) {
  const msg = (e && e.message) || String(e);
  errors.push(new Date().toLocaleTimeString() + ' ' + msg);
  if (errors.length > 5) errors.shift();
  console.warn(msg);
}

let offlineStatus = '確認中';
async function updateDebug() {
  const up = Math.floor((Date.now() - startedAt) / 1000);
  const hms = [Math.floor(up / 3600), Math.floor(up / 60) % 60, up % 60].map((n) => String(n).padStart(2, '0')).join(':');
  if (!window.isSecureContext) offlineStatus = '× この開き方ではオフライン不可(https で開く必要あり)';
  else if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    try {
      const keys = await caches.keys();
      let n = 0;
      for (const k of keys) n += (await (await caches.open(k)).keys()).length;
      offlineStatus = `○ 準備OK(保存済み ${n} ファイル)`;
    } catch { offlineStatus = '?'; }
  } else offlineStatus = '… 準備中(一度開き直すとOK)';
  els.debug.textContent = [
    `起動から ${hms}`,
    `反応 ${reactionTotal} 回 / 段階 ${Object.entries(tapCounts).map(([k, n]) => (k || 'ふつう') + ':' + n).join(' ') || '0'}`,
    `オフライン ${offlineStatus}`,
    `画面ロック防止 ${wakeLock ? '○' : '×'}`,
    SOAK ? `自動テスト ${SOAK}秒ごと` : '',
    ...errors.map((e) => '! ' + e),
  ].filter(Boolean).join('\n');
}

// ?debug のとき、触る場所の枠を赤い線で見せる
function showAreas() {
  const frame = document.getElementById('frame');
  for (const a of config.areas || []) {
    const d = document.createElement('div');
    d.className = 'area-debug';
    d.textContent = a.name;
    Object.assign(d.style, { left: a.x + '%', top: a.y + '%', width: a.w + '%', height: a.h + '%' });
    frame.appendChild(d);
  }
}
