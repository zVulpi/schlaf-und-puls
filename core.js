/* Auswertung und Datenumwandlung. Kein DOM, damit alles mit Node testbar ist.
   Zeiten heißen hier "lokal": Millisekunden, deren UTC-Felder die Ortszeit zeigen. */
(function (root) {
  'use strict';
  const MIN = 60000, DAY = 86400000;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const num = v => (v === null || v === undefined || v === '' || !isFinite(+v)) ? null : +v;
  const sum = a => a.reduce((x, y) => x + y, 0);
  const avg = a => a.length ? sum(a) / a.length : null;
  const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const sd = a => { if (a.length < 2) return null; const m = avg(a); return Math.sqrt(sum(a.map(x => (x - m) ** 2)) / (a.length - 1)); };
  const have = a => a.filter(x => x !== null && x !== undefined);
  const pad = n => String(n).padStart(2, '0');

  const toLocal = ms => ms - new Date(ms).getTimezoneOffset() * MIN;
  const dkey = local => { const d = new Date(local); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const dms = key => Date.parse(key + 'T00:00:00Z');
  const addDays = (key, n) => dkey(dms(key) + n * DAY);
  const wday = key => new Date(dms(key)).getUTCDay();
  const clock = min => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  const parseClock = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const dur = min => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h} Std${m ? ` ${m} Min` : ''}` : `${m} Min`; };

  /* ---------- Fragen des Check-ins ----------
     p: abends/morgens, o: Antworten, c: welche Antworten als Faktor verglichen werden, x: Zusatzfeld */
  const QS = [
    { k: 'wake', p: 'abend', q: 'Wann musst du morgen aufstehen?', type: 'time', always: 1 },
    { k: 'stress', p: 'abend', q: 'Wie stressig war dein Tag?', o: ['Ruhig', 'Normal', 'Stressig'], c: [[[2], 'Stressiger Tag']] },
    { k: 'gedanken', p: 'abend', q: 'Beschäftigt dich gerade etwas?', o: ['Nein', 'Ein bisschen', 'Ja, sehr'], c: [[[2], 'Kopf war voll']], x: 'note' },
    { k: 'trinken', p: 'abend', q: 'Hast du heute genug getrunken?', o: ['Zu wenig', 'Genug', 'Sehr viel'], c: [[[0], 'Zu wenig getrunken']] },
    { k: 'essen', p: 'abend', q: 'Hast du heute genug gegessen?', o: ['Zu wenig', 'Genau richtig', 'Zu viel'], c: [[[0], 'Zu wenig gegessen'], [[2], 'Zu viel gegessen']] },
    { k: 'spaetessen', p: 'abend', q: 'Wann war deine letzte große Mahlzeit?', o: ['Vor 19 Uhr', '19 bis 21 Uhr', 'Nach 21 Uhr'], c: [[[2], 'Nach 21 Uhr gegessen']] },
    { k: 'koffein', p: 'abend', q: 'Wann hattest du zuletzt Koffein?', o: ['Gar nicht', 'Vor 14 Uhr', 'Nach 14 Uhr'], c: [[[2], 'Koffein nach 14 Uhr']] },
    { k: 'alkohol', p: 'abend', q: 'Hast du Alkohol getrunken?', o: ['Nein', 'Ein Glas', 'Mehr'], c: [[[1, 2], 'Alkohol']] },
    { k: 'sport', p: 'abend', q: 'Hast du Sport gemacht?', o: ['Nein', 'Tagsüber', 'Am Abend'], c: [[[1], 'Sport am Tag'], [[2], 'Sport am Abend']] },
    { k: 'nickerchen', p: 'abend', q: 'Hast du tagsüber geschlafen?', o: ['Nein', 'Ja'], c: [[[1], 'Nickerchen']] },
    { k: 'feel', p: 'morgen', q: 'Wie erholt fühlst du dich?', o: ['Gar nicht', 'Wenig', 'Geht so', 'Gut', 'Sehr gut'], always: 1 },
    { k: 'temp', p: 'morgen', q: 'Wie war die Temperatur im Zimmer?', o: ['Zu kalt', 'Angenehm', 'Zu warm'], c: [[[0], 'Zimmer zu kalt'], [[2], 'Zimmer zu warm']], x: 'grad' },
    { k: 'luft', p: 'morgen', q: 'Wie war die Luft im Zimmer?', o: ['Frisch', 'Stickig', 'Trocken'], c: [[[1], 'Stickige Luft'], [[2], 'Trockene Luft']] },
    { k: 'ruhe', p: 'morgen', q: 'War es dunkel und ruhig genug?', o: ['Ja', 'Zu hell', 'Zu laut'], c: [[[1], 'Zimmer zu hell'], [[2], 'Zimmer zu laut']] },
    { k: 'bildschirm', p: 'morgen', q: 'Warst du im Bett noch am Handy oder Fernseher?', o: ['Nein', 'Kurz', 'Länger'], c: [[[2], 'Lange am Bildschirm im Bett']] },
    { k: 'wecker', p: 'morgen', q: 'Wie bist du aufgewacht?', o: ['Von selbst', 'Durch den Wecker', 'Geweckt worden'], c: [[[1], 'Vom Wecker geweckt']] },
    { k: 'krank', p: 'morgen', q: 'Fühlst du dich krank?', o: ['Nein', 'Etwas', 'Ja'], c: [[[1, 2], 'Krank gefühlt']] }];

  const empty = () => ({ v: 1, demo: false, last: null, nights: [], days: {}, hr: [], sh: [], weight: [], work: [], ans: {}, notes: {}, goals: { sleep: 480, steps: 8000, wake: '07:00', kg: null, cm: null, age: null } });

  /* ---------- Kennzahlen einer Nacht ---------- */
  const stageMin = n => { const o = { W: 0, R: 0, L: 0, D: 0 }; n.st.forEach(s => { o[s[0]] += s[2]; }); return o; };
  const hasStages = n => !n.classic && n.st.some(s => s[0] === 'D' || s[0] === 'R');
  const rel = (n, t) => (t - dms(n.d)) / MIN;              // Minuten relativ zu Mitternacht des Aufwachtags
  const mid = n => (rel(n, n.s) + rel(n, n.e)) / 2;
  const eff = n => n.asleep / Math.max(1, (n.e - n.s) / MIN);

  function nightHr(S, n) {
    const p = S.hr.filter(h => h[0] >= n.s && h[0] < n.e);
    if (p.length < 12) return null;
    const sm = p.map((_, i) => avg(p.slice(Math.max(0, i - 2), i + 3).map(x => x[1])));
    let k = 0; sm.forEach((v, i) => { if (v < sm[k]) k = i; });
    return { avg: avg(p.map(x => x[1])), low: Math.min(...p.map(x => x[2] ?? x[1])), at: p[k][0], pos: (p[k][0] - n.s) / (n.e - n.s), pts: p };
  }

  /* Puls einer Nacht im Detail: Mittel je Phase und Vergleich mit den Nächten davor */
  function pulseNight(S, n) {
    const h = nightHr(S, n); if (!h) return null;
    const by = { D: [], R: [], L: [], W: [] };
    h.pts.forEach(p => { const m = (p[0] - n.s) / MIN + 2.5, s = n.st.find(x => m >= x[1] && m < x[1] + x[2]); if (s) by[s[0]].push(p[1]); });
    const o = S.nights.filter(x => !x.nap && x.d < n.d).slice(-13).map(x => nightHr(S, x)).filter(Boolean).map(x => x.avg), usual = o.length >= 3 ? med(o) : null, d = usual === null ? null : Math.round(h.avg - usual);
    const text = [d === null ? 'Ab drei weiteren Nächten vergleicht die App mit deinem üblichen Wert.' : Math.abs(d) < 3 ? 'Dein Nachtpuls lag so hoch wie sonst.' : d > 0 ? `Dein Nachtpuls lag ${d} Schläge höher als sonst. Häufige Gründe sind spätes Essen, Alkohol, Stress, Wärme oder hartes Training.` : `Dein Nachtpuls lag ${-d} Schläge niedriger als sonst. Das spricht meist für gute Erholung.`,
      h.pos < 0.35 ? 'Der Tiefpunkt kam früh, dein Körper ist schnell zur Ruhe gekommen.' : h.pos > 0.75 ? 'Der Tiefpunkt kam erst gegen Ende. Dein Körper hat lange gebraucht, um herunterzufahren.' : 'Der Tiefpunkt lag in der Mitte der Nacht, das ist ein ruhiger Verlauf.'];
    return { ...h, by: Object.fromEntries(Object.entries(by).filter(e => e[1].length).map(([k, v]) => [k, avg(v)])), usual, delta: d, text };
  }

  /* ---------- Training: Pulszonen nach Karvonen, dieselben Grenzen wie bei Fitbit ----------
     Anteil der Spanne zwischen Ruhepuls und Maximalpuls. Maximalpuls geschätzt mit 208 − 0,7 × Alter. */
  const ZONES = [['Leicht', 'L', 0], ['Moderat', 'R', 0.4], ['Intensiv', 'D', 0.6], ['Spitze', 'W', 0.85]], WORK = ['Laufen', 'Gehen', 'Radfahren', 'Krafttraining', 'Ballsport', 'Anderes'];
  function zones(S) {
    const k = Object.keys(S.days).filter(d => num(S.days[d].rhr) !== null).sort().slice(-7), rhr = k.length ? med(k.map(d => S.days[d].rhr)) : 60, max = Math.round(208 - 0.7 * (S.goals.age || 30)), lo = ZONES.map(z => Math.round(rhr + z[2] * (max - rhr)));
    return { rhr, max, lo, of: v => v >= lo[3] ? 3 : v >= lo[2] ? 2 : v >= lo[1] ? 1 : 0 };
  }
  /* Farbige Abschnitte und Zeit je Zone. Lücken über 90 Sekunden zählen nicht. */
  function workout(S, w) {
    const Z = zones(S), P = w.pts, seg = [], z = ZONES.map(() => ({ ms: 0, x: 0 })); let ms = 0, x = 0;
    P.forEach((p, i) => {
      const q = P[i + 1], end = q ? q[0] : Math.min(w.e, p[0] + 60000), d = end - p[0]; if (d <= 0 || d > 90000) return;
      const k = Z.of(p[1]), l = seg[seg.length - 1]; z[k].ms += d; z[k].x += d * p[1]; ms += d; x += d * p[1];
      if (l && l[2] === k && l[1] === p[0]) l[1] = end; else seg.push([p[0], end, k]);
    });
    const half = P.length > 20 ? [P.slice(0, P.length >> 1), P.slice(P.length >> 1)].map(h => avg(h.map(p => p[1]))) : null;
    return { Z, seg, ms, cover: clamp(ms / Math.max(1, w.e - w.s)), avg: ms ? x / ms : null, top: P.length ? Math.max(...P.map(p => p[1])) : null, zones: z.map(o => ({ min: o.ms / MIN, avg: o.ms ? o.x / o.ms : null })), azm: Math.round(z[1].ms / MIN + 2 * (z[2].ms + z[3].ms) / MIN), drift: half ? Math.round(half[1] - half[0]) : null };
  }
  function workText(S, w, r) {
    if (!r.ms) return ['Noch keine Pulswerte. Sie kommen nach, sobald dein Band mit Google Health synchronisiert hat.'];
    const o = [], k = r.zones.reduce((b, q, i) => q.min > r.zones[b].min ? i : b, 0);
    o.push(['Ein lockeres Training, gut zur Erholung.', 'Du warst meist im moderaten Bereich. Das stärkt die Grundlagenausdauer.', 'Du warst meist im intensiven Bereich. Das verbessert deine Fitness, braucht aber danach Erholung.', 'Du warst meist nah an deiner Grenze. Plane danach mindestens einen ruhigen Tag ein.'][k]);
    if (r.drift !== null && r.drift >= 8) o.push(`In der zweiten Hälfte lag dein Puls ${r.drift} Schläge höher. Bei gleichem Tempo spricht das für Ermüdung, Wärme oder zu wenig Trinken.`);
    const b = S.work.filter(q => q.id !== w.id && q.type === w.type && q.s < w.s).slice(-5).map(q => workout(S, q)).filter(q => q.cover > 0.5).map(q => q.avg); if (b.length >= 2 && Math.abs(r.avg - avg(b)) >= 4) o.push(`Dein Schnitt lag ${Math.round(Math.abs(r.avg - avg(b)))} Schläge ${r.avg > avg(b) ? 'höher' : 'niedriger'} als bei deinen letzten Einheiten dieser Art.`);
    const h = new Date(w.e).getUTCHours(); if ((h >= 21 || h < 4) && r.zones[2].min + r.zones[3].min >= 10) o.push('Intensives Training so spät kann das Einschlafen verzögern.');
    return o;
  }
  /* Nachgelieferte Werte einfügen, wo live nichts gemessen wurde */
  const fillPts = (a, b, s, e) => [...a, ...b.filter(p => p[0] >= s && p[0] <= e && !a.some(q => Math.abs(q[0] - p[0]) < 20000)).map(p => [p[0], p[1]])].sort((p, q) => p[0] - q[0]);

  const prior = (S, n, k) => S.nights.filter(x => !x.nap && x.d < n.d && dms(n.d) - dms(x.d) <= k * DAY);

  /* ---------- Innere Uhr ----------
     Geschätzt wird die Mitte deiner "inneren Nacht". Jede Nacht zieht sie nur ein Viertel des Abstands mit,
     höchstens 60 Min nach vorn oder 90 Min nach hinten. Eine einzelne Ausnahme verstellt sie also kaum. */
  const PULL = 0.25, follow = (phi, m) => phi + clamp(PULL * (m - phi), -60, 90);
  function rhythm(S) {
    const N = S.nights.filter(n => !n.nap), H = []; if (!N.length) return H;
    let phi = med(N.slice(0, 5).map(mid));
    N.forEach((n, i) => {
      const L = med(N.slice(Math.max(0, i - 27), i + 1).map(x => (x.e - x.s) / MIN)), a = phi - L / 2, z = phi + L / 2, b = rel(n, n.s), w = rel(n, n.e), on = b - a, off = w - z;
      H.push({ d: n.d, phi, L, a, z, b, w, on, off, cover: clamp((Math.min(w, z) - Math.max(b, a)) / L), ok: Math.abs(on) <= 60 && Math.abs(off) <= 60, q: 1 - clamp((Math.max(Math.abs(on), Math.abs(off)) - 30) / 120) });
      phi = follow(phi, mid(n));
    });
    H.next = phi; return H;
  }
  function calib(S) {      // Stand der Kalibrierung und Dauer bis zur Wunschzeit
    const H = rhythm(S); if (H.length < 4) return { ready: false, have: H.length };
    const l7 = H.slice(-7), last = H[H.length - 1], ok = l7.filter(h => h.ok).length, wake = parseClock(S.goals.wake) ?? 420, goal = wake - S.goals.sleep / 2;
    let phi = H.next, m = phi, days = 0; while (Math.abs(phi - goal) > 20 && days < 60) { days++; m += clamp(goal - m, -30, 30); phi = follow(phi, m); }
    return { ready: true, H, last, ok, of: l7.length, pct: Math.round(avg(l7.map(h => h.q)) * 100), set: l7.length >= 7 && ok >= 6 && last.ok, a: H.next - last.L / 2, z: H.next + last.L / 2, days, diff: goal - H.next };
  }

  /* ---------- Schlafzyklen: jeder endet mit einem REM-Abschnitt.
     Der erste REM-Abschnitt fällt oft aus. Dann trennt der Beginn des nächsten Tiefschlafblocks zwei Zyklen. ---------- */
  function cycles(n) {
    if (!hasStages(n)) return [];
    const rem = []; n.st.filter(s => s[0] === 'R').forEach(s => { const l = rem[rem.length - 1]; if (l && s[1] - l[1] < 20) l[1] = s[1] + s[2]; else rem.push([s[1], s[1] + s[2]]); });
    const f = n.st.find(s => s[0] !== 'W'), out = []; let a = f ? f[1] : 0;
    rem.forEach(([x, z]) => { if (x - a < 15 && out.length) out[out.length - 1][1] = z; else out.push([a, z]); a = z; });
    const deep = []; n.st.filter(s => s[0] === 'D').forEach(s => { const l = deep[deep.length - 1]; if (l && s[1] - l[1] < 12) l[1] = s[1] + s[2]; else deep.push([s[1], s[1] + s[2]]); });
    const cut = out.flatMap(([x, z]) => { const r = []; let b = x; if (z - x > 120) deep.filter(q => q[0] > x && q[0] < z).forEach(q => { if (q[0] - b >= 50 && z - q[0] >= 40) { r.push([b, q[0]]); b = q[0]; } }); r.push([b, z]); return r; });
    return cut.map(c => ({ a: c[0], z: c[1], len: c[1] - c[0] }));
  }

  /* ---------- Sleep Score, 0 bis 100 ---------- */
  function score(S, n, H) {
    const g = S.goals.sleep, parts = [], D = S.days[n.d] || {}, e = eff(n), add = (k, name, max, r, note) => parts.push({ k, name, max, r, note });
    add('dur', 'Dauer', 30, clamp((n.asleep / g - 0.6) / 0.4), `${dur(n.asleep)} von ${dur(g)} Ziel`);
    if (hasStages(n)) { const m = stageMin(n), t = m.R + m.L + m.D; add('phase', 'Tief und REM', 20, (clamp(m.D / t / 0.15) + clamp(m.R / t / 0.2)) / 2, `Tief ${Math.round(m.D / t * 100)} %, REM ${Math.round(m.R / t * 100)} %. Volle Punkte ab 15 und 20 %`); }
    const h = (H || rhythm(S)).find(x => x.d === n.d);
    if (h && prior(S, n, 14).length >= 3) add('rhy', 'Innere Uhr', 20, h.q, h.ok ? 'Passend zu deiner inneren Nacht' : `Innere Nacht ${clock(h.a)} bis ${clock(h.z)}, geschlafen ${clock(h.b)} bis ${clock(h.w)}`);
    add('cont', 'Durchschlafen', 15, clamp((e - 0.7) / 0.2), `${Math.round(e * 100)} % der Zeit geschlafen, ${dur(n.awake)} wach`);
    const br = base(S, n, 'rhr'), bv = base(S, n, 'hrv'), q = [], t = [];
    if (br && D.rhr) { q.push(1 - clamp((D.rhr - br - 1) / 7)); t.push(`Ruhepuls ${Math.round(D.rhr)}, sonst ${Math.round(br)}`); }
    if (bv && D.hrv) { q.push(clamp((D.hrv / bv - 0.6) / 0.35)); t.push(`Variabilität ${Math.round(D.hrv)} ms, sonst ${Math.round(bv)}`); }
    if (q.length) add('rec', 'Erholung', 15, avg(q), t.join('. '));
    const max = sum(parts.map(x => x.max)), total = Math.round(sum(parts.map(x => x.max * x.r)) / max * 100);
    return { total, parts, word: total >= 88 ? 'Sehr gut' : total >= 72 ? 'Gut' : total >= 55 ? 'Mittel' : 'Schwach', full: max === 100 };
  }

  function headline(S, n) {
    const s = score(S, n), t = s.total;
    const a = t >= 88 ? 'Starke Nacht' : t >= 72 ? 'Gute Nacht' : t >= 55 ? 'Durchwachsene Nacht' : 'Schwache Nacht';
    const w = [...s.parts].sort((x, y) => x.r - y.r)[0];
    if (w.r >= 0.85) return a + ', rundum erholsam';
    const why = { dur: 'zu kurz', cont: 'oft wach', phase: 'wenig Tief- oder REM-Schlaf', rhy: 'gegen deine innere Uhr', rec: 'wenig erholt' }[w.k];
    return `${a}${t >= 72 ? ', nur' : ','} ${why}`;
  }

  /* ---------- Vergleich mit dem eigenen Normalwert ---------- */
  function base(S, n, f, k = 28) { const v = have(prior(S, n, k).map(x => S.days[x.d] ? num(S.days[x.d][f]) : null)); return v.length >= 5 ? med(v) : null; }

  /* ---------- Befunde ---------- */
  function findings(S, n) {
    const out = [], add = (p, tone, title, why, todo) => out.push({ p, tone, title, why, todo });
    const G = S.goals, P = prior(S, n, 28), last7 = [...prior(S, n, 6), n], last14 = [...prior(S, n, 13), n], D = S.days[n.d] || {};
    const m = stageMin(n), h = nightHr(S, n);

    const b = { rhr: base(S, n, 'rhr'), hrv: base(S, n, 'hrv') }, signs = [];
    if (b.rhr && D.rhr && D.rhr >= b.rhr + 5) signs.push(`Ruhepuls ${Math.round(D.rhr)} statt sonst ${Math.round(b.rhr)}`);
    if (b.hrv && D.hrv && D.hrv <= b.hrv * 0.8) signs.push(`Herzfrequenzvariabilität ${Math.round(D.hrv)} statt ${Math.round(b.hrv)} ms`);
    if (num(D.temp) !== null && D.temp >= 0.5) signs.push(`Hauttemperatur ${D.temp.toFixed(1).replace('.', ',')} °C über normal`);
    if (signs.length >= 2) add(95, 'alert', 'Dein Körper arbeitet gerade gegen etwas an', signs.join(', ') + '. Das passt zu beginnendem Infekt, Alkohol, hartem Training oder Stress.', 'Heute nur leicht bewegen, viel trinken und eine Stunde früher ins Bett. Fühlst du dich krank, zählt das mehr als jeder Messwert.');
    else if (signs.length === 1) add(45, 'warn', 'Ein Erholungswert weicht ab', signs[0] + '.', 'Ein einzelner Ausreißer ist normal. Bleibt er drei Tage, plane einen Ruhetag ein.');

    if (num(D.spo2) !== null && D.spo2 < 92) add(92, 'alert', `Niedriger Sauerstoffwert: ${D.spo2.toFixed(0)} %`, 'Üblich sind nachts etwa 95 bis 100 %. Ein lockeres Band oder Druck auf den Arm verfälscht den Wert oft.', 'Band fester tragen und beobachten. Bleibt der Wert mehrere Nächte so oder schnarchst du mit Atemaussetzern, lass es ärztlich abklären.');

    const a7 = avg(last7.map(x => x.asleep));
    if (last7.length >= 4 && a7 < G.sleep - 30) add(85, 'warn', `Dir fehlen im Schnitt ${dur(G.sleep - a7)} pro Nacht`, `In den letzten ${last7.length} erfassten Nächten waren es ${dur(a7)}, dein Ziel ist ${dur(G.sleep)}.`, 'Geh eine Woche lang jeden Abend 20 bis 30 Minuten früher ins Bett, statt am Wochenende alles nachzuholen.');
    else if (n.asleep < G.sleep - 45) add(65, 'warn', `Diese Nacht war ${dur(G.sleep - n.asleep)} zu kurz`, `Geschlafen hast du ${dur(n.asleep)}.`, 'Eine kurze Nacht steckst du weg. Leg dich heute 30 bis 45 Minuten früher hin.');

    const H = rhythm(S), hi = H.findIndex(x => x.d === n.d), c = H[hi];
    if (c && hi >= 4 && !c.ok) {
      const run = H.slice(Math.max(0, hi - 2), hi + 1), moved = run.length === 3 && (run.every(x => x.on > 45) || run.every(x => x.on < -45));
      if (c.on > 45 && c.off < -30) add(82, 'warn', 'Spät ins Bett, zu früh raus', `Deine innere Nacht lief noch von ${clock(c.a)} bis ${clock(c.z)}. Geschlafen hast du von ${clock(c.b)} bis ${clock(c.w)} und damit nur ${Math.round(c.cover * 100)} % davon genutzt.`, 'Deine innere Uhr hat sich dadurch kaum verschoben. Geh heute zur gewohnten Zeit ins Bett und schlaf morgen höchstens eine Stunde länger.');
      else if (moved) add(80, 'warn', 'Neue Schlafzeit, noch nicht eingependelt', `Du schläfst seit drei Nächten deutlich ${c.on > 0 ? 'später' : 'früher'} als deine innere Uhr. Sie zieht nur langsam nach.`, 'Bleib jede Nacht bei derselben Zeit, auch am Wochenende. Morgens Tageslicht beschleunigt die Umstellung.');
      else add(66, 'warn', 'Diese Nacht lag neben deinem Takt', `Deine innere Nacht: ${clock(c.a)} bis ${clock(c.z)}. Geschlafen: ${clock(c.b)} bis ${clock(c.w)}.`, 'Eine Ausnahme verstellt die innere Uhr kaum. Kehr heute zur gewohnten Zeit zurück.');
    }
    const A = S.ans[n.d] || {}, F = factors(S), cost = k => { const x = F.find(x => x.k === k && x.name && x.top.some(t => !t.good)); return x && x.top.find(t => !t.good); };
    [['temp', 2, 'Dein Zimmer war zu warm', 'Lüfte vor dem Schlafen kräftig und ziele auf 16 bis 19 °C.'], ['temp', 0, 'Dein Zimmer war zu kalt', 'Eine wärmere Decke hilft mehr als eine warme Heizung.'], ['luft', 1, 'Die Luft war stickig', 'Lüfte zehn Minuten vor dem Schlafen, wenn möglich bleibt das Fenster gekippt.'], ['luft', 2, 'Die Luft war trocken', 'Angenehm sind etwa 40 bis 60 % Luftfeuchte. Heizung herunterdrehen hilft oft schon.'], ['ruhe', 1, 'Es war zu hell', 'Eine Schlafmaske ist die schnellste Lösung.'], ['ruhe', 2, 'Es war zu laut', 'Probiere Ohrstöpsel oder ein gleichmäßiges Rauschen.'], ['trinken', 0, 'Du hattest zu wenig getrunken', 'Verteile das Trinken über den Tag, damit du abends nichts nachholen musst.'], ['gedanken', 2, 'Dein Kopf war voll', 'Schreib eine Stunde vor dem Schlafen auf, was dich beschäftigt und was du morgen als Erstes tust.'], ['stress', 2, 'Der Tag davor war stressig', 'Plane zwischen Arbeit und Bett eine Stunde ohne Aufgaben ein.'], ['koffein', 2, 'Koffein nach 14 Uhr', 'Koffein wirkt viele Stunden nach. Verschiebe die letzte Tasse auf den Vormittag.'], ['alkohol', 1, 'Alkohol am Abend', 'Alkohol macht müde, stört aber oft die zweite Nachthälfte.'], ['alkohol', 2, 'Alkohol am Abend', 'Alkohol macht müde, stört aber oft die zweite Nachthälfte.']]
      .forEach(([k, v, t, todo]) => { if (A[k] !== v) return; const x = cost(k); add(x ? 74 : 44, 'warn', t, x ? `Nach solchen Tagen im Schnitt bei dir: ${x.label} ${effText(x)}.` : 'Das hast du im Check-in angegeben.', todo); });
    const mind = last7.filter(x => { const q = S.ans[x.d] || {}; return q.gedanken === 2 || q.stress === 2; }).length;
    if (mind >= 5) add(83, 'warn', 'Du trägst gerade viel mit dir herum', `An ${mind} der letzten ${last7.length} Tage war es stressig oder dich hat etwas sehr beschäftigt.`, 'Sprich mit jemandem, dem du vertraust. Hält das über Wochen an, ist auch die Hausarztpraxis eine gute Adresse.');

    const beds = last14.map(x => rel(x, x.s)), s14 = sd(beds);
    if (last14.length >= 7 && s14 > 45) add(75, 'warn', `Deine Bettzeit schwankt um ±${Math.round(s14)} Minuten`, `Zwischen ${clock(Math.min(...beds))} und ${clock(Math.max(...beds))} war in 14 Tagen alles dabei.`, `Halte zuerst die Aufstehzeit fest, auch am Wochenende: ${clock(med(last14.map(x => rel(x, x.e))))} ist dein bisheriger Mittelwert.`);

    const all = [...P, n], we = all.filter(x => [0, 6].includes(wday(x.d))), wd = all.filter(x => ![0, 6].includes(wday(x.d)));
    if (we.length >= 3 && wd.length >= 6) { const j = med(we.map(mid)) - med(wd.map(mid)); if (j > 60) add(70, 'warn', `Am Wochenende schläfst du ${dur(j)} später`, 'Für die innere Uhr ist das jeden Montag wie ein kleiner Jetlag.', 'Steh samstags und sonntags höchstens eine Stunde später auf und geh danach gleich ans Tageslicht.'); }

    if (n.lat !== null && n.lat > 30) add(68, 'warn', `Einschlafen hat ${Math.round(n.lat)} Minuten gedauert`, 'Bis etwa 20 Minuten sind üblich.', 'Leg dich erst hin, wenn du müde bist. Liegst du länger als 20 Minuten wach, steh kurz auf und lies bei schwachem Licht.');
    if (eff(n) < 0.85) add(72, 'warn', `Du warst ${dur(n.awake)} wach`, `Nur ${Math.round(eff(n) * 100)} % der Zeit hast du geschlafen, gut sind 85 % und mehr.`, 'Schlafzimmer auf 16 bis 19 °C kühlen, abdunkeln und in den letzten zwei Stunden wenig trinken.');

    if (h && h.pos > 0.7) add(60, 'warn', 'Dein Puls kam erst spät zur Ruhe', `Der Tiefpunkt lag um ${clock(rel(n, h.at))}, also im letzten Drittel der Nacht. Häufige Gründe sind spätes Essen, Alkohol oder Sport am Abend.`, 'Iss die letzte große Mahlzeit drei Stunden vor dem Schlafen und lege hartes Training früher.');
    if (h) { const o = have(P.map(x => nightHr(S, x))).map(x => x.avg); if (o.length >= 4 && h.avg > med(o) + 4) add(58, 'warn', `Nachtpuls ${Math.round(h.avg - med(o))} Schläge höher als sonst`, `Im Schnitt ${Math.round(h.avg)} statt ${Math.round(med(o))} pro Minute.`, 'Trage unten ein, wie dein Abend war. So zeigt sich, was bei dir dahintersteckt.'); }

    if (hasStages(n)) {
      const q = P.filter(hasStages), bd = q.length >= 5 ? med(q.map(x => stageMin(x).D)) : null, br = q.length >= 5 ? med(q.map(x => stageMin(x).R)) : null;
      if (bd && m.D < bd * 0.7) add(55, 'warn', `Weniger Tiefschlaf als sonst: ${dur(m.D)}`, `Dein Normalwert liegt bei ${dur(bd)}.`, 'Bewegung am Tag, ein kühles Zimmer und kein Alkohol helfen am ehesten. Einzelne Nächte schwanken stark.');
      else if (bd && m.D > bd * 1.2) add(30, 'good', `Viel Tiefschlaf: ${dur(m.D)}`, `Sonst sind es bei dir ${dur(bd)}.`, 'Merk dir, was gestern anders war.');
      if (br && m.R < br * 0.7) add(54, 'warn', `Weniger REM-Schlaf als sonst: ${dur(m.R)}`, `Dein Normalwert liegt bei ${dur(br)}. REM sammelt sich vor allem in den letzten Stunden.`, 'Schlaf morgens länger, statt den Wecker früh zu stellen, und lass Alkohol am Abend weg.');
    }
    if (n.asleep >= G.sleep) add(28, 'good', 'Schlafziel erreicht', `${dur(n.asleep)} bei einem Ziel von ${dur(G.sleep)}.`, 'Bleib bei dieser Bettzeit.');
    if (last14.length >= 7 && s14 <= 30) add(26, 'good', 'Sehr regelmäßige Bettzeit', `Nur ±${Math.round(s14)} Minuten Schwankung in 14 Tagen.`, 'Genau so weitermachen.');
    if (!out.length) add(10, 'good', 'Nichts Auffälliges', 'Alle Werte liegen in deinem üblichen Bereich.', 'Weiter so.');
    return out.sort((x, y) => y.p - x.p);
  }

  /* ---------- Persönliche Muster ---------- */
  const OUT = [['sc', 'Punkte', '', 1], ['asleep', 'Schlaf', ' Min', 1], ['lat', 'Einschlafen', ' Min', -1], ['awake', 'Wach', ' Min', -1], ['deep', 'Tiefschlaf', ' Min', 1], ['rem', 'REM', ' Min', 1], ['hrv', 'Herzfrequenzvariabilität', ' ms', 1], ['rhr', 'Ruhepuls', '', -1], ['feel', 'Erholungsgefühl', ' von 5', 1]];
  function rows(S) { const H = rhythm(S); return S.nights.filter(n => !n.nap).slice(-90).map(n => { const m = stageMin(n), h = hasStages(n), D = S.days[n.d] || {}, A = S.ans[n.d] || {}; return { n, A, sc: score(S, n, H).total, asleep: n.asleep, lat: n.lat, awake: n.awake, deep: h ? m.D : null, rem: h ? m.R : null, hrv: num(D.hrv), rhr: num(D.rhr), feel: A.feel === undefined ? null : A.feel + 1 }; }); }
  /* Vergleicht Nächte mit und ohne einen Faktor über alle Messwerte (Welch-t).
     Weil viele Vergleiche gleichzeitig laufen, zählt erst |t| >= 2,6 als Tendenz und ab 3,5 als deutlich, bei wenigen Nächten noch mehr. */
  function effect(k, name, a, b) {
    const f = { k, name, a: a.length, b: b.length, sc: 0, level: 0, top: [] }; if (a.length < 3 || b.length < 3) return f;
    const few = 1 + 3 / Math.min(a.length, b.length);   // wenige Nächte: höhere Hürde
    OUT.forEach(([o, label, unit, good]) => {
      const x = have(a.map(r => r[o])), y = have(b.map(r => r[o])); if (x.length < 3 || y.length < 3) return;
      const d = avg(x) - avg(y), se = Math.sqrt(sd(x) ** 2 / x.length + sd(y) ** 2 / y.length), t = d / Math.max(se, 1e-6);
      if (o === 'sc') f.sc = Math.round(d);
      if (Math.abs(t) >= 2.6 * few) f.top.push({ o, label, unit, d, t: Math.abs(t), good: d * good > 0 });
    });
    f.top.sort((x, y) => y.t - x.t); const t = f.top[0] ? f.top[0].t : 0; f.level = t >= 3.5 * few && Math.min(f.a, f.b) >= 8 ? 2 : t ? 1 : 0; return f;
  }
  const effText = t => (t.d > 0 ? '+' : '−') + (Math.abs(t.d) < 10 && t.unit !== ' Min' ? Math.abs(t.d).toFixed(1).replace('.', ',') : Math.round(Math.abs(t.d))) + t.unit;
  function factors(S, R = rows(S)) {
    const out = [];
    QS.forEach(q => (q.c || []).forEach(([v, name]) => { const w = R.filter(r => num(r.A[q.k]) !== null); out.push(effect(q.k, name, w.filter(r => v.includes(r.A[q.k])), w.filter(r => !v.includes(r.A[q.k])))); }));
    const split = (k, get, label) => { const w = R.map(r => ({ ...r, v: num(get(r)) })).filter(r => r.v !== null); if (w.length < 8) return; const c = med(w.map(r => r.v)); out.push(effect(k, label(c), w.filter(r => r.v > c), w.filter(r => r.v <= c))); };
    split('schritte', r => (S.days[addDays(r.n.d, -1)] || {}).steps, c => `Mehr als ${(Math.round(c / 100) * 100).toLocaleString('de-DE')} Schritte am Tag davor`);
    split('grad', r => r.A.grad, c => `Zimmer wärmer als ${String(Math.round(c * 10) / 10).replace('.', ',')} °C`);
    split('spaet', r => rel(r.n, r.n.s), c => `Nach ${clock(c)} eingeschlafen`);
    return out;
  }
  function patterns(S) {
    const R = rows(S), F = factors(S, R); let best = null;
    if (R.length >= 12) { const s = [...R].sort((x, y) => y.sc - x.sc), k = Math.ceil(R.length / 4), t = s.slice(0, k), o = s.slice(k); best = { count: k, bed: med(t.map(x => rel(x.n, x.n.s))), bedRest: med(o.map(x => rel(x.n, x.n.s))) }; }
    return { list: F.filter(f => f.level).sort((x, y) => y.level - x.level || y.top[0].t - x.top[0].t), open: F.filter(f => !f.level && (f.a < 3 || f.b < 3) && f.a + f.b > 0), none: F.filter(f => !f.level && f.a >= 3 && f.b >= 3), best };
  }

  /* ---------- Welche Fragen heute gestellt werden ---------- */
  function ask(S, phase, d) {
    const N = S.nights.filter(n => !n.nap), n = N.filter(x => x.d <= d).pop(), F = factors(S), why = {}, hint = (ks, t) => ks.forEach(k => { why[k] = why[k] || t; });
    if (n && dms(d) - dms(n.d) <= 2 * DAY) {
      const h = nightHr(S, n), D = S.days[n.d] || {}, bv = base(S, n, 'hrv'), br = base(S, n, 'rhr');
      if (n.lat !== null && n.lat > 25) hint(['gedanken', 'koffein', 'bildschirm'], `Weil das Einschlafen zuletzt ${Math.round(n.lat)} Minuten gedauert hat`);
      if (eff(n) < 0.9) hint(['temp', 'luft', 'ruhe', 'alkohol', 'trinken'], `Weil du zuletzt ${dur(n.awake)} wach warst`);
      if (h && h.pos > 0.7) hint(['spaetessen', 'alkohol', 'sport'], 'Weil dein Puls zuletzt spät zur Ruhe kam');
      if ((bv && D.hrv < bv * 0.85) || (br && D.rhr >= br + 4)) hint(['stress', 'krank', 'alkohol'], 'Weil dein Körper zuletzt weniger erholt war');
    }
    const napSeen = S.nights.some(x => x.nap && x.d === addDays(d, -1));
    const L = QS.filter(q => q.p === phase && !(q.k === 'nickerchen' && napSeen)).map((q, i) => {
      if (q.always) return { q, p: 100 - i, why: '' };
      const seen = Object.keys(S.ans).filter(k => k < d && S.ans[k][q.k] !== undefined), f = F.filter(x => x.k === q.k), lv = Math.max(0, ...f.map(x => x.level)), gap = seen.length ? Math.min(5, (dms(d) - dms(seen.sort().pop())) / DAY) : 5;
      let p = gap * 0.8 + Math.max(0, 8 - seen.length) * 0.3 - i * 0.05, w = '';
      if (lv) { p += 3; w = 'Weil sich das bei dir schon ausgewirkt hat'; } else if (seen.length >= 20 && f.every(x => x.a >= 5)) p -= 3;
      if (why[q.k]) { p += 4; w = why[q.k]; }
      return { q, p, why: w };
    }).sort((a, b) => b.p - a.p);
    return { now: L.slice(0, 5), more: L.slice(5) };
  }

  /* ---------- Plan für heute Abend ---------- */
  function tonight(S) {
    const N = S.nights.filter(n => !n.nap).slice(-14); if (!N.length) return null;
    const nx = N[N.length - 1].d, own = Object.keys(S.ans).sort().filter(k => k > nx && S.ans[k].wake).pop(), wake = parseClock(own && S.ans[own].wake) ?? parseClock(S.goals.wake) ?? 420, l7 = N.slice(-7);
    const debt = Math.max(0, S.goals.sleep - avg(l7.map(n => n.asleep))), extra = Math.min(30, debt);
    const inBed = (S.goals.sleep + extra) / clamp(med(N.map(eff)), 0.8, 0.97);
    const ideal = wake - inBed, usual = med(N.map(n => rel(n, n.s)));
    const bed = Math.round((usual - ideal > 45 ? usual - 30 : ideal) / 5) * 5;   // höchstens 30 Min Sprung
    return { wake, own: !!own, bed, ideal: Math.round(ideal / 5) * 5, usual, stepped: usual - ideal > 45, extra: Math.round(extra), caffeine: bed - 480, meal: bed - 180, dim: bed - 60 };
  }

  /* ---------- Google Health API → eigenes Format ---------- */
  const T = { AWAKE: 'W', RESTLESS: 'W', LIGHT: 'L', ASLEEP: 'L', DEEP: 'D', REM: 'R' };
  const off = s => (parseFloat(s) || 0) * 1000;
  const dateKey = d => d && d.year ? `${d.year}-${pad(d.month)}-${pad(d.day)}` : null;

  function fromSleep(points) {
    let L = [];
    (points || []).forEach(p => {
      const s = p.sleep, i = s && s.interval; if (!i || !i.startTime || !i.endTime) return;
      const a = Date.parse(i.startTime), z = Date.parse(i.endTime), o = off(i.endUtcOffset); if (!(z > a)) return;
      const st = (s.stages || []).filter(x => T[x.type]).map(x => [T[x.type], (Date.parse(x.startTime) - a) / MIN, (Date.parse(x.endTime) - Date.parse(x.startTime)) / MIN]).filter(x => x[2] > 0).sort((x, y) => x[1] - y[1]);
      const q = s.summary || {}, md = s.metadata || {}, total = (z - a) / MIN, w = sum(st.filter(x => x[0] === 'W').map(x => x[2]));
      const asleep = num(q.minutesAsleep) ?? (st.length ? sum(st.map(x => x[2])) - w : total);
      L.push({ d: dkey(z + o), s: a + o, e: z + o, asleep, awake: num(q.minutesAwake) ?? Math.max(0, total - asleep), lat: num(q.minutesToFallAsleep), st, classic: s.type === 'CLASSIC', main: !!md.mainSleep, nap: !!md.nap });
    });
    // Dieselbe Nacht kann aus zwei Quellen kommen: die mit Phasen bzw. die längere behalten
    L.sort((x, y) => (hasStages(y) - hasStages(x)) || (y.asleep - x.asleep));
    const keep = []; L.forEach(n => { if (!keep.some(k => n.s < k.e && k.s < n.e)) keep.push(n); });
    const by = {}; keep.forEach(n => (by[n.d] = by[n.d] || []).push(n));
    Object.values(by).forEach(a => { const m = a.find(x => x.main && !x.nap) || [...a].sort((x, y) => y.asleep - x.asleep)[0]; a.forEach(x => { x.nap = x !== m || (x.asleep < 180 && x.nap); delete x.main; }); });
    return keep.sort((x, y) => x.s - y.s);
  }
  const DAILY = {
    'daily-resting-heart-rate': ['dailyRestingHeartRate', v => ({ rhr: num(v.beatsPerMinute) })],
    'daily-heart-rate-variability': ['dailyHeartRateVariability', v => ({ hrv: num(v.averageHeartRateVariabilityMilliseconds) })],
    'daily-oxygen-saturation': ['dailyOxygenSaturation', v => ({ spo2: num(v.averagePercentage) })],
    'daily-respiratory-rate': ['dailyRespiratoryRate', v => ({ rr: num(v.breathsPerMinute) })],
    'daily-sleep-temperature-derivations': ['dailySleepTemperatureDerivations', v => ({ temp: num(v.baselineTemperatureCelsius) === null || num(v.nightlyTemperatureCelsius) === null ? null : +(v.nightlyTemperatureCelsius - v.baselineTemperatureCelsius).toFixed(2) })]
  };
  const ROLL = {
    'steps': ['steps', v => ({ steps: num(v.countSum) })],
    'distance': ['distance', v => ({ km: num(v.millimetersSum) === null ? null : v.millimetersSum / 1e6 })],
    'total-calories': ['totalCalories', v => ({ kcal: num(v.kcalSum) })],
    'active-zone-minutes': ['activeZoneMinutes', v => ({ azm: (num(v.sumInFatBurnHeartZone) || 0) + (num(v.sumInCardioHeartZone) || 0) + (num(v.sumInPeakHeartZone) || 0) })]
  };
  function putDay(days, k, o) { if (!k) return; const t = days[k] = days[k] || {}; Object.keys(o).forEach(f => { if (o[f] !== null) t[f] = o[f]; }); }
  function fromDaily(type, points, days) { const [f, g] = DAILY[type]; (points || []).forEach(p => p[f] && putDay(days, dateKey(p[f].date), g(p[f]))); }
  function fromRoll(type, points, days) { const [f, g] = ROLL[type]; (points || []).forEach(p => p[f] && putDay(days, dateKey(p.civilStartTime && p.civilStartTime.date), g(p[f]))); }
  const fromHr = pts => (pts || []).filter(p => p.heartRate && num(p.heartRate.beatsPerMinuteAvg)).map(p => [toLocal(Date.parse(p.startTime)), Math.round(p.heartRate.beatsPerMinuteAvg), num(p.heartRate.beatsPerMinuteMin), num(p.heartRate.beatsPerMinuteMax)]).sort((a, b) => a[0] - b[0]);
  const fromStepsH = pts => (pts || []).filter(p => p.steps).map(p => [toLocal(Date.parse(p.startTime)), num(p.steps.countSum) || 0]).sort((a, b) => a[0] - b[0]);
  function fromWeight(w, f) {
    const fat = (f || []).filter(p => p.bodyFat).map(p => ({ t: Date.parse(p.bodyFat.sampleTime.physicalTime), v: num(p.bodyFat.percentage) }));
    return (w || []).filter(p => p.weight && num(p.weight.weightGrams)).map(p => {
      const t = Date.parse(p.weight.sampleTime.physicalTime), b = fat.find(x => Math.abs(x.t - t) < 5 * MIN);
      return { id: 'g' + t, t: t + off(p.weight.sampleTime.utcOffset), kg: +(p.weight.weightGrams / 1000).toFixed(2), fat: b ? b.v : null, src: 'google' };
    });
  }
  function merge(S, x) {   // x: { nights, days, hr, sh, weight, from } ; fehlende Teile bleiben unverändert
    if (x.nights) { const lo = x.nights.length ? x.nights[0].s : Infinity; S.nights = [...S.nights.filter(n => n.e <= lo), ...x.nights].sort((a, b) => a.s - b.s); }
    Object.keys(x.days || {}).forEach(k => putDay(S.days, k, x.days[k]));
    if (x.hr) S.hr = x.hr; if (x.sh) S.sh = x.sh;
    if (x.weight) x.weight.forEach(w => {
      if (S.weight.some(o => o.id === w.id)) return;
      S.weight = S.weight.filter(o => !(o.src !== 'google' && Math.abs(o.t - w.t) < 10 * MIN && Math.abs(o.kg - w.kg) < 0.3)); S.weight.push(w);
    });
    S.weight.sort((a, b) => a.t - b.t);
    return S;
  }

  /* ---------- Xiaomi-Waage: Bluetooth-Datenpaket ---------- */
  function parseScale(svc, dv) {
    const u8 = i => dv.getUint8(i), u16 = i => dv.getUint16(i, true); let lb, jin, stable, gone, raw, ohm = null;
    if (svc === 0x181B && dv.byteLength === 13) { lb = u8(0) & 1; jin = u8(1) & 0x40; stable = u8(1) & 0x20; gone = u8(1) & 0x80; raw = u16(11); const z = u16(9); if (u8(1) & 2 && z > 0 && z < 3000) ohm = z; }
    else if (svc === 0x181D && dv.byteLength === 10) { lb = u8(0) & 1; jin = u8(0) & 0x10; stable = u8(0) & 0x20; gone = u8(0) & 0x80; raw = u16(1); }
    else return null;
    const kg = lb ? raw / 100 * 0.45359237 : jin ? raw / 200 : raw / 200;
    return kg > 0 && kg <= 250 ? { kg: Math.round(kg * 100) / 100, stable: !!stable, gone: !!gone, ohm } : null;
  }

  /* ---------- Sicherung einlesen: nur bekannte Felder, nur Zahlen ---------- */
  function clean(o) {
    const S = empty(), isKey = k => /^\d{4}-\d\d-\d\d$/.test(k), arr = x => Array.isArray(x) ? x : [];
    if (!o || typeof o !== 'object' || !Array.isArray(o.nights)) throw new Error('Das ist keine Sicherung dieser App.');
    S.demo = !!o.demo; S.last = num(o.last);
    S.nights = o.nights.filter(n => n && isKey(n.d) && num(n.s) && num(n.e) > num(n.s) && num(n.asleep) !== null).map(n => ({ d: n.d, s: +n.s, e: +n.e, asleep: +n.asleep, awake: num(n.awake) || 0, lat: num(n.lat), classic: !!n.classic, nap: !!n.nap, st: arr(n.st).filter(s => Array.isArray(s) && 'WRLD'.includes(s[0]) && s[0].length === 1).map(s => [s[0], +s[1] || 0, +s[2] || 0]) })).sort((a, b) => a.s - b.s);
    Object.keys(o.days || {}).filter(isKey).forEach(k => { const t = {}; ['steps', 'km', 'kcal', 'azm', 'rhr', 'hrv', 'spo2', 'rr', 'temp'].forEach(f => { const v = num((o.days[k] || {})[f]); if (v !== null) t[f] = v; }); S.days[k] = t; });
    S.hr = arr(o.hr).filter(Array.isArray).map(h => [+h[0] || 0, +h[1] || 0, num(h[2]), num(h[3])]); S.sh = arr(o.sh).filter(Array.isArray).map(h => [+h[0] || 0, +h[1] || 0]);
    S.weight = arr(o.weight).filter(w => w && num(w.kg) && num(w.t)).map(w => ({ id: String(w.id).replace(/[^\w-]/g, ''), t: +w.t, kg: +w.kg, fat: num(w.fat), src: ['google', 'ble', 'hand'].includes(w.src) ? w.src : 'hand' }));
    S.work = arr(o.work).filter(w => w && num(w.s) && num(w.e) > num(w.s)).map(w => ({ id: String(w.id).replace(/[^\w-]/g, ''), type: WORK.includes(w.type) ? w.type : 'Anderes', s: +w.s, e: +w.e, full: !!w.full, pts: arr(w.pts).filter(p => Array.isArray(p) && num(p[0]) && num(p[1]) > 0).map(p => [+p[0], +p[1]]) }));
    const put = (k, q, v) => { (S.ans[k] = S.ans[k] || {})[q] = v; };
    Object.keys(o.ans || {}).filter(isKey).forEach(k => { const a = o.ans[k] || {}; QS.forEach(q => { const v = num(a[q.k]); if (q.o && Number.isInteger(v) && v >= 0 && v < q.o.length) put(k, q.k, v); }); if (parseClock(a.wake) !== null) put(k, 'wake', a.wake); const g = num(a.grad); if (g !== null && g >= 0 && g <= 45) put(k, 'grad', g); });
    Object.keys(o.notes || {}).filter(isKey).forEach(k => { if (typeof o.notes[k] === 'string' && o.notes[k]) S.notes[k] = o.notes[k].slice(0, 1000); });
    const g = o.goals || {}; S.goals = { sleep: clamp(num(g.sleep) || 480, 240, 720), steps: clamp(num(g.steps) || 8000, 500, 60000), wake: parseClock(g.wake) !== null ? g.wake : '07:00', kg: num(g.kg), cm: num(g.cm), age: num(g.age) >= 10 && num(g.age) <= 100 ? Math.round(num(g.age)) : null };
    return S;
  }

  /* ---------- Beispieldaten ---------- */
  function demo(nowLocal) {
    const S = empty(); S.demo = true; S.goals.cm = 178; S.goals.kg = 76; let seed = 11;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, N = (m, s) => m + s * (R() + R() + R() - 1.5) * 1.4;
    const today = dkey(nowLocal);
    for (let i = 44; i >= 0; i--) {
      const d = addDays(today, -i), w = wday(d), we = w === 0 || w === 6, tg = [], hot = R() < 0.25, str = R() < 0.28;
      if (R() < 0.3) tg.push('koffein'); if (we ? R() < 0.5 : R() < 0.08) tg.push('alkohol'); if (R() < 0.25) tg.push('spaetessen'); if (R() < 0.35) tg.push('bildschirm'); if (str) tg.push('stress'); if (R() < 0.3) tg.push('lesen');
      if (i === 0) tg.splice(0, 9, 'spaetessen', 'bildschirm');
      const alc = tg.includes('alkohol'), late = tg.includes('spaetessen'), caf = tg.includes('koffein'), rd = tg.includes('lesen');
      const bed = (we ? 45 : -25) + N(0, 28) + (tg.includes('bildschirm') ? 18 : 0), wake = we ? N(525, 25) : N(410, 9);
      const s = dms(d) + Math.round(bed) * MIN, tot = Math.round(wake - bed), st = []; let p = 0;
      const push = (t, m) => { m = Math.min(Math.round(m), tot - p); if (m > 0) { const l = st[st.length - 1]; if (l && l[0] === t) l[2] += m; else st.push([t, p, m]); p += m; } };
      const lat = Math.max(4, Math.round(N((caf ? 25 : rd ? 9 : 14) + (str ? 9 : 0), 6))); push('W', lat);
      for (let c = 0; p < tot; c++) {
        push('L', N(20, 7)); push('D', Math.max(0, N([38, 28, 13, 4, 0, 0][c] || 0, 6) * (alc ? 0.7 : 1))); push('L', N(26, 8));
        if (R() < (alc || hot ? 0.85 : 0.4)) push('W', N(alc || hot ? 11 : 5, 3)); push('L', N(12, 4)); push('R', Math.max(3, N([7, 17, 26, 32, 34, 30][c] || 25, 5) * (alc ? 0.65 : 1))); if (R() < 0.3) push('W', 2);
      }
      const aw = sum(st.filter(x => x[0] === 'W').map(x => x[2]));
      S.nights.push({ d, s, e: s + tot * MIN, asleep: tot - aw, awake: aw, lat, st, classic: false, nap: false });
      const A = S.ans[d] = { stress: str ? 2 : R() < 0.5 ? 1 : 0, spaetessen: late ? 2 : R() < 0.5 ? 1 : 0, koffein: caf ? 2 : R() < 0.7 ? 1 : 0, alkohol: alc ? (R() < 0.5 ? 1 : 2) : 0 };
      if (R() < 0.6) A.trinken = R() < 0.3 ? 0 : 1; if (R() < 0.5) A.gedanken = str ? 2 : R() < 0.3 ? 1 : 0; if (R() < 0.4) A.essen = R() < 0.2 ? 2 : 1;
      if (i) { A.feel = clamp(Math.round(N(2.6 - (alc ? 1 : 0) - (hot ? 0.6 : 0), 0.8)), 0, 4); A.temp = hot ? 2 : 1; A.grad = Math.round(N(hot ? 22 : 18.5, 0.8) * 2) / 2; A.luft = hot && R() < 0.6 ? 1 : 0; A.bildschirm = tg.includes('bildschirm') ? 2 : 0; }
      const frac = i ? 1 : clamp((nowLocal - dms(d)) / DAY * 1.25 - 0.3, 0.05, 1), steps = Math.round(Math.max(1800, N(we ? 6400 : 8600, 2600)) * frac);
      S.days[d] = { steps, km: +(steps * 0.00074).toFixed(2), kcal: Math.round(1750 * (i ? 1 : (nowLocal - dms(d)) / DAY) + steps * 0.045), azm: Math.round(Math.max(0, N(24, 18)) * frac), rhr: Math.round(N(57 + (alc ? 4 : 0), 1.3)), hrv: Math.round(N(46 - (alc ? 11 : 0), 4)), spo2: +N(96, 0.6).toFixed(1), rr: +N(14.6, 0.4).toFixed(1), temp: +N(alc ? 0.3 : 0, 0.14).toFixed(2) };
      if (i % 2 === 0 || R() < 0.3) S.weight.push({ id: 'd' + i, t: dms(d) + 435 * MIN, kg: +(78.1 + i * 0.045 + N(0, 0.3)).toFixed(1), fat: +(19.4 + i * 0.02 + N(0, 0.25)).toFixed(1), src: 'hand' });
      if (i < 14) for (let k = 0; k < 288; k++) {
        const t = dms(d) + k * 5 * MIN; if (t > nowLocal) break; const h = k / 12, n = S.nights.find(x => t >= x.s && t < x.e); let v;
        if (n) { const q = (t - n.s) / (n.e - n.s), lt = S.ans[n.d].spaetessen === 2, c = lt ? 0.8 : 0.55; v = 53 + (S.ans[n.d].alkohol > 0 ? 6 : 0) + 11 * (q - c) ** 2 / (c * c) + 2 * Math.sin(q * 28); } else v = 74 + 7 * Math.sin(h * 1.1) + ((h > 17.5 && h < 18.4 && i % 3 === 0) ? 55 : 0);
        v = Math.round(N(v, n ? 1 : 5)); S.hr.push([t, v, v - 3, v + (n ? 3 : 9)]);
      }
      if (i < 8) { const W = Array.from({ length: 24 }, (_, h) => dms(d) + h * 60 * MIN > nowLocal || h < 7 || h > 22 ? 0 : (0.3 + R()) * ([8, 12, 17, 18].includes(h) ? 2.6 : 1)), z = sum(W) || 1; W.forEach((x, h) => S.sh.push([dms(d) + h * 60 * MIN, Math.round(steps * x / z)])); }
    }
    S.hr.sort((a, b) => a[0] - b[0]); S.goals.age = 30;
    [[8, 'Laufen', 32, 138], [5, 'Krafttraining', 45, 112], [2, 'Laufen', 35, 142]].forEach(([i, type, m, c]) => { const s = dms(addDays(today, -i)) + 18 * 60 * MIN, pts = []; for (let t = 0; t <= m * 60; t += 15) { const q = t / m / 60; pts.push([s + t * 1000, Math.round(N(80 + (c - 80) * Math.min(1, q * 7) + 24 * q * Math.max(0, Math.sin(q * (type === 'Laufen' ? 14 : 40))) - (q > 0.92 ? (q - 0.92) * 400 : 0), 2))]); } S.work.push({ id: 'd' + i, type, s, e: s + m * MIN, full: true, pts }); });
    return S;
  }

  const api = { MIN, DAY, QS, rhythm, calib, cycles, factors, effText, ask, DAILY, ROLL, clamp, num, sum, avg, med, sd, have, toLocal, dkey, dms, addDays, wday, clock, parseClock, dur, empty, stageMin, hasStages, rel, mid, eff, nightHr, pulseNight, ZONES, WORK, zones, workout, workText, fillPts, score, headline, base, findings, patterns, tonight, fromSleep, fromDaily, fromRoll, fromHr, fromStepsH, fromWeight, merge, parseScale, clean, demo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
