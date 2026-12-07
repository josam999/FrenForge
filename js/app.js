'use strict';
/* FrenForge — French course for Arabic speakers. Standalone app, own storage namespace. */
const NS = 'frenforge.v1';
const appEl = document.getElementById('app');
const backBtn = document.getElementById('backBtn');
const toastEl = document.getElementById('toast');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// option text often ends in its own full stop; don't add a second one
const dot = s => { const t = String(s == null ? '' : s).trim(); return /[.!?…]$/.test(t) ? t : t + '.'; };
const arDigits = s => String(s == null ? '' : s).replace(/[<>]/g, '').replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
let toastT = 0;
function toast(m) {
  toastEl.textContent = m; toastEl.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 2200);
}
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const yesterday = () => { const d = new Date(Date.now() - 864e5); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };

/* ---------------- state ---------------- */
function defaultState() {
  return { v: 1, xp: 0, streak: 0, lastDay: null, progress: {}, wrong: {}, review: [],
           drafts: {}, placement: null, listening: null, lastUnit: null,
           settings: { rate: 1 }, started: Date.now() };
}
const RATES = [0.8, 0.9, 1, 1.1];
const KEY_RE = /^[A-Za-z0-9:_-]{1,64}$/;
const isPlain = o => !!o && typeof o === 'object' && !Array.isArray(o);
const posInt = v => (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.min(Math.floor(v), 1e9) : null;
function cleanMap(o, val) {
  const out = {};
  if (!isPlain(o)) return out;
  for (const k of Object.keys(o)) { if (!KEY_RE.test(k)) continue; const c = val(o[k]); if (c !== undefined) out[k] = c; }
  return out;
}
/* Everything shown on screen can come from an imported file or from localStorage, and both are
   user-supplied. Only known keys with known shapes survive this; nothing is trusted verbatim. */
function sanitizeState(raw) {
  const d = defaultState();
  if (!isPlain(raw)) return d;
  const nx = posInt(raw.xp); if (nx !== null) d.xp = nx;
  const ns = posInt(raw.streak); if (ns !== null) d.streak = ns;
  if (typeof raw.lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastDay)) d.lastDay = raw.lastDay;
  const nst = posInt(raw.started); if (nst !== null) d.started = nst;
  if (typeof raw.lastUnit === 'string' && KEY_RE.test(raw.lastUnit)) d.lastUnit = raw.lastUnit;
  d.progress = cleanMap(raw.progress, v => Array.isArray(v) ? [0,1,2,3,4].map(i => !!v[i]) : undefined);
  d.wrong = cleanMap(raw.wrong, v => (isPlain(v) && typeof v.unitId === 'string' && KEY_RE.test(v.unitId))
    ? { unitId: v.unitId, ts: posInt(v.ts) || 0 } : undefined);
  if (Array.isArray(raw.review)) {
    d.review = raw.review.slice(0, 2000)
      .filter(r => isPlain(r) && typeof r.qid === 'string' && KEY_RE.test(r.qid) && typeof r.unitId === 'string' && KEY_RE.test(r.unitId))
      .map(r => ({ qid: r.qid, unitId: r.unitId, ts: posInt(r.ts) || 0 }));
  }
  d.drafts = cleanMap(raw.drafts, v => typeof v === 'string' ? v.slice(0, 5000) : undefined);
  if (isPlain(raw.settings) && RATES.indexOf(raw.settings.rate) >= 0) d.settings.rate = raw.settings.rate;
  if (isPlain(raw.placement) && typeof raw.placement.level === 'string' && KEY_RE.test(raw.placement.level) && Array.isArray(raw.placement.areas)) {
    const p = raw.placement;
    d.placement = {
      level: p.level, date: posInt(p.date) || 0, right: posInt(p.right) || 0, total: posInt(p.total) || 0,
      areas: p.areas.slice(0, 30).filter(isPlain).map(a => ({
        ar: typeof a.ar === 'string' ? a.ar.slice(0, 120) : '',
        right: posInt(a.right) || 0, total: posInt(a.total) || 0,
        weak: !!a.weak, conclusive: !!a.conclusive,
        units: Array.isArray(a.units) ? a.units.slice(0, 20)
          .filter(u => isPlain(u) && typeof u.level === 'string' && KEY_RE.test(u.level) && typeof u.unit === 'string' && KEY_RE.test(u.unit))
          .map(u => ({ level: u.level, unit: u.unit, label: typeof u.label === 'string' ? u.label.slice(0, 120) : '' })) : []
      }))
    };
  }
  for (const k of Object.keys(raw)) if (/^_done_[A-Za-z0-9:_-]{1,64}$/.test(k) && raw[k]) d[k] = 1;
  d.v = 1;
  return d;
}
let S = loadState();
function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(NS));
    if (raw && raw.v === 1) return sanitizeState(raw);
  } catch (e) {}
  return defaultState();
}
function saveState() { try { localStorage.setItem(NS, JSON.stringify(S)); } catch (e) {} paintBadges(); }
function paintBadges() {
  document.getElementById('xpBadge').textContent = arDigits(S.xp) + ' XP';
  document.getElementById('streakBadge').textContent = '🔥 ' + arDigits(S.streak);
}
function addXp(n) {
  S.xp += n;
  const t = today();
  if (S.lastDay !== t) { S.streak = (S.lastDay === yesterday()) ? (S.streak + 1) : 1; S.lastDay = t; }
  saveState();
}
function unitFlags(id) { return S.progress[id] || (S.progress[id] = [false,false,false,false,false]); }
function unitDone(id) { return unitFlags(id).every(Boolean); }
function setStep(id, i) { const f = unitFlags(id); if (!f[i]) { f[i] = true; addXp(5); } if (f.every(Boolean) && !S['_done_'+id]) { S['_done_'+id] = 1; addXp(15); toast('خلصت الوحدة 🎉'); } saveState(); }

/* ---------------- data ---------------- */
let LEVELS = null, AUDIO = {};
let AUDIO_READY = null, audioLoaded = false;
const courseCache = {};
async function getJSON(p) {
  const r = await fetch(p, { cache: 'no-cache' });
  if (!r.ok) throw new Error(p + ' ' + r.status);
  return r.json();
}
async function loadLevels() { if (!LEVELS) LEVELS = (await getJSON('content/levels.json')).levels; return LEVELS; }
async function loadLevel(id) {
  if (!courseCache[id]) courseCache[id] = await getJSON('content/' + id + '.json');
  return courseCache[id];
}
function loadAudioIndex() {
  if (AUDIO_READY) return AUDIO_READY;
  AUDIO_READY = (async () => {
    try {
      const idx = await getJSON('audio/index.json');
      if (idx && idx.levels) {
        const out = {};
        await Promise.all(Object.keys(idx.levels).map(async lv => {
          const cands = Array.isArray(idx.levels[lv]) ? idx.levels[lv] : [idx.levels[lv]];
          for (const c of cands) {
            try { const part = await getJSON(c); Object.assign(out, part); break; } catch (e) {}
          }
        }));
        AUDIO = out;
      } else { AUDIO = idx || {}; }
    } catch (e) { AUDIO = {}; }
    audioLoaded = true;
  })();
  return AUDIO_READY;
}


