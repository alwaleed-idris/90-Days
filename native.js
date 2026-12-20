/* Android (Capacitor) layer. Does nothing on the web version.
   - Schedules a notification at the start of each prayer period for the next days, so they fire while the app is closed.
   - Rings when the focus timer ends, with "done" and "+10 min" actions.
   - Shares exported files through the Android share sheet (blob downloads don't work inside the app).
   It also loads capacitor.js, which Lily's voice plugins need. */
(function () {
  if (!window.NATIVE) return;
  const s = document.createElement('script'); s.src = 'capacitor.js'; s.onload = init; document.head.appendChild(s);

  function init() {
    const { registerPlugin } = window.capacitorExports, LN = registerPlugin('LocalNotifications'), FS = registerPlugin('Filesystem'), SH = registerPlugin('Share');
    const CH = 'sixm', BELL = 'sixm-bell', TID = 9000, DAYS = 5; let sig = '', busy = false;

    window.nativeShare = async function (name, text) {
      try {
        const r = await FS.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
        await SH.share({ title: name, files: [r.uri] });
      } catch (e) { if (!/cancel/i.test(e && e.message || '')) toast(L('تعذّرت المشاركة', 'Could not share')) }
    };

    function events() {
      const out = [], now = Date.now();
      if (!S.ob || !S.nt.period) return out;
      for (let i = 0; i < DAYS; i++) {
        const d = new Date(); d.setDate(d.getDate() + i); const k = iso(d);
        const at = m => { const x = new Date(d); x.setHours(0, m, 0, 0); return x.getTime() };
        (S.days[k]?.tasks || (k > todayK() ? S.routine : [])).forEach(t => { if (!t.done && t.s != null) out.push([at(t.s), t.t, L('تبدأ الآن', 'Starts now') + ' · ' + tRange(t)]) });
        blocks(k).forEach(b => out.push([at(b.s), b.n === 'qiyam' ? b.lb : L(`اقترب وقت صلاة ${b.lb}`, `${b.lb} prayer is near`), b.n === 'qiyam' ? L('وقت قيام الليل', 'Time for the night prayer') : L(`الصلاة ${hm(b.at)} · وقت محجوز حتى ${hm(b.e)}`, `Prayer at ${hm(b.at)} · reserved until ${hm(b.e)}`)]));
        windows(k).forEach(w => {
          const n = (S.days[k]?.tasks || []).filter(t => !t.done && t.p === w.i && t.s == null).length;
          out.push([at(w.s), w.t ? w.n + ' · ' + w.t : w.n, n ? L(`${n} مهام في هذه الفترة`, `${n} tasks in this period`) : L('بدأت فترة جديدة من يومك', 'A new period of your day has started')]);
        });
      }
      return out.filter(e => e[0] > now + 5e3).sort((a, b) => a[0] - b[0]).slice(0, 64);
    }
    async function sched(force) {
      if (busy) return; const ev = events(), g = JSON.stringify(ev) + LANG; if (!force && g == sig) return;
      busy = true; try {
        const pend = await LN.getPending();
        const old = pend.notifications.filter(n => n.id != TID); if (old.length) await LN.cancel({ notifications: old.map(n => ({ id: n.id })) });
        if (ev.length) await LN.schedule({ notifications: ev.map((e, i) => ({ id: i + 1, title: e[1], body: e[2], channelId: CH, smallIcon: 'ic_stat_notify', schedule: { at: new Date(e[0]), allowWhileIdle: true } })) });
        sig = g;
      } catch (e) { console.warn('schedule failed', e) } finally { busy = false }
    }
    async function timerAlarm() {
      try {
        await LN.cancel({ notifications: [{ id: TID }] }); const T = S.timer; if (!T || !T.run) return;
        const rem = timerLeft(T); if (rem <= 0) return; const t = findTask(T.tid);
        await LN.schedule({ notifications: [{ id: TID, title: L('انتهت جلسة التركيز', 'Focus session over'), body: (t ? t.t + ' · ' : '') + L('هل أتممت المهمة؟', 'Did you finish the task?'), channelId: BELL, smallIcon: 'ic_stat_notify', actionTypeId: 'timer', extra: { tid: T.tid, k: T.k }, schedule: { at: new Date(Date.now() + rem), allowWhileIdle: true } }] });
      } catch (e) { console.warn('timer alarm failed', e) }
    }
    window.onTimer = timerAlarm;

    LN.registerActionTypes({ types: [{ id: 'timer', actions: [{ id: 'done', title: L('تمت المهمة', 'Task done') }, { id: 'plus10', title: L('+10 دقائق', '+10 min') }] }] }).catch(() => { });
    LN.addListener('localNotificationActionPerformed', ({ actionId, notification: n }) => {
      const x = (n && n.extra) || {};
      if (actionId === 'done') { const t = x.tid && findTask(x.tid, x.k); if (t) { t.done = true; save() } endAsk = null; closeFocus(); toast(L('أحسنت', 'Well done')) }
      else if (actionId === 'plus10') { endAsk = null; startFocus(x.tid || '', 10) }
    });
    LN.createChannel({ id: BELL, name: L('انتهاء المؤقت', 'Timer end'), importance: 5, visibility: 1, vibration: true, sound: 'bell.wav' }).catch(() => { });
    LN.createChannel({ id: CH, name: L('فترات اليوم', 'Day periods'), importance: 4, visibility: 1, vibration: true }).catch(() => { })
      .then(() => LN.checkPermissions()).then(r => r.display == 'granted' ? r : LN.requestPermissions()).catch(() => { })
      .then(() => { sched(1); timerAlarm() });
    setInterval(sched, 60000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) sched() });
  }
})();
