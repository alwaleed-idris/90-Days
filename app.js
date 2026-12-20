/* Aura: a six-month plan to change your life.
   One state object S, saved to localStorage and synced by sync.js. Views are plain template strings. */
'use strict';
const K = 'sixm-v1', LK = 'sixm-lily-key';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseD = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) };
const addD = (k, n) => { const d = parseD(k); d.setDate(d.getDate() + n); return iso(d) };
const diffD = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const todayK = () => iso(new Date());
const hm = m => m == null ? '--:--' : pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
const toM = v => { const m = /^(\d{1,2}):(\d{2})/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : null };
const typingNow = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) };
const nowM = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() };
const num = v => { const n = parseFloat(String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(',', '.')); return isFinite(n) ? n : 0 };

/* ---------- language ---------- */
let LANG = 'ar';
const L = (ar, en) => LANG === 'en' ? en : ar;
const LOC = () => LANG === 'en' ? 'en-US' : 'ar-EG';
const fmtN = (n, d = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const usd = (n, d = 0) => (n < 0 ? '−' : '') + '$' + fmtN(Math.abs(n), d);
function setLang() {
  const pref = S.lang === 'auto' ? ((navigator.language || 'ar').toLowerCase().startsWith('ar') ? 'ar' : 'en') : S.lang;
  LANG = pref; document.documentElement.lang = pref; document.documentElement.dir = pref === 'ar' ? 'rtl' : 'ltr';
}

/* ---------- state ---------- */
const PHASES = () => [L('التأسيس', 'Foundation'), L('البناء', 'Building'), L('الزخم', 'Momentum'), L('التوسع', 'Expansion'), L('الإتقان', 'Mastery'), L('الحصاد', 'Harvest')];
const PERIODS = () => [L('الفجر – الضحى', 'Fajr – Duha'), L('الضحى – الظهر', 'Duha – Dhuhr'), L('الظهر – العصر', 'Dhuhr – Asr'), L('العصر – المغرب', 'Asr – Maghrib'), L('المغرب – العشاء', 'Maghrib – Isha'), L('بعد العشاء', 'After Isha')];
const CATS = () => [['food', L('طعام', 'Food')], ['home', L('سكن', 'Home')], ['move', L('مواصلات', 'Transport')], ['bills', L('فواتير', 'Bills')], ['work', L('عمل', 'Work')], ['health', L('صحة', 'Health')], ['learn', L('تعلّم', 'Learning')], ['give', L('صدقة', 'Charity')], ['fun', L('ترفيه', 'Fun')], ['other', L('أخرى', 'Other')]];
const CITIES = [['القاهرة', 'Cairo', 30.0444, 31.2357], ['الخرطوم', 'Khartoum', 15.5007, 32.5599], ['الرياض', 'Riyadh', 24.7136, 46.6753], ['جدة', 'Jeddah', 21.4858, 39.1925], ['دبي', 'Dubai', 25.2048, 55.2708], ['الدوحة', 'Doha', 25.2854, 51.531], ['عمّان', 'Amman', 31.9539, 35.9106], ['الدار البيضاء', 'Casablanca', 33.5731, -7.5898], ['إسطنبول', 'Istanbul', 41.0082, 28.9784], ['لندن', 'London', 51.5074, -0.1278]];

function fresh() {
  return {
    v: 1, _t: 0, lang: 'auto', name: '', ob: false, start: todayK(),
    goals: [], phases: [[], [], [], [], [], []],
    loc: { city: 'القاهرة', lat: 30.0444, lng: 31.2357, method: 'egypt' },
    periods: ['', '', '', '', '', ''], padj: { fajr: 0, duha: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 }, pbuf: { b: 10, a: 10 }, qiyam: { on: true, s: null, e: null }, wgoals: [], routine: [], days: {},
    minDone: 3, minFocus: 25, fh: 4, focus: [], timer: null,
    money: { cur: 'EGP', rate: 50, open: 0, split: false, wallets: [{ id: 'main', n: '', pct: 100 }], tx: [] },
    archive: [], lily: { model: 'claude-haiku-5-5', voice: false, gvoice: 'Sulafat', v: 3 }, chat: [], nt: { period: true, prayer: true }
  };
}
function load(o) {
  const d = fresh(); o = o && typeof o === 'object' ? o : {};
  const S2 = Object.assign(d, o);
  S2.money = Object.assign(fresh().money, o.money || {});
  S2.lily = Object.assign(fresh().lily, o.lily || {});
  S2.loc = Object.assign(fresh().loc, o.loc || {});
  S2.padj = Object.assign(fresh().padj, o.padj || {}); if ('sunrise' in S2.padj) { delete S2.padj.sunrise }
  S2.pbuf = Object.assign(fresh().pbuf, o.pbuf || {}); S2.qiyam = Object.assign(fresh().qiyam, o.qiyam || {});
  // phase goals became weekly goals: move each one into the first week of its phase
  if (!o.wgoals && (o.phases || []).some(p => p.length)) S2.wgoals = o.phases.flatMap((p, i) => p.map(x => ({ ...x, w: Math.floor(i * 30 / 7) })));
  S2.wgoals = S2.wgoals || [];
  if ((S2.lily.v || 0) < 2) S2.lily.model = 'claude-haiku-5-5';
  if ((S2.lily.v || 0) < 3) { S2.lily.voice = false; S2.lily.gvoice = S2.lily.gvoice || 'Sulafat'; S2.lily.v = 3 }
  S2.nt = Object.assign(fresh().nt, o.nt || {});
  while (S2.phases.length < 6) S2.phases.push([]);
  return S2;
}
let S; try { S = load(JSON.parse(localStorage.getItem(K))) } catch (e) { S = load() }
function save() { window.onSave && onSave(); try { localStorage.setItem(K, JSON.stringify(S)) } catch (e) { } }
const lilyKey = () => { try { return localStorage.getItem(LK) || '' } catch (e) { return '' } };

/* ---------- journey math ---------- */
const dayN = (k = todayK()) => Math.max(1, Math.min(180, diffD(S.start, k) + 1));
const phaseI = (k = todayK()) => Math.min(5, Math.floor((dayN(k) - 1) / 30));
const phaseStart = i => addD(S.start, i * 30);
// weekly goals: the journey has 26 weeks; each phase (30 days) spans 4-5 of them
const weekI = (k = todayK()) => Math.min(25, Math.floor((dayN(k) - 1) / 7));
const weekStart = w => addD(S.start, w * 7);
const phaseWeeks = i => { const a = Math.floor(i * 30 / 7), b = Math.min(25, Math.floor((i * 30 + 29) / 7)); const r = []; for (let w = a; w <= b; w++) r.push(w); return r };
const wgoal = id => S.wgoals.find(x => x.id === id);
const wgName = id => (wgoal(id) || {}).t || '';
const monthName = k => parseD(k).toLocaleDateString(LOC(), { month: 'short' });
const fmtDate = (k, o = { day: 'numeric', month: 'long', year: 'numeric' }) => parseD(k).toLocaleDateString(LOC(), o);

/* ---------- day structure (prayer periods) ---------- */
const ptCache = {};
// calculated times; Duha is 20 minutes after sunrise
function rawPrayers(k = todayK()) { const t = PT.times(parseD(k), S.loc.lat, S.loc.lng, S.loc.method); return { fajr: t.fajr, duha: t.sunrise + 20, dhuhr: t.dhuhr, asr: t.asr, maghrib: t.maghrib, isha: t.isha, sunrise: t.sunrise } }
// the person's actual prayer times (calculated + their adjustment)
function prayers(k = todayK()) {
  const key = k + S.loc.lat + S.loc.lng + S.loc.method + JSON.stringify(S.padj);
  if (ptCache[key]) return ptCache[key];
  const t = rawPrayers(k); Object.keys(S.padj).forEach(n => { if (t[n] != null) t[n] += S.padj[n] || 0 });
  return ptCache[key] = t;
}
const PRAY = () => [['fajr', L('الفجر', 'Fajr')], ['duha', L('الضحى', 'Duha')], ['dhuhr', L('الظهر', 'Dhuhr')], ['asr', L('العصر', 'Asr')], ['maghrib', L('المغرب', 'Maghrib')], ['isha', L('العشاء', 'Isha')]];
// prayer blocks are reserved: from "before" minutes ahead of the prayer to "after" minutes past it; no tasks inside them
function blocks(k = todayK()) {
  const t = prayers(k), b = num(S.pbuf.b), a = num(S.pbuf.a);
  const out = PRAY().map(([n, lb]) => ({ n, lb, at: t[n], s: t[n] - b, e: t[n] + a }));
  if (S.qiyam.on) { const qs = S.qiyam.s ?? (t.fajr - b - 60), qe = S.qiyam.e ?? (t.fajr - b - 10); if (qe > qs) out.unshift({ n: 'qiyam', lb: L('قيام الليل', 'Night prayer'), at: qs, s: qs, e: qe }) }
  return out;
}
const reservedAt = (s, e, k) => blocks(k).find(x => s < x.e && (e ?? s + 1) > x.s);
const curBlock = () => { const m = nowM(); return blocks().find(x => m >= x.s && m < x.e) };
const periodOf = m => { const w = windows(); const x = w.find(y => m >= y.s && m < y.e); return x ? x.i : m < w[0].s ? 5 : w.reduce((a, y) => m >= y.e ? y.i : a, 5) };
const tRange = t => t.s != null ? hm(t.s) + (t.e != null ? '–' + hm(t.e) : '') : '';
const taskMins = t => t.s != null && t.e != null && t.e > t.s ? Math.min(240, Math.max(5, t.e - t.s)) : 25;
// the free periods between prayer blocks, named by the person
function windows(k = todayK()) {
  const bl = blocks(k).filter(x => x.n !== 'qiyam'), ends = bl.map(x => x.e), starts = bl.slice(1).map(x => x.s).concat([24 * 60]);
  return PERIODS().map((n, i) => ({ i, n, t: S.periods[i] || '', s: ends[i], e: Math.max(ends[i], starts[i]) }));
}
function curPeriod() { const m = nowM(), w = windows(); return w.find(x => m >= x.s && m < x.e) || w[periodOf(m)] }

/* ---------- days & tasks ---------- */
function day(k = todayK()) {
  if (!S.days[k]) {
    S.days[k] = { tasks: [] };
    if (k >= todayK()) S.routine.forEach(r => S.days[k].tasks.push({ id: uid(), t: r.t, p: r.p, s: r.s ?? null, e: r.e ?? null, gid: r.gid || '', wid: r.wid || '', done: false, r: r.id }));
  }
  return S.days[k];
}
const focusOn = k => S.focus.filter(f => f.d === k).reduce((a, f) => a + f.m, 0);
const doneOn = k => (S.days[k]?.tasks || []).filter(t => t.done).length;
const complete = k => doneOn(k) >= S.minDone || focusOn(k) >= S.minFocus;
function streakInfo() {
  const t = todayK(); let s = 0, used = {}, best = 0, run = 0;
  for (let k = t; k >= S.start; k = addD(k, -1)) {
    if (complete(k)) { s++; continue }
    if (k === t) continue;
    const mo = k.slice(0, 7); if ((used[mo] || 0) < 2) { used[mo] = (used[mo] || 0) + 1; continue }
    break;
  }
  for (let k = S.start; k <= t; k = addD(k, 1)) { if (complete(k)) { run++; best = Math.max(best, run) } else if (k !== t) run = 0 }
  let missed = 0; for (let k = addD(t, -1); k >= S.start && !complete(k); k = addD(k, -1)) missed++;
  const mo = t.slice(0, 7), fz = 2 - Object.entries(used).filter(([m]) => m === mo).reduce((a, [, v]) => a + v, 0);
  return { s, best: Math.max(best, s), missed, freezes: Math.max(0, fz) };
}
const petLvl = s => s >= 90 ? 4 : s >= 30 ? 3 : s >= 7 ? 2 : s >= 3 ? 1 : 0;
function petState(ctx) {
  const st = streakInfo(), mood = st.missed >= 3 ? 'shadow' : st.missed >= 1 && !complete(todayK()) ? 'dim' : 'bright';
  let eyes = ctx || (mood === 'dim' ? 'sad' : mood === 'shadow' ? 'sleepy' : 'open');
  if (!ctx && mood === 'bright') { const m = nowM(), w = windows(); if (m >= w[5].s + 120 || m < w[0].s - 30) eyes = 'sleepy'; else if (S.timer && S.timer.run) eyes = 'angry'; else if (complete(todayK())) eyes = 'happy' }
  return { lvl: petLvl(st.s), month: phaseI() + 1, mood, eyes };
}

/* ---------- goals ---------- */
function goalProg(g) {
  if (g.metric === 'money') { const v = moneyTotal(); return { v, p: g.target ? Math.max(0, Math.min(1, v / g.target)) : 0, txt: usd(v) + ' / ' + usd(g.target || 0) } }
  if (g.target) return { v: g.cur || 0, p: Math.max(0, Math.min(1, (g.cur || 0) / g.target)), txt: fmtN(g.cur || 0, 1) + ' / ' + fmtN(g.target, 1) + (g.unit ? ' ' + g.unit : '') };
  const ts = S.wgoals.filter(x => x.gid === g.id).flatMap(x => x.tasks).concat(Object.values(S.days).flatMap(d => d.tasks).filter(t => t.gid === g.id && !t.ref)); const d = ts.filter(x => x.done).length;
  return { v: d, p: ts.length ? d / ts.length : 0, txt: ts.length ? L(`${d} من ${ts.length} مهام`, `${d} of ${ts.length} tasks`) : L('أضف أهدافًا أسبوعية لهذا الهدف', 'Add weekly goals for it') };
}
const goalName = id => (S.goals.find(g => g.id === id) || {}).t || '';

/* ---------- money ---------- */
const wallets = () => S.money.split ? S.money.wallets : [S.money.wallets[0]];
const wName = w => w.n || L('المحفظة الأساسية', 'Main wallet');
function walletBal(id) { let b = id === S.money.wallets[0].id ? num(S.money.open) : 0; S.money.tx.forEach(t => (t.alloc || []).forEach(a => { if (a.w === id) b += t.type === 'out' ? -a.usd : a.usd })); return b }
function moneyTotal() { return num(S.money.open) + S.money.tx.reduce((a, t) => a + (t.type === 'in' ? t.usd : t.type === 'out' ? -t.usd : 0), 0) }
function monthTx(mo = todayK().slice(0, 7)) { return S.money.tx.filter(t => t.k.slice(0, 7) === mo) }
function addTx({ type, amt, cur, rate, cat, note, w, k }) {
  amt = num(amt); rate = cur === 'USD' ? 1 : (num(rate) || S.money.rate);
  if (!(amt > 0)) return null;
  const u = Math.round(amt / rate * 100) / 100;
  if (cur !== 'USD') S.money.rate = rate;
  let alloc;
  if (type === 'in' && S.money.split && !w) { const ws = S.money.wallets, tot = ws.reduce((a, x) => a + num(x.pct), 0) || 1; alloc = ws.map(x => ({ w: x.id, usd: Math.round(u * num(x.pct) / tot * 100) / 100 })) }
  else alloc = [{ w: w || S.money.wallets[0].id, usd: u }];
  const t = { id: uid(), ts: Date.now(), k: k || todayK(), type, usd: u, amt, cur, rate, cat: cat || (type === 'in' ? 'income' : 'other'), note: note || '', alloc };
  S.money.tx.unshift(t); save(); return t;
}

/* ---------- focus timer ---------- */
function startFocus(tid, mins, label) {
  if (S.timer && S.timer.run) stopFocus(false);
  S.timer = { tid: tid || '', label: label || '', k: todayK(), dur: (mins || 25) * 60e3, start: Date.now(), acc: 0, run: true };
  save(); openFocus(); window.onTimer && onTimer();
}
const timerLeft = T => T.dur - T.acc - (T.run ? Date.now() - T.start : 0);
function pauseFocus() { const T = S.timer; if (!T) return; if (T.run) { T.acc += Date.now() - T.start; T.run = false } else { T.start = Date.now(); T.run = true } save(); window.onTimer && onTimer(); renderFocus() }
function stopFocus(ask = true) {
  const T = S.timer; if (!T) return; const spent = T.dur - Math.max(0, timerLeft(T));
  const m = Math.round(spent / 60e3); const t = findTask(T.tid);
  if (m >= 1) S.focus.push({ d: T.k, m, gid: t ? t.gid : '', tid: T.tid });
  S.timer = null; save(); window.onTimer && onTimer();
  if (ask && t && !t.done) { endAsk = { tid: T.tid, k: T.k }; renderFocus() } else closeFocus();
}
let endAsk = null;
function findTask(id, k) { for (const kk of k ? [k] : Object.keys(S.days)) { const t = (S.days[kk]?.tasks || []).find(x => x.id === id); if (t) return t } return null }

/* ---------- UI shell ---------- */
let tab = 'today', selPhase = null, selWeek = null, sheet = null;
const IC = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  journey: '<circle cx="6" cy="18" r="2"/><path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5"/><path d="M18 3v6M18 3h3l-1 1.5L21 6h-3"/>',
  money: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16" height="11" rx="3"/><circle cx="16" cy="13.5" r="1.2"/>',
  progress: '<path d="M5 20V13M12 20V8M19 20V4"/>',
  flame: '<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5 1 1.5 2 2 2.5 2C11 7.5 11.5 5 12 3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', send: '<path d="M4 12h14M13 6l6 6-6 6"/>',
  play: '<path d="M7 5l12 7-12 7z"/>', pause: '<path d="M8 5v14M16 5v14"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', box: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  phone: '<path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  hang: '<path d="M3 13.5c5-4.7 13-4.7 18 0l-2.3 2.6-3.7-1.6v-2.6a12 12 0 0 0-6 0v2.6L5.3 16.1z"/>',
  wave: '<path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 10v4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>', kbd: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>'
};
const ic = (n, s = 22) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
function toast(m) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; document.body.appendChild(d); setTimeout(() => d.remove(), 2600) }

