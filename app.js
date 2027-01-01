'use strict';
/* وِرد — احفظ القرآن من موبايلك
   كل الكود هنا مكتوب لصالح صاحب التطبيق، والنص القرآني من مصحف حفص عن عاصم. */

const RECITERS = [
  { id:'alafasy',  name:'مشاري العفاسي',        folder:'Alafasy_128kbps' },
  { id:'husary',   name:'محمود خليل الحصري',    folder:'Husary_128kbps' },
  { id:'minshawy', name:'محمد صديق المنشاوي',   folder:'Minshawy_Murattal_128kbps' },
  { id:'basit',    name:'عبد الباسط عبد الصمد', folder:'Abdul_Basit_Murattal_192kbps' },
  { id:'hudhaify', name:'علي الحذيفي',          folder:'Hudhaify_128kbps' },
  { id:'maher',    name:'ماهر المعيقلي',        folder:'MaherAlMuaiqly128kbps' }
];
const TOTAL_VERSES = 6236;
const STORE_KEY = 'wird.v1';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const ar = n => String(n).replace(/[0-9]/g, d => AR_DIGITS[+d]);
const pad2 = n => String(n).padStart(2, '0');
const pad3 = n => String(n).padStart(3, '0');
const todayKey = (d = new Date()) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const monthKey = (d = new Date()) => d.getFullYear() + '-' + pad2(d.getMonth() + 1);
const vkey = (s, a) => s + ':' + a;
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

/* ---------------- state ---------------- */
function defaultState() {
  return {
    v: 1, name: '', reciter: 'alafasy', dailySize: 4,
    quizEnabled: true, quizTime: '21:00', lastQuizDate: '',
    cursor: { s: 1, a: 1 }, portion: null,
    memorized: {}, points: 0, month: monthKey(), monthPoints: 0,
    history: {}, createdAt: Date.now(), installHinted: false
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    const s = Object.assign(defaultState(), JSON.parse(raw));
    if (s.month !== monthKey()) { s.month = monthKey(); s.monthPoints = 0; }
    return s;
  } catch (e) { return defaultState(); }
}
let state = loadState();
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }

/* ---------------- quran data ---------------- */
let Q = null, IDX = null, JUZ_TOTAL = null;

async function loadQuran() {
  const res = await fetch('quran.json', { cache: 'force-cache' });
  if (!res.ok) throw new Error('quran.json ' + res.status);
  Q = await res.json();
  IDX = { at: new Map(), bySurah: new Map(), byPage: new Map() };
  JUZ_TOTAL = new Array(31).fill(0);
  Q.ayahs.forEach((v, i) => {
    IDX.at.set(vkey(v[0], v[1]), v);
    if (!IDX.bySurah.has(v[0])) IDX.bySurah.set(v[0], []);
    IDX.bySurah.get(v[0]).push(v);
    if (!IDX.byPage.has(v[3])) IDX.byPage.set(v[3], []);
    IDX.byPage.get(v[3]).push(v);
    JUZ_TOTAL[v[4]]++;
  });
}
const surahMeta = n => Q.surahs[n - 1];
const verseAt = (s, a) => IDX.at.get(vkey(s, a));
const surahName = n => (surahMeta(n) ? surahMeta(n).name : '');
const verseRef = (s, a) => surahName(s) + ' · ' + ar(a);
const juzOf = v => v[4];

/* ---------------- portion ---------------- */
function portionVerses(start, size) {
  const out = []; let s = start.s, a = start.a, page = null;
  while (out.length < size && s <= 114) {
    const v = verseAt(s, a);
    if (!v) { s++; a = 1; continue; }
    if (page === null) page = v[3];
    if (out.length > 0 && v[3] !== page) break;
    out.push(v); a++;
    if (a > surahMeta(s).count) { s++; a = 1; }
  }
  return out;
}
function ensurePortion() {
  const t = todayKey();
  if (state.portion && state.portion.date === t) {
    const list = portionList();
    if (list.length) return state.portion;
  }
  const start = state.cursor && verseAt(state.cursor.s, state.cursor.a) ? state.cursor : { s: 1, a: 1 };
  const list = portionVerses(start, state.dailySize);
  if (!list.length) return null;
  state.portion = { date: t, s: list[0][0], a: list[0][1], n: list.length };
  save();
  return state.portion;
}
function portionList() {
  const p = state.portion;
  if (!p) return [];
  const out = [];
  let s = p.s, a = p.a;
  for (let i = 0; i < p.n; i++) {
    const v = verseAt(s, a);
    if (!v) break;
    out.push(v);
    a++;
    if (a > surahMeta(s).count) { s++; a = 1; if (s > 114) break; }
  }
  return out;
}
function advanceCursor() {
  const p = state.portion;
  if (!p) return;
  let s = p.s, a = p.a + p.n;
  while (s <= 114 && a > surahMeta(s).count) { a -= surahMeta(s).count; s++; }
  if (s > 114) { s = 114; a = surahMeta(114).count; }
  state.cursor = { s, a };
  save();
}

