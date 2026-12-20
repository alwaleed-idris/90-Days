/* Cloud sync between the phone app and the web version, through api/sync.mjs on Vercel.
   The person picks one sync password and enters it on every device; its SHA-256 hash names
   their cloud copy. The whole app state is one JSON document; the newest copy (by S._t) wins.
   The Lily API key is stored apart from S, so it never leaves the device.
   API is the web version's address, used by the Android app (the web version calls itself). */
(function () {
  const API = 'https://aura-6months.vercel.app';
  const KK = 'sixm-synckey', ST = 'sixm-sync', GK = 'sixm-gauth';
  const WEB_ID = '816246219100-2jq51br26vmp7tf05t56u0dgfn6hcmn2.apps.googleusercontent.com';
  let key = '', gauth = null, last = 0, pushT = null, busy = false, err = '';
  try { key = localStorage.getItem(KK) || '' } catch (e) { }
  try { gauth = JSON.parse(localStorage.getItem(GK) || 'null') } catch (e) { }
  try { last = +localStorage.getItem(ST) || 0 } catch (e) { }
  const base = () => /^https?:$/.test(location.protocol) && !window.NATIVE ? '' : API;
  const signed = () => !!key || !!gauth;
  const url = () => base() + '/api/sync?' + (gauth ? 'g=' + gauth.token : 'k=' + key);
  const ERR = () => ({ 503: L('التخزين السحابي غير موصول بعد', 'Cloud storage is not connected yet'), 413: L('البيانات أكبر من المسموح', 'Data is too large') });

  async function hash(p) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('6-months-sync:' + p)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
  async function call(method, body) {
    let r; try { r = await fetch(url(), { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), cache: 'no-store' }) } catch (e) { throw new Error(L('لا يوجد اتصال بالخادم', 'No connection to the server')) }
    if (!r.ok) throw new Error(ERR()[r.status] || L('تعذّر الاتصال', 'Connection failed') + ' (' + r.status + ')'); return r.json()
  }
  function stamp() { last = Date.now(); try { localStorage.setItem(ST, last) } catch (e) { }; err = '' }
  function rerender() { try { if (!sheet && !focusOpen) render(); else if (sheet) renderSheet() } catch (e) { } }
  const strip = o => JSON.stringify(Object.assign({}, o, { _t: 0 }));
  const hasData = o => !!(o && o.ob && ((o.goals || []).length || Object.keys(o.days || {}).length || ((o.money || {}).tx || []).length));

  async function pull() {
    const d = (await call('GET')).data;
    let take = d && (d._t || 0) > (S._t || 0);
    // first sync on this device: when both copies hold real data and differ, the person picks which one to keep
    if (d && !last && strip(d) != strip(S)) {
      take = !hasData(S) || hasData(d) && confirm(L('في السحابة بيانات تختلف عن بيانات هذا الجهاز.\n\nموافق: استخدم بيانات السحابة\nإلغاء: ارفع بيانات هذا الجهاز بدلًا منها', 'The cloud holds data that differs from this device.\n\nOK: use the cloud data\nCancel: upload this device\'s data instead'));
      if (!take) S._t = Date.now();
    }
    if (take) { S = load(d); try { localStorage.setItem(K, JSON.stringify(S)) } catch (e) { }; rerender(); window.onTimer && onTimer(); return 'pulled' }
    return d ? 'same' : 'empty';
  }
  const push = () => call('PUT', { data: S });

  async function sync() {
    if (!signed() || busy || !navigator.onLine) return; busy = true;
    try { const r = await pull(); if (r != 'pulled' && (r == 'empty' || (S._t || 0) > last)) await push(); stamp() }
    catch (e) { err = e.message } finally { busy = false; if (sheet === 'settings' || sheet === 'sync') renderSheet() }
  }

  // called by save() in app.js
  window.onSave = function () {
    S._t = Date.now(); if (!signed()) return;
    clearTimeout(pushT); pushT = setTimeout(async () => { if (busy) return; busy = true; try { await push(); stamp() } catch (e) { err = e.message } finally { busy = false } }, 2000);
  };

  /* ---------- Google sign-in ---------- */
  // Android: Credential Manager through @capgo/capacitor-social-login. Web: Google Identity Services button.
  let SL = null, slInit = null, gisLoad = null;
  async function nativeGoogle() {
    const c = window.capacitorExports; if (!c) throw new Error(L('انتظر لحظة ثم حاول', 'Wait a moment and try again'));
    SL = SL || c.registerPlugin('SocialLogin');
    slInit = slInit || SL.initialize({ google: { webClientId: WEB_ID, skipAuthOnlyAuthorizationAfterSignIn: true } });
    await slInit;
    const r = await SL.login({ provider: 'google', options: {} });
    return r && r.result && r.result.idToken;
  }
  function loadGIS() {
    return gisLoad = gisLoad || new Promise((res, rej) => { if (window.google && google.accounts) return res(); const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = () => { gisLoad = null; rej(new Error(L('تعذّر تحميل تسجيل الدخول بجوجل', 'Could not load Google sign-in'))) }; document.head.appendChild(s) });
  }
  async function mountG() {
    const el = $('gBtn'); if (!el || window.NATIVE) return;
    try {
      await loadGIS();
      google.accounts.id.initialize({ client_id: WEB_ID, callback: r => googleIn(r.credential), ux_mode: 'popup' });
      el.innerHTML = ''; google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: LANG, width: Math.min(360, el.clientWidth || 300) });
    } catch (e) { el.innerHTML = `<div class="sm" style="color:var(--bad)">${esc(e.message)}</div>` }
  }
  async function googleIn(idToken) {
    if (!idToken) return toast(L('لم يكتمل تسجيل الدخول', 'Sign-in was not completed'));
    let j; try {
      const r = await fetch(base() + '/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) });
      j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(r.status === 503 ? ERR()[503] : L('رفض الخادم تسجيل الدخول', 'The server refused the sign-in'));
    } catch (e) { return toast(e.message === 'Failed to fetch' ? L('لا يوجد اتصال بالخادم', 'No connection to the server') : e.message) }
    gauth = { token: j.token, email: j.email, name: j.name }; key = ''; last = 0;
    try { localStorage.setItem(GK, JSON.stringify(gauth)); localStorage.removeItem(KK) } catch (e) { }
    if (!S.name && j.name) S.name = j.name.split(' ')[0];
    await sync();
    if (err && !last) { toast(L('تعذّرت المزامنة: ', 'Sync failed: ') + err); return }
    toast(L('تم تسجيل الدخول: ', 'Signed in: ') + j.email);
    if (S.ob) { closeSheet(); render() } else if (sheet) renderSheet();
  }

  window.SYNC = {
    async google() { try { await googleIn(await nativeGoogle()) } catch (e) { if (!/cancel/i.test(e && e.message || '')) toast(L('تعذّر تسجيل الدخول بجوجل', 'Google sign-in failed') + (e && e.message ? ': ' + e.message : '')) } },
    rows() {
      if (!signed()) {
        setTimeout(mountG, 0);
        return `<div class="card g stack" style="gap:10px"><div><div class="b">${L('احفظ بياناتك بحساب جوجل', 'Save your data with Google')}</div><div class="sm mute">${L('سجّل الدخول بحساب جوجل على أي جهاز لتصل إلى بياناتك نفسها.', 'Sign in with Google on any device to reach the same data.')}</div></div>
${window.NATIVE ? `<button class="btn gl" style="display:flex;align-items:center;justify-content:center;gap:10px" onclick="SYNC.google()"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.8c-.5-1.5-.8-3.1-.8-4.8s.3-3.3.8-4.8l-7.8-6C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-4.1-13.6-9.7l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>${L('المتابعة بحساب جوجل', 'Continue with Google')}</button>` : `<div id="gBtn" style="min-height:44px;display:flex;justify-content:center"></div>`}</div>
<div class="card g stack" style="gap:10px"><div><div class="b">${L('أو بكلمة سر للمزامنة', 'Or with a sync password')}</div><div class="sm mute">${L('اختر كلمة سر وأدخلها نفسها على الهاتف والكمبيوتر.', 'Pick a password and enter the same one on your phone and computer.')}</div></div>
<input class="in" id="syK" type="password" dir="ltr" placeholder="${L('كلمة سر المزامنة (8 أحرف على الأقل)', 'Sync password (at least 8 characters)')}" autocomplete="new-password">
<button class="btn" onclick="SYNC.start()">${L('تفعيل المزامنة', 'Turn on sync')}</button></div>`;
      }
      return `<div class="card g stack" style="gap:10px"><div class="row sp"><div><div class="b">${gauth ? esc(gauth.email) : L('المزامنة مفعّلة', 'Sync is on')}</div><div class="sm ${err ? '' : 'mute'}" style="${err ? 'color:var(--bad)' : ''}">${err ? esc(err) : last ? L('آخر مزامنة ', 'Last sync ') + new Date(last).toLocaleString(LOC(), { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) : L('لم تتم بعد', 'Not yet')}</div></div>
<button class="btn gl" onclick="SYNC.now()">${L('مزامنة الآن', 'Sync now')}</button></div>
<button class="btn ln" style="color:var(--bad)" onclick="SYNC.stop()">${gauth ? L('تسجيل الخروج من هذا الجهاز', 'Sign out on this device') : L('إيقاف المزامنة على هذا الجهاز', 'Stop sync on this device')}</button></div>`;
    },
    async start() {
      const p = $('syK').value; if (p.length < 8) return toast(L('كلمة السر 8 أحرف على الأقل', 'At least 8 characters'));
      key = await hash(p); last = 0; await sync();
      if (err && !last) { toast(L('تعذّرت المزامنة: ', 'Sync failed: ') + err); key = ''; err = '' }
      else { try { localStorage.setItem(KK, key) } catch (e) { } toast(L('تم تفعيل المزامنة', 'Sync is on')); if (S.ob) { closeSheet(); render(); return } }
      if (sheet) renderSheet();
    },
    async now() { await sync(); toast(err ? L('تعذّرت المزامنة: ', 'Sync failed: ') + err : L('تمت المزامنة', 'Synced')) },
    stop() {
      if (!confirm(L('تبقى بياناتك على هذا الجهاز وفي السحابة. إيقاف المزامنة هنا؟', 'Your data stays on this device and in the cloud. Stop sync here?'))) return;
      key = ''; gauth = null; last = 0; try { localStorage.removeItem(KK); localStorage.removeItem(ST); localStorage.removeItem(GK) } catch (e) { }
      if (SL) SL.logout({ provider: 'google' }).catch(() => { }); if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
      renderSheet();
    }
  };

  if (signed()) sync();
  setInterval(() => { if (!document.hidden) sync() }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync() });
  addEventListener('online', sync);
})();