/* ---------------- unit audio bundles ---------------- */
// audio/units/<level>-u<NN>.b64 holds { sha1(text)[:12] : base64(mp3) } for one unit.
// Parts (-a..-e) are tried too, because a whole unit is too large for one editor commit.
const bundleCache = {};
async function sha12(t) {
  const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 12);
}
async function loadUnitBundle(level, n) {
  const key = level + '-u' + String(n).padStart(2, '0');
  if (bundleCache[key] !== undefined) return bundleCache[key];
  const map = {};
  const urls = ['audio/units/' + key + '.b64'];
  for (const suf of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) urls.push('audio/units/' + key + '-' + suf + '.b64');
  for (const u of urls) {
    try {
      const r = await fetch(u, { cache: 'no-store' });
      if (!r.ok) continue;
      const j = await r.json();
      for (const h in j) {
        if (map[h]) continue;
        const raw = atob(String(j[h]).replace(/\s+/g, ''));
        const a = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i);
        map[h] = URL.createObjectURL(new Blob([a], { type: 'audio/mpeg' }));
      }
    } catch (e) {}
  }
  bundleCache[key] = map;
  return map;
}
function unitTexts(u) {
  const out = [];
  const s = u.situation || {};
  (s.fr || []).forEach(x => out.push(x.fr));
  (u.vocab || []).forEach(v => { out.push(v.fr); if (v.ex) out.push(v.ex); });
  ((u.grammar || {}).examples || []).forEach(x => out.push(x.fr));
  return out.filter(Boolean);
}
async function attachUnitBundle(level, u) {
  try {
    if (!(u && u.n)) return;
    const map = await loadUnitBundle(level, u.n);
    for (const t of unitTexts(u)) {
      if (AUDIO[t]) continue;
      const h = await sha12(t);
      if (map[h]) AUDIO[t] = map[h];
    }
  } catch (e) {}
}

// the listening test and the placement audio questions have their own recordings, kept in one
// bundle so they work on a cold visit instead of depending on which unit bundles loaded first.
let extraAudioReady = null;
function attachExtraAudio(texts) {
  if (extraAudioReady) return extraAudioReady;
  extraAudioReady = (async () => {
    const map = {};
    for (let part = 1; part <= 8; part++) {
      try {
        const r = await fetch('audio/listening-' + part + '.b64', { cache: 'no-store' });
        if (!r.ok) continue;
        const j = await r.json();
        for (const k in j) map[k] = j[k];
      } catch (e) {}
    }
    for (const t of texts) {
      if (!t || AUDIO[t]) continue;
      const h = await sha12(t);
      if (!map[h]) continue;
      const raw = atob(String(map[h]).replace(/\s+/g, ''));
      const a = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i);
      AUDIO[t] = URL.createObjectURL(new Blob([a], { type: 'audio/mpeg' }));
    }
  })();
  return extraAudioReady;
}

