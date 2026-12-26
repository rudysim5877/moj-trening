/* Výpočty appky. Bez DOM, aby sa dali testovať. */
const Calc = (() => {
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, D = s => new Date(s + 'T12:00'), plus = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); }, diff = (a, b) => Math.round((D(b) - D(a)) / 864e5), mon = s => plus(s, -((D(s).getDay() + 6) % 7));
  const mean = a => a.length ? a.reduce((p, q) => p + q, 0) / a.length : null, sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); }, cl = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
  const base = (H, i, k, n = 28) => { const a = H.slice(Math.max(0, i - n), i).map(r => r[k]).filter(v => v != null); return a.length > 9 ? { m: mean(a), s: sd(a), n: a.length } : null; };
  /* Pripravenosť 0 až 100, bežný stav je 75. Vlastný odhad, nie hodnota z Garminu. */
  function ready(X, d) {
    const H = X.health, i = H.findIndex(r => r.d === d); if (i < 0) return null; const h = H[i], f = [], b1 = base(H, i, 'hrv'), b2 = base(H, i, 'rhr');
    if (h.hrv && b1) { const l = H.slice(Math.max(0, i - 28), i).map(r => r.hrv).filter(Boolean).map(Math.log), m = mean(l), z = (Math.log(h.hrv) - m) / Math.max(.05, sd(l)); f.push({ k: 'HRV', v: `${h.hrv} ms`, b: `bežne ${Math.round(Math.exp(m))}`, p: cl(75 + 15 * z), w: .35 }); }
    if (h.rhr && b2) f.push({ k: 'Pokojový tep', v: `${h.rhr}`, b: `bežne ${Math.round(b2.m)}`, p: cl(75 - 15 * (h.rhr - b2.m) / Math.max(1, b2.s)), w: .2 });
    if (h.s) { const n = (h.need || 480) * 60, q = cl(h.s / n * 100); f.push({ k: 'Spánok', v: dur(h.s / 3600), b: `potreba ${dur(n / 3600)}`, p: h.score ? (q + h.score) / 2 : q, w: .25 }); }
    const at = n => X.load.find(r => r.d === plus(d, -n)), L = at(1), L2 = at(2); if (L && L2) { const c = Math.max(1, L.ctl), a = (L.atl / c + (L.tss + L2.tss) / 2 / c) / 2; f.push({ k: 'Záťaž za 2 dni', v: `${Math.round(L.tss + L2.tss)} TSS`, b: `kondícia ${Math.round(L.ctl)}`, p: cl(75 + (1 - a) * 110, 10, 95), w: .2 }); }
    if (f.length < 3) return null; const W = f.reduce((s, x) => s + x.w, 0); return { p: Math.round(f.reduce((s, x) => s + x.p * x.w, 0) / W), f, g: h.gr };
  }
  const dur = h => { if (h == null || !isFinite(h)) return '–'; const m = Math.round(h * 60); return m < 60 ? m + ' min' : `${m / 60 | 0} h ${String(m % 60).padStart(2, '0')}`; };
  const mmss = q => { if (q == null || !isFinite(q)) return '–'; const s = Math.round(q), h = s / 3600 | 0, m = (s % 3600) / 60 | 0, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  /* Predpoveď CTL a ATL z naplánovaného TSS, rovnaký vzorec ako TrainingPeaks (42 a 7 dní). Skutočné dni berie z TP. */
  function forecast(X, today, to) {
    const past = X.load.filter(r => r.d < today), l = past.at(-1); if (!l) return []; let c = l.ctl, a = l.atl; const o = [];
    for (let d = plus(l.d, 1); d <= to; d = plus(d, 1)) { const t = X.workouts.filter(w => w.d === d).reduce((s, w) => s + (w.done ? w.at || 0 : d < today ? 0 : w.pt || 0), 0), tsb = c - a; c += (t - c) / 42; a += (t - a) / 7; o.push({ d, tss: t, ctl: c, atl: a, tsb }); } return o;
  }
  const debt = (X, n = 14) => X.health.slice(-n).reduce((s, r) => r.s ? s + ((r.need || 480) / 60 - r.s / 3600) : s, 0);
  const week = (X, a) => { const W = X.workouts.filter(w => w.d >= a && w.d <= plus(a, 6)), S = f => W.reduce((s, w) => s + (f(w) || 0), 0); return { W, dh: S(w => w.done && w.ad), ph: S(w => w.pd), dt: S(w => w.done && w.at), pt: S(w => w.pt) }; };
  const KT = { Run: /running|trail/, Bike: /ride|cycling|biking/, Swim: /swim/, Strength: /strength/ };
  /* aktivita z hodiniek k tréningu z TP: rovnaký deň a šport, najbližšie trvanie */
  const actOf = (X, w) => w.done && KT[w.sp] ? X.acts.filter(a => a.d === w.d && KT[w.sp].test(a.k)).sort((a, b) => Math.abs(a.s - (w.ad || 0) * 3600) - Math.abs(b.s - (w.ad || 0) * 3600))[0] || null : null;
  /* zhoda s plánom podľa TSS, inak podľa času: zelená 80 až 120 %, žltá 50 až 150 % */
  const comp = (w, today) => { if (w.sp === 'DayOff') return 'off'; if (!w.done) return w.d < today ? 'miss' : 'plan'; const r = w.pt > 1 && w.at ? w.at / w.pt : w.pd && w.ad ? w.ad / w.pd : null; return r == null ? 'extra' : r >= .8 && r <= 1.2 ? 'ok' : r >= .5 && r <= 1.5 ? 'near' : 'off2'; };
  /* postrehy z pravidiel, žiadna umelá inteligencia */
  function notes(X, t) {
    const H = X.health, i = H.findIndex(r => r.d === t), o = [], h = H[i]; const add = (c, a, b) => o.push({ c, a, b });
    if (h) { const b = base(H, i, 'hrv'), r = base(H, i, 'rhr');
      if (b && h.hrv) { const p = (h.hrv / b.m - 1) * 100; if (h.hrv < b.m - b.s) add('bad', `HRV je ${Math.abs(Math.round(p))} % pod tvojím priemerom`, 'Ak sa necítiš dobre, skráť dnešok alebo uber intenzitu.'); else if (h.hrv > b.m + b.s) add('ok', `HRV je ${Math.round(p)} % nad tvojím priemerom`, 'Zotavenie vyzerá dobre.'); }
      if (r && h.rhr >= r.m + 3) add('bad', `Pokojový tep je o ${Math.round(h.rhr - r.m)} vyšší ako bežne`, 'Môže to byť únava, teplo, alkohol alebo začínajúca choroba.');
      if (h.skin != null && Math.abs(h.skin) >= .6) add(h.skin > 0 ? 'bad' : 'info', `Teplota kože v noci ${h.skin > 0 ? '+' : ''}${h.skin.toFixed(1).replace('.', ',')} °C oproti bežnej`, 'Sleduj, či sa to zopakuje.'); }
    const s3 = H.slice(-3).filter(r => r.s); if (s3.length === 3 && s3.every(r => r.s / 60 < (r.need || 480) - 30)) add('warn', 'Tri noci po sebe spíš menej, než potrebuješ', `Dlh za 14 dní je ${dur(Math.max(0, debt(X)))}.`);
    const L = X.load.filter(r => r.d <= t), n = L.at(-1), w = L.at(-8); if (n && w) { const ramp = n.ctl - w.ctl; if (ramp > 6) add('warn', `Kondícia stúpla o ${ramp.toFixed(1).replace('.', ',')} za týždeň`, 'Nad 6 bodov za týždeň rastie riziko zranenia.'); if (n.tsb < -25) add('warn', `Forma je ${Math.round(n.tsb)}`, 'Si hlboko v únave, naplánuj ľahšie dni.'); }
    const m = X.workouts.filter(q => q.d < t && q.d >= plus(t, -7) && !q.done && q.sp !== 'DayOff'); if (m.length) add('info', `Za 7 dní chýba ${m.length} ${m.length === 1 ? 'tréning' : m.length < 5 ? 'tréningy' : 'tréningov'}`, m.map(q => q.t).slice(0, 2).join(', '));
    if (i > 6) { const N7 = H.slice(i - 6, i + 1).filter(r => r.s), rem = mean(N7.map(r => r.rem / r.s * 100)), dp = mean(N7.map(r => r.deep / r.s * 100)), db = debt({ health: H.slice(0, i + 1) }); if (db > 7 && !o.some(q => /Tri noci/.test(q.a))) add('warn', `Spánkový dlh za 14 dní je ${dur(db)}`, `V priemere ti chýba ${dur(db / 14)} za noc oproti potrebe od Garminu.`); if (rem < 19) add('info', `REM spánok je za týždeň v priemere ${Math.round(rem)} %`, 'Garmin odporúča 21 až 31 %. Pomáha dlhší a pravidelnejší spánok.'); if (dp > 0 && dp < 15) add('info', `Hlboký spánok je za týždeň v priemere ${Math.round(dp)} %`, 'Garmin odporúča 16 až 33 %.'); }
    const hb = X.status?.bal?.find(q => q[0] === 'high'), lb = X.status?.bal?.find(q => q[0] === 'low'); if (hb && hb[1] > hb[3] * 1.1) add('warn', `Tvrdej aeróbnej záťaže je za 4 týždne o ${Math.round((hb[1] / hb[3] - 1) * 100)} % nad cieľom`, 'Podľa Garminu. Ľahké dni drž naozaj ľahké.'); else if (lb && lb[1] < lb[2]) add('info', 'Chýba ti ľahký aeróbny objem', 'Podľa rozloženia záťaže z Garminu.');
    const ht = heat(X, t); if (ht.a > 30 && ht.E.length && diff(ht.E.at(-1).d, t) > 4) add('load', `Tepelná adaptácia klesá, je na ${Math.round(ht.a)} %`, 'Jeden až dva tréningy v teple za týždeň ju pribrzdia.');
    const zt = X.workouts.filter(q => q.d === plus(t, 1) && !q.done && q.sp !== 'DayOff'); if (zt.length) add('info', `Zajtra: ${zt.map(q => q.t).join(', ')}`, `${dur(zt.reduce((s, q) => s + (q.pd || 0), 0))}, ${Math.round(zt.reduce((s, q) => s + (q.pt || 0), 0))} TSS`);
    const e = (X.events || []).find(q => q.d >= t); if (e && diff(t, e.d) <= 14) add('info', `${e.n} je o ${diff(t, e.d)} dní`, 'Drž sa plánu a nič nové neskúšaj.');
    return o;
  }
  /* ---- Teplo ----
     Zóny podľa HSI ako v CORE: 1 pod 1, 2 od 1, 3 od 3, 4 od 7. Rýchlosť záťaže a rast adaptácie sú vlastný model,
     nastavený tak, aby sedel s verejnými príkladmi CORE (hodina pri HSI 4,5 = 8,8; 12 silných dní zo 14 = 85 až 95 %).
     Strata 2,5 % za deň bez tepla: Daanen a kol. 2018. */
  const hzone = h => h < 1 ? 0 : h < 3 ? 1 : h < 7 ? 2 : 3;
  const hrate = h => h <= 1 ? 0 : h < 2 ? .3 * (h - 1) : h < 3 ? .3 + .9 * (h - 2) : h < 4.5 ? 1.2 + .6 * (h - 3) : Math.min(3, 2.1 + .36 * (h - 4.5));
  const htl = x => 10 * (1 - Math.exp(-x));
  function heat(X, to) {
    const E = Object.entries(X.heat || {}).map(([id, h]) => ({ id, ...h })).filter(e => { if (!/^ride/.test(e.id)) return true; const r = (X.rides || []).find(q => 'ride' + q.id === e.id); return !r || !(X.acts || []).some(a => a.d === e.d && X.heat[a.id] && a.o && Math.abs(new Date(a.o.replace(' ', 'T')) - r.t0) < 27e5); }).sort((a, b) => a.d < b.d ? -1 : 1); if (!E.length) return { E, days: [] }; const by = {}; for (const e of E) (by[e.d] ||= []).push(e);
    let A = 0; const days = []; for (let d = E[0].d; d <= to; d = plus(d, 1)) { const l = htl((by[d] || []).reduce((s, e) => s + (e.x || 0), 0)); if (l >= 2) A += (100 - A) * .18 * l / 10; else if (d !== to || by[d]) A *= .975; days.push({ d, l, a: A }); } return { E, days, a: A };
  }
  /* súhrn tepla z plného záznamu; rows: [sekunda, telo, koža, HSI] */
  const heatOf = rows => {
    const z = [0, 0, 0, 0]; let x = 0, mc = null, ms = null, mh = null, t385 = 0, n = 0;
    for (let i = 0; i < rows.length; i++) { const [t, c, s, h] = rows[i], dt = Math.min(10, Math.max(0, (rows[i + 1]?.[0] ?? t + 1) - t)); if (c > 34 && c < 42) { n++; mc = Math.max(mc ?? 0, c); if (c >= 38.5) t385 += dt; } if (s > 15 && s < 42) ms = Math.max(ms ?? 0, s); if (h != null && c > 34) { mh = Math.max(mh ?? 0, h); z[hzone(h)] += dt; x += hrate(h) * dt / 3600; } }
    return n > 20 ? { c: +mc.toFixed(2), s: ms && +ms.toFixed(1), h: mh && +mh.toFixed(1), t: Math.round(t385), z: z.map(Math.round), x: +x.toFixed(3), hsi: mh != null } : null;
  };
  const hlevel = a => a < 25 ? ['mut', 'bez adaptácie'] : a < 50 ? ['info', 'čiastočná'] : a < 75 ? ['warn', 'dobrá'] : ['load', 'vysoká'];
  /* koľko tréningov s danou záťažou treba na cieľ, pri danom počte za týždeň */
  function toGoal(a, goal, l, per) { let n = 0; for (let i = 0; i < 200; i++) { if (a >= goal) return { days: i, n }; if ((i * per) % 7 < per) { a += (100 - a) * .18 * l / 10; n++; } else a *= .975; } return null; }
  /* ---- Bežiaci pás ----
     Z tréningu urobí úseky s rýchlosťou. Tempo z TP sa berie presne; pri tepe a pocite sa rýchlosť odhaduje
     medzi tvojimi ľahkými behmi za 60 dní a prahom. */
  function easy(X, t) { const Z = X.zones || {}, A = (X.acts || []).filter(a => KT.Run.test(a.k) && a.d >= plus(t, -60) && a.s >= 1500 && a.hr > 110 && a.hr <= 152 && a.m), med = q => q.sort((x, y) => x - y)[q.length >> 1]; return A.length > 3 ? { h: med(A.map(a => a.hr)), v: med(A.map(a => a.m / a.s)) } : { h: (Z.rlt || 170) * .84, v: (Z.rpace || 3.5) * .75 }; }
  const kmh = v => Math.round(v * 36) / 10;
  function belt(X, w, p, t, inc0 = 1) {
    const Z = X.zones || {}, thr = Z.rpace || 3.5, lt = Z.rlt || 170, e = easy(X, t), byHr = h => Math.max(1.7, Math.min(thr * 1.15, e.v + (h - e.h) / Math.max(8, lt - e.h) * (thr - e.v))), U = p?.unit || '';
    const txt = `${w?.t || ''}\n${w?.x || ''}`, M = txt.match(/p[aá]s\D{0,24}sklon\D{0,6}(\d+(?:[.,]\d)?)(?:\s*[–-]\s*(\d+))?\s*%/i) || txt.match(/sklon\D{0,6}(\d+(?:[.,]\d)?)(?:\s*[–-]\s*(\d+))?\s*%/i), slope = M ? +M[1].replace(',', '.') : null, hill = /kop[ec]|výbeh|svah/i;
    const S = p?.steps?.length ? p.steps : [{ n: 'Beh', s: Math.round((w?.pd || .75) * 3600), lo: 4, hi: 5, c: 'active', z2: 1 }];
    return S.map(s => { const mid = (s.lo + s.hi) / 2, rest = /rest/i.test(s.c), n = (s.n || '').trim() || (rest ? 'Pauza' : 'Úsek'), act = /active/i.test(s.c); let v, est = false, hr = null;
      if (/pace/i.test(U)) v = thr * (rest && s.lo < 30 ? s.hi : mid) / 100;
      else if (/hr|heart/i.test(U)) { hr = [Math.round(s.lo * lt / 100), Math.round(s.hi * lt / 100)]; v = byHr(mid * lt / 100); est = true; }
      else if (rest || s.lo <= 2 && !act) { v = 6 / 3.6; est = true; }
      else { const r = act && s.hi - s.lo > 3 ? s.hi : mid; v = r >= 9 ? thr * (r >= 9.8 ? 1.15 : 1.08) : byHr(({ 1: 118, 2: 122, 3: 130, 4: 140, 5: 150, 6: 158, 7: 165, 8: 172 })[Math.floor(r)] + (r % 1) * 9); est = true; if (r <= 6) hr = [Math.round(lt * .81), Math.round(lt * .89)]; }
      const steep = slope != null && act && (hill.test(n) || !p?.steps?.some(q => hill.test(q.n || '')) && /sklon/i.test(w?.t || '') && (s.m >= 400 || s.s >= 90)), inc = steep ? slope : inc0; if (steep && est) v *= .2 / (.2 + .9 * inc / 100);
      return { n, s: s.s || null, m: s.s ? null : s.m || 1000, v: kmh(v), inc, est, hr, c: rest ? 'rest' : act ? 'active' : 'easy', pace: /pace/i.test(U) && !(rest && s.lo < 30) ? [kmh(thr * s.lo / 100), kmh(thr * s.hi / 100)] : null }; });
  }
  const sSec = s => s.s || s.m / (s.v / 3.6), flat = (v, inc) => v / 3.6 * (.2 + .9 * inc / 100) / (.2 + .009); // tempo na rovine s rovnakou námahou, 1 % ako beh vonku (ACSM)
  /* ---- Denník ---- */
  const goal = x => { const L = String(x || '').split('\n').map(s => s.trim()), h = s => /^[A-ZÁČĎÉÍĽĹŇÓÔŔŠŤÚÝŽ ]{4,}(:|$)/.test(s); for (const k of ['CIEĽ', 'PREČO']) { const i = L.findIndex(s => s.startsWith(k)); if (i < 0) continue; const o = [L[i].slice(k.length).replace(/^\s*:?\s*/, '')]; for (let j = i + 1; j < L.length && !h(L[j]) && !(L[j] === '' && o.join('').length); j++) o.push(L[j]); const t = o.filter(Boolean).join(' ').trim(); if (!t) continue; const q = t.match(/[^.!?]+[.!?]+/g) || [t]; let r = q[0].trim(); if (r.length < 60 && q[1]) r += ' ' + q[1].trim(); return r.length > 190 ? r.slice(0, 187).replace(/\s\S*$/, '') + '…' : r; } return ''; };
  const PER = { Base: 'Základ', Build: 'Budovanie', Peak: 'Vrchol', Race: 'Preteky', Transition: 'Prechod', Prep: 'Príprava', Preparation: 'Príprava', Recovery: 'Regenerácia' };
  function block(X, d) { const a = mon(d), z = plus(a, 6), p = (X.atp || []).find(q => q.w === a)?.p, m = p?.match(/^(\w+)\s*(\d*)\s*-?\s*(?:Week\s*(\d+))?/i), W = X.workouts.filter(w => w.d >= a && w.d <= z && /FÁZA/.test(w.x || '')), per = k => (X.atp || []).find(q => q.w === mon(k))?.p.replace(/\s*-.*/, ''), w = W.filter(q => q.d <= d).at(-1) || W[0] || (p && X.workouts.filter(q => q.d < a && q.d >= plus(a, -28) && /FÁZA/.test(q.x || '') && per(q.d) === p.replace(/\s*-.*/, '')).at(-1)), f = w?.x.match(/FÁZA\s*\d*\s*[–-]\s*([^·\n]+)(?:·\s*([^\n]+))?/), nt = (X.notes || []).find(n => n.d >= a && n.d <= z && /TÝŽDEŇ|BLOK|FÁZA/i.test(n.t)), low = s => s[0] + s.slice(1).toLowerCase(); return [m ? `${PER[m[1]] || m[1]}${m[2] ? ' ' + m[2] : ''}${m[3] ? `, ${m[3]}. týždeň` : ''}` : '', f?.[1].trim(), nt ? low(nt.t.trim()) : f?.[2] && w.d >= a ? low(f[2].trim()) : ''].filter(Boolean); }
  return { easy, belt, sSec, flat, kmh, goal, block, heatOf, hzone, hrate, htl, heat, hlevel, toGoal, iso, D, plus, diff, mon, mean, sd, cl, base, ready, dur, mmss, forecast, debt, week, actOf, comp, notes, KT };
})();
if (typeof module !== 'undefined') module.exports = Calc;