/* ---------------- progress ---------------- */
const isMem = (s, a) => !!state.memorized[vkey(s, a)];
function markMemorized(list) {
  let added = 0;
  list.forEach(v => {
    const k = vkey(v[0], v[1]);
    if (!state.memorized[k]) { state.memorized[k] = Date.now(); added++; }
  });
  if (added) {
    state.points += added; state.monthPoints += added;
    const t = todayKey();
    const h = state.history[t] || { verses: 0, quiz: 0 };
    h.verses += added; state.history[t] = h;
  }
  save();
  return added;
}
function addQuizResult(correct, total) {
  const pts = correct * 2;
  state.points += pts; state.monthPoints += pts;
  state.lastQuizDate = todayKey();
  const t = todayKey();
  const h = state.history[t] || { verses: 0, quiz: 0 };
  h.quiz += 1; state.history[t] = h;
  save();
  return pts;
}
function memorizedCount() { return Object.keys(state.memorized).length; }
function stats() {
  const verses = memorizedCount();
  let surahs = 0;
  Q.surahs.forEach(s => {
    let all = true;
    for (let a = 1; a <= s.count; a++) if (!state.memorized[vkey(s.n, a)]) { all = false; break; }
    if (all) surahs++;
  });
  const juzMem = new Array(31).fill(0);
  Object.keys(state.memorized).forEach(k => {
    const [s, a] = k.split(':').map(Number);
    const v = verseAt(s, a);
    if (v) juzMem[v[4]]++;
  });
  let juz = 0;
  for (let j = 1; j <= 30; j++) if (JUZ_TOTAL[j] && juzMem[j] === JUZ_TOTAL[j]) juz++;
  return { verses, surahs, juz, pct: verses / TOTAL_VERSES, juzMem };
}
function streak() {
  let n = 0; const d = new Date();
  for (;;) {
    const k = todayKey(d);
    const h = state.history[k];
    if (h && (h.verses > 0 || h.quiz > 0)) { n++; d.setDate(d.getDate() - 1); }
    else if (n === 0 && k === todayKey()) { d.setDate(d.getDate() - 1); }
    else break;
  }
  return n;
}
function last7() {
  const out = []; const d = new Date();
  for (let i = 6; i >= 0; i--) {
    const dd = new Date(d); dd.setDate(d.getDate() - i);
    const k = todayKey(dd); const h = state.history[k] || { verses: 0, quiz: 0 };
    out.push({ k, verses: h.verses, quiz: h.quiz, label: new Intl.DateTimeFormat('ar-EG', { weekday: 'short' }).format(dd) });
  }
  return out;
}
function hijri() {
  try { return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); }
  catch (e) { return ''; }
}

/* ---------------- audio ---------------- */
const audioEl = $('#audio');
let queue = [], qIdx = 0, isPlaying = false, queueLabel = '', onQueueEnd = null;

function audioUrl(s, a) {
  const rec = RECITERS.find(r => r.id === state.reciter) || RECITERS[0];
  return 'https://everyayah.com/data/' + rec.folder + '/' + pad3(s) + pad3(a) + '.mp3';
}
function playQueue(list, label, onEnd) {
  queue = list.slice(); qIdx = 0; queueLabel = label || ''; onQueueEnd = onEnd || null;
  $('#player').hidden = false;
  playIndex(0);
}
function playIndex(i) {
  if (!queue.length) return stopPlayer();
  qIdx = Math.max(0, Math.min(i, queue.length - 1));
  const v = queue[qIdx];
  audioEl.src = audioUrl(v[0], v[1]);
  $('#playerTitle').textContent = queueLabel || surahName(v[0]);
  $('#playerSub').textContent = verseRef(v[0], v[1]) + ' · ' + ar(qIdx + 1) + '/' + ar(queue.length);
  $('#playerToggle').textContent = '⏸';
  isPlaying = true;
  audioEl.play().catch(() => { $('#playerToggle').textContent = '▶'; isPlaying = false; });
  document.dispatchEvent(new CustomEvent('wird:verse', { detail: v }));
}
function stopPlayer() {
  audioEl.pause(); audioEl.removeAttribute('src'); audioEl.load();
  isPlaying = false; $('#player').hidden = true;
  document.dispatchEvent(new CustomEvent('wird:verse', { detail: null }));
}
audioEl.addEventListener('ended', () => {
  if (qIdx + 1 < queue.length) playIndex(qIdx + 1);
  else { const cb = onQueueEnd; stopPlayer(); if (cb) cb(); }
});
audioEl.addEventListener('error', () => {
  toast('الصوت مش راضي يشتغل، اتأكد من النت');
  if (qIdx + 1 < queue.length) playIndex(qIdx + 1); else stopPlayer();
});

/* ---------------- ui bits ---------------- */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.hidden = false; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; el.classList.remove('show'); }, 2400);
}
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheetWrap').hidden = false; }
function closeSheet() { $('#sheetWrap').hidden = true; }
$('#sheetWrap').addEventListener('click', e => { if (e.target.dataset.close) closeSheet(); });

function setBar(title, sub) {
  $('#appbarTitle').textContent = title || 'وِرد';
  $('#appbarSub').textContent = sub || '';
}
function setTab(name) {
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
}

/* ---------------- router ---------------- */
const VIEWS = {};
let currentView = 'home';
function go(name, opts) {
  currentView = name;
  if (location.hash !== '#/' + name) { history.replaceState(null, '', '#/' + name); }
  setTab(name === 'quiz' ? 'home' : name);
  const fn = VIEWS[name] || VIEWS.home;
  const view = $('#view');
  view.innerHTML = '';
  fn(view, opts || {});
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}
window.addEventListener('hashchange', () => {
  const h = (location.hash || '').replace('#/', '');
  if (VIEWS[h] && h !== currentView) go(h);
});
$$('.tab').forEach(t => t.addEventListener('click', () => go(t.dataset.tab)));
$('#backBtn').addEventListener('click', () => go('home'));
$('#playerToggle').addEventListener('click', () => {
  if (isPlaying) { audioEl.pause(); isPlaying = false; $('#playerToggle').textContent = '▶'; }
  else { audioEl.play().then(() => { isPlaying = true; $('#playerToggle').textContent = '⏸'; }).catch(() => {}); }
});
$('#playerPrev').addEventListener('click', () => playIndex(qIdx - 1));
$('#playerNext').addEventListener('click', () => playIndex(qIdx + 1));
$('#playerClose').addEventListener('click', () => stopPlayer());

/* ---------------- boot ---------------- */
async function boot() {
  try {
    await loadQuran();
  } catch (e) {
    $('#splash').innerHTML = '<div class="splash-mark">وِرد</div><div class="splash-sub">محتاج نت أول مرة عشان ينزّل المصحف</div><button class="btn" style="margin-top:14px" onclick="location.reload()">جرّب تاني</button>';
    return;
  }
  ensurePortion();
  $('#splash').classList.add('hide');
  setTimeout(() => { $('#splash').style.display = 'none'; }, 600);
  const h = (location.hash || '').replace('#/', '');
  go(['home', 'mushaf', 'recite', 'progress', 'settings'].includes(h) ? h : 'home');
  maybeQuizPrompt();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update().catch(() => {})).catch(() => {});
  }
}
document.addEventListener('DOMContentLoaded', boot);