const AUDIO_SETS = {"a1":[5009714,["audio/units/a1-u01.b64","audio/units/a1-u02.b64","audio/units/a1-u03-d.b64","audio/units/a1-u03.b64","audio/units/a1-u04.b64","audio/units/a1-u05-d.b64","audio/units/a1-u05.b64","audio/units/a1-u06.b64","audio/units/a1-u07.b64","audio/units/a1-u08-d.b64","audio/units/a1-u08.b64","audio/units/a1-u09-d.b64","audio/units/a1-u09.b64","audio/units/a1-u10-d.b64","audio/units/a1-u10.b64"]],"a2":[10301722,["audio/units/a2-u01-a.b64","audio/units/a2-u01-b.b64","audio/units/a2-u01-c.b64","audio/units/a2-u01.b64","audio/units/a2-u02-a.b64","audio/units/a2-u02-b.b64","audio/units/a2-u02-c.b64","audio/units/a2-u02.b64","audio/units/a2-u03-a.b64","audio/units/a2-u03-b.b64","audio/units/a2-u03-c.b64","audio/units/a2-u03.b64","audio/units/a2-u04-a.b64","audio/units/a2-u04-b.b64","audio/units/a2-u04-d.b64","audio/units/a2-u04.b64","audio/units/a2-u05-a.b64","audio/units/a2-u05-b.b64","audio/units/a2-u05-d.b64","audio/units/a2-u05.b64","audio/units/a2-u06-a.b64","audio/units/a2-u06-b.b64","audio/units/a2-u06-c.b64","audio/units/a2-u06.b64","audio/units/a2-u07-a.b64","audio/units/a2-u07-b.b64","audio/units/a2-u07.b64","audio/units/a2-u08-a.b64","audio/units/a2-u08-b.b64","audio/units/a2-u08-c.b64","audio/units/a2-u08.b64","audio/units/a2-u09-a.b64","audio/units/a2-u09-b.b64","audio/units/a2-u09-c.b64","audio/units/a2-u09.b64","audio/units/a2-u10-a.b64","audio/units/a2-u10-b.b64","audio/units/a2-u10-c.b64","audio/units/a2-u10-d.b64","audio/units/a2-u10.b64"]],"b1":[11683322,["audio/units/b1-u01-a.b64","audio/units/b1-u01-b.b64","audio/units/b1-u01-c.b64","audio/units/b1-u01.b64","audio/units/b1-u02-a.b64","audio/units/b1-u02-b.b64","audio/units/b1-u02-c.b64","audio/units/b1-u02.b64","audio/units/b1-u03-a.b64","audio/units/b1-u03-b.b64","audio/units/b1-u03-c.b64","audio/units/b1-u03.b64","audio/units/b1-u04-a.b64","audio/units/b1-u04-b.b64","audio/units/b1-u04-c.b64","audio/units/b1-u04-d.b64","audio/units/b1-u04.b64","audio/units/b1-u05-a.b64","audio/units/b1-u05-b.b64","audio/units/b1-u05-c.b64","audio/units/b1-u05-d.b64","audio/units/b1-u05.b64","audio/units/b1-u06-a.b64","audio/units/b1-u06-b.b64","audio/units/b1-u06-c.b64","audio/units/b1-u06-d.b64","audio/units/b1-u06.b64","audio/units/b1-u07-a.b64","audio/units/b1-u07-b.b64","audio/units/b1-u07-c.b64","audio/units/b1-u07-d.b64","audio/units/b1-u07.b64","audio/units/b1-u08-a.b64","audio/units/b1-u08-b.b64","audio/units/b1-u08-c.b64","audio/units/b1-u08.b64","audio/units/b1-u09-a.b64","audio/units/b1-u09-b.b64","audio/units/b1-u09-c.b64","audio/units/b1-u09.b64","audio/units/b1-u10-a.b64","audio/units/b1-u10-b.b64","audio/units/b1-u10-c.b64","audio/units/b1-u10-d.b64","audio/units/b1-u10.b64"]],"b2":[12221080,["audio/units/b2-u01-a.b64","audio/units/b2-u01-b.b64","audio/units/b2-u01-c.b64","audio/units/b2-u01.b64","audio/units/b2-u02-a.b64","audio/units/b2-u02-b.b64","audio/units/b2-u02-c.b64","audio/units/b2-u02.b64","audio/units/b2-u03-a.b64","audio/units/b2-u03-b.b64","audio/units/b2-u03-c.b64","audio/units/b2-u03.b64","audio/units/b2-u04-a.b64","audio/units/b2-u04-b.b64","audio/units/b2-u04-c.b64","audio/units/b2-u04-d.b64","audio/units/b2-u04.b64","audio/units/b2-u05-a.b64","audio/units/b2-u05-b.b64","audio/units/b2-u05-c.b64","audio/units/b2-u05-d.b64","audio/units/b2-u05.b64","audio/units/b2-u06-a.b64","audio/units/b2-u06-b.b64","audio/units/b2-u06-c.b64","audio/units/b2-u06-d.b64","audio/units/b2-u06.b64","audio/units/b2-u07-a.b64","audio/units/b2-u07-b.b64","audio/units/b2-u07-c.b64","audio/units/b2-u07.b64","audio/units/b2-u08-a.b64","audio/units/b2-u08-b.b64","audio/units/b2-u08-c.b64","audio/units/b2-u08-d.b64","audio/units/b2-u08.b64","audio/units/b2-u09-a.b64","audio/units/b2-u09-b.b64","audio/units/b2-u09-c.b64","audio/units/b2-u09.b64","audio/units/b2-u10-a.b64","audio/units/b2-u10-b.b64","audio/units/b2-u10-c.b64","audio/units/b2-u10-d.b64","audio/units/b2-u10.b64"]],"c1":[11829116,["audio/units/c1-u01-a.b64","audio/units/c1-u01-b.b64","audio/units/c1-u01-c.b64","audio/units/c1-u01.b64","audio/units/c1-u02-a.b64","audio/units/c1-u02-b.b64","audio/units/c1-u02-c.b64","audio/units/c1-u02.b64","audio/units/c1-u03-a.b64","audio/units/c1-u03-b.b64","audio/units/c1-u03-c.b64","audio/units/c1-u03.b64","audio/units/c1-u04-a.b64","audio/units/c1-u04-b.b64","audio/units/c1-u04-c.b64","audio/units/c1-u04.b64","audio/units/c1-u05-a.b64","audio/units/c1-u05-b.b64","audio/units/c1-u05-c.b64","audio/units/c1-u05.b64","audio/units/c1-u06-a.b64","audio/units/c1-u06-b.b64","audio/units/c1-u06-c.b64","audio/units/c1-u06.b64","audio/units/c1-u07-a.b64","audio/units/c1-u07-b.b64","audio/units/c1-u07-c.b64","audio/units/c1-u07.b64","audio/units/c1-u08-a.b64","audio/units/c1-u08-b.b64","audio/units/c1-u08-c.b64","audio/units/c1-u08.b64","audio/units/c1-u09-a.b64","audio/units/c1-u09-b.b64","audio/units/c1-u09-c.b64","audio/units/c1-u09.b64","audio/units/c1-u10-a.b64","audio/units/c1-u10-b.b64","audio/units/c1-u10-c.b64","audio/units/c1-u10.b64"]],"c2":[12827836,["audio/units/c2-u01-a.b64","audio/units/c2-u01-b.b64","audio/units/c2-u01-c.b64","audio/units/c2-u01.b64","audio/units/c2-u02-a.b64","audio/units/c2-u02-b.b64","audio/units/c2-u02-c.b64","audio/units/c2-u02-d.b64","audio/units/c2-u02.b64","audio/units/c2-u03-a.b64","audio/units/c2-u03-b.b64","audio/units/c2-u03-c.b64","audio/units/c2-u03.b64","audio/units/c2-u04-a.b64","audio/units/c2-u04-b.b64","audio/units/c2-u04-c.b64","audio/units/c2-u04.b64","audio/units/c2-u05-a.b64","audio/units/c2-u05-b.b64","audio/units/c2-u05-c.b64","audio/units/c2-u05-d.b64","audio/units/c2-u05.b64","audio/units/c2-u06-a.b64","audio/units/c2-u06-b.b64","audio/units/c2-u06-c.b64","audio/units/c2-u06-d.b64","audio/units/c2-u06.b64","audio/units/c2-u07-a.b64","audio/units/c2-u07-b.b64","audio/units/c2-u07-c.b64","audio/units/c2-u07-d.b64","audio/units/c2-u07.b64","audio/units/c2-u08-a.b64","audio/units/c2-u08-b.b64","audio/units/c2-u08-c.b64","audio/units/c2-u08.b64","audio/units/c2-u09-a.b64","audio/units/c2-u09-b.b64","audio/units/c2-u09-c.b64","audio/units/c2-u09-d.b64","audio/units/c2-u09.b64","audio/units/c2-u10-a.b64","audio/units/c2-u10-b.b64","audio/units/c2-u10-c.b64","audio/units/c2-u10-d.b64","audio/units/c2-u10.b64"]],"starter":[9274306,["audio/units/starter-u01-a.b64","audio/units/starter-u01-b.b64","audio/units/starter-u01.b64","audio/units/starter-u02-a.b64","audio/units/starter-u02-b.b64","audio/units/starter-u02.b64","audio/units/starter-u03-a.b64","audio/units/starter-u03-b.b64","audio/units/starter-u03.b64","audio/units/starter-u04-a.b64","audio/units/starter-u04-b.b64","audio/units/starter-u04-c.b64","audio/units/starter-u04.b64","audio/units/starter-u05-a.b64","audio/units/starter-u05-b.b64","audio/units/starter-u05.b64","audio/units/starter-u06-a.b64","audio/units/starter-u06-b.b64","audio/units/starter-u06-c.b64","audio/units/starter-u06.b64","audio/units/starter-u07-a.b64","audio/units/starter-u07-b.b64","audio/units/starter-u07.b64","audio/units/starter-u08-a.b64","audio/units/starter-u08-b.b64","audio/units/starter-u08.b64","audio/units/starter-u09-a.b64","audio/units/starter-u09-b.b64","audio/units/starter-u09-c.b64","audio/units/starter-u09.b64","audio/units/starter-u10-a.b64","audio/units/starter-u10-b.b64","audio/units/starter-u10.b64"]]};

/* ---------------- offline audio packs ---------------- */
// Per-level audio, downloaded on demand into its own cache so a level works with no network.
const AUDIO_CACHE = 'frenforge-audio-v1';
async function audioCached(level) {
  const set = AUDIO_SETS[level];
  const files = set ? set[1] : [];
  const out = { have: 0, total: files.length, bytes: 0, full: false };
  if (!files.length) return out;
  try {
    const c = await caches.open(AUDIO_CACHE);
    for (const p of files) {
      if (await c.match(p, { ignoreSearch: true })) { out.have++; out.bytes += 0; }
    }
  } catch (e) {}
  out.full = out.have === out.total;
  return out;
}
async function downloadLevelAudio(level, bar, label) {
  const set = AUDIO_SETS[level];
  if (!set) return;
  const total = set[1].length, bytes = set[0];
  let c;
  try { c = await caches.open(AUDIO_CACHE); } catch (e) { toast('التخزين مش متاح'); return; }
  let done = 0;
  for (const p of set[1]) {
    try {
      const hit = await c.match(p, { ignoreSearch: true });
      if (!hit) {
        const r = await fetch(p, { cache: 'no-store' });
        if (r && r.ok) await c.put(p, r.clone());
      }
    } catch (e) {}
    done++;
    if (bar) bar.style.width = Math.round(done / total * 100) + '%';
    if (label) label.textContent = arDigits(done) + ' من ' + arDigits(total) + ' ملف · ' + arDigits((bytes / 1048576).toFixed(1)) + ' م.ب';
  }
}

