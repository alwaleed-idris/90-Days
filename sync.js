/* Cloud sync between the phone app and the web version, through api/sync.mjs on Vercel.
   The person picks one sync password and enters it on every device; its SHA-256 hash names
   their cloud copy. The whole app state is one JSON document; the newest copy (by S._t) wins.
   The Lily API key is stored apart from S, so it never leaves the device.
   API is the web version's address, used by the Android app (the web version calls itself). */
(function () {
  const API = 'https://90-d-sigma.vercel.app';
  const KK = 'sixm-synckey', ST = 'sixm-sync';
  let key = '', last = 0, pushT = null, busy = false, err = '';
  try { key = localStorage.getItem(KK) || '' } catch (e) { }
  try { last = +localStorage.getItem(ST) || 0 } catch (e) { }
  const base = () => /^https?:$/.test(location.protocol) && !window.NATIVE ? '' : API;
  const signed = () => !!key;
  const url = () => base() + '/api/sync?k=' + key;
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

  window.SYNC = {
    rows() {
      if (!signed()) return `<div class="card g stack" style="gap:10px"><div><div class="b">${L('المزامنة بين أجهزتك', 'Sync across your devices')}</div><div class="sm mute">${L('اختر كلمة سر للمزامنة وأدخلها نفسها على الهاتف والكمبيوتر لتصل إلى بياناتك من أي جهاز.', 'Pick a sync password and enter the same one on your phone and computer to reach your data anywhere.')}</div></div>
<input class="in" id="syK" type="password" dir="ltr" placeholder="${L('كلمة سر المزامنة (8 أحرف على الأقل)', 'Sync password (at least 8 characters)')}" autocomplete="new-password">
<button class="btn" onclick="SYNC.start()">${L('تفعيل المزامنة', 'Turn on sync')}</button></div>`;
      return `<div class="card g stack" style="gap:10px"><div class="row sp"><div><div class="b">${L('المزامنة مفعّلة', 'Sync is on')}</div><div class="sm ${err ? '' : 'mute'}" style="${err ? 'color:var(--bad)' : ''}">${err ? esc(err) : last ? L('آخر مزامنة ', 'Last sync ') + new Date(last).toLocaleString(LOC(), { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) : L('لم تتم بعد', 'Not yet')}</div></div>
<button class="btn gl" onclick="SYNC.now()">${L('مزامنة الآن', 'Sync now')}</button></div>
<button class="btn ln" style="color:var(--bad)" onclick="SYNC.stop()">${L('إيقاف المزامنة على هذا الجهاز', 'Stop sync on this device')}</button></div>`;
    },
    async start() {
      const p = $('syK').value; if (p.length < 8) return toast(L('كلمة السر 8 أحرف على الأقل', 'At least 8 characters'));
      key = await hash(p); last = 0; await sync();
      if (err && !last) { toast(L('تعذّرت المزامنة: ', 'Sync failed: ') + err); key = ''; err = '' }
      else { try { localStorage.setItem(KK, key) } catch (e) { } toast(L('تم تفعيل المزامنة', 'Sync is on')); if (S.ob) { closeSheet(); render(); return } }
      if (sheet) renderSheet();
    },
    async now() { await sync(); toast(err ? L('تعذّرت المزامنة: ', 'Sync failed: ') + err : L('تمت المزامنة', 'Synced')) },
    stop() { if (!confirm(L('إيقاف المزامنة على هذا الجهاز؟', 'Stop sync on this device?'))) return; key = ''; last = 0; try { localStorage.removeItem(KK); localStorage.removeItem(ST) } catch (e) { } renderSheet() }
  };

  if (signed()) sync();
  setInterval(() => { if (!document.hidden) sync() }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync() });
  addEventListener('online', sync);
})();