/* ================= HOME ================= */
VIEWS.home = function (view) {
  const p = ensurePortion();
  const list = portionList();
  const doneCount = list.filter(v => isMem(v[0], v[1])).length;
  const st = stats();
  const s = streak();
  const allDone = list.length > 0 && doneCount === list.length;
  setBar('وِرد', hijri() || 'ورد النهاردة');

  const versesHtml = list.map(v =>
    `<span class="ay ${isMem(v[0], v[1]) ? 'done' : ''}" data-play="${v[0]}:${v[1]}">${esc(v[2])} <span class="ayah-num">${ar(v[1])}</span></span> `
  ).join('');

  const first = list[0], last = list[list.length - 1];
  const range = first ? (first[0] === last[0] ? `الآية ${ar(first[1])} إلى ${ar(last[1])}` : `${verseRef(first[0], first[1])} → ${verseRef(last[0], last[1])}`) : '';

  view.innerHTML = `
    <div class="hero">
      <div class="hero-date">${esc(hijri())}</div>
      <div class="hero-title">ورد النهاردة</div>
      ${first ? `<div class="portion-meta">
        <span class="chip">سورة ${esc(surahName(first[0]))}</span>
        <span class="chip plain">${esc(range)}</span>
        <span class="chip plain">جزء ${ar(first[4])}</span>
      </div>` : ''}
    </div>

    ${list.length ? `
    <div class="card" style="padding:14px">
      <div class="page-frame">
        <div class="page-text" id="portionText">${versesHtml}</div>
      </div>
      <div class="progress-line"><i style="width:${list.length ? Math.round(doneCount / list.length * 100) : 0}%"></i></div>
      <div class="row-between">
        <span class="muted">${allDone ? 'خلصت ورد النهاردة ✓' : `خلصت ${ar(doneCount)} من ${ar(list.length)} آيات`}</span>
        <span class="muted">${Math.round(st.pct * 1000) / 10}% من المصحف</span>
      </div>
      <div class="actions">
        <button class="btn ghost" id="btnRead">
          <svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
          اقرأ
        </button>
        <button class="btn ghost" id="btnListen">
          <svg viewBox="0 0 24 24"><path d="M4 10v4h3l4 3V7L7 10z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 9.5a3.5 3.5 0 0 1 0 5M17.5 7a7 7 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
          اسمع
        </button>
        <button class="btn" id="btnRecite">
          <svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          سمّع
        </button>
      </div>
      ${allDone ? `<button class="btn gold block small" id="btnMore" style="margin-top:10px">عايز ورد زيادة النهاردة</button>` : ''}
    </div>` : `<div class="card empty"><div class="big">📖</div>اختار منين تبدأ من الإعدادات</div>`}

    <div class="card">
      <div class="row-between">
        <div class="streak">
          <span class="streak-fire">${s > 0 ? '🔥' : '🌱'}</span>
          <div>
            <b style="font-size:16px">${s > 0 ? ar(s) + ' يوم ورا بعض' : 'ابدأ سلسلتك النهاردة'}</b>
            <div class="muted">${s > 0 ? 'كمّل كل يوم ورد صغير' : 'ورد صغير كل يوم أحسن من كتير مرة واحدة'}</div>
          </div>
        </div>
        <button class="btn line small" id="btnQuizNow">اختبار</button>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat"><b>${ar(st.verses)}</b><span>آية محفوظة</span></div>
      <div class="stat"><b>${ar(st.surahs)}</b><span>سورة كاملة</span></div>
      <div class="stat"><b>${ar(st.juz)}</b><span>جزء كامل</span></div>
      <div class="stat"><b>${ar(state.points)}</b><span>نقطة</span></div>
    </div>
  `;

  $('#btnRead').onclick = () => { mushafPage = first ? first[3] : 1; go('mushaf'); };
  $('#btnListen').onclick = () => playQueue(list, 'ورد النهاردة');
  $('#btnRecite').onclick = () => go('recite');
  const more = $('#btnMore');
  if (more) more.onclick = () => {
    advanceCursor();
    state.portion = null; save(); ensurePortion(); go('home');
  };
  $('#btnQuizNow').onclick = () => startQuiz(true);
  $$('#portionText .ay').forEach(el => {
    el.onclick = () => {
      const [s, a] = el.dataset.play.split(':').map(Number);
      playQueue([verseAt(s, a)], surahName(s));
    };
  });
};