/* ---------------- add to home screen ---------------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function isStandalone() { return (matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
function installCard() {
  let inner;
  if (isStandalone()) {
    inner = '<p class="sub">التطبيق متثبت على الشاشة الرئيسية خلاص.</p>';
  } else if (installEvt) {
    inner = '<p class="sub">دوس الزرار وهتظهر أيقونة FrenForge على شاشتك الرئيسية.</p>' +
      '<button class="btn" data-act="install">أضف للشاشة الرئيسية</button>';
  } else {
    inner = '<p class="sub">من كروم على أندرويد: دوس على الثلاث نقط فوق ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p>' +
      '<p class="sub">من سفاري على الآيفون: دوس على زرار المشاركة ← «إضافة إلى الشاشة الرئيسية».</p>';
  }
  return '<div class="card"><h3>أضف للشاشة الرئيسية</h3>' + inner + '</div>';
}
async function audioCard() {
  const ids = (LEVELS || []).map(L => L.id).filter(id => AUDIO_SETS[id]);
  const rows = [];
  for (const id of ids) {
    const st = await audioCached(id);
    const mb = (AUDIO_SETS[id][0] / 1048576).toFixed(1);
    const nm = (LEVEL_INFO[id] && LEVEL_INFO[id].ar) || id;
    let state, right;
    if (st.full) { state = 'متشال بالكامل · ' + arDigits(mb) + ' م.ب'; right = '<span class="chip good">موجود</span>'; }
    else if (st.have) { state = 'جزء منه موجود (' + arDigits(st.have) + ' من ' + arDigits(st.total) + ') · ' + arDigits(mb) + ' م.ب'; right = '<button class="btn ghost" data-act="audiodl" data-lv="' + esc(id) + '">كمّل</button>'; }
    else { state = arDigits(mb) + ' م.ب'; right = '<button class="btn ghost" data-act="audiodl" data-lv="' + esc(id) + '">نزّل</button>'; }
    rows.push('<div class="row between" style="gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)">' +
      '<div style="min-width:0"><div style="font-weight:700">' + esc(nm) + '</div><div class="sub">' + state + '</div></div>' +
      '<div style="flex:0 0 auto">' + right + '</div></div>');
  }
  return '<div class="card"><h3>صوت أوفلاين</h3>' +
    '<p class="sub">نزّل تسجيلات مستوى كامل مرة واحدة، وبعدها وحداته تشتغل من غير نت.</p>' +
    rows.join('') +
    '<div class="mt" id="dlWrap" hidden><span class="bar"><i id="dlBar" style="width:0%"></i></span><div class="sub" id="dlLabel"></div></div></div>';
}
async function doAudioDownload(level) {
  const wrap = document.getElementById('dlWrap');
  if (wrap) wrap.hidden = false;
  await downloadLevelAudio(level, document.getElementById('dlBar'), document.getElementById('dlLabel'));
  toast('صوت المستوى اتنزل ✅');
  await viewSettings();
}
async function doInstall() {
  if (!installEvt) { toast('اتبع الخطوات المكتوبة تحت'); return; }
  installEvt.prompt();
  try { await installEvt.userChoice; } catch (e) {}
  installEvt = null;
  await viewSettings();
}

/* ---------------- audio ---------------- */
const player = new Audio();
let playingBtn = null;
function audioPath(text) { return AUDIO[text] || null; }
// some recordings ship as base64 text (.b64) because that is the upload route that works;
// decode once and reuse the blob URL.
const b64urls = {};
async function resolveSrc(p) {
  if (!/\.b64$/.test(p)) return p;
  if (b64urls[p]) return b64urls[p];
  const r = await fetch(p, { cache: 'force-cache' });
  if (!r.ok) throw new Error(p + ' ' + r.status);
  const raw = atob((await r.text()).replace(/\s+/g, ''));
  const u = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u], { type: 'audio/mpeg' }));
  b64urls[p] = url;
  return url;
}
async function play(text, btn) {
  const p = audioPath(text);
  if (!p) { toast('التسجيل مش متاح'); return; }
  let src;
  try { src = await resolveSrc(p); } catch (e) { toast('مش عارف أشغل التسجيل'); return; }
  if (playingBtn) playingBtn.classList.remove('on');
  playingBtn = btn || null;
  if (playingBtn) playingBtn.classList.add('on');
  player.src = src; player.playbackRate = S.settings.rate || 1;
  player.play().catch(() => toast('مش عارف أشغل التسجيل'));
}
player.addEventListener('ended', () => { if (playingBtn) { playingBtn.classList.remove('on'); playingBtn = null; } });

function spk(text) {
  const ok = !!audioPath(text);
  return '<button class="spk' + (ok ? '' : ' off') + '" data-act="play" data-text="' + esc(text) + '" aria-label="اسمع">' + (ok ? '🔊' : '🔇') + '</button>';
}

/* ---------------- routing ---------------- */
let ui = { qi: 0, picked: {}, placement: null };
function parseHash() {
  const h = (location.hash || '#/').replace(/^#/, '');
  return h.split('/').filter(Boolean);
}
async function render() {
  // no view paints play buttons until the audio index has resolved
  if (!audioLoaded) { try { await loadAudioIndex(); } catch (e) {} }
  const p = parseHash();
  appEl.classList.remove('short');
  paintBadges();
  backBtn.hidden = p.length === 0;
  document.querySelectorAll('#tabbar a').forEach(a => {
    const t = a.getAttribute('data-tab');
    a.classList.toggle('on', (t === 'home' && p.length === 0) || (t !== 'home' && p[0] === t));
  });
  try {
    if (p.length === 0) return await viewHome();
    if (p[0] === 'l') return await viewLevel(p[1]);
    if (p[0] === 'u') return await viewUnit(p[1], p[2], parseInt(p[3] || '1', 10));
    if (p[0] === 'review') return await viewReview();
    if (p[0] === 'placement') return await viewPlacement(p[1]);
    if (p[0] === 'listening') return await viewListening();
    if (p[0] === 'settings') return await viewSettings();
    appEl.innerHTML = '<div class="card">الصفحة مش موجودة. <a href="#/">الرئيسية</a></div>';
  } catch (e) {
    appEl.innerHTML = '<div class="card"><h3>حصلت مشكلة في التحميل</h3><p class="sub">' + esc(e.message) + '</p><a class="btn ghost" href="#/">رجوع للرئيسية</a></div>';
  }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);
backBtn.addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = '#/'));

/* ---------------- views ---------------- */
const LEVEL_COLORS = { starter: '#93c5fd', a1: '#60a5fa', a2: '#34d399', b1: '#f8b84e', b2: '#fb923c', c1: '#f472b6', c2: '#a78bfa' };