function render() {
  setLang();
  document.title = 'Aura';
  const app = $('app');
  if (!S.ob) { document.body.className = ''; app.innerHTML = vWelcome(); $('nav').innerHTML = ''; return }
  document.body.className = tab === 'lily' ? 'lilyp' : '';
  app.innerHTML = ({ today: vToday, journey: vJourney, lily: () => LILY.view(), money: vMoney, progress: vProgress })[tab]();
  const ps = petState();
  $('nav').innerHTML = `<nav class="tabs g" aria-label="${L('التنقل', 'Navigation')}">
${navB('today', L('اليوم', 'Today'))}${navB('journey', L('الرحلة', 'Journey'))}
<button class="lily ${window.LILY && LILY.isLive() ? 'live' : ''}" id="navLily" aria-label="${window.LILY && LILY.isLive() ? L('افتح صفحة ليلي', 'Open Lily') : L('تحدّث مع ليلي', 'Talk to Lily')}" onclick="LILY.navTap()">${PET.svg({ ...ps, size: 88, still: true, talking: window.LILY && LILY.isLive() })}</button>
${navB('money', L('المال', 'Money'))}${navB('progress', L('تقدّمي', 'Progress'))}</nav><div id="lyPill"></div>`;
  if (window.LILY) LILY.paintPill();
  if (tab === 'lily') LILY.after();
}
const navB = (t, n) => `<button class="${tab === t ? 'on' : ''}" ${tab === t ? 'aria-current="page"' : ''} onclick="go('${t}')">${ic(t, 24)}${n}</button>`;
function go(t) { if (tab === 'lily' && t !== 'lily' && window.LILY) LILY.leave(); tab = t; window.scrollTo(0, 0); render() }