/* ================= MUSHAF ================= */
let mushafPage = null;
VIEWS.mushaf = function (view, opts) {
  const list = portionList();
  if (opts && opts.page) mushafPage = opts.page;
  if (mushafPage == null) mushafPage = list[0] ? list[0][3] : 1;
  mushafPage = Math.max(1, Math.min(604, mushafPage));
  setBar('المصحف', 'صفحة ' + ar(mushafPage) + ' · جزء ' + ar((IDX.byPage.get(mushafPage) || [[0, 0, '', 0, 1]])[0][4]));
  const verses = IDX.byPage.get(mushafPage) || [];
  const portionKeys = new Set(list.map(v => vkey(v[0], v[1])));
  let lastSurah = null;

  const rows = verses.map(v => {
    let head = '';
    if (v[0] !== lastSurah) {
      lastSurah = v[0];
      head = `<div class="surah-head">سورة ${esc(surahName(v[0]))}</div>`;
      if (v[1] === 1 && v[0] !== 1 && v[0] !== 9) {
        head += `<div class="center" style="font-family:Amiri,serif;font-size:19px;color:var(--gold);margin:-4px 0 8px">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>`;
      }
    }
    return head + `<div class="ayah-row ${portionKeys.has(vkey(v[0], v[1])) ? 'hl' : ''} ${isMem(v[0], v[1]) ? 'done' : ''}" data-v="${v[0]}:${v[1]}">
      <span class="num">${ar(v[1])}</span>
      <span class="txt">${esc(v[2])}</span>
    </div>`;
  }).join('');

  view.innerHTML = `
    <div class="mushaf-bar">
      <div class="mushaf-nav">
        <button class="btn line small" id="pPrev">السابقة</button>
        <button class="btn line small" id="pJump">انتقل</button>
        <button class="btn line small" id="pNext">التالية</button>
      </div>
      <span class="muted">${ar(mushafPage)} / ${ar(604)}</span>
    </div>
    <div class="card" style="padding:12px">
      <div class="page-frame">${rows || '<div class="empty">الصفحة فاضية</div>'}</div>
    </div>
    <div class="row" style="gap:8px">
      <button class="btn ghost small" id="playPage">اسمع الصفحة</button>
      <button class="btn ghost small" id="goPortion">ورد النهاردة</button>
    </div>
  `;
  $('#pPrev').onclick = () => { mushafPage--; go('mushaf'); };
  $('#pNext').onclick = () => { mushafPage++; go('mushaf'); };
  $('#playPage').onclick = () => playQueue(verses, 'صفحة ' + ar(mushafPage));
  $('#goPortion').onclick = () => { mushafPage = portionList()[0] ? portionList()[0][3] : 1; go('mushaf'); };
  $('#pJump').onclick = () => openJumpSheet();
  $$('.ayah-row').forEach(el => {
    el.onclick = () => {
      const [s, a] = el.dataset.v.split(':').map(Number);
      openVerseSheet(s, a);
    };
  });
};

function openJumpSheet() {
  const opts = Q.surahs.map(s => `<option value="${s.n}">${esc(s.name)} (${ar(s.count)})</option>`).join('');
  const juzOpts = Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}">جزء ${ar(i + 1)}</option>`).join('');
  openSheet(`
    <div class="grab"></div>
    <h3>انتقل لأي مكان</h3>
    <div class="field"><label>سورة</label><select id="jSurah">${opts}</select></div>
    <div class="field"><label>جزء</label><select id="jJuz">${juzOpts}</select></div>
    <div class="field"><label>صفحة (١ - ٦٠٤)</label><input type="number" id="jPage" min="1" max="604" inputmode="numeric"></div>
    <button class="btn block" id="jGo">افتح</button>
  `);
  $('#jSurah').onchange = e => { const s = +e.target.value; mushafPage = IDX.bySurah.get(s)[0][3]; closeSheet(); go('mushaf'); };
  $('#jJuz').onchange = e => {
    const j = +e.target.value;
    const v = Q.ayahs.find(x => x[4] === j);
    mushafPage = v[3]; closeSheet(); go('mushaf');
  };
  $('#jGo').onclick = () => {
    const p = Math.max(1, Math.min(604, +$('#jPage').value || 1));
    mushafPage = p; closeSheet(); go('mushaf');
  };
}

function openVerseSheet(s, a) {
  const v = verseAt(s, a);
  const mem = isMem(s, a);
  openSheet(`
    <div class="grab"></div>
    <h3>${esc(surahName(s))} · الآية ${ar(a)}</h3>
    <div class="page-text" style="font-size:20px;margin-bottom:14px">${esc(v[2])}</div>
    <div class="sheet-actions">
      <button class="btn ghost" id="vsPlay">▶ اسمع الآية</button>
      <button class="btn ghost" id="vsFrom">▶ اسمع من هنا للآخر</button>
      <button class="btn ${mem ? 'line' : 'gold'}" id="vsMem">${mem ? 'شيل علامة الحفظ' : '✓ علّمها محفوظة'}</button>
      <button class="btn line" id="vsStart">ابدأ الورد من هنا</button>
      <button class="btn line" id="vsRecite">سمّع الآية دي</button>
    </div>
  `);
  $('#vsPlay').onclick = () => { closeSheet(); playQueue([v], surahName(s)); };
  $('#vsFrom').onclick = () => {
    closeSheet();
    const rest = Q.ayahs.filter(x => (x[0] > s) || (x[0] === s && x[1] >= a)).slice(0, 40);
    playQueue(rest, surahName(s));
  };
  $('#vsMem').onclick = () => {
    if (isMem(s, a)) { delete state.memorized[vkey(s, a)]; save(); toast('اتشالت'); }
    else { markMemorized([v]); toast('✓ اتعلّمت محفوظة'); }
    closeSheet(); go(currentView === 'mushaf' ? 'mushaf' : 'home');
  };
  $('#vsStart').onclick = () => {
    state.cursor = { s, a };
    state.portion = null; save(); ensurePortion();
    closeSheet(); toast('وردك هيبدأ من هنا'); go('home');
  };
  $('#vsRecite').onclick = () => { closeSheet(); startRecite([v]); };
}