async function viewHome() {
  const levels = await loadLevels();
  let totalUnits = 0, doneUnits = 0, totalQ = 0;
  let html = '<div class="card">' +
    '<h2 style="margin-top:0">أهلاً 👋</h2>' +
    '<p class="sub" style="margin-bottom:0">كورس فرنساوي من الصفر لـ C2، بالعربي، بسبع مستويات و٧٠ وحدة. كل وحدة موقف حقيقي: كلمات، قاعدة، تدريب، وكتابة.</p>' +
    '</div>';
  const continueId = S.lastUnit;
  if (continueId) {
    html += '<a class="card row between" href="#/u/' + continueId.split(':')[0] + '/' + continueId.split(':')[1] + '/1" style="color:var(--txt)">' +
      '<div><div class="sub">كمّل من حيث ما وقفت</div><div style="font-weight:700">' + esc(continueId.split(':')[2] || '') + '</div></div>' +
      '<span style="font-size:22px">↩</span></a>';
  }
  html += '<h2>المستويات</h2><div class="grid">';
  for (const L of levels) {
    const c = await loadLevel(L.id);
    const units = c.units || [];
    totalUnits += units.length;
    const done = units.filter(u => unitDone(u.id)).length;
    doneUnits += done;
    totalQ += units.reduce((n, u) => n + (u.practice ? u.practice.length : 0), 0);
    const pct = units.length ? Math.round(done / units.length * 100) : 0;
    html += '<a class="lvl" href="#/l/' + L.id + '">' +
      '<span class="dot" style="background:' + (LEVEL_COLORS[L.id] || '#93c5fd') + '">' + esc(L.cefr) + '</span>' +
      '<span class="meta"><span class="nm">' + esc(L.titleAr) + '</span>' +
      '<span class="bl">' + esc(L.blurb) + '</span>' +
      '<span class="lc-foot"><span class="bar"><i style="width:' + pct + '%"></i></span>' +
      '<span class="lc-pct">' + arDigits(pct) + '٪</span></span></span></a>';
  }
  html += '</div>';
  html += '<h2>أدوات</h2><div class="grid">' +
    '<a class="item" href="#/placement"><span class="n">🎯</span><div><div>تحديد المستوى</div><div class="sub">اختبار يطلعلك مستواك ونقاط ضعفك</div></div></a>' +
    '<a class="item" href="#/listening"><span class="n">🎧</span><div><div>اختبار الاستماع</div><div class="sub">تسجيلات حقيقية من الكورس</div></div></a>' +
    '<a class="item" href="#/review"><span class="n">🔁</span><div><div>المراجعة</div><div class="sub">' + arDigits(S.review.length) + ' سؤال مستني</div></div></a>' +
    '</div>';
  appEl.innerHTML = html;
}

async function viewLevel(id) {
  const levels = await loadLevels();
  const L = levels.find(x => x.id === id);
  if (!L) throw new Error('مستوى غير معروف');
  const c = await loadLevel(id);
  const done = (c.units || []).filter(u => unitDone(u.id)).length;
  let html = '<h1>' + esc(L.titleAr) + ' <span class="sub">' + esc(L.cefr) + '</span></h1>' +
    '<p class="sub">' + esc(L.blurb) + '</p>' +
    '<div class="bar mb"><i style="width:' + Math.round(done / (c.units.length || 1) * 100) + '%"></i></div><div class="list">';
  for (const u of c.units) {
    const f = unitFlags(u.id), st = f.filter(Boolean).length;
    html += '<a class="item' + (unitDone(u.id) ? ' done' : '') + '" href="#/u/' + id + '/' + u.id + '/1">' +
      '<span class="n">' + (unitDone(u.id) ? '✓' : arDigits(u.n)) + '</span>' +
      '<div style="flex:1;min-width:0"><div style="font-weight:600">' + esc(u.titleAr) + '</div>' +
      '<div class="sub">' + esc(u.titleFr) + ' · ' + arDigits(st) + '/٥ خطوات</div></div></a>';
  }
  html += '</div>';
  appEl.innerHTML = html;
}

const STEP_NAMES = ['الموقف', 'الكلمات', 'القاعدة', 'تدريب', 'كتابة'];

async function viewUnit(levelId, unitId, step) {
  const c = await loadLevel(levelId);
  const u = (c.units || []).find(x => x.id === unitId);
  if (!u) throw new Error('وحدة غير موجودة');
  await attachUnitBundle(levelId, u);
  step = Math.min(5, Math.max(1, step || 1));
  S.lastUnit = levelId + ':' + unitId + ':' + u.titleAr; saveState();
  const flags = unitFlags(u.id);
  if (step === 4) { ui.qi = 0; ui.picked = {}; }
  let html = '<div class="sub">' + esc(u.titleFr) + '</div><h1>' + esc(u.titleAr) + '</h1>';
  html += '<div class="steps">';
  for (let i = 1; i <= 5; i++) {
    html += '<button data-act="step" data-i="' + i + '" class="' + (i === step ? 'on' : (flags[i-1] ? 'done' : '')) + '">' + (flags[i-1] ? '✓ ' : '') + STEP_NAMES[i-1] + '</button>';
  }
  html += '</div><div id="stepBody">';
  if (step === 1) html += stepSituation(u);
  if (step === 2) html += stepVocab(u);
  if (step === 3) html += stepGrammar(u);
  if (step === 4) html += stepPractice(u, 0);
  if (step === 5) html += stepWriting(u);
  html += '</div>';
  appEl.innerHTML = html;
  if (step === 4 && ui.picked[0] == null) appEl.classList.add('short');
  if (step === 1) setStep(u.id, 0);
  if (step === 2) setStep(u.id, 1);
  if (step === 3) setStep(u.id, 2);
  if (step === 5) setStep(u.id, 4);
  bindWriting(u);
}