/* ---------- welcome / onboarding ---------- */
let ob = { step: 0, goals: ['', '', ''] };
const appIcon = s => `<div class="appicon" style="width:${s}px;height:${s}px;border-radius:${Math.round(s * .24)}px;background:#0B0A14;display:flex;align-items:center;justify-content:center" role="img" aria-label="Aura">${PET.svg({ lvl: 2, month: 1, mood: 'bright', eyes: 'open', size: Math.round(s * .8) })}</div>`;
function vWelcome() {
  const st = ob.step;
  if (st === 0) return `<div class="welcome">${appIcon(110)}<div style="font-size:24px;font-weight:600;letter-spacing:3px;margin-top:-4px">Aura</div>
<h1 style="font-size:28px;line-height:1.4;margin-top:16px">${L('6 أشهر تكفي<br>لتغيير حياتك', '6 months is enough<br>to change your life')}</h1>
<p class="mute" style="margin:0">${L('ضع أهدافك، قسّم يومك، وتابع مالك. وليلي معك كل يوم.', 'Set your goals, shape your day, track your money. Lily is with you every day.')}</p>
<div class="seg" style="width:100%;max-width:300px;margin-top:10px"><button class="${LANG === 'ar' ? 'on' : ''}" onclick="S.lang='ar';render()">العربية</button><button class="${LANG === 'en' ? 'on' : ''}" onclick="S.lang='en';render()">English</button></div>
<div style="flex:1"></div>
<button class="btn full" onclick="ob.step=1;render()">${L('ابدأ رحلتك', 'Start your journey')}</button>
<button class="btn ln" onclick="openSheet('sync')">${L('لدي حساب: سجّل الدخول بجوجل', 'I have an account: sign in with Google')}</button></div>`;
  if (st === 1) return `<div class="stack" style="padding-top:30px">
${obBack(0)}<span class="mute sm">${L('الخطوة 1 من 3', 'Step 1 of 3')}</span><h1>${L('من أنت، ومتى تبدأ؟', 'Who are you, and when do you start?')}</h1>
<label class="f">${L('اسمك', 'Your name')}<input class="in" id="obName" value="${esc(S.name)}" autocomplete="given-name" oninput="S.name=this.value"></label>
<label class="f">${L('بداية الرحلة', 'Journey start')}<input class="in" id="obStart" type="date" value="${S.start}" onchange="S.start=this.value||S.start"></label>
<p class="sm mute" style="margin:0">${L('الرحلة 180 يومًا في 6 مراحل، لكل شهر مرحلة.', 'The journey is 180 days in 6 phases, one per month.')}</p>
<button class="btn full" onclick="S.name=$('obName').value.trim();S.start=$('obStart').value||todayK();ob.step=2;render()">${L('التالي', 'Next')}</button></div>`;
  if (st === 2) return `<div class="stack" style="padding-top:30px">
${obBack(1)}<span class="mute sm">${L('الخطوة 2 من 3', 'Step 2 of 3')}</span><h1>${L('ما الذي سيتغير بعد 6 أشهر؟', 'What will change in 6 months?')}</h1>
<p class="sm mute" style="margin:0">${L('اكتب من هدف إلى 3 أهداف كبيرة. يمكنك تعديلها لاحقًا.', 'Write 1 to 3 big goals. You can edit them later.')}</p>
${[0, 1, 2].map(i => `<input class="in" id="obG${i}" value="${esc(ob.goals[i])}" oninput="ob.goals[${i}]=this.value" placeholder="${[L('مثال: ادخار 3,000$', 'e.g. Save $3,000'), L('مثال: إطلاق مشروعي', 'e.g. Launch my project'), L('مثال: 3 تمارين أسبوعيًا', 'e.g. Train 3 times a week')][i]}">`).join('')}
<button class="btn full" onclick="obGoals()">${L('التالي', 'Next')}</button></div>`;
  return `<div class="stack" style="padding-top:30px">
${obBack(2)}<span class="mute sm">${L('الخطوة 3 من 3', 'Step 3 of 3')}</span><h1>${L('يومك مقسّم بأوقات الصلاة', 'Your day follows prayer times')}</h1>
<p class="sm mute" style="margin:0">${L('اختر مدينتك لنحسب الأوقات على جهازك.', 'Pick your city so the times are calculated on your device.')}</p>
<select class="in" id="obCity" onchange="ob.city=+this.value">${CITIES.map((c, i) => `<option value="${i}" ${S.loc.city === c[0] ? 'selected' : ''}>${L(c[0], c[1])}</option>`).join('')}</select>
<button class="btn gl full" onclick="useMyLoc()">${L('استخدم موقعي الحالي', 'Use my current location')}</button>
<button class="btn full" onclick="obDone()">${L('ابدأ', 'Start')}</button></div>`;
}
const obBack = to => `<button class="btn ln" style="align-self:flex-start;padding:6px 0;display:inline-flex;align-items:center;gap:6px" onclick="ob.step=${to};render()"><span class="flip">${ic('back', 18)}</span> ${L('رجوع', 'Back')}</button>`;
function obGoals() {
  ob.goals = [0, 1, 2].map(i => $('obG' + i).value.trim());
  const gs = ob.goals.filter(Boolean); if (!gs.length) return toast(L('اكتب هدفًا واحدًا على الأقل', 'Write at least one goal'));
  S.goals = gs.map(t => ({ id: uid(), t, metric: /\$|دولار|ادخار|save/i.test(t) ? 'money' : 'manual', target: num((t.match(/[\d,.]+/) || [''])[0].replace(/,/g, '')) || 0, cur: 0, unit: '' }));
  ob.step = 3; render();
}
function obDone() { const c = CITIES[+$('obCity').value]; if (c && S.loc.city !== 'GPS') S.loc = { ...S.loc, city: c[0], lat: c[2], lng: c[3] }; S.ob = true; save(); tab = 'today'; render() }
function useMyLoc() {
  if (!navigator.geolocation) return toast(L('الموقع غير متاح', 'Location unavailable'));
  navigator.geolocation.getCurrentPosition(p => { S.loc = { ...S.loc, city: 'GPS', lat: +p.coords.latitude.toFixed(4), lng: +p.coords.longitude.toFixed(4) }; save(); toast(L('تم تحديد موقعك', 'Location set')); if (sheet) renderSheet() },
    () => toast(L('تعذّر تحديد الموقع', 'Could not get location')), { timeout: 10000 });
}

/* ---------- Today ---------- */
function vToday() {
  const k = todayK(), d = day(k), st = streakInfo(), n = dayN(), pi = phaseI(), w = windows(k), cp = curPeriod(), cb = curBlock();
  const greet = (() => { const h = new Date().getHours(); return h < 12 ? L('صباح الخير', 'Good morning') : h < 18 ? L('مساء الخير', 'Good afternoon') : L('مساء الخير', 'Good evening') })();
  const pfill = i => { const s = i * 30 + 1; if (n >= s + 30) return 'background:var(--acc)'; if (n < s) return ''; const p = Math.round((n - s + 1) / 30 * 100); return `background:linear-gradient(to ${LANG === 'ar' ? 'left' : 'right'},var(--acc) ${p}%,#DCD4FF ${p}%)` };
  const nm = nowM(), nowTask = d.tasks.find(t => !t.done && t.s != null && t.s <= nm && (t.e == null || nm < t.e)) || d.tasks.find(t => !t.done && t.s == null && t.p === cp.i) || d.tasks.find(t => !t.done && t.s != null && t.s > nm) || d.tasks.find(t => !t.done);
  const T = S.timer, running = T && T.k === k;
  const fm = focusOn(k), fr = Math.min(1, fm / (S.fh * 60));
  const left = Math.max(0, cp.e - nowM());
  const ord = t => t.s != null ? t.s : (w[t.p] || w[0]).s;
  const tasks = [...d.tasks].sort((a, b) => (a.done - b.done) || (ord(a) - ord(b)));
  const need = Math.max(0, S.minDone - doneOn(k));
  return `<div class="stack">
<div class="row sp"><div><div class="sm mute">${new Date().toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1 style="font-size:22px">${greet}${S.name ? '، ' + esc(S.name) : ''}</h1></div>
<button class="chip g acc" onclick="go('progress')" aria-label="${L('السلسلة', 'Streak')}">${ic('flame', 18)}${st.s}</button></div>
<button class="card g stack" style="gap:10px;border:1px solid var(--rim);text-align:inherit" onclick="go('journey')">
<div class="row sp sm"><span class="b">${L(`اليوم ${n} من 180`, `Day ${n} of 180`)}</span><span class="acc b">${L('مرحلة', 'Phase')} ${PHASES()[pi]}</span></div>
<div class="phases">${[0, 1, 2, 3, 4, 5].map(i => `<i style="${pfill(i)}"></i>`).join('')}</div></button>
<div class="now">
${cb && !running ? `<div class="row sp"><span class="sm lt">${L('الآن', 'Now')}</span><span class="sm mt" dir="ltr">${hm(cb.s)} – ${hm(cb.e)}</span></div>
<div class="row" style="gap:12px">${ic('moon', 28)}<div class="stack" style="gap:2px"><span style="font-size:18px;font-weight:600">${cb.n === 'qiyam' ? cb.lb : L('وقت صلاة ', 'Time for ') + cb.lb}</span><span class="sm mt">${L('وقت محجوز للصلاة. المهام تعود بعده.', 'Reserved for prayer. Tasks resume after it.')}</span></div></div>` : `<div class="row sp"><span class="sm lt">${L('الآن', 'Now')} · ${cp.n}${cp.t ? ' · ' + esc(cp.t) : ''}</span><span class="sm mt" dir="ltr">${hm(cp.s)} – ${hm(cp.e)}</span></div>
${running ? `<div class="row" style="gap:14px"><div style="font-size:34px;font-weight:300;direction:ltr" id="miniT">${fmtT(timerLeft(T))}</div><div class="stack" style="gap:2px"><span class="b">${esc((findTask(T.tid) || {}).t || T.label || L('جلسة تركيز', 'Focus session'))}</span><span class="sm mt">${T.run ? L('جلسة تركيز جارية', 'Focus running') : L('متوقفة مؤقتًا', 'Paused')}</span></div></div>
<button class="btn" onclick="openFocus()">${L('افتح المؤقت', 'Open timer')}</button>` :
      nowTask ? `<div class="stack" style="gap:4px"><span style="font-size:17px;font-weight:600">${esc(nowTask.t)}</span><span class="sm mt">${nowTask.s != null ? `<span dir="ltr">${tRange(nowTask)}</span> · ` : ''}${nowTask.gid ? L('يخدم: ', 'Serves: ') + esc(goalName(nowTask.gid)) + ' · ' : ''}${L(`تبقّى من الفترة ${Math.floor(left / 60)} س ${left % 60} د`, `${Math.floor(left / 60)}h ${left % 60}m left in this period`)}</span></div>
<button class="btn" onclick="startFocus('${nowTask.id}',${taskMins(nowTask)})">${L(`ابدأ التركيز · ${taskMins(nowTask)} د`, `Start focus · ${taskMins(nowTask)} min`)}</button>` :
        `<span class="mt sm">${L('لا مهام في هذه الفترة. أضف مهمة أو ابدأ جلسة تركيز حرة.', 'No tasks in this period. Add one or start a free focus session.')}</span>
<div class="grid2"><button class="btn gl" style="color:var(--ink)" onclick="openSheet('task',{p:${cp.i}})">${L('+ مهمة', '+ Task')}</button><button class="btn" onclick="startFocus('',25,'')">${L('تركيز حر', 'Free focus')}</button></div>`}`}
</div>
<div class="card g row" style="gap:12px;padding:12px 16px"><span class="sm b" style="flex:none">${L('مؤشر التركيز', 'Focus meter')}</span><div class="meter"><i style="inset-inline-start:${(fr * 100).toFixed(0)}%"></i></div><span class="sm b acc">${Math.round(fr * 100)}%</span></div>
<div class="sec"><h2>${L('مهام اليوم', 'Today')}</h2><span class="sm mute">${complete(k) ? L('يومك مكتمل', 'Day complete') : need ? L(`${need} مهام ويكتمل يومك`, `${need} more to complete your day`) : ''}</span></div>
<div class="card g list" style="padding:4px 16px">${tasks.length ? tasks.map(t => taskRow(t, k)).join('') : `<div class="empty">${L('لا مهام بعد. ابدأ بأهم 3 مهام.', 'No tasks yet. Start with your top 3.')}</div>`}
<div><button class="btn ln" style="width:100%" onclick="openSheet('task',{p:${cp.i}})">${ic('plus', 18)} ${L('إضافة مهمة', 'Add task')}</button></div></div>
<div class="sec"><h2>${L('هيكل يومك', 'Your day')}</h2><button class="btn ln sm" onclick="openSheet('structure')">${L('تعديل', 'Edit')}</button></div>
<div class="card g list" style="padding:4px 16px">${[...blocks(k).map(b => ({ b, s: b.s })), ...w.map(x => ({ x, s: x.s }))].sort((a, c) => a.s - c.s).map(({ b, x }) => b
    ? `<div class="row pblock" style="padding:8px 0"><span class="sm" dir="ltr" style="width:92px;flex:none">${hm(b.s)}–${hm(b.e)}</span><span style="flex:1" class="sm">${ic('moon', 15)} ${b.lb}${b.n !== 'qiyam' ? ` <span class="xs mute" style="margin-inline-start:4px">${L("الأذان", "at")} <bdi>${hm(b.at)}</bdi></span>` : ''}</span><span class="xs">${L('محجوز', 'Reserved')}</span></div>`
    : `<div class="row" style="padding:10px 0;${x.i === cp.i && !cb ? 'font-weight:600' : ''}"><span class="sm mute" dir="ltr" style="width:92px;flex:none">${hm(x.s)}–${hm(x.e)}</span><span style="flex:1">${x.t ? esc(x.t) : `<span class="mute">${x.n}</span>`}</span><span class="xs mute">${d.tasks.filter(t => t.p === x.i).length || ''}</span></div>`).join('')}</div>
</div>`;
}
const fmtT = ms => { ms = Math.max(0, ms); const s = Math.round(ms / 1000); return pad(Math.floor(s / 60)) + ':' + pad(s % 60) };
function taskRow(t, k) {
  return `<div class="task ${t.done ? 'done' : ''}"><input type="checkbox" ${t.done ? 'checked' : ''} aria-label="${esc(t.t)}" onchange="toggleTask('${k}','${t.id}')">
<button class="t" style="border:0;background:none;text-align:inherit;padding:0" onclick="openSheet('task',{k:'${k}',id:'${t.id}'})">${esc(t.t)}<div class="xs mute">${t.s != null ? `<span dir="ltr">${tRange(t)}</span>` : PERIODS()[t.p] || ''}</div></button>
${t.wid || t.gid ? `<span class="tag">${esc(wgName(t.wid) || goalName(t.gid))}</span>` : `<span class="tag" style="background:rgba(217,61,74,.12);color:#C2394A">${L('بلا هدف', 'No goal')}</span>`}
${!t.done ? `<button class="ib" style="width:34px;height:34px" aria-label="${L('ابدأ التركيز', 'Start focus')}" onclick="startFocus('${t.id}',${taskMins(t)})">${ic('play', 16)}</button>` : ''}</div>`;
}
function toggleTask(k, id) { const t = findTask(id, k); if (!t) return; const was = complete(k); t.done = !t.done; if (t.ref && t.wid) { const x = (wgoal(t.wid) || { tasks: [] }).tasks.find(y => y.id === t.ref); if (x) x.done = t.done } save(); render(); if (!was && complete(k)) toast(L('اكتمل يومك! ليلي فخورة بك', 'Day complete! Lily is proud of you')) }