/* ================= PROGRESS ================= */
VIEWS.progress = function (view) {
  setBar('تقدمي', 'وصلت لفين');
  const st = stats();
  const s = streak();
  const days = last7();
  const max = Math.max(1, ...days.map(d => d.verses));
  const pct = Math.round(st.pct * 1000) / 10;
  const dash = 2 * Math.PI * 42;
  view.innerHTML = `
    <div class="card">
      <div class="ring-wrap">
        <svg class="ring" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="42" fill="none" stroke="#EDE7D7" stroke-width="9"/>
          <circle cx="50" cy="50" r="42" fill="none" stroke="#17564A" stroke-width="9" stroke-linecap="round"
            stroke-dasharray="${dash}" stroke-dashoffset="${dash * (1 - st.pct)}" transform="rotate(-90 50 50)"/>
        </svg>
        <div>
          <div style="font-weight:700;font-size:20px;color:var(--green)">${ar(pct)}٪ من المصحف</div>
          <div style="font-weight:700;font-size:16px">${ar(st.verses)} آية من ${ar(TOTAL_VERSES)}</div>
          <div class="muted">${ar(st.surahs)} سورة كاملة · ${ar(st.juz)} جزء كامل</div>
          <div class="muted">${s > 0 ? '🔥 ' + ar(s) + ' يوم ورا بعض' : 'لسه مفيش سلسلة'}</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">آخر ٧ أيام</div>
      <div class="bars">
        ${days.map(d => `<div class="b ${d.verses ? 'done' : ''}" style="height:${Math.max(4, d.verses / max * 100)}%" title="${d.verses}"><span>${d.label}</span></div>`).join('')}
      </div>
      <div style="height:14px"></div>
      <div class="muted">${days.reduce((n, d) => n + d.verses, 0)} آية الأسبوع ده · ${days.reduce((n, d) => n + d.quiz, 0)} اختبار</div>
    </div>

    <div class="card">
      <div class="card-title">لوحة الشهر</div>
      <div class="row-between" style="margin-bottom:6px">
        <span class="muted">شهر ${new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' }).format(new Date())}</span>
        <span class="badge">${ar(state.monthPoints)} نقطة</span>
      </div>
      <div id="lbBox"><div class="muted">بتحميل الترتيب…</div></div>
      <button class="btn ghost block small" id="lbShare" style="margin-top:10px">شارك نتيجتك</button>
    </div>

    <div class="card">
      <div class="card-title">آخر السور اللي بدأتها</div>
      <div id="recentBox"></div>
    </div>
  `;

  const bySurah = {};
  Object.keys(state.memorized).forEach(k => {
    const s = +k.split(':')[0];
    bySurah[s] = (bySurah[s] || 0) + 1;
  });
  const top = Object.keys(bySurah).map(Number).sort((a, b) => bySurah[b] - bySurah[a]).slice(0, 5);
  $('#recentBox').innerHTML = top.length ? top.map(s => {
    const m = surahMeta(s);
    const w = Math.round(bySurah[s] / m.count * 100);
    return `<div class="list-item"><span>${esc(m.name)}</span><span class="muted">${ar(bySurah[s])}/${ar(m.count)} · ${ar(w)}%</span></div>`;
  }).join('') : '<div class="muted">لسه محفظتش حاجة، ابدأ من ورد النهاردة.</div>';

  $('#lbShare').onclick = () => {
    const text = `أنا حفظت ${ar(st.verses)} آية من القرآن في تطبيق وِرد · ${ar(state.monthPoints)} نقطة الشهر ده`;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else { navigator.clipboard.writeText(text).then(() => toast('اتكتب في الحافظة')); }
  };
  loadLeaderboard();
};

function loadLeaderboard() {
  const box = $('#lbBox');
  if (!box) return;
  const me = { name: state.name || 'أنا', points: state.monthPoints };
  const saved = JSON.parse(localStorage.getItem('wird.lb') || '[]');
  const rows = saved.slice();
  if (!rows.some(r => r.me)) rows.push(Object.assign({ me: true }, me));
  rows.sort((a, b) => b.points - a.points);
  box.innerHTML = rows.map((r, i) => `
    <div class="lb-row ${r.me ? 'me' : ''}">
      <span class="lb-rank">${ar(i + 1)}</span>
      <span style="flex:1">${esc(r.name)}${r.me ? ' (انت)' : ''}</span>
      <b>${ar(r.points)}</b>
    </div>`).join('') + (rows.length < 2 ? '<div class="muted" style="margin-top:8px">لوحة الشهر على موبايلك. لما تحب تقيس نفسك مع أصحابك، ابعتلهم لينك التطبيق.</div>' : '');
}

