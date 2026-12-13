'use strict';
/* FrenForge — French course for Arabic speakers. Standalone app, own storage namespace. */
const NS = 'frenforge.v1';
const appEl = document.getElementById('app');
const backBtn = document.getElementById('backBtn');
const toastEl = document.getElementById('toast');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// option text often ends in its own full stop; don't add a second one
const dot = s => { const t = String(s == null ? '' : s).trim(); return /[.!?…]$/.test(t) ? t : t + '.'; };
/* Every number the app paints goes through here, and digits stay Western everywhere (EngForge
   and French both do the same). It keeps the <> strip that callers relied on, so it is a
   sanitiser for interpolated text, not a digit converter - the name says what it does. */
const num = s => String(s == null ? '' : s).replace(/[<>]/g, '');
/* Arabic counted noun: 1 -> its own form, 2 -> the dual, 3-10 -> plural, 0 and 11+ -> singular. */
function arCount(n, one, two, few, many) {
  n = Number(n) || 0;
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return num(n) + ' ' + few;
  return num(n) + ' ' + many;
}
const arReview = n => arCount(n, 'سؤال واحد مستني', 'سؤالين مستنيين', 'أسئلة مستنية', 'سؤال مستني');
const arDays = n => arCount(n, 'يوم واحد', 'يومين', 'أيام', 'يوم');
let toastT = 0;
function toast(m) {
  toastEl.textContent = m; toastEl.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 2200);
}
/* A save failure and the confirmation for the action that caused it can land in the same
   second, and the toast holds one message: the warning was being wiped by the tick that
   followed it, and saveWarned then stopped it from ever coming back. The warning gets its
   own line that stays until the page is reloaded. */
const SAVE_FAIL_MSG = 'مش قادر يحفظ تقدمك على الجهاز ده: المساحة مليانة أو التخزين مقفول.';
function saveBar(m) {
  let n = document.getElementById('saveWarn');
  if (!n) {
    n = document.createElement('div'); n.id = 'saveWarn';
    n.style.cssText = 'position:fixed;inset-inline:12px;top:calc(8px + env(safe-area-inset-top));z-index:99;background:#b42318;color:#fff;padding:10px 14px;border-radius:10px;font-size:14px;box-shadow:0 6px 20px rgba(0,0,0,.35)';
    document.body.appendChild(n);
  }
  n.textContent = m;
}
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const yesterday = () => { const d = new Date(Date.now() - 864e5); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };

/* ---------------- state ---------------- */
function defaultState() {
  return { v: 1, xp: 0, streak: 0, lastDay: null, progress: {}, wrong: {}, review: [],
           drafts: {}, placement: null, listening: null, lastUnit: null,
           settings: { rate: 1, translations: true }, started: Date.now() };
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
  if (isPlain(raw.settings) && typeof raw.settings.translations === 'boolean') d.settings.translations = raw.settings.translations;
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
let stateUnreadable = false;
let S = loadState();
let lastDraftUnit = null;
function loadState() {
  const text = (function () { try { return localStorage.getItem(NS); } catch (e) { return null; } })();
  try {
    const raw = JSON.parse(text);
    if (raw && raw.v === 1) return sanitizeState(raw);
  } catch (e) { if (text) stateUnreadable = true; }
  if (text && !stateUnreadable) stateUnreadable = true;
  if (stateUnreadable) { try { localStorage.setItem(NS + '.unreadable', text); } catch (e) {} }
  return defaultState();
}
let saveWarned = false;
function saveState() {
  try { localStorage.setItem(NS, JSON.stringify(S)); }
  catch (e) {
    if (!saveWarned) { saveWarned = true; saveBar(SAVE_FAIL_MSG); }
  }
  paintBadges();
}

/* A second tab holds its own copy of S and writes the whole thing back on the next
   answer, so the tab that writes last erases the other one's work: steps un-tick,
   XP goes backwards and drafts disappear. Merge what arrives instead, and write the
   merge only when it actually added something, so two tabs cannot bounce writes. */
function mergeState(raw) {
  const r = sanitizeState(raw);
  const before = JSON.stringify(S);
  S.xp = Math.max(S.xp || 0, r.xp || 0);
  if (!S.lastDay || (r.lastDay && r.lastDay > S.lastDay)) { S.lastDay = r.lastDay; S.streak = Math.max(S.streak || 0, r.streak || 0); }
  else if (S.lastDay === r.lastDay) S.streak = Math.max(S.streak || 0, r.streak || 0);
  Object.keys(r.progress || {}).forEach((id) => {
    const mine = unitFlags(id), theirs = r.progress[id] || [];
    for (let i = 0; i < 5; i++) if (theirs[i]) mine[i] = true;
  });
  const seen = new Set(S.review.map((x) => x.qid));
  (r.review || []).forEach((x) => { if (x && !seen.has(x.qid)) { S.review.push(x); seen.add(x.qid); } });
  S.review = S.review.slice(0, 2000);
  Object.keys(r.drafts || {}).forEach((id) => {
    const mine = S.drafts[id] || '', theirs = r.drafts[id] || '';
    if (theirs.length > mine.length) S.drafts[id] = theirs;
  });
  Object.keys(r).forEach((k) => { if (k.indexOf('_done_') === 0 && r[k]) S[k] = 1; });
  if (r.placement && (!S.placement || (r.placement.date || 0) > (S.placement.date || 0))) S.placement = r.placement;
  if (r.settings) S.settings = Object.assign({}, S.settings, r.settings);
  if (r.lastUnit && !S.lastUnit) S.lastUnit = r.lastUnit;
  return JSON.stringify(S) !== before;
}
window.addEventListener('storage', (e) => {
  if (e.key !== NS || !e.newValue) return;
  let raw;
  try { raw = JSON.parse(e.newValue); } catch (err) { return; }
  /* Write back only when the merge actually added something. Comparing our own serialised
     state against the incoming string never converges - the two tabs order keys differently -
     and two open tabs then rewrote each other's copy thousands of times a second. */
  const added = mergeState(raw);
  if (added) { try { localStorage.setItem(NS, JSON.stringify(S)); } catch (err) { if (!saveWarned) { saveWarned = true; saveBar(SAVE_FAIL_MSG); } } }
  paintBadges();
});
function paintBadges() {
  document.getElementById('xpBadge').textContent = num(S.xp) + ' XP';
  document.getElementById('streakBadge').textContent = '🔥 ' + num(S.streak);
}
function addXp(n) {
  S.xp += n;
  const t = today();
  /* A device clock that jumps backwards - a wrong date after a restart, a timezone or a flight
     crossing the date line - used to reset the streak to one. The streak only ever moves
     forward, so a day earlier than the last one we recorded changes nothing. */
  if (S.lastDay !== t && (!S.lastDay || t > S.lastDay)) {
    S.streak = (S.lastDay === yesterday()) ? (S.streak + 1) : 1;
    S.lastDay = t;
  }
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
/* The unit bundles that exist are listed in AUDIO_SETS, and they are not
   contiguous: a2-u04 has a, b and d. Probing a..h blindly cost six 404s on
   every unit a learner opened, so read the list and ask for those files only;
   fall back to probing when the level is not in the list. */
let BUNDLE_FILES = null;
function bundleFilesFor(key) {
  if (!BUNDLE_FILES) {
    BUNDLE_FILES = {};
    for (const lv in AUDIO_SETS) {
      for (const f of (AUDIO_SETS[lv] && AUDIO_SETS[lv][1]) || []) {
        const m = /audio\/units\/(.+?-u\d+)(?:-[a-z])?\.b64$/.exec(f);
        if (m) (BUNDLE_FILES[m[1]] = BUNDLE_FILES[m[1]] || []).push(f);
      }
    }
  }
  return BUNDLE_FILES[key] || null;
}
async function loadUnitBundle(level, n) {
  const key = level + '-u' + String(n).padStart(2, '0');
  if (bundleCache[key] !== undefined) return bundleCache[key];
  const map = {};
  const listed = bundleFilesFor(key);
  const urls = listed && listed.length ? listed.slice() : ['audio/units/' + key + '.b64'];
  if (!listed) for (const suf of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) urls.push('audio/units/' + key + '-' + suf + '.b64');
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
const extraAudioReady = {};
function attachExtraAudio(texts, level) {
  const key = level || '_';
  if (extraAudioReady[key]) return extraAudioReady[key];
  extraAudioReady[key] = (async () => {
    const map = {};
    const urls = [];
    for (let part = 1; part <= 8; part++) urls.push('audio/listening-' + part + '.b64');
    if (level) for (let part = 1; part <= 4; part++) urls.push('audio/listening/' + level + '-' + part + '.b64');
    await Promise.all(urls.map(async u => {
      try {
        const r = await fetch(u, { cache: 'no-store' });
        if (!r.ok) return;
        const j = await r.json();
        for (const k in j) map[k] = j[k];
      } catch (e) {}
    }));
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
  return extraAudioReady[key];
}

const AUDIO_SETS = {"starter":[7175117,["audio/starter/1-1f71e0f4ac9b.mp3","audio/units/starter-u01-a.b64","audio/units/starter-u01-b.b64","audio/units/starter-u02-a.b64","audio/units/starter-u02-b.b64","audio/units/starter-u03-a.b64","audio/units/starter-u03-b.b64","audio/units/starter-u04-a.b64","audio/units/starter-u04-b.b64","audio/units/starter-u04-c.b64","audio/units/starter-u05-a.b64","audio/units/starter-u05-b.b64","audio/units/starter-u06-a.b64","audio/units/starter-u06-b.b64","audio/units/starter-u06-c.b64","audio/units/starter-u07-a.b64","audio/units/starter-u07-b.b64","audio/units/starter-u08-a.b64","audio/units/starter-u08-b.b64","audio/units/starter-u09-a.b64","audio/units/starter-u09-b.b64","audio/units/starter-u09-c.b64","audio/units/starter-u10-a.b64","audio/units/starter-u10-b.b64","starter/10-8e06aa5d1ef1.mp3","starter/100-edd09a486e08.mp3","starter/101-6f76f2d2af86.mp3","starter/101-ededd9a761bc.mp3","starter/102-6f9dd233b713.mp3","starter/102-ee8db7206492.mp3","starter/103-707a62b12254.mp3","starter/103-ee9dc674cb45.mp3","starter/104-707b42b1d83d.mp3","starter/104-f03c55523116.mp3","starter/106-728ff66f6d2d.mp3","starter/107-72988ef4dc0d.mp3","starter/108-73bb025311c6.mp3","starter/109-768cf22ea2cf.mp3","starter/109-fa9827d7964f.mp3","starter/11-8f5e6645aed7.mp3","starter/110-faa00b144e19.mp3","starter/111-79772fc5a2d3.mp3","starter/111-fab6d8ee14da.mp3","starter/112-7d115ffe2cca.mp3","starter/112-fbd0b3f6cbbe.mp3","starter/113-7d409ee8a2fd.mp3","starter/113-fc5ed9f5c6ff.mp3","starter/114-fca830ad9c23.mp3","starter/115-800095f69f2f.mp3","starter/115-fd4afcbc74c5.mp3","starter/116-80bea3e57a03.mp3","starter/117-818214d2b3f5.mp3","starter/118-81defc105623.mp3","starter/119-826754c3250c.mp3","starter/12-8faaa8647c6f.mp3","starter/13-91d0aeb88398.mp3","starter/15-93e048461900.mp3","starter/16-9473d93666ab.mp3","starter/17-950d07b40f13.mp3","starter/18-98cb57f3a3bf.mp3","starter/19-033792183877.mp3","starter/19-99e7a99d871b.mp3","starter/2-87601edc3858.mp3","starter/20-056892f02f21.mp3","starter/20-9aad80c9c632.mp3","starter/21-0808744ad821.mp3","starter/21-9cd69eabb32f.mp3","starter/22-9efef82332d7.mp3","starter/23-0bb35c1738ff.mp3","starter/24-9f98291e4410.mp3","starter/25-0e92265ba8f2.mp3","starter/25-9fc634bffbf8.mp3","starter/26-1132ca0504b3.mp3","starter/26-9fe7d9af6aa4.mp3","starter/28-12390d02c693.mp3","starter/28-a249f75b669a.mp3","starter/29-a3447e5c178a.mp3","starter/3-876855ceef2b.mp3","starter/30-16df9bcb5558.mp3","starter/31-170920e178da.mp3","starter/32-17a6277ca71a.mp3","starter/32-a711817ad984.mp3","starter/33-18b20350aebe.mp3","starter/33-a89bcd18e3ff.mp3","starter/34-18f5730d053d.mp3","starter/34-a9e5fe0cc389.mp3","starter/35-195a8aa62777.mp3","starter/35-aaa094fc2588.mp3","starter/36-aadb5821679b.mp3","starter/37-1b315f449603.mp3","starter/37-ac2302fca9c9.mp3","starter/38-1bfbdf35b135.mp3","starter/38-ada10abe0de9.mp3","starter/40-1cc34683d45b.mp3","starter/40-af2ef2061915.mp3","starter/41-1e2ccfa93111.mp3","starter/41-b0e10111f9ae.mp3","starter/42-1ea5ba2b1727.mp3","starter/42-b37b5a4c0f4f.mp3","starter/44-24464a0cc143.mp3","starter/44-b4cb14866ecb.mp3","starter/45-24817dc5ad5e.mp3","starter/45-b5d8f4f6e013.mp3","starter/47-25ec0bcc54ee.mp3","starter/47-ba5ceb4f2321.mp3","starter/48-26ecab457b84.mp3","starter/48-bcae78ff060d.mp3","starter/49-2796f8dfe2cb.mp3","starter/49-bd2ebb1c531e.mp3","starter/5-89ee500e9d53.mp3","starter/50-2943546484b2.mp3","starter/51-bfd32210b9a0.mp3","starter/52-2c9184ddcf02.mp3","starter/52-c021a9dfafd7.mp3","starter/53-2dae5f350d57.mp3","starter/53-c1e6705f3cb2.mp3","starter/54-2e2cda1feac7.mp3","starter/54-c2db7a58315b.mp3","starter/55-2ed3ac23969b.mp3","starter/55-c35d9afb1fcf.mp3","starter/57-30c3e719f033.mp3","starter/57-c4fac2b5b483.mp3","starter/58-3125146a842e.mp3","starter/58-c52892095b5f.mp3","starter/59-3337f8ca03db.mp3","starter/59-c535266c2862.mp3","starter/6-89f6afe4fb5f.mp3","starter/60-c5bcb936e619.mp3","starter/61-345ab9e11230.mp3","starter/61-c793c39e66f7.mp3","starter/62-367ec52e857f.mp3","starter/63-38b2b0cf3e5a.mp3","starter/63-ca5196209094.mp3","starter/64-38f44e4e0627.mp3","starter/64-cafa42710e51.mp3","starter/65-3c2eb3e0e2ae.mp3","starter/65-cc506b16d4df.mp3","starter/66-41d1e8c036f8.mp3","starter/66-ccb47599c61c.mp3","starter/68-43c64246a792.mp3","starter/68-d1695e2cec40.mp3","starter/69-47bb7acd4dd8.mp3","starter/69-d1e4f32fac54.mp3","starter/7-8a25185f3c55.mp3","starter/70-48509f97ca65.mp3","starter/70-d3095a7283a3.mp3","starter/71-498095a4a026.mp3","starter/71-d33ec0f865a5.mp3","starter/72-4bbd7ecaebd7.mp3","starter/72-d5008dfc7862.mp3","starter/73-4c197667b9b9.mp3","starter/73-d6d596d7edfa.mp3","starter/74-4ede4b991ecd.mp3","starter/74-d76c4bf71bcd.mp3","starter/75-503c02f0c435.mp3","starter/75-d7d7d16c13c8.mp3","starter/76-d7efd493936b.mp3","starter/77-55a7fcd9a34a.mp3","starter/77-d8085d2f4162.mp3","starter/78-58a376ce76c4.mp3","starter/78-d95f9f7ba782.mp3","starter/79-d9783f0d3ec5.mp3","starter/80-5ae891018bd8.mp3","starter/80-db13a13dffe8.mp3","starter/81-5bc1a86bd200.mp3","starter/81-db7f5300b5de.mp3","starter/82-5e49d9b8f7e4.mp3","starter/82-dc43569e31b1.mp3","starter/83-5e8405ef788f.mp3","starter/83-dc67611aab51.mp3","starter/84-5ef17053bf4e.mp3","starter/84-dca3c3cc0577.mp3","starter/85-5f275dd81a9a.mp3","starter/86-609c93f58a24.mp3","starter/87-df81a9659901.mp3","starter/88-62ac75192dbb.mp3","starter/88-dff3ee8d7473.mp3","starter/89-62c75d6e1efb.mp3","starter/89-e16d9e207dcd.mp3","starter/9-8c99df6a68e8.mp3","starter/90-6457b6068291.mp3","starter/90-e2335116e1c4.mp3","starter/93-65c39932354a.mp3","starter/93-e4d9f949f0f1.mp3","starter/94-6602eaf808f9.mp3","starter/95-680d67a442c5.mp3","starter/97-6c1f249ac55f.mp3","starter/98-6d906674dc51.mp3","starter/98-e97dca7a9248.mp3","starter/99-6ecffa5a4fc9.mp3","starter/99-e98fbbca5f6a.mp3"]],"a1":[3038197,["a1/10-362fc8d46107.mp3","a1/100-9730bcf1b192.mp3","a1/103-9c271b13d189.mp3","a1/104-9cbaef43d5e5.mp3","a1/105-9da06a8fce1f.mp3","a1/106-9e86cbb449f5.mp3","a1/107-9ea3ec4ac769.mp3","a1/108-9f731636f2a1.mp3","a1/109-a028e2e30a87.mp3","a1/110-a2ca7f3f691a.mp3","a1/113-a5b6a45e07fe.mp3","a1/114-a68cd3035d38.mp3","a1/115-a720922f1038.mp3","a1/12-36402dc75433.mp3","a1/120-00cc01ace9aa.mp3","a1/121-b02f9e9b5213.mp3","a1/122-b0728f06f182.mp3","a1/123-043b3d4e1d1d.mp3","a1/123-b094c9d290bb.mp3","a1/124-046df51abbd6.mp3","a1/124-b097777c7b7b.mp3","a1/125-06847aae29d0.mp3","a1/125-b101fcca4a61.mp3","a1/126-06a672acd2f8.mp3","a1/126-b38b2f8ae75e.mp3","a1/127-0bb71e1c7cbe.mp3","a1/127-b51be7b9250c.mp3","a1/128-0c5a1dd75360.mp3","a1/128-b6d4d5704299.mp3","a1/129-0c6ed1eee07c.mp3","a1/13-368febbcde5e.mp3","a1/130-b8ba793b5070.mp3","a1/132-10b72b3fa6df.mp3","a1/133-11aece1fb3ac.mp3","a1/134-11d2f028bb2e.mp3","a1/134-bb8e5f5deaa6.mp3","a1/135-1200bfd5517e.mp3","a1/136-13552c48aac8.mp3","a1/137-13ced0dc60d3.mp3","a1/137-c0e63aed4732.mp3","a1/138-c1482d8536b6.mp3","a1/139-c21c1b4023a1.mp3","a1/14-36ed04bea570.mp3","a1/140-19b6fd187acf.mp3","a1/140-c31ec53b20af.mp3","a1/141-1ad92f8b560c.mp3","a1/142-1c1779faa9c3.mp3","a1/142-c3627b02ca06.mp3","a1/143-1ca1c07b82d4.mp3","a1/143-c47265b7d269.mp3","a1/144-1e1ad1f090a9.mp3","a1/144-c50b3e1da82f.mp3","a1/145-208083adc79e.mp3","a1/145-c5ff3105c5ac.mp3","a1/146-20fa3b435949.mp3","a1/147-2301931b406a.mp3","a1/148-c84ee9d68fce.mp3","a1/15-3872ed1f29df.mp3","a1/150-24aae89d7e08.mp3","a1/150-cb20a9f88a48.mp3","a1/151-24f614ee8145.mp3","a1/152-2626f5a9c079.mp3","a1/152-ccc0020858b2.mp3","a1/153-275006186105.mp3","a1/153-cce7dddaffb3.mp3","a1/154-27c2cb1dc5cb.mp3","a1/154-cef294cfd51d.mp3","a1/155-2833bc5a242c.mp3","a1/155-cf70e89ea256.mp3","a1/156-d06d6813bda4.mp3","a1/157-d4ce2456c0c5.mp3","a1/158-d51f002d6e6e.mp3","a1/159-d568813ec7cd.mp3","a1/16-3993d78c001f.mp3","a1/160-d5b68f37074b.mp3","a1/162-d66f8a79f01b.mp3","a1/163-d9d4f5f5e001.mp3","a1/164-dccc7d49205c.mp3","a1/165-dd08bfa8231b.mp3","a1/166-dd1a05a6ffa7.mp3","a1/167-dd49db98628b.mp3","a1/17-3a395a6cbba8.mp3","a1/171-e40461639136.mp3","a1/174-e8e9277919e9.mp3","a1/175-ec4f6c1d86c1.mp3","a1/176-ed291b5fcbe5.mp3","a1/177-ed2c25f4682a.mp3","a1/178-ed3e7df0212d.mp3","a1/179-efd6266678aa.mp3","a1/18-3c1b5f109e32.mp3","a1/181-f151a837f35e.mp3","a1/182-f1ff4c74f150.mp3","a1/183-f29b2e783a25.mp3","a1/184-f578a79d6ca7.mp3","a1/185-f5a2145b87cc.mp3","a1/186-f5d238108542.mp3","a1/187-f5e26cdbc64b.mp3","a1/188-f61189ca75a4.mp3","a1/189-f81014570291.mp3","a1/19-3dc86bc339f8.mp3","a1/191-fb6ac87ba203.mp3","a1/192-fba749811a65.mp3","a1/193-fc3336c179ab.mp3","a1/194-fcf617afa453.mp3","a1/195-fdb2a19bccec.mp3","a1/20-403fccea912c.mp3","a1/21-4182c2b0711d.mp3","a1/22-4274967d2dc0.mp3","a1/24-437c215dc953.mp3","a1/25-447027217a9f.mp3","a1/26-465f60993955.mp3","a1/27-46ff77fd26e3.mp3","a1/28-478694af063d.mp3","a1/29-47bd40ce2fad.mp3","a1/3-2e8c986c53ea.mp3","a1/30-48e60f42cf57.mp3","a1/32-4ab2716ed4b1.mp3","a1/37-4fd9f2472829.mp3","a1/38-4ff79bc6fbbd.mp3","a1/39-508315c60b05.mp3","a1/4-2f89685639ce.mp3","a1/40-514ee531dc4f.mp3","a1/42-537f1e7cf00a.mp3","a1/43-54e6c1ed69cc.mp3","a1/44-5582300dbe01.mp3","a1/45-55a280774415.mp3","a1/46-578ed92d73c1.mp3","a1/47-59c8ce2a2644.mp3","a1/48-59f320664a8b.mp3","a1/5-30f4335e1ec4.mp3","a1/51-5c0698bc5c6c.mp3","a1/52-5de2ba9e22ce.mp3","a1/53-5e742afc0dd4.mp3","a1/54-5ff068052ed8.mp3","a1/55-63ef7a06389e.mp3","a1/56-645c244b602e.mp3","a1/57-646486c2847b.mp3","a1/59-653b3a245375.mp3","a1/6-324100bf8d5c.mp3","a1/60-65fb80e6f97e.mp3","a1/62-66438effab2a.mp3","a1/63-66e7a60617b9.mp3","a1/64-6a6f0bad966a.mp3","a1/65-6bcb8ac75a64.mp3","a1/66-6bf4ee790347.mp3","a1/67-6c07d552cd2c.mp3","a1/68-6d58a12c0016.mp3","a1/69-6fb5aef6b4c6.mp3","a1/7-329561720930.mp3","a1/71-701d527c572d.mp3","a1/72-704f842edf98.mp3","a1/74-74381cd10370.mp3","a1/75-74731a61e1f3.mp3","a1/76-747430c9a92e.mp3","a1/77-7606e77bc276.mp3","a1/78-76dae130737f.mp3","a1/79-774ecd8a8d75.mp3","a1/8-32da90782304.mp3","a1/80-77f6dec3a606.mp3","a1/82-792ee8311bd9.mp3","a1/83-7e025ba3cff4.mp3","a1/84-82f167a41cff.mp3","a1/85-872ff9056d4d.mp3","a1/86-888657bf1153.mp3","a1/87-889d38e3a06d.mp3","a1/88-893f0deb9f77.mp3","a1/89-8978b8d73c4a.mp3","a1/9-35c7173306fe.mp3","a1/91-89c7d69834f9.mp3","a1/92-8b291026aaaa.mp3","a1/93-8b4a5f7f47e3.mp3","a1/94-8d93044e5689.mp3","a1/95-90a25169b573.mp3","a1/97-94770eae725e.mp3","a1/98-949cb5ba6bef.mp3","a1/99-96a85975a9ca.mp3","audio/units/a1-u03-d.b64","audio/units/a1-u05-d.b64","audio/units/a1-u08-d.b64","audio/units/a1-u09-d.b64","audio/units/a1-u10-d.b64"]],"a2":[7984972,["a2/1-003db359f023.mp3","a2/1-047503e4e9b4.mp3","a2/1-06937d96c86e.mp3","a2/10-0f6878f15aa4.mp3","a2/10-2b0453152727.mp3","a2/101-f37c6e90fca9.mp3","a2/102-f43cd13af436.mp3","a2/103-f628d7c06df5.mp3","a2/104-f8496bd1cd3c.mp3","a2/105-fa47b0c11ab2.mp3","a2/108-fe6d89a9815d.mp3","a2/11-2fd9f68de7e8.mp3","a2/12-113fa910bd8f.mp3","a2/12-345c0840e52e.mp3","a2/12-8032876a0e9e.mp3","a2/13-12a77237d21d.mp3","a2/13-36e832a23a63.mp3","a2/13-81fba008a38e.mp3","a2/14-15d8289d2a6b.mp3","a2/14-37cbf2abb02f.mp3","a2/14-82e798eeee81.mp3","a2/15-18875d5a8fe5.mp3","a2/15-530b19933bed.mp3","a2/15-84c8520473e9.mp3","a2/16-19693c4f4269.mp3","a2/16-531906ec6a9b.mp3","a2/16-8557bae453c0.mp3","a2/17-19dc740e1b02.mp3","a2/17-536a0a568686.mp3","a2/17-862ef76bf421.mp3","a2/18-58e5c244c6ac.mp3","a2/19-65423db06943.mp3","a2/2-01e5c779f1af.mp3","a2/2-0723e41b39e3.mp3","a2/2-244fb26b08c7.mp3","a2/20-2023eb46b78b.mp3","a2/20-753705acb931.mp3","a2/20-8b7cada24726.mp3","a2/21-781ccdd2e1bc.mp3","a2/21-8d913b8a4b40.mp3","a2/22-7bb2a782745d.mp3","a2/22-8da523a67355.mp3","a2/23-7fc6beecacb5.mp3","a2/23-8dc70eac6b04.mp3","a2/24-921f4a656a3a.mp3","a2/25-85b759f6402a.mp3","a2/25-9234527f9b1d.mp3","a2/26-2bfab0449d4c.mp3","a2/26-932ae4e6fc51.mp3","a2/26-96195d0d92f4.mp3","a2/27-2c0e5e6bc556.mp3","a2/27-9375daf8d8bc.mp3","a2/27-97a10f70144e.mp3","a2/28-327c52546d84.mp3","a2/28-a0a2b59f2e94.mp3","a2/29-a3811a6ffdce.mp3","a2/3-03ba97d1a3e0.mp3","a2/3-083a192a16c5.mp3","a2/30-977d08212453.mp3","a2/30-a3ba52d1320c.mp3","a2/31-97a2803f9da5.mp3","a2/31-a8b172f52833.mp3","a2/32-9a50ac61074f.mp3","a2/32-a9f22058a387.mp3","a2/33-35bc72473047.mp3","a2/33-9c578279e4b9.mp3","a2/33-af29526fbaa2.mp3","a2/34-390d0427f1e8.mp3","a2/34-9c5962fb0b93.mp3","a2/34-b388e6df8612.mp3","a2/35-3a9a6ba99911.mp3","a2/35-b7f77b739dd2.mp3","a2/36-3b16884fcdcc.mp3","a2/36-baee8baf719a.mp3","a2/37-3b2d0bd2c614.mp3","a2/37-9f45d55db341.mp3","a2/37-bd7af175b768.mp3","a2/38-a143613f599c.mp3","a2/38-c76106842a92.mp3","a2/39-a1584f054799.mp3","a2/4-09d16de2754c.mp3","a2/40-3e0baad0d654.mp3","a2/41-e284af9a8b3b.mp3","a2/42-3f65f39204bc.mp3","a2/42-e2edc4b18437.mp3","a2/43-45138460bdc7.mp3","a2/43-a42181bff581.mp3","a2/43-e83d97e99483.mp3","a2/44-46d2cbfbd35a.mp3","a2/44-a4765f21d151.mp3","a2/44-e8f8a790311c.mp3","a2/45-4707a88bce86.mp3","a2/45-a490b2399ac6.mp3","a2/45-e9add0f28225.mp3","a2/46-a6556e58611f.mp3","a2/46-efdb9938ff84.mp3","a2/47-a68f7210a774.mp3","a2/47-f49ea40563dd.mp3","a2/48-543e357bb927.mp3","a2/48-a6b8cc5acceb.mp3","a2/48-f592ae35842c.mp3","a2/49-aa377c42b155.mp3","a2/49-f5ce9e924a6a.mp3","a2/5-0a8329a583ea.mp3","a2/5-43951ea3f6bb.mp3","a2/50-fa35ed042e89.mp3","a2/51-aba4aeb26e7e.mp3","a2/51-feb49fc474a6.mp3","a2/53-5865d4b60b7f.mp3","a2/54-59db9bb3c21e.mp3","a2/54-ad827f6b6182.mp3","a2/55-5c631552bde7.mp3","a2/55-ad834937c193.mp3","a2/56-5dde45ef9311.mp3","a2/56-ad9933d2f41f.mp3","a2/57-b230b504afd8.mp3","a2/58-b3f553d6ee1e.mp3","a2/59-605b115249b1.mp3","a2/59-b504927f251d.mp3","a2/6-08c1a67fc107.mp3","a2/6-0ff920955fdb.mp3","a2/6-56a0790e9923.mp3","a2/61-608c885b9744.mp3","a2/61-b6e10a55ddfb.mp3","a2/62-60ed4b1090d7.mp3","a2/62-b7abc37094a3.mp3","a2/63-61143c870b8d.mp3","a2/63-b9bc6c87bc17.mp3","a2/64-6a8e421014d1.mp3","a2/64-b9dc7faeea7b.mp3","a2/65-bde58c661ac4.mp3","a2/66-c002ca462537.mp3","a2/67-70984dd8c2c6.mp3","a2/67-c0b4cefa3d8b.mp3","a2/68-c129dc95c6e2.mp3","a2/69-c2a2e2571cbf.mp3","a2/7-08c7b762fb99.mp3","a2/7-1495cc898c38.mp3","a2/70-73892a8e2eb6.mp3","a2/70-c2fc57f6fb91.mp3","a2/71-c7481c51e4c8.mp3","a2/73-c796b0730da3.mp3","a2/74-77452198d097.mp3","a2/74-c97c1bdfa4dc.mp3","a2/75-78f7dc171f88.mp3","a2/75-c9e5133bde86.mp3","a2/76-ca2fbe1380a6.mp3","a2/77-7d89b027ce5c.mp3","a2/77-cb12b950f778.mp3","a2/78-7eec3726944f.mp3","a2/78-cdc16415328b.mp3","a2/79-cf1d23ec8355.mp3","a2/8-0ba728414157.mp3","a2/82-d247681333c6.mp3","a2/83-d35121f48971.mp3","a2/86-d90dbdfa2ce1.mp3","a2/87-da2e11c95c61.mp3","a2/88-dc285cbe14a1.mp3","a2/9-0c78d6b36794.mp3","a2/9-22d23629ecfe.mp3","a2/91-ded59af0f974.mp3","a2/92-e0e7f035810a.mp3","a2/93-e24ffa444afd.mp3","a2/95-e9b77c2cbb52.mp3","a2/96-eca826e4c00f.mp3","a2/97-ed5d4b8122ec.mp3","a2/98-f2f11c470415.mp3","a2/99-f35f68e5d135.mp3","audio/units/a2-u01-a.b64","audio/units/a2-u01-b.b64","audio/units/a2-u01-c.b64","audio/units/a2-u02-a.b64","audio/units/a2-u02-b.b64","audio/units/a2-u02-c.b64","audio/units/a2-u03-a.b64","audio/units/a2-u03-b.b64","audio/units/a2-u03-c.b64","audio/units/a2-u04-a.b64","audio/units/a2-u04-b.b64","audio/units/a2-u04-d.b64","audio/units/a2-u05-a.b64","audio/units/a2-u05-b.b64","audio/units/a2-u05-d.b64","audio/units/a2-u06-a.b64","audio/units/a2-u06-b.b64","audio/units/a2-u06-c.b64","audio/units/a2-u07-a.b64","audio/units/a2-u07-b.b64","audio/units/a2-u08-a.b64","audio/units/a2-u08-b.b64","audio/units/a2-u08-c.b64","audio/units/a2-u09-a.b64","audio/units/a2-u09-b.b64","audio/units/a2-u09-c.b64","audio/units/a2-u10-a.b64","audio/units/a2-u10-b.b64","audio/units/a2-u10-c.b64","audio/units/a2-u10-d.b64"]],"b1":[9150936,["audio/units/b1-u01-a.b64","audio/units/b1-u01-b.b64","audio/units/b1-u01-c.b64","audio/units/b1-u02-a.b64","audio/units/b1-u02-b.b64","audio/units/b1-u02-c.b64","audio/units/b1-u03-a.b64","audio/units/b1-u03-b.b64","audio/units/b1-u03-c.b64","audio/units/b1-u04-a.b64","audio/units/b1-u04-b.b64","audio/units/b1-u04-c.b64","audio/units/b1-u04-d.b64","audio/units/b1-u05-a.b64","audio/units/b1-u05-b.b64","audio/units/b1-u05-c.b64","audio/units/b1-u05-d.b64","audio/units/b1-u06-a.b64","audio/units/b1-u06-b.b64","audio/units/b1-u06-c.b64","audio/units/b1-u06-d.b64","audio/units/b1-u07-a.b64","audio/units/b1-u07-b.b64","audio/units/b1-u07-c.b64","audio/units/b1-u07-d.b64","audio/units/b1-u08-a.b64","audio/units/b1-u08-b.b64","audio/units/b1-u08-c.b64","audio/units/b1-u09-a.b64","audio/units/b1-u09-b.b64","audio/units/b1-u09-c.b64","audio/units/b1-u10-a.b64","audio/units/b1-u10-b.b64","audio/units/b1-u10-c.b64","audio/units/b1-u10-d.b64","b1/10-d959c6ca4918.mp3","b1/100-30d0d0ab08a2.mp3","b1/101-385adab5fc82.mp3","b1/102-3fe3a5e55e3c.mp3","b1/103-4bb39c81a034.mp3","b1/104-551e1c232889.mp3","b1/105-65d4b36e7249.mp3","b1/106-67737550c798.mp3","b1/107-6a25ec821f5b.mp3","b1/109-740425348dc6.mp3","b1/11-e5aee3518b67.mp3","b1/110-8ca9661f3c5d.mp3","b1/111-99d1dcac6aef.mp3","b1/112-9d2679d2bcf5.mp3","b1/113-b0cccc533e31.mp3","b1/114-b3025eaea375.mp3","b1/12-e90acd40aee7.mp3","b1/13-ec19ec8e9d4e.mp3","b1/14-4df9498da5d7.mp3","b1/15-00a76ef2c55f.mp3","b1/15-59f054dfe1dd.mp3","b1/16-01c4b59cf313.mp3","b1/16-5b7d493f390a.mp3","b1/17-0e13f401761f.mp3","b1/17-5f325b3286b5.mp3","b1/18-23975fd8aa6d.mp3","b1/18-626650700837.mp3","b1/19-24702df89999.mp3","b1/19-6494d49add22.mp3","b1/2-0b92dfc48858.mp3","b1/20-68e87179abc9.mp3","b1/21-6a0e9f7b306a.mp3","b1/22-3441a9aab615.mp3","b1/22-6c2e39470355.mp3","b1/23-34757cd469cd.mp3","b1/23-6e2ab7420da5.mp3","b1/24-39cc42b3cbd2.mp3","b1/24-6ed617a65f9d.mp3","b1/25-3a31e7ed4222.mp3","b1/25-7256107b1e6d.mp3","b1/26-3c57def4e3ec.mp3","b1/26-7a5bb025180e.mp3","b1/27-44c2add1cc5c.mp3","b1/27-8137757be728.mp3","b1/28-4e499b86e031.mp3","b1/28-8572e7eda166.mp3","b1/29-52d96eb50537.mp3","b1/29-8b9ba6187f32.mp3","b1/3-11a593e7b2e5.mp3","b1/30-53e738218b5d.mp3","b1/30-92a163f89193.mp3","b1/31-5a1da77bb0b6.mp3","b1/31-96d0d17c903b.mp3","b1/32-66e88ba12237.mp3","b1/32-9b1ad839e92f.mp3","b1/33-68a74650d5a8.mp3","b1/34-6986f17b3dc9.mp3","b1/35-6b96c2992ebb.mp3","b1/35-a3f3cc3b8a1f.mp3","b1/36-a46f131700b3.mp3","b1/37-a4a104331405.mp3","b1/38-95402528581d.mp3","b1/39-9e786f1c027c.mp3","b1/39-abd48f9a652e.mp3","b1/4-170a33a0d650.mp3","b1/4-bba21f288866.mp3","b1/40-af554acdec0e.mp3","b1/40-affd0979db8d.mp3","b1/41-b5096cca112e.mp3","b1/43-bb12c443dace.mp3","b1/44-c15923945b4b.mp3","b1/44-c9ac10c5ff07.mp3","b1/45-c2b972bbd947.mp3","b1/46-c5311f3e12d3.mp3","b1/47-c5a899b542c0.mp3","b1/47-e415949f18da.mp3","b1/48-c9d6442e9022.mp3","b1/49-cc63ce3186ef.mp3","b1/5-198c4afdedbf.mp3","b1/5-bc0842d1ca1d.mp3","b1/50-e75b2e13310b.mp3","b1/51-d49a6dd8809a.mp3","b1/51-ea0ee65d4eba.mp3","b1/52-029be921e504.mp3","b1/52-edc366b37a03.mp3","b1/53-039e075f1c27.mp3","b1/53-f7b24909c5df.mp3","b1/54-1b183e87e93c.mp3","b1/54-d68befc38b12.mp3","b1/54-fb26533772b8.mp3","b1/55-1b7388737c9b.mp3","b1/55-daa0f0b71a9e.mp3","b1/56-e0ce15a3ce1d.mp3","b1/57-0b217c6c5290.mp3","b1/57-256c57cc83cb.mp3","b1/57-e76e324aa273.mp3","b1/58-279dfaecf6aa.mp3","b1/58-e9b672d10885.mp3","b1/59-2d6c19b4a90c.mp3","b1/6-1f18f1346514.mp3","b1/6-bd40c5bdb4ee.mp3","b1/60-32f9ab612677.mp3","b1/60-33ee74e17598.mp3","b1/61-4312d37184a4.mp3","b1/61-f68f5a37c479.mp3","b1/62-4b76c95e26ed.mp3","b1/62-f6ec24fecbba.mp3","b1/63-4f0aec929534.mp3","b1/64-5820b10bb8b2.mp3","b1/64-5a61d8b954c3.mp3","b1/65-5a37092ca75d.mp3","b1/65-5ee7a9826b77.mp3","b1/65-fca5c303bc9a.mp3","b1/66-5bc1b9571d36.mp3","b1/66-62c1340f24e5.mp3","b1/66-fd5701a43ce5.mp3","b1/67-5efcfad76345.mp3","b1/67-6c06e5dad4de.mp3","b1/67-fe0bf2eef02a.mp3","b1/68-5f2b3d6b3b36.mp3","b1/68-6eb9b425dbee.mp3","b1/69-64491bd5d449.mp3","b1/69-6f01ff25f6be.mp3","b1/7-242f0125d498.mp3","b1/7-c6eeb7be4995.mp3","b1/70-6c6017a5ba78.mp3","b1/70-79c97925cad3.mp3","b1/71-7763dfbff760.mp3","b1/71-80e94c8e7b27.mp3","b1/72-7887a0a371b3.mp3","b1/72-83188f753fbd.mp3","b1/73-7d7a150f376e.mp3","b1/73-8653118f780c.mp3","b1/74-848f9650a261.mp3","b1/75-9880cea39075.mp3","b1/76-99f47077745b.mp3","b1/76-a2cdb6af0ba4.mp3","b1/77-9a7e9b728f4e.mp3","b1/77-a4c8fe97fbba.mp3","b1/78-b40fc114f502.mp3","b1/79-b4b92d692df7.mp3","b1/8-258b9e0ffb26.mp3","b1/8-d188864a8ff5.mp3","b1/80-b576998db8fe.mp3","b1/81-b8fac889a6c9.mp3","b1/82-baddaa9dd0be.mp3","b1/82-bdfc6cd52883.mp3","b1/83-bb1bca501241.mp3","b1/83-be906e6734b7.mp3","b1/84-c48907d86e14.mp3","b1/84-c9cdf2064266.mp3","b1/85-c74c559e9e1e.mp3","b1/85-cb7babe04947.mp3","b1/86-cdece833ae9b.mp3","b1/87-d29e18e8b439.mp3","b1/88-ed873eee4bd7.mp3","b1/9-37934e2bbb0e.mp3","b1/9-d55d49f8867d.mp3","b1/90-ecce688ebe21.mp3","b1/91-f5c4aa87b33f.mp3","b1/91-f8028695d951.mp3","b1/92-f95fba2c562a.mp3","b1/93-f9aaf5596a1d.mp3","b1/94-fa0ce9b28eda.mp3","b1/95-17c94fa80908.mp3","b1/96-1adf72328b8f.mp3","b1/97-1b466c84f2c2.mp3","b1/98-1e3747f8d99d.mp3","b1/99-2ae290b084e2.mp3"]],"b2":[6216137,["audio/units/b2-u01-a.b64","audio/units/b2-u01-b.b64","audio/units/b2-u01-c.b64","audio/units/b2-u02-a.b64","audio/units/b2-u02-b.b64","audio/units/b2-u02-c.b64","audio/units/b2-u03-a.b64","audio/units/b2-u03-b.b64","audio/units/b2-u03-c.b64","audio/units/b2-u04-a.b64","audio/units/b2-u04-b.b64","audio/units/b2-u04-c.b64","audio/units/b2-u04-d.b64","audio/units/b2-u05-a.b64","audio/units/b2-u05-b.b64","audio/units/b2-u05-c.b64","audio/units/b2-u05-d.b64","audio/units/b2-u06-a.b64","audio/units/b2-u06-b.b64","audio/units/b2-u06-c.b64","audio/units/b2-u06-d.b64","audio/units/b2-u07-a.b64","audio/units/b2-u07-b.b64","audio/units/b2-u07-c.b64","audio/units/b2-u08-a.b64","audio/units/b2-u08-b.b64","audio/units/b2-u08-c.b64","audio/units/b2-u08-d.b64","audio/units/b2-u09-a.b64","audio/units/b2-u09-b.b64","audio/units/b2-u09-c.b64","audio/units/b2-u10-a.b64","audio/units/b2-u10-b.b64","audio/units/b2-u10-c.b64","audio/units/b2-u10-d.b64"]],"c1":[5914608,["audio/units/c1-u01-a.b64","audio/units/c1-u01-b.b64","audio/units/c1-u01-c.b64","audio/units/c1-u02-a.b64","audio/units/c1-u02-b.b64","audio/units/c1-u02-c.b64","audio/units/c1-u03-a.b64","audio/units/c1-u03-b.b64","audio/units/c1-u03-c.b64","audio/units/c1-u04-a.b64","audio/units/c1-u04-b.b64","audio/units/c1-u04-c.b64","audio/units/c1-u05-a.b64","audio/units/c1-u05-b.b64","audio/units/c1-u05-c.b64","audio/units/c1-u06-a.b64","audio/units/c1-u06-b.b64","audio/units/c1-u06-c.b64","audio/units/c1-u07-a.b64","audio/units/c1-u07-b.b64","audio/units/c1-u07-c.b64","audio/units/c1-u08-a.b64","audio/units/c1-u08-b.b64","audio/units/c1-u08-c.b64","audio/units/c1-u09-a.b64","audio/units/c1-u09-b.b64","audio/units/c1-u09-c.b64","audio/units/c1-u10-a.b64","audio/units/c1-u10-b.b64","audio/units/c1-u10-c.b64"]],"c2":[6481128,["audio/units/c2-u01-a.b64","audio/units/c2-u01-b.b64","audio/units/c2-u01-c.b64","audio/units/c2-u02-a.b64","audio/units/c2-u02-b.b64","audio/units/c2-u02-c.b64","audio/units/c2-u02-d.b64","audio/units/c2-u03-a.b64","audio/units/c2-u03-b.b64","audio/units/c2-u03-c.b64","audio/units/c2-u04-a.b64","audio/units/c2-u04-b.b64","audio/units/c2-u04-c.b64","audio/units/c2-u05-a.b64","audio/units/c2-u05-b.b64","audio/units/c2-u05-c.b64","audio/units/c2-u05-d.b64","audio/units/c2-u06-a.b64","audio/units/c2-u06-b.b64","audio/units/c2-u06-c.b64","audio/units/c2-u06-d.b64","audio/units/c2-u07-a.b64","audio/units/c2-u07-b.b64","audio/units/c2-u07-c.b64","audio/units/c2-u07-d.b64","audio/units/c2-u08-a.b64","audio/units/c2-u08-b.b64","audio/units/c2-u08-c.b64","audio/units/c2-u09-a.b64","audio/units/c2-u09-b.b64","audio/units/c2-u09-c.b64","audio/units/c2-u09-d.b64","audio/units/c2-u10-a.b64","audio/units/c2-u10-b.b64","audio/units/c2-u10-c.b64","audio/units/c2-u10-d.b64"]]};

/* ---------------- offline audio packs ---------------- */
// Per-level audio, downloaded on demand into its own cache so a level works with no network.
const AUDIO_CACHE = 'frenforge-audio-v1';
async function audioCached(level) {
  const set = AUDIO_SETS[level];
  const files = set ? set[1] : [];
  const out = { have: 0, total: files.length, bytes: 0, full: false };
  if (!files.length) return out;
  try {
    /* one listing of the cache beats a lookup per file: seven levels hold around
       a thousand recordings, and a lookup each kept the settings screen on its
       loading line for seconds on a phone */
    const c = await caches.open(AUDIO_CACHE);
    const keys = await c.keys();
    const paths = keys.map(k => { try { return new URL(k.url).pathname; } catch (e) { return ''; } });
    for (const f of files) {
      if (paths.some(x => x === '/' + f || x.endsWith('/' + f))) out.have++;
    }
  } catch (e) {}
  out.full = out.have === out.total;
  return out;
}
// the device can refuse a write when its storage is full; that is not the same
// problem as a dropped connection and the two need different words
function isQuotaError(e) {
  if (!e) return false;
  const name = String(e.name || '');
  const msg = String(e.message || '');
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 || e.code === 1014 || /quota|storage.*full|exceeded/i.test(msg);
}
async function downloadLevelAudio(level, bar, label) {
  const set = AUDIO_SETS[level];
  if (!set) return { fails: 0, quota: false };
  const total = set[1].length, bytes = set[0];
  let c;
  try { c = await caches.open(AUDIO_CACHE); } catch (e) { return { fails: total, quota: isQuotaError(e), open: true }; }
  let done = 0, fails = 0, quota = false;
  for (const p of set[1]) {
    try {
      const hit = await c.match(p, { ignoreSearch: true });
      if (!hit) {
        const r = await fetch(p, { cache: 'no-store' });
        if (r && r.ok) await c.put(p, r.clone()); else fails++;
      }
    } catch (e) { fails++; if (isQuotaError(e)) quota = true; }
    done++;
    if (bar) bar.style.width = Math.round(done / total * 100) + '%';
    if (label) label.textContent = num(done) + ' من ' + num(total) + ' ملف · ' + num((bytes / 1048576).toFixed(1)) + ' م.ب';
    if (quota) break; // no point hammering a full device with the rest of the level
  }
  return { fails, quota };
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
  return '<div class="card"><h2 style="font-size:17px">أضف للشاشة الرئيسية</h2>' + inner + '</div>';
}
async function audioCard() {
  const ids = (LEVELS || []).map(L => L.id).filter(id => AUDIO_SETS[id]);
  const rows = [];
  for (const id of ids) {
    const st = await audioCached(id);
    const mb = (AUDIO_SETS[id][0] / 1048576).toFixed(1);
    const nm = (LEVEL_INFO[id] && LEVEL_INFO[id].ar) || id;
    let state, right;
    if (st.full) { state = 'متشال بالكامل · ' + num(mb) + ' م.ب'; right = '<span class="chip good">موجود</span> <button class="btn ghost" data-act="audiodel" data-lv="' + esc(id) + '">امسح</button>'; }
    else if (st.have) { state = 'جزء منه موجود (' + num(st.have) + ' من ' + num(st.total) + ') · ' + num(mb) + ' م.ب'; right = '<button class="btn ghost" data-act="audiodl" data-lv="' + esc(id) + '">كمّل</button>'; }
    else { state = num(mb) + ' م.ب'; right = '<button class="btn ghost" data-act="audiodl" data-lv="' + esc(id) + '">نزّل</button>'; }
    rows.push('<div class="row between" style="gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)">' +
      '<div style="min-width:0"><div style="font-weight:700">' + esc(nm) + '</div><div class="sub">' + state + '</div></div>' +
      '<div style="flex:0 0 auto">' + right + '</div></div>');
  }
  return '<div class="card"><h2 style="font-size:17px">صوت أوفلاين</h2>' +
    '<p class="sub">نزّل تسجيلات مستوى كامل مرة واحدة، وبعدها وحداته تشتغل من غير نت.</p>' +
    rows.join('') +
    '<div class="mt" id="dlWrap" hidden><span class="bar"><i id="dlBar" style="width:0%"></i></span><div class="sub" id="dlLabel"></div></div></div>';
}
async function doAudioDownload(level) {
  const wrap = document.getElementById('dlWrap');
  if (wrap) wrap.hidden = false;
  const res = await downloadLevelAudio(level, document.getElementById('dlBar'), document.getElementById('dlLabel'));
  if (res.quota) toast('مساحة الجهاز اتملّت قبل ما الصوت يخلص. امسح صوت مستوى مش محتاجه من نفس الشاشة، وبعدها دوس «كمّل»');
  else if (res.fails) toast('اتنزل جزء بس، غالبًا النت قطع. دوس «كمّل»');
  else toast('صوت المستوى اتنزل ✅');
  await viewSettings();
}
async function doAudioDelete(level) {
  const set = AUDIO_SETS[level];
  if (!set) return;
  if (!confirm('تمسح صوت المستوى ده من الجهاز؟ هتقدر تنزّله تاني في أي وقت.')) return;
  try {
    const c = await caches.open(AUDIO_CACHE);
    for (const p of set[1]) { try { await c.delete(p, { ignoreSearch: true }); } catch (e) {} }
    toast('اتمسح، مساحة الجهاز رجعت');
  } catch (e) { toast('مش عارف أمسح، جرّب من إعدادات المتصفح'); }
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
    appEl.innerHTML = '<div class="card"><h1 style="font-size:17px">حصلت مشكلة في التحميل</h1><p class="sub">' + esc(e.message) + '</p><a class="btn ghost" href="#/">رجوع للرئيسية</a></div>';
  }
  window.scrollTo(0, 0);
}

/* Screen readers read the letter key first, so an option announced itself as
   "A …" before the answer. The letter stays visible and leaves the accessibility
   tree; the button's name becomes the answer text alone. */
function labelOptions(root) {
  (root || document).querySelectorAll('button').forEach(function (b) {
    var key = b.querySelector('.key, .k');
    if (!key || b.getAttribute('aria-label')) return;
    var full = (b.textContent || '').trim();
    var letter = (key.textContent || '').trim();
    var text = full.indexOf(letter) === 0 ? full.slice(letter.length).trim() : full;
    if (!text) return;
    key.setAttribute('aria-hidden', 'true');
    b.setAttribute('aria-label', text);
  });
}

window.addEventListener('hashchange', render);
new MutationObserver(function () { labelOptions(appEl); }).observe(appEl, { childList: true, subtree: true });
if (stateUnreadable) setTimeout(function () { toast('تقدمك المحفوظ مقروء غلط، فبدأنا من الأول. النص القديم محفوظ في المتصفح.'); }, 400);
backBtn.addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = '#/'));

/* ---------------- views ---------------- */
const LEVEL_COLORS = { starter: '#1457c0', a1: '#0f3f86', a2: '#1457c0', b1: '#0f3f86', b2: '#0b2f66', c1: '#08203f', c2: '#1457c0' };

async function viewHome() {
  const levels = await loadLevels();
  let totalUnits = 0, doneUnits = 0, totalQ = 0;
  let html = '<div class="card">' +
    '<h1 style="margin-top:0;font-size:20px">أهلاً 👋</h1>' +
    '<p class="sub" style="margin-bottom:0">كورس فرنساوي من الصفر لـ C2، بالعربي، بسبع مستويات و70 وحدة. كل وحدة موقف حقيقي: كلمات، قاعدة، تدريب، وكتابة.</p>' +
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
      '<span class="dot" style="background:' + (LEVEL_COLORS[L.id] || '#1457c0') + ';color:#ffffff">' + esc(L.cefr) + '</span>' +
      '<span class="meta"><span class="nm">' + esc(L.titleAr) + '</span>' +
      '<span class="bl">' + esc(L.blurb) + '</span>' +
      '<span class="lc-foot"><span class="bar"><i style="width:' + pct + '%"></i></span>' +
      '<span class="lc-pct">' + num(pct) + '٪</span></span></span></a>';
  }
  html += '</div>';
  html += '<h2>أدوات</h2><div class="grid">' +
    '<a class="item" href="#/placement"><span class="n">🎯</span><div><div>تحديد المستوى</div><div class="sub">اختبار يطلعلك مستواك ونقاط ضعفك</div></div></a>' +
    '<a class="item" href="#/listening"><span class="n">🎧</span><div><div>اختبار الاستماع</div><div class="sub">تسجيلات حقيقية من الكورس</div></div></a>' +
    '<a class="item" href="#/review"><span class="n">🔁</span><div><div>المراجعة</div><div class="sub">' + arReview(S.review.length) + '</div></div></a>' +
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
    '<div class="bar mb"><i style="width:' + Math.round(done / (c.units.length || 1) * 100) + '%"></i></div>' +
    /* A real list, not a row of links in a div: a screen reader then says how
       many units there are and which one you are on ("2 من 10"), and the
       level can be jumped through as a list. */
    '<ul class="list">';
  for (const u of c.units) {
    const f = unitFlags(u.id), st = f.filter(Boolean).length;
    html += '<li><a class="item' + (unitDone(u.id) ? ' done' : '') + '" href="#/u/' + id + '/' + u.id + '/1">' +
      '<span class="n">' + (unitDone(u.id) ? '✓' : num(u.n)) + '</span>' +
      '<div style="flex:1;min-width:0"><div style="font-weight:600">' + esc(u.titleAr) + '</div>' +
      '<div class="sub">' + esc(u.titleFr) + ' · ' + num(st) + '/5 خطوات</div></div></a></li>';
  }
  html += '</ul>';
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
  /* A passive step (situation, words, rule, writing) counts when the learner
     moves on from it with its continue button, not when the page happens to
     render: opening the five steps and leaving used to finish the whole unit,
     give the XP and keep the streak for nothing. Practice still marks itself
     when its last question is answered. */
  const stepBody = document.getElementById('stepBody');
  if (stepBody) stepBody.addEventListener('click', (ev) => {
    const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a || step === 4) return;
    const href = a.getAttribute('href') || '';
    if (href.indexOf('#/u/' + levelId + '/' + u.id + '/') === 0 || href === '#/l/' + levelId) setStep(u.id, step - 1);
  });
  bindWriting(u);
}