/* ---------- Journey ---------- */
function vJourney() {
  const cur = phaseI(), sel = selPhase ?? cur, wks = phaseWeeks(sel), cw = weekI(), wk = wks.includes(selWeek) ? selWeek : wks.includes(cw) ? cw : wks[0], pg = S.wgoals.filter(x => x.w === wk);
  const end = addD(S.start, 179);
  return `<div class="stack">
<div class="row sp"><div><h1>${L('رحلتي', 'My journey')}</h1><div class="sm mute">${fmtDate(S.start)} – ${fmtDate(end)}</div></div>
<button class="chip g acc" onclick="openSheet('goal')">${L('+ هدف', '+ Goal')}</button></div>
<div class="card g" style="padding:18px 8px 14px"><div class="tl">${PHASES().map((n, i) => `<button class="${i < cur ? 'done' : i === cur ? 'cur' : ''} ${i === sel ? 'sel' : ''}" onclick="selPhase=${i};selWeek=null;render()"><span class="n">${i + 1}</span><span class="l ${i === cur ? 'acc b' : ''}">${n}</span><span class="m">${monthName(phaseStart(i))}</span></button>`).join('')}</div></div>
<div class="sec"><h2>${L('أهداف الرحلة', 'Journey goals')}</h2><span class="sm mute">${S.goals.length}</span></div>
<div class="card g list" style="padding:4px 16px">${S.goals.length ? S.goals.map(g => { const p = goalProg(g); return `<button style="all:unset;display:flex;flex-direction:column;gap:8px;padding:12px 0;cursor:pointer;width:100%" onclick="openSheet('goal',{id:'${g.id}'})">
<div class="row sp"><span class="b">${esc(g.t)}</span><span class="acc b">${Math.round(p.p * 100)}%</span></div><div class="bar"><i style="width:${p.p * 100}%"></i></div><span class="xs mute">${esc(p.txt)}${g.metric === 'money' ? L(' · مرتبط بالمال', ' · linked to money') : ''}</span></button>` }).join('') : `<div class="empty">${L('أضف هدفك الأول', 'Add your first goal')}</div>`}</div>
<div class="sec"><h2>${L('أهداف أسبوعية', 'Weekly goals')} · ${PHASES()[sel]}</h2><button class="btn ln sm" onclick="openSheet('wgoal',{w:${wk}})">${L('+ هدف أسبوعي', '+ Weekly goal')}</button></div>
<div class="wks">${wks.map(w => `<button class="${w === wk ? 'on' : ''} ${w === cw ? 'cur' : ''}" onclick="selWeek=${w};render()"><b>${L('أسبوع', 'Week')} ${w + 1}</b><span>${fmtDate(weekStart(w), { day: 'numeric', month: 'short' })}</span></button>`).join('')}</div>
${pg.length ? pg.map(x => { const d = x.tasks.filter(t => t.done).length; return `<div class="card g" style="padding:12px 16px"><div class="row sp"><button style="all:unset;cursor:pointer;flex:1" onclick="openSheet('wgoal',{w:${wk},id:'${x.id}'})"><div class="b">${esc(x.t)}</div><div class="xs mute">${x.gid ? L('يخدم: ', 'Serves: ') + esc(goalName(x.gid)) : ''}</div></button><span class="tag">${d}/${x.tasks.length}</span></div>
<div class="list">${x.tasks.map(t => `<label class="task ${t.done ? 'done' : ''}"><input type="checkbox" ${t.done ? 'checked' : ''} onchange="togglePT('${x.id}','${t.id}')"><span class="t">${esc(t.t)}</span><button class="ib" style="width:32px;height:32px" aria-label="${L('أضف إلى اليوم', 'Add to today')}" onclick="event.preventDefault();toToday('${x.id}','${t.id}')">${ic('plus', 16)}</button></label>`).join('')}
<div class="row" style="padding-top:8px"><input class="in" id="nt_${x.id}" placeholder="${L('مهمة جديدة لهذا الهدف', 'New task for this goal')}" style="min-height:40px" onkeydown="if(event.key==='Enter')addPT('${x.id}')"><button class="ib" aria-label="${L('إضافة', 'Add')}" onclick="addPT('${x.id}')">${ic('plus', 18)}</button></div></div></div>` }).join('') : `<div class="card g empty">${L('لا أهداف لهذا الأسبوع بعد. ما الذي ستنجزه فيه؟', 'No goals for this week yet. What will you achieve in it?')}</div>`}
</div>`;
}
function togglePT(wid, tid) { const t = wgoal(wid).tasks.find(x => x.id === tid); t.done = !t.done; save(); render() }
function addPT(wid) { const v = $('nt_' + wid).value.trim(); if (!v) return; wgoal(wid).tasks.push({ id: uid(), t: v, done: false }); save(); render() }
function toToday(wid, tid) { const x = wgoal(wid), t = x.tasks.find(y => y.id === tid); openSheet('task', { pre: { t: t.t, wid, gid: x.gid, ref: tid } }) }

/* ---------- Money ---------- */
function vMoney() {
  const mt = monthTx(), inc = mt.filter(t => t.type === 'in').reduce((a, t) => a + t.usd, 0), out = mt.filter(t => t.type === 'out').reduce((a, t) => a + t.usd, 0);
  const byCat = {}; mt.filter(t => t.type === 'out').forEach(t => byCat[t.cat] = (byCat[t.cat] || 0) + t.usd);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]), CN = Object.fromEntries(CATS()), cc = ['#6A4DF0', '#9D87FF', '#C9BAFF', '#E2DAFF', '#B9B5CC'];
  const mg = S.goals.find(g => g.metric === 'money');
  return `<div class="stack">
<div class="row sp"><h1>${L('المال', 'Money')}</h1><button class="chip g mute" style="font-weight:400" onclick="openSheet('rate')">${new Date().toLocaleDateString(LOC(), { month: 'long' })} · USD · ${fmtN(S.money.rate, 2)} ${esc(S.money.cur)}</button></div>
<div class="card g stack" style="border-radius:26px;padding:18px;gap:12px">
<div class="row sp" style="align-items:flex-end"><div><div class="sm mute">${L('الرصيد الكلي', 'Total balance')}</div><div style="font-size:34px;font-weight:600;direction:ltr;text-align:start">${usd(moneyTotal(), 2)}</div></div>
<div class="sm" style="text-align:end"><div style="color:var(--ok)">${L('دخل الشهر', 'Month income')} <span dir="ltr">+${usd(inc)}</span></div><div style="color:var(--bad)">${L('مصروف الشهر', 'Month spending')} <span dir="ltr">−${usd(out)}</span></div></div></div>
${cats.length ? `<div style="display:flex;height:8px;border-radius:8px;overflow:hidden;gap:2px">${cats.map(([c, v], i) => `<i style="flex:${v};background:${cc[Math.min(i, 4)]}"></i>`).join('')}</div>
<div class="row xs mute" style="flex-wrap:wrap;gap:12px">${cats.slice(0, 5).map(([c, v]) => `<span>${CN[c] || c} ${Math.round(v / out * 100)}%</span>`).join('')}</div>` : ''}
${mg ? (() => { const p = goalProg(mg); return `<div style="border-top:1px solid var(--line);padding-top:12px" class="stack"><div class="row sp sm"><span class="b">${L('هدف الرحلة: ', 'Journey goal: ')}${esc(mg.t)}</span><span class="acc b">${Math.round(p.p * 100)}%</span></div><div class="bar"><i style="width:${p.p * 100}%"></i></div></div>` })() : ''}
</div>
${!S.money.open && !S.money.tx.length ? `<button class="card g row" style="gap:10px;border:1px dashed var(--acc2);text-align:inherit" onclick="openSheet('rate')">${ic('money', 20)}<span class="sm">${L('ابدأ بإدخال رصيدك الافتتاحي: كم لديك من المال الآن؟', 'Start with your starting balance: how much money do you have now?')}</span></button>` : ''}
<div class="grid2"><button class="btn dk" onclick="openSheet('tx',{type:'in'})">+ ${L('دخل', 'Income')}</button><button class="btn gl" onclick="openSheet('tx',{type:'out'})">− ${L('مصروف', 'Expense')}</button></div>
${S.money.split ? `<div class="grid3">${S.money.wallets.map((w, i) => `<div class="card g" style="padding:12px;border-radius:18px"><span style="display:block;width:10px;height:10px;border-radius:50%;background:${cc[i % 5]}"></span><div class="sm mute" style="margin-top:4px">${esc(wName(w))}</div><div class="b" dir="ltr" style="text-align:start">${usd(walletBal(w.id))}</div></div>`).join('')}</div>` : ''}
<div class="sec"><h2>${L('آخر العمليات', 'Recent')}</h2><button class="btn ln sm" onclick="openSheet('wallets')">${L('المحافظ', 'Wallets')}</button></div>
<div class="card g list" style="padding:2px 16px">${S.money.tx.length ? S.money.tx.slice(0, 30).map(t => `<button style="all:unset;display:flex;align-items:center;gap:12px;padding:10px 0;width:100%;cursor:pointer" onclick="openSheet('txv',{id:'${t.id}'})"><div style="flex:1;min-width:0"><div class="b sm">${esc(t.note || (t.type === 'in' ? L('دخل', 'Income') : CN[t.cat] || t.cat))}</div><div class="xs mute">${fmtDate(t.k, { day: 'numeric', month: 'short' })}${S.money.split ? ' · ' + esc(t.alloc.map(a => wName(S.money.wallets.find(w => w.id === a.w) || {})).join('، ')) : ''}${t.cur !== 'USD' ? ` · <span dir="ltr">${fmtN(t.amt)} ${esc(t.cur)} ÷ ${fmtN(t.rate, 2)}</span>` : ''}</div></div><span class="b" dir="ltr" style="color:${t.type === 'in' ? 'var(--ok)' : 'var(--bad)'}">${t.type === 'in' ? '+' : '−'}${usd(t.usd, 2)}</span></button>`).join('') : `<div class="empty">${L('سجّل أول دخل أو مصروف', 'Log your first income or expense')}</div>`}</div>
</div>`;
}