/* ================= SETTINGS ================= */
VIEWS.settings = function (view) {
  setBar('إعدادات', 'ظبط التطبيق على مزاجك');
  const reciters = RECITERS.map(r => `<option value="${r.id}" ${state.reciter === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  const surahs = Q.surahs.map(s => `<option value="${s.n}" ${state.cursor.s === s.n ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  view.innerHTML = `
    <div class="card">
      <div class="card-title">الورد اليومي</div>
      <div class="field">
        <label>كام آية في اليوم؟</label>
        <input type="number" id="setSize" min="1" max="15" value="${state.dailySize}" inputmode="numeric">
        <div class="hint">الورد بيقف عند آخر صفحة، يعني مش بيتقسم على صفحتين.</div>
      </div>
      <div class="field">
        <label>تبدأ منين؟</label>
        <select id="setStart">${surahs}</select>
        <div class="hint">الورد الجاي هيبدأ من أول السورة دي.</div>
      </div>
      <div class="field">
        <label>القارئ</label>
        <select id="setReciter">${reciters}</select>
        <button class="btn line small" id="tryReciter" style="margin-top:8px">اسمع عينة</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">الاختبار المفاجئ</div>
      <div class="switch">
        <span>شغّل الاختبار</span>
        <input type="checkbox" id="setQuizOn" ${state.quizEnabled ? 'checked' : ''}>
      </div>
      <div class="field">
        <label>الميعاد</label>
        <input type="time" id="setQuizTime" value="${state.quizTime}">
        <div class="hint">لو فتحت التطبيق بعد الميعاد، هيبدأ اختبار قصير من اللي حفظته.</div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">اسمك</div>
      <div class="field">
        <label>الاسم اللي يظهر في لوحة الشهر</label>
        <input type="text" id="setName" value="${esc(state.name)}" placeholder="مثال: أحمد">
      </div>
    </div>

    <div class="card">
      <div class="card-title">حفظك</div>
      <button class="btn ghost block" id="btnExport">نزّل نسخة من تقدمك</button>
      <button class="btn line block" id="btnImport" style="margin-top:8px">رجّع نسخة</button>
      <div class="hint" style="margin-top:8px">تقدمك محفوظ على موبايلك. النسخة دي بترجّعه لو غيّرت الموبايل أو المتصفح.</div>
    </div>

    <div class="card">
      <div class="card-title">عن التطبيق</div>
      <div class="muted">وِرد — حفظ وتسميع القرآن، مجاني ومن غير إعلانات. المصحف كامل برواية حفص عن عاصم، والصوت من مكتبة كل القراء.</div>
      <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
        <button class="btn line small" id="btnReset">امسح كل حاجة</button>
        <a class="btn line small" href="landing.html">صفحة التطبيق</a>
      </div>
    </div>
  `;

  $('#setSize').onchange = e => {
    state.dailySize = Math.max(1, Math.min(15, +e.target.value || 4));
    state.portion = null; save(); ensurePortion(); toast('تمام، ورد النهاردة اتظبط');
  };
  $('#setStart').onchange = e => {
    const s = +e.target.value;
    state.cursor = { s, a: 1 }; state.portion = null; save(); ensurePortion();
    toast('الورد الجاي من سورة ' + surahName(s));
  };
  $('#setReciter').onchange = e => { state.reciter = e.target.value; save(); toast('اتغيّر القارئ'); };
  $('#tryReciter').onclick = () => playQueue([verseAt(1, 1), verseAt(1, 2)], 'عينة الصوت');
  $('#setQuizOn').onchange = e => { state.quizEnabled = e.target.checked; save(); };
  $('#setQuizTime').onchange = e => { state.quizTime = e.target.value || '21:00'; save(); };
  $('#setName').onchange = e => { state.name = e.target.value.trim().slice(0, 20); save(); };
  $('#btnExport').onclick = () => {
    const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'wird-backup-' + todayKey() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  $('#btnImport').onclick = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'application/json';
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const obj = JSON.parse(fr.result);
          if (!obj || typeof obj !== 'object' || !obj.memorized) throw new Error('bad');
          state = Object.assign(defaultState(), obj);
          save(); toast('رجعت نسختك ✓'); go('home');
        } catch (e) { toast('الملف مش مفهوم'); }
      };
      fr.readAsText(f);
    };
    inp.click();
  };
  $('#btnReset').onclick = () => {
    openSheet(`<div class="grab"></div><h3>تمسح كل حاجة؟</h3>
      <p class="muted">ده هيمسح المحفوظ والنقط والسلسلة. مش هينفع نرجّعها.</p>
      <div class="sheet-actions">
        <button class="btn" id="rsYes" style="background:var(--danger)">امسح</button>
        <button class="btn line" data-close="1">لا، خلاص</button>
      </div>`);
    $('#rsYes').onclick = () => {
      localStorage.removeItem(STORE_KEY);
      state = defaultState(); save(); closeSheet(); toast('اتمسح كله'); go('home');
    };
  };
};

/* ================= RECITE (تسميع) ================= */
let S = null; // session
let recog = null;

function normalizeWord(w) {
  return String(w)
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\u0621-\u064A]/g, '');
}
function loose(w) { return w.replace(/^(و|ف|ب|ل|ال|وال|فال|بال|لل)/, ''); }
function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = new Array(n + 1), cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[n];
}
function sim(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = Math.max(a.length, b.length);
  let s = 1 - lev(a, b) / m;
  const la = loose(a), lb = loose(b);
  if (la && lb) s = Math.max(s, 1 - lev(la, lb) / Math.max(la.length, lb.length));
  return s;
}
function isMatch(heard, expected) {
  const h = normalizeWord(heard), e = normalizeWord(expected);
  if (!h || !e) return false;
  if (h === e) return true;
  if (e.length >= 4 && h.length >= 4 && sim(h, e) >= 0.74) return true;
  if (h.length >= 4 && e.startsWith(h)) return true;
  if (e.length >= 4 && h.startsWith(e)) return true;
  return false;
}

function startRecite(list) {
  const src = (list && list.length) ? list : portionList();
  if (!src.length) { toast('مفيش ورد'); return; }
  S = { list: src, i: 0, listening: false, results: [] };
  go('recite');
}