function frLine(o) {
  return '<div class="row" style="align-items:flex-start;gap:10px;padding:8px 0">' + spk(o.fr) +
    '<div style="flex:1;min-width:0"><div class="fr">' + esc(o.fr) + '</div>' +
    (o.ar ? '<div class="ar">' + esc(o.ar) + '</div>' : '') + '</div></div>';
}
function stepSituation(u) {
  const s = u.situation || {};
  let h = '<div class="card"><div class="tag">الهدف</div><p style="margin:6px 0 0">' + esc(u.goal || '') + '</p></div>';
  if (s.ar && s.ar.length) h += '<div class="card">' + s.ar.map(p => '<p>' + esc(p) + '</p>').join('') + '</div>';
  if (s.fr && s.fr.length) h += '<div class="card"><h3>الموقف بالفرنساوي</h3>' + s.fr.map(frLine).join('') + '</div>';
  h += '<a class="btn" href="#/u/' + u._level + '/' + u.id + '/2">كمّل للكلمات</a>';
  return h;
}
function stepVocab(u) {
  let h = '<div class="card"><h3>كلمات الوحدة</h3>' + (u.vocab || []).map(v =>
    '<div class="voc">' + spk(v.fr) + '<div class="w"><div class="fr">' + esc(v.fr) + '</div>' +
    '<div class="ar">' + esc(v.ar) + '</div>' +
    (v.ex ? '<div class="fr" style="font-size:14px;font-weight:500;color:#cfd9ee;margin-top:2px">' + esc(v.ex) + '</div>' : '') +
    '</div></div>').join('') + '</div>';
  h += '<a class="btn" href="#/u/' + u._level + '/' + u.id + '/3">القاعدة</a>';
  return h;
}
function stepGrammar(u) {
  const g = u.grammar || {};
  let h = '<div class="card"><div class="tag">' + esc(g.titleFr || '') + '</div><h3>' + esc(g.titleAr || '') + '</h3>';
  if (g.bodyAr) h += '<p>' + esc(g.bodyAr) + '</p>';
  if (g.bodyFr) h += '<p class="fr" style="font-size:15px;font-weight:500;color:#cfd9ee">' + esc(g.bodyFr) + '</p>';
  h += '</div>';
  if (g.examples && g.examples.length) h += '<div class="card"><h3>أمثلة</h3>' + g.examples.map(frLine).join('') + '</div>';
  if (g.table) {
    h += '<div class="card"><table style="width:100%;border-collapse:collapse">' + g.table.map(r =>
      '<tr>' + r.map((c, i) => '<td style="padding:6px;border-bottom:1px solid #232d46;' + (i === 0 ? 'color:var(--dim);font-size:13px' : '') + '">' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table></div>';
  }
  h += '<a class="btn" href="#/u/' + u._level + '/' + u.id + '/4">تدريب</a>';
  return h;
}
function stepPractice(u, qi) {
  const qs = u.practice || [];
  if (!qs.length) return '<div class="card">مفيش أسئلة في الوحدة دي.</div>';
  const q = qs[qi];
  const answered = ui.picked[qi];
  let h = '<div class="card"><div class="sub mb">سؤال ' + arDigits(qi + 1) + ' من ' + arDigits(qs.length) + '</div>';
  h += '<div style="font-weight:600;margin-bottom:10px">' + esc(q.q) + '</div>';
  if (q.qFr) h += '<div class="fr mb" style="font-size:16px">' + esc(q.qFr) + '</div>';
  q.options.forEach((o, i) => {
    let cls = 'qopt';
    if (answered != null) { if (i === q.a) cls += ' ok'; else if (i === answered) cls += ' bad'; }
    h += '<button class="' + cls + '" data-act="opt" data-i="' + i + '"><span class="k">' + 'ABCD'[i] + '</span><span class="' + (q.ltr ? 'fr inline' : '') + '">' + esc(o) + '</span></button>';
  });
  if (answered != null) {
    h += '<div class="exp">' + (answered === q.a ? '✅ صح. ' : '❌ الإجابة الصح: ' + esc(dot(q.options[q.a])) + ' ') + esc(q.ex || '') + '</div>';
    h += '<div class="mt"><button class="btn" data-act="qnext" data-i="' + qi + '">' + (qi + 1 < qs.length ? 'السؤال اللي بعده' : 'خلصت التدريب') + '</button></div>';
  }
  h += '</div>';
  return h;
}
function stepWriting(u) {
  const w = u.writing || {};
  let h = '<div class="card"><h3>اكتب بنفسك</h3><p>' + esc(w.promptAr || '') + '</p>';
  if (w.hint) h += '<div class="note">' + esc(w.hint) + '</div>';
  h += '<div class="mt"><textarea id="draft" rows="5" placeholder="اكتب هنا…">' + esc(S.drafts[u.id] || '') + '</textarea></div>';
  if (w.sample) h += '<div class="mt"><button class="btn ghost sm" data-act="sample">شوف نموذج إجابة</button><div id="sampleBox" hidden class="card tight mt"><div class="fr">' + esc(w.sample) + '</div>' + (w.sampleAr ? '<div class="ar">' + esc(w.sampleAr) + '</div>' : '') + '</div></div>';
  h += '</div>';
  h += '<a class="btn" href="#/l/' + u._level + '">خلصت الوحدة</a>';
  return h;
}
function bindWriting(u) {
  const ta = document.getElementById('draft');
  if (!ta) return;
  let t = 0;
  ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { S.drafts[u.id] = ta.value; saveState(); }, 400); });
}