/* The Arabic under a French line can be hidden, the way EngForge does it: read
   the French first and check yourself, then show it. On by default, so nothing
   changes for a learner who never touches the switch. */
function arOn() { return S.settings.translations !== false; }
function frLine(o) {
  return '<div class="row" style="align-items:flex-start;gap:10px;padding:8px 0">' + spk(o.fr) +
    '<div style="flex:1;min-width:0"><div class="fr">' + esc(o.fr) + '</div>' +
    (o.ar && arOn() ? '<div class="ar">' + esc(o.ar) + '</div>' : '') + '</div></div>';
}
function transBtn() {
  return '<div class="mt"><button class="btn ghost sm" data-act="trans">' + (arOn() ? 'اخفي الترجمة' : 'أظهر الترجمة') + '</button></div>';
}
function stepSituation(u) {
  const s = u.situation || {};
  let h = '<div class="card"><div class="tag">الهدف</div><p style="margin:6px 0 0">' + esc(u.goal || '') + '</p></div>';
  if (s.ar && s.ar.length) h += '<div class="card">' + s.ar.map(p => '<p>' + esc(p) + '</p>').join('') + '</div>';
  if (s.fr && s.fr.length) h += '<div class="card"><h2 style="font-size:17px">الموقف بالفرنساوي</h2>' + s.fr.map(frLine).join('') + transBtn() + '</div>';
  h += '<a class="btn" href="#/u/' + u._level + '/' + u.id + '/2">كمّل للكلمات</a>';
  return h;
}
function stepVocab(u) {
  let h = '<div class="card"><h2 style="font-size:17px">كلمات الوحدة</h2>' + (u.vocab || []).map(v =>
    '<div class="voc">' + spk(v.fr) + '<div class="w"><div class="fr">' + esc(v.fr) + '</div>' +
    (arOn() ? '<div class="ar">' + esc(v.ar) + '</div>' : '') +
    (v.ex ? '<div class="fr" style="font-size:14px;font-weight:500;color:#dbe8ff;margin-top:2px">' + esc(v.ex) + '</div>' : '') +
    '</div></div>').join('') + transBtn() + '</div>';
  h += '<a class="btn" href="#/u/' + u._level + '/' + u.id + '/3">القاعدة</a>';
  return h;
}
function stepGrammar(u) {
  const g = u.grammar || {};
  let h = '<div class="card"><div class="tag">' + esc(g.titleFr || '') + '</div><h2 style="font-size:17px">' + esc(g.titleAr || '') + '</h2>';
  if (g.bodyAr) h += '<p>' + esc(g.bodyAr) + '</p>';
  if (g.bodyFr) h += '<p class="fr" style="font-size:15px;font-weight:500;color:#dbe8ff">' + esc(g.bodyFr) + '</p>';
  h += '</div>';
  if (g.examples && g.examples.length) h += '<div class="card"><h2 style="font-size:17px">أمثلة</h2>' + g.examples.map(frLine).join('') + '</div>';
  if (g.table) {
    h += '<div class="card"><table style="width:100%;border-collapse:collapse">' + g.table.map(r =>
      '<tr>' + r.map((c, i) => '<td style="padding:6px;border-bottom:1px solid #dde6f4;' + (i === 0 ? 'color:var(--dim);font-size:13px' : '') + '">' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table></div>';
  }
  h += '<a class="btn" href="#/u/' + u._level + '/' + u.id + '/4">تدريب</a>';
  return h;
}
function stepPractice(u, qi) {
  const qs = u.practice || [];
  if (!qs.length) return '<div class="card">مفيش أسئلة في الوحدة دي.</div>';
  const q = qs[qi];
  const answered = ui.picked[qi];
  let h = '<div class="card"><div class="sub mb">سؤال ' + num(qi + 1) + ' من ' + num(qs.length) + '</div>';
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
/* EngForge counts the words as you write, and the writing step here is the same
   kind of box: French words are separated by spaces too, so the same count works. */
function countWords(s) { const t = String(s == null ? '' : s).trim(); return t ? t.split(/\s+/).length : 0; }
function arWords(n) { return arCount(n, 'كلمة واحدة', 'كلمتين', 'كلمات', 'كلمة'); }
function stepWriting(u) {
  const w = u.writing || {};
  let h = '<div class="card"><h2 style="font-size:17px">اكتب بنفسك</h2><p>' + esc(w.promptAr || '') + '</p>';
  if (w.hint) h += '<div class="note">' + esc(w.hint) + '</div>';
  h += '<div class="mt"><textarea id="draft" rows="5" placeholder="اكتب هنا…">' + esc(S.drafts[u.id] || '') + '</textarea>' +
    '<div class="wc"><span id="draftWc">' + arWords(countWords(S.drafts[u.id] || '')) + '</span></div></div>';
  if (w.sample) h += '<div class="mt"><button class="btn ghost sm" data-act="sample">شوف نموذج إجابة</button><div id="sampleBox" hidden class="card tight mt"><div class="fr">' + esc(w.sample) + '</div>' + (w.sampleAr && arOn() ? '<div class="ar">' + esc(w.sampleAr) + '</div>' : '') + '</div></div>';
  h += '</div>';
  h += '<a class="btn" href="#/l/' + u._level + '">خلصت الوحدة</a>';
  return h;
}
function bindWriting(u) {
  const ta = document.getElementById('draft');
  if (!ta) return;
  let t = 0;
  lastDraftUnit = u.id;
  ta.addEventListener('input', () => {
    const wc = document.getElementById('draftWc');
    if (wc) wc.textContent = arWords(countWords(ta.value));
    clearTimeout(t); t = setTimeout(() => { S.drafts[u.id] = ta.value; saveState(); }, 400);
  });
}

/* ---------------- placement ---------------- */
async function viewPlacement(sub) {
  if (sub === 'start') {
    try { await startPlacement(); } catch (e) { appEl.innerHTML = '<h1>تحديد المستوى</h1><div class="card">الاختبار مش جاهز على السيرفر لسه. جرّب تاني بعد شوية.</div>'; appEl.classList.add('short'); }
    return;
  }
  if (sub !== 'redo' && loadPlacementRun()) {
    try { await startPlacement(); return; } catch (e) {}
  }
  if (S.placement && sub !== 'redo') { renderPlacementResult(S.placement); return; }
  let h = '<h1>تحديد المستوى</h1><div class="card"><p>اختبار قصير يحدد مستواك ويقولك النقط اللي محتاجة شغل، وكل نقطة وراها وحدات تذاكرها.</p>' +
    '<p class="sub">الأسئلة بتتوزع على القواعد والمفردات والقراءة والاستماع، وكل نقطة ليها 3 أسئلة على الأقل عشان الحكم يبقى حقيقي.</p>' +
    '<a class="btn" href="#/placement/start">ابدأ الاختبار</a></div>';
  if (S.placement) h += '<a class="btn ghost" href="#/placement/redo">اختبار جديد</a>';
  appEl.innerHTML = h;
  appEl.classList.add('short');
}
let PQ = null;
/* The test is 5-10 minutes of work held only in memory, so a refresh or a phone
   call that kills the tab used to throw it away and start over. Keep the run in
   sessionStorage and pick it up where it stopped. */
const PLACE_RUN_KEY = 'frenforge.placementrun.v1';
function savePlacementRun() {
  try {
    if (ui.placement && ui.placement.answers && Object.keys(ui.placement.answers).length) sessionStorage.setItem(PLACE_RUN_KEY, JSON.stringify(ui.placement));
    else sessionStorage.removeItem(PLACE_RUN_KEY);
  } catch (e) {}
}
function loadPlacementRun() {
  try {
    const r = JSON.parse(sessionStorage.getItem(PLACE_RUN_KEY) || 'null');
    return r && typeof r.qi === 'number' && r.answers ? r : null;
  } catch (e) { return null; }
}
async function startPlacement() {
  if (!PQ) PQ = await getJSON('content/placement.json');
  await attachExtraAudio((PQ.questions || []).filter(q => q.audio).map(q => q.audio));
  ui.placement = loadPlacementRun() || { qi: 0, answers: {} };
  savePlacementRun();
  renderPlacementQuestion();
}
function renderPlacementQuestion() {
  const st = ui.placement, qs = PQ.questions, q = qs[st.qi];
  const answered = st.answers[st.qi];
  let h = '<div class="sub mb">سؤال ' + num(st.qi + 1) + ' من ' + num(qs.length) + '</div>';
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
  let h = '<div class="verdict"><div class="sub">مستواك</div><h1 class="lv">' + esc(info.ar) + '</h1>' +
    '<p style="margin:6px 0 0">' + esc(info.note) + '</p>' +
    '<div class="sub" style="margin-top:6px">' + num(res.right) + ' من ' + num(res.total) + ' صح</div></div>';
  h += '<h2>نقاط تحتاج شغل</h2>';
  if (!weak.length) h += '<div class="card">مفيش نقطة ضعف واضحة في الاختبار ده. جرّب مستوى أعلى.</div>';
  weak.forEach(a => {
    h += '<div class="card"><div class="row between"><div style="font-weight:700">' + esc(a.ar) + '</div><div class="sub">' + num(a.right) + ' من ' + num(a.total) + '</div></div>' +
      '<div class="chips mt">' + (a.units || []).map(u => '<a class="chip" href="#/u/' + u.level + '/' + u.unit + '/1">' + esc(u.label) + '</a>').join('') + '</div></div>';
  });
  if (strong.length) h += '<h2>قوي فيها</h2><div class="card"><div class="chips">' + strong.map(a => '<span class="chip good">' + esc(a.ar) + '</span>').join('') + '</div></div>';
  if (thin.length) h += '<div class="note">' + thin.map(a => esc(a.ar)).join('، ') + ' — عدد الأسئلة مش كفاية للحكم، فمش بنقول عليها ضعف.</div>';
  h += '<div class="mt"><a class="btn ghost" href="#/placement/redo">اختبار جديد</a></div>';
  appEl.innerHTML = h;
}

/* ---------------- listening ---------------- */
function lShuffle(arr, seed) {
  let x = (seed >>> 0) || 1;
  const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const r = arr.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = r[i]; r[i] = r[j]; r[j] = t; }
  return r;
}
async function viewListening() {
  const L = await getJSON('content/listening.json');
  const all = L.items || [];
  const levels = ['starter', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2'].filter(id => all.some(i => i.level === id));
  if (!ui.listening) ui.listening = { phase: 'pick' };
  const st = ui.listening;
  if (st.phase === 'pick') {
    let h = '<h1>اختبار الاستماع</h1><div class="card"><p>اختار مستوى، وهتسمع 10 تسجيلات حقيقية وتجاوب عليها.</p>' +
      '<p class="sub">كل تسجيل بصوت ff_siwis، وتقدر تعيده قد ما تحب.</p></div>';
    levels.forEach(id => {
      const n = all.filter(i => i.level === id).length;
      const nm = (LEVEL_INFO[id] && LEVEL_INFO[id].ar) || id;
      h += '<button class="item" style="width:100%;text-align:start" data-act="lvpick" data-lv="' + esc(id) + '"><span class="n">🎧</span><div><div>' + esc(nm) + '</div><div class="sub">' + num(n) + ' أسئلة</div></div></button>';
    });
    appEl.innerHTML = h; appEl.classList.add('short');
    return;
  }
  if (st.phase === 'done') {
    const right = st.items.filter((q, i) => st.picked[i] === q.a).length, total = st.items.length;
    const good = right / total >= 0.7;
    appEl.innerHTML = '<h1>اختبار الاستماع</h1><div class="verdict"><div class="sub">' + esc((LEVEL_INFO[st.level] || {}).ar || st.level) + '</div>' +
      '<div class="lv">' + num(right) + ' من ' + num(total) + '</div><p style="margin:6px 0 0">' + (good ? 'ودنك كويسة على المستوى ده.' : 'محتاج تسمع أكتر في المستوى ده.') + '</p></div>' +
      '<div class="mt"><button class="btn" data-act="lvpick" data-lv="' + esc(st.level) + '">جرّب تاني</button></div>' +
      '<div class="mt"><button class="btn ghost" data-act="lpick">اختار مستوى تاني</button></div>';
    appEl.classList.add('short');
    return;
  }
  await attachExtraAudio(st.items.map(i => i.audio), st.level);
  const q = st.items[st.qi];
  const answered = st.picked[st.qi];
  let h = '<h1>اختبار الاستماع</h1><div class="sub mb">' + esc((LEVEL_INFO[st.level] || {}).ar || '') + ' · سؤال ' + num(st.qi + 1) + ' من ' + num(st.items.length) + '</div>';
  h += '<div class="card"><div class="row mb">' + spk(q.audio) + '<span class="sub">اسمع التسجيل واختار</span></div>' +
    '<div style="font-weight:600;margin-bottom:10px">' + esc(q.q) + '</div>';
  q.options.forEach((o, i) => {
    let cls = 'qopt';
    if (answered != null) { if (i === q.a) cls += ' ok'; else if (i === answered) cls += ' bad'; }
    h += '<button class="' + cls + '" data-act="lopt" data-i="' + i + '"><span class="k">' + 'ABCD'[i] + '</span><span class="' + (q.optsAr ? '' : 'fr inline') + '">' + esc(o) + '</span></button>';
  });
  if (answered != null) h += '<div class="exp">' + (answered === q.a ? '✅ صح. ' : '❌ الصح: ' + esc(q.optsAr ? q.options[q.a] : dot(q.options[q.a])) + ' ') + esc(q.ex || '') + '</div>' +
    '<div class="mt"><button class="btn" data-act="lnext">' + (st.qi + 1 < st.items.length ? 'التالي' : 'شوف النتيجة') + '</button></div>';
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
  let h = '<h1>مراجعة</h1><div class="sub mb">' + arReview(S.review.length) + ' · ' + esc(u.titleAr) + '</div>';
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
  let h = '<h1>الإعدادات</h1><div class="card"><h2 style="font-size:17px">سرعة التسجيل</h2><div class="chips">' +
    [0.8, 0.9, 1, 1.1].map(r => '<button class="chip' + (S.settings.rate === r ? ' good' : '') + '" data-act="rate" data-r="' + r + '">' + r + '×</button>').join('') + '</div></div>';
  h += '<div class="card"><h2 style="font-size:17px">الترجمة</h2><p class="sub">العربي اللي تحت كل جملة فرنساوي</p><div class="chips">' +
    '<button class="chip' + (arOn() ? ' good' : '') + '" data-act="trans" data-v="1">شغالة</button>' +
    '<button class="chip' + (!arOn() ? ' good' : '') + '" data-act="trans" data-v="0">مقفولة</button></div></div>';
  h += installCard();
  h += await audioCard();
  h += '<div class="card"><h2 style="font-size:17px">التقدم</h2><p class="sub">' + num(S.xp) + ' XP · سلسلة ' + arDays(S.streak) + ' · ' + arCount(S.review.length, 'سؤال واحد للمراجعة', 'سؤالين للمراجعة', 'أسئلة للمراجعة', 'سؤال للمراجعة') + '</p>' +
    '<div class="grid"><button class="btn ghost" data-act="export">تصدير التقدم</button>' +
    '<button class="btn ghost" data-act="import">استيراد التقدم</button></div>' +
    '<input type="file" id="importFile" accept="application/json" hidden></div>';
  h += '<div class="card"><h2 style="font-size:17px">الموقع</h2><p class="sub">FrenForge — كورس فرنساوي بالعربي. الصوت بصوت <span class="fr inline">ff_siwis</span> (Kokoro).</p>' +
    '<button class="btn ghost bad" data-act="reset">مسح كل التقدم</button></div>';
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
    st.answers[st.qi] = +b.getAttribute('data-i'); savePlacementRun(); renderPlacementQuestion(); return;
  }
  if (act === 'pnext') {
    const st = ui.placement;
    if (st.qi + 1 < PQ.questions.length) { st.qi++; savePlacementRun(); renderPlacementQuestion(); } else { await finishPlacement(); }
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
    else { st.phase = 'done'; addXp(15); saveState(); await viewListening(); }
    return;
  }
  if (act === 'lvpick') {
    const lv = b.getAttribute('data-lv');
    const L = await getJSON('content/listening.json');
    const pool = (L.items || []).filter(i => i.level === lv);
    ui.listening = { phase: 'run', level: lv, items: lShuffle(pool, (Date.now() % 100000) + 1).slice(0, 10), qi: 0, picked: {} };
    await viewListening(); return;
  }
  if (act === 'lpick') { ui.listening = { phase: 'pick' }; await viewListening(); return; }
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
  if (act === 'audiodel') { await doAudioDelete(b.getAttribute('data-lv')); return; }
  if (act === 'rate') { S.settings.rate = +b.getAttribute('data-r'); saveState(); await viewSettings(); return; }
  if (act === 'trans') {
    const v = b.getAttribute('data-v');
    S.settings.translations = v === null ? !arOn() : v === '1';
    saveState();
    if (p[0] === 'settings') await viewSettings(); else await viewUnit(p[1], p[2], +(p[3] || 1));
    return;
  }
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
/* An exported file is written with Latin digits, but a person who edits one by
   hand on an Arabic keyboard types ٠-٩, and JSON only knows 0-9: the file was
   refused with a message about Latin digits, which is a rule nobody could see.
   Convert the Arabic-Indic and Persian digits that sit outside a string literal,
   where JSON numbers live, and leave every character inside a string exactly as
   it was typed (a draft can legitimately hold Arabic digits). */
const AR_DIGITS = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9',
                    '۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9' };
function latinDigits(text) {
  let out = '', inStr = false, esc = false;
  for (const ch of String(text)) {
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === '٫') { out += '.'; continue; }   // Arabic decimal separator
    if (ch === '٬') continue;                    // Arabic thousands separator
    out += AR_DIGITS[ch] || ch;
  }
  return out;
}

document.addEventListener('change', async e => {
  if (e.target.id === 'importFile') {
    const f = e.target.files[0]; if (!f) return;
    let j;
    try {
      j = JSON.parse(latinDigits(await f.text()));
    } catch (err) {
      toast('الملف مش صالح: لازم يكون ملف JSON زي اللي بيطلع من "تصدير التقدم"');
      return;
    }
    if (!j || j.v !== 1) { toast('الملف ده مش ملف تقدم FrenForge'); return; }
    S = sanitizeState(j); saveState(); paintBadges();
    toast('اتستورد التقدم ✅'); location.hash = '#/';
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

/* The writing draft waits 400 ms before it is stored, so closing the tab right
   after typing lost it. Take whatever is in the box when the page goes away. */
function flushDraft() {
  const ta = document.getElementById('draft');
  if (ta && lastDraftUnit) { S.drafts[lastDraftUnit] = ta.value; }
  saveState();
}
window.addEventListener('pagehide', flushDraft);
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flushDraft(); });