VIEWS.recite = function (view) {
  if (!S) S = { list: portionList(), i: 0, listening: false, results: [] };
  const v = S.list[S.i];
  if (!v) { go('home'); return; }
  setBar('تسميع', 'سورة ' + surahName(v[0]) + ' · الآية ' + ar(v[1]));
  const words = v[2].split(/\s+/).filter(Boolean);
  S.words = words; S.revealed = words.map(() => 0); S.hints = 0; S.pos = 0; S.micOn = false;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  view.innerHTML = `
    <div class="verse-dots">${S.list.map((x, i) => `<i class="${i < S.i ? 'done' : i === S.i ? 'now' : ''}"></i>`).join('')}</div>
    <div class="recite-wrap">
      <div class="recite-words" id="reciteWords">
        ${words.map((w, i) => `<span class="w masked ${i === 0 ? 'next' : ''}" data-i="${i}">${esc(w)}</span>`).join(' ')}
      </div>
      <div class="heard" id="heardText">${SR ? 'دوس على الميكروفون واقرأ بالصوت' : 'المتصفح ده مش بيدعم التسميع بالصوت — دوس على الكلمة بعد ما تقولها'}</div>
      <div class="recite-status" id="reciteStatus"></div>
      <div class="mic-row">
        <button class="mic-btn" id="micBtn" aria-label="ابدأ التسميع">
          <svg viewBox="0 0 24 24" width="34" height="34"><rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </button>
        <div class="hint-row">
          <button class="btn line small" id="hintBtn">تلميح (٣)</button>
          <button class="btn line small" id="revealBtn">${SR ? 'وريني الكلمة' : 'الكلمة اللي بعدها'}</button>
        </div>
      </div>
    </div>
    <div class="row" style="gap:8px;justify-content:center;margin-top:6px">
      <button class="btn ghost small" id="playVerse">▶ اسمع الآية</button>
      <button class="btn line small" id="skipVerse">عدّي الآية</button>
    </div>
  `;

  const wordsEl = $('#reciteWords');
  const spans = $$('.w', wordsEl);
  function paint() {
    spans.forEach((el, i) => {
      const st = S.revealed[i];
      el.classList.toggle('masked', !st);
      el.classList.toggle('shown', !!st);
      el.classList.toggle('hinted', st === 2);
      el.classList.toggle('next', !st && i === S.pos);
    });
    const left = words.length - S.pos;
    $('#reciteStatus').textContent = left > 0 ? 'فاضل ' + ar(left) + ' كلمة' : 'تمام ✓';
  }
  paint();

  function revealNext(hinted) {
    if (S.pos >= words.length) return;
    S.revealed[S.pos] = hinted ? 2 : 1;
    if (hinted) S.hints++;
    S.pos++;
    paint();
    if (S.pos >= words.length) verseDone();
  }

  function verseDone() {
    stopMic();
    if (navigator.vibrate) navigator.vibrate(30);
    const hinted = S.revealed.filter(x => x === 2).length;
    S.results.push({ v, words: words.length, hinted });
    setTimeout(() => {
      if (S.i + 1 < S.list.length) { S.i++; go('recite'); }
      else finishRecite();
    }, 900);
  }

  function finishRecite() {
    const total = S.results.reduce((n, r) => n + r.words, 0);
    const hinted = S.results.reduce((n, r) => n + r.hinted, 0);
    const acc = total ? Math.round((total - hinted) / total * 100) : 0;
    const verses = S.results.map(r => r.v);
    const added = acc >= 70 ? markMemorized(verses) : 0;
    if (acc >= 70 && portionList().every(x => isMem(x[0], x[1]))) advanceCursor();
    const list = S; S = null;
    setBar('تسميع', 'خلصت');
    $('#view').innerHTML = `
      <div class="card center">
        <div style="font-size:44px">${acc >= 90 ? '🌟' : acc >= 70 ? '✅' : '💪'}</div>
        <h2 style="color:var(--green);margin:6px 0">${acc >= 70 ? 'سمّعت الورد' : 'لسه محتاج تكرار'}</h2>
        <p class="muted">${ar(list.results.length)} آية · دقة ${ar(acc)}% · ${ar(hinted)} تلميح</p>
        ${added ? `<p class="chip gold">+${ar(added)} نقطة</p>` : ''}
      </div>
      <button class="btn block" id="againBtn">سمّع تاني</button>
      <button class="btn ghost block" id="homeBtn" style="margin-top:8px">رجوع لوردي</button>
    `;
    $('#againBtn').onclick = () => startRecite(list.results.map(r => r.v));
    $('#homeBtn').onclick = () => go('home');
  }

  function handleHeard(text) {
    $('#heardText').textContent = 'سمعت: ' + text.trim().split(/\s+/).slice(-8).join(' ');
    const tokens = text.trim().split(/\s+/).filter(Boolean);
    let changed = false;
    for (const t of tokens) {
      if (S.pos >= words.length) break;
      if (isMatch(t, words[S.pos])) { S.revealed[S.pos] = 1; S.pos++; changed = true; }
      else if (S.pos + 1 < words.length && isMatch(t, words[S.pos + 1])) {
        S.revealed[S.pos] = 2; S.revealed[S.pos + 1] = 1; S.pos += 2; changed = true;
      }
    }
    if (changed) {
      paint();
      if (S.pos >= words.length) verseDone();
      else if (navigator.vibrate) navigator.vibrate(8);
    }
  }

  function stopMic() {
    S && (S.micOn = false);
    if (recog) { try { recog.onend = null; recog.stop(); } catch (e) {} recog = null; }
    const b = $('#micBtn'); if (b) b.classList.remove('on');
  }

  function startMic() {
    const SRr = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SRr) { toast('المتصفح ده مش بيدعم الصوت'); return; }
    try {
      recog = new SRr();
      recog.lang = 'ar-SA';
      recog.continuous = true;
      recog.interimResults = true;
      recog.maxAlternatives = 3;
      recog.onresult = ev => {
        let t = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const alts = ev.results[i];
          t += (alts[0] ? alts[0].transcript : '') + ' ';
        }
        handleHeard(t);
      };
      recog.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('لازم تسمح للميكروفون'); stopMic(); }
        else if (e.error === 'no-speech') { /* keep listening */ }
      };
      recog.onend = () => { if (S && S.micOn) { try { recog.start(); } catch (e) {} } };
      recog.start();
      S.micOn = true;
      $('#micBtn').classList.add('on');
    } catch (e) { toast('الصوت مش شغال هنا'); }
  }

  window.__wirdHeard = handleHeard;
  $('#micBtn').onclick = () => { if (S.micOn) stopMic(); else startMic(); };
  $('#hintBtn').onclick = () => {
    if (S.hints >= 3) { toast('التلميحات خلصت'); return; }
    revealNext(true);
    $('#hintBtn').textContent = 'تلميح (' + ar(Math.max(0, 3 - S.hints)) + ')';
  };
  $('#revealBtn').onclick = () => revealNext(true);
  $('#playVerse').onclick = () => playQueue([v], surahName(v[0]));
  $('#skipVerse').onclick = () => { S.results.push({ v, words: words.length, hinted: words.length }); if (S.i + 1 < S.list.length) { S.i++; go('recite'); } else finishRecite(); };
  spans.forEach(el => {
    el.onclick = () => {
      if (!el.classList.contains('masked')) return;
      const i = +el.dataset.i;
      if (i === S.pos) revealNext(false);
      else { S.revealed[i] = 1; paint(); }
    };
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopMic(); }, { once: true });
};

/* ================= QUIZ ================= */
let QZ = null;

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function memList() { return Object.keys(state.memorized).map(k => k.split(':').map(Number)); }

function startQuiz(manual) {
  const mem = memList();
  if (mem.length < 4) { toast('احفظ ٤ آيات الأول عشان الاختبار'); return; }
  const pool = mem.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const picked = pool.slice(0, Math.min(5, pool.length));
  const questions = picked.map((k, n) => buildQuestion(k, n % 3));
  QZ = { qs: questions, i: 0, correct: 0, answers: [] };
  go('quiz');
}

