// Start: node --test
const test = require('node:test'), A = require('node:assert/strict'), C = require('./core.js');
const hex = h => new DataView(Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16))).buffer);
const night = (d, bed, wake, awake = 20) => { const s = C.dms(d) + bed * C.MIN, t = wake - bed; return { d, s, e: s + t * C.MIN, asleep: t - awake, awake, lat: 10, classic: false, nap: false, st: [['W', 0, awake], ['L', awake, t - awake - 170], ['D', t - 170, 70], ['R', t - 100, 100]] }; };
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(C.addDays('2026-11-02', i), i));

test('Waage: echte Mitschnitte', () => {
  A.equal(C.parseScale(0x181D, hex('229e43e507040b101301')).kg, 86.55);
  const v2 = C.parseScale(0x181B, hex('0226b20705040f0201ac018642')); A.equal(v2.kg, 85.15); A.equal(v2.ohm, 428); A.ok(v2.stable);
  A.equal(C.parseScale(0x181B, hex('0204b207010112101a0000a852')).stable, false);
  A.ok(C.parseScale(0x181D, hex('a22044b20701010a1a15')).gone);
  A.equal(C.parseScale(0x181D, hex('30a843e507040b101301')).kg, 86.6);
  A.equal(C.parseScale(0x181B, hex('0282b20705040f020100000000')), null);
});
const S1 = (a, z, extra = {}) => ({ sleep: { type: 'STAGES', interval: { startTime: a, endTime: z, startUtcOffset: '3600s', endUtcOffset: '3600s' }, metadata: { mainSleep: true }, summary: { minutesAsleep: '400', minutesAwake: '35', minutesToFallAsleep: '12' }, stages: [{ type: 'LIGHT', startTime: a, endTime: z }, { type: 'DEEP', startTime: a, endTime: z }], ...extra } });
test('Schlaf: Ortszeit, Aufwachdatum, Doppelte, Nickerchen', () => {
  const dup = S1('2026-12-20T22:35:00Z', '2026-12-21T06:00:00Z', { type: 'CLASSIC', stages: [], metadata: {} });
  const nap = S1('2026-12-21T13:00:00Z', '2026-12-21T13:40:00Z', { type: 'CLASSIC', stages: [], metadata: { nap: true }, summary: { minutesAsleep: '35' } });
  const r = C.fromSleep([dup, S1('2026-12-20T22:30:00Z', '2026-12-21T05:45:00Z'), nap]);
  A.equal(r.length, 2); A.equal(r[0].d, '2026-12-21'); A.equal(C.clock(C.rel(r[0], r[0].s)), '23:30'); A.equal(r[0].lat, 12); A.equal(r[0].nap, false); A.equal(r[1].nap, true);
  A.deepEqual(C.fromSleep([{}, { sleep: {} }]), []); A.deepEqual(C.fromSleep(undefined), []);
});
test('Tageswerte und Summen', () => {
  const d = {}; C.fromDaily('daily-resting-heart-rate', [{ dailyRestingHeartRate: { date: { year: 2026, month: 12, day: 3 }, beatsPerMinute: '58' } }], d);
  C.fromRoll('steps', [{ civilStartTime: { date: { year: 2026, month: 12, day: 3 } }, steps: { countSum: '9123' } }], d);
  C.fromRoll('distance', [{ civilStartTime: { date: { year: 2026, month: 12, day: 3 } }, distance: { millimetersSum: '6400000' } }], d);
  C.fromDaily('daily-sleep-temperature-derivations', [{ dailySleepTemperatureDerivations: { date: { year: 2026, month: 12, day: 3 }, nightlyTemperatureCelsius: 34.1, baselineTemperatureCelsius: 33.5 } }], d);
  A.deepEqual(d, { '2026-12-03': { rhr: 58, steps: 9123, km: 6.4, temp: 0.6 } });
});
test('Gewicht: Umrechnung, Fettwert, kein doppelter Eintrag', () => {
  const st = { physicalTime: '2026-12-03T06:00:00Z', utcOffset: '3600s' }, w = C.fromWeight([{ weight: { weightGrams: 78400, sampleTime: st } }], [{ bodyFat: { percentage: 19.5, sampleTime: st } }]);
  A.equal(w[0].kg, 78.4); A.equal(w[0].fat, 19.5);
  const S = C.empty(); S.weight.push({ id: 'b1', t: w[0].t + 60000, kg: 78.45, src: 'ble' }); C.merge(S, { weight: w }); C.merge(S, { weight: w }); A.equal(S.weight.length, 1);
});
test('Zusammenführen ersetzt neue Nächte und behält alte', () => {
  const S = C.empty(); S.nights = seq(5, d => night(d, -30, 420)); C.merge(S, { nights: [night('2026-11-05', -10, 420), night('2026-11-06', 0, 420)] });
  A.equal(S.nights.length, 5); A.equal(C.rel(S.nights[3], S.nights[3].s), -10); C.merge(S, { nights: [] }); A.equal(S.nights.length, 5);
});
test('Punkte: gute Nacht schlägt kurze', () => {
  const S = C.empty(); S.nights = seq(10, d => night(d, -60, 440)); const g = C.score(S, S.nights[9]).total; A.ok(g >= 95, String(g));
  S.nights[9] = night(S.nights[9].d, 120, 440); const b = C.score(S, S.nights[9]).total; A.ok(b < g - 25, `${b}`); A.match(C.headline(S, S.nights[9]), /zu kurz|innere Uhr/);
});
test('Befunde: Schlafmangel, schwankende Zeit, Belastung', () => {
  const S = C.empty(); S.nights = seq(20, (d, i) => night(d, i % 2 ? -60 : 90, 420)); S.nights.forEach(n => { S.days[n.d] = { rhr: 56, hrv: 50, temp: 0 }; });
  const n = S.nights[19]; let t = C.findings(S, n).map(f => f.title).join('|'); A.match(t, /Dir fehlen im Schnitt/); A.match(t, /Bettzeit schwankt/); A.doesNotMatch(t, /arbeitet/);
  S.days[n.d] = { rhr: 64, hrv: 33, temp: 0.7, spo2: 90 }; t = C.findings(S, n); A.match(t[0].title, /arbeitet/); A.ok(t.some(f => /Sauerstoff/.test(f.title)));
});
test('Eine einzige Nacht genügt für einen Bericht', () => { const S = C.empty(); S.nights = [night('2026-11-02', -60, 440)]; A.ok(C.findings(S, S.nights[0]).length); A.ok(C.tonight(S)); A.equal(C.patterns(S).best, null); });
test('Plan verschiebt höchstens 30 Minuten', () => { const S = C.empty(); S.nights = seq(10, d => night(d, 120, 540)); const p = C.tonight(S); A.ok(p.stepped); A.equal(p.bed, 90); });
test('Muster braucht je drei Nächte', () => {
  const S = C.empty(); S.nights = seq(16, (d, i) => night(d, (i % 2 ? 60 : -60) + i % 3 * 4, 420)); S.nights.forEach((n, i) => { S.ans[n.d] = { alkohol: i % 2 }; });
  const p = C.patterns(S).list.find(x => x.name === 'Alkohol'); A.equal(p.level, 2); A.ok(p.sc < 0); A.equal(p.top.find(x => x.o === 'asleep').good, false);
  S.nights.forEach((n, i) => { S.ans[n.d] = { alkohol: i === 1 ? 1 : 0 }; }); A.ok(!C.patterns(S).list.some(x => x.name === 'Alkohol')); A.ok(C.patterns(S).open.some(x => x.name === 'Alkohol'));
});
test('Innere Uhr: Ausnahme verstellt kaum, Gewöhnung dauert', () => {
  const S = C.empty(); S.nights = seq(20, d => night(d, -60, 420)); let c = C.calib(S); A.ok(c.set); A.equal(c.pct, 100); A.equal(C.clock(c.a), '23:00');
  const late = night(S.nights[19].d, 150, 330); S.nights[19] = late; c = C.calib(S);           // 02:30 bis 05:30
  A.ok(Math.abs(C.rhythm(S).next - 180) < 20); A.equal(c.set, false); A.ok(c.last.cover < 0.4); A.match(C.findings(S, late).map(f => f.title).join(), /Spät ins Bett, zu früh raus/);
  const T = C.empty(); T.nights = seq(40, (d, i) => i < 20 ? night(d, -60, 420) : night(d, 60, 540)); const H = C.rhythm(T);
  A.equal(H[20].ok, false); A.equal(H[22].ok, false); A.equal(H[30].ok, true); A.ok(H.next > 290); T.nights.length = 23; A.match(C.findings(T, T.nights[22]).map(f => f.title).join(), /noch nicht eingependelt/);
});
test('Schlafzyklen', () => {
  const n = night('2026-11-02', 0, 400); n.st = [['W', 0, 10], ['L', 10, 40], ['D', 50, 30], ['R', 80, 10], ['L', 90, 5], ['R', 95, 5], ['L', 100, 60], ['R', 160, 30], ['L', 190, 40]];
  A.deepEqual(C.cycles(n).map(c => [c.a, c.z]), [[10, 100], [100, 190]]); n.classic = true; A.deepEqual(C.cycles(n), []);
});
test('Fragen richten sich nach der letzten Nacht', () => {
  const S = C.empty(); S.nights = seq(8, d => night(d, -60, 420)); const n = S.nights[7]; n.lat = 45; const d = C.addDays(n.d, 1), a = C.ask(S, 'abend', d);
  A.equal(a.now[0].q.k, 'wake'); A.ok(['gedanken', 'koffein'].every(k => a.now.some(x => x.q.k === k && /Einschlafen/.test(x.why)))); A.equal(a.now.length, 5); A.equal(C.ask(C.empty(), 'morgen', d).now[0].q.k, 'feel');
  S.ans[d] = { wake: '05:30' }; const p = C.tonight(S); A.equal(p.wake, 330); A.ok(p.own);
});
test('Sicherung: Rundlauf und Müll', () => {
  const S = C.demo(Date.UTC(2026, 11, 22, 21)); const c = C.clean(JSON.parse(JSON.stringify(S))); A.deepEqual(c.nights, S.nights); A.deepEqual(c.ans, S.ans); A.throws(() => C.clean({ a: 1 }));
  const x = C.clean({ nights: [{ d: '<b>', s: 1, e: 2, asleep: 1 }], weight: [{ id: '"><img>', t: 1, kg: 70 }], goals: { sleep: 'x' }, ans: { '2026-01-01': { stress: 9, temp: 2, wake: '<b>' } } }); A.deepEqual(x.ans, { '2026-01-01': { temp: 2 } }); A.equal(x.nights.length, 0); A.equal(x.weight[0].id, 'img'); A.equal(x.goals.sleep, 480);
});
test('Beispieldaten sind plausibel', () => {
  const S = C.demo(Date.UTC(2026, 11, 22, 21)); A.equal(S.nights.length, 45);
  S.nights.forEach(n => { A.ok(n.asleep > 240 && n.asleep < 660); A.equal(Math.round(C.sum(n.st.map(s => s[2]))), Math.round((n.e - n.s) / C.MIN)); const s = C.score(S, n).total; A.ok(s >= 0 && s <= 100); });
});
test('Ausgefallener REM-Abschnitt: Tiefschlaf trennt die Zyklen', () => {
  const n = night('2026-11-02', 0, 380); n.st = [['L', 0, 20], ['D', 20, 40], ['L', 60, 60], ['D', 120, 15], ['L', 135, 20], ['R', 155, 45], ['L', 200, 80], ['R', 280, 50], ['L', 330, 50]];
  A.deepEqual(C.cycles(n).map(c => [c.a, c.z]), [[0, 120], [120, 200], [200, 330]]);
});
test('Nachtpuls: Mittel je Phase und Vergleich', () => {
  const S = C.demo(Date.UTC(2026, 10, 20, 12)), N = S.nights.filter(n => !n.nap), h = C.pulseNight(S, N[N.length - 1]);
  A.ok(h.by.D > 30 && h.by.R > 30 && h.usual > 30 && h.low <= h.avg && h.text.length === 2);
  A.equal(C.pulseNight({ ...S, hr: [] }, N[N.length - 1]), null);
});
test('Training: Zonen, Lücken und Ergänzung', () => {
  const S = C.empty(); S.goals.age = 30; S.days['2026-11-01'] = { rhr: 60 };
  const Z = C.zones(S); A.deepEqual([Z.max, ...Z.lo], [187, 60, 111, 136, 168]); A.deepEqual([80, 111, 140, 170].map(Z.of), [0, 1, 2, 3]);
  const s = Date.UTC(2026, 10, 1, 18), at = (a, b, v) => Array.from({ length: (b - a) * 6 }, (_, i) => [s + a * 6e4 + i * 1e4, v]);
  const w = { id: 'a', type: 'Laufen', s, e: s + 30 * 6e4, pts: [...at(0, 10, 90), ...at(20, 30, 150)] }, r = C.workout(S, w);
  A.ok(Math.abs(r.zones[0].min - 11) < 0.3 || Math.abs(r.zones[0].min - 10) < 0.3); A.ok(Math.abs(r.zones[2].min - 10) < 0.3); A.ok(r.cover < 0.75); A.equal(r.azm, 20);
  w.pts = C.fillPts(w.pts, at(0, 30, 120), w.s, w.e); const q = C.workout(S, w); A.ok(q.cover > 0.98); A.ok(q.zones[1].min > 9); A.ok(C.workText(S, w, q).length >= 1);
  const c = C.clean(JSON.parse(JSON.stringify({ ...S, work: [w, { s: 5, e: 1 }, { ...w, type: '<b>' }] }))); A.equal(c.work.length, 2); A.equal(c.work[1].type, 'Anderes');
});
test('Trainings von Google: übernehmen, eigene bevorzugen, gelöschte entfernen', () => {
  const ex = (a, z, x = {}) => ({ exercise: { exerciseType: 'STRENGTH_TRAINING', displayName: 'Weights', interval: { startTime: a, endTime: z, startUtcOffset: '3600s', endUtcOffset: '3600s' }, metricsSummary: { averageHeartRateBeatsPerMinute: '118', caloriesKcal: 286.4, activeZoneMinutes: '24', heartRateZoneDurations: { lightTime: '720s', moderateTime: '1260s', vigorousTime: '60s' } }, ...x } });
  const L = C.fromExercise([ex('2026-12-23T11:04:00Z', '2026-12-23T11:38:00Z'), ex('2026-12-22T17:00:00Z', '2026-12-22T17:30:00Z', { exerciseType: 'AXE_THROWING', displayName: 'Axtwerfen', metricsSummary: {} }), {}]);
  A.deepEqual(L.map(w => w.type), ['Axtwerfen', 'Krafttraining']); A.equal(C.clock((L[1].s % C.DAY) / C.MIN), '12:04');
  const S = C.empty(); C.merge(S, { work: L, from: '2026-12-10' }); A.equal(S.work.length, 2); let r = C.workout(S, S.work[1]); A.equal(r.avg, 118); A.equal(r.azm, 24); A.equal(r.zones[1].min, 21); A.equal(C.workout(S, S.work[0]).avg, null);
  S.work[1].pts = [[S.work[1].s, 60], [S.work[1].s + 15000, 60]]; A.equal(C.workout(S, S.work[1]).avg, 118);
  S.work[1].pts = [[S.work[1].s, 99]]; S.work[1].full = true; C.merge(S, { work: L, from: '2026-12-10' }); A.equal(S.work[1].pts.length, 1); A.ok(S.work[1].full);
  A.deepEqual(C.clean(JSON.parse(JSON.stringify(S))).work, S.work);
  S.work.push({ id: 'w1', type: 'Laufen', s: L[1].s + 60000, e: L[1].e, full: true, pts: [] }); C.merge(S, { work: L, from: '2026-12-10' }); A.deepEqual(S.work.map(w => w.id), [L[0].id, 'w1']);
  S.hide = [L[0].id]; C.merge(S, { work: L, from: '2026-12-10' }); A.deepEqual(S.work.map(w => w.id), ['w1']); S.hide = []; C.merge(S, { work: [], from: '2026-12-10' }); A.equal(S.work.length, 1);
});
test('Zonen von Google gelten, Unsinn nicht', () => {
  const z = (a, b, c) => [{ dailyHeartRateZones: { date: { year: 2026, month: 12, day: 23 }, heartRateZones: [['LIGHT', 30], ['MODERATE', a], ['VIGOROUS', b], ['PEAK', c]].map(q => ({ heartRateZoneType: q[0], minBeatsPerMinute: String(q[1]) })) } }];
  const S = C.empty(); C.merge(S, { days: { '2026-12-23': { rhr: 59 } }, zones: C.fromZones(z(110, 137, 170)) }); const Z = C.zones(S); A.deepEqual(Z.lo, [59, 110, 137, 170]); A.ok(Z.google && Z.max > 180 && Z.max < 200); A.deepEqual(C.clean(JSON.parse(JSON.stringify(S))).zones, S.zones);
  A.equal(C.fromZones(z(170, 137, 110)), null); A.equal(C.fromZones([]), null);
});
test('Unruhe und längeres Wachliegen', () => {
  const p = S1('2026-12-20T22:30:00Z', '2026-12-21T05:45:00Z'); p.sleep.shortAwakenings = [{ type: 'AWAKE', startTime: '2026-12-21T01:00:00Z', endTime: '2026-12-21T01:01:30Z' }, { type: 'AWAKE', startTime: '2026-12-21T00:00:00Z', endTime: '2026-12-21T00:02:30Z' }];
  const n = C.fromSleep([p])[0]; A.deepEqual(n.ra, [[90, 2.5], [150, 1.5]]); A.equal(C.rest(n).un, 4); A.equal(C.rest(C.fromSleep([S1('2026-12-20T22:30:00Z', '2026-12-21T05:45:00Z')])[0]).un, null);
  n.st = [['W', 0, 12], ['L', 12, 50], ['W', 62, 7], ['L', 69, 30], ['W', 99, 2], ['L', 101, 40], ['W', 141, 9]]; A.deepEqual([C.rest(n).full, C.rest(n).out], [1, 7]);
});
test('Weiche Kurve trifft alle Punkte und schießt nicht über', () => {
  const P = [3, 9, 9, 1, 5, 80, 4].map((y, x) => ({ x, y })), q = C.smooth(P); P.forEach(p => A.ok(q.some(k => k.x === p.x && Math.abs(k.y - p.y) < 1e-9)));
  q.forEach(k => { const a = P[Math.floor(k.x)], b = P[Math.min(6, Math.floor(k.x) + 1)]; A.ok(k.y >= Math.min(a.y, b.y) - 1e-6 && k.y <= Math.max(a.y, b.y) + 1e-6); });
  A.ok(!C.smooth([{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 9, y: 3 }, { x: 10, y: 4 }], 3).some(k => k.x > 1 && k.x < 9)); A.equal(C.smooth(P.slice(0, 2)).length, 2);
});
test('Verlauf: Reihen und Einordnung', () => {
  const S = C.demo(Date.UTC(2026, 11, 22, 21)), T = '2026-12-22'; C.METRICS.forEach(m => { const P = C.series(S, m); if (m.k !== 'vo2') A.ok(P.length > 10, m.k); P.forEach(p => A.ok(isFinite(p.y), m.k)); if (P.length) C.judge(S, m, P, P.length - 1, T); });
  const M = k => C.METRICS.find(m => m.k === k), E = C.empty(); E.days = { [T]: { rhr: 59 } }; A.equal(C.judge(E, M('rhr'), C.series(E, M('rhr')), 0, T), null); E.days[T].steps = 3000; A.equal(C.judge(E, M('steps'), C.series(E, M('steps')), 0, T).left, 5000);
  for (let i = 1; i < 9; i++) E.days[C.addDays(T, -i)] = { rhr: 58 }; E.days[T].rhr = 66; const j = C.judge(E, M('rhr'), C.series(E, M('rhr')), 8, T); A.match(j.t, /Höher als sonst/); A.equal(j.tone, 0);
  E.days = { '2026-12-21': { azm: 40 }, '2026-12-20': { azm: 99 }, [T]: { azm: 12 } }; A.deepEqual(C.azWeek(E, T).map(p => p.y), [40, 52]);
});
test('Check-in: Zwischenstufen, alte Antworten bleiben gültig', () => {
  const D = '2026-12-20', c = a => C.clean({ nights: [], ans: { [D]: a } }).ans[D], Q = k => C.QS.find(q => q.k === k);
  const old = { stress: 2, gedanken: 1, trinken: 0, essen: 2, spaetessen: 2, koffein: 2, alkohol: 1, sport: 2, temp: 2, luft: 1, ruhe: 2, bildschirm: 1, krank: 1, feel: 4 }; A.deepEqual(c(old), old);
  A.equal(C.qText(Q('koffein'), 2), 'Nach 14 Uhr'); A.equal(C.qText(Q('koffein'), 1), 'Vor 14 Uhr'); A.equal(C.qText(Q('stress'), 1), 'Normal'); A.equal(C.qText(Q('stress'), 1.5), 'Eher stressig');
  C.QS.filter(q => q.o).forEach(q => { const v = C.qVals(q); A.equal(v.length, q.o.length, q.k); A.equal(new Set(v).size, v.length); v.forEach(x => A.deepEqual(c({ [q.k]: x }), { [q.k]: x })); });
  A.deepEqual(c({ stress: 0.7, essvor: 1, essh: 2.5, temp: 1.5 }), { essvor: 1, essh: 2.5, temp: 1.5 }); A.deepEqual(c({ essvor: 0, essh: 2.5 }), { essvor: 0 }); A.deepEqual(c({ essvor: 1, essh: 9 }), { essvor: 1 });
  A.deepEqual([{}, { essvor: 0 }, { essvor: 1 }, { essvor: 1, essh: 2.5 }, { essvor: 2, essh: 3.5 }, { spaetessen: 2 }, { spaetessen: 0 }].map(C.late), [null, false, null, true, false, true, false]);
  for (const p of ['abend', 'morgen']) { const a = C.ask(C.empty(), p, D); A.ok(![...a.now, ...a.more].some(x => x.q.old)); }
});
test('Muster zählt Zwischenstufen und Essensabstand', () => {
  const S = C.empty(); S.nights = seq(16, (d, i) => night(d, (i % 2 ? 60 : -60) + i % 3 * 4, 420)); S.nights.forEach((n, i) => { S.ans[n.d] = i < 4 ? { spaetessen: i % 2 ? 2 : 0, stress: i % 2 ? 2 : 0 } : { essvor: i % 2 ? 1.5 : 1, essh: i % 2 ? 0.5 : 5, stress: i % 2 ? 1.5 : 0.5 }; });
  const L = C.patterns(S).list; const e = L.find(x => /3 Stunden/.test(x.name)), s = L.find(x => x.name === 'Stressiger Tag'); A.equal(e.a, 8); A.equal(e.b, 8); A.ok(e.sc < 0); A.equal(s.a, 8);
  A.match(C.findings(S, S.nights[15]).map(f => f.title).join(), /kurz vor dem Schlafen gegessen/);
});
test('Unterbrochene Nacht zählt als eine', () => {
  const p = (a, z, m, nap, st) => ({ sleep: { interval: { startTime: a, endTime: z, endUtcOffset: '3600s' }, type: 'STAGES', metadata: { nap, mainSleep: !nap }, summary: { minutesAsleep: String(m), minutesAwake: '5' }, stages: st } });
  const a = p('2026-12-25T23:30:00Z', '2026-12-26T05:20:00Z', 344, false, [{ type: 'DEEP', startTime: '2026-12-25T23:30:00Z', endTime: '2026-12-26T00:57:00Z' }]), b = p('2026-12-26T06:20:00Z', '2026-12-26T09:00:00Z', 159, true, [{ type: 'REM', startTime: '2026-12-26T06:30:00Z', endTime: '2026-12-26T07:00:00Z' }]), c = p('2026-12-26T13:00:00Z', '2026-12-26T14:00:00Z', 55, true, []);
  const L = C.fromSleep([c, b, a]); A.equal(L.length, 2); const n = L[0]; A.equal(n.asleep, 503); A.equal(n.nap, false); A.equal(L[1].nap, true); A.equal((n.e - n.s) / C.MIN, 570); A.equal(n.awake, 70); A.deepEqual(n.st, [['D', 0, 87], ['W', 350, 60], ['R', 420, 30]]); A.ok(C.score({ ...C.empty(), nights: [n] }, n).total > 0);
});
test('Werte für Glas', () => {
  const now = C.toLocal(Date.now()), T = C.dkey(now), S = C.empty(); A.deepEqual(C.forGlas(C.demo(now), [], now), {}); A.deepEqual(C.forGlas(S, [], now), {});
  S.nights = [night(C.addDays(T, -1), 50, 476)]; A.equal(C.forGlas(S, [], now).nacht, undefined); S.nights.push(night(T, 50, 476, 4)); S.days[T] = { rhr: 60 };
  const e = now - 40 * C.MIN; for (let t = e - 60 * C.MIN; t < e; t += 5 * C.MIN) S.hr.push([t, 70, 68, 72]); const o = C.forGlas(S, [[e + 10 * C.MIN, 64], [e + 11 * C.MIN, 66]], now);
  A.equal(o.nacht.tag, T); A.equal(o.nacht.minuten, 422); A.equal(o.nacht.von, '00:50'); A.equal(o.nacht.bis, '07:56'); A.ok(o.nacht.score > 0);
  A.equal(o.herz.bpm, 66); A.equal(o.herz.ruhe, 60); A.ok(Math.abs(Date.now() - o.herz.zeit - 28 * C.MIN) < 2000); A.ok(o.herz.kurve.length <= 36 && o.herz.kurve[0] === 70 && o.herz.kurve.at(-1) === 65 && o.herz.kurve.includes(0));
  A.equal(C.forGlas(S, [], now + 5 * 36e5).herz, undefined);
});

