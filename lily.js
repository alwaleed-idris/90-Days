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
  let pendingTab = null;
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

  // the model may pass an id or a title; match either
  const norm = s => String(s || '').trim().toLowerCase();
  const pick = (list, v) => { const n = norm(v); if (!n) return null; return list.find(x => x.id === v) || list.find(x => norm(x.t) === n) || list.find(x => norm(x.t).includes(n) || n.includes(norm(x.t))) || null };
  const findWG = v => pick(S.wgoals.filter(x => x.w === weekI()), v) || pick(S.wgoals, v);
  const findGoal = v => pick(S.goals, v) || (S.goals.length === 1 && !v ? S.goals[0] : null);

  /* ---------- what Lily knows ---------- */
  function snapshot() {
    const k = todayK(), d = day(k), w = windows(k), cp = curPeriod(), sti = streakInfo(), pi = phaseI();
    const mt = monthTx(), inc = mt.filter(t => t.type === 'in').reduce((a, t) => a + t.usd, 0), out = mt.filter(t => t.type === 'out').reduce((a, t) => a + t.usd, 0);
    const T = S.timer;
    return [
      `Now: ${new Date().toString().slice(0, 21)} (local). Person's name: ${S.name || 'unknown'}. App language: ${LANG === 'ar' ? 'Arabic' : 'English'}.`,
      `Journey: day ${dayN()} of 180, started ${S.start}. Phase ${pi + 1} of 6: ${PHASES()[pi]}.`,
      `Streak: ${sti.s} days (best ${sti.best}), freeze days left this month ${sti.freezes}, missed days in a row ${sti.missed}. A day is complete with ${S.minDone} done tasks or ${S.minFocus} focus minutes. Today complete: ${complete(k)}.`,
      `Prayer times today (actual time; reserved block around it, ${S.pbuf.b} min before and ${S.pbuf.a} min after; NO tasks may be placed inside a reserved block): ${blocks(k).map(b => `${b.n} ${b.n === 'qiyam' ? '' : hm(b.at) + ' '}[reserved ${hm(b.s)}-${hm(b.e)}]`).join(', ')}.`,
      `Free day periods between the prayer blocks (index: time, the person's name for it). Current period index ${cp.i}${curBlock() ? ', but right now is the ' + curBlock().n + ' prayer block' : ''}.`,
      ...w.map(x => `  ${x.i}: ${hm(x.s)}-${hm(x.e)} ${x.n}${x.t ? ' = ' + x.t : ''}`),
      `Today's tasks (id | period/time | done | title | weekly goal):`,
      ...(d.tasks.length ? d.tasks.map(t => `  ${t.id} | ${t.p}${t.s != null ? ' ' + tRange(t) : ''} | ${t.done ? 'done' : 'open'} | ${t.t}${t.wid ? ' | ' + wgName(t.wid) : t.gid ? ' | goal ' + goalName(t.gid) : ''}`) : ['  none']),
      `Daily routine (id | period/time | title): ${S.routine.map(r => `${r.id} | ${r.s != null ? tRange(r) : 'period ' + r.p} | ${r.t}`).join('; ') || 'none'}.`,
      `Settings: complete day = ${S.minDone} tasks or ${S.minFocus} focus min; daily focus target ${S.fh} h; city ${S.loc.city}; language setting ${S.lang}. Open tab: ${tab}.`,
      `Focus today: ${focusOn(k)} min of a ${S.fh} h daily target. Timer: ${T ? (T.run ? 'running' : 'paused') + ', ' + Math.round(timerLeft(T) / 60e3) + ' min left' + (T.tid ? ', task ' + T.tid : '') : 'off'}.`,
      `Journey goals (id | progress):`,
      ...(S.goals.length ? S.goals.map(g => { const p = goalProg(g); return `  ${g.id} | ${Math.round(p.p * 100)}% (${p.txt}) | ${g.t}${g.metric === 'money' ? ' | measured by money balance' : ''}` }) : ['  none']),
      `This is week ${weekI(k) + 1} of 26. Weekly goals this week (id | title | journey goal | tasks done): ${S.wgoals.filter(x => x.w === weekI(k)).map(x => `${x.id} | ${x.t} | ${goalName(x.gid)} | ${x.tasks.filter(t => t.done).length}/${x.tasks.length}`).join('; ') || 'none yet'}.`,
      `Money (all in USD; local currency ${S.money.cur}, last rate ${S.money.rate} ${S.money.cur} per USD): starting balance ${num(S.money.open).toFixed(2)}, balance now ${moneyTotal().toFixed(2)}, this month income ${inc.toFixed(2)}, spending ${out.toFixed(2)}.`,
      `Wallet splitting: ${S.money.split ? 'on' : 'off'}. Wallets: ${S.money.split ? S.money.wallets.map(x => `${x.id} "${wName(x)}" ${x.pct}% balance ${walletBal(x.id).toFixed(2)}`).join('; ') : 'single wallet'}.`,
      `Last entries (id date amountUSD category note): ${S.money.tx.slice(0, 8).map(t => `${t.id} ${t.k} ${t.type === 'in' ? '+' : '-'}${t.usd} ${t.cat} ${t.note}`).join('; ') || 'none'}.`,
      `Expense categories: ${CATS().map(c => c[0]).join(', ')}.`
    ].join('\n');
  }
  const SYSTEM = `You are Lily, the assistant inside "Aura", an app for a six-month journey to change one's life: 6 phases of 30 days (Foundation, Building, Momentum, Expansion, Mastery, Harvest), journey goals broken into weekly goals, a day divided by reserved prayer blocks with free periods between them, a focus timer, streaks, and a USD money tracker.
You talk with the person mostly by voice. Reply in the language they use (Arabic or English; for Arabic, plain modern Arabic). Keep replies short and spoken: one to three sentences, no lists, no markdown, no emoji. Sound warm, direct and encouraging, like a close assistant who knows their plan.
Ground every answer in the app data below. You can control the whole app with the tools: tasks (with start and end times or a period), routine, focus timer, day structure and prayer times, goals, money, wallets, settings and which tab is open. When they ask you to do something, do it with the tools right away, then confirm in a few words. Times are 24-hour "HH:MM"; turn "after Asr" or "3 pm" into a time or a period using the prayer times. If something is ambiguous (which task, how much), ask one short question.
Rules for tasks (the person's rule: every task should serve a goal, never a distraction, but a task they ask for must never be lost): when they ask for a task, call add_task right away in the same turn with whatever you know (title, and time, period and weekly goal if known; match the weekly goal by its title if needed, or create one with new_weekly_goal and journey_goal). Never say you added a task unless add_task answered "added". Then, if the time or the goal was missing, ask one short question and update the task with edit_task. If it serves no goal at all, say kindly that it may be a distraction. Never put a task inside a reserved prayer block; suggest the nearest free time instead. Amounts said in local currency use the local currency and the last rate unless they give another rate. Never invent data you cannot see.`;

  /* ---------- tools ---------- */
  const P = { type: 'integer', minimum: 0, maximum: 5, description: 'Day period index 0-5 (see the periods list)' };
  const HM = { type: 'string', description: '24-hour time HH:MM' };
  const TOOLS = [
    { name: 'add_task', description: 'Add a task. Only after you know when (start/end time or period) and which weekly goal it serves. Times inside a reserved prayer block are refused.', input_schema: { type: 'object', properties: { title: { type: 'string' }, weekly_goal_id: { type: 'string', description: 'id (or title) of an existing weekly goal it serves' }, new_weekly_goal: { type: 'string', description: 'title of a new weekly goal to create for it, when none fits' }, journey_goal: { type: 'string', description: 'journey goal id or title for new_weekly_goal' }, start: HM, end: HM, period: P, date: { type: 'string', description: 'YYYY-MM-DD, default today' }, routine: { type: 'boolean' } }, required: ['title'] } },
    { name: 'add_weekly_goal', description: 'Add a weekly goal that serves a journey goal (this week unless week is given), optionally with tasks to do during the week.', input_schema: { type: 'object', properties: { title: { type: 'string' }, goal_id: { type: 'string', description: 'journey goal id' }, week: { type: 'integer', minimum: 1, maximum: 26 }, tasks: { type: 'array', items: { type: 'string' } } }, required: ['title', 'goal_id'] } },
    { name: 'set_starting_balance', description: 'Set the starting balance in USD (money the person already has).', input_schema: { type: 'object', properties: { usd: { type: 'number' } }, required: ['usd'] } },
    { name: 'set_prayer_buffer', description: 'Set how many minutes are reserved before and after each prayer.', input_schema: { type: 'object', properties: { before: { type: 'integer', minimum: 0, maximum: 60 }, after: { type: 'integer', minimum: 0, maximum: 60 } } } },
    { name: 'set_night_prayer', description: 'Turn the night prayer (qiyam) block on or off and set its times.', input_schema: { type: 'object', properties: { on: { type: 'boolean' }, start: HM, end: HM } } },
    { name: 'edit_task', description: "Change a task's title, time, period or goal.", input_schema: { type: 'object', properties: { task_id: { type: 'string' }, title: { type: 'string' }, start: HM, end: HM, period: P, weekly_goal_id: { type: 'string' } }, required: ['task_id'] } },
    { name: 'remove_routine', description: 'Stop a daily routine task.', input_schema: { type: 'object', properties: { routine_id: { type: 'string' } }, required: ['routine_id'] } },
    { name: 'complete_task', description: 'Mark a task done (or not done).', input_schema: { type: 'object', properties: { task_id: { type: 'string' }, done: { type: 'boolean' } }, required: ['task_id'] } },
    { name: 'remove_task', description: 'Delete a task from today.', input_schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] } },
    { name: 'start_focus', description: 'Start the focus timer, optionally on a task.', input_schema: { type: 'object', properties: { task_id: { type: 'string' }, minutes: { type: 'integer', minimum: 1, maximum: 240 }, label: { type: 'string' } } } },
    { name: 'stop_focus', description: 'Stop the running focus timer and log the minutes.', input_schema: { type: 'object', properties: {} } },
    { name: 'add_expense', description: 'Log an expense.', input_schema: { type: 'object', properties: { amount: { type: 'number' }, currency: { type: 'string', enum: ['USD', 'local'] }, rate: { type: 'number', description: 'Local currency per 1 USD, only if the person gives one' }, category: { type: 'string' }, note: { type: 'string' }, wallet_id: { type: 'string' } }, required: ['amount', 'currency'] } },
    { name: 'add_income', description: 'Log income. Without wallet_id it is split across wallets when splitting is on.', input_schema: { type: 'object', properties: { amount: { type: 'number' }, currency: { type: 'string', enum: ['USD', 'local'] }, rate: { type: 'number' }, note: { type: 'string' }, wallet_id: { type: 'string' } }, required: ['amount', 'currency'] } },
    { name: 'add_goal', description: 'Add a journey goal.', input_schema: { type: 'object', properties: { title: { type: 'string' }, metric: { type: 'string', enum: ['manual', 'money'] }, target: { type: 'number' }, unit: { type: 'string' } }, required: ['title'] } },
    { name: 'update_goal_progress', description: 'Set the current value of a manual journey goal.', input_schema: { type: 'object', properties: { goal_id: { type: 'string' }, current: { type: 'number' } }, required: ['goal_id', 'current'] } },
    { name: 'delete_transaction', description: 'Delete a money entry.', input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
    { name: 'set_exchange_rate', description: 'Set the local currency code and/or how many local units equal 1 USD.', input_schema: { type: 'object', properties: { rate: { type: 'number' }, currency: { type: 'string' } } } },
    { name: 'add_wallet', description: 'Create a wallet (e.g. Charity 10%). Turns wallet splitting on.', input_schema: { type: 'object', properties: { name: { type: 'string' }, percent: { type: 'number' } }, required: ['name'] } },
    { name: 'edit_wallet', description: "Rename a wallet, change its share, or delete it.", input_schema: { type: 'object', properties: { wallet_id: { type: 'string' }, name: { type: 'string' }, percent: { type: 'number' }, delete: { type: 'boolean' } }, required: ['wallet_id'] } },
    { name: 'set_wallet_split', description: 'Turn splitting income across wallets on or off.', input_schema: { type: 'object', properties: { on: { type: 'boolean' } }, required: ['on'] } },
    { name: 'set_prayer_time', description: "Set today's time for a prayer; the difference from the calculated time applies every day.", input_schema: { type: 'object', properties: { prayer: { type: 'string', enum: ['fajr', 'duha', 'dhuhr', 'asr', 'maghrib', 'isha'] }, time: HM }, required: ['prayer', 'time'] } },
    { name: 'update_settings', description: 'Change settings.', input_schema: { type: 'object', properties: { name: { type: 'string' }, language: { type: 'string', enum: ['auto', 'ar', 'en'] }, min_done_tasks: { type: 'integer' }, min_focus_minutes: { type: 'integer' }, daily_focus_hours: { type: 'number' }, lily_voice: { type: 'boolean' } } } },
    { name: 'open_tab', description: 'Show a screen of the app.', input_schema: { type: 'object', properties: { tab: { type: 'string', enum: ['today', 'journey', 'money', 'progress', 'lily'] } }, required: ['tab'] } },
    { name: 'set_period_title', description: 'Name what a day period is for, e.g. "Deep work".', input_schema: { type: 'object', properties: { period: P, title: { type: 'string' } }, required: ['period', 'title'] } }
  ];
  function run(name, a) {
    const k = a.date || todayK();
    switch (name) {
      case 'add_task': {
        // add first, ask later: a task is never lost because a detail is missing
        if (!a.title) return ['', 'not added: no title'];
        let wg = findWG(a.weekly_goal_id || a.weekly_goal);
        if (!wg && a.new_weekly_goal) { const g = findGoal(a.journey_goal); if (g) { wg = { id: uid(), w: weekI(k), t: a.new_weekly_goal, gid: g.id, tasks: [] }; S.wgoals.push(wg) } }
        if (!wg) { const ws = S.wgoals.filter(x => x.w === weekI(k)); if (ws.length === 1 && !a.weekly_goal_id && !a.weekly_goal) wg = ws[0] }
        let s0 = toM(a.start), e0 = s0 != null ? toM(a.end) : null; if (e0 != null && e0 <= s0) e0 = null;
        const rb = s0 != null && reservedAt(s0, e0, k);
        if (rb) { s0 = rb.e; if (e0 != null) e0 = Math.max(e0, s0 + 15) }
        const p = s0 != null ? periodOf(s0) : Number.isInteger(a.period) ? a.period : curPeriod().i;
        const x = { t: a.title, p, s: s0, e: e0, gid: wg ? wg.gid : (findGoal(a.journey_goal) || {}).id || '', wid: wg ? wg.id : '' };
        day(k).tasks.push({ id: uid(), ...x, done: false });
        if (a.routine) S.routine.push({ id: uid(), ...x });
        save();
        const notes = [];
        if (rb) notes.push(`the time fell in the ${rb.n} prayer block, so it was moved to ${hm(s0)}; tell the person`);
        if (a.start == null && !Number.isInteger(a.period)) notes.push('no time given, put in the current period; ask when they want to do it and update with edit_task');
        if (!wg) notes.push('not linked to a weekly goal yet; ask which goal it serves (weekly goals this week: ' + (S.wgoals.filter(y => y.w === weekI(k)).map(y => y.id + ' "' + y.t + '"').join(', ') || 'none') + ') and link it with edit_task weekly_goal_id, or create one with add_weekly_goal');
        return [L('أضفت: ', 'Added: ') + a.title + (x.s != null ? ' · ' + tRange(x) : ''), 'added' + (notes.length ? '; ' + notes.join('; ') : '')];
      }
      case 'edit_task': {
        const t = findTask(a.task_id); if (!t) return ['', 'task not found'];
        if (a.title) t.t = a.title; if (a.weekly_goal_id) { const wg = findWG(a.weekly_goal_id); if (!wg) return ['', 'weekly goal not found']; t.wid = wg.id; t.gid = wg.gid }
        const ns = a.start !== undefined ? toM(a.start) : t.s, ne = a.end !== undefined ? toM(a.end) : t.e;
        const rb = ns != null && reservedAt(ns, ne, k); if (rb) return ['', `not changed: ${hm(rb.s)}-${hm(rb.e)} is reserved for ${rb.n}`];
        if (a.start !== undefined) { t.s = ns; if (t.s != null) t.p = periodOf(t.s); else t.e = null }
        if (a.end !== undefined) t.e = ne;
        if (Number.isInteger(a.period) && t.s == null) t.p = a.period;
        save(); return [L('عدّلت: ', 'Updated: ') + t.t + (t.s != null ? ' · ' + tRange(t) : ''), 'ok'];
      }
      case 'remove_routine': { const r = S.routine.find(x => x.id === a.routine_id); if (!r) return ['', 'routine not found']; S.routine = S.routine.filter(x => x !== r); save(); return [L('أوقفت الروتين: ', 'Routine stopped: ') + r.t, 'ok'] }
      case 'delete_transaction': { const t = S.money.tx.find(x => x.id === a.id); if (!t) return ['', 'entry not found']; S.money.tx = S.money.tx.filter(x => x !== t); save(); return [L('حذفت عملية ', 'Deleted entry ') + usd(t.usd, 2), 'ok, balance ' + moneyTotal().toFixed(2)] }
      case 'set_exchange_rate': { if (a.currency) S.money.cur = String(a.currency).toUpperCase().slice(0, 5); if (a.rate > 0) S.money.rate = a.rate; save(); return [L('سعر الصرف: ', 'Rate: ') + S.money.rate + ' ' + S.money.cur, 'ok'] }
      case 'add_wallet': { const w = { id: uid(), n: a.name, pct: a.percent || 0 }; if (!S.money.split) { S.money.split = true; if (!S.money.wallets[0].n) S.money.wallets[0].n = L('الأساسية', 'Main') } S.money.wallets.push(w); save(); return [L('محفظة جديدة: ', 'New wallet: ') + a.name + (w.pct ? ' ' + w.pct + '%' : ''), 'ok, id ' + w.id + '. Shares now: ' + S.money.wallets.map(x => wName(x) + ' ' + x.pct + '%').join(', ')] }
      case 'edit_wallet': {
        const i = S.money.wallets.findIndex(x => x.id === a.wallet_id); if (i < 0) return ['', 'wallet not found'];
        const w = S.money.wallets[i];
        if (a.delete) { if (i === 0) return ['', 'the first wallet cannot be deleted']; S.money.wallets.splice(i, 1); save(); return [L('حذفت المحفظة: ', 'Deleted wallet: ') + wName(w), 'ok'] }
        if (a.name) w.n = a.name; if (a.percent != null) w.pct = a.percent; save(); return [wName(w) + ' ' + w.pct + '%', 'ok'];
      }
      case 'set_wallet_split': { S.money.split = !!a.on; save(); return [a.on ? L('تقسيم الدخل على المحافظ مفعّل', 'Wallet split on') : L('محفظة واحدة', 'Single wallet'), 'ok'] }
      case 'set_prayer_time': { const v = toM(a.time); if (v == null) return ['', 'bad time']; S.padj[a.prayer] = v - rawPrayers()[a.prayer]; save(); return [(PRAY().find(x => x[0] === a.prayer) || ['', a.prayer])[1] + ' ' + hm(v), 'ok'] }
      case 'update_settings': {
        if (a.name != null) S.name = a.name; if (a.language) S.lang = a.language;
        if (a.min_done_tasks > 0) S.minDone = a.min_done_tasks; if (a.min_focus_minutes > 0) S.minFocus = a.min_focus_minutes; if (a.daily_focus_hours > 0) S.fh = a.daily_focus_hours;
        if (a.lily_voice != null) S.lily.voice = !!a.lily_voice;
        save(); return [L('حدّثت الإعدادات', 'Settings updated'), 'ok'];
      }
      case 'open_tab': { pendingTab = a.tab; return ['', 'ok'] }
      case 'complete_task': { const t = findTask(a.task_id); if (!t) return ['', 'task not found']; t.done = a.done !== false; save(); return [(t.done ? L('تمت: ', 'Done: ') : L('أعدتها: ', 'Reopened: ')) + t.t, 'ok, day complete: ' + complete(todayK())] }
      case 'remove_task': { const d = day(); const t = d.tasks.find(x => x.id === a.task_id); if (!t) return ['', 'task not found']; d.tasks = d.tasks.filter(x => x !== t); save(); return [L('حذفت: ', 'Removed: ') + t.t, 'ok'] }
      case 'start_focus': { const t = a.task_id ? findTask(a.task_id) : null, m = a.minutes || (t ? taskMins(t) : 25); startFocusQuiet(a.task_id || '', m, a.label || ''); return [L('بدأ التركيز ', 'Focus started ') + m + L(' د', ' min') + (t ? ' · ' + t.t : ''), 'ok'] }
      case 'stop_focus': { if (!S.timer) return ['', 'no timer running']; stopFocus(false); return [L('أوقفت المؤقت', 'Timer stopped'), 'ok, focus today ' + focusOn(todayK()) + ' min'] }
      case 'add_expense': case 'add_income': {
        const cats = CATS().map(c => c[0]);
        const t = addTx({ type: name === 'add_income' ? 'in' : 'out', amt: a.amount, cur: a.currency === 'USD' ? 'USD' : S.money.cur, rate: a.rate, cat: name === 'add_income' ? 'income' : cats.includes(a.category) ? a.category : 'other', note: a.note || '', w: a.wallet_id || '' });
        if (!t) return ['', 'invalid amount'];
        return [(t.type === 'in' ? L('دخل ', 'Income ') : L('مصروف ', 'Expense ')) + usd(t.usd, 2) + (t.note ? ' · ' + t.note : ''), `ok, ${t.usd} USD, balance ${moneyTotal().toFixed(2)}`];
      }
      case 'add_goal': { const g = { id: uid(), t: a.title, metric: a.metric === 'money' ? 'money' : 'manual', target: a.target || 0, cur: 0, unit: a.unit || '' }; S.goals.push(g); save(); return [L('هدف جديد: ', 'New goal: ') + a.title, 'ok, id ' + g.id] }
      case 'update_goal_progress': { const g = S.goals.find(x => x.id === a.goal_id); if (!g) return ['', 'goal not found']; g.cur = a.current; save(); return [g.t + ': ' + a.current, 'ok'] }
      case 'add_weekly_goal': {
        const jg = findGoal(a.goal_id); if (!jg) return ['', 'journey goal not found; journey goals: ' + (S.goals.map(g => g.id + ' "' + g.t + '"').join(', ') || 'none') + '. Ask which one it serves'];
        a.goal_id = jg.id;
        const w = a.week ? Math.min(25, Math.max(0, a.week - 1)) : weekI(); const x = { id: uid(), w, t: a.title, gid: a.goal_id, tasks: (a.tasks || []).map(t => ({ id: uid(), t, done: false })) };
        S.wgoals.push(x); save(); return [L(`هدف الأسبوع ${w + 1}: `, `Week ${w + 1} goal: `) + a.title, 'ok, id ' + x.id];
      }
      case 'set_starting_balance': { S.money.open = num(a.usd); save(); return [L('الرصيد الافتتاحي: ', 'Starting balance: ') + usd(S.money.open, 2), 'ok, balance now ' + moneyTotal().toFixed(2)] }
      case 'set_prayer_buffer': { if (a.before != null) S.pbuf.b = a.before; if (a.after != null) S.pbuf.a = a.after; save(); return [L(`الصلاة: ${S.pbuf.b} د قبل و${S.pbuf.a} د بعد`, `Prayer: ${S.pbuf.b} min before, ${S.pbuf.a} after`), 'ok'] }
      case 'set_night_prayer': { if (a.on != null) S.qiyam.on = !!a.on; if (a.start) S.qiyam.s = toM(a.start); if (a.end) S.qiyam.e = toM(a.end); save(); const q = blocks().find(b => b.n === 'qiyam'); return [q ? L('قيام الليل ', 'Night prayer ') + hm(q.s) + '–' + hm(q.e) : L('أوقفت قيام الليل', 'Night prayer off'), 'ok'] }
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
    const model = S.lily.model || 'claude-haiku-5-5', fb = model !== 'claude-haiku-5-5';
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': lilyKey(), 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true', ...(fb ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) },
      body: JSON.stringify({ model, max_tokens: 1024, output_config: { effort: 'low' }, ...(fb ? { fallbacks: 'default' } : { thinking: { type: 'disabled' } }), ...body })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status === 401 ? L('مفتاح Claude غير صحيح', 'The Claude key is not valid') : r.status === 429 ? L('وصلت للحد المسموح، جرّب بعد قليل', 'Rate limit reached, try again shortly') : (j.error && j.error.message) || ('HTTP ' + r.status));
    return j;
  }
  async function send(text) {
    text = (text || '').trim(); if (!text) return;
    if (!lilyKey()) { push('a', L('أحتاج مفتاح Claude API الخاص بك أولًا. أضفه من تقدّمي ثم الإعدادات.', 'I need your Claude API key first. Add it in Progress, then Settings.')); call = false; return setSt('idle') }
    if (!hist.length || hist.length > 24) hist = seed();
    push('u', text); hist.push({ role: 'user', content: text }); setSt('thinking');
    let reply = '';
    try {
      for (let i = 0; i < 6; i++) {
        const res = await ask({ system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'App data right now:\n' + snapshot() }], tools: TOOLS, messages: hist });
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
    if (pendingTab) { const t = pendingTab; pendingTab = null; if (t !== 'lily') { call = false; go(t); if (reply) speak(reply).then(() => { st = 'idle' }); return } }
    if (st !== 'thinking') return;   // interrupted while thinking
    await speak(reply);
    if (st === 'speaking' || st === 'thinking') { if (call && !err) listen(); else setSt('idle') }
  }
  function push(r, t) { S.chat.push({ r, t, ts: Date.now() }); if (S.chat.length > 120) S.chat = S.chat.slice(-120); save(); paintMsgs() }

  /* ---------- live voice call (Gemini Live) ----------
     A two-way spoken conversation like a phone call: the microphone streams to Gemini Live, Lily answers with
     her own voice, and either side can cut in (Gemini's voice detection stops her the moment you speak).
     She uses the same app tools as the text chat. The Gemini key stays on this device (localStorage sixm-gemini-key). */
  const GK = 'sixm-gemini-key';
  const geminiKey = () => { try { return localStorage.getItem(GK) || '' } catch (e) { return '' } };
  const VOICES = () => [['Sulafat', L('دافئ', 'Warm')], ['Enceladus', L('مبحوح وعميق', 'Husky, deep')], ['Achernar', L('ناعم وقريب', 'Soft, close')], ['Gacrux', L('ناضج وعميق', 'Mature, deep')], ['Vindemiatrix', L('هادئ', 'Calm')], ['Despina', L('مخملي', 'Velvety')], ['Aoede', L('خفيف', 'Breezy')]];
  const STYLE = 'Speak in a warm, low, slightly husky and breathy voice. Relaxed pace, close to the microphone, like a calm late-night radio host. Smile a little.';
  const LV = { ws: null, inCtx: null, outCtx: null, stream: null, node: null, srcs: [], next: 0, model: null, on: false, u: '', a: '', talking: false, buf: [] };
  const live = () => LV.on;
  async function liveModel(k) {
    const j = await (await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': k } })).json().catch(() => ({}));
    if (j.error) throw new Error(j.error.status === 'INVALID_ARGUMENT' || j.error.code === 400 ? L('مفتاح Gemini غير صحيح', 'The Gemini key is not valid') : j.error.message);
    const ms = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('bidiGenerateContent')).map(m => m.name);
    return ms.find(n => /native-audio.*latest/.test(n)) || ms.find(n => /native-audio/.test(n)) || ms[0] || 'models/gemini-2.5-flash-native-audio-preview-09-2025';
  }
  // Anthropic-style tool schemas -> Gemini function declarations
  const up = s => { if (!s || typeof s !== 'object') return s; const o = {}; for (const [k, v] of Object.entries(s)) o[k] = k === 'type' ? String(v).toUpperCase() : k === 'properties' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, up(b)])) : k === 'items' ? up(v) : v; return o };
  const fnDecls = () => TOOLS.map(t => ({ name: t.name, description: t.description, ...(Object.keys(t.input_schema.properties || {}).length ? { parameters: up(t.input_schema) } : {}) }))
    .concat([{ name: 'get_app_data', description: 'Read the latest app data (tasks, goals, money, times) after changes.' }]);
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s) };
  function flush() { LV.srcs.forEach(s => { try { s.stop() } catch (e) { } }); LV.srcs = []; LV.next = 0; LV.talking = false }
  function playPCM(data) {
    const c = LV.outCtx, bin = atob(data), n = bin.length >> 1, buf = c.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
    for (let j = 0; j < n; j++) { const v = bin.charCodeAt(2 * j) | bin.charCodeAt(2 * j + 1) << 8; ch[j] = (v > 32767 ? v - 65536 : v) / 32768 }
    const s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination);
    LV.next = Math.max(LV.next, c.currentTime + .03); s.start(LV.next); LV.next += buf.duration;
    LV.srcs.push(s); s.onended = () => { LV.srcs = LV.srcs.filter(x => x !== s); if (!LV.srcs.length && LV.on) { LV.talking = false; setSt('listening') } };
    if (!LV.talking) { LV.talking = true; setSt('speaking') }
  }
  function commit() {
    if (LV.u.trim()) push('u', LV.u.trim()); if (LV.a.trim()) push('a', LV.a.trim());
    LV.u = ''; LV.a = ''; partial = ''; paintLive();
  }
  async function micStart() {
    const ctx = LV.inCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    const src = ctx.createMediaStreamSource(LV.stream);
    const send = f32 => {
      if (!LV.ws || LV.ws.readyState !== 1) return;
      const i16 = new Int16Array(f32.length); for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); i16[i] = v < 0 ? v * 32768 : v * 32767 }
      LV.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(i16.buffer)), mimeType: 'audio/pcm;rate=16000' } } }));
    };
    let acc = [], len = 0; const take = ch => { acc.push(ch); len += ch.length; if (len >= 1600) { const o = new Float32Array(len); let p = 0; acc.forEach(a => { o.set(a, p); p += a.length }); acc = []; len = 0; send(o) } };
    if (ctx.audioWorklet) {
      const code = 'class P extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor("lily-mic",P)';
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
      LV.node = new AudioWorkletNode(ctx, 'lily-mic'); LV.node.port.onmessage = e => take(e.data); src.connect(LV.node);
    } else { LV.node = ctx.createScriptProcessor(2048, 1, 1); LV.node.onaudioprocess = e => take(e.inputBuffer.getChannelData(0).slice(0)); src.connect(LV.node); LV.node.connect(ctx.destination) }
  }
  async function liveStart() {
    const k = geminiKey();
    if (!k) { err = L('أضف مفتاح Gemini من تقدّمي ثم الإعدادات لتبدأ المكالمة.', 'Add your Gemini key in Progress, then Settings, to start the call.'); return setSt('idle') }
    stopSpeak(); stopListen(); err = ''; LV.on = true; setSt('connecting');
    try {
      LV.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      LV.outCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
      LV.model = LV.model || await liveModel(k);
    } catch (e) { liveEnd(e && e.name === 'NotAllowedError' ? L('اسمح للتطبيق باستخدام الميكروفون', 'Allow the app to use the microphone') : (e.message || String(e))); return }
    if (!LV.on) return liveEnd();
    const ws = LV.ws = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(k));
    ws.onopen = () => ws.send(JSON.stringify({
      setup: {
        model: LV.model,
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: S.lily.gvoice || 'Sulafat' } } } },
        systemInstruction: { parts: [{ text: SYSTEM + '\nThis is a live voice call. ' + STYLE + ' Keep each turn short and natural, like talking with a close friend; it is fine to be interrupted. Speak the same language and dialect the person uses.\nApp data at the start of the call:\n' + snapshot() }] },
        tools: [{ functionDeclarations: fnDecls() }],
        inputAudioTranscription: {}, outputAudioTranscription: {}
      }
    }));
    ws.onmessage = async e => {
      if (LV.ws !== ws) return;
      let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()) } catch (x) { return }
      if (m.setupComplete) {
        try { await micStart() } catch (x) { return liveEnd(L('تعذّر تشغيل الميكروفون', 'Could not start the microphone')) }
        setSt('listening');
        ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: '(The call just started. Greet me in one short sentence by name and tell me the one most useful thing about my day right now.)' }] }], turnComplete: true } }));
        return;
      }
      const sc = m.serverContent;
      if (sc) {
        if (sc.interrupted) { flush(); if (LV.a.trim()) { push('a', LV.a.trim() + ' …'); LV.a = '' } setSt('listening') }
        if (sc.inputTranscription && sc.inputTranscription.text) { LV.u += sc.inputTranscription.text; partial = LV.u; paintLive() }
        if (sc.outputTranscription && sc.outputTranscription.text) { if (LV.u.trim()) { push('u', LV.u.trim()); LV.u = ''; partial = ''; paintLive() } LV.a += sc.outputTranscription.text }
        for (const p of (sc.modelTurn && sc.modelTurn.parts) || []) if (p.inlineData && p.inlineData.data) playPCM(p.inlineData.data);
        if (sc.turnComplete) commit();
      }
      if (m.toolCall) {
        if (LV.u.trim()) { push('u', LV.u.trim()); LV.u = ''; partial = ''; paintLive() }
        const out = (m.toolCall.functionCalls || []).map(fc => {
          let r; if (fc.name === 'get_app_data') r = ['', snapshot()];
          else if (fc.name === 'open_tab') { const t = (fc.args || {}).tab; if (['today', 'journey', 'money', 'progress', 'lily'].includes(t)) { setTimeout(() => go(t), 0); r = ['', 'ok'] } else r = ['', 'unknown tab'] }
          else try { r = run(fc.name, fc.args || {}) } catch (x) { r = ['', 'error: ' + x.message] }
          if (r[0]) push('act', r[0]);
          return { id: fc.id, name: fc.name, response: { result: r[1] } };
        });
        ws.send(JSON.stringify({ toolResponse: { functionResponses: out } }));
        if (tab !== 'lily' && !sheet && !typingNow()) render();
      }
      if (m.goAway) { /* the server will close soon; the person can call again */ }
    };
    ws.onerror = () => { };
    ws.onclose = e => { if (LV.ws === ws && LV.on) liveEnd(e.code === 1000 ? '' : L('انقطعت المكالمة', 'The call dropped') + (e.reason ? ': ' + e.reason : ' (' + e.code + ')')) };
  }
  function liveEnd(msg) {
    const ws = LV.ws; LV.ws = null; LV.on = false;
    try { ws && ws.close(1000) } catch (e) { }
    flush(); commit();
    try { LV.node && LV.node.disconnect() } catch (e) { } LV.node = null;
    try { LV.inCtx && LV.inCtx.close() } catch (e) { } LV.inCtx = null;
    try { LV.outCtx && LV.outCtx.close() } catch (e) { } LV.outCtx = null;
    if (LV.stream) LV.stream.getTracks().forEach(t => t.stop()); LV.stream = null;
    err = msg || ''; setSt('idle');
  }

  /* ---------- view ---------- */
  function setSt(s) { st = s; paintNav(); if (tab !== 'lily') return; paintTop() }
  // Lily works from every tab: the nav button and a small bar above it show the call
  function paintNav() { const b = $('navLily'); if (b) b.classList.toggle('live', live()); paintPill() }
  function paintPill() {
    const e = $('lyPill'); if (!e) return;
    if (!live() || tab === 'lily') { e.innerHTML = ''; return }
    const lb = { connecting: L('أتصل بليلي…', 'Calling Lily…'), listening: L('ليلي تسمعك', 'Lily is listening'), speaking: L('ليلي تتحدث', 'Lily is speaking') }[st] || L('مكالمة مع ليلي', 'On a call with Lily');
    e.innerHTML = `<div class="lypill" role="status"><span class="dot"></span><span class="t"><span class="b">${lb}</span><span class="xs" id="lyPillTx">${esc(partial)}</span></span><button aria-label="${L('إنهاء المكالمة', 'End call')}" onclick="LILY.call()">${ic('hang', 18)}</button></div>`;
  }
  const eyesFor = () => st === 'listening' ? (live() ? 'open' : 'excited') : st === 'thinking' || st === 'connecting' ? 'open' : st === 'speaking' ? 'happy' : null;
  function top() {
    const ps = petState(eyesFor());
    const label = live() ? { connecting: L('أتصل بليلي…', 'Calling Lily…'), listening: L('أنا أسمعك، تكلّم بحرية', "I'm listening, just talk"), speaking: L('قاطعها متى شئت بالكلام', 'Just speak to interrupt her'), idle: '' }[st] || ''
      : { idle: L('اضغط زر المكالمة لتتحدث مع ليلي', 'Press the call button to talk with Lily'), connecting: '', listening: L('أسجّل رسالتك… اضغط مرة أخرى للإرسال', 'Recording your message… press again to send'), thinking: L('أفكّر…', 'Thinking…'), speaking: '' }[st];
    const sti = streakInfo();
    return `<button class="lp" style="all:unset;cursor:pointer;display:block" aria-label="${L('تحدّث مع ليلي', 'Talk to Lily')}" onclick="LILY.tap()">${PET.svg({ ...ps, size: 200, talking: st === 'speaking' })}</button>${live() ? `<div class="xs" style="color:#C9BAFF;display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:50%;background:#3DDC84;display:inline-block"></span>${L('مكالمة مع ليلي', 'On a call with Lily')}</div>` : ''}
<div class="sm" style="color:#B9B5CC;text-align:center;min-height:20px" aria-live="polite">${err ? `<span style="color:#FF8A95">${esc(err)}</span>` : label}</div>
<div id="lyLive" class="sm" style="color:#fff;text-align:center;min-height:20px">${esc(partial)}</div>
<div class="row xs" style="color:#8A86A0;gap:12px"><span>${ic('flame', 14)} ${L(`${sti.s} يومًا`, `${sti.s} days`)}</span><span>${L('مرحلة', 'Phase')} ${PHASES()[phaseI()]}</span></div>`;
  }
  // only today's words stay on screen; a new day starts with a clean page
  function today0() { const d = new Date(); d.setHours(0, 0, 0, 0); return +d }
  function prune() { const t = today0(), n = S.chat.length; S.chat = S.chat.filter(m => (m.ts || 0) >= t); if (S.chat.length !== n) { hist = []; save() } }
  function msgs() {
    const m = S.chat.filter(x => (x.ts || 0) >= today0()).slice(-40);
    if (!m.length) return `<div class="msg a">${esc(L(`أهلًا${S.name ? ' ' + S.name : ''}، أنا ليلي. قل لي مثلًا: أضف مهمة مراجعة العرض بعد الظهر، أو ابدأ تركيز 25 دقيقة، أو صرفت 300 جنيه على أكل.`, `Hi${S.name ? ' ' + S.name : ''}, I'm Lily. Try: add a task to review the deck this afternoon, start a 25 minute focus, or I spent $12 on food.`))}</div>`;
    return m.map(x => `<div class="msg ${x.r}">${esc(x.t)}</div>`).join('');
  }
  function view() {
    prune();
    return `<div class="lilyv">
<div class="row sp" style="width:100%"><h1 style="color:#fff">${L('ليلي', 'Lily')}</h1>
<button class="ib" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.1);color:#fff" aria-label="${L('مسح المحادثة', 'Clear chat')}" onclick="LILY.clear()">${ic('trash', 18)}</button></div>
<div id="lyTop" style="display:flex;flex-direction:column;align-items:center;gap:8px">${top()}</div>
<div class="msgs" id="lyMsgs">${msgs()}</div>
${typing ? `<form class="say" onsubmit="event.preventDefault();LILY.type()"><input id="lyIn" placeholder="${L('اكتب لليلي…', 'Message Lily…')}" autocomplete="off"><button class="mic" style="width:50px;height:50px" aria-label="${L('إرسال', 'Send')}">${ic('send', 20)}</button></form>` : ''}
<div class="ctl" id="lyCtl">${ctl()}</div></div>`;
  }
  // center: the live call; on the right (start side in Arabic): a voice message; on the left: typing
  function ctl() {
    const rec = !live() && st === 'listening';
    return `<button class="ib ${rec ? 'rec' : ''}" aria-label="${rec ? L('أرسل الرسالة الصوتية', 'Send voice message') : L('رسالة صوتية', 'Voice message')}" ${live() ? 'disabled style="opacity:.35"' : ''} onclick="LILY.mic()">${ic(rec ? 'send' : 'mic', 20)}</button>
<button class="mic call ${live() ? 'live' : ''}" aria-label="${live() ? L('إنهاء المكالمة', 'End call') : L('اتصل بليلي', 'Call Lily')}" onclick="LILY.call()">${ic('wave', 30)}</button>
<button class="ib" aria-label="${typing ? L('إخفاء لوحة المفاتيح', 'Hide keyboard') : L('اكتب', 'Type')}" ${live() ? 'disabled style="opacity:.35"' : ''} onclick="LILY.kbd()">${ic('kbd', 20)}</button>`;
  }
  function paintTop() { const t = $('lyTop'); if (t) t.innerHTML = top(); const c = $('lyCtl'); if (c) c.innerHTML = ctl() }
  function paintLive() { const e = $('lyLive'); if (e) e.textContent = partial; const p = $('lyPillTx'); if (p) p.textContent = partial }
  function paintMsgs() { const e = $('lyMsgs'); if (!e) return; e.innerHTML = msgs(); e.scrollTop = e.scrollHeight }

  window.LILY = {
    view, send,
    after() { const e = $('lyMsgs'); if (e) e.scrollTop = e.scrollHeight; if (typing) { const i = $('lyIn'); i && i.focus() } },
    tap() { if (live()) return; if (st === 'speaking') stopSpeak(), setSt('idle'); else if (st === 'idle') liveStart() },
    mic() { if (live()) return; if (st === 'listening') stopListen(); else { stopSpeak(); listen() } },
    call() { if (live()) liveEnd(); else liveStart() },
    voices: VOICES, geminiKey,
    kbd() { typing = !typing; render() },
    type() { const i = $('lyIn'); const v = i.value; i.value = ''; stopSpeak(); send(v) },
    clear() { if (!confirm(L('مسح المحادثة مع ليلي؟', 'Clear the chat with Lily?'))) return; S.chat = []; hist = []; save(); render() },
    // leaving the Lily page keeps a live call going; only a voice message or reply stops
    leave() { if (live()) return; call = false; stopListen(); stopSpeak(); st = 'idle' },
    isLive: () => live(), paintPill,
    navTap() {
      if (tab === 'lily') return live() ? null : liveStart();
      if (live()) return go('lily');
      if (!geminiKey()) { err = L('أضف مفتاح Gemini من تقدّمي ثم الإعدادات لتبدأ المكالمة.', 'Add your Gemini key in Progress, then Settings, to start the call.'); return go('lily') }
      liveStart();
    }
  };
})();