/* ---------- Progress ---------- */
function vProgress() {
  const st = streakInfo(), t = todayK(), n = dayN();
  const cells = []; for (let i = 0; i < 180; i++) { const k = addD(S.start, i); let c = 'rgba(255,255,255,.75)'; if (k < t || k === t) { const dn = doneOn(k), f = focusOn(k); const sc = (complete(k) ? 2 : 0) + (dn > S.minDone ? 1 : 0) + (f >= 60 ? 1 : 0); c = ['#E6E0FF', '#C9BAFF', '#9D87FF', '#7F66F2', '#6A4DF0'][Math.min(4, sc)]; if (!complete(k) && dn === 0 && f === 0) c = '#E6E0FF' } if (k === t) c = '#1B1830'; cells.push(`<i style="background:${c}" title="${k}"></i>`) }
  const wk = []; for (let i = 6; i >= 0; i--) wk.push(addD(t, -i)); const hrs = wk.map(k => focusOn(k) / 60), mx = Math.max(S.fh, ...hrs);
  const tot = wk.reduce((a, k) => a + focusOn(k), 0) / 60;
  const badges = [7, 30, 60, 90, 180];
  return `<div class="stack">
<div class="row sp"><h1>${L('تقدّمي', 'Progress')}</h1><button class="ib" aria-label="${L('الإعدادات', 'Settings')}" onclick="openSheet('settings')">${ic('gear', 20)}</button></div>
<div style="border-radius:24px;padding:16px 18px;background:#0B0A14;color:#fff;display:flex;align-items:center;gap:14px">
<div style="flex:none;width:74px;display:flex;justify-content:center">${PET.svg({ ...petState(), size: 70 })}</div>
<div class="stack" style="gap:3px"><span style="font-size:20px;font-weight:600">${L(`${st.s} يومًا متتاليًا`, `${st.s} day streak`)}</span><span class="sm" style="color:#B9B5CC">${L(`أطول سلسلة ${st.best} · بقي لك ${st.freezes} يوم تجميد هذا الشهر`, `Best ${st.best} · ${st.freezes} freeze days left this month`)}</span></div></div>
<div class="card g stack" style="gap:10px"><div class="row sp sm"><span class="b">${L('الرحلة يومًا بيوم', 'The journey, day by day')}</span><span class="mute" dir="ltr">${n} / 180</span></div>
<div class="heat">${cells.join('')}</div><div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));font-size:10px;color:#8A86A0;text-align:center">${PHASES().map(p => `<span>${p}</span>`).join('')}</div></div>
<div class="card g stack" style="gap:10px"><div class="row sp sm"><span class="b">${L('ساعات التركيز هذا الأسبوع', 'Focus hours this week')}</span><span class="acc b">${fmtN(tot, 1)} ${L('س', 'h')}</span></div>
<div class="weekbars">${wk.map((k, i) => `<div><b style="height:${Math.max(4, hrs[i] / mx * 52)}px;${k === t ? '' : 'opacity:.85'}"></b><span class="xs mute">${parseD(k).toLocaleDateString(LOC(), { weekday: 'narrow' })}</span></div>`).join('')}</div></div>
<div class="card g row sp">${badges.map(b => `<div class="stack" style="align-items:center;gap:5px"><span style="width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;${st.best >= b ? 'background:var(--acc);color:#fff' : 'background:#fff;color:#8A86A0'}">${b}</span><span class="xs mute">${L('يومًا', 'days')}</span></div>`).join('')}</div>
<div class="sec"><h2>${L('رحلاتي', 'My journeys')}</h2>${n >= 150 ? `<button class="btn ln sm" onclick="openSheet('finish')">${L('إنهاء الرحلة', 'Finish journey')}</button>` : ''}</div>
${S.archive.length ? S.archive.map(a => `<div class="card g stack" style="gap:6px"><div class="row sp"><span class="b">${esc(a.headline)}</span>${ic('box', 20)}</div><span class="xs mute">${fmtDate(a.start)} – ${fmtDate(a.end)}</span><div class="row xs mute" style="flex-wrap:wrap;gap:10px"><span>${L('أفضل سلسلة', 'Best streak')} ${a.best}</span><span>${L('ساعات تركيز', 'Focus hours')} ${fmtN(a.hours, 1)}</span><span>${L('أيام مكتملة', 'Complete days')} ${a.days}</span></div>${a.goals.map(g => `<div class="xs">• ${esc(g.t)} · ${g.p}%</div>`).join('')}</div>`).join('') :
      `<div class="card g row" style="gap:12px;border-style:dashed;border-color:#C9BAFF">${ic('box', 22)}<span class="sm mute">${L('بطاقة رحلتك الأولى تظهر هنا بعد اليوم 180، مع تقرير ما أنجزته.', 'Your first journey card appears here after day 180, with a report of what you achieved.')}</span></div>`}
</div>`;
}

/* ---------- focus overlay ---------- */
let focusOpen = false, tick = null;
function openFocus() { focusOpen = true; renderFocus() }
function closeFocus() { focusOpen = false; endAsk = null; const f = $('focus'); if (f) f.remove(); render() }
function renderFocus() {
  let f = $('focus'); if (!focusOpen) { f && f.remove(); return }
  if (!f) { f = document.createElement('div'); f.id = 'focus'; f.className = 'focus'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); document.body.appendChild(f) }
  if (endAsk) {
    const t = findTask(endAsk.tid, endAsk.k);
    f.innerHTML = `${PET.svg({ ...petState('excited'), size: 150 })}<h2 style="font-size:22px;text-align:center">${L('انتهت الجلسة. هل أتممت المهمة؟', 'Session over. Did you finish the task?')}</h2><div class="sm" style="color:#B9B5CC">${esc(t ? t.t : '')}</div>
<button class="btn full" style="max-width:320px" onclick="const t=findTask(endAsk.tid,endAsk.k);if(t){t.done=true;save()}closeFocus();toast(L('أحسنت','Well done'))">${L('نعم، تمت', 'Yes, done')}</button>
<div class="grid2" style="width:100%;max-width:320px"><button class="btn gl" style="color:#fff;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.1)" onclick="const a=endAsk;endAsk=null;startFocus(a.tid,10)">+10 ${L('دقائق', 'min')}</button><button class="btn gl" style="color:#fff;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.1)" onclick="closeFocus()">${L('لم أنتهِ بعد', 'Not yet')}</button></div>`;
    return;
  }
  const T = S.timer; if (!T) { closeFocus(); return }
  const t = findTask(T.tid), left = timerLeft(T), p = 1 - left / T.dur, C = 2 * Math.PI * 120;
  f.innerHTML = `<div class="row" style="position:absolute;top:calc(16px + var(--st));inset-inline:16px;justify-content:space-between"><button class="ib" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.1);color:#fff" aria-label="${L('تصغير', 'Minimize')}" onclick="focusOpen=false;renderFocus();render()">${ic('x', 18)}</button><span class="sm" style="color:#B9B5CC">${L('وضع التركيز', 'Focus mode')}</span><span style="width:42px"></span></div>
<div class="sm" style="color:#C9BAFF">${t && t.gid ? esc(goalName(t.gid)) : ''}</div><div style="font-size:20px;font-weight:600;text-align:center">${esc(t ? t.t : T.label || L('تركيز حر', 'Free focus'))}</div>
<div class="ring"><svg viewBox="0 0 260 260"><circle cx="130" cy="130" r="120" stroke="rgba(255,255,255,.1)" stroke-width="8" fill="none"/><circle id="fRing" cx="130" cy="130" r="120" stroke="#9D87FF" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}"/></svg>
<div class="tm"><div style="margin-bottom:-6px">${PET.svg({ ...petState('angry'), size: 64 })}</div><span id="fTime">${fmtT(left)}</span><span class="sm" style="color:#B9B5CC">${T.run ? '' : L('متوقف مؤقتًا', 'Paused')}</span></div></div>
<div class="row" style="gap:18px"><button class="ib" style="width:58px;height:58px;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.1);color:#fff" aria-label="${T.run ? L('إيقاف مؤقت', 'Pause') : L('استئناف', 'Resume')}" onclick="pauseFocus()">${ic(T.run ? 'pause' : 'play')}</button>
<button class="ib" style="width:58px;height:58px;background:#D93D4A;border:0;color:#fff" aria-label="${L('إنهاء الجلسة', 'End session')}" onclick="stopFocus()">${ic('stop')}</button></div>`;
}
function loop() {
  const T = S.timer;
  if (T && T.run && timerLeft(T) <= 0) { T.acc = T.dur; T.run = false; save(); focusOpen = true; stopFocus(true); beep() }
  if (focusOpen && S.timer) { const el = $('fTime'); if (el) { el.textContent = fmtT(timerLeft(S.timer)); const C = 2 * Math.PI * 120; $('fRing').setAttribute('stroke-dashoffset', C * (timerLeft(S.timer) / S.timer.dur)) } }
  const m = $('miniT'); if (m && S.timer) m.textContent = fmtT(timerLeft(S.timer));
}
function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 660; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.2, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + 1.2); o.start(); o.stop(a.currentTime + 1.2) } catch (e) { } if (navigator.vibrate) navigator.vibrate([200, 100, 200]) }