test('Puls aus Einzelwerten und Zusammenführen ohne Verlust', () => {
  const t0 = Date.parse('2026-12-29T08:00:00Z'), p = (m, v) => ({ heartRate: { beatsPerMinute: String(v), sampleTime: { physicalTime: new Date(t0 + m * 60000).toISOString() } } }), l = C.toLocal(t0);
  const r = C.fromHrRaw([p(6, 90), p(0, 60), p(4, 70), { heartRate: {} }, {}], 300000);
  A.deepEqual(r, [[l, 65, 60, 70], [l + 300000, 90, 90, 90]]);
  const S = C.empty(); S.hr = [[l - 600000, 50], [l, 1], [l + 900000, 77]];
  C.merge(S, { hr: r }); A.deepEqual(S.hr.map(q => q[1]), [50, 65, 90, 77]);
  A.deepEqual(C.hrGaps(S.hr, l - 600000, l + 3000000, 300000), [[l - 300000, l], [l + 600000, l + 900000], [l + 1200000, l + 3000000]]);
  C.merge(S, { hr: [] }); A.equal(S.hr.length, 4);
});

test('Versionsnummer in app.js und sw.js gleich', () => {
  const r = f => require('node:fs').readFileSync(__dirname + '/' + f, 'utf8'); A.equal(r('app.js').match(/VER = (\d+)/)[1], r('sw.js').match(/schlaf-(\d+)'/)[1]);
});