/* ---------------- placement ---------------- */
async function viewPlacement(sub) {
  if (sub === 'start') {
    try { await startPlacement(); } catch (e) { appEl.innerHTML = '<h1>تحديد المستوى</h1><div class="card">الاختبار مش جاهز على السيرفر لسه. جرّب تاني بعد شوية.</div>'; appEl.classList.add('short'); }
    return;
  }
  if (S.placement && sub !== 'redo') { renderPlacementResult(S.placement); return; }
  let h = '<h1>تحديد المستوى</h1><div class="card"><p>اختبار قصير يحدد مستواك ويقولك النقط اللي محتاجة شغل، وكل نقطة وراها وحدات تذاكرها.</p>' +
    '<p class="sub">الأسئلة بتتوزع على القواعد والمفردات والقراءة والاستماع، وكل نقطة ليها ٣ أسئلة على الأقل عشان الحكم يبقى حقيقي.</p>' +
    '<a class="btn" href="#/placement/start">ابدأ الاختبار</a></div>';
  if (S.placement) h += '<a class="btn ghost" href="#/placement/redo">اختبار جديد</a>';
  appEl.innerHTML = h;
  appEl.classList.add('short');
}
let PQ = null;
async function startPlacement() {
  if (!PQ) PQ = await getJSON('content/placement.json');
  await attachExtraAudio((PQ.questions || []).filter(q => q.audio).map(q => q.audio));
  ui.placement = { qi: 0, answers: {} };
  renderPlacementQuestion();
}
function renderPlacementQuestion() {
  const st = ui.placement, qs = PQ.questions, q = qs[st.qi];
  const answered = st.answers[st.qi];
  let h = '<div class="sub mb">سؤال ' + arDigits(st.qi + 1) + ' من ' + arDigits(qs.length) + '</div>';
  h += '<div class="card"><div class="tag">' + esc(areaLabel(q.area)) + '</div><div style="font-weight:600;margin:8px 0 10px">' + esc(q.q) + '</div>';
  if (q.qFr) h += '<div class="fr mb">' + esc(q.qFr) + '</div>';
  if (q.audio) h += '<div class="mb">' + spk(q.audio) + ' <span class="sub">اسمع ثم اختار</span></div>';
  q.options.forEach((o, i) => {
    let cls = 'qopt';
    if (answered != null) { if (i === q.a) cls += ' ok'; else if (i === answered) cls += ' bad'; }
    h += '<button class="' + cls + '" data-act="popt" data-i="' + i + '"><span class="k">' + 'ABCD'[i] + '</span><span class="' + (q.ltr ? 'fr inline' : '') + '">' + esc(o) + '</span></button>';
  });
  if (answered != null) h += '<div class="mt"><button class="btn" data-act="pnext">' + (st.qi + 1 < qs.length ? 'التالي' : 'شوف النتيجة') + '</button></div>';
  h += '</div>';
  appEl.innerHTML = h;
}
function areaLabel(id) { const a = (PQ.areas || []).find(x => x.id === id); return a ? a.ar : id; }
async function finishPlacement() {
  const qs = PQ.questions, ans = ui.placement.answers;
  const byArea = {};
  qs.forEach((q, i) => {
    const a = byArea[q.area] || (byArea[q.area] = { id: q.area, ar: areaLabel(q.area), total: 0, right: 0, units: (PQ.areas.find(x => x.id === q.area) || {}).units || [] });
    a.total++; if (ans[i] === q.a) a.right++;
  });
  const areas = Object.values(byArea).map(a => ({ id: a.id, ar: a.ar, total: a.total, right: a.right, units: a.units, conclusive: a.total >= 3, weak: a.total >= 3 ? (a.right / a.total < 0.7) : false }));
  const byLevel = {};
  qs.forEach((q, i) => { const l = byLevel[q.level] || (byLevel[q.level] = { t: 0, r: 0 }); l.t++; if (ans[i] === q.a) l.r++; });
  const order = ['starter','a1','a2','b1','b2','c1','c2'];
  let level = 'starter';
  for (const lv of order) { const s = byLevel[lv]; if (!s) continue; if (s.r / s.t >= 0.7) level = lv; else break; }
  const res = { level, areas, date: Date.now(), right: qs.filter((q, i) => ans[i] === q.a).length, total: qs.length };
  S.placement = res; addXp(20); saveState();
  renderPlacementResult(res);
}
const LEVEL_INFO = {
  starter: { ar: 'من الصفر', note: 'هتبدأ بالتحيات والأرقام والجمل القصيرة اللي تحتاجها في أي موقف يومي.' },
  a1: { ar: 'A1 مبتدئ', note: 'تفهم وتقول جمل بسيطة عن نفسك وعن حياتك اليومية.' },
  a2: { ar: 'A2 أساسي', note: 'تتعامل في المواقف اليومية: تسوق، سفر، مطعم، ومواعيد.' },
  b1: { ar: 'B1 متوسط', note: 'تشتغل بالإنجليزي… قصدي بالفرنساوي: إيميلات، اجتماعات قصيرة، وتعبّر عن رأيك.' },
  b2: { ar: 'B2 فوق المتوسط', note: 'تناقش موضوعات مركبة وتكتب نصوص واضحة ومفصلة.' },
  c1: { ar: 'C1 متقدم', note: 'تتكلم بطلاقة ومرونة، وتفهم النصوص الطويلة والأسلوب الرسمي.' },
  c2: { ar: 'C2 إتقان', note: 'مستوى قريب من الناطق الأصلي: دقة في الأسلوب والفروق الدقيقة.' }
};
function renderPlacementResult(res) {
  const info = LEVEL_INFO[res.level] || LEVEL_INFO.starter;
  const weak = res.areas.filter(a => a.weak), thin = res.areas.filter(a => !a.conclusive), strong = res.areas.filter(a => a.conclusive && a.right === a.total);
  let h = '<div class="verdict"><div class="sub">مستواك</div><div class="lv">' + esc(info.ar) + '</div>' +
    '<p style="margin:6px 0 0">' + esc(info.note) + '</p>' +
    '<div class="sub" style="margin-top:6px">' + arDigits(res.right) + ' من ' + arDigits(res.total) + ' صح</div></div>';
  h += '<h2>نقاط تحتاج شغل</h2>';
  if (!weak.length) h += '<div class="card">مفيش نقطة ضعف واضحة في الاختبار ده. جرّب مستوى أعلى.</div>';
  weak.forEach(a => {
    h += '<div class="card"><div class="row between"><div style="font-weight:700">' + esc(a.ar) + '</div><div class="sub">' + arDigits(a.right) + ' من ' + arDigits(a.total) + '</div></div>' +
      '<div class="chips mt">' + (a.units || []).map(u => '<a class="chip" href="#/u/' + u.level + '/' + u.unit + '/1">' + esc(u.label) + '</a>').join('') + '</div></div>';
  });
  if (strong.length) h += '<h2>قوي فيها</h2><div class="card"><div class="chips">' + strong.map(a => '<span class="chip good">' + esc(a.ar) + '</span>').join('') + '</div></div>';
  if (thin.length) h += '<div class="note">' + thin.map(a => esc(a.ar)).join('، ') + ' — عدد الأسئلة مش كفاية للحكم، فمش بنقول عليها ضعف.</div>';
  h += '<div class="mt"><a class="btn ghost" href="#/placement/redo">اختبار جديد</a></div>';
  appEl.innerHTML = h;
}

/* ---------------- listening ---------------- */
async function viewListening() {
  const L = await getJSON('content/listening.json');
  await attachExtraAudio((L.items || []).map(i => i.audio));
  ui.listening = ui.listening || { items: L.items, qi: 0, picked: {} };
  const st = ui.listening, q = st.items[st.qi];
  const answered = st.picked[st.qi];
  let h = '<h1>اختبار الاستماع</h1><div class="sub mb">سؤال ' + arDigits(st.qi + 1) + ' من ' + arDigits(st.items.length) + '</div>';
  h += '<div class="card"><div class="row mb">' + spk(q.audio) + '<span class="sub">اسمع التسجيل واختار</span></div>' +
    '<div style="font-weight:600;margin-bottom:10px">' + esc(q.q) + '</div>';
  q.options.forEach((o, i) => {
    let cls = 'qopt';
    if (answered != null) { if (i === q.a) cls += ' ok'; else if (i === answered) cls += ' bad'; }
    h += '<button class="' + cls + '" data-act="lopt" data-i="' + i + '"><span class="k">' + 'ABCD'[i] + '</span><span class="fr inline">' + esc(o) + '</span></button>';
  });
  if (answered != null) h += '<div class="exp">' + (answered === q.a ? '✅ صح. ' : '❌ الصح: ' + esc(dot(q.options[q.a])) + ' ') + esc(q.ex || '') + '</div>' +
    '<div class="mt"><button class="btn" data-act="lnext">' + (st.qi + 1 < st.items.length ? 'التالي' : 'خلصت') + '</button></div>';
  h += '</div>';
  appEl.innerHTML = h;
  if (answered == null) appEl.classList.add('short');
}