function tailOf(v) {
  const w = v[2].split(/\s+/).filter(Boolean);
  if (w.length < 4) return null;
  const cut = Math.max(1, Math.floor(w.length / 2));
  return w.slice(cut).join(' ');
}
function randVerse() { return Q.ayahs[Math.floor(Math.random() * Q.ayahs.length)]; }

function buildQuestion(k, type) {
  const [s, a] = k;
  const v = verseAt(s, a);
  const words = v[2].split(/\s+/).filter(Boolean);

  if (type === 0 && words.length > 3) {
    const cut = Math.max(1, Math.floor(words.length / 2));
    const head = words.slice(0, cut).join(' ');
    const right = words.slice(cut).join(' ');
    const opts = [right];
    let guard = 0;
    while (opts.length < 3 && guard++ < 60) {
      const cand = tailOf(randVerse());
      if (cand && cand !== right && !opts.includes(cand)) opts.push(cand);
    }
    while (opts.length < 3) opts.push(opts[0] + ' ' + opts[0]);
    return { type: 'كمّل الآية', prompt: head + ' …', options: shuffle(opts.slice(0, 3)), answer: right, verse: v };
  }

  if (type === 1 && words.length > 2) {
    const idx = 1 + Math.floor(Math.random() * (words.length - 2));
    const right = words[idx];
    const shown = words.map((w, i) => (i === idx ? '⬜' : w)).join(' ');
    const opts = [right];
    let guard = 0;
    while (opts.length < 3 && guard++ < 60) {
      const ow = randVerse()[2].split(/\s+/).filter(Boolean);
      const cand = ow[Math.floor(Math.random() * ow.length)];
      if (cand && cand !== right && !opts.includes(cand)) opts.push(cand);
    }
    while (opts.length < 3) opts.push('كلمة' + opts.length);
    return { type: 'الكلمة الناقصة', prompt: shown, options: shuffle(opts.slice(0, 3)), answer: right, verse: v };
  }

  const opts = [surahName(s)];
  let guard = 0;
  while (opts.length < 3 && guard++ < 60) {
    const n = 1 + Math.floor(Math.random() * 114);
    const nm = surahName(n);
    if (nm && !opts.includes(nm)) opts.push(nm);
  }
  return { type: 'من أي سورة؟', prompt: v[2], options: shuffle(opts), answer: surahName(s), verse: v };
}
function shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

VIEWS.quiz = function (view) {
  if (!QZ) { go('home'); return; }
  const q = QZ.qs[QZ.i];
  if (!q) { return quizResult(); }
  setBar('اختبار', 'سؤال ' + ar(QZ.i + 1) + ' من ' + ar(QZ.qs.length));
  view.innerHTML = `
    <div class="card">
      <div class="quiz-top"><span class="chip gold">${esc(q.type)}</span><span>${ar(QZ.i + 1)} / ${ar(QZ.qs.length)}</span></div>
      <div class="quiz-q">${esc(q.prompt)}</div>
      <div id="opts">${q.options.map((o, i) => `<button class="opt" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>
      <div class="muted center" id="quizFb" style="min-height:22px"></div>
    </div>
    <button class="btn block" id="quizNext" hidden>السؤال اللي بعده</button>
  `;
  $$('#opts .opt').forEach(btn => {
    btn.onclick = () => {
      const ok = btn.dataset.o === q.answer;
      $$('#opts .opt').forEach(b => {
        b.disabled = true;
        if (b.dataset.o === q.answer) b.classList.add('right');
      });
      if (!ok) btn.classList.add('wrong');
      if (ok) QZ.correct++;
      $('#quizFb').textContent = ok ? 'صح ✓' : 'الإجابة: ' + q.answer;
      const nx = $('#quizNext');
      nx.hidden = false;
      nx.onclick = () => { QZ.i++; go('quiz'); };
    };
  });
};

function quizResult() {
  const pts = addQuizResult(QZ.correct, QZ.qs.length);
  const c = QZ.correct, t = QZ.qs.length;
  QZ = null;
  setBar('اختبار', 'النتيجة');
  $('#view').innerHTML = `
    <div class="card center">
      <div style="font-size:46px">${c === t ? '🏆' : c >= t / 2 ? '✅' : '💪'}</div>
      <h2 style="color:var(--green);margin:6px 0">${ar(c)} من ${ar(t)}</h2>
      <p class="muted">${c === t ? 'ما شاء الله، كله صح' : c >= t / 2 ? 'كويس، كمّل كده' : 'راجع وردك وبعدين جرّب تاني'}</p>
      <p class="chip gold">+${ar(pts)} نقطة</p>
    </div>
    <button class="btn block" id="qAgain">اختبار تاني</button>
    <button class="btn ghost block" id="qHome" style="margin-top:8px">رجوع لوردي</button>
  `;
  $('#qAgain').onclick = () => startQuiz(true);
  $('#qHome').onclick = () => go('home');
}

function maybeQuizPrompt() {
  if (!state.quizEnabled) return;
  if (state.lastQuizDate === todayKey()) return;
  if (memorizedCount() < 4) return;
  const now = new Date();
  const [h, m] = (state.quizTime || '21:00').split(':').map(Number);
  const due = new Date(now); due.setHours(h || 21, m || 0, 0, 0);
  if (now < due) return;
  openSheet(`
    <div class="grab"></div>
    <h3>اختبار مفاجئ 🎯</h3>
    <p class="muted">حان ميعاد الاختبار. ٥ أسئلة سريعة من اللي حفظته — دقيقتين وخلاص.</p>
    <div class="sheet-actions">
      <button class="btn" id="qStart">يلا نبدأ</button>
      <button class="btn line" data-close="1">بعدين</button>
    </div>`);
  $('#qStart').onclick = () => { closeSheet(); startQuiz(false); };
}
