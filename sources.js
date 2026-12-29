/* Datenquellen: Google Health API (Fitbit) und Bluetooth (Waage, Live-Puls).
   Alles läuft im Browser. Das Zugriffstoken gilt eine Stunde und liegt wie die Daten nur auf diesem Gerät. */
(function () {
  'use strict';
  const C = window.Core, API = 'https://health.googleapis.com/v4/users/me/dataTypes/';
  const SCOPES = ['sleep', 'activity_and_fitness', 'health_metrics_and_measurements'].map(s => `https://www.googleapis.com/auth/googlehealth.${s}.readonly`);
  const redirect = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const ses = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* gesperrt */ } } };

  const loc = { get: k => { try { return localStorage.getItem('schlafpuls-' + k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem('schlafpuls-' + k) : localStorage.setItem('schlafpuls-' + k, v); } catch { /* gesperrt */ } } };
  const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const keep = q => { loc.set('tok', q.get('access_token')); loc.set('exp', String(Date.now() + (+q.get('expires_in') || 3600) * 1000 - 60000)); };

  /* ---------- Android-App: Brücke zu MainActivity.java ----------
     Nur diese Seite erreicht die Brücke. Anmelden läuft über Android selbst, ersatzweise über ein Chrome-Fenster, das hierher zurückspringt. */
  const PKG = 'io.github.zvulpi.schlafundpuls', nat = window.SomnaApp || null, on = {}, tell = (t, o) => nat.postMessage(JSON.stringify({ t, ...o }));
  if (nat) nat.onmessage = e => { const m = JSON.parse(e.data), f = on[m.t]; if (f) f(m); };
  const mail = v => { if (v !== undefined) loc.set('mail', v || null); return loc.get('mail') || ''; }, hint = () => mail() ? { login_hint: mail() } : {};   // liegt nur auf dem Gerät und geht nur an Google
  const back = q => `intent://zurueck?${q}#Intent;scheme=somna;package=${PKG};end`;   // geht nur an diese eine App
  const natAuth = ask => new Promise(done => { const end = m => { clearTimeout(t); delete on.auth; done(m); }, t = ask ? 0 : setTimeout(end, 8000, {}); on.auth = m => { if (m.token) { loc.set('tok', m.token); loc.set('exp', String(Date.now() + 300000)); } end(m); }; tell('auth', { ask, scopes: SCOPES, account: mail() }); });
  /* Widget in Glas: Werte nur von App zu App. Ältere Versionen der Android-App kennen die Nachricht nicht und schweigen. */
  let glasSt = null; const glasOn = []; on.glas = m => { glasSt = m; glasOn.forEach(f => f(m)); };
  const glas = o => { if (nat) tell('glas', o); }, glasState = f => { if (f) glasOn.push(f); return glasSt; };
  const save = (name, text) => tell('save', { name, text });
  function fetchChrome() { const n = rnd(); loc.set('nonce', n); tell('open', { url: redirect() + '#uebergabe=' + n }); }
  function takeChrome() { const q = new URLSearchParams(location.hash.slice(1)); if (!nat || !q.get('own')) return null; const ok = q.get('own') === loc.get('nonce'); loc.set('nonce', null); history.replaceState(null, '', location.pathname); try { return ok ? JSON.parse(q.get('d')) : null; } catch { return null; } }

  /* Meldet an. true: Zugang ist sofort da. false: es geht auf einer Google-Seite weiter. */
  async function login(clientId) {
    // Ohne Android-Client im Google-Projekt scheitert dieser Weg immer. Dann nicht jedes Mal erst nach dem Konto fragen.
    if (nat && loc.get('android') !== 'nein') { const m = await natAuth(true); if (m.token) { loc.set('android', 'ja'); return true; } if (m.cancel) throw new Error('Anmeldung abgebrochen.'); if (loc.get('android') !== 'ja') loc.set('android', 'nein'); }
    const state = (nat ? 'app' : '') + rnd(), go = u => { if (nat) { loc.set('state', state); tell('open', { url: u }); } else { ses.set('state', state); location.assign(u); } return false; };
    return go('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: clientId, redirect_uri: redirect(), response_type: 'token', scope: SCOPES.join(' '), include_granted_scopes: 'true', ...hint(), state }));
  }
  /* Prüft nach dem Einrichten, ob die Anmeldung über Android klappt */
  async function tryAndroid() { const m = await natAuth(true); if (m.token) loc.set('android', 'ja'); return m; }
  const android = () => loc.get('android') === 'ja';
  /* Anmeldung ohne Seitenwechsel erneuern, in einem unsichtbaren Rahmen. Klappt nur, wenn du bei Google angemeldet bist und schon zugestimmt hast. */
  let quiet = null;
  function silent(clientId) {
    if (nat) return natAuth(false).then(m => !!m.token);
    return quiet = quiet || new Promise(done => {
      const state = rnd(), f = document.createElement('iframe'); f.hidden = true; f.setAttribute('aria-hidden', 'true');
      const end = ok => { removeEventListener('message', got); clearTimeout(t); f.remove(); quiet = null; done(ok); };
      const got = e => { if (e.source !== f.contentWindow || e.origin !== location.origin || typeof e.data !== 'string') return; const q = new URLSearchParams(e.data.slice(1)); if (q.get('state') !== state) return; if (q.get('access_token')) { keep(q); end(true); } else end(false); };
      const t = setTimeout(end, 7000, false); addEventListener('message', got);
      f.src = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: clientId, redirect_uri: redirect(), response_type: 'token', scope: SCOPES.join(' '), include_granted_scopes: 'true', ...hint(), prompt: 'none', state });
      document.body.append(f);
    });
  }
  /* Rückkehr von Google auswerten. Liefert null, {ok} oder {error}. */
  function handleReturn() {
    const q = new URLSearchParams(location.hash.slice(1)); if (!q.get('state')) return null;
    const box = nat ? loc : ses, want = box.get('state'); box.set('state', null); history.replaceState(null, '', location.pathname);
    if (!want || q.get('state') !== want) return { error: 'Die Anmeldung konnte nicht zugeordnet werden. Bitte noch einmal starten.' };
    if (q.get('error')) return { error: q.get('error') === 'access_denied' ? 'Google hat den Zugriff nicht freigegeben. Entweder hast du abgebrochen, oder deine Adresse fehlt unter „Testnutzer“.' : 'Google meldet: ' + q.get('error') };
    keep(q);
    const got = (q.get('scope') || '').split(' '), miss = SCOPES.filter(s => !got.includes(s));
    return { ok: true, missing: miss.length };
  }
  const token = () => (+loc.get('exp') > Date.now() ? loc.get('tok') : null);
  const logout = () => { loc.set('tok', null); loc.set('exp', null); };

  async function call(path, body) {
    const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    if (r.ok) return r.json();
    let m = ''; try { m = (await r.json()).error.message; } catch { /* kein JSON */ }
    if (r.status === 401) logout();
    const e = new Error(m || 'Fehler ' + r.status); e.status = r.status; throw e;
  }
  async function pages(field, get) { const out = []; let t = ''; for (let i = 0; i < 40; i++) { const j = await get(t); out.push(...(j[field] || [])); t = j.nextPageToken; if (!t) break; } return out; }
  const list = (type, filter, size, op = '') => pages('dataPoints', t => call(`${type}/dataPoints${op}?` + new URLSearchParams({ filter, pageSize: size, ...(t ? { pageToken: t } : {}) })));
  const civil = k => { const [year, month, day] = k.split('-').map(Number); return { date: { year, month, day } }; };
  const daily = (type, from, to, size) => pages('rollupDataPoints', t => call(type + '/dataPoints:dailyRollUp', { range: { start: civil(from), end: civil(to) }, windowSizeDays: 1, pageSize: size, ...(t ? { pageToken: t } : {}) }));
  const roll = (type, days, win) => { const end = new Date(), start = new Date(end); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - days + 1); return pages('rollupDataPoints', t => call(type + '/dataPoints:rollUp', { range: { startTime: start.toISOString(), endTime: end.toISOString() }, windowSize: win, pageSize: 10000, ...(t ? { pageToken: t } : {}) })); };

  /* Puls: Google fasst ihn zusammen (rollUp). Fehlen dort die letzten Stunden, holen wir die Einzelwerte und fassen selbst zusammen. */
  const hrRoll = (start, end, win) => pages('rollupDataPoints', t => call('heart-rate/dataPoints:rollUp', { range: { startTime: new Date(start).toISOString(), endTime: new Date(end).toISOString() }, windowSize: win, pageSize: 10000, ...(t ? { pageToken: t } : {}) })).then(C.fromHr);
  const hrRaw = async (start, end, win, info = {}) => {   // erst alle Quellen einzeln, dann die von Google abgeglichene Reihe
    const f = `heart_rate.sample_time.physical_time >= "${new Date(start).toISOString()}" AND heart_rate.sample_time.physical_time < "${new Date(end).toISOString()}"`; let err = null;
    for (const [k, op] of [['einzeln', ''], ['abgeglichen', ':reconcile']]) try { const p = await list('heart-rate', f, 10000, op); info[k] = (info[k] || 0) + p.length; const r = C.fromHrRaw(p, win); if (r.length) return r; } catch (e) { err = e; if (e.status === 401 || e.status === 429) throw e; }
    if (err) throw err; return [];
  };
  /* have: schon gespeicherte Werte. Sucht in gestern und heute alle Lücken und füllt sie, auch solche mitten am Tag. */
  async function hrAll(x, have) {
    const end = Date.now(), o = C.toLocal(end) - end, day = n => { const d = new Date(end); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return +d; }, w = 5 * C.MIN, info = x.hrInfo = { zusammen: 0, einzeln: 0, abgeglichen: 0 };
    const [a, b] = await Promise.allSettled([hrRoll(day(1), end, '300s'), hrRoll(day(12), day(1), '300s')]); let bad = [a, b].find(r => r.status === 'rejected'), hr = [b, a].flatMap(r => r.status === 'fulfilled' ? r.value : []);
    if (a.status === 'fulfilled') { info.zusammen = a.value.length; info.bis = a.value.length ? a.value[a.value.length - 1][0] + w : null; }
    if (bad && [401, 429].includes(bad.reason.status)) { if (hr.length) x.hr = hr; throw bad.reason; }
    for (const [s, e] of C.hrGaps(C.joinHr(have || [], hr), day(1) + o, end + o, 30 * C.MIN).slice(-12)) try { hr = C.joinHr(hr, (await hrRaw(s - o, e - o, w, info)).filter(p => p[0] >= s && p[0] < e)); } catch (z) { bad = bad || { reason: z }; break; }
    if (hr.length) x.hr = hr; if (bad) throw bad.reason;   // Daten sind schon übernommen, der Fehler wird nur gemeldet
  }
  let rawAt = 0;

  /* Nur das Neueste: Puls je Minute der letzten drei Stunden und die Schritte von heute */
  async function live() {
    const end = new Date(), z = +end, st = z - 3 * 3600000, today = C.dkey(C.toLocal(+end)), days = {};
    const raw = +end - rawAt > 5 * C.MIN; if (raw) rawAt = +end;   // Einzelwerte sind viele, darum höchstens alle fünf Minuten
    const [hr] = await Promise.all([(async () => { const a = await hrRoll(st, z, '60s'), o = C.toLocal(z) - z, l = a.length ? a[a.length - 1][0] + C.MIN : st + o; if (!raw || z + o - l < 30 * C.MIN) return a; try { return a.concat((await hrRaw(l - o, z, C.MIN)).filter(p => p[0] >= l)); } catch { return a; } })(), daily('steps', today, C.addDays(today, 1), 90).then(p => C.fromRoll('steps', p, days)).catch(() => {})]);
    return { hr, days };
  }

  /* Pulswerte eines Trainings, alle 15 Sekunden einer. Zeiten in Ortszeit wie überall in der App. */
  async function span(s, e) { const o = C.toLocal(Date.now()) - Date.now(); return C.fromHr(await pages('rollupDataPoints', t => call('heart-rate/dataPoints:rollUp', { range: { startTime: new Date(s - o).toISOString(), endTime: new Date(e - o).toISOString() }, windowSize: '15s', pageSize: 10000, ...(t ? { pageToken: t } : {}) }))); }
  /* Bildschirm während des Trainings anlassen */
  let lock = null; async function awake(want) { if (nat) return tell('wach', { on: want }); try { if (want && !lock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; } else if (!want && lock) await lock.release(); } catch { /* nicht erlaubt */ } }

  /* Holt alles. Fällt ein Datentyp aus, kommen die übrigen trotzdem an. */
  async function sync(days, have) {
    const today = C.dkey(C.toLocal(Date.now())), from = C.addDays(today, 1 - days), to = C.addDays(today, 1), two = C.addDays(today, -13), f2 = from > two ? from : two;
    const x = { days: {} }, snake = t => t.replace(/-/g, '_');
    const jobs = [
      ['Schlaf', () => list('sleep', `sleep.interval.civil_end_time >= "${from}"`, 25, ':reconcile').then(p => { x.nights = C.fromSleep(p); })],
      ['Pulsverlauf', () => hrAll(x, have)],
      ['Schritte pro Stunde', () => roll('steps', 8, '3600s').then(p => { x.sh = C.fromStepsH(p); })],
      ['Schritte', () => daily('steps', from, to, 90).then(p => C.fromRoll('steps', p, x.days))],
      ['Strecke', () => daily('distance', from, to, 90).then(p => C.fromRoll('distance', p, x.days))],
      ['Aktive Minuten', () => daily('active-zone-minutes', from, to, 90).then(p => C.fromRoll('active-zone-minutes', p, x.days))],
      ['Trainings', () => list('exercise', `exercise.interval.civil_start_time >= "${from}"`, 25, ':reconcile').then(p => { x.work = C.fromExercise(p); x.from = from; })],
      ['Kalorien', () => daily('total-calories', f2, to, 14).then(p => C.fromRoll('total-calories', p, x.days))],
      ['Gewicht', async () => { const q = t => list(t, `${snake(t)}.sample_time.civil_time >= "${from}"`, 1000); const [w, f] = await Promise.all([q('weight'), q('body-fat').catch(() => [])]); x.weight = C.fromWeight(w, f); }],
      ...[['Ruhepuls', 'daily-resting-heart-rate'], ['Herzfrequenzvariabilität', 'daily-heart-rate-variability'], ['Sauerstoff', 'daily-oxygen-saturation'], ['Atemfrequenz', 'daily-respiratory-rate'], ['Hauttemperatur', 'daily-sleep-temperature-derivations']]
        .map(([n, t]) => [n, () => list(t, `${snake(t)}.date >= "${from}"`, 100).then(p => C.fromDaily(t, p, x.days))])];
    // Nicht jedes Konto hat diese Werte, darum ohne Fehlermeldung
    const extra = Promise.allSettled([list('daily-heart-rate-zones', `daily_heart_rate_zones.date >= "${f2}"`, 100).then(p => { x.zones = C.fromZones(p); }), list('daily-vo2-max', `daily_vo2_max.date >= "${from}"`, 100).then(p => C.fromDaily('daily-vo2-max', p, x.days))]);
    const res = await Promise.allSettled(jobs.map(j => j[1]()));
    await extra;
    const failed = res.map((r, i) => r.status === 'rejected' ? { name: jobs[i][0], msg: r.reason.message, status: r.reason.status } : null).filter(Boolean);
    return { data: x, failed, total: jobs.length };
  }

  /* ---------- Bluetooth ---------- */
  const bt = () => !!nat || !!navigator.bluetooth;
  /* Bluetooth über Android: kind ist 'hr' oder 'scale' */
  const natBt = (kind, onData, onEnd, onWait) => new Promise((ok, no) => {
    let up = false; const stop = () => { delete on[kind]; tell(kind, { on: false }); };
    on[kind] = m => { if (m.wait) { if (onWait) onWait(); } else if (m.data) { onData(m); if (!up) { up = true; ok(stop); } } else if (m.up) { up = true; ok(stop); } else if (m.end) { delete on[kind]; if (up) onEnd(m.end); else no(new Error(m.end)); } };
    tell(kind, { on: true });
  });
  async function scale(onReading, onState) {
    if (nat) { let done = false, stop = null; const s = await natBt('scale', m => { if (done) return; const r = C.parseScale(m.svc, new DataView(Uint8Array.from(m.data.match(/../g), x => parseInt(x, 16)).buffer)); if (r && !r.gone) { onReading(r); if (r.stable) { done = true; if (stop) stop(); } } }, onState); stop = s; if (done) s(); else onState('Suche läuft. Stell dich barfuß auf die Waage.'); return s; }
    const pairs = [[0x181B, 0x2A9C], [0x181D, 0x2A9D]];
    const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [0x181B] }, { services: [0x181D] }, { namePrefix: 'MIBFS' }, { namePrefix: 'MIBCS' }, { namePrefix: 'MI_SCALE' }, { namePrefix: 'MI SCALE' }], optionalServices: [0x181B, 0x181D] });
    const abort = new AbortController(); let done = false;
    const stop = () => { if (done) return; done = true; abort.abort(); try { dev.gatt.disconnect(); } catch { /* schon getrennt */ } };
    const feed = (svc, dv) => { const r = C.parseScale(svc, dv); if (r && !r.gone && !done) { onReading(r); if (r.stable) stop(); } };
    let ways = 0, last = null;
    if (dev.watchAdvertisements) { dev.addEventListener('advertisementreceived', e => e.serviceData.forEach((dv, u) => feed(parseInt(u.slice(4, 8), 16), dv))); try { await dev.watchAdvertisements({ signal: abort.signal }); ways++; } catch (e) { last = e; } }
    try {
      const g = await dev.gatt.connect();
      for (const [s, c] of pairs) try { const ch = await (await g.getPrimaryService(s)).getCharacteristic(c); ch.addEventListener('characteristicvaluechanged', e => feed(s, e.target.value)); await ch.startNotifications(); ways++; } catch (e) { last = e; }
    } catch (e) { last = e; }
    if (!ways) { stop(); throw last || new Error('Keine Messwerte lesbar.'); }
    onState('Verbunden. Stell dich barfuß auf die Waage.'); setTimeout(() => { if (!done) { stop(); onState('Keine Messung empfangen. Dieses Modell sendet vielleicht anders, dann nimm den Weg über Health Connect.'); } }, 60000);
    return stop;
  }
  async function pulse(onBpm, onEnd, onWait) {
    if (nat) return natBt('hr', m => onBpm(+m.data), onEnd, onWait);
    const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] });
    dev.addEventListener('gattserverdisconnected', onEnd);
    const ch = await (await (await dev.gatt.connect()).getPrimaryService('heart_rate')).getCharacteristic('heart_rate_measurement');
    ch.addEventListener('characteristicvaluechanged', e => { const v = e.target.value; onBpm(v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1)); });
    await ch.startNotifications(); return () => dev.gatt.disconnect();
  }
  window.Sources = { glas, glasState, PKG, mail, tryAndroid, android, SCOPES, nat, back, save, fetchChrome, takeChrome, login, silent, live, span, awake, handleReturn, token, logout, redirect, sync, bt, scale, pulse };
})();