/* ---------------- review ---------------- */
async function viewReview() {
  if (!S.review.length) {
    appEl.innerHTML = '<h1>المراجعة</h1><div class="card">مفيش حاجة مستنية. أي سؤال تغلط فيه هيتحفظ هنا تلقائياً.</div>';
    appEl.classList.add('short');
    return;
  }
  const item = S.review[0];
  const [levelId, unitId] = item.unitId.split(':');
  const c = await loadLevel(levelId);
  const u = (c.units || []).find(x => x.id === unitId);
  const q = u && (u.practice || []).find(x => x.id === item.qid);
  if (!q) { S.review.shift(); saveState(); return viewReview(); }
  ui.reviewPicked = ui.reviewPicked && ui.reviewPicked.qid === item.qid ? ui.reviewPicked : { qid: item.qid };
  const answered = ui.reviewPicked.i;
  let h = '<h1>مراجعة</h1><div class="sub mb">' + arDigits(S.review.length) + ' سؤال مستني · ' + esc(u.titleAr) + '</div>';
  h += '<div class="card"><div style="font-weight:600;margin-bottom:10px">' + esc(q.q) + '</div>';
  if (q.qFr) h += '<div class="fr mb">' + esc(q.qFr) + '</div>';
  q.options.forEach((o, i) => {
    let cls = 'qopt';
    if (answered != null) { if (i === q.a) cls += ' ok'; else if (i === answered) cls += ' bad'; }
    h += '<button class="' + cls + '" data-act="ropt" data-i="' + i + '"><span class="k">' + 'ABCD'[i] + '</span><span class="' + (q.ltr ? 'fr inline' : '') + '">' + esc(o) + '</span></button>';
  });
  if (answered != null) h += '<div class="exp">' + (answered === q.a ? '✅ صح. ' : '❌ الصح: ' + esc(dot(q.options[q.a])) + ' ') + esc(q.ex || '') + '</div>' +
    '<div class="mt"><button class="btn" data-act="rnext">التالي</button></div>';
  h += '</div>';
  appEl.innerHTML = h;
}

/* ---------------- settings ---------------- */
async function viewSettings() {
  let h = '<h1>الإعدادات</h1><div class="card"><h3>سرعة التسجيل</h3><div class="chips">' +
    [0.8, 0.9, 1, 1.1].map(r => '<button class="chip' + (S.settings.rate === r ? ' good' : '') + '" data-act="rate" data-r="' + r + '">' + r + '×</button>').join('') + '</div></div>';
  h += installCard();
  h += await audioCard();
  h += '<div class="card"><h3>التقدم</h3><p class="sub">' + arDigits(S.xp) + ' XP · سلسلة ' + arDigits(S.streak) + ' يوم · ' + arDigits(S.review.length) + ' سؤال مراجعة</p>' +
    '<div class="grid"><button class="btn ghost" data-act="export">تصدير التقدم</button>' +
    '<button class="btn ghost" data-act="import">استيراد التقدم</button></div>' +
    '<input type="file" id="importFile" accept="application/json" hidden></div>';
  h += '<div class="card"><h3>الموقع</h3><p class="sub">FrenForge — كورس فرنساوي بالعربي. الصوت بصوت <span class="fr inline">ff_siwis</span> (Kokoro).</p>' +
    '<button class="btn ghost" data-act="reset">مسح كل التقدم</button></div>';
  appEl.innerHTML = h;
}

/* ---------------- events ---------------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.getAttribute('data-act');
  const p = parseHash();

  if (act === 'play') { play(b.getAttribute('data-text'), b); return; }

  if (act === 'step') { const i = b.getAttribute('data-i'); location.hash = '#/u/' + p[1] + '/' + p[2] + '/' + i; return; }

  if (act === 'opt') {
    const qi = ui.qi; if (ui.picked[qi] != null) return;
    const c = await loadLevel(p[1]); const u = c.units.find(x => x.id === p[2]); const q = u.practice[qi];
    const i = +b.getAttribute('data-i');
    ui.picked[qi] = i;
    if (i === q.a) { addXp(2); } else {
      S.wrong[q.id] = { unitId: p[1] + ':' + u.id, ts: Date.now() };
      if (!S.review.some(r => r.qid === q.id)) S.review.push({ qid: q.id, unitId: p[1] + ':' + u.id, ts: Date.now() });
      saveState();
    }
    document.getElementById('stepBody').innerHTML = stepPractice(u, qi);
    appEl.classList.remove('short');
    return;
  }
  if (act === 'qnext') {
    const c = await loadLevel(p[1]); const u = c.units.find(x => x.id === p[2]);
    const qi = +b.getAttribute('data-i');
    if (qi + 1 < u.practice.length) { ui.qi = qi + 1; document.getElementById('stepBody').innerHTML = stepPractice(u, qi + 1); appEl.classList.toggle('short', ui.picked[ui.qi] == null); }
    else { setStep(u.id, 3); toast('خلصت التدريب ✅'); location.hash = '#/u/' + p[1] + '/' + p[2] + '/5'; }
    return;
  }
  if (act === 'sample') { const box = document.getElementById('sampleBox'); if (box) box.hidden = !box.hidden; return; }

  if (act === 'popt') {
    const st = ui.placement; if (!st || st.answers[st.qi] != null) return;
    st.answers[st.qi] = +b.getAttribute('data-i'); renderPlacementQuestion(); return;
  }
  if (act === 'pnext') {
    const st = ui.placement;
    if (st.qi + 1 < PQ.questions.length) { st.qi++; renderPlacementQuestion(); } else { await finishPlacement(); }
    return;
  }
  if (act === 'lopt') {
    const st = ui.listening; if (st.picked[st.qi] != null) return;
    st.picked[st.qi] = +b.getAttribute('data-i');
    if (st.picked[st.qi] === st.items[st.qi].a) addXp(2);
    await viewListening(); return;
  }
  if (act === 'lnext') {
    const st = ui.listening;
    if (st.qi + 1 < st.items.length) { st.qi++; await viewListening(); }
    else { ui.listening = null; toast('خلصت اختبار الاستماع ✅'); addXp(15); location.hash = '#/'; }
    return;
  }
  if (act === 'ropt') {
    const item = S.review[0]; if (!item || ui.reviewPicked.i != null) return;
    const [levelId, unitId] = item.unitId.split(':');
    const c = await loadLevel(levelId); const u = c.units.find(x => x.id === unitId); const q = u.practice.find(x => x.id === item.qid);
    const i = +b.getAttribute('data-i');
    ui.reviewPicked = { qid: item.qid, i };
    if (i === q.a) { S.review = S.review.filter(r => r.qid !== item.qid); addXp(3); saveState(); }
    await viewReview(); return;
  }
  if (act === 'rnext') {
    if (S.review.length) { S.review.push(S.review.shift()); saveState(); }
    ui.reviewPicked = {}; await viewReview(); return;
  }
  if (act === 'install') { await doInstall(); return; }
  if (act === 'audiodl') { await doAudioDownload(b.getAttribute('data-lv')); return; }
  if (act === 'rate') { S.settings.rate = +b.getAttribute('data-r'); saveState(); await viewSettings(); return; }
  if (act === 'export') {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'frenforge-progress.json'; a.click(); return;
  }
  if (act === 'import') { document.getElementById('importFile').click(); return; }
  if (act === 'reset') {
    if (confirm('هيتشال كل تقدمك. متأكد؟')) { localStorage.removeItem(NS); S = defaultState(); saveState(); location.hash = '#/'; }
    return;
  }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'importFile') {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || j.v !== 1) throw new Error('ملف مش بتاع FrenForge');
      S = sanitizeState(j); saveState(); toast('اتستورد التقدم ✅'); location.hash = '#/';
    } catch (err) { toast('الملف مش صالح'); }
  }
});

/* ---------------- boot ---------------- */
(async function boot() {
  try {
    await Promise.all([loadLevels(), loadAudioIndex()]);
    // annotate units with their level for links
    for (const L of LEVELS) {
      const c = await loadLevel(L.id);
      (c.units || []).forEach(u => { u._level = L.id; });
    }
  } catch (e) { /* render() will show the error */ }
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