/* ---------- sheets ---------- */
let sheetArg = {};
function openSheet(n, a = {}) { sheet = n; sheetArg = a; renderSheet() }
function closeSheet() { sheet = null; const s = $('sheet'); s && s.remove() }
function renderSheet() {
  let s = $('sheet'); if (!s) { s = document.createElement('div'); s.id = 'sheet'; s.className = 'sheet-bg'; s.onclick = e => { if (e.target === s) closeSheet() }; document.body.appendChild(s) }
  const body = SHEETS[sheet](sheetArg);
  s.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${body}</div>`;
}
const hd = t => `<div class="hd"><h2>${t}</h2><button class="ib" aria-label="${L('إغلاق', 'Close')}" onclick="closeSheet()">${ic('x', 18)}</button></div>`;
const goalOpts = sel => `<option value="">${L('بدون هدف', 'No goal')}</option>` + S.goals.map(g => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(g.t)}</option>`).join('');
const periodOpts = sel => PERIODS().map((p, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${p}${S.periods[i] ? ' · ' + esc(S.periods[i]) : ''}</option>`).join('');
let kp = { v: '' };
const SHEETS = {
  task(a) {
    const k = a.k || todayK(), t = a.id ? findTask(a.id, k) : null, pre = a.pre || {}, wk = weekI(k), ws = S.wgoals.filter(x => x.w === wk);
    const selW = t ? t.wid : pre.wid || (ws.length === 1 ? ws[0].id : '');
    return `${hd(t ? L('تعديل المهمة', 'Edit task') : L('مهمة جديدة', 'New task'))}
<input class="in" id="tT" value="${esc(t ? t.t : pre.t || '')}" placeholder="${L('ما المهمة؟', 'What is the task?')}">
<label class="f">${L('هدف الأسبوع الذي تخدمه', 'Weekly goal it serves')}<select class="in" id="tW" onchange="$('tNW').style.display=this.value==='new'?'grid':'none'"><option value="">${L('اختر هدفًا أسبوعيًا…', 'Pick a weekly goal…')}</option>${ws.map(x => `<option value="${x.id}" ${x.id === selW ? 'selected' : ''}>${esc(x.t)} · ${esc(goalName(x.gid))}</option>`).join('')}${t && t.wid && !ws.some(x => x.id === t.wid) && wgoal(t.wid) ? `<option value="${t.wid}" selected>${esc(wgName(t.wid))}</option>` : ''}<option value="new" ${!ws.length && !selW ? 'selected' : ''}>${L('+ هدف أسبوعي جديد', '+ New weekly goal')}</option></select></label>
<div class="grid2" id="tNW" style="display:${!ws.length && !selW ? 'grid' : 'none'}"><input class="in" id="tNWt" placeholder="${L('الهدف الأسبوعي', 'Weekly goal')}"><select class="in" id="tNWg">${goalOpts((S.goals[0] || {}).id)}</select></div>
<div class="grid2"><label class="f">${L('يبدأ', 'Starts')}<input class="in" type="time" id="tS" value="${t && t.s != null ? hm(t.s) : ''}" onchange="if(this.value)$('tP').value=periodOf(toM(this.value))"></label><label class="f">${L('ينتهي', 'Ends')}<input class="in" type="time" id="tE" value="${t && t.e != null ? hm(t.e) : ''}"></label></div>
<p class="xs mute" style="margin:-4px 0 0">${L('الوقت اختياري. بدونه تبقى المهمة في فترتها.', 'Time is optional. Without it the task stays in its period.')}</p>
<label class="f">${L('الفترة', 'Period')}<select class="in" id="tP">${periodOpts(t ? t.p : a.p ?? curPeriod().i)}</select></label>
${t ? '' : `<label class="row sm"><input type="checkbox" id="tR"> ${L('كررها كل يوم (روتين)', 'Repeat every day (routine)')}</label>`}
<button class="btn full" onclick="saveTask('${k}','${t ? t.id : ''}','${pre.ref || ''}')">${L('حفظ', 'Save')}</button>
${t ? `<button class="btn ln" style="color:var(--bad)" onclick="delTask('${k}','${t.id}')">${L('حذف المهمة', 'Delete task')}</button>` : ''}`;
  },
  goal(a) {
    const g = a.id ? S.goals.find(x => x.id === a.id) : null;
    return `${hd(g ? L('تعديل الهدف', 'Edit goal') : L('هدف جديد للرحلة', 'New journey goal'))}
<input class="in" id="gT" value="${esc(g ? g.t : '')}" placeholder="${L('مثال: ادخار 3,000$', 'e.g. Save $3,000')}">
<label class="f">${L('كيف نقيسه؟', 'How do we measure it?')}<select class="in" id="gM" onchange="$('gMan').style.display=this.value==='manual'?'grid':'none'"><option value="manual">${L('رقم أحدّثه بنفسي، أو المهام', 'A number I update, or tasks')}</option><option value="money" ${g && g.metric === 'money' ? 'selected' : ''}>${L('رصيدي في المال (بالدولار)', 'My money balance (USD)')}</option></select></label>
<div class="grid3" id="gMan" style="display:${g && g.metric === 'money' ? 'none' : 'grid'}"><label class="f">${L('الحالي', 'Current')}<input class="in" id="gC" inputmode="decimal" value="${g ? g.cur || '' : ''}"></label><label class="f">${L('الهدف', 'Target')}<input class="in" id="gN" inputmode="decimal" value="${g && g.metric !== 'money' ? g.target || '' : ''}"></label><label class="f">${L('الوحدة', 'Unit')}<input class="in" id="gU" value="${esc(g ? g.unit : '')}"></label></div>
<label class="f" id="gMon">${L('المبلغ المستهدف بالدولار (للمال)', 'Target in USD (for money)')}<input class="in" id="gTm" inputmode="decimal" value="${g && g.metric === 'money' ? g.target : ''}"></label>
<button class="btn full" onclick="saveGoal('${g ? g.id : ''}')">${L('حفظ', 'Save')}</button>
${g ? `<button class="btn ln" style="color:var(--bad)" onclick="if(confirm(L('حذف الهدف؟','Delete goal?'))){S.goals=S.goals.filter(x=>x.id!=='${g.id}');save();closeSheet();render()}">${L('حذف الهدف', 'Delete goal')}</button>` : ''}`;
  },
  wgoal(a) {
    const x = a.id ? wgoal(a.id) : null;
    return `${hd(L(`هدف الأسبوع ${a.w + 1}`, `Goal for week ${a.w + 1}`))}
<input class="in" id="pT" value="${esc(x ? x.t : '')}" placeholder="${L('مثال: صفحة هبوط ونموذج تسجيل', 'e.g. Landing page and sign-up form')}">
<label class="f">${L('يخدم هدف الرحلة', 'Serves journey goal')}<select class="in" id="pG">${goalOpts(x ? x.gid : (S.goals[0] || {}).id)}</select></label>
<button class="btn full" onclick="saveWG(${a.w},'${x ? x.id : ''}')">${L('حفظ', 'Save')}</button>
${x ? `<button class="btn ln" style="color:var(--bad)" onclick="S.wgoals=S.wgoals.filter(y=>y.id!=='${x.id}');save();closeSheet();render()">${L('حذف', 'Delete')}</button>` : ''}`;
  },
  structure() {
    const w = windows();
    return `${hd(L('هيكل يومك', 'Your day structure'))}<p class="sm mute" style="margin:0">${L('سمِّ كل فترة بين صلاتين بما تخصصه لها، وأضف مهامًا تتكرر يوميًا.', 'Name each period between prayers by what you give it, and add tasks that repeat daily.')}</p>
${w.map(x => `<label class="f"><span><span dir="ltr">${hm(x.s)}–${hm(x.e)}</span> · ${x.n}</span><input class="in" id="per${x.i}" value="${esc(S.periods[x.i])}" placeholder="${[L('قرآن وأذكار', 'Quran and remembrance'), L('عمل عميق', 'Deep work'), L('عمل وكسب', 'Work and earning'), L('رياضة وتعلّم', 'Exercise and learning'), L('عائلة', 'Family'), L('مراجعة اليوم ونوم', 'Review and sleep')][x.i]}"></label>`).join('')}
<h2 style="margin-top:6px">${L('أوقات الصلاة (محجوزة)', 'Prayer times (reserved)')}</h2>
<p class="sm mute" style="margin:0">${L('أدخل وقت الصلاة الفعلي. يُحجز وقت قبلها وبعدها ولا تُضاف فيه مهام. يُحفظ فرق كل وقت عن المحسوب ويُطبّق كل يوم.', 'Enter the actual prayer time. Time before and after it is reserved, with no tasks. Each difference from the calculated time is kept for every day.')}</p>
<div class="grid3">${PRAY().map(([n, lb]) => `<label class="f">${lb}${S.padj[n] ? ` <span class="acc">(${S.padj[n] > 0 ? '+' : ''}${S.padj[n]})</span>` : ''}<input class="in" type="time" id="pr_${n}" value="${hm(prayers()[n])}"></label>`).join('')}</div>
<div class="grid2"><label class="f">${L('دقائق قبل الصلاة', 'Minutes before')}<input class="in" id="pbB" inputmode="numeric" value="${S.pbuf.b}"></label><label class="f">${L('دقائق بعد الصلاة', 'Minutes after')}<input class="in" id="pbA" inputmode="numeric" value="${S.pbuf.a}"></label></div>
<label class="row"><input type="checkbox" id="qOn" ${S.qiyam.on ? 'checked' : ''}> ${L('قيام الليل', 'Night prayer (Qiyam)')}</label>
<div class="grid2"><label class="f">${L('يبدأ', 'Starts')}<input class="in" type="time" id="qS" value="${hm(blocks().find(b => b.n === 'qiyam')?.s ?? S.qiyam.s ?? 240)}"></label><label class="f">${L('ينتهي', 'Ends')}<input class="in" type="time" id="qE" value="${hm(blocks().find(b => b.n === 'qiyam')?.e ?? S.qiyam.e ?? 280)}"></label></div>
<button class="btn ln" style="align-self:flex-start" onclick="S.padj={fajr:0,duha:0,dhuhr:0,asr:0,maghrib:0,isha:0};save();renderSheet()">${L('ارجع للأوقات المحسوبة', 'Back to calculated times')}</button>
<h2 style="margin-top:6px">${L('الروتين اليومي', 'Daily routine')}</h2>
<div class="list">${S.routine.map(r => `<div class="row" style="padding:8px 0"><span style="flex:1">${esc(r.t)} <span class="xs mute">· ${r.s != null ? `<span dir="ltr">${tRange(r)}</span>` : PERIODS()[r.p]}</span></span><button class="ib" style="width:34px;height:34px" aria-label="${L('حذف', 'Delete')}" onclick="S.routine=S.routine.filter(x=>x.id!=='${r.id}');save();renderSheet()">${ic('trash', 16)}</button></div>`).join('') || `<div class="empty">${L('لا روتين بعد', 'No routine yet')}</div>`}</div>
<button class="btn full" onclick="saveStructure()">${L('حفظ', 'Save')}</button>`;
  },
  tx(a) {
    kp = { v: kp.type === a.type ? kp.v : '', type: a.type }; const out = a.type === 'out';
    return `${hd(out ? L('مصروف جديد', 'New expense') : L('دخل جديد', 'New income'))}
<div class="seg"><button id="cU" onclick="kp.cur='USD';txCur()">USD</button><button id="cL" onclick="kp.cur='L';txCur()">${esc(S.money.cur)}</button></div>
<div class="amt" id="kpV">0</div><div class="sm mute" id="kpU" style="text-align:center;min-height:20px"></div>
<label class="f" id="rateBox">${L('سعر الدولار', 'USD rate')}<input class="in" id="txR" inputmode="decimal" value="${S.money.rate}" oninput="kpShow()"></label>
<div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map(b => `<button onclick="kpKey('${b}')" aria-label="${b}">${b}</button>`).join('')}</div>
${out ? `<label class="f">${L('الفئة', 'Category')}<select class="in" id="txC">${CATS().map(c => `<option value="${c[0]}">${c[1]}</option>`).join('')}</select></label>` : ''}
${S.money.split ? `<label class="f">${out ? L('من محفظة', 'From wallet') : L('إلى', 'To')}<select class="in" id="txW">${out ? '' : `<option value="">${L('وزّعه على المحافظ تلقائيًا', 'Split across wallets')}</option>`}${S.money.wallets.map(w => `<option value="${w.id}">${esc(wName(w))}</option>`).join('')}</select></label>` : ''}
<input class="in" id="txN" placeholder="${out ? L('ملاحظة (اختياري)', 'Note (optional)') : L('المصدر، مثل: مشروع تصميم', 'Source, e.g. design project')}">
<button class="btn full ${out ? '' : 'dk'}" onclick="saveTx()">${L('حفظ', 'Save')}</button>`;
  },
  txv(a) {
    const t = S.money.tx.find(x => x.id === a.id); if (!t) return hd('');
    return `${hd(t.type === 'in' ? L('دخل', 'Income') : L('مصروف', 'Expense'))}<div class="amt">${t.type === 'in' ? '+' : '−'}${usd(t.usd, 2)}</div>
<div class="sm mute" style="text-align:center">${fmtDate(t.k)}${t.cur !== 'USD' ? ` · <span dir="ltr">${fmtN(t.amt)} ${esc(t.cur)} ÷ ${fmtN(t.rate, 2)}</span>` : ''}</div><div style="text-align:center">${esc(t.note)}</div>
<button class="btn ln" style="color:var(--bad)" onclick="if(confirm(L('حذف العملية؟','Delete this entry?'))){S.money.tx=S.money.tx.filter(x=>x.id!=='${t.id}');save();closeSheet();render()}">${L('حذف العملية', 'Delete entry')}</button>`;
  },
  rate() {
    return `${hd(L('الرصيد وسعر الصرف', 'Balance and exchange rate'))}<p class="sm mute" style="margin:0">${L('كل شيء يُحفظ بالدولار. حين تُدخل مبلغًا بعملتك المحلية يُقسم على سعر الصرف.', 'Everything is kept in USD. Local amounts are divided by the exchange rate.')}</p>
<label class="f">${L('الرصيد الافتتاحي بالدولار: المال الذي لديك الآن', 'Starting balance in USD: the money you have now')}<input class="in" id="rO" inputmode="decimal" value="${S.money.open || ''}" placeholder="0"></label>
<div class="grid2"><label class="f">${L('رمز العملة', 'Currency code')}<input class="in" id="rC" value="${esc(S.money.cur)}" maxlength="5" dir="ltr"></label><label class="f">${L('كم تساوي 1$', '1 USD equals')}<input class="in" id="rR" inputmode="decimal" value="${S.money.rate}"></label></div>
<button class="btn full" onclick="S.money.cur=$('rC').value.trim().toUpperCase()||'EGP';S.money.rate=num($('rR').value)||S.money.rate;S.money.open=num($('rO').value);save();closeSheet();render()">${L('حفظ', 'Save')}</button>`;
  },
  wallets() {
    return `${hd(L('المحافظ', 'Wallets'))}<label class="row"><input type="checkbox" id="wS" ${S.money.split ? 'checked' : ''} onchange="S.money.split=this.checked;save();renderSheet();render()"> ${L('قسّم دخلي على عدة محافظ', 'Split my income across wallets')}</label>
<p class="sm mute" style="margin:0">${S.money.split ? L('كل دخل يتوزع على المحافظ بالنسب التالية، وكل مصروف تختار محفظته. مثل محفظة للصدقة تصرف منها حين تتصدق.', 'Each income is split by these shares, and each expense picks its wallet, like a charity wallet you spend from when you give.') : L('كل دخلك ومصروفك في محفظة واحدة.', 'All income and spending go through one wallet.')}</p>
${S.money.split ? `<div class="list">${S.money.wallets.map((w, i) => `<div class="row" style="padding:8px 0"><input class="in" style="flex:2" value="${esc(w.n)}" placeholder="${L('اسم المحفظة', 'Wallet name')}" onchange="S.money.wallets[${i}].n=this.value;save()"><input class="in" style="flex:1" inputmode="decimal" value="${w.pct}" aria-label="%" onchange="S.money.wallets[${i}].pct=num(this.value);save()"><span class="mute">%</span>${i ? `<button class="ib" style="width:34px;height:34px;flex:none" aria-label="${L('حذف', 'Delete')}" onclick="S.money.wallets.splice(${i},1);save();renderSheet()">${ic('trash', 16)}</button>` : ''}</div>`).join('')}</div>
<button class="btn gl" onclick="S.money.wallets.push({id:uid(),n:'',pct:0});save();renderSheet()">+ ${L('محفظة', 'Wallet')}</button>` : ''}
<button class="btn full" onclick="closeSheet();render()">${L('تم', 'Done')}</button>`;
  },
  settings() {
    const hasKey = !!lilyKey();
    return `${hd(L('الإعدادات', 'Settings'))}
<label class="f">${L('اللغة', 'Language')}<div class="seg"><button class="${S.lang === 'auto' ? 'on' : ''}" onclick="S.lang='auto';save();render();renderSheet()">${L('لغة الهاتف', 'Phone')}</button><button class="${S.lang === 'ar' ? 'on' : ''}" onclick="S.lang='ar';save();render();renderSheet()">العربية</button><button class="${S.lang === 'en' ? 'on' : ''}" onclick="S.lang='en';save();render();renderSheet()">English</button></div></label>
<label class="f">${L('اسمك', 'Your name')}<input class="in" value="${esc(S.name)}" onchange="S.name=this.value.trim();save()"></label>
<div class="grid2"><label class="f">${L('بداية الرحلة', 'Journey start')}<input class="in" type="date" value="${S.start}" onchange="S.start=this.value||S.start;save();render()"></label>
<label class="f">${L('المدينة لأوقات الصلاة', 'City for prayer times')}<select class="in" onchange="const c=CITIES[+this.value];S.loc={...S.loc,city:c[0],lat:c[2],lng:c[3]};save();render()">${S.loc.city === 'GPS' ? `<option>${L('موقعي', 'My location')}</option>` : ''}${CITIES.map((c, i) => `<option value="${i}" ${S.loc.city === c[0] ? 'selected' : ''}>${L(c[0], c[1])}</option>`).join('')}</select></label></div>
<div class="grid2"><button class="btn gl" onclick="useMyLoc()">${L('استخدم موقعي', 'Use my location')}</button><label class="f">${L('طريقة الحساب', 'Method')}<select class="in" onchange="S.loc.method=this.value;save();render()">${[['egypt', L('الهيئة المصرية', 'Egyptian')], ['mwl', L('رابطة العالم الإسلامي', 'Muslim World League')], ['makkah', L('أم القرى', 'Umm al-Qura')], ['karachi', L('كراتشي', 'Karachi')], ['isna', 'ISNA']].map(m => `<option value="${m[0]}" ${S.loc.method === m[0] ? 'selected' : ''}>${m[1]}</option>`).join('')}</select></label></div>
<div class="grid3"><label class="f">${L('مهام اليوم المكتمل', 'Tasks for a full day')}<input class="in" inputmode="numeric" value="${S.minDone}" onchange="S.minDone=Math.max(1,num(this.value));save()"></label><label class="f">${L('أو دقائق تركيز', 'or focus minutes')}<input class="in" inputmode="numeric" value="${S.minFocus}" onchange="S.minFocus=Math.max(5,num(this.value));save()"></label><label class="f">${L('ساعات تركيز يومية', 'Daily focus hours')}<input class="in" inputmode="decimal" value="${S.fh}" onchange="S.fh=Math.max(.5,num(this.value));save()"></label></div>
<h2 style="margin-top:6px">${L('ليلي', 'Lily')}</h2>
<p class="sm mute" style="margin:0">${L('المكالمة الصوتية مع ليلي تعمل بمفتاح Gemini، والرسائل المكتوبة والصوتية تعمل بمفتاح Claude. يبقى المفتاحان على هذا الجهاز فقط.', 'Voice calls with Lily use a Gemini key; typed and voice messages use a Claude key. Both stay on this device only.')}</p>
<label class="f">${L('مفتاح Gemini (للمكالمة)', 'Gemini key (for calls)')}<input class="in" type="password" dir="ltr" placeholder="${window.LILY && LILY.geminiKey() ? '••••••••' : 'AIza…'}" onchange="try{localStorage.setItem('sixm-gemini-key',this.value.trim())}catch(e){};toast(L('حُفظ المفتاح','Key saved'))"></label>
<label class="f">${L('صوت ليلي في المكالمة', "Lily's voice on calls")}<select class="in" onchange="S.lily.gvoice=this.value;save()">${(window.LILY ? LILY.voices() : []).map(v => `<option value="${v[0]}" ${S.lily.gvoice === v[0] ? 'selected' : ''}>${v[0]} · ${v[1]}</option>`).join('')}</select></label>
<label class="f">${L('مفتاح Claude (للرسائل)', 'Claude key (for messages)')}<input class="in" type="password" dir="ltr" placeholder="${hasKey ? '••••••••' : 'sk-ant-…'}" onchange="try{localStorage.setItem(LK,this.value.trim())}catch(e){};toast(L('حُفظ المفتاح','Key saved'))"></label>
<div class="grid2"><label class="f">${L('النموذج', 'Model')}<select class="in" onchange="S.lily.model=this.value;save()">${[['claude-haiku-5-5', 'Haiku 5.5 · ' + L('الأوفر', 'cheapest')], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-opus-5-5', 'Opus 5.5 · ' + L('الأذكى', 'smartest')]].map(m => `<option value="${m[0]}" ${S.lily.model === m[0] ? 'selected' : ''}>${m[1]}</option>`).join('')}</select></label>
<label class="f">${L('قراءة ردود الرسائل بصوت الهاتف', 'Read message replies aloud')}<select class="in" onchange="S.lily.voice=this.value==='1';save()"><option value="0">${L('لا، نص فقط', 'No, text only')}</option><option value="1" ${S.lily.voice ? 'selected' : ''}>${L('نعم', 'Yes')}</option></select></label></div>
<h2 style="margin-top:6px">${L('حسابك وبياناتك', 'Account and data')}</h2>
${window.SYNC ? SYNC.rows() : ''}
<div class="grid2"><button class="btn gl" onclick="exportData()">${L('تصدير نسخة', 'Export backup')}</button><button class="btn gl" onclick="importData()">${L('استيراد نسخة', 'Import backup')}</button></div>
<button class="btn ln" style="color:var(--bad)" onclick="if(confirm(L('مسح كل البيانات على هذا الجهاز؟','Erase all data on this device?'))){localStorage.removeItem(K);location.reload()}">${L('مسح كل البيانات', 'Erase all data')}</button>
<p class="xs mute" style="text-align:center;margin:0">Aura · v${window.APPV || '1'}</p>`;
  },
  sync() { return `${hd(L('تسجيل الدخول', 'Sign in'))}${window.SYNC ? SYNC.rows() : ''}` },
  finish() {
    return `${hd(L('إنهاء الرحلة', 'Finish the journey'))}<p class="sm mute" style="margin:0">${L('سنحفظ رحلتك في بطاقة صغيرة في "رحلاتي"، ونصدّر تقريرًا كاملًا، ثم تبدأ رحلة جديدة. تبقى أموالك وهيكل يومك كما هي.', 'We keep your journey as a small card in "My journeys", export a full report, then start a new journey. Your money and day structure stay.')}</p>
<label class="f">${L('عنوان الرحلة: ماذا تغيّر فيك؟', 'Headline: what changed in you?')}<input class="in" id="fH" placeholder="${L('مثال: أطلقت مشروعي وادخرت 3,000$', 'e.g. Launched my project and saved $3,000')}"></label>
<button class="btn full" onclick="finishJourney()">${L('صدّر التقرير وابدأ رحلة جديدة', 'Export report and start anew')}</button>`;
  }
};
function saveTask(k, id, ref) {
  const t = $('tT').value.trim(); if (!t) return toast(L('اكتب المهمة', 'Write the task'));
  const st = toM($('tS').value), en = toM($('tE').value);
  if (st != null && en != null && en <= st) return toast(L('وقت النهاية بعد البداية', 'End must be after start'));
  const rb = st != null && reservedAt(st, en, k); if (rb) return toast(L(`هذا الوقت محجوز لـ${rb.n === 'qiyam' ? '' : 'صلاة '}${rb.lb} (${hm(rb.s)}–${hm(rb.e)})`, `This time is reserved for ${rb.lb} (${hm(rb.s)}–${hm(rb.e)})`));
  // every task serves a weekly goal, and through it a journey goal
  let wid = $('tW').value;
  if (wid === 'new') {
    const nt = $('tNWt').value.trim(), ng = $('tNWg').value;
    if (!nt || !ng) return toast(L('اكتب الهدف الأسبوعي واختر الهدف الكلي الذي يخدمه', 'Write the weekly goal and pick the journey goal it serves'));
    const w = { id: uid(), w: weekI(k), t: nt, gid: ng, tasks: [] }; S.wgoals.push(w); wid = w.id;
  }
  if (!wid) return toast(L('اربط المهمة بهدف أسبوعي حتى نتأكد أنها تخدم أهدافك', 'Link the task to a weekly goal so it serves your goals'));
  const gid = (wgoal(wid) || {}).gid || '';
  const p = st != null ? periodOf(st) : +$('tP').value, tm = { s: st, e: st != null ? en : null };
  if (id) { const x = findTask(id, k); Object.assign(x, { t, p, gid, wid, ...tm }) }
  else { day(k).tasks.push({ id: uid(), t, p, gid, wid, done: false, ...tm, ...(ref ? { ref } : {}) }); if ($('tR') && $('tR').checked) S.routine.push({ id: uid(), t, p, gid, wid, ...tm }) }
  save(); closeSheet(); render();
}
function saveStructure() {
  S.periods = [0, 1, 2, 3, 4, 5].map(i => $('per' + i).value.trim());
  const raw = rawPrayers(); PRAY().forEach(([n]) => { const v = toM($('pr_' + n).value); if (v != null) S.padj[n] = v - raw[n] });
  S.pbuf = { b: Math.max(0, Math.min(60, num($('pbB').value))), a: Math.max(0, Math.min(60, num($('pbA').value))) };
  const qb = blocks().find(b => b.n === 'qiyam'), qs = toM($('qS').value), qe = toM($('qE').value);
  S.qiyam = { on: $('qOn').checked, s: qb && qs === qb.s ? S.qiyam.s : qs, e: qb && qe === qb.e ? S.qiyam.e : qe };
  save(); closeSheet(); render();
}
function delTask(k, id) { const d = day(k); d.tasks = d.tasks.filter(x => x.id !== id); save(); closeSheet(); render() }
function saveGoal(id) {
  const t = $('gT').value.trim(); if (!t) return; const metric = $('gM').value;
  const o = { t, metric, cur: num($('gC').value), unit: $('gU').value.trim(), target: metric === 'money' ? num($('gTm').value) : num($('gN').value) };
  if (id) Object.assign(S.goals.find(g => g.id === id), o); else S.goals.push({ id: uid(), ...o });
  save(); closeSheet(); render();
}
function saveWG(w, id) {
  const t = $('pT').value.trim(); if (!t) return; const gid = $('pG').value; if (!gid) return toast(L('اختر الهدف الكلي الذي يخدمه', 'Pick the journey goal it serves'));
  if (id) Object.assign(wgoal(id), { t, gid }); else S.wgoals.push({ id: uid(), w, t, gid, tasks: [] });
  save(); closeSheet(); render();
}
function txCur() { $('cU').className = kp.cur === 'USD' ? 'on' : ''; $('cL').className = kp.cur === 'USD' ? '' : 'on'; $('rateBox').style.display = kp.cur === 'USD' ? 'none' : 'flex'; kpShow() }
function kpKey(b) { if (b === '⌫') kp.v = kp.v.slice(0, -1); else if (b === '.' && kp.v.includes('.')) return; else if (kp.v.length < 12) kp.v += b; kpShow() }
function kpShow() {
  $('kpV').textContent = (kp.v || '0') + (kp.cur === 'USD' ? ' $' : ' ' + S.money.cur);
  const u = kp.cur === 'USD' ? 0 : num(kp.v) / (num($('txR').value) || 1);
  $('kpU').textContent = kp.cur === 'USD' || !kp.v ? '' : '= ' + usd(u, 2);
}
function saveTx() {
  const t = addTx({ type: kp.type, amt: kp.v, cur: kp.cur === 'USD' ? 'USD' : S.money.cur, rate: $('txR').value, cat: $('txC') ? $('txC').value : 'income', note: $('txN').value.trim(), w: $('txW') ? $('txW').value : '' });
  if (!t) return toast(L('أدخل المبلغ', 'Enter the amount'));
  kp.v = ''; closeSheet(); render(); toast(L('سُجّلت ', 'Saved ') + usd(t.usd, 2));
}
const _openSheet = openSheet;
openSheet = function (n, a) { _openSheet(n, a); if (n === 'tx') { kp.cur = kp.cur || 'L'; txCur() } };

/* ---------- backup & report ---------- */
function download(name, text, type) {
  if (window.nativeShare) return nativeShare(name, text);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportData() { download('six-months-backup.json', JSON.stringify(S), 'application/json') }
function importData() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json';
  i.onchange = () => { const r = new FileReader(); r.onload = () => { try { S = load(JSON.parse(r.result)); S._t = Date.now(); save(); toast(L('تم الاستيراد', 'Imported')); closeSheet(); render() } catch (e) { toast(L('ملف غير صالح', 'Invalid file')) } }; r.readAsText(i.files[0]) };
  i.click();
}
function journeySummary(headline) {
  const end = addD(S.start, 179), st = streakInfo(); let days = 0, hours = 0;
  for (let k = S.start; k <= end && k <= todayK(); k = addD(k, 1)) if (complete(k)) days++;
  hours = S.focus.filter(f => f.d >= S.start && f.d <= end).reduce((a, f) => a + f.m, 0) / 60;
  return { id: uid(), start: S.start, end, headline: headline || L('رحلة 6 أشهر', '6-month journey'), best: st.best, days, hours, goals: S.goals.map(g => ({ t: g.t, p: Math.round(goalProg(g).p * 100) })), phases: [0, 1, 2, 3, 4, 5].map(i => S.wgoals.filter(x => phaseWeeks(i).includes(x.w)).map(x => ({ t: x.t, d: x.tasks.filter(t => t.done).length, n: x.tasks.length }))) };
}
function reportHTML(a) {
  return `<!doctype html><html lang="${LANG}" dir="${LANG === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><title>${esc(a.headline)}</title><body style="font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#1B1830">
<h1>${esc(a.headline)}</h1><p>${fmtDate(a.start)} – ${fmtDate(a.end)}</p>
<p>${L('أيام مكتملة', 'Complete days')}: <b>${a.days}</b> · ${L('أفضل سلسلة', 'Best streak')}: <b>${a.best}</b> · ${L('ساعات التركيز', 'Focus hours')}: <b>${fmtN(a.hours, 1)}</b></p>
<h2>${L('الأهداف', 'Goals')}</h2><ul>${a.goals.map(g => `<li>${esc(g.t)}: ${g.p}%</li>`).join('')}</ul>
${a.phases.map((p, i) => `<h3>${PHASES()[i]}</h3><ul>${p.map(x => `<li>${esc(x.t)} (${x.d}/${x.n})</li>`).join('') || '<li>—</li>'}</ul>`).join('')}</body></html>`;
}
function finishJourney() {
  const a = journeySummary($('fH').value.trim());
  download('journey-' + a.start + '.html', reportHTML(a), 'text/html');
  S.archive.unshift(a); S.start = addD(a.end, 1) <= todayK() ? todayK() : addD(a.end, 1);
  S.goals = []; S.phases = [[], [], [], [], [], []]; S.wgoals = []; save(); closeSheet(); render(); toast(L('بدأت رحلة جديدة', 'A new journey has begun'));
}

/* ---------- boot ---------- */
document.addEventListener('DOMContentLoaded', () => {
  render(); if (S.timer) { /* resume */ }
  setInterval(loop, 1000);
  let lastMin = nowM(); setInterval(() => { const m = nowM(); if (m !== lastMin && S.ob && !sheet && !focusOpen && tab !== 'lily' && !typingNow()) { lastMin = m; const y = scrollY; render(); scrollTo(0, y) } }, 15000);
  if ('serviceWorker' in navigator && !window.NATIVE && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
});
