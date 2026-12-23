(function () {
  'use strict';
  const C = window.Core, X = window.Sources, $ = (s, r = document) => r.querySelector(s), KEY = 'schlafpuls', view = $('#view');
  const PREVIEW = !!window.claude || /claude/.test(location.hostname);   // Vorschau in Claude: kein Zugriff auf Google
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const nf = (v, d = 0) => v === null || v === undefined ? '–' : (+v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const now = () => C.toLocal(Date.now()), today = () => C.dkey(now());
  const fd = (k, o) => new Date(C.dms(k)).toLocaleDateString('de-DE', { timeZone: 'UTC', ...o });
  const short = k => fd(k, { day: 'numeric', month: 'numeric' }), long = k => fd(k, { weekday: 'short', day: 'numeric', month: 'long' });
  const lt = ms => C.clock((ms % C.DAY) / C.MIN);
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
  let S, idx, range = 30, hday = null, busy = false, report = null, stopLive = null, ck = null;
  try { const r = store.get(KEY); S = r ? C.clean(JSON.parse(r)) : null; } catch { S = null; }
  // Eigene Antworten aus der Beispielphase liegen getrennt und wandern später zu den echten Daten
  let own = { ans: {}, notes: {} }; try { const o = JSON.parse(store.get(KEY + '-own')); if (o) own = C.clean({ nights: [], ans: o.ans, notes: o.notes }); } catch { /* leer */ }
  const mergeOwn = () => { Object.keys(own.ans).forEach(k => { S.ans[k] = { ...S.ans[k], ...own.ans[k] }; }); Object.assign(S.notes, own.notes); };
  if (!S || S.demo) { const g = S && S.goals; S = C.demo(now()); if (g) S.goals = g; mergeOwn(); }
  const save = () => { if (!store.set(KEY, JSON.stringify(S))) toast('Speichern hat nicht geklappt. Der Browser erlaubt keinen Speicher.'); };
  const mains = () => S.nights.filter(n => !n.nap);
  let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, 5000); }

  /* ---------- Diagramme ---------- */
  const charts = new Map(), ro = new ResizeObserver(es => es.forEach(e => { const f = charts.get(e.target); if (f && e.contentRect.width !== f.w) { f.w = e.contentRect.width; f.draw(f.w); } }));
  function mount(id, draw) { const el = $('#' + id); if (!el) return; const f = { w: 0, draw: w => { if (w > 0) { el.innerHTML = ''; draw(el, w); } } }; charts.set(el, f); ro.observe(el); }
  const svg = (w, h, inner, name) => `<svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="${esc(name)}">${inner}</svg>`;
  const tipEl = $('#tip');
  function tip(e, text) { tipEl.textContent = text; tipEl.hidden = false; const r = tipEl.getBoundingClientRect(); tipEl.style.left = C.clamp(e.clientX - r.width / 2, 8, innerWidth - r.width - 8) + 'px'; tipEl.style.top = Math.max(8, e.clientY - r.height - 18) + 'px'; }
  const untip = () => { tipEl.hidden = true; };
  function hover(el, w, h, xs, text) {   // Fadenkreuz rastet auf dem nächsten Punkt ein, auch per Pfeiltaste
    const s = $('svg', el); if (!s || !xs.length) return; s.insertAdjacentHTML('beforeend', `<line class="x" y1="0" y2="${h}" stroke="#eef4f1" stroke-width="1" opacity="0"/>`); const l = $('.x', s); let i = xs.length - 1; s.tabIndex = 0;
    const show = e => { l.setAttribute('x1', xs[i]); l.setAttribute('x2', xs[i]); l.setAttribute('opacity', '.7'); tip(e, text(i)); }, off = () => { l.setAttribute('opacity', 0); untip(); };
    const at = () => { const r = s.getBoundingClientRect(); return { clientX: r.left + xs[i] / w * r.width, clientY: r.top + 30 }; };
    const mv = e => { const r = s.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * w; i = 0; xs.forEach((v, k) => { if (Math.abs(v - x) < Math.abs(xs[i] - x)) i = k; }); show(e); };
    s.addEventListener('pointermove', mv); s.addEventListener('pointerdown', mv); s.addEventListener('pointerleave', off); s.addEventListener('blur', off);
    s.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); i = C.clamp(i + d, 0, xs.length - 1); show(at()); } });
  }
  const niceStep = r => { const p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map(k => k * p).find(k => k >= r) || r; };
  function ticks(lo, hi, n = 4) { const st = niceStep((hi - lo) / n || 1), o = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) o.push(+v.toFixed(6)); return o; }
  const hourTicks = (a, z, w) => { const H = 3600000, st = [1, 2, 3, 4, 6].map(x => x * H).find(x => (z - a) / x * 52 <= w) || 6 * H, o = []; for (let t = Math.ceil(a / st) * st; t <= z; t += st) o.push(t); return o; };

  function hypno(el, w, n) {
    const CY = C.cycles(n), L = 58, h = CY.length ? 250 : 214, top = 8, rowH = 44, order = ['W', 'R', 'L', 'D'], nm = { W: 'Wach', R: 'REM', L: 'Leicht', D: 'Tief' }, len = (n.e - n.s) / C.MIN, x = m => L + (w - L) * m / len, y = t => top + order.indexOf(t) * rowH;
    let g = order.map(t => `<line x1="${L}" x2="${w}" y1="${y(t) + 18}" y2="${y(t) + 18}" stroke="#294047"/><text x="0" y="${y(t) + 23}">${nm[t]}</text>`).join('');
    n.st.forEach((s, i) => { const p = n.st[i - 1]; if (p) { const a = y(p[0]) + 18, b = y(s[0]) + 18; g += `<line x1="${x(s[1])}" x2="${x(s[1])}" y1="${a}" y2="${b}" stroke="#5d777d" stroke-width="1"/>`; } });
    n.st.forEach(s => { g += `<rect x="${x(s[1])}" y="${y(s[0]) + 3}" width="${Math.max(1.5, x(s[1] + s[2]) - x(s[1]) - 0.5)}" height="30" rx="3" fill="var(--${s[0]})"/>`; });
    hourTicks(n.s, n.e, w - L).forEach(t => { const px = x((t - n.s) / C.MIN); if (px > L + 14 && px < w - 14) g += `<text x="${px}" y="${h - 14}" text-anchor="middle">${lt(t)}</text>`; });
    if (CY.length) { g += `<text x="0" y="203">Zyklus</text>`; CY.forEach((c, i) => { const a = x(c.a) + 2, z = x(c.z) - 2; g += `<path d="M${a} 189v7H${z}v-7" fill="none" stroke="#f3e9c9" stroke-width="1.5"/>`; if (z - a > 16) g += `<text class="v" x="${(a + z) / 2}" y="213" text-anchor="middle">${i + 1}</text>`; }); }
    el.innerHTML = svg(w, h, g, 'Schlafphasen im Verlauf der Nacht');
    hover(el, w, 184, n.st.map(s => x(s[1] + s[2] / 2)), i => { const s = n.st[i]; return `${nm[s[0]]}: ${C.dur(s[2])}\n${lt(n.s + s[1] * C.MIN)} bis ${lt(n.s + (s[1] + s[2]) * C.MIN)}`; });
  }
  /* pts: [{x,y,t}] ; o: {a,z,h,col,fmt,xl:[{x,l}],L,line:{y,l},name,dots,avg} */
  function line(el, w, pts, o) {
    const L = o.L || 40, h = o.h || 170, B = 26, ys = pts.map(p => p.y).concat(o.line ? [o.line.y] : []); let lo = Math.min(...ys), hi = Math.max(...ys); const pd = Math.max((hi - lo) * 0.12, o.pad || 1); lo -= pd; hi += pd;
    const x = v => L + (w - L - 8) * (v - o.a) / Math.max(1, o.z - o.a), y = v => 6 + (h - B - 6) * (1 - (v - lo) / (hi - lo));
    let g = ticks(lo, hi).map(t => `<line x1="${L}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="#294047"/><text x="0" y="${y(t) + 4}">${nf(t, t % 1 ? 1 : 0)}</text>`).join('');
    g += (o.xl || []).map(t => { const p = x(t.x); return p < L + 12 || p > w - 14 ? '' : `<text x="${p}" y="${h - 5}" text-anchor="middle">${esc(t.l)}</text>`; }).join('');
    if (o.line) g += `<line x1="${L}" x2="${w}" y1="${y(o.line.y)}" y2="${y(o.line.y)}" stroke="#f3e9c9" stroke-dasharray="5 5"/><text class="v" x="${w}" y="${y(o.line.y) - 6}" text-anchor="end">${esc(o.line.l)}</text>`;
    let d = '', prev = null; pts.forEach(p => { d += (prev && (!o.gap || p.x - prev.x <= o.gap) ? 'L' : 'M') + x(p.x).toFixed(1) + ' ' + y(p.v ?? p.y).toFixed(1); prev = p; });
    if (o.dots) g += pts.map(p => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="${pts.length > 45 ? 2 : 3}" fill="${o.col}" opacity=".55"/>`).join('');
    g += `<path d="${d}" fill="none" stroke="${o.col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (o.mark) g += `<circle cx="${x(o.mark.x)}" cy="${y(o.mark.y)}" r="5" fill="${o.col}" stroke="#0f1c20" stroke-width="2"/><text class="v" x="${C.clamp(x(o.mark.x), L + 50, w - 50)}" y="${y(o.mark.y) + (o.mark.up ? -10 : 20)}" text-anchor="middle">${esc(o.mark.l)}</text>`;
    el.innerHTML = svg(w, h, g, o.name); hover(el, w, h - B, pts.map(p => x(p.x)), i => pts[i].t);
  }
  /* data: [{l,v,t,parts?}] */
  function bars(el, w, data, o) {
    const L = o.L || 44, h = o.h || 180, B = 26, hi = Math.max(...data.map(d => d.v || 0), o.line ? o.line.y : 0, 1) * 1.12, bw = (w - L) / data.length, y = v => 6 + (h - B - 6) * (1 - v / hi), every = Math.ceil(data.length / Math.max(2, Math.floor((w - L) / 52)));
    let g = ticks(0, hi).map(t => `<line x1="${L}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="#294047"/><text x="0" y="${y(t) + 4}">${o.tick ? o.tick(t) : nf(t)}</text>`).join('');
    data.forEach((d, i) => {
      const x = L + i * bw, gp = Math.min(6, Math.max(1.5, bw * 0.2)), W = Math.min(34, bw - gp), px = x + (bw - W) / 2; let base = 0;
      (d.parts || (d.v ? [[d.v, d.c || o.col]] : [])).forEach(([v, c], k, a) => { const y1 = y(base + v), hh = y(base) - y1 - (k ? 2 : 0); if (hh > 0) g += `<rect x="${px}" y="${y1}" width="${W}" height="${hh}" rx="${k === a.length - 1 ? Math.min(4, W / 3) : 0}" fill="${c}"/>`; base += v; });
      if ((data.length - 1 - i) % every === 0) g += `<text x="${Math.min(x + bw / 2, w - 18)}" y="${h - 5}" text-anchor="middle">${esc(d.l)}</text>`;
    });
    if (o.line) g += `<line x1="${L}" x2="${w}" y1="${y(o.line.y)}" y2="${y(o.line.y)}" stroke="#f3e9c9" stroke-dasharray="5 5"/>`;
    el.innerHTML = svg(w, h, g, o.name); hover(el, w, h - B, data.map((d, i) => L + (i + 0.5) * bw), i => data[i].t);
  }

  function clockChart(el, w, H) {   // je Nacht eine Zeile: helle Fläche = innere Nacht, Balken = echter Schlaf
    const L = 50, rh = 19, h = H.length * rh + 30, lo = Math.min(...H.map(q => Math.min(q.a, q.b))) - 20, hi = Math.max(...H.map(q => Math.max(q.z, q.w))) + 20, x = v => L + (w - L) * (v - lo) / (hi - lo); let g = '';
    const st = (hi - lo) / 120 * 50 > w - L ? 240 : 120; for (let t = Math.ceil(lo / st) * st; t < hi; t += st) { g += `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${h - 26}" stroke="#294047"/>`; if (x(t) < w - 18) g += `<text x="${x(t)}" y="${h - 6}" text-anchor="middle">${C.clock(t)}</text>`; }
    g += `<path d="${H.map((q, i) => (i ? 'L' : 'M') + x(q.a) + ' ' + i * rh + 'L' + x(q.a) + ' ' + (i + 1) * rh).join('') + [...H].reverse().map((q, i) => { const k = H.length - 1 - i; return 'L' + x(q.z) + ' ' + (k + 1) * rh + 'L' + x(q.z) + ' ' + k * rh; }).join('')}Z" fill="#f3e9c9" opacity=".2"/>`;
    H.forEach((q, i) => { g += `<text x="0" y="${i * rh + 14}">${short(q.d)}</text><rect x="${x(q.b)}" y="${i * rh + 5}" width="${x(q.w) - x(q.b)}" height="9" rx="4" fill="${q.ok ? 'var(--R)' : 'var(--W)'}"/>`; });
    el.innerHTML = svg(w, h, g, 'Schlafzeiten im Vergleich zur inneren Uhr'); const s = $('svg', el), show = e => { const r = s.getBoundingClientRect(), i = C.clamp(Math.floor((e.clientY - r.top) / rh), 0, H.length - 1), q = H[i]; tip(e, `${C.clock(q.b)} bis ${C.clock(q.w)}\n${q.ok ? 'Im Takt' : 'Neben dem Takt'}\nInnere Nacht ${C.clock(q.a)} bis ${C.clock(q.z)}\n${long(q.d)}`); };
    s.addEventListener('pointermove', show); s.addEventListener('pointerdown', show); s.addEventListener('pointerleave', untip);
  }

  /* ---------- Bausteine ---------- */
  const COL = t => t >= 88 ? '#7fd6c5' : t >= 72 ? '#f3e9c9' : t >= 55 ? '#e9b27c' : '#ff9d86';
  function ring(sc) { const R = 86, U = 2 * Math.PI * R * 0.75; return `<svg class="ring" viewBox="0 0 200 180" role="img" aria-label="Sleep Score ${sc.total} von 100, ${sc.word}"><g fill="none" stroke-width="15" stroke-linecap="round" transform="rotate(135 100 100)"><circle cx="100" cy="100" r="${R}" stroke="#294047" stroke-dasharray="${U} 999"/><circle cx="100" cy="100" r="${R}" stroke="${COL(sc.total)}" stroke-dasharray="${U * sc.total / 100} 999"/></g><text x="100" y="116" text-anchor="middle" class="rn">${sc.total}</text><text x="100" y="143" text-anchor="middle" class="rw">${sc.word}</text><text x="100" y="172" text-anchor="middle">Sleep Score</text></svg>`; }
  const scoreParts = sc => `<div class="sp">${sc.parts.map(q => `<div><span>${q.name}</span><b>${Math.round(q.r * q.max)}<small> / ${q.max}</small></b><span class="track"><i style="width:${Math.round(q.r * 100)}%;background:${COL(q.r * 100)}"></i></span><p class="small dim">${esc(q.note)}</p></div>`).join('')}</div>`;
  /* Check-in: abends gilt er für die kommende Nacht, morgens für die letzte */
  const hour = () => new Date(now()).getUTCHours(), phaseNow = () => hour() >= 17 || hour() < 4 ? 'abend' : 'morgen';
  const ckDay = p => p === 'morgen' ? today() : hour() < 4 ? today() : C.addDays(today(), 1);
  const doneCk = (p, d) => C.QS.filter(q => q.p === p && (S.ans[d] || {})[q.k] !== undefined).length;
  const PN = { abend: 'Abend-Check-in', morgen: 'Morgen-Check-in' };
  const ansText = (d, q) => { const v = (S.ans[d] || {})[q.k]; return v === undefined ? null : q.type === 'time' ? v + ' Uhr' : q.o[v] + (q.k === 'temp' && S.ans[d].grad ? `, ${nf(S.ans[d].grad, S.ans[d].grad % 1 ? 1 : 0)} °C` : ''); };
  function startCk(p, d, all) { const a = C.ask(S, p, d), A = S.ans[d] || {}; let L = all ? [...a.now, ...a.more] : a.now; if (!all) { const o = L.filter(x => A[x.q.k] === undefined); L = o.length ? o : L; } ck = { p, d, L, i: 0 }; tab = 'checkin'; render(true); }

  const fact = (big, label, sub) => `<div><div class="big">${big}</div><div class="small">${label}</div>${sub ? `<div class="small dim">${sub}</div>` : ''}</div>`;
  const ICO = { good: '<path d="M5 13l5 5 10-11"/>', warn: '<path d="M12 4v10M12 19v.5"/>', alert: '<path d="M12 3l10 18H2zM12 10v5M12 18v.3"/>' }, ICOL = { good: '#7fd6c5', warn: '#f3e9c9', alert: '#ffb09c' }, INAME = { good: 'Gut', warn: 'Hinweis', alert: 'Wichtig' };
  const finding = f => `<div class="find"><svg viewBox="0 0 24 24" fill="none" stroke="${ICOL[f.tone]}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${INAME[f.tone]}">${ICO[f.tone]}</svg><div><h3>${esc(f.title)}</h3><p>${esc(f.why)}</p><p class="do">${esc(f.todo)}</p></div></div>`;
  const vs = (v, b, u, d = 0) => b === null || v === null || v === undefined ? '' : Math.abs(v - b) < (d ? 0.15 : 1) ? 'wie sonst' : `${v > b ? '+' : '−'}${nf(Math.abs(v - b), d)}${u} zu sonst`;
  const nothing = (h, t) => `<section class="first"><h1>${h}</h1><p class="dim" style="margin:14px 0 20px">${t}</p><button class="primary" data-go="verbinden">Daten verbinden</button></section>`;

  /* ---------- Ansichten ---------- */
  function vNight() {
    const N = mains(); if (!N.length) return nothing('Noch keine Nacht', 'Verbinde dein Fitbit und trag es beim Schlafen. Am nächsten Morgen steht hier dein Bericht.');
    if (idx === undefined || idx >= N.length) idx = N.length - 1; const n = N[idx], sc = C.score(S, n), CY = C.cycles(n), cal = C.calib(S), D = S.days[n.d] || {}, m = C.stageMin(n), tot = m.R + m.L + m.D, hs = C.hasStages(n), hr = C.nightHr(S, n), fs = C.findings(S, n).slice(0, 5), p = C.tonight(S), ph = phaseNow(), cd = ckDay(ph), given = C.QS.map(q => [q, ansText(n.d, q)]).filter(q => q[1]);
    const PH = [['D', 'Tief', 13, 23, 'Erholung für Körper und Immunsystem'], ['R', 'REM', 20, 25, 'Träume, Gedächtnis, Stimmung'], ['L', 'Leicht', 50, 60, 'Der größte Teil jeder normalen Nacht']];
    const b = f => C.base(S, n, f), vit = [
      hr && fact(nf(hr.avg) + ' <small>/Min</small>', 'Puls im Schlaf', `Tiefster Wert ${nf(hr.low)}`),
      D.rhr && fact(nf(D.rhr) + ' <small>/Min</small>', 'Ruhepuls', vs(D.rhr, b('rhr'), '')),
      D.hrv && fact(nf(D.hrv) + ' <small>ms</small>', 'Herzfrequenzvariabilität', vs(D.hrv, b('hrv'), ' ms')),
      D.spo2 && fact(nf(D.spo2, 1) + ' <small>%</small>', 'Sauerstoff', 'Üblich sind 95 bis 100 %'),
      D.rr && fact(nf(D.rr, 1) + ' <small>/Min</small>', 'Atemzüge', vs(D.rr, b('rr'), '', 1)),
      C.num(D.temp) !== null && fact((D.temp >= 0 ? '+' : '−') + nf(Math.abs(D.temp), 1) + ' <small>°C</small>', 'Hauttemperatur', 'gegenüber deinem Normalwert')].filter(Boolean);
    after(() => {
      if (n.st.length) mount('hyp', (e, w) => hypno(e, w, n));
      if (hr) mount('nhr', (e, w) => line(e, w, hr.pts.map(q => ({ x: q[0], y: q[1], t: `${q[1]} Schläge/Min\n${lt(q[0])}` })), { L: 58, a: n.s, z: n.e, h: 150, col: 'var(--W)', gap: 20 * C.MIN, pad: 3, xl: hourTicks(n.s, n.e, w - 58).map(t => ({ x: t, l: lt(t) })), mark: (() => { const k = hr.pts.find(q => q[0] === hr.at); return { x: k[0], y: k[1], l: `Tiefpunkt ${lt(k[0])}` }; })(), name: 'Puls im Schlaf' }));
    });
    after(() => { if (cal.ready) mount('clk', (e, w) => clockChart(e, w, cal.H.slice(-14))); });
    return `<section class="first"><div class="row between"><div class="pager"><button data-n="-1" aria-label="Nacht davor" ${idx ? '' : 'disabled'}>‹</button><span>${long(n.d)}</span><button data-n="1" aria-label="Nächste Nacht" ${idx < N.length - 1 ? '' : 'disabled'}>›</button></div>${syncBtn()}</div>
      <div class="hero">${ring(sc)}<div><h1>${esc(C.headline(S, n))}</h1><p class="sub"><b>${C.dur(n.asleep)}</b> geschlafen, von ${lt(n.s)} bis ${lt(n.e)}${CY.length ? `, in ${CY.length} ${CY.length === 1 ? 'Zyklus' : 'Zyklen'} zu rund ${Math.round(C.avg(CY.map(c => c.len)))} Minuten` : ''}</p>
      ${doneCk(ph, cd) < 3 ? `<button class="primary ckb" data-ck="${ph}">${PN[ph]} starten</button>` : ''}</div></div>
      ${n.st.length ? '<p class="cap">Schlafphasen</p><div id="hyp"></div>' : '<p class="dim" style="margin-top:20px">Für diese Nacht hat das Band keine Schlafphasen erkannt.</p>'}${hr ? '<p class="cap">Puls, Schläge pro Minute</p><div id="nhr"></div>' : ''}</section>
      <div class="two"><section><h2>So entsteht dein Score</h2>${scoreParts(sc)}</section><section><h2>Deine innere Uhr</h2>${clockBox(cal)}</section></div>
      <div class="two"><section><h2>Was heute zählt</h2>${fs.map(finding).join('')}</section>
      <section><h2>${idx === N.length - 1 ? 'Dein Plan für heute Abend' : 'Dein aktueller Abendplan'}</h2><p class="dim">${p.stepped ? `Für ${C.dur(S.goals.sleep)} Schlaf wäre ${C.clock(p.ideal)} ideal${p.extra >= 10 ? `, ${p.extra} Minuten Aufholen eingerechnet` : ''}. Du gehst sonst gegen ${C.clock(p.usual)} ins Bett, darum heute nur ein Schritt von rund 30 Minuten.` : `Passend zu ${C.dur(S.goals.sleep)} Schlaf und Aufstehen um ${C.clock(p.wake)}${p.own ? ' (aus deinem Check-in)' : ''}${p.extra >= 10 ? `, mit ${p.extra} Minuten extra zum Aufholen` : ''}.`}</p>
      <ul class="plan">${[[p.caffeine, 'Letzter Kaffee oder Energydrink'], [p.meal, 'Letzte große Mahlzeit'], [p.dim, 'Licht dimmen, Handy weglegen'], [p.bed, 'Ins Bett', 1], [p.wake, 'Aufstehen, dann ans Tageslicht']].map(q => `<li${q[2] ? ' class="on"' : ''}><b>${C.clock(q[0])}</b><span>${q[1]}</span></li>`).join('')}</ul></section></div>
      <div class="two"><section><h2>Phasen im Vergleich</h2>${hs ? PH.map(([k, name, lo, hi, w]) => `<div class="phase"><b>${name}</b><span class="track"><i style="width:${m[k] / tot * 100}%;background:var(--${k})"></i><u style="left:${lo}%;width:${hi - lo}%"></u></span><p>${C.dur(m[k])}, ${Math.round(m[k] / tot * 100)} % (üblich etwa ${lo} bis ${hi} %). ${w}.</p></div>`).join('') + '<p class="small dim">Der helle Rahmen zeigt den üblichen Bereich bei Erwachsenen. Ein Armband schätzt Phasen aus Puls und Bewegung, achte deshalb mehr auf den Verlauf über Wochen.</p>' : '<p class="dim">Dafür braucht es eine Nacht mit erkannten Phasen, meist ab etwa drei Stunden Schlaf.</p>'}
      <div class="facts" style="margin-top:22px">${fact(Math.round(C.eff(n) * 100) + ' <small>%</small>', 'Schlafeffizienz', 'Gut sind 85 % und mehr')}${fact(nf(n.awake) + ' <small>Min</small>', 'Wach in der Nacht')}${n.lat !== null ? fact(nf(n.lat) + ' <small>Min</small>', 'Zum Einschlafen') : ''}</div></section>
      <section><h2>Herz und Erholung</h2>${vit.length ? `<div class="facts">${vit.join('')}</div>` : '<p class="dim">Für diese Nacht liegen keine Messwerte vor.</p>'}</section></div>
      <section><div class="row between"><h2 style="margin:0">Deine Angaben zu dieser Nacht</h2><div class="row"><button data-ck="abend" data-day="${n.d}">Abend ${doneCk('abend', n.d) ? 'ändern' : 'nachtragen'}</button><button data-ck="morgen" data-day="${n.d}">Morgen ${doneCk('morgen', n.d) ? 'ändern' : 'ausfüllen'}</button></div></div>${given.length ? `<dl>${given.map(([q, t]) => `<div><dt>${esc(q.q)}</dt><dd>${esc(t)}</dd></div>`).join('')}</dl>` : '<p class="dim" style="margin-top:12px">Noch nichts eingetragen.</p>'}${S.notes[n.d] ? `<p class="dim" style="margin-top:12px;white-space:pre-line">Notiz: ${esc(S.notes[n.d])}</p>` : ''}</section>
      <section><p class="small dim">Der Sleep Score ist eine eigene Berechnung dieser App und weicht vom Fitbit-Wert ab. Der fehlt in Googles Schnittstelle. Die innere Uhr ist eine Schätzung aus deinen Schlafzeiten, keine Messung. Die App ersetzt keine ärztliche Beratung.</p></section>`;
  }

  function clockBox(c) {
    if (!c.ready) return `<p class="dim">Dafür braucht die App mindestens vier Nächte, bisher sind es ${c.have}.</p>`;
    const st = c.set ? 'Eingependelt' : c.pct >= 60 ? 'Fast im Takt' : 'Noch nicht eingependelt';
    return `<div class="row between" style="align-items:baseline"><h3>${st}</h3><b>${c.pct} %</b></div><span class="track" style="height:12px;margin:8px 0 12px"><i style="width:${c.pct}%"></i></span><p>Dein Körper rechnet gerade mit Schlaf von <b>${C.clock(c.a)}</b> bis <b>${C.clock(c.z)}</b>. ${c.ok} der letzten ${c.of} Nächte passten dazu.</p><p class="dim" style="margin:6px 0 14px">${c.days ? `Bis zu deiner Wunschzeit (Aufstehen um ${esc(S.goals.wake)}) dauert es noch rund ${c.days} ${c.days === 1 ? 'Nacht' : 'Nächte'}, wenn du jeden Tag höchstens 30 Minuten verschiebst.` : `Das passt zu deiner Wunschzeit, Aufstehen um ${esc(S.goals.wake)}.`}</p><div id="clk"></div><div class="legend"><span><i style="background:#454f4d"></i>Innere Nacht</span><span><i style="background:var(--R)"></i>Im Takt</span><span><i style="background:var(--W)"></i>Daneben</span></div>`;
  }

  function vCheck() {
    if (ck) {
      const { q, why } = ck.L[ck.i], A = S.ans[ck.d] || {}, v = A[q.k], ex = q.x && (q.x === 'grad' || v > 0), n = ck.p === 'morgen' && mains().find(x => x.d === ck.d);
      return `<section class="first ask"><div class="row between"><button data-ckback>${ck.i ? 'Zurück' : 'Schließen'}</button><span class="dim small">${PN[ck.p]}, ${ck.i + 1} von ${ck.L.length}</span></div><span class="track" style="margin:16px 0 34px"><i style="width:${(ck.i + 1) / ck.L.length * 100}%"></i></span>
        ${n && !ck.i ? `<p class="dim" style="margin-bottom:22px">Automatisch erkannt: ${lt(n.s)} bis ${lt(n.e)}, ${C.dur(n.asleep)} Schlaf.</p>` : ''}<h1 id="askq" tabindex="-1">${esc(q.q)}</h1>${why ? `<p class="dim" style="margin-top:10px">${esc(why)}.</p>` : ''}
        ${q.type === 'time' ? `<label style="margin-top:26px">Uhrzeit<input type="time" id="ckTime" value="${esc(v || S.goals.wake)}"></label>` : `<div class="opts">${q.o.map((o, i) => `<button data-ans="${i}" aria-pressed="${v === i}">${o}</button>`).join('')}</div>`}
        ${ex && q.x === 'grad' ? `<label style="margin-top:18px">Temperatur in °C, wenn du sie kennst<input id="ckGrad" inputmode="decimal" autocomplete="off" value="${A.grad !== undefined ? nf(A.grad, A.grad % 1 ? 1 : 0) : ''}"></label>` : ''}${ex && q.x === 'note' ? `<label style="margin-top:18px">Magst du es aufschreiben? Bleibt nur auf diesem Gerät.<textarea id="ckNote" rows="4" maxlength="1000">${esc(S.notes[ck.d] || '')}</textarea></label>` : ''}
        <div class="row between" style="margin-top:26px"><button class="link" data-ckskip>Überspringen</button>${q.type || q.x || v !== undefined ? '<button class="primary" data-cknext>Weiter</button>' : ''}</div></section>`;
    }
    const P = C.patterns(S), card = p => { const d = ckDay(p), k = doneCk(p, d); return `<section><h2>${PN[p]}</h2><p class="dim">${p === 'abend' ? 'Dein Tag, für die kommende Nacht.' : 'Deine Nacht, dein Zimmer, dein Gefühl.'} ${k ? `${k} ${k === 1 ? 'Antwort' : 'Antworten'} gespeichert.` : 'Heute noch offen.'}</p><div class="row" style="margin-top:14px"><button class="${p === phaseNow() && k < 3 ? 'primary' : ''}" data-ck="${p}">${k ? 'Weiter ausfüllen' : 'Starten'}</button><button class="link" data-ck="${p}" data-all="1">Alle Fragen</button></div></section>`; };
    const fx = f => `<div class="pat"><h3>${esc(f.name)}</h3><span class="small ${f.level > 1 ? '' : 'dim'}">${f.level > 1 ? 'Deutlich' : 'Tendenz'}</span><ul>${f.top.slice(0, 3).map(t => `<li><b style="color:${t.good ? '#7fd6c5' : '#ffb09c'}">${C.effText(t)}</b> ${t.label} <span class="dim small">${t.good ? 'besser' : 'schlechter'}</span></li>`).join('')}</ul><p class="small dim">${f.a} Nächte mit, ${f.b} ohne</p></div>`;
    return `<section class="first"><h1>Was beeinflusst deinen Schlaf?</h1><p class="dim" style="margin-top:12px">Jeden Tag bis zu fünf kurze Fragen. Welche kommen, richtet sich nach deiner letzten Nacht und danach, was die App über dich noch nicht weiß.</p></section>
      <div class="two">${phaseNow() === 'abend' ? card('abend') + card('morgen') : card('morgen') + card('abend')}</div>
      <section><h2>Deine Muster</h2>${P.best ? `<p style="margin-bottom:16px">In deinen ${P.best.count} besten Nächten bist du meist um <b>${C.clock(P.best.bed)}</b> eingeschlafen, sonst um ${C.clock(P.best.bedRest)}.</p>` : ''}${P.list.length ? `<div class="pats">${P.list.map(fx).join('')}</div><p class="small dim" style="margin-top:14px">Das sind Zusammenhänge in deinen Daten, keine Beweise. Mit jeder Antwort werden sie genauer.</p>` : '<p class="dim">Noch kein Muster erkannt. Nach etwa zwei Wochen mit Antworten sieht das meist anders aus.</p>'}
      ${P.none.length ? `<p style="margin-top:18px"><b>Bisher ohne erkennbaren Einfluss:</b> <span class="dim">${P.none.map(f => esc(f.name)).join(', ')}</span></p>` : ''}${P.open.length ? `<p style="margin-top:10px"><b>Hier fehlen noch Antworten:</b> <span class="dim">${P.open.map(f => esc(f.name)).join(', ')}</span></p>` : ''}</section>`;
  }
  /* Antwort sichern. In der Beispielphase zusätzlich getrennt ablegen. */
  function putAns(k, v) { const A = S.ans[ck.d] = S.ans[ck.d] || {}; if (v === null) delete A[k]; else A[k] = v; if (!Object.keys(A).length) delete S.ans[ck.d]; if (S.demo) { const o = own.ans[ck.d] = own.ans[ck.d] || {}; if (v === null) delete o[k]; else o[k] = v; saveOwn(); } save(); }
  const saveOwn = () => store.set(KEY + '-own', JSON.stringify({ ans: own.ans, notes: own.notes }));
  function takeExtra() {
    const t = $('#ckTime'), g = $('#ckGrad'), n = $('#ckNote');
    if (t) { if (C.parseClock(t.value) === null) { toast('Bitte eine Uhrzeit wählen.'); return false; } putAns('wake', t.value); }
    if (g) { const v = dec(g.value); if (g.value.trim() && (v === null || v < 5 || v > 40)) { toast('Bitte 5 bis 40 °C eingeben.'); return false; } putAns('grad', v); }
    if (n) { const v = n.value.trim(); if (v) S.notes[ck.d] = v; else delete S.notes[ck.d]; if (S.demo) { if (v) own.notes[ck.d] = v; else delete own.notes[ck.d]; saveOwn(); } save(); } return true;
  }
  function stepCk(by) {
    ck.i += by; if (ck.i < 0) { ck = null; return render(true); }
    if (ck.i >= ck.L.length) { const p = ck.p, t = p === 'abend' && C.tonight(S); ck = null; render(true); return toast(t ? `Gespeichert. Ins Bett um ${C.clock(t.bed)}, Aufstehen um ${C.clock(t.wake)}.` : 'Gespeichert. Danke!'); }
    render(true); $('#askq').focus({ preventScroll: true });
  }

  const rangeSeg = () => `<div class="seg" role="group" aria-label="Zeitraum">${[7, 30, 90].map(r => `<button data-range="${r}" aria-pressed="${range === r}">${r} Tage</button>`).join('')}</div>`;
  const span = () => Array.from({ length: range }, (_, i) => C.addDays(today(), i - range + 1));
  const xl = (keys, w) => { const st = Math.max(1, Math.ceil(keys.length / Math.max(2, Math.floor(w / 60)))); return keys.map((k, i) => ({ x: i, l: short(k) })).filter((_, i) => (keys.length - 1 - i) % st === 0); };
  function trend(id, keys, f, o) { const pts = keys.map((k, i) => ({ x: i, y: C.num((S.days[k] || {})[f]), k })).filter(p => p.y !== null).map(p => ({ ...p, t: `${nf(p.y, o.d)}${o.u}\n${long(p.k)}` })); if (pts.length < 2) return '<p class="dim">Noch zu wenig Messwerte in diesem Zeitraum.</p>'; after(() => mount(id, (e, w) => line(e, w, pts, { a: 0, z: keys.length - 1, col: o.col, xl: xl(keys, w), name: o.name, pad: 2, gap: 4 }))); return `<div id="${id}"></div>`; }

  function vTrend() {
    const K = span(), by = Object.fromEntries(mains().map(n => [n.d, n])), N = K.map(k => by[k]).filter(Boolean); if (!N.length) return nothing('Noch kein Verlauf', 'Sobald Nächte da sind, siehst du hier, wie sich dein Schlaf entwickelt.');
    const a = C.avg(N.map(n => n.asleep)), sc = N.map(n => C.score(S, n).total), bed = N.map(n => C.rel(n, n.s)), wk = N.map(n => C.rel(n, n.e)), hit = N.filter(n => n.asleep >= S.goals.sleep).length;
    after(() => {
      mount('tdur', (e, w) => bars(e, w, K.map(k => { const n = by[k]; if (!n) return { l: short(k), v: 0, t: `Keine Daten\n${long(k)}` }; const m = C.stageMin(n), h = C.hasStages(n); return { l: short(k), v: n.asleep / 60, parts: h ? [[m.D / 60, 'var(--D)'], [m.R / 60, 'var(--R)'], [m.L / 60, 'var(--L)']] : [[n.asleep / 60, 'var(--L)']], t: `${C.dur(n.asleep)}${h ? `\nTief ${C.dur(m.D)}\nREM ${C.dur(m.R)}\nLeicht ${C.dur(m.L)}` : ''}\n${long(k)}` }; }), { h: 230, L: 34, line: { y: S.goals.sleep / 60 }, name: 'Schlafdauer je Nacht' }));
      mount('tbed', (el, w) => {
        const L = 48, h = 220, lo = Math.min(...bed) - 25, hi = Math.max(...wk) + 25, bw = (w - L) / K.length, y = v => 4 + (h - 30) * (v - lo) / (hi - lo); let g = '';
        for (let t = Math.ceil(lo / 120) * 120; t <= hi; t += 120) g += `<line x1="${L}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="#294047"/><text x="0" y="${y(t) + 4}">${C.clock(t)}</text>`;
        const P = K.map((k, i) => ({ i, n: by[k] })).filter(p => p.n); P.forEach(p => { const W = Math.min(16, bw * 0.7); g += `<rect x="${L + (p.i + 0.5) * bw - W / 2}" y="${y(C.rel(p.n, p.n.s))}" width="${W}" height="${y(C.rel(p.n, p.n.e)) - y(C.rel(p.n, p.n.s))}" rx="${Math.min(4, W / 2)}" fill="${[0, 6].includes(C.wday(p.n.d)) ? '#f3e9c9' : '#6f8d93'}"/>`; });
        xl(K, w - L).forEach(t => { g += `<text x="${Math.min(L + (t.x + 0.5) * bw, w - 18)}" y="${h - 5}" text-anchor="middle">${t.l}</text>`; });
        el.innerHTML = svg(w, h, g, 'Einschlaf- und Aufwachzeiten'); hover(el, w, h - 26, P.map(p => L + (p.i + 0.5) * bw), i => `${lt(P[i].n.s)} bis ${lt(P[i].n.e)}\n${long(P[i].n.d)}`);
      });
      mount('tsc', (e, w) => line(e, w, N.map((n, i) => ({ x: K.indexOf(n.d), y: sc[i], t: `${sc[i]} Punkte\n${long(n.d)}` })), { a: 0, z: K.length - 1, col: '#f3e9c9', xl: xl(K, w), gap: 4, name: 'Schlafpunkte je Nacht', pad: 3 }));
    });
    return `<section class="first"><div class="row between">${rangeSeg()}</div><h1 style="margin-top:20px">Im Schnitt ${C.dur(a)} Schlaf</h1><div class="facts" style="margin:22px 0">${fact(nf(C.avg(sc)), 'Punkte im Schnitt')}${fact(`${hit} <small>von ${N.length}</small>`, 'Nächte mit erreichtem Ziel')}${fact(C.clock(C.med(bed)), 'Übliche Einschlafzeit', C.sd(bed) ? `schwankt um ±${Math.round(C.sd(bed))} Min` : '')}${fact(C.clock(C.med(wk)), 'Übliche Aufwachzeit', C.sd(wk) ? `schwankt um ±${Math.round(C.sd(wk))} Min` : '')}</div>
      <p class="cap">Schlaf pro Nacht in Stunden, gestrichelt dein Ziel</p><div id="tdur"></div><div class="legend"><span><i style="background:var(--D)"></i>Tief</span><span><i style="background:var(--R)"></i>REM</span><span><i style="background:var(--L)"></i>Leicht</span></div></section>
      <div class="two"><section><h2>Wann du schläfst</h2><div id="tbed"></div><div class="legend"><span><i style="background:#f3e9c9"></i>Wochenende</span><span><i style="background:#6f8d93"></i>Unter der Woche</span></div></section><section><h2>Punkte je Nacht</h2>${N.length > 1 ? '<div id="tsc"></div>' : '<p class="dim">Ab zwei Nächten.</p>'}</section></div>
      <div class="two"><section><h2>Ruhepuls</h2>${trend('trhr', K, 'rhr', { col: 'var(--W)', u: ' Schläge/Min', name: 'Ruhepuls' })}</section><section><h2>Herzfrequenzvariabilität in ms</h2>${trend('thrv', K, 'hrv', { col: 'var(--R)', u: ' ms', name: 'Herzfrequenzvariabilität' })}</section></div>
      <section><details><summary>Alle Nächte als Tabelle</summary><div class="scroll"><table><thead><tr><th>Nacht</th><th>Schlaf</th><th>Von, bis</th><th>Punkte</th><th>Tief</th><th>REM</th><th>Wach</th></tr></thead><tbody>${[...N].reverse().map(n => { const m = C.stageMin(n), h = C.hasStages(n); return `<tr><td>${long(n.d)}</td><td>${C.dur(n.asleep)}</td><td>${lt(n.s)}, ${lt(n.e)}</td><td>${C.score(S, n).total}</td><td>${h ? C.dur(m.D) : '–'}</td><td>${h ? C.dur(m.R) : '–'}</td><td>${C.dur(n.awake)}</td></tr>`; }).join('')}</tbody></table></div></details></section>`;
  }

  function vMove() {
    const T = today(), k = hday || T, D = S.days[k] || {}, st = D.steps || 0, G = S.goals.steps, K = span(), v = K.map(q => C.num((S.days[q] || {}).steps)), full = K.map((q, i) => [q, v[i]]).filter(q => q[1] !== null && q[0] !== T).map(q => q[1]);
    if (!Object.values(S.days).some(d => C.num(d.steps) !== null) && !S.hr.length) return nothing('Noch keine Bewegung', 'Verbinde dein Fitbit, dann erscheinen hier Schritte, Strecke und Puls.');
    let streak = 0; for (let q = (S.days[T] || {}).steps >= G ? T : C.addDays(T, -1); (S.days[q] || {}).steps >= G; q = C.addDays(q, -1)) streak++;
    const hs = S.sh.filter(h => C.dkey(h[0]) === k), hr = S.hr.filter(h => C.dkey(h[0]) === k), left = G - st, hi = hr.length ? hr.reduce((a, q) => (q[3] ?? q[1]) > (a[3] ?? a[1]) ? q : a) : null;
    after(() => {
      if (hs.length) mount('mh', (e, w) => bars(e, w, Array.from({ length: 24 }, (_, h) => { const q = hs.filter(z => new Date(z[0]).getUTCHours() === h).reduce((a, z) => a + z[1], 0); return { l: C.clock(h * 60), v: q, t: `${nf(q)} Schritte\n${C.clock(h * 60)} bis ${C.clock(h * 60 + 60)}` }; }), { col: 'var(--R)', h: 190, name: 'Schritte pro Stunde' }));
      mount('md', (e, w) => bars(e, w, K.map((q, i) => ({ l: short(q), v: v[i] || 0, c: (v[i] || 0) >= G ? 'var(--R)' : '#6f8d93', t: `${v[i] === null ? 'Keine Daten' : nf(v[i]) + ' Schritte'}\n${long(q)}` })), { h: 200, L: 48, line: { y: G }, name: 'Schritte pro Tag' }));
      if (hr.length) mount('mhr', (e, w) => line(e, w, hr.map(q => ({ x: q[0], y: q[1], t: `${q[1]} Schläge/Min\n${lt(q[0])}` })), { a: C.dms(k), z: C.dms(k) + C.DAY, h: 210, col: 'var(--W)', gap: 20 * C.MIN, pad: 4, xl: hourTicks(C.dms(k), C.dms(k) + C.DAY, w - 40).map(t => ({ x: t, l: lt(t) })), name: 'Puls im Tagesverlauf' }));
    });
    return `<section class="first"><div class="row between"><div class="pager"><button data-d="-1" aria-label="Tag davor">‹</button><span>${k === T ? 'Heute' : long(k)}</span><button data-d="1" aria-label="Nächster Tag" ${k >= T ? 'disabled' : ''}>›</button></div>${syncBtn()}</div>
      <h1 style="margin-top:18px">${nf(st)} Schritte</h1><p class="sub dim" style="margin:8px 0 12px;font-size:18px">${left <= 0 ? `Tagesziel von ${nf(G)} geschafft` : `Noch ${nf(left)} bis zu deinem Ziel, das sind etwa ${Math.max(5, Math.round(left / 100 / 5) * 5)} Minuten Gehen`}</p><span class="track" style="height:14px"><i style="width:${C.clamp(st / G) * 100}%;background:var(--R)"></i></span>
      <div class="facts" style="margin:24px 0 6px">${fact(nf(D.km, 1) + ' <small>km</small>', 'Strecke')}${fact(nf(D.kcal) + ' <small>kcal</small>', 'Verbrauch gesamt')}${fact(nf(D.azm) + ' <small>Min</small>', 'Aktivzone', 'Empfohlen sind 150 pro Woche')}${fact(`${streak} <small>${streak === 1 ? 'Tag' : 'Tage'}</small>`, 'Ziel in Folge erreicht')}</div>
      ${hs.length ? '<p class="cap">Schritte pro Stunde</p><div id="mh"></div>' : ''}</section>
      <section><h2>Puls über den Tag</h2>${hr.length ? `<div class="facts" style="margin-bottom:12px">${fact(nf(D.rhr) + ' <small>/Min</small>', 'Ruhepuls')}${fact(nf(C.avg(hr.map(q => q[1]))) + ' <small>/Min</small>', 'Im Schnitt')}${fact(nf(hi[3] ?? hi[1]) + ' <small>/Min</small>', 'Höchster Wert', 'um ' + lt(hi[0]))}</div><div id="mhr"></div>` : '<p class="dim">Für diesen Tag ist kein Pulsverlauf da. Google liefert ihn nur für die letzten 14 Tage.</p>'}
      <div class="box"><h3>Live-Puls</h3><p class="dim small" style="margin:6px 0 12px">Zeigt deinen Puls direkt per Bluetooth. Vorher in der Google-Health-App beim Fitbit das Teilen der Herzfrequenz mit Geräten einschalten.</p><div class="row"><button id="liveBtn">${stopLive ? 'Beenden' : 'Live-Puls starten'}</button><span class="live" id="live" aria-live="off"></span></div></div></section>
      <section><div class="row between" style="margin-bottom:14px"><h2 style="margin:0">Schritte pro Tag</h2>${rangeSeg()}</div><p class="dim">${full.length ? `Im Schnitt ${nf(C.avg(full))}, Ziel an ${full.filter(q => q >= G).length} von ${full.length} Tagen erreicht.` : ''}</p><div id="md"></div><div class="legend"><span><i style="background:var(--R)"></i>Ziel erreicht</span><span><i style="background:#6f8d93"></i>Darunter</span></div></section>`;
  }

  function vBody() {
    const W = S.weight, l = W[W.length - 1], from = C.dms(C.addDays(today(), 1 - range)), P = W.filter(w => w.t >= from), roll = w => C.avg(W.filter(q => q.t <= w.t && q.t > w.t - 7 * C.DAY).map(q => q.kg)), ref = l && W.filter(w => w.t <= l.t - 28 * C.DAY).pop(), ch = ref ? roll(l) - roll(ref) : null, g = S.goals, SRC = { google: 'Google Health', ble: 'Bluetooth', hand: 'Von Hand' };
    if (P.length > 1) after(() => mount('wt', (e, w) => line(e, w, P.map(q => ({ x: q.t, y: q.kg, v: roll(q), t: `${nf(q.kg, 1)} kg\nWochenmittel ${nf(roll(q), 1)} kg\n${long(C.dkey(q.t))}` })), { a: P[0].t, z: l.t, h: 240, col: 'var(--L)', dots: true, pad: 0.4, line: g.kg ? { y: g.kg, l: 'Ziel ' + nf(g.kg, 1) + ' kg' } : null, xl: hourless(P[0].t, l.t, w), name: 'Gewichtsverlauf' })));
    return `<section class="first"><h1>${l ? nf(l.kg, 1) + ' kg' : 'Noch kein Gewicht'}</h1><p class="sub dim" style="margin-top:8px;font-size:18px">${l ? `Gemessen am ${long(C.dkey(l.t))}` : 'Trag es ein oder verbinde deine Waage.'}</p>
      ${l ? `<div class="facts" style="margin:22px 0">${fact(nf(roll(l), 1) + ' <small>kg</small>', 'Mittel der letzten 7 Tage')}${ch !== null ? fact((ch > 0 ? '+' : ch < 0 ? '−' : '') + nf(Math.abs(ch), 1) + ' <small>kg</small>', 'In 4 Wochen') : ''}${l.fat ? fact(nf(l.fat, 1) + ' <small>%</small>', 'Körperfett', 'Schätzwert der Waage') : ''}${g.cm ? fact(nf(l.kg / (g.cm / 100) ** 2, 1), 'BMI', 'Normal sind 18,5 bis 25') : ''}</div>` : ''}
      ${P.length > 1 ? `<div class="row between" style="margin-top:20px">${rangeSeg()}</div><p class="cap">Punkte sind Messungen, die Linie ist das Wochenmittel</p><div id="wt"></div>` : ''}</section>
      <div class="two"><section><h2>Von der Xiaomi-Waage</h2><p class="dim">Mi Scale und Mi Body Composition Scale 1 und 2 lassen sich hier direkt versuchen. Stell dich kurz drauf, damit sie aufwacht, und tippe dann auf Verbinden.</p><div class="row" style="margin-top:14px"><button class="primary" id="scaleBtn">Waage verbinden</button><button class="link" data-go="verbinden">Anderes Modell oder automatisch</button></div><p id="scaleMsg" class="small" role="status" style="margin-top:8px"></p></section>
      <section><h2>Von Hand eintragen</h2><div class="form"><label>Gewicht in kg<input id="wKg" inputmode="decimal" autocomplete="off" placeholder="${l ? nf(l.kg, 1) : '75,0'}"></label><label>Körperfett in %, wenn bekannt<input id="wFat" inputmode="decimal" autocomplete="off"></label><button id="wAdd" class="primary">Eintragen</button></div></section></div>
      ${W.length ? `<section><details><summary>Alle Messungen</summary><div class="scroll"><table><thead><tr><th>Datum</th><th>Gewicht</th><th>Fett</th><th>Quelle</th><th></th></tr></thead><tbody>${[...W].reverse().slice(0, 100).map(w => `<tr><td>${long(C.dkey(w.t))}, ${lt(w.t)}</td><td>${nf(w.kg, 1)} kg</td><td>${w.fat ? nf(w.fat, 1) + ' %' : '–'}</td><td>${SRC[w.src]}</td><td>${w.src === 'google' ? '' : `<button data-del="${esc(w.id)}">Löschen</button>`}</td></tr>`).join('')}</tbody></table></div></details></section>` : ''}`;
  }
  const hourless = (a, z, w) => { const n = Math.max(2, Math.floor(w / 80)), d = Math.max(1, Math.ceil((z - a) / C.DAY / n)), o = []; for (let t = z; t >= a; t -= d * C.DAY) o.push({ x: t, l: short(C.dkey(t)) }); return o; };

  const syncBtn = () => S.demo ? '' : `<button data-sync ${busy ? 'disabled' : ''}>${busy ? 'Lädt …' : 'Aktualisieren'}</button>`;
  function vConnect() {
    const id = store.get(KEY + '-client') || '', g = S.goals;
    return `<section class="first"><h1>${S.demo ? 'Verbinde deine Daten' : 'Verbindungen'}</h1><p class="dim" style="margin-top:10px">${S.demo ? 'Einmal einrichten, danach reicht ein Tipp auf „Aktualisieren“.' : S.last ? `Zuletzt aktualisiert: ${long(C.dkey(S.last))}, ${lt(S.last)}.` : ''} Alles wird nur auf diesem Gerät gespeichert.</p>
      ${report ? `<div class="box"><h3 class="${report.err ? 'err' : ''}">${esc(report.title)}</h3>${report.lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}</div>` : ''}</section>
      <div class="two"><section><h2>Fitbit über Google Health</h2>${PREVIEW ? '<div class="box"><p>Das hier ist die Vorschau in Claude. Sie darf keine Google-Daten abrufen. Das klappt, sobald die App unter ihrer eigenen Adresse läuft.</p></div>' : ''}
      <ol class="steps"><li>Öffne die <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud Console</a> und lege ein Projekt an, mit demselben Google-Konto wie in der Google-Health-App.</li>
      <li><a href="https://console.cloud.google.com/apis/library/health.googleapis.com" target="_blank" rel="noopener">Google Health API</a> suchen und auf „Aktivieren“ tippen.</li>
      <li>Unter <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener">Google Auth Platform, Zielgruppe</a> „Extern“ wählen und deine eigene Adresse als Testnutzer eintragen.</li>
      <li>Unter <a href="https://console.cloud.google.com/auth/scopes" target="_blank" rel="noopener">Datenzugriff</a> die drei Leserechte zu Schlaf, Aktivität und Gesundheitswerten hinzufügen. Kopiere sie dafür als eine Zeile mit Kommas in das Feld für manuelle Einträge, sonst übernimmt Google sie nicht: <button id="copyScopes">Rechte kopieren</button><br><code>${X.SCOPES.join(', ')}</code></li>
      <li>Unter <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener">Clients</a> eine „Webanwendung“ erstellen. Als autorisierte Weiterleitungs-URI eintragen:<br><code id="uri">${PREVIEW ? 'die Adresse deiner App' : esc(X.redirect())}</code>${PREVIEW ? '' : ' <button id="copyUri">Kopieren</button>'}</li><li>Die Client-ID hier einfügen. Das Client-Secret braucht die App nicht.</li></ol>
      <label>Client-ID<input id="cid" value="${esc(id)}" autocomplete="off" spellcheck="false" placeholder="….apps.googleusercontent.com"></label><div class="row" style="margin-top:12px"><button class="primary" data-sync ${PREVIEW || busy ? 'disabled' : ''}>${busy ? 'Lädt …' : S.last ? 'Aktualisieren' : 'Mit Google verbinden'}</button></div>
      <p class="small dim" style="margin-top:12px">Google warnt beim ersten Mal, dass die App nicht überprüft ist. Das ist normal, denn sie gehört nur dir. Die Anmeldung läuft nach einer Stunde ab, dann meldet dich ein Tipp auf „Aktualisieren“ neu an.</p></section>
      <section><h2>Xiaomi-Waage</h2><p>Automatisch geht es über Health Connect: Die Waage schreibt dorthin, Google Health liest es mit, und diese App bekommt es beim Aktualisieren.</p>
      <ol class="steps"><li>Eine App installieren, die deine Waage in Health Connect schreibt. Zepp Life passt zur Mi Scale und Mi Body Composition Scale. Für die S400 gibt es zum Beispiel MiScale Sync, dafür brauchst du zusätzlich den Bluetooth-Schlüssel der Waage.</li><li>In dieser App das Schreiben von Gewicht in Health Connect erlauben.</li><li>In der Google-Health-App Health Connect verbinden und Gewicht lesen lassen.</li></ol><p class="dim small">Die Smart Scale S200 gibt Messungen laut Xiaomi nur an Xiaomi Home weiter. Trag das Gewicht dann unter „Körper“ von Hand ein.</p>
      <h2 style="margin-top:32px">Deine Ziele</h2><div class="form"><label>Schlaf<select id="gSleep">${[360, 390, 420, 450, 480, 510, 540, 570, 600].concat([360, 390, 420, 450, 480, 510, 540, 570, 600].includes(g.sleep) ? [] : [g.sleep]).map(m => `<option value="${m}" ${m === g.sleep ? 'selected' : ''}>${C.dur(m)}</option>`).join('')}</select></label><label>Aufstehen um<input id="gWake" type="time" value="${g.wake}"></label><label>Schritte am Tag<input id="gSteps" inputmode="numeric" value="${g.steps}"></label><label>Zielgewicht in kg<input id="gKg" inputmode="decimal" value="${g.kg ? nf(g.kg, 1) : ''}"></label><label>Größe in cm<input id="gCm" inputmode="numeric" value="${g.cm || ''}"></label></div></section></div>
      <section><h2>Sicherung</h2><p class="dim">Löschst du die Browserdaten, sind auch deine Einträge weg. Speichere deshalb ab und zu eine Sicherung.</p><div class="row" style="margin-top:14px">${PREVIEW ? '' : '<button id="exp">Sicherung speichern</button>'}<button id="imp">Sicherung laden</button><input type="file" id="file" accept=".json,application/json" hidden>${S.demo ? '<button id="blank">Beispieldaten ausblenden</button>' : '<button id="wipe">Alle Daten löschen</button>'}</div></section>`;
  }

  /* ---------- Rahmen ---------- */
  const TABS = [['nacht', 'Schlaf', '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.500 10.500z"/>', vNight], ['checkin', 'Check-in', '<path d="M4 5h16v11H11l-4 4v-4H4zM8.500 10.500l2.200 2.200L15.500 8"/>', vCheck], ['verlauf', 'Verlauf', '<path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/>', vTrend], ['bewegung', 'Bewegung', '<path d="M3 12h4l3-7 4 14 3-7h4"/>', vMove], ['koerper', 'Körper', '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 10a5 5 0 0 1 7 0M12 11l1.500-2.500"/>', vBody], ['verbinden', 'Verbinden', '<path d="M10 14a4 4 0 0 0 6 0l3-3a4.200 4.200 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4.200 4.200 0 0 0 6 6l1-1"/>', vConnect]];
  let tab = 'nacht', todo = []; const after = f => todo.push(f);
  $('#tabs').innerHTML = TABS.slice(0, 5).map(t => `<button data-go="${t[0]}"><svg viewBox="0 0 24 24" aria-hidden="true">${t[2]}</svg>${t[1]}</button>`).join('');
  function render(top) {
    charts.forEach((_, e) => ro.unobserve(e)); charts.clear(); untip(); todo = [];
    view.innerHTML = TABS.find(t => t[0] === tab)[3](); todo.forEach(f => f()); $('#demo').hidden = !S.demo;
    document.querySelectorAll('#tabs button, #gear').forEach(b => b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); if (top) scrollTo(0, 0);
  }
  const go = t => { tab = t; ck = null; if (location.hash.slice(1) !== t) history.replaceState(null, '', '#' + t); render(true); };
  function real() { if (S.demo) { const g = S.goals; S = C.empty(); S.goals = { ...g, kg: null, cm: null }; mergeOwn(); idx = undefined; } }   // Beispiel nie mit echten Daten mischen
  const addW = (kg, fat, src) => { real(); S.weight.push({ id: src[0] + Date.now(), t: now(), kg, fat, src }); S.weight.sort((a, b) => a.t - b.t); save(); render(); toast(`${nf(kg, 1)} kg gespeichert`); };
  const dec = s => C.num(String(s).trim().replace(',', '.'));

  async function sync() {
    if (busy) return; const id = store.get(KEY + '-client');
    if (!id) { if (tab !== 'verbinden') go('verbinden'); toast('Trag zuerst deine Client-ID ein.'); return; }
    if (!X.token()) { X.login(id); return; }
    busy = true; render();
    try {
      const first = S.demo || !S.last, r = await X.sync(first ? 90 : 14), none = r.failed.length === r.total;
      if (none) { const f = r.failed[0]; report = { err: true, title: 'Abruf fehlgeschlagen', lines: [f.status === 401 ? 'Die Anmeldung ist abgelaufen. Tippe noch einmal auf den Knopf.' : f.status === 403 ? 'Google verweigert den Zugriff. Prüfe, ob die Google Health API aktiviert ist und alle drei Rechte angehakt waren.' : 'Google war nicht erreichbar oder hat die Anfrage abgelehnt.', f.msg] }; go('verbinden'); }
      else {
        real(); C.merge(S, r.data); S.last = now(); idx = undefined; save(); const c = (r.data.nights || []).filter(n => !n.nap).length;
        report = { title: `${c} ${c === 1 ? 'Nacht' : 'Nächte'} geladen`, lines: r.failed.map(f => `${f.name} fehlt: ${f.msg}`) }; toast(report.title + (r.failed.length ? `, ${r.failed.length} Bereiche fehlen (siehe Verbinden)` : '')); if (first && c) tab = 'nacht';
      }
    } catch (e) { report = { err: true, title: 'Abruf fehlgeschlagen', lines: [e.message] }; } finally { busy = false; render(); }
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.go) return go(d.go); if (b.id === 'toConnect') return go('verbinden'); if ('sync' in d) return sync();
    if (d.n) { idx += +d.n; return render(); } if (d.d) { hday = C.addDays(hday || today(), +d.d); if (hday >= today()) hday = null; return render(); } if (d.range) { range = +d.range; return render(); }
    if (d.ck) return startCk(d.ck, d.day || ckDay(d.ck), !!d.all || !!d.day);
    if (d.ans) { const q = ck.L[ck.i].q; putAns(q.k, +d.ans); if (!q.x) return stepCk(1); const g = $('#ckGrad') && $('#ckGrad').value; render(); if (g) $('#ckGrad').value = g; $(`[data-ans="${d.ans}"]`).focus(); return; }
    if ('cknext' in d) return takeExtra() && stepCk(1); if ('ckskip' in d) return stepCk(1); if ('ckback' in d) return stepCk(-1);
    if (d.del) { const w = S.weight.find(x => x.id === d.del); S.weight = S.weight.filter(x => x !== w); save(); render(); return toast(`${nf(w.kg, 1)} kg gelöscht`); }
    if (b.id === 'wAdd') { const kg = dec($('#wKg').value), f = dec($('#wFat').value); if (!kg || kg < 20 || kg > 300) return toast('Bitte ein Gewicht zwischen 20 und 300 kg eingeben.'); if (f !== null && (f < 2 || f > 75)) return toast('Körperfett bitte zwischen 2 und 75 % eingeben.'); return addW(kg, f, 'hand'); }
    if (b.id === 'scaleBtn') {
      const m = t => { const q = $('#scaleMsg'); if (q) q.textContent = t; }; if (!X.bt()) return m(PREVIEW ? 'In der Vorschau geht Bluetooth nicht.' : 'Dieser Browser kann kein Bluetooth. Nimm Chrome auf Android.');
      try { m('Waage auswählen …'); await X.scale(r => { m(`${nf(r.kg, 2)} kg ${r.stable ? '' : 'wird gemessen …'}`); if (r.stable) addW(r.kg, null, 'ble'); }, m); } catch (x) { m(x.name === 'NotFoundError' ? 'Keine Waage ausgewählt.' : 'Verbindung nicht möglich: ' + x.message); } return;
    }
    if (b.id === 'liveBtn') {
      if (stopLive) { stopLive(); stopLive = null; return render(); } const o = t => { const q = $('#live'); if (q) q.textContent = t; };
      if (!X.bt()) return toast(PREVIEW ? 'In der Vorschau geht Bluetooth nicht.' : 'Dieser Browser kann kein Bluetooth. Nimm Chrome auf Android.');
      try { stopLive = await X.pulse(v => o(v), () => { stopLive = null; o(''); const q = $('#liveBtn'); if (q) q.textContent = 'Live-Puls starten'; }); b.textContent = 'Beenden'; } catch (x) { toast(x.name === 'NotFoundError' ? 'Kein Gerät ausgewählt.' : 'Verbindung nicht möglich: ' + x.message); } return;
    }
    if (b.id === 'copyUri' || b.id === 'copyScopes') { const uri = b.id === 'copyUri'; try { await navigator.clipboard.writeText(uri ? X.redirect() : X.SCOPES.join(', ')); toast(uri ? 'Adresse kopiert' : 'Rechte kopiert'); } catch { toast('Kopieren nicht erlaubt. Bitte markieren und kopieren.'); } return; }
    if (b.id === 'exp') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = `schlaf-sicherung-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return; }
    if (b.id === 'imp') return $('#file').click();
    if (b.id === 'blank') { real(); save(); report = null; render(true); return toast('Beispieldaten ausgeblendet'); }
    if (b.id === 'wipe') { if (b.dataset.sure) { X.logout(); own = { ans: {}, notes: {} }; saveOwn(); S = C.empty(); idx = undefined; report = null; save(); render(true); return toast('Alles gelöscht'); } b.dataset.sure = 1; b.textContent = 'Wirklich alles löschen?'; return setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Alle Daten löschen'; } }, 5000); }
  });
  document.addEventListener('change', async e => {
    const t = e.target, g = S.goals;
    if (t.id === 'file') { try { S = C.clean(JSON.parse(await t.files[0].text())); idx = undefined; save(); render(true); toast('Sicherung geladen'); } catch (x) { toast('Laden fehlgeschlagen: ' + x.message); } t.value = ''; return; }
    if (t.id === 'cid') { const v = t.value.trim(); if (v && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) return toast('Die Client-ID endet auf .apps.googleusercontent.com'); store.set(KEY + '-client', v); return toast('Client-ID gespeichert'); }
    if (!/^g[A-Z]/.test(t.id)) return; const v = dec(t.value), bad = m => { toast(m); render(); };
    if (t.id === 'gSleep') g.sleep = v; if (t.id === 'gWake') { if (C.parseClock(t.value) === null) return; g.wake = t.value; }
    if (t.id === 'gSteps') { const n = C.num(t.value.replace(/\D/g, '')); if (!n || n < 500 || n > 60000) return bad('Bitte 500 bis 60.000 Schritte.'); g.steps = n; }
    if (t.id === 'gKg') { if (v !== null && (v < 20 || v > 300)) return bad('Bitte 20 bis 300 kg.'); g.kg = v; } if (t.id === 'gCm') { if (v !== null && (v < 100 || v > 230)) return bad('Bitte 100 bis 230 cm.'); g.cm = v; }
    save(); toast('Ziel gespeichert');
  });
  addEventListener('scroll', untip, { passive: true });
  const ret = X.handleReturn(); if (ret && ret.error) { report = { err: true, title: 'Anmeldung nicht abgeschlossen', lines: [ret.error] }; tab = 'verbinden'; }
  const fromHash = () => { const h = location.hash.slice(1); if (TABS.some(t => t[0] === h)) { tab = h; return true; } };
  addEventListener('hashchange', () => { if (fromHash()) render(true); }); if (!ret) fromHash(); render();
  if (!PREVIEW && (ret ? ret.ok : X.token() && !S.demo)) sync().then(() => { if (ret && ret.missing) toast('Nicht alle Rechte waren angehakt. Es fehlen darum Daten.'); });
  if (!PREVIEW && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
