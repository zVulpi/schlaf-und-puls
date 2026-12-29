(function () {
  'use strict';
  // Rückkehr der stillen Anmeldung: Ergebnis an die App melden, sonst nichts tun
  if (window !== parent && /[#&]state=/.test(location.hash)) { parent.postMessage(location.hash, location.origin); return; }
  /* Diese Seite läuft in Chrome und soll etwas an die Android-App geben: Anmeldung oder eigene Einträge */
  const hq = new URLSearchParams(location.hash.slice(1)), give = hq.get('uebergabe');
  if (!X0() && ((hq.get('state') || '').startsWith('app') || /^[0-9a-f]{32}$/.test(give || ''))) {
    let q = location.hash.slice(1); history.replaceState(null, '', location.pathname);
    if (give) { let o = {}; try { const s = JSON.parse(localStorage.getItem('schlafpuls')) || {}, w = JSON.parse(localStorage.getItem('schlafpuls-own')) || {}; o = s.demo ? { ans: w.ans, notes: w.notes } : { ans: s.ans, notes: s.notes, goals: s.goals, weight: (s.weight || []).filter(x => x.src !== 'google') }; o.client = localStorage.getItem('schlafpuls-client'); } catch { /* nichts da */ } q = new URLSearchParams({ own: give, d: JSON.stringify(o) }); }
    const u = window.Sources.back(q); document.querySelectorAll('#tabs, #gear, #sync, #demo').forEach(e => e.remove());
    document.querySelector('#view').innerHTML = `<section class="first"><h1>${give ? 'Einträge an die App geben' : 'Anmeldung fertig'}</h1><p class="dim" style="margin:14px 0 22px">${give ? 'Übergeben werden Client-ID, Check-in-Antworten, Notizen, Ziele und von Hand eingetragene Gewichte. Deine Nächte lädt die App danach neu von Google.' : 'Weiter geht es in der App.'}</p><button class="primary" id="hand">${give ? 'An Somna übergeben' : 'Zurück zu Somna'}</button></section>`;
    document.querySelector('#hand').onclick = () => location.assign(u); if (!give) location.assign(u); return;
  }
  function X0() { return !!window.Sources.nat; }
  const C = window.Core, X = window.Sources, $ = (s, r = document) => r.querySelector(s), KEY = 'schlafpuls', view = $('#view');
  const PREVIEW = !!window.claude || /claude/.test(location.hostname);   // Vorschau in Claude: kein Zugriff auf Google
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const nf = (v, d = 0) => v === null || v === undefined ? '–' : (+v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const now = () => C.toLocal(Date.now()), today = () => C.dkey(now());
  const fd = (k, o) => new Date(C.dms(k)).toLocaleDateString('de-DE', { timeZone: 'UTC', ...o });
  const short = k => fd(k, { day: 'numeric', month: 'numeric' }), long = k => fd(k, { weekday: 'short', day: 'numeric', month: 'long' });
  const lt = ms => C.clock((ms % C.DAY) / C.MIN);
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
  let S, idx, met = null, mr = 7, moff = 0, sleepErr = null, range = 30, hday = null, busy = false, report = null, stopLive = null, ck = null;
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
    const CY = C.cycles(n), U = n.ra && n.ra.length ? 30 : 0, L = 58, h = (CY.length ? 250 : 214) + U, top = 8, rowH = 44, order = ['W', 'R', 'L', 'D'], nm = { W: 'Wach', R: 'REM', L: 'Leicht', D: 'Tief' }, len = (n.e - n.s) / C.MIN, x = m => L + (w - L) * m / len, y = t => top + order.indexOf(t) * rowH;
    let g = order.map(t => `<line x1="${L}" x2="${w}" y1="${y(t) + 18}" y2="${y(t) + 18}" stroke="#294047"/><text x="0" y="${y(t) + 23}">${nm[t]}</text>`).join('');
    n.st.forEach((s, i) => { const p = n.st[i - 1]; if (p) { const a = y(p[0]) + 18, b = y(s[0]) + 18; g += `<line x1="${x(s[1])}" x2="${x(s[1])}" y1="${a}" y2="${b}" stroke="#5d777d" stroke-width="1"/>`; } });
    n.st.forEach(s => { g += `<rect x="${x(s[1])}" y="${y(s[0]) + 3}" width="${Math.max(1.5, x(s[1] + s[2]) - x(s[1]) - 0.5)}" height="30" rx="3" fill="var(--${s[0]})"/>`; });
    hourTicks(n.s, n.e, w - L).forEach(t => { const px = x((t - n.s) / C.MIN); if (px > L + 14 && px < w - 14) g += `<text x="${px}" y="${h - 14}" text-anchor="middle">${lt(t)}</text>`; });
    if (U) g += `<text x="0" y="203">Unruhe</text><line x1="${L}" x2="${w}" y1="198" y2="198" stroke="#294047"/>` + n.ra.filter(q => q[0] < len).map(q => `<rect x="${x(q[0])}" y="190" width="${Math.max(2, x(q[1]) - x(0))}" height="16" rx="1" fill="var(--W)"/>`).join('');
    if (CY.length) { g += `<g transform="translate(0 ${U})"><text x="0" y="203">Zyklus</text>`; CY.forEach((c, i) => { const a = x(c.a) + 2, z = x(c.z) - 2; g += `<path d="M${a} 189v7H${z}v-7" fill="none" stroke="#f3e9c9" stroke-width="1.5"/>`; if (z - a > 16) g += `<text class="v" x="${(a + z) / 2}" y="213" text-anchor="middle">${i + 1}</text>`; }); g += '</g>'; }
    el.innerHTML = svg(w, h, g, 'Schlafphasen im Verlauf der Nacht');
    hover(el, w, 184, n.st.map(s => x(s[1] + s[2] / 2)), i => { const s = n.st[i]; return `${nm[s[0]]}: ${C.dur(s[2])}\n${lt(n.s + s[1] * C.MIN)} bis ${lt(n.s + (s[1] + s[2]) * C.MIN)}`; });
  }
  const minTicks = (lo, hi) => { const st = [5, 10, 15, 30, 60, 120, 180, 240].find(q => (hi - lo) / q <= 5) || 480, o = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) o.push(v); return o; };
  /* pts: [{x,y,t}] ; o: {a,z,h,col,fmt,xl:[{x,l}],L,line:{y,l},name,dots,avg} */
  function line(el, w, pts, o) {
    const L = o.L || 40, h = o.h || 170, B = 26, ys = pts.map(p => p.y).concat(o.line ? [o.line.y] : []); let lo = Math.min(...ys), hi = Math.max(...ys); if (o.band) { lo = Math.min(lo, o.band[0]); hi = Math.max(hi, o.band[1]); } const pd = Math.max((hi - lo) * 0.12, o.pad || 1); lo -= pd; hi += pd; if (o.min0) lo = Math.max(0, lo); if (o.max !== undefined) hi = Math.min(hi, o.max);
    const cv = C.smooth(pts.map(p => ({ x: p.x, y: p.v ?? p.y })), o.gap), tk = o.min ? minTicks(lo, hi) : ticks(lo, hi), tl = t => o.min && hi >= 100 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : nf(t, t % 1 ? 1 : 0);
    const x = v => L + (w - L - 8) * (v - o.a) / Math.max(1, o.z - o.a), y = v => 6 + (h - B - 6) * (1 - (v - lo) / (hi - lo));
    let g = o.band ? `<rect x="${L}" y="${y(o.band[1])}" width="${w - L}" height="${Math.max(2, y(o.band[0]) - y(o.band[1]))}" fill="#f3e9c9" opacity=".09"/>` : ''; g += tk.map(t => `<line x1="${L}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="#294047"/><text x="0" y="${y(t) + 4}">${tl(t)}</text>`).join('');
    g += (o.xl || []).map(t => { const p = x(t.x); return p < L + 12 || p > w - 14 ? '' : `<text x="${p}" y="${h - 5}" text-anchor="middle">${esc(t.l)}</text>`; }).join('');
    if (o.line) g += `<line x1="${L}" x2="${w}" y1="${y(o.line.y)}" y2="${y(o.line.y)}" stroke="#f3e9c9" stroke-dasharray="5 5"/><text class="v" x="${w}" y="${y(o.line.y) - 6}" text-anchor="end">${esc(o.line.l)}</text>`;
    let d = '', prev = null; cv.forEach(p => { d += (prev && (!o.gap || p.x - prev.x <= o.gap) ? 'L' : 'M') + x(p.x).toFixed(1) + ' ' + y(p.y).toFixed(1); prev = p; });
    if (o.dots) g += pts.map(p => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="${pts.length > 45 ? 2 : 3}" fill="${o.col}" opacity=".55"/>`).join('');
    g += `<path d="${d}" fill="none" stroke="${o.col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    /* Fläche unter der Kurve je Abschnitt einfärben: Schlafphase oder Trainingszone */
    let fill = ''; (o.seg || []).forEach(([a, z, c]) => {
      let d = '', first = 0; const close = () => { if (d) fill += `<path d="M${x(first).toFixed(1)} ${h - B}${d}V${h - B}z" fill="${c}"/>`; d = ''; };
      for (let i = 0; i < cv.length - 1; i++) { const p = cv[i], q = cv[i + 1]; if (q.x <= a || p.x >= z || q.x === p.x) continue; if (o.gap && q.x - p.x > o.gap) { close(); continue; } const l = Math.max(a, p.x), r = Math.min(z, q.x), at = v => y(p.y + (q.y - p.y) * (v - p.x) / (q.x - p.x)).toFixed(1); if (!d) { first = l; d = `L${x(l).toFixed(1)} ${at(l)}`; } d += `L${x(r).toFixed(1)} ${at(r)}`; }
      close();
    });
    if (fill) g += `<g opacity=".72">${fill}</g>`;
    (o.strip || []).forEach(q => { g += `<rect x="${x(q[0])}" y="${h - B + 1}" width="${Math.max(1, x(q[1]) - x(q[0]))}" height="6" fill="${q[2]}"/>`; });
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
  const doneCk = (p, d) => C.QS.filter(q => q.p === p && !q.old && (S.ans[d] || {})[q.k] !== undefined).length;
  const PN = { abend: 'Abend-Check-in', morgen: 'Morgen-Check-in' };
  const ansText = (d, q) => { const v = (S.ans[d] || {})[q.k]; return v === undefined ? null : q.type === 'time' ? v + ' Uhr' : C.qText(q, v) + (q.k === 'essvor' && S.ans[d].essh ? `, ${C.ESSH.find(e => e[0] === S.ans[d].essh)[1].replace(/^U/, 'u').replace(/^Ü/, 'ü')} vorher` : '') + (q.k === 'temp' && S.ans[d].grad ? `, ${nf(S.ans[d].grad, S.ans[d].grad % 1 ? 1 : 0)} °C` : ''); };
  function startCk(p, d, all) { const a = C.ask(S, p, d), A = S.ans[d] || {}; let L = all ? [...a.now, ...a.more] : a.now; if (!all) { const o = L.filter(x => A[x.q.k] === undefined); L = o.length ? o : L; } ck = { p, d, L, i: 0 }; tab = 'checkin'; render(true); }

  const fact = (big, label, sub) => `<div><div class="big">${big}</div><div class="small">${label}</div>${sub ? `<div class="small dim">${sub}</div>` : ''}</div>`;
  const ICO = { good: '<path d="M5 13l5 5 10-11"/>', warn: '<path d="M12 4v10M12 19v.5"/>', alert: '<path d="M12 3l10 18H2zM12 10v5M12 18v.3"/>' }, ICOL = { good: '#7fd6c5', warn: '#f3e9c9', alert: '#ffb09c' }, INAME = { good: 'Gut', warn: 'Hinweis', alert: 'Wichtig' };
  const finding = f => `<div class="find"><svg viewBox="0 0 24 24" fill="none" stroke="${ICOL[f.tone]}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${INAME[f.tone]}">${ICO[f.tone]}</svg><div><h3>${esc(f.title)}</h3><p>${esc(f.why)}</p><p class="do">${esc(f.todo)}</p></div></div>`;
  const vs = (v, b, u, d = 0) => b === null || v === null || v === undefined ? '' : Math.abs(v - b) < (d ? 0.15 : 1) ? 'wie sonst' : `${v > b ? '+' : '−'}${nf(Math.abs(v - b), d)}${u} zu sonst`;
  const nothing = (h, t) => `<section class="first"><h1>${h}</h1><p class="dim" style="margin:14px 0 20px">${t}</p><button class="primary" data-go="verbinden">Daten verbinden</button></section>`;

  const chip = j => j ? `<span class="chip ${j.tone > 0 ? 'gut' : j.tone < 0 ? 'schwach' : ''}">${esc(j.left ? `Noch ${nf(j.left)}` : j.t)}</span>` : '';
  const M = k => C.METRICS.find(m => m.k === k);
  function quality(n) {
    const q = C.rest(n), P = C.series(S, M('un')), ju = C.judge(S, M('un'), P, P.findIndex(p => p.d === n.d)), e = Math.round(C.eff(n) * 100), ok = (a, t) => ({ tone: a ? 1 : 0, t }), R = [
      n.lat !== null && ['Zeit bis zum Einschlafen', C.dur(n.lat), n.lat / 60, ok(n.lat <= 30, n.lat <= 30 ? 'Im üblichen Bereich' : 'Länger als üblich')],
      ['Schlafeffizienz', e + ' %', e / 100, ok(e >= 85, e >= 85 ? 'Gut' : 'Unter 85 %')],
      ['Unruhe', q.un === null ? '–' : C.dur(q.un), (q.un || 0) / 60, ju, q.un === null ? 'Für diese Nacht hat Google keine kurzen Wachmomente geliefert.' : ju ? 'Kurze Wachmomente, an die man sich meist nicht erinnert.' : 'Kurze Wachmomente. Ab fünf weiteren Nächten vergleicht Somna mit deinem üblichen Wert.'],
      C.hasStages(n) && ['Länger wach', q.full ? `${q.full} Mal, ${C.dur(q.out)}` : 'Nie', q.out / 60, ok(q.full < 2, q.full < 2 ? 'Gut' : 'Oft unterbrochen'), 'Zählt ab fünf Minuten am Stück, ohne Einschlafen und Aufstehen.']].filter(Boolean);
    return `<div class="sp">${R.map(([a, b, w, j, t]) => `<div><span>${a}</span><b>${b}</b><span class="track"><i style="width:${Math.round(C.clamp(w) * 100)}%;background:${j && j.tone > 0 ? '#7fd6c5' : '#e9b27c'}"></i></span><p class="small dim">${chip(j)}${t ? (j ? ' ' : '') + t : ''}</p></div>`).join('')}</div>`;
  }
  /* Hinweis, solange die Nacht auf heute fehlt */
  const lack = () => { const N = mains(), h = hour(); return !S.demo && N.length && N[N.length - 1].d < today() && h >= 5 && h < 20; };
  const lackBox = () => lack() ? `<div class="box"><b>Die Nacht auf heute fehlt noch</b><p class="dim small" style="margin-top:4px">${sleepErr ? `Google hat die Schlafdaten zuletzt nicht geliefert: ${esc(sleepErr)}` : `Somna hat ${S.last ? (C.dkey(S.last) === today() ? `um ${lt(S.last)} Uhr` : `zuletzt am ${short(C.dkey(S.last))}`) : 'noch nicht'} nachgesehen. Öffne kurz Google Health, damit dein Band synchronisiert.`} Danach tippst du oben auf den Pfeil.</p></div>` : '';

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
      if (hr) mount('nhr', (e, w) => line(e, w, hr.pts.map(q => ({ x: q[0], y: q[1], t: `${q[1]} Schläge/Min\n${lt(q[0])}` })), { L: 58, a: n.s, z: n.e, h: 190, col: 'var(--ink)', gap: 20 * C.MIN, pad: 7, seg: n.st.map(s => [n.s + s[1] * C.MIN, n.s + (s[1] + s[2]) * C.MIN, s[0] === 'W' ? '#eef4f1' : `var(--${s[0]})`]), xl: hourTicks(n.s, n.e, w - 58).map(t => ({ x: t, l: lt(t) })), mark: (() => { const k = hr.pts.find(q => q[0] === hr.at); return { x: k[0], y: k[1], l: `Tiefpunkt ${lt(k[0])}` }; })(), name: 'Puls im Schlaf' }));
    });
    after(() => { if (cal.ready) mount('clk', (e, w) => clockChart(e, w, cal.H.slice(-14))); });
    return `<section class="first"><div class="row between"><div class="pager"><button data-n="-1" aria-label="Nacht davor" ${idx ? '' : 'disabled'}>‹</button><span>${long(n.d)}</span><button data-n="1" aria-label="Nächste Nacht" ${idx < N.length - 1 ? '' : 'disabled'}>›</button></div></div>${idx === N.length - 1 ? lackBox() : ''}
      <div class="hero">${ring(sc)}<div><h1>${esc(C.headline(S, n))}</h1><p class="sub"><b>${C.dur(n.asleep)}</b> geschlafen, von ${lt(n.s)} bis ${lt(n.e)}${CY.length ? `, in ${CY.length} ${CY.length === 1 ? 'Zyklus' : 'Zyklen'} zu rund ${Math.round(C.avg(CY.map(c => c.len)))} Minuten` : ''}</p>
      ${doneCk(ph, cd) < 3 ? `<button class="primary ckb" data-ck="${ph}">${PN[ph]} starten</button>` : ''}</div></div>
      ${n.st.length ? '<p class="cap">Schlafphasen</p><div id="hyp"></div>' : '<p class="dim" style="margin-top:20px">Für diese Nacht hat das Band keine Schlafphasen erkannt.</p>'}${hr ? '<p class="cap">Puls, Schläge pro Minute</p><div id="nhr"></div>' : ''}</section>
      <div class="two"><section><h2>So entsteht dein Score</h2>${scoreParts(sc)}</section><section><h2>Deine innere Uhr</h2>${clockBox(cal)}</section></div>
      <div class="two"><section><h2>Was heute zählt</h2>${fs.map(finding).join('')}</section>
      <section><h2>${idx === N.length - 1 ? 'Dein Plan für heute Abend' : 'Dein aktueller Abendplan'}</h2><p class="dim">${p.stepped ? `Für ${C.dur(S.goals.sleep)} Schlaf wäre ${C.clock(p.ideal)} ideal${p.extra >= 10 ? `, ${p.extra} Minuten Aufholen eingerechnet` : ''}. Du gehst sonst gegen ${C.clock(p.usual)} ins Bett, darum heute nur ein Schritt von rund 30 Minuten.` : `Passend zu ${C.dur(S.goals.sleep)} Schlaf und Aufstehen um ${C.clock(p.wake)}${p.own ? ' (aus deinem Check-in)' : ''}${p.extra >= 10 ? `, mit ${p.extra} Minuten extra zum Aufholen` : ''}.`}</p>
      <ul class="plan">${[[p.caffeine, 'Letzter Kaffee oder Energydrink'], [p.meal, 'Letzte große Mahlzeit'], [p.dim, 'Licht dimmen, Handy weglegen'], [p.bed, 'Ins Bett', 1], [p.wake, 'Aufstehen, dann ans Tageslicht']].map(q => `<li${q[2] ? ' class="on"' : ''}><b>${C.clock(q[0])}</b><span>${q[1]}</span></li>`).join('')}</ul></section></div>
      <div class="two"><section><h2>Schlafqualität</h2>${quality(n)}</section><section><h2>Phasen im Vergleich</h2>${hs ? PH.map(([k, name, lo, hi, w]) => `<div class="phase"><b>${name}</b><span class="track"><i style="width:${m[k] / tot * 100}%;background:var(--${k})"></i><u style="left:${lo}%;width:${hi - lo}%"></u></span><p>${C.dur(m[k])}, ${Math.round(m[k] / tot * 100)} % (üblich etwa ${lo} bis ${hi} %). ${w}.</p></div>`).join('') + '<p class="small dim">Der helle Rahmen zeigt den üblichen Bereich bei Erwachsenen. Ein Armband schätzt Phasen aus Puls und Bewegung, achte deshalb mehr auf den Verlauf über Wochen.</p>' : '<p class="dim">Dafür braucht es eine Nacht mit erkannten Phasen, meist ab etwa drei Stunden Schlaf.</p>'}</section>
      </div><section><h2>Herz und Erholung</h2>${vit.length ? `<div class="facts">${vit.join('')}</div>` : '<p class="dim">Für diese Nacht liegen keine Messwerte vor.</p>'}</section>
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
        ${q.type === 'time' ? `<label style="margin-top:26px">Uhrzeit<input type="time" id="ckTime" value="${esc(v || S.goals.wake)}"></label>` : `<div class="opts">${q.o.map((o, i) => { const z = C.qVals(q)[i]; return `<button data-ans="${z}" aria-pressed="${v === z}">${o}</button>`; }).join('')}</div>`}
        ${ex && q.x === 'grad' ? `<label style="margin-top:18px">Temperatur in °C, wenn du sie kennst<input id="ckGrad" inputmode="decimal" autocomplete="off" value="${A.grad !== undefined ? nf(A.grad, A.grad % 1 ? 1 : 0) : ''}"></label>` : ''}${ex && q.x === 'note' ? `<label style="margin-top:18px">Magst du es aufschreiben? Bleibt nur auf diesem Gerät.<textarea id="ckNote" rows="4" maxlength="1000">${esc(S.notes[ck.d] || '')}</textarea></label>` : ''}
        ${ex && q.x === 'essh' ? `<div id="mehr"><h2 style="margin:26px 0 12px">Wie lange vor dem Schlafen ungefähr?</h2><div class="stufen">${C.ESSH.map(([h, t]) => `<button data-essh="${h}" aria-pressed="${A.essh === h}">${t}</button>`).join('')}</div></div>` : ''}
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
  /* ---------- Verlauf: Kacheln und Einzelansicht ---------- */
  const WD = ['S', 'M', 'D', 'M', 'D', 'F', 'S'];
  const big = (m, p) => m.span ? `${lt(p.n.s)}<small> bis </small>${lt(p.n.e)}` : m.min ? (p.y >= 60 ? `${Math.floor(p.y / 60)}<small> Std </small>${Math.round(p.y) % 60}<small> Min</small>` : `${nf(p.y)}<small> Min</small>`) : `${m.sign ? (p.y >= 0 ? '+' : '−') + nf(Math.abs(p.y), m.dec) : nf(p.y, m.dec || 0)}${m.u ? `<small>${m.u[0] === '/' ? '' : ' '}${m.u}</small>` : ''}`;
  const txt = (m, p) => big(m, p).replace(/<[^>]+>/g, '');
  const when = d => d === today() ? 'Heute' : d === C.addDays(today(), -1) ? 'Gestern' : fd(d, { weekday: 'long' });
  /* kleine Wochenkurve ohne Achsen, der neueste Wert ist betont */
  function mini(el, w, K, P, m, sum) {
    const h = 86, B = 24, x = i => 9 + (w - 18) * i / 6, last = P[P.length - 1]; let g = '';
    if (m.span) { const a = Math.min(...P.map(p => C.rel(p.n, p.n.s))), z = Math.max(...P.map(p => C.rel(p.n, p.n.e))), y = v => 4 + (h - B - 8) * (v - a) / Math.max(1, z - a); g = P.map(p => `<rect x="${x(K.indexOf(p.d)) - 4}" y="${y(C.rel(p.n, p.n.s))}" width="8" height="${y(C.rel(p.n, p.n.e)) - y(C.rel(p.n, p.n.s))}" rx="4" fill="var(${m.col})" opacity="${p === last ? 1 : 0.5}"/>`).join(''); }
    else {
      const ys = P.map(p => p.y); let a = Math.min(...ys), z = Math.max(...ys); const pd = Math.max((z - a) * 0.1, m.tol || 1); a -= pd; z += pd; if (sum) { a = 0; z = Math.max(z, 150); } const y = v => 7 + (h - B - 14) * (1 - (v - a) / (z - a)), q = P.map(p => ({ x: K.indexOf(p.d), y: p.y }));
      if (sum) g += `<line x1="0" x2="${w}" y1="${y(150)}" y2="${y(150)}" stroke="#f3e9c9" stroke-dasharray="4 5"/>`;
      g += `<path d="${C.smooth(q).map((p, i) => (i ? 'L' : 'M') + x(p.x).toFixed(1) + ' ' + y(p.y).toFixed(1)).join('')}" fill="none" stroke="var(${m.col})" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` + q.map((p, i) => i === q.length - 1 ? `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="5" fill="var(${m.col})" stroke="#16282d" stroke-width="2"/>` : `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="2.500" fill="var(${m.col})"/>`).join('');
    }
    g += K.map((k, i) => `<text x="${x(i)}" y="${h - 5}" text-anchor="middle"${k === today() ? ' class="v"' : ''}>${WD[C.wday(k)]}</text>`).join('');
    el.innerHTML = svg(w, h, g, `${m.n}, Verlauf der Woche`);
  }
  function card(m) {
    const P = C.series(S, m), K = Array.from({ length: 7 }, (_, i) => C.addDays(today(), i - 6)), W = P.filter(p => p.d >= K[0] && p.d <= K[6]); if (!P.length) return '';
    const p = W[W.length - 1] || P[P.length - 1]; if (W.length) after(() => mount('k-' + m.k, (e, w) => mini(e, w, K, W, m)));
    return `<button class="card" data-met="${m.k}"><span>${m.n}</span><b class="${m.span ? 'lang' : ''}">${big(m, p)}</b><span class="dim small">${W.length ? when(p.d) : long(p.d)}</span><span id="k-${m.k}" class="mc"></span>${chip(C.judge(S, m, P, P.indexOf(p), today()))}</button>`;
  }
  function azCard() {
    const P = C.azWeek(S, today()), v = P[P.length - 1].y, K = Array.from({ length: 7 }, (_, i) => C.addDays(P[0].d, i)), m = { ...M('azm'), n: 'Wochenziel Aktivminuten' }; if (!Object.values(S.days).some(d => C.num(d.azm) !== null)) return '';
    after(() => mount('k-woche', (e, w) => mini(e, w, K, P, m, true)));
    return `<button class="card" data-met="azm"><span>Wochenziel</span><b>${nf(v / 1.5)}<small> %</small></b><span class="dim small">${nf(v)} von 150 Aktivminuten</span><span id="k-woche" class="mc"></span>${chip(v >= 150 ? { t: 'Ziel erreicht', tone: 1 } : { t: `Noch ${nf(150 - v)} Min`, tone: 0 })}</button>`;
  }
  /* Einzelner Messwert über Woche, Monat oder drei Monate */
  function vMetric(m) {
    const T = today(), end = C.addDays(T, -moff * mr), K = Array.from({ length: mr }, (_, i) => C.addDays(end, i - mr + 1)), A = C.series(S, m), P = A.filter(p => p.d >= K[0] && p.d <= end), pre = A.filter(p => p.d < K[0] && p.d >= C.addDays(K[0], -mr)), fin = L => L.filter(p => !(m.day && p.d === T)), Q = fin(P), mean = Q.length ? C.avg(Q.map(p => p.y)) : null, old = pre.length >= Math.min(3, mr) ? C.avg(pre.map(p => p.y)) : null, last = A[A.length - 1], j = last && C.judge(S, m, A, A.length - 1, T), week = mr === 90 && !m.span;
    const hi = Q.length && Q.reduce((a, p) => p.y > a.y ? p : a), lo = Q.length && Q.reduce((a, p) => p.y < a.y ? p : a), dl = mean !== null && old !== null ? mean - old : null, small = dl !== null && Math.abs(dl) < (m.tol || 1) / 2, per = { 7: '7 Tage', 30: '30 Tage', 90: '3 Monate' }[mr];
    let pts = (mr === 7 ? P : Q).map(p => ({ x: K.indexOf(p.d), y: p.y, t: `${txt(m, p)}\n${long(p.d)}` }));
    if (week) { const B = {}; Q.forEach(p => { const i = Math.floor((mr - 1 - K.indexOf(p.d)) / 7); (B[i] = B[i] || []).push(p); }); pts = Object.keys(B).map(Number).sort((a, b) => b - a).map(i => { const L = B[i], y = C.avg(L.map(p => p.y)), v = m.dec ? +y.toFixed(1) : Math.round(y); return { x: C.avg(L.map(p => K.indexOf(p.d))), y: v, t: `${txt(m, { y: v })} im Schnitt\n${short(L[0].d)} bis ${short(L[L.length - 1].d)}` }; }); }
    const R = j && j.R, xs = w => mr === 7 ? K.map((k, i) => ({ x: i, l: fd(k, { weekday: 'short' }).replace('.', '') })) : xl(K, w);
    if (pts.length) after(() => mount('met', (e, w) => m.span ? spanChart(e, w, K, P) : line(e, w, pts, { a: -0.3, z: mr - 0.7, h: 250, L: 44, col: `var(${m.col})`, xl: xs(w), pad: m.tol || 1, dots: mr < 90 || pts.length < 3, min: m.min, min0: !m.sign, max: m.u === '%' || m.k === 'score' ? 100 : undefined, band: R || undefined, line: m.goal ? { y: m.goal(S), l: '' } : undefined, name: `${m.n}, ${per}` })));
    const at = y => txt(m, { y: m.dec ? +y.toFixed(1) : Math.round(y) }), bed = P.map(p => C.rel(p.n || { d: p.d }, p.n ? p.n.s : 0)), wk = P.map(p => C.rel(p.n || { d: p.d }, p.n ? p.n.e : 0)), more = A.some(p => p.d < K[0]);
    return `<section class="first"><button data-met="">Alle Werte</button><h1 style="margin:20px 0 6px">${m.n}</h1>${last ? `<p class="sub zeile"><b class="wert">${big(m, last)}</b> <span class="dim">${when(last.d)}</span> ${chip(j)}</p>` : ''}
      <div class="seg voll" role="group" aria-label="Zeitraum">${[[7, 'Woche'], [30, 'Monat'], [90, '3 Monate']].map(([r, t]) => `<button data-mr="${r}" aria-pressed="${mr === r}">${t}</button>`).join('')}</div>
      <div class="pager weit"><button data-mo="1" aria-label="Zeitraum davor" ${more ? '' : 'disabled'}>‹</button><span>${short(K[0])} bis ${short(end)}</span><button data-mo="-1" aria-label="Nächster Zeitraum" ${moff ? '' : 'disabled'}>›</button></div>
      ${pts.length ? '<div id="met"></div>' : '<p class="dim" style="margin:24px 0">In diesem Zeitraum gibt es keine Messwerte.</p>'}${week && pts.length ? '<p class="small dim">Jeder Punkt ist der Schnitt einer Woche.</p>' : ''}${R && pts.length && !m.span ? `<p class="small dim">Der helle Streifen zeigt ${m.r ? 'den üblichen Bereich' : 'deinen eigenen üblichen Bereich'}.</p>` : ''}
      ${Q.length ? `<div class="facts" style="margin-top:22px">${m.span ? fact(C.clock(C.avg(bed)), 'Einschlafen im Schnitt', C.sd(bed) ? `schwankt um ±${Math.round(C.sd(bed))} Min` : '') + fact(C.clock(C.avg(wk)), 'Aufwachen im Schnitt', C.sd(wk) ? `schwankt um ±${Math.round(C.sd(wk))} Min` : '') : fact(big(m, { y: m.dec ? +mean.toFixed(1) : Math.round(mean) }), 'Im Schnitt', dl === null ? '' : small ? `wie in den ${per === '3 Monate' ? '3 Monaten' : per.replace('Tage', 'Tagen')} davor` : `davor ${at(old)}`) + (Q.length > 1 ? fact(big(m, hi), 'Höchster Wert', long(hi.d)) + fact(big(m, lo), 'Niedrigster Wert', long(lo.d)) : '')}</div>` : ''}</section>
      <section><h2>Was bedeutet das?</h2><p>${m.i}</p></section>
      ${P.length ? `<section><details><summary>Werte als Tabelle</summary><div class="scroll"><table><tbody>${[...P].reverse().map(p => `<tr><td>${long(p.d)}</td><td>${txt(m, p)}</td></tr>`).join('')}</tbody></table></div></details></section>` : ''}`;
  }
  function spanChart(el, w, K, L0) {
    const P = L0.filter(p => p.n).map(p => ({ i: K.indexOf(p.d), n: p.n })), L = 48, h = 230, lo = Math.min(...P.map(p => C.rel(p.n, p.n.s))) - 25, hi = Math.max(...P.map(p => C.rel(p.n, p.n.e))) + 25, bw = (w - L) / K.length, y = v => 4 + (h - 30) * (v - lo) / (hi - lo); let g = '';
    for (let t = Math.ceil(lo / 120) * 120; t <= hi; t += 120) g += `<line x1="${L}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="#294047"/><text x="0" y="${y(t) + 4}">${C.clock(t)}</text>`;
    P.forEach(p => { const W = Math.min(16, bw * 0.7); g += `<rect x="${L + (p.i + 0.5) * bw - W / 2}" y="${y(C.rel(p.n, p.n.s))}" width="${W}" height="${y(C.rel(p.n, p.n.e)) - y(C.rel(p.n, p.n.s))}" rx="${Math.min(8, W / 2)}" fill="${[0, 6].includes(C.wday(p.n.d)) ? '#f3e9c9' : '#6f8d93'}"/>`; });
    (K.length === 7 ? K.map((k, i) => ({ x: i, l: fd(k, { weekday: 'short' }).replace('.', '') })) : xl(K, w - L)).forEach(t => { g += `<text x="${Math.min(L + (t.x + 0.5) * bw, w - 18)}" y="${h - 5}" text-anchor="middle">${t.l}</text>`; });
    el.innerHTML = svg(w, h, g, 'Einschlaf- und Aufwachzeiten'); hover(el, w, h - 26, P.map(p => L + (p.i + 0.5) * bw), i => `${lt(P[i].n.s)} bis ${lt(P[i].n.e)}\n${long(P[i].n.d)}`);
  }

  function vTrend() {
    const m = met && M(met); if (m) return vMetric(m);
    if (!mains().length && !Object.keys(S.days).length) return nothing('Noch kein Verlauf', 'Sobald Daten da sind, siehst du hier, wie sich Schlaf, Puls und Bewegung entwickeln.');
    const K = span(), by = Object.fromEntries(mains().map(n => [n.d, n])), N = K.map(k => by[k]).filter(Boolean), hit = N.filter(n => n.asleep >= S.goals.sleep).length;
    if (N.length) after(() => mount('tdur', (e, w) => bars(e, w, K.map(k => { const n = by[k]; if (!n) return { l: short(k), v: 0, t: `Keine Daten\n${long(k)}` }; const m = C.stageMin(n), h = C.hasStages(n); return { l: short(k), v: n.asleep / 60, parts: h ? [[m.D / 60, 'var(--D)'], [m.R / 60, 'var(--R)'], [m.L / 60, 'var(--L)']] : [[n.asleep / 60, 'var(--L)']], t: `${C.dur(n.asleep)}${h ? `\nTief ${C.dur(m.D)}\nREM ${C.dur(m.R)}\nLeicht ${C.dur(m.L)}` : ''}\n${long(k)}` }; }), { h: 230, L: 34, line: { y: S.goals.sleep / 60 }, name: 'Schlafdauer je Nacht' })));
    const group = g => { const c = C.METRICS.filter(x => x.g === g).map(card).join('') + (g === 'Bewegung' ? azCard() : ''); return c ? `<h2>${g}</h2><div class="cards">${c}</div>` : ''; };
    return `<section class="first"><h1>Deine Woche</h1><p class="dim" style="margin:8px 0 24px">Tippe auf einen Wert, dann siehst du Woche, Monat und 3 Monate.</p>${['Schlaf', 'Herz und Erholung', 'Bewegung'].map(group).join('')}</section>
      <section><div class="row between" style="margin-bottom:14px"><h2 style="margin:0">Phasen pro Nacht</h2>${rangeSeg()}</div>${N.length ? `<p class="dim">Im Schnitt ${C.dur(C.avg(N.map(n => n.asleep)))} Schlaf, Ziel in ${hit} von ${N.length} Nächten erreicht.</p><p class="cap">Stunden pro Nacht, gestrichelt dein Ziel</p><div id="tdur"></div><div class="legend"><span><i style="background:var(--D)"></i>Tief</span><span><i style="background:var(--R)"></i>REM</span><span><i style="background:var(--L)"></i>Leicht</span></div>
      <details style="margin-top:14px"><summary>Alle Nächte als Tabelle</summary><div class="scroll"><table><thead><tr><th>Nacht</th><th>Schlaf</th><th>Von, bis</th><th>Punkte</th><th>Tief</th><th>REM</th><th>Wach</th><th>Unruhe</th></tr></thead><tbody>${[...N].reverse().map(n => { const m = C.stageMin(n), h = C.hasStages(n), u = C.rest(n).un; return `<tr><td>${long(n.d)}</td><td>${C.dur(n.asleep)}</td><td>${lt(n.s)}, ${lt(n.e)}</td><td>${C.score(S, n).total}</td><td>${h ? C.dur(m.D) : '–'}</td><td>${h ? C.dur(m.R) : '–'}</td><td>${C.dur(n.awake)}</td><td>${u === null ? '–' : C.dur(u)}</td></tr>`; }).join('')}</tbody></table></div></details>` : '<p class="dim">In diesem Zeitraum gibt es keine Nächte.</p>'}</section>`;
  }

  function vMove() {
    const T = today(), k = hday || T, D = S.days[k] || {}, st = D.steps || 0, G = S.goals.steps, K = span(), v = K.map(q => C.num((S.days[q] || {}).steps)), full = K.map((q, i) => [q, v[i]]).filter(q => q[1] !== null && q[0] !== T).map(q => q[1]);
    if (!Object.values(S.days).some(d => C.num(d.steps) !== null)) return nothing('Noch keine Bewegung', 'Verbinde dein Fitbit, dann erscheinen hier Schritte, und Strecke.');
    let streak = 0; for (let q = (S.days[T] || {}).steps >= G ? T : C.addDays(T, -1); (S.days[q] || {}).steps >= G; q = C.addDays(q, -1)) streak++;
    const hs = S.sh.filter(h => C.dkey(h[0]) === k), left = G - st;
    after(() => {
      if (hs.length) mount('mh', (e, w) => bars(e, w, Array.from({ length: 24 }, (_, h) => { const q = hs.filter(z => new Date(z[0]).getUTCHours() === h).reduce((a, z) => a + z[1], 0); return { l: C.clock(h * 60), v: q, t: `${nf(q)} Schritte\n${C.clock(h * 60)} bis ${C.clock(h * 60 + 60)}` }; }), { col: 'var(--R)', h: 190, name: 'Schritte pro Stunde' }));
      mount('md', (e, w) => bars(e, w, K.map((q, i) => ({ l: short(q), v: v[i] || 0, c: (v[i] || 0) >= G ? 'var(--R)' : '#6f8d93', t: `${v[i] === null ? 'Keine Daten' : nf(v[i]) + ' Schritte'}\n${long(q)}` })), { h: 200, L: 48, line: { y: G }, name: 'Schritte pro Tag' }));
    });
    return `<section class="first"><div class="row between"><div class="pager"><button data-d="-1" aria-label="Tag davor">‹</button><span>${k === T ? 'Heute' : long(k)}</span><button data-d="1" aria-label="Nächster Tag" ${k >= T ? 'disabled' : ''}>›</button></div></div>
      <button class="primary go" data-go="training" style="margin:16px 0 6px">${act ? 'Zum laufenden Training' : 'Training starten'}</button>
      <h1 style="margin-top:18px">${nf(st)} Schritte</h1><p class="sub dim" style="margin:8px 0 12px;font-size:18px">${left <= 0 ? `Tagesziel von ${nf(G)} geschafft` : `Noch ${nf(left)} bis zu deinem Ziel, das sind etwa ${Math.max(5, Math.round(left / 100 / 5) * 5)} Minuten Gehen`}</p><span class="track" style="height:14px"><i style="width:${C.clamp(st / G) * 100}%;background:var(--R)"></i></span>
      <div class="facts" style="margin:24px 0 6px">${fact(nf(D.km, 1) + ' <small>km</small>', 'Strecke')}${fact(nf(D.kcal) + ' <small>kcal</small>', 'Verbrauch gesamt')}${fact(nf(D.azm) + ' <small>Min</small>', 'Aktivzone', 'Empfohlen sind 150 pro Woche')}${fact(`${streak} <small>${streak === 1 ? 'Tag' : 'Tage'}</small>`, 'Ziel in Folge erreicht')}</div>
      ${hs.length ? '<p class="cap">Schritte pro Stunde</p><div id="mh"></div>' : ''}</section>
      <section><div class="row between" style="margin-bottom:14px"><h2 style="margin:0">Letzte Trainings</h2>${S.work.length > 3 ? '<button data-go="training">Alle</button>' : ''}</div>${S.work.length ? works(3) : '<p class="dim">Trainings, die Google Health erkennt, erscheinen hier von selbst.</p>'}</section>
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

  /* Zeit und Puls je Abschnitt, gleich für Schlafphasen und Trainingszonen: [Name, Farbe, Minuten, Puls, Zusatz] */
  function split(R) { const t = R.reduce((a, r) => a + r[2], 0) || 1; return `<div class="split">${R.map(([nm, c, m, p, x]) => `<div><b>${nm}${x ? ` <small class="dim">${x}</small>` : ''}</b><span>${m >= 1 ? C.dur(m) : m > 0 ? 'unter 1 Min' : '–'}</span><span class="track"><i style="width:${m / t * 100}%;background:${c}"></i></span><span class="dim small">${p ? `Puls ${nf(p)}` : ''}</span></div>`).join('')}</div>`; }

  /* ---------- Training ---------- */
  let act = null, sel = null, kind = 'Laufen', drawn = 0;
  try { const a = JSON.parse(store.get(KEY + '-training')); if (a && C.WORK.includes(a.type) && now() - a.s < 12 * 3600000) act = { type: a.type, s: +a.s, pts: (a.pts || []).filter(p => p[1] > 0) }; } catch { /* keins offen */ }
  const keepAct = () => store.set(KEY + '-training', JSON.stringify(act));
  const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), p = v => String(v).padStart(2, '0'); return (h ? h + ':' + p(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + p(s % 60); };
  const actW = () => ({ id: 'jetzt', type: act.type, s: act.s, e: now(), pts: C.fillPts(act.pts, cur, act.s, now()) });
  const zoneRows = r => C.ZONES.map((z, i) => [z[0], `var(--${z[1]})`, r.zones[i].min, r.zones[i].avg, i ? `ab ${r.Z.lo[i]}` : `unter ${r.Z.lo[1]}`]);
  const workChart = (e, w, W, r) => line(e, w, W.pts.map(p => ({ x: p[0], y: p[1], t: `${p[1]} Schläge/Min\n${C.ZONES[r.Z.of(p[1])][0]}\nnach ${mmss(p[0] - W.s)}` })), { a: W.s, z: W.e, h: 240, col: 'var(--ink)', gap: 90000, pad: 6, seg: r.seg.map(q => [q[0], q[1], `var(--${C.ZONES[q[2]][1]})`]), xl: (() => { const m = (W.e - W.s) / C.MIN, st = [1, 2, 5, 10, 15, 30, 60, 120].find(k => m / k * 50 <= w - 40) || 240, o = []; for (let k = 0; k <= m; k += st) o.push({ x: W.s + k * C.MIN, l: k + ' Min' }); return o; })(), name: 'Puls im Training nach Zonen' });
  const works = n => `<div class="works">${[...S.work].reverse().slice(0, n).map(w => { const r = C.workout(S, w), t = r.zones.reduce((a, q) => a + q.min, 0) || 1; return `<button data-work="${esc(w.id)}"><b>${esc(w.type)}</b><span>${C.dur(Math.max(1, (w.e - w.s) / C.MIN))}</span><span class="dim small">${long(C.dkey(w.s))}, ${lt(w.s)}</span><span class="dim small">${r.avg ? `Puls ${nf(r.avg)}` : 'Puls folgt'}</span><span class="mix">${r.zones.map((q, i) => q.min ? `<i style="width:${q.min / t * 100}%;background:var(--${C.ZONES[i][1]})"></i>` : '').join('')}</span></button>`; }).join('')}</div>`;
  function vTrain() {
    if (act) {
      after(() => { drawn = 0; paintTrain(); });
      return `<section class="first"><div class="row between"><h1>${esc(act.type)}</h1><span class="clock" id="tT"></span></div><div class="now"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C5 15.500 2.500 12 2.500 8.500A5 5 0 0 1 12 6.300 5 5 0 0 1 21.500 8.500C21.500 12 19 15.500 12 21z"/></svg><span class="bpm" id="bpm"></span><b id="tZ" class="zone"></b></div><p id="bpmT" class="dim"></p><p id="tE" class="dim" style="margin-top:16px">Die Kurve erscheint mit den ersten Werten.</p><div id="tC" style="margin-top:14px"></div><div id="tR"></div>
        <div class="row" style="margin-top:22px"><button class="primary" id="wEnd">Training beenden</button>${stopLive ? '' : '<button id="liveBtn">Band live verbinden</button>'}</div><p class="small dim" style="margin-top:14px">Der Bildschirm bleibt an, solange Somna offen ist. Verlässt du die App oder sperrst das Handy, trennt sich der Live-Puls. Dein Band misst weiter, und die fehlenden Werte kommen nach der Synchronisierung dazu.</p></section>`;
    }
    const W = S.work.find(w => w.id === sel);
    if (W) {
      const r = C.workout(S, W); if (W.pts.length > 1) after(() => mount('wc', (e, w) => workChart(e, w, W, r)));
      return `<section class="first"><button data-work="">Alle Trainings</button><h1 style="margin-top:20px">${esc(W.type)}</h1><p class="sub dim" style="margin:8px 0 18px;font-size:18px">${long(C.dkey(W.s))}, ${lt(W.s)} bis ${lt(W.e)}${W.src === 'google' ? ', aus Google Health' : ''}</p><p>${C.workText(S, W, r).join(' ')}</p>
        <div class="facts" style="margin:22px 0">${fact(mmss(W.e - W.s), 'Dauer')}${r.avg ? fact(nf(r.avg) + ' <small>/Min</small>', 'Puls im Schnitt') + (r.top ? fact(nf(r.top) + ' <small>/Min</small>', 'Höchster Puls', `${Math.round(r.top / r.Z.max * 100)} % vom Maximum`) : '') + fact(nf(r.azm) + ' <small>Min</small>', 'Aktivminuten', 'Intensiv zählt doppelt') : ''}${W.sum && W.sum.kcal ? fact(nf(W.sum.kcal) + ' <small>kcal</small>', 'Verbrauch') : ''}${W.sum && W.sum.km ? fact(nf(W.sum.km, 2) + ' <small>km</small>', 'Strecke') : ''}</div>
        ${W.pts.length > 1 && r.ms ? '<div id="wc"></div>' : ''}${r.avg ? split(zoneRows(r)) : ''}${r.ms && r.cover < 0.9 ? `<p class="small dim" style="margin-top:14px">Für ${Math.round(r.cover * 100)} % der Zeit liegen Pulswerte vor.</p>` : ''}<div class="row" style="margin-top:24px"><button id="wDel">Training löschen</button></div></section>`;
    }
    const Z = C.zones(S);
    return `<section class="first"><h1>Training</h1><p class="dim" style="margin-top:10px">Zeichnet deinen Puls auf und zeigt, in welcher Zone du trainierst.</p><div class="chips" role="group" aria-label="Art des Trainings" style="margin-top:20px">${C.WORK.map(k => `<button data-kind="${k}" aria-pressed="${k === kind}">${k}</button>`).join('')}</div>
      ${S.goals.age ? '' : '<label style="max-width:240px;margin-bottom:20px">Dein Alter, für passende Zonen<input id="gAge" inputmode="numeric" autocomplete="off"></label>'}<button class="primary go" id="wGo">Training starten</button>
      <p class="small dim" style="margin-top:14px">Für Werte in Echtzeit vorher in Google Health unter „Verbindungen“ beim Fitbit „Herzfrequenz teilen“ einschalten. Ohne das kommt der Puls mit Verzögerung.</p></section>
      <section><h2>Bisherige Trainings</h2>${S.work.length ? works(40) : '<p class="dim">Noch keins. Trainings, die Google Health erkennt, erscheinen hier von selbst.</p>'}</section>
      <section><h2>Deine Zonen</h2><dl style="margin:0">${C.ZONES.map((z, i) => `<div><dt><i class="dot" style="background:var(--${z[1]})"></i>${z[0]}</dt><dd>${i ? `ab ${Z.lo[i]}` : `unter ${Z.lo[1]}`}</dd></div>`).join('')}</dl><p class="small dim" style="margin-top:14px">${Z.google ? `Deine persönlichen Grenzen aus Google Health, Ruhepuls ${nf(Z.rhr)}, Maximalpuls etwa ${Z.max}.` : `Berechnet aus deinem Ruhepuls von ${nf(Z.rhr)} und einem geschätzten Maximalpuls von ${Z.max}${S.goals.age ? '' : ' (angenommen: 30 Jahre)'}. Dein echter Maximalpuls kann um 10 Schläge oder mehr abweichen.`}</p></section>`;
  }
  function paintTrain() {
    const b = $('#gear'), h = $('#stand'); if (act && tab !== 'training') { h.innerHTML = `<button data-go="training" class="run">Training ${mmss(now() - act.s)}</button>`; } if (!act || tab !== 'training' || !$('#tT') || !b) return;
    $('#tT').textContent = mmss(now() - act.s); paintNow(); const p = latest(), z = $('#tZ'), fresh = p && (p.live || p.min < 3), Z = C.zones(S), k = fresh ? Z.of(p.v) : -1; z.textContent = fresh ? C.ZONES[k][0] : ''; z.style.color = fresh ? `var(--${C.ZONES[k][1]})` : '';
    if (now() - drawn < 5000 || !tipEl.hidden) return; drawn = now(); const W = actW(), e = $('#tC'); if (W.pts.length < 2) return; const r = C.workout(S, W); $('#tE').hidden = true; workChart(e, e.clientWidth, W, r); $('#tR').innerHTML = split(zoneRows(r));
  }
  setInterval(() => { if (act) paintTrain(); }, 1000);
  function endTrain() {
    const w = { ...actW(), id: 'w' + act.s, full: false }; act = null; store.set(KEY + '-training', 'null'); X.awake(false); if (stopLive) { const f = stopLive; stopLive = null; f(); } if (w.e - w.s < 60000) { render(true); return toast('Unter einer Minute, nicht gespeichert.'); }
    w.full = C.workout(S, w).cover >= 0.9; S.work.push(w); S.work = S.work.slice(-80); sel = w.id; save(); render(true); fillWork();
  }
  /* Lücken in Trainings mit den Werten füllen, die das Band später an Google gibt */
  async function fillWork() {
    const L = S.work.filter(w => !w.full && (w.src === 'google' || now() - w.s < 13 * C.DAY)).slice(-5); if (S.demo || PREVIEW || !X.token()) return; let ch = false;
    for (const w of L) try { const n = w.pts.length; w.pts = C.fillPts(w.pts, await X.span(w.s, w.e), w.s, w.e); if (w.pts.length > n) ch = true; if (C.workout(S, w).cover >= 0.9 || now() - w.e > C.DAY) { w.full = true; ch = true; } } catch { /* nächstes Mal */ }
    if (ch) { save(); if ((tab === 'training' || tab === 'bewegung') && !act && tipEl.hidden && !/INPUT/.test(document.activeElement.tagName)) render(); }
  }

  /* ---------- Puls ---------- */
  let cur = [], lv = [];   // cur: Minutenwerte von Google, lv: Live-Werte per Bluetooth
  function latest() {
    const l = lv[lv.length - 1]; if (stopLive && l && now() - l[0] < 15000) return { v: l[1], live: true };
    const a = cur[cur.length - 1], h = S.hr[S.hr.length - 1], c = [a && { v: a[1], t: a[0] + C.MIN }, h && { v: h[1], t: h[0] + 5 * C.MIN }].filter(Boolean).sort((p, q) => q.t - p.t)[0];
    return c ? { v: c.v, min: Math.max(0, Math.round((now() - c.t) / C.MIN)) } : null;
  }
  const lastRhr = () => { const k = Object.keys(S.days).sort().reverse().find(d => C.num(S.days[d].rhr) !== null); return k ? S.days[k].rhr : null; };
  function nowText(p) {
    if (stopLive && waiting && !(p && p.live)) return 'Verbindung kurz weg, Somna verbindet neu …';
    if (!p) return stopLive ? 'Verbunden, warte auf den ersten Wert …' : 'Noch kein Wert da.';
    const r = lastRhr(), d = r ? Math.round(p.v - r) : null, age = p.live ? 'Live vom Band' : p.min < 2 ? 'Gerade eben' : p.min < 90 ? `Vor ${p.min} Minuten` : p.min < 1440 ? `Vor ${Math.round(p.min / 60)} Stunden` : 'Älter als ein Tag';
    return age + (d === null ? '' : d <= 5 ? `, nahe deinem Ruhepuls von ${Math.round(r)}` : `, ${d} über deinem Ruhepuls von ${Math.round(r)}`);
  }
  function paintNow() {   // aktualisiert nur die Anzeige, ohne die Seite neu aufzubauen
    const b = $('#bpm'); if (!b) return; const p = latest(); b.textContent = p ? p.v : '–'; $('#bpmT').textContent = nowText(p); $('.now').classList.toggle('on', !!(p && p.live));
    const e = $('#lvc'); if (!e) return; e.hidden = lv.length < 5; if (!e.hidden && e.clientWidth) line(e, e.clientWidth, lv.map(q => ({ x: q[0], y: q[1], t: `${q[1]} Schläge/Min` })), { a: lv[0][0], z: lv[lv.length - 1][0], h: 120, col: 'var(--W)', gap: 10000, pad: 3, name: 'Live-Puls' });
  }
  function vPulse() {
    const N = mains(), T = today(), k = hday || T; if (!S.hr.length && !cur.length && !stopLive && !X.bt()) return nothing('Noch kein Puls', 'Verbinde dein Fitbit, dann siehst du hier deinen Puls im Schlaf und am Tag.');
    if (idx === undefined || idx >= N.length) idx = Math.max(0, N.length - 1); const n = N[idx], h = n && C.pulseNight(S, n), PN2 = { D: 'Tief', R: 'REM', L: 'Leicht', W: 'Wach' }, end = S.hr.length ? S.hr[S.hr.length - 1][0] : 0;
    const hr = S.hr.concat(cur.filter(q => q[0] > end + 4 * C.MIN)).filter(q => C.dkey(q[0]) === k), D = S.days[k] || {}, hi = hr.length ? hr.reduce((a, q) => (q[3] ?? q[1]) > (a[3] ?? a[1]) ? q : a) : null, tr = N.map(x => [x, C.nightHr(S, x)]).filter(q => q[1]);
    after(() => {
      paintNow();
      if (h) mount('pn', (e, w) => line(e, w, h.pts.map(q => ({ x: q[0], y: q[1], t: `${q[1]} Schläge/Min\n${lt(q[0])}` })), { a: n.s, z: n.e, h: 240, col: 'var(--ink)', gap: 20 * C.MIN, pad: 8, seg: n.st.map(s => [n.s + s[1] * C.MIN, n.s + (s[1] + s[2]) * C.MIN, s[0] === 'W' ? '#eef4f1' : `var(--${s[0]})`]), xl: hourTicks(n.s, n.e, w - 40).map(t => ({ x: t, l: lt(t) })), mark: (() => { const q = h.pts.find(z => z[0] === h.at); return { x: q[0], y: q[1], l: `Tiefpunkt ${lt(q[0])}` }; })(), name: 'Puls im Schlaf' }));
      if (tr.length > 2) mount('pt', (e, w) => line(e, w, tr.map(([x, q], i) => ({ x: i, y: Math.round(q.avg), t: `${Math.round(q.avg)} im Schnitt\n${Math.round(q.low)} tiefster Wert\n${long(x.d)}` })), { a: 0, z: tr.length - 1, h: 180, col: 'var(--W)', dots: true, pad: 2, xl: xl(tr.map(q => q[0].d), w), name: 'Mittlerer Nachtpuls je Nacht' }));
      if (hr.length) mount('mhr', (e, w) => line(e, w, hr.map(q => ({ x: q[0], y: q[1], t: `${q[1]} Schläge/Min\n${lt(q[0])}` })), { a: C.dms(k), z: C.dms(k) + C.DAY, h: 210, col: 'var(--W)', gap: 20 * C.MIN, pad: 4, xl: hourTicks(C.dms(k), C.dms(k) + C.DAY, w - 40).map(t => ({ x: t, l: lt(t) })), name: 'Puls im Tagesverlauf' }));
    });
    return `<section class="first"><h1>Puls jetzt</h1><div class="now"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C5 15.500 2.500 12 2.500 8.500A5 5 0 0 1 12 6.300 5 5 0 0 1 21.500 8.500C21.500 12 19 15.500 12 21z"/></svg><span class="bpm" id="bpm"></span><span class="dim">Schläge<br>pro Minute</span></div><p id="bpmT"></p><div id="lvc" hidden style="margin-top:14px"></div>
      <div class="row" style="margin-top:18px"><button id="liveBtn" class="${stopLive ? '' : 'primary'}">${stopLive ? 'Live-Puls beenden' : 'Live-Puls starten'}</button></div>
      <details style="margin-top:8px"><summary>So klappt der Live-Puls</summary><p class="dim">${X.nat ? 'Einmal einrichten: Öffne in Google Health „Verbindungen“, dein Fitbit und „Herzfrequenz teilen“. Gibt es dort „Immer sichtbar“, schalte es ein. Dann muss Google Health nicht mehr offen sein. Hat es einmal geklappt, verbindet sich Somna in diesem Bereich von selbst und nach Abbrüchen neu. Verlässt du die App, trennt sie sich. Teilen kostet etwas Akku am Band.' : 'Öffne die Google-Health-App, tippe oben auf „Verbindungen“, wähle dein Fitbit und dann „Herzfrequenz teilen“. Halte das Band ans Handy, komm hierher zurück und tippe auf „Live-Puls starten“. Das Teilen kostet Akku, beende es danach wieder.'}</p></details></section>
      <section><div class="row between"><h2 style="margin:0">Puls im Schlaf</h2>${n ? `<div class="pager"><button data-n="-1" aria-label="Nacht davor" ${idx ? '' : 'disabled'}>‹</button><span>${long(n.d)}</span><button data-n="1" aria-label="Nächste Nacht" ${idx < N.length - 1 ? '' : 'disabled'}>›</button></div>` : ''}</div>
      ${h ? `<p style="margin:14px 0 18px">${h.text.join(' ')}</p><div class="facts">${fact(nf(h.avg) + ' <small>/Min</small>', 'Im Schnitt', h.usual ? `sonst ${nf(h.usual)}` : '')}${fact(nf(h.low) + ' <small>/Min</small>', 'Tiefster Wert')}</div><div id="pn" style="margin-top:20px"></div>${split(['D', 'R', 'L', 'W'].map(q => [PN2[q], q === 'W' ? '#eef4f1' : `var(--${q})`, C.stageMin(n)[q], h.by[q]]))}` : '<p class="dim" style="margin-top:14px">Für diese Nacht ist kein Pulsverlauf da. Google liefert ihn nur für die letzten 14 Tage.</p>'}
      ${tr.length > 2 ? '<p class="cap">Mittlerer Nachtpuls der letzten Nächte</p><div id="pt"></div>' : ''}</section>
      <section><div class="row between"><h2 style="margin:0">Puls am Tag</h2><div class="pager"><button data-d="-1" aria-label="Tag davor">‹</button><span>${k === T ? 'Heute' : long(k)}</span><button data-d="1" aria-label="Nächster Tag" ${k >= T ? 'disabled' : ''}>›</button></div></div>${k >= C.addDays(T, -1) ? hrLack() : ''}${hr.length ? `<div class="facts" style="margin:16px 0 12px">${D.rhr ? fact(nf(D.rhr) + ' <small>/Min</small>', 'Ruhepuls') : ''}${fact(nf(C.avg(hr.map(q => q[1]))) + ' <small>/Min</small>', 'Im Schnitt')}${fact(nf(hi[3] ?? hi[1]) + ' <small>/Min</small>', 'Höchster Wert', 'um ' + lt(hi[0]))}</div><div id="mhr"></div>` : '<p class="dim" style="margin-top:14px">Für diesen Tag ist kein Pulsverlauf da.</p>'}${hrLine()}</section>`;
  }

  let need = false;   // Glas hat gemeldet, dass die stille Anmeldung nicht geht
  function glasBox() {
    const g = X.glasState(), weg = g && g.absturz ? `<section><h2>Letzter Absturz</h2><p class="dim">Somna wurde unerwartet beendet. Kopiere den Bericht und schick ihn an Claude, dann lässt sich die Ursache finden. Er enthält nur technische Angaben.</p><button data-copy="${esc(g.absturz)}" style="background:var(--line)">Bericht kopieren</button></section>` : ''; if (!g || !g.da) return weg;
    return weg + `<section><h2>Widget in Glas</h2><p class="dim">Somna gibt diese Werte an das Widget deiner App Glas weiter. Sie bleiben auf dem Handy. Was das Widget zeigt, stellst du in Glas ein.</p><div class="chips" style="margin-bottom:10px">${[['schlaf', 'Schlaf der letzten Nacht'], ['puls', 'Herzfrequenz']].map(([k, t]) => `<button data-glas="${k}" aria-pressed="${!!g[k]}">${t}</button>`).join('')}</div><p class="small dim">${!g.job ? 'Zurzeit aktualisiert sich das Widget nur, wenn du Somna öffnest. Richte oben „Nie wieder anmelden“ ein, dann geht es auch ohne.' : g.frisch ? 'Frische Werte holt sich Glas, wenn du auf dem Startbildschirm bist. Sonst läuft im Hintergrund nichts.' : 'Installiere die neueste Version von Somna. Deine kann beim Öffnen abstürzen.'}</p></section>`;
  }
  function vConnect() {
    const id = store.get(KEY + '-client') || '', g = S.goals;
    return `<section class="first"><h1>${S.demo ? 'Verbinde deine Daten' : 'Verbindungen'}</h1><p class="dim" style="margin-top:10px">${S.demo ? 'Einmal einrichten, danach aktualisiert sich die App selbst.' : S.last ? `Zuletzt aktualisiert: ${long(C.dkey(S.last))}, ${lt(S.last)}.` : ''} Alles wird nur auf diesem Gerät gespeichert.</p>
      ${report ? `<div class="box"><h3 class="${report.err ? 'err' : ''}">${esc(report.title)}</h3>${report.lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}</div>` : ''}</section>
      ${X.nat && !id ? '<div class="box"><h3>Hast du Somna schon in Chrome benutzt?</h3><p class="dim" style="margin:6px 0 14px">Dann hol dir Client-ID und Check-in-Antworten einmal herüber. Danach meldest du dich bei Google an, und die App lädt deine Nächte.</p><button class="primary" id="chrome">Aus Chrome übernehmen</button></div>' : ''}
      <div class="two"><section><h2>Fitbit über Google Health</h2>${PREVIEW ? '<div class="box"><p>Das hier ist die Vorschau in Claude. Sie darf keine Google-Daten abrufen. Das klappt, sobald die App unter ihrer eigenen Adresse läuft.</p></div>' : ''}
      <ol class="steps"><li>Öffne die <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud Console</a> und lege ein Projekt an, mit demselben Google-Konto wie in der Google-Health-App.</li>
      <li><a href="https://console.cloud.google.com/apis/library/health.googleapis.com" target="_blank" rel="noopener">Google Health API</a> suchen und auf „Aktivieren“ tippen.</li>
      <li>Unter <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener">Google Auth Platform, Zielgruppe</a> „Extern“ wählen und deine eigene Adresse als Testnutzer eintragen.</li>
      <li>Unter <a href="https://console.cloud.google.com/auth/scopes" target="_blank" rel="noopener">Datenzugriff</a> die drei Leserechte zu Schlaf, Aktivität und Gesundheitswerten hinzufügen. Kopiere sie dafür als eine Zeile mit Kommas in das Feld für manuelle Einträge, sonst übernimmt Google sie nicht: <button id="copyScopes">Rechte kopieren</button><br><code>${X.SCOPES.join(', ')}</code></li>
      <li>Unter <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener">Clients</a> eine „Webanwendung“ erstellen. Als autorisierte Weiterleitungs-URI eintragen:<br><code id="uri">${PREVIEW ? 'die Adresse deiner App' : esc(X.redirect())}</code>${PREVIEW ? '' : ' <button id="copyUri">Kopieren</button>'}</li><li>Die Client-ID hier einfügen. Das Client-Secret braucht die App nicht.</li></ol>
      <label>Client-ID<input id="cid" value="${esc(id)}" autocomplete="off" spellcheck="false" placeholder="….apps.googleusercontent.com"></label><label style="margin-top:12px">Deine Google-Adresse, dann entfällt die Kontoauswahl<input id="gmail" type="email" value="${esc(X.mail())}" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="name@gmail.com"></label><div class="row" style="margin-top:12px"><button class="primary" data-sync ${PREVIEW || busy ? 'disabled' : ''}>${busy ? 'Lädt …' : S.last ? 'Aktualisieren' : 'Mit Google verbinden'}</button></div>
      <p class="small dim" style="margin-top:12px">Google warnt beim ersten Mal, dass die App nicht überprüft ist. Das ist normal, denn sie gehört nur dir. Solange die App offen ist, holt sie jede Minute neue Werte. Klappt das nicht von selbst, tippe oben auf den Pfeil.</p>${X.nat ? X.android() ? `<div class="box" id="auto"><h3>${need ? 'Anmeldung erneuern' : 'Automatische Anmeldung ist an'}</h3>${need ? '<p class="dim" style="margin:6px 0 10px">Das Widget in Glas kommt gerade nicht an neue Werte. Melde dich einmal neu an, dann läuft es wieder.</p><button class="primary" id="andTry">Neu anmelden</button>' : ''}</div>` : `<div class="box" id="auto"><h3>Nie wieder anmelden</h3><p class="dim" style="margin:6px 0 10px">Einmal einrichten, danach holt Somna deine Daten ohne Chrome-Fenster, auch für das Widget in Glas.</p><ol class="steps"><li><a href="https://console.cloud.google.com/auth/clients/create" target="_blank" rel="noopener">Neuen Client erstellen</a>, im selben Google-Projekt wie bisher.</li><li>Als Anwendungstyp <b>„Android“</b> wählen.</li>${[['Paketname eintragen', X.PKG], ['SHA-1-Fingerabdruck eintragen', 'E7:D6:1B:80:D2:4A:24:D9:E0:3F:16:5C:63:B4:6F:ED:3A:71:F8:99']].map(q => `<li>${q[0]}:<br><code>${q[1]}</code> <button data-copy="${q[1]}" style="background:var(--line)">Kopieren</button></li>`).join('')}<li>Auf „Erstellen“ tippen. Die neue Client-ID brauchst du nicht.</li></ol><button class="primary" id="andTry">Fertig, jetzt prüfen</button></div>` : ''}</section>
      ${glasBox()}<section><h2>Xiaomi-Waage</h2><p>Automatisch geht es über Health Connect: Die Waage schreibt dorthin, Google Health liest es mit, und diese App bekommt es beim Aktualisieren.</p>
      <ol class="steps"><li>Eine App installieren, die deine Waage in Health Connect schreibt. Zepp Life passt zur Mi Scale und Mi Body Composition Scale. Für die S400 gibt es zum Beispiel MiScale Sync, dafür brauchst du zusätzlich den Bluetooth-Schlüssel der Waage.</li><li>In dieser App das Schreiben von Gewicht in Health Connect erlauben.</li><li>In der Google-Health-App Health Connect verbinden und Gewicht lesen lassen.</li></ol><p class="dim small">Die Smart Scale S200 gibt Messungen laut Xiaomi nur an Xiaomi Home weiter. Trag das Gewicht dann unter „Körper“ von Hand ein.</p>
      <h2 style="margin-top:32px">Deine Ziele</h2><div class="form"><label>Schlaf<select id="gSleep">${[360, 390, 420, 450, 480, 510, 540, 570, 600].concat([360, 390, 420, 450, 480, 510, 540, 570, 600].includes(g.sleep) ? [] : [g.sleep]).map(m => `<option value="${m}" ${m === g.sleep ? 'selected' : ''}>${C.dur(m)}</option>`).join('')}</select></label><label>Aufstehen um<input id="gWake" type="time" value="${g.wake}"></label><label>Schritte am Tag<input id="gSteps" inputmode="numeric" value="${g.steps}"></label><label>Zielgewicht in kg<input id="gKg" inputmode="decimal" value="${g.kg ? nf(g.kg, 1) : ''}"></label><label>Alter<input id="gAge" inputmode="numeric" value="${g.age || ''}"></label><label>Größe in cm<input id="gCm" inputmode="numeric" value="${g.cm || ''}"></label></div></section></div>
      <section><h2>Sicherung</h2><p class="dim">Löschst du die Browserdaten, sind auch deine Einträge weg. Speichere deshalb ab und zu eine Sicherung.</p><div class="row" style="margin-top:14px">${PREVIEW ? '' : '<button id="exp">Sicherung speichern</button>'}<button id="imp">Sicherung laden</button><input type="file" id="file" accept=".json,application/json" hidden>${S.demo ? '<button id="blank">Beispieldaten ausblenden</button>' : '<button id="wipe">Alle Daten löschen</button>'}</div></section>`;
  }

  /* ---------- Rahmen ---------- */
  const TABS = [['nacht', 'Schlaf', '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.500 10.500z"/>', vNight], ['puls', 'Puls', '<path d="M12 20C5.500 15 3 12 3 8.500A4.700 4.700 0 0 1 12 6.500 4.700 4.700 0 0 1 21 8.500C21 12 18.500 15 12 20z"/>', vPulse], ['checkin', 'Check-in', '<path d="M4 5h16v11H11l-4 4v-4H4zM8.500 10.500l2.200 2.200L15.500 8"/>', vCheck], ['verlauf', 'Verlauf', '<path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/>', vTrend], ['bewegung', 'Bewegung', '<path d="M4 16.500V9l3.500 2L11 8l2 4 6.500 2.200a1.500 1.500 0 0 1 1 1.400v.900z M4 19.500h16.500"/>', vMove], ['koerper', 'Körper', '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 10a5 5 0 0 1 7 0M12 11l1.500-2.500"/>', vBody], ['verbinden', 'Verbinden', '<path d="M10 14a4 4 0 0 0 6 0l3-3a4.200 4.200 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4.200 4.200 0 0 0 6 6l1-1"/>', vConnect], ['training', 'Training', '', vTrain]];
  let tab = 'nacht', metY = 0, todo = []; const after = f => todo.push(f);
  $('#tabs').innerHTML = TABS.slice(0, 6).map(t => `<button data-go="${t[0]}"><svg viewBox="0 0 24 24" aria-hidden="true">${t[2]}</svg>${t[1]}</button>`).join('');
  function render(top) {
    charts.forEach((_, e) => ro.unobserve(e)); charts.clear(); untip(); todo = [];
    view.innerHTML = TABS.find(t => t[0] === tab)[3](); todo.forEach(f => f()); $('#demo').hidden = !S.demo; head();
    document.querySelectorAll('#tabs button, #gear').forEach(b => b.dataset.go === (tab === 'training' ? 'bewegung' : tab) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); if (top) { scrollTo(0, 0); view.classList.remove('neu'); void view.offsetWidth; view.classList.add('neu'); }
  }
  function head() { const b = $('#sync'); b.hidden = S.demo; b.disabled = busy; b.classList.toggle('on', busy); $('#stand').textContent = S.demo || !S.last ? '' : busy ? 'Lädt …' : C.dkey(S.last) === today() ? lt(S.last) : short(C.dkey(S.last)); if (act) paintTrain(); }
  const go = t => { tab = t; ck = null; sel = null; met = null; if (location.hash.slice(1) !== t) history.replaceState(null, '', '#' + t); render(true); if (t === 'puls') autoLive(); };
  function real() { if (S.demo) { const g = S.goals; S = C.empty(); S.goals = { ...g, kg: null, cm: null, age: null }; mergeOwn(); idx = undefined; } }   // Beispiel nie mit echten Daten mischen
  const addW = (kg, fat, src) => { real(); S.weight.push({ id: src[0] + Date.now(), t: now(), kg, fat, src }); S.weight.sort((a, b) => a.t - b.t); save(); render(); toast(`${nf(kg, 1)} kg gespeichert`); };
  const dec = s => C.num(String(s).trim().replace(',', '.'));

  const VER = 17;   // gleich der Nummer in sw.js
  function hrLine() {   // immer sichtbar, damit klar ist, welche Version läuft und was Google geliefert hat
    if (S.demo) return ''; const e = S.hr[S.hr.length - 1], i = hrInfo; return `<p class="dim small" id="tech" style="margin-top:14px">Version ${VER}. Puls gespeichert bis ${e ? `${short(C.dkey(e[0]))} ${lt(e[0] + 5 * C.MIN)}` : 'noch nie'}. ${i ? `Letzter Abruf: Zusammenfassung ${nf(i.zusammen)}, einzeln ${nf(i.einzeln)}, abgeglichen ${nf(i.abgeglichen)}.` : 'Seit dem Öffnen noch kein Pulsabruf.'}${hrErr ? ` Fehler: ${esc(hrErr)}` : ''}</p>`;
  }
  let hrErr = null, hrInfo = null;   // letzter Pulsabruf: Fehler und was Google geliefert hat
  function hrLack() {   // sagt ehrlich, wo gestern oder heute Puls fehlt
    if (S.demo || !S.last) return ''; const n = now(), a0 = C.dms(C.addDays(today(), -1)), all = C.joinHr(S.hr, cur), a = Math.max(a0, all.length ? all[0][0] : a0);
    const g = C.hrGaps(all, a, n, 90 * C.MIN).filter(q => q[1] === n || q[1] - q[0] >= 3 * 60 * C.MIN).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0]; if (!g) return '';
    const bis = t => (C.dkey(t) === today() ? 'heute ' : 'gestern ') + lt(t), st = S.sh.filter(q => q[0] >= g[0] && q[0] < g[1]).reduce((s, q) => s + q[1], 0), i = hrInfo;
    return `<div class="box" id="lack"><b>Puls fehlt: ${bis(g[0])} bis ${g[1] === n ? 'jetzt' : bis(g[1])}</b><p class="small" style="margin-top:4px">${hrErr ? `Der letzte Abruf ging schief: ${esc(hrErr)}` : !i ? 'Tippe oben auf Aktualisieren, dann sucht Somna noch einmal danach.' : `Google gibt Somna für diese Zeit keinen Puls heraus.${st ? ` Schritte sind für diese Zeit da (${nf(st)}), nur der Puls fehlt.` : ' Auch Schritte fehlen für diese Zeit. Öffne Google Health, zieh die Seite nach unten und aktualisiere danach Somna.'}`}</p></div>`;
  }
  let noQuiet = false;   // stille Anmeldung hat schon einmal nicht geklappt
  async function renew(id) { if (X.token()) return true; if (noQuiet || !navigator.onLine) return false; const ok = await X.silent(id); if (!ok) noQuiet = true; return ok; }
  const calm = () => ['nacht', 'puls', 'bewegung', 'verlauf'].includes(tab) && tipEl.hidden && document.visibilityState === 'visible';
  /* quiet: läuft im Hintergrund, ohne Anmeldeseite, Meldungen und Sprünge */
  async function sync(quiet) {
    if (busy) return; const id = store.get(KEY + '-client');
    if (quiet && (!id || S.demo)) return;
    if (!id) { if (tab !== 'verbinden') go('verbinden'); toast('Trag zuerst deine Client-ID ein.'); return; }
    busy = true; head(); if (!quiet && tab === 'verbinden') render();
    if (!await renew(id)) { busy = false; if (quiet) return head(); if (!navigator.onLine) { render(); return toast('Du bist offline.'); } if (X.nat && !X.mail() && !store.get(KEY + '-gefragt')) { store.set(KEY + '-gefragt', '1'); go('verbinden'); const m = $('#gmail'); m.scrollIntoView({ block: 'center' }); m.focus(); return toast('Trag einmal deine Google-Adresse ein, dann fragt Google nicht mehr nach dem Konto.'); } let ok = false; try { ok = await X.login(id); } catch (x) { toast(x.message); } if (ok) return sync(); render(); return; }
    try {
      const first = S.demo || !S.last, r = await X.sync(first ? 90 : 14, S.demo ? [] : S.hr), none = r.failed.length === r.total; sleepErr = (r.failed.find(f => f.name === 'Schlaf') || {}).msg || null; hrErr = (r.failed.find(f => f.name === 'Pulsverlauf') || {}).msg || null; hrInfo = r.data.hrInfo || null;
      if (none && quiet) { /* später noch einmal */ }
      else if (none) { const f = r.failed[0]; report = { err: true, title: 'Abruf fehlgeschlagen', lines: [f.status === 401 ? 'Die Anmeldung ist abgelaufen. Tippe noch einmal auf den Knopf.' : f.status === 403 ? 'Google verweigert den Zugriff. Prüfe, ob die Google Health API aktiviert ist und alle drei Rechte angehakt waren.' : 'Google war nicht erreichbar oder hat die Anfrage abgelehnt.', f.msg] }; go('verbinden'); }
      else {
        const see = idx !== undefined && idx < mains().length - 1 ? mains()[idx].d : null;
        real(); C.merge(S, r.data); S.last = now(); tellGlas(); fillWork(); idx = undefined; if (quiet && see) { const i = mains().findIndex(n => n.d === see); if (i >= 0) idx = i; } save(); const c = (r.data.nights || []).filter(n => !n.nap).length;
        report = { title: `${c} ${c === 1 ? 'Nacht' : 'Nächte'} geladen`, lines: r.failed.map(f => `${f.name} fehlt: ${f.msg}`) }; if (!quiet) toast(report.title + (r.failed.length ? `. Es fehlt: ${r.failed.map(f => f.name).join(', ')}` : '')); if (first && c) tab = 'nacht';
      }
    } catch (e) { if (!quiet) report = { err: true, title: 'Abruf fehlgeschlagen', lines: [e.message] }; } finally { busy = false; if (!quiet || calm()) render(); else head(); }
  }
  /* Solange die App offen ist: jede Minute Puls und Schritte, alle 15 Minuten alles */
  const tellGlas = () => X.glas(C.forGlas(S, cur, now()));   // Widget in der App Glas
  X.glasState(() => { if (tab === 'verbinden' && !/INPUT|SELECT/.test(document.activeElement.tagName)) render(); });
  let beatBusy = false;
  async function beat() {
    paintNow(); const id = store.get(KEY + '-client'); if (PREVIEW || S.demo || !id || busy || beatBusy || document.visibilityState !== 'visible' || !navigator.onLine) return;
    if (!S.last || now() - S.last > (lack() ? 5 : 15) * C.MIN) return sync(true);   // fehlt die letzte Nacht, öfter nachsehen
    beatBusy = true;
    try { if (await renew(id)) { const r = await X.live(), was = JSON.stringify([cur[cur.length - 1], (S.days[today()] || {}).steps]); cur = r.hr; C.merge(S, { days: r.days }); save(); tellGlas(); fillWork(); if (was !== JSON.stringify([cur[cur.length - 1], (S.days[today()] || {}).steps])) { if (tab === 'bewegung' && calm()) render(); else paintNow(); } } } catch { /* nächste Minute wieder */ } finally { beatBusy = false; }
  }
  setInterval(beat, 60000); document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { noQuiet = false; beat(); autoLive(); }
    else if (X.nat && stopLive) { const f = stopLive; stopLive = null; waiting = false; f(); if (act) keepAct(); if (tab === 'puls' || tab === 'training') render(); }   // im Hintergrund immer trennen, auch im Training. Zurück in der App verbindet autoLive() neu.
  });

  /* auto: ohne Tippen und ohne Meldungen, nur wenn es zuletzt geklappt hat */
  let linking = false, waiting = false; const AUTO = KEY + '-live', wantLive = () => !!X.nat && store.get(AUTO) === '1';
  function autoLive() { if (wantLive() && !stopLive && !linking && document.visibilityState === 'visible' && (tab === 'puls' || act)) startLive(true); }
  async function startLive(auto) {
    if (linking) return; linking = true; try { await link(auto); } finally { linking = false; }
  }
  async function link(auto) {
      if (!X.bt()) return toast(PREVIEW ? 'In der Vorschau geht Bluetooth nicht.' : 'Dieser Browser kann kein Bluetooth. Nimm Chrome auf Android.');
      const b = $('#liveBtn'); if (b) b.disabled = true;
      try { if (!auto) toast('Verbinde mit deinem Band …'); lv = []; const f = await X.pulse(v => { if (v > 0) { waiting = false; lv.push([now(), v]); lv = lv.filter(q => now() - q[0] < 5 * C.MIN); if (act) { const l = act.pts[act.pts.length - 1]; if (!l || now() - l[0] >= 5000) { act.pts.push([now(), v]); if (act.pts.length % 3 === 0) keepAct(); } } paintNow(); } }, () => { if (!stopLive) return; stopLive = null; waiting = false; toast('Verbindung zum Band getrennt.'); if (tab === 'puls' || tab === 'training') render(); }, () => { waiting = true; paintNow(); }); waiting = false; store.set(AUTO, '1'); if (X.nat && document.visibilityState !== 'visible') return f(); stopLive = f;   // erst verbunden, als die App schon im Hintergrund war
      if (tab === 'puls' || tab === 'training') render(); } catch (x) { if (b && b.isConnected) b.disabled = false; if (!auto) toast(X.nat ? x.message : x.name === 'NotFoundError' ? 'Kein Band gewählt. Ist „Herzfrequenz teilen“ in Google Health an?' : 'Verbindung nicht möglich: ' + x.message); }
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.go) return go(d.go); if (b.id === 'toConnect') return go('verbinden'); if ('sync' in d) return sync();
    if (d.n) { idx += +d.n; return render(); } if (d.d) { hday = C.addDays(hday || today(), +d.d); if (hday >= today()) hday = null; return render(); } if (d.range) { range = +d.range; return render(); }
    if (d.ck) return startCk(d.ck, d.day || ckDay(d.ck), !!d.all || !!d.day);
    if (d.ans) { const q = ck.L[ck.i].q; putAns(q.k, +d.ans); if (q.x === 'essh' && +d.ans === 0) putAns('essh', null); if (!q.x || (q.x !== 'grad' && +d.ans === 0)) return stepCk(1); const g = $('#ckGrad') && $('#ckGrad').value; render(); if (g) $('#ckGrad').value = g; $(`[data-ans="${d.ans}"]`).focus({ preventScroll: true }); const h = $('#mehr'); if (h) h.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); return; }
    if (d.essh) { putAns('essh', +d.essh); return stepCk(1); }
    if ('cknext' in d) return takeExtra() && stepCk(1); if ('ckskip' in d) return stepCk(1); if ('ckback' in d) return stepCk(-1);
    if (d.del) { const w = S.weight.find(x => x.id === d.del); S.weight = S.weight.filter(x => x !== w); save(); render(); return toast(`${nf(w.kg, 1)} kg gelöscht`); }
    if (b.id === 'wAdd') { const kg = dec($('#wKg').value), f = dec($('#wFat').value); if (!kg || kg < 20 || kg > 300) return toast('Bitte ein Gewicht zwischen 20 und 300 kg eingeben.'); if (f !== null && (f < 2 || f > 75)) return toast('Körperfett bitte zwischen 2 und 75 % eingeben.'); return addW(kg, f, 'hand'); }
    if (b.id === 'scaleBtn') {
      const m = t => { const q = $('#scaleMsg'); if (q) q.textContent = t; }; if (!X.bt()) return m(PREVIEW ? 'In der Vorschau geht Bluetooth nicht.' : 'Dieser Browser kann kein Bluetooth. Nimm Chrome auf Android.');
      try { m('Waage auswählen …'); await X.scale(r => { m(`${nf(r.kg, 2)} kg ${r.stable ? '' : 'wird gemessen …'}`); if (r.stable) addW(r.kg, null, 'ble'); }, m); } catch (x) { m(x.name === 'NotFoundError' ? 'Keine Waage ausgewählt.' : 'Verbindung nicht möglich: ' + x.message); } return;
    }
    if (d.kind) { kind = d.kind; return render(); } if ('work' in d) { sel = d.work || null; if (tab !== 'training') { const k = sel; go('training'); sel = k; } return render(true); }
    if ('met' in d) { const y = met ? 0 : scrollY; met = d.met || null; moff = 0; if (met) { metY = y; mr = 7; } render(true); if (!met) scrollTo(0, metY); return; } if (d.mr) { mr = +d.mr; moff = 0; return render(); } if (d.mo) { moff = Math.max(0, moff + +d.mo); return render(); }
    if (b.id === 'wGo') { const a = $('#gAge') && $('#gAge').value.trim(); if (a) { const v = +a; if (!(v >= 10 && v <= 100)) return toast('Bitte ein Alter zwischen 10 und 100 eingeben.'); real(); S.goals.age = Math.round(v); } real(); save(); act = { type: kind, s: now(), pts: [] }; keepAct(); X.awake(true); render(true); if (!stopLive && X.bt() && !PREVIEW) startLive(); else beat(); return; }
    if (b.id === 'wEnd') { if (b.dataset.sure) return endTrain(); b.dataset.sure = 1; b.textContent = 'Wirklich beenden?'; return setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Training beenden'; } }, 4000); }
    if (b.id === 'wDel') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Wirklich löschen?'; return; } if (/^g\d+$/.test(sel)) S.hide = [...S.hide, sel].slice(-200); S.work = S.work.filter(w => w.id !== sel); sel = null; save(); render(true); return toast('Training gelöscht'); }
    if (b.id === 'liveBtn') {
      if (stopLive) { const f = stopLive; stopLive = null; store.set(AUTO, ''); f(); return render(); } return startLive(); }
    if (b.id === 'copyUri' || b.id === 'copyScopes') { const uri = b.id === 'copyUri'; try { await navigator.clipboard.writeText(uri ? X.redirect() : X.SCOPES.join(', ')); toast(uri ? 'Adresse kopiert' : 'Rechte kopiert'); } catch { toast('Kopieren nicht erlaubt. Bitte markieren und kopieren.'); } return; }
    if (b.id === 'chrome') return X.fetchChrome();
    if (b.id === 'andTry') {
      b.disabled = true; const m = await X.tryAndroid(); if (m.token) { toast('Klappt! Du musst dich nicht mehr anmelden.'); noQuiet = need = false; return sync(); }
      if (b.isConnected) b.disabled = false; return toast(m.cancel ? 'Abgebrochen.' : `Klappt noch nicht. Google braucht nach dem Erstellen manchmal ein paar Minuten. (${m.err || 'keine Antwort'})`);
    }
    if (d.glas) { const g = X.glasState(); X.glas({ [d.glas]: !g[d.glas], ...C.forGlas(S, cur, now()) }); return toast(g[d.glas] ? 'Wird nicht mehr an Glas gesendet' : 'Wird an Glas gesendet'); }
    if (d.copy) { try { await navigator.clipboard.writeText(d.copy); toast('Kopiert'); } catch { toast('Bitte markieren und kopieren.'); } return; }
    if (b.id === 'exp' && X.nat) return X.save(`somna-sicherung-${today()}.json`, JSON.stringify(S));
    if (b.id === 'exp') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = `schlaf-sicherung-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return; }
    if (b.id === 'imp') return $('#file').click();
    if (b.id === 'blank') { real(); save(); report = null; render(true); return toast('Beispieldaten ausgeblendet'); }
    if (b.id === 'wipe') { if (b.dataset.sure) { X.logout(); own = { ans: {}, notes: {} }; saveOwn(); S = C.empty(); idx = undefined; report = null; save(); X.glas({ leer: true }); render(true); return toast('Alles gelöscht'); } b.dataset.sure = 1; b.textContent = 'Wirklich alles löschen?'; return setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Alle Daten löschen'; } }, 5000); }
  });
  document.addEventListener('change', async e => {
    const t = e.target, g = S.goals;
    if (t.id === 'file') { try { S = C.clean(JSON.parse(await t.files[0].text())); idx = undefined; save(); render(true); toast('Sicherung geladen'); } catch (x) { toast('Laden fehlgeschlagen: ' + x.message); } t.value = ''; return; }
    if (t.id === 'cid') { const v = t.value.trim(); if (v && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) return toast('Die Client-ID endet auf .apps.googleusercontent.com'); store.set(KEY + '-client', v); return toast('Client-ID gespeichert'); }
    if (t.id === 'gmail') { const v = t.value.trim(); if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return toast('Das ist keine vollständige Adresse.'); X.mail(v); return toast(v ? 'Adresse gespeichert, nur auf diesem Gerät' : 'Adresse entfernt'); }
    if (!/^g[A-Z]/.test(t.id)) return; const v = dec(t.value), bad = m => { toast(m); render(); };
    if (t.id === 'gSleep') g.sleep = v; if (t.id === 'gWake') { if (C.parseClock(t.value) === null) return; g.wake = t.value; }
    if (t.id === 'gSteps') { const n = C.num(t.value.replace(/\D/g, '')); if (!n || n < 500 || n > 60000) return bad('Bitte 500 bis 60.000 Schritte.'); g.steps = n; }
    if (t.id === 'gKg') { if (v !== null && (v < 20 || v > 300)) return bad('Bitte 20 bis 300 kg.'); g.kg = v; } if (t.id === 'gAge') { if (v !== null && (v < 10 || v > 100)) return bad('Bitte 10 bis 100 Jahre.'); g.age = v === null ? null : Math.round(v); } if (t.id === 'gCm') { if (v !== null && (v < 100 || v > 230)) return bad('Bitte 100 bis 230 cm.'); g.cm = v; }
    save(); toast('Ziel gespeichert');
  });
  addEventListener('scroll', untip, { passive: true });
  if (act) { if (S.demo) act = null; else X.awake(true); }
  window.somnaBack = () => { if (tab === 'verlauf' && met) { met = null; render(true); scrollTo(0, metY); return true; } if (ck) { stepCk(-1); return true; } if (tab === 'training' && (sel || !act)) { if (sel) { sel = null; render(true); } else go('bewegung'); return true; } if (tab === 'nacht') return false; go('nacht'); return true; };   // Zurück-Taste der Android-App
  const got = X.takeChrome();
  if (got) { try { const c = C.clean({ nights: [], ...got }), was = S.demo ? null : S; if (typeof got.client === 'string' && /^[\w-]+\.apps\.googleusercontent\.com$/.test(got.client)) store.set(KEY + '-client', got.client);
    if (!was) { S = c; S.demo = false; } else { S.ans = { ...c.ans, ...was.ans }; S.notes = { ...c.notes, ...was.notes }; C.merge(S, { weight: c.weight }); } save(); tab = 'verbinden'; report = { title: 'Einträge übernommen', lines: ['Tippe jetzt auf „Mit Google verbinden“, dann lädt die App deine Nächte.'] }; } catch { report = { err: true, title: 'Übernahme fehlgeschlagen', lines: ['Bitte noch einmal versuchen.'] }; tab = 'verbinden'; } }
  else if (X.nat && !store.get(KEY + '-client')) tab = 'verbinden';
  const ret = X.handleReturn(); if (ret && ret.error) { report = { err: true, title: 'Anmeldung nicht abgeschlossen', lines: [ret.error] }; tab = 'verbinden'; }
  const fromHash = () => { const h = location.hash.slice(1); if (h === 'anmelden' && X.nat) { tab = 'verbinden'; need = true; history.replaceState(null, '', location.pathname + '#verbinden'); return true; } if (TABS.some(t => t[0] === h)) { tab = h; return true; } };
  addEventListener('hashchange', () => { if (fromHash()) render(true); }); if (!ret) fromHash(); render(); if (need) { const a = $('#auto'); if (a) a.scrollIntoView({ block: 'center' }); }
  if (!PREVIEW && (ret ? ret.ok : !S.demo)) sync(!ret).then(() => beat()).then(() => { if (ret && ret.missing) toast('Nicht alle Rechte waren angehakt. Es fehlen darum Daten.'); });
  autoLive(); tellGlas();
  if (!PREVIEW && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
})();
