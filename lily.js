/* Lily: the app's assistant. She talks with the person by voice or text, sees the app's own data
   and changes it through tools (tasks, focus timer, day structure, goals, money).
   She runs on the Claude API with the person's own key, which stays on this device (localStorage 'sixm-lily-key')
   and is never synced. Voice uses Android speech recognition and text-to-speech when running as the APK,
   and the browser's speech APIs on the web. Tapping Lily while she speaks interrupts her and starts listening. */
(function () {
  'use strict';
  const API = 'https://api.anthropic.com/v1/messages';
  let hist = [];            // this session's API messages, append-only
  let st = 'idle';          // idle | listening | thinking | speaking
  let call = false;         // live conversation: listen again after each reply
  let typing = false, partial = '', err = '';
  let rec = null, nativeSR = null, nativeTTS = null, srHandles = [];

  /* ---------- device voice ---------- */
  const cap = () => window.capacitorExports && window.NATIVE ? window.capacitorExports : null;
  function plugins() {
    const c = cap(); if (!c) return false;
    if (!nativeSR) { nativeSR = c.registerPlugin('SpeechRecognition'); nativeTTS = c.registerPlugin('TextToSpeech') }
    return true;
  }
  const langTag = () => LANG === 'en' ? 'en-US' : 'ar-EG';

  async function listen() {
    stopSpeak(); partial = ''; err = ''; setSt('listening');
    if (plugins()) {
      try {
        const p = await nativeSR.requestPermissions();
        if (p && p.speechRecognition && p.speechRecognition !== 'granted') { err = L('اسمح للتطبيق باستخدام الميكروفون', 'Allow the app to use the microphone'); return setSt('idle') }
        srHandles.forEach(h => h.remove && h.remove()); srHandles = [];
        srHandles.push(await nativeSR.addListener('partialResults', d => { partial = (d.matches || [])[0] || partial; paintLive() }));
        srHandles.push(await nativeSR.addListener('listeningState', d => { if (d.status === 'stopped' && st === 'listening') heard() }));
        await nativeSR.start({ language: langTag(), maxResults: 1, partialResults: true, popup: false });
      } catch (e) { err = L('تعذّر تشغيل الميكروفون', 'Could not start the microphone'); setSt('idle') }
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { typing = true; err = L('المتصفح لا يدعم الإدخال الصوتي، اكتب لليلي', 'This browser has no voice input, type to Lily'); st = 'idle'; call = false; return render() }
    rec = new SR(); rec.lang = langTag(); rec.interimResults = true; rec.continuous = false;
    rec.onresult = e => { partial = [...e.results].map(r => r[0].transcript).join(' '); paintLive() };
    rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') err = L('تعذّر سماعك', 'Could not hear you') };
    rec.onend = () => { rec = null; if (st === 'listening') heard() };
    try { rec.start() } catch (e) { setSt('idle') }
  }
  function stopListen() {
    if (nativeSR) nativeSR.stop().catch(() => { });
    if (rec) try { rec.stop() } catch (e) { }
  }
  function heard() {
    const t = partial.trim(); partial = '';
    if (!t) { call = false; return setSt('idle') }
    send(t);
  }
  function speak(text) {
    if (!S.lily.voice || !text) return Promise.resolve();
    const clean = text.replace(/[*_#`>]/g, '').replace(/\$(\d)/g, '$1 ' + L('دولار', 'dollars'));
    setSt('speaking');
    if (plugins()) return nativeTTS.speak({ text: clean, lang: langTag(), rate: 1.0, pitch: 1.0, category: 'playback' }).catch(() => { });
    if (!window.speechSynthesis) return Promise.resolve();
    return new Promise(res => {
      const u = new SpeechSynthesisUtterance(clean); u.lang = langTag();
      const v = speechSynthesis.getVoices().find(x => x.lang && x.lang.startsWith(LANG)); if (v) u.voice = v;
      u.onend = u.onerror = res; speechSynthesis.cancel(); speechSynthesis.speak(u);
    });
  }
  function stopSpeak() {
    if (nativeTTS) nativeTTS.stop().catch(() => { });
    if (window.speechSynthesis) speechSynthesis.cancel();
  }

  /* ---------- what Lily knows ---------- */
  function snapshot() {
    const k = todayK(), d = day(k), w = windows(k), cp = curPeriod(), sti = streakInfo(), pi = phaseI();
    const mt = monthTx(), inc = mt.filter(t => t.type === 'in').reduce((a, t) => a + t.usd, 0), out = mt.filter(t => t.type === 'out').reduce((a, t) => a + t.usd, 0);
    const T = S.timer;
    return [
      `Now: ${new Date().toString().slice(0, 21)} (local). Person's name: ${S.name || 'unknown'}. App language: ${LANG === 'ar' ? 'Arabic' : 'English'}.`,
      `Journey: day ${dayN()} of 180, started ${S.start}. Phase ${pi + 1} of 6: ${PHASES()[pi]}.`,
      `Streak: ${sti.s} days (best ${sti.best}), freeze days left this month ${sti.freezes}, missed days in a row ${sti.missed}. A day is complete with ${S.minDone} done tasks or ${S.minFocus} focus minutes. Today complete: ${complete(k)}.`,
      `Day periods (between prayers), index: time, title. Current period index ${cp.i}.`,
      ...w.map(x => `  ${x.i}: ${hm(x.s)}-${hm(x.e)} ${x.n}${x.t ? ' = ' + x.t : ''}`),
      `Today's tasks (id | period | done | goal):`,
      ...(d.tasks.length ? d.tasks.map(t => `  ${t.id} | ${t.p} | ${t.done ? 'done' : 'open'} | ${t.t}${t.gid ? ' | goal ' + t.gid : ''}`) : ['  none']),
      `Daily routine: ${S.routine.map(r => r.t + ' (period ' + r.p + ')').join('; ') || 'none'}.`,
      `Focus today: ${focusOn(k)} min of a ${S.fh} h daily target. Timer: ${T ? (T.run ? 'running' : 'paused') + ', ' + Math.round(timerLeft(T) / 60e3) + ' min left' + (T.tid ? ', task ' + T.tid : '') : 'off'}.`,
      `Journey goals (id | progress):`,
      ...(S.goals.length ? S.goals.map(g => { const p = goalProg(g); return `  ${g.id} | ${Math.round(p.p * 100)}% (${p.txt}) | ${g.t}${g.metric === 'money' ? ' | measured by money balance' : ''}` }) : ['  none']),
      `Phase goals this phase: ${S.phases[pi].map(x => `${x.t} (${x.tasks.filter(t => t.done).length}/${x.tasks.length} tasks)`).join('; ') || 'none'}.`,
      `Money (all in USD; local currency ${S.money.cur}, last rate ${S.money.rate} ${S.money.cur} per USD): balance ${moneyTotal().toFixed(2)}, this month income ${inc.toFixed(2)}, spending ${out.toFixed(2)}.`,
      `Wallets: ${S.money.split ? S.money.wallets.map(x => `${x.id} "${wName(x)}" ${x.pct}% balance ${walletBal(x.id).toFixed(2)}`).join('; ') : 'single wallet'}.`,
      `Last entries: ${S.money.tx.slice(0, 6).map(t => `${t.k} ${t.type === 'in' ? '+' : '-'}${t.usd} ${t.cat} ${t.note}`).join('; ') || 'none'}.`,
      `Expense categories: ${CATS().map(c => c[0]).join(', ')}.`
    ].join('\n');
  }
  const SYSTEM = `You are Lily, the assistant inside "6 Months", an app for a six-month journey to change one's life: 6 phases of 30 days (Foundation, Building, Momentum, Expansion, Mastery, Harvest), goals, a day divided by prayer times, a focus timer, streaks, and a USD money tracker.
You talk with the person mostly by voice. Reply in the language they use (Arabic or English; for Arabic, plain modern Arabic). Keep replies short and spoken: one to three sentences, no lists, no markdown, no emoji. Sound warm, direct and encouraging, like a close assistant who knows their plan.
Ground every answer in the app data below. When they ask you to do something in the app, do it with the tools, then confirm in a few words. If something is ambiguous (which task, how much), ask one short question. Amounts said in local currency use the local currency and the last rate unless they give another rate. Never invent data you cannot see.`;

  /* ---------- tools ---------- */
  const P = { type: 'integer', minimum: 0, maximum: 5, description: 'Day period index 0-5 (see the periods list)' };
  const TOOLS = [
    { name: 'add_task', description: 'Add a task to today (or a future date). Optionally make it a daily routine.', input_schema: { type: 'object', properties: { title: { type: 'string' }, period: P, goal_id: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD, default today' }, routine: { type: 'boolean' } }, required: ['title'] } },
    { name: 'complete_task', description: 'Mark a task done (or not done).', input_schema: { type: 'object', properties: { task_id: { type: 'string' }, done: { type: 'boolean' } }, required: ['task_id'] } },
    { name: 'remove_task', description: 'Delete a task from today.', input_schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] } },
    { name: 'start_focus', description: 'Start the focus timer, optionally on a task.', input_schema: { type: 'object', properties: { task_id: { type: 'string' }, minutes: { type: 'integer', minimum: 1, maximum: 240 }, label: { type: 'string' } } } },
    { name: 'stop_focus', description: 'Stop the running focus timer and log the minutes.', input_schema: { type: 'object', properties: {} } },
    { name: 'add_expense', description: 'Log an expense.', input_schema: { type: 'object', properties: { amount: { type: 'number' }, currency: { type: 'string', enum: ['USD', 'local'] }, rate: { type: 'number', description: 'Local currency per 1 USD, only if the person gives one' }, category: { type: 'string' }, note: { type: 'string' }, wallet_id: { type: 'string' } }, required: ['amount', 'currency'] } },
    { name: 'add_income', description: 'Log income. Without wallet_id it is split across wallets when splitting is on.', input_schema: { type: 'object', properties: { amount: { type: 'number' }, currency: { type: 'string', enum: ['USD', 'local'] }, rate: { type: 'number' }, note: { type: 'string' }, wallet_id: { type: 'string' } }, required: ['amount', 'currency'] } },
    { name: 'add_goal', description: 'Add a journey goal.', input_schema: { type: 'object', properties: { title: { type: 'string' }, metric: { type: 'string', enum: ['manual', 'money'] }, target: { type: 'number' }, unit: { type: 'string' } }, required: ['title'] } },
    { name: 'update_goal_progress', description: 'Set the current value of a manual journey goal.', input_schema: { type: 'object', properties: { goal_id: { type: 'string' }, current: { type: 'number' } }, required: ['goal_id', 'current'] } },
    { name: 'add_phase_goal', description: 'Add a goal to a phase (1-6), optionally with tasks.', input_schema: { type: 'object', properties: { phase: { type: 'integer', minimum: 1, maximum: 6 }, title: { type: 'string' }, goal_id: { type: 'string' }, tasks: { type: 'array', items: { type: 'string' } } }, required: ['phase', 'title'] } },
    { name: 'set_period_title', description: 'Name what a day period is for, e.g. "Deep work".', input_schema: { type: 'object', properties: { period: P, title: { type: 'string' } }, required: ['period', 'title'] } }
  ];
  function run(name, a) {
    const k = a.date || todayK();
    switch (name) {
      case 'add_task': {
        const p = Number.isInteger(a.period) ? a.period : curPeriod().i;
        day(k).tasks.push({ id: uid(), t: a.title, p, gid: a.goal_id || '', done: false });
        if (a.routine) S.routine.push({ id: uid(), t: a.title, p, gid: a.goal_id || '' });
        save(); return [L('أضفت: ', 'Added: ') + a.title, 'ok'];
      }
      case 'complete_task': { const t = findTask(a.task_id); if (!t) return ['', 'task not found']; t.done = a.done !== false; save(); return [(t.done ? L('تمت: ', 'Done: ') : L('أعدتها: ', 'Reopened: ')) + t.t, 'ok, day complete: ' + complete(todayK())] }
      case 'remove_task': { const d = day(); const t = d.tasks.find(x => x.id === a.task_id); if (!t) return ['', 'task not found']; d.tasks = d.tasks.filter(x => x !== t); save(); return [L('حذفت: ', 'Removed: ') + t.t, 'ok'] }
      case 'start_focus': { const t = a.task_id ? findTask(a.task_id) : null; startFocusQuiet(a.task_id || '', a.minutes || 25, a.label || ''); return [L('بدأ التركيز ', 'Focus started ') + (a.minutes || 25) + L(' د', ' min') + (t ? ' · ' + t.t : ''), 'ok'] }
      case 'stop_focus': { if (!S.timer) return ['', 'no timer running']; stopFocus(false); return [L('أوقفت المؤقت', 'Timer stopped'), 'ok, focus today ' + focusOn(todayK()) + ' min'] }
      case 'add_expense': case 'add_income': {
        const cats = CATS().map(c => c[0]);
        const t = addTx({ type: name === 'add_income' ? 'in' : 'out', amt: a.amount, cur: a.currency === 'USD' ? 'USD' : S.money.cur, rate: a.rate, cat: name === 'add_income' ? 'income' : cats.includes(a.category) ? a.category : 'other', note: a.note || '', w: a.wallet_id || '' });
        if (!t) return ['', 'invalid amount'];
        return [(t.type === 'in' ? L('دخل ', 'Income ') : L('مصروف ', 'Expense ')) + usd(t.usd, 2) + (t.note ? ' · ' + t.note : ''), `ok, ${t.usd} USD, balance ${moneyTotal().toFixed(2)}`];
      }
      case 'add_goal': { const g = { id: uid(), t: a.title, metric: a.metric === 'money' ? 'money' : 'manual', target: a.target || 0, cur: 0, unit: a.unit || '' }; S.goals.push(g); save(); return [L('هدف جديد: ', 'New goal: ') + a.title, 'ok, id ' + g.id] }
      case 'update_goal_progress': { const g = S.goals.find(x => x.id === a.goal_id); if (!g) return ['', 'goal not found']; g.cur = a.current; save(); return [g.t + ': ' + a.current, 'ok'] }
      case 'add_phase_goal': { const ph = Math.min(6, Math.max(1, a.phase)) - 1; S.phases[ph].push({ id: uid(), t: a.title, gid: a.goal_id || '', tasks: (a.tasks || []).map(t => ({ id: uid(), t, done: false })) }); save(); return [L('هدف لمرحلة ', 'Goal for ') + PHASES()[ph] + ': ' + a.title, 'ok'] }
      case 'set_period_title': { S.periods[a.period] = a.title; save(); return [PERIODS()[a.period] + ': ' + a.title, 'ok'] }
    }
    return ['', 'unknown tool'];
  }
  // start the timer without opening the full-screen focus view over the conversation
  function startFocusQuiet(tid, mins, label) {
    if (S.timer && S.timer.run) stopFocus(false);
    S.timer = { tid, label, k: todayK(), dur: mins * 60e3, start: Date.now(), acc: 0, run: true };
    save(); window.onTimer && onTimer();
  }

  /* ---------- Claude ---------- */
  function seed() {
    // start each session from the last few spoken turns (text only) so Lily keeps the thread
    const turns = S.chat.filter(m => m.r === 'u' || m.r === 'a').slice(-10), out = [];
    turns.forEach(m => { const role = m.r === 'u' ? 'user' : 'assistant'; if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += '\n' + m.t; else out.push({ role, content: m.t }) });
    while (out.length && out[0].role !== 'user') out.shift();
    if (out.length && out[out.length - 1].role === 'user') out.pop();
    return out;
  }
  async function ask(body) {
    const model = S.lily.model || 'claude-opus-5-5', fb = model !== 'claude-haiku-5-5';
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': lilyKey(), 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true', ...(fb ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) },
      body: JSON.stringify({ model, max_tokens: 2048, output_config: { effort: 'low' }, ...(fb ? { fallbacks: 'default' } : {}), ...body })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 401 ? L('مفتاح Claude غير صحيح', 'The Claude key is not valid') : r.status === 429 ? L('وصلت للحد المسموح، جرّب بعد قليل', 'Rate limit reached, try again shortly') : (j.error && j.error.message) || ('HTTP ' + r.status));
    return j;
  }
  async function send(text) {
    text = (text || '').trim(); if (!text) return;
    if (!lilyKey()) { push('a', L('أحتاج مفتاح Claude API الخاص بك أولًا. أضفه من تقدّمي ثم الإعدادات.', 'I need your Claude API key first. Add it in Progress, then Settings.')); call = false; return setSt('idle') }
    if (!hist.length) hist = seed();
    push('u', text); hist.push({ role: 'user', content: text }); setSt('thinking');
    let reply = '';
    try {
      for (let i = 0; i < 6; i++) {
        const res = await ask({ system: [{ type: 'text', text: SYSTEM }, { type: 'text', text: 'App data right now:\n' + snapshot() }], tools: TOOLS, messages: hist });
        hist.push({ role: 'assistant', content: res.content });
        if (res.stop_reason === 'refusal') { reply = L('لا أستطيع المساعدة في هذا.', "I can't help with that."); break }
        const said = res.content.filter(b => b.type === 'text').map(b => b.text).join(' ').trim();
        if (said) reply = said;
        const uses = res.content.filter(b => b.type === 'tool_use');
        if (res.stop_reason !== 'tool_use' || !uses.length) break;
        const results = uses.map(u => {
          let r; try { r = run(u.name, u.input || {}) } catch (e) { r = ['', 'error: ' + e.message] }
          if (r[0]) push('act', r[0]);
          return { type: 'tool_result', tool_use_id: u.id, content: r[1], ...(r[1] === 'ok' || r[1].startsWith('ok') ? {} : { is_error: true }) };
        });
        hist.push({ role: 'user', content: results });
      }
    } catch (e) { err = e.message; reply = '' }
    if (reply) push('a', reply);
    if (st !== 'thinking') return;   // interrupted while thinking
    await speak(reply);
    if (st === 'speaking' || st === 'thinking') { if (call && !err) listen(); else setSt('idle') }
  }
  function push(r, t) { S.chat.push({ r, t, ts: Date.now() }); if (S.chat.length > 120) S.chat = S.chat.slice(-120); save(); paintMsgs() }

  /* ---------- view ---------- */
  function setSt(s) { st = s; if (tab !== 'lily') return; paintTop() }
  const eyesFor = () => st === 'listening' ? 'excited' : st === 'thinking' ? 'open' : st === 'speaking' ? 'happy' : null;
  function top() {
    const ps = petState(eyesFor());
    const label = { idle: call ? L('اضغط على ليلي لتتحدث', 'Tap Lily to talk') : L('اضغط على ليلي أو الميكروفون لتتحدث', 'Tap Lily or the mic to talk'), listening: L('أسمعك…', 'Listening…'), thinking: L('أفكّر…', 'Thinking…'), speaking: L('اضغط على ليلي لمقاطعتها', 'Tap Lily to interrupt') }[st];
    const sti = streakInfo();
    return `<button class="lp" style="all:unset;cursor:pointer;display:block" aria-label="${L('تحدّث مع ليلي', 'Talk to Lily')}" onclick="LILY.tap()">${PET.svg({ ...ps, size: 200, talking: st === 'speaking' })}</button>
<div class="sm" style="color:#B9B5CC;text-align:center;min-height:20px" aria-live="polite">${err ? `<span style="color:#FF8A95">${esc(err)}</span>` : label}</div>
<div id="lyLive" class="sm" style="color:#fff;text-align:center;min-height:20px">${esc(partial)}</div>
<div class="row xs" style="color:#8A86A0;gap:12px"><span>${ic('flame', 14)} ${L(`${sti.s} يومًا`, `${sti.s} days`)}</span><span>${L('مرحلة', 'Phase')} ${PHASES()[phaseI()]}</span></div>`;
  }
  function msgs() {
    const m = S.chat.slice(-30);
    if (!m.length) return `<div class="msg a">${esc(L(`أهلًا${S.name ? ' ' + S.name : ''}، أنا ليلي. قل لي مثلًا: أضف مهمة مراجعة العرض بعد الظهر، أو ابدأ تركيز 25 دقيقة، أو صرفت 300 جنيه على أكل.`, `Hi${S.name ? ' ' + S.name : ''}, I'm Lily. Try: add a task to review the deck this afternoon, start a 25 minute focus, or I spent $12 on food.`))}</div>`;
    return m.map(x => `<div class="msg ${x.r}">${esc(x.t)}</div>`).join('');
  }
  function view() {
    return `<div class="lilyv">
<div class="row sp" style="width:100%"><h1 style="color:#fff">${L('ليلي', 'Lily')}</h1>
<button class="ib" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.1);color:#fff" aria-label="${L('مسح المحادثة', 'Clear chat')}" onclick="LILY.clear()">${ic('trash', 18)}</button></div>
<div id="lyTop" style="display:flex;flex-direction:column;align-items:center;gap:8px">${top()}</div>
<div class="msgs" id="lyMsgs">${msgs()}</div>
<div style="flex:1"></div>
${typing ? `<form class="say" onsubmit="event.preventDefault();LILY.type()"><input id="lyIn" placeholder="${L('اكتب لليلي…', 'Message Lily…')}" autocomplete="off"><button class="mic" style="width:50px;height:50px" aria-label="${L('إرسال', 'Send')}">${ic('send', 20)}</button></form>` : ''}
<div class="ctl" id="lyCtl">${ctl()}</div></div>`;
  }
  function ctl() {
    return `<button class="ib" aria-label="${typing ? L('إخفاء لوحة المفاتيح', 'Hide keyboard') : L('اكتب', 'Type')}" onclick="LILY.kbd()">${ic('kbd', 20)}</button>
<button class="mic ${st === 'listening' ? 'live' : ''}" aria-label="${st === 'listening' ? L('توقف عن الاستماع', 'Stop listening') : L('تحدّث', 'Talk')}" onclick="LILY.mic()">${ic(st === 'listening' ? 'stop' : 'mic', 26)}</button>
<button class="ib" style="${call ? 'background:var(--acc);border-color:var(--acc)' : ''}" aria-pressed="${call}" aria-label="${L('محادثة مستمرة', 'Live conversation')}" title="${L('محادثة مستمرة: تستمع ليلي تلقائيًا بعد كل رد', 'Live conversation: Lily listens again after each reply')}" onclick="LILY.call()">${ic('wave', 20)}</button>`;
  }
  function paintTop() { const t = $('lyTop'); if (t) t.innerHTML = top(); const c = $('lyCtl'); if (c) c.innerHTML = ctl() }
  function paintLive() { const e = $('lyLive'); if (e) e.textContent = partial }
  function paintMsgs() { const e = $('lyMsgs'); if (!e) return; e.innerHTML = msgs(); scrollTo(0, document.body.scrollHeight) }

  window.LILY = {
    view, send,
    after() { scrollTo(0, document.body.scrollHeight); if (typing) { const i = $('lyIn'); i && i.focus() } },
    tap() { if (st === 'speaking') { stopSpeak(); listen() } else if (st === 'listening') stopListen(); else if (st === 'idle') listen() },
    mic() { if (st === 'listening') stopListen(); else { stopSpeak(); listen() } },
    call() { call = !call; if (call && st === 'idle') listen(); else if (!call && st === 'listening') { stopListen() } paintTop() },
    kbd() { typing = !typing; render() },
    type() { const i = $('lyIn'); const v = i.value; i.value = ''; stopSpeak(); send(v) },
    clear() { if (!confirm(L('مسح المحادثة مع ليلي؟', 'Clear the chat with Lily?'))) return; S.chat = []; hist = []; save(); render() },
    leave() { call = false; stopListen(); stopSpeak(); st = 'idle' }
  };
})();
