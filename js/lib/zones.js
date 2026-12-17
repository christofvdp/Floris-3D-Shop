// Automatische herkenning van kleurzones op een productfoto.
// Idee: een onderdeel van een print heeft een SCHERPE rand, schaduw verloopt GELEIDELIJK.
// 1. vlakken zoeken die begrensd worden door scherpe kleurranden
// 2. vlakken aan de rand die op de achtergrond lijken → achtergrond
// 3. kruimels opnemen in hun buur
// 4. vlakken met dezelfde kleur samen één zone maken (bv. twee ogen, drie vinnen)

import { MAX_ZONES } from './recolor.js';

const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export function toLab(r, g, b) {
  const R = LIN[r | 0], G = LIN[g | 0], B = LIN[b | 0];
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), fy = f(0.2126 * R + 0.7152 * G + 0.0722 * B), fz = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * @param {{width:number,height:number,data:Uint8ClampedArray}} photo
 * @param {number} bgTol    hoe sterk de achtergrond mag afwijken van de randkleur
 * @param {number} mergeTol hoe gelijk twee vlakken moeten zijn om één zone te worden
 * @param {number} edgeTol  hoe scherp een rand moet zijn om onderdelen te scheiden
 * @returns {{labels:Uint8Array, zones:{id:number,count:number,rgb:number[]}[]}}
 */
export function detectZones(photo, bgTol = 12, mergeTol = 12, edgeTol = 3.2) {
  const { width: w, height: h, data } = photo;
  const n = w * h;

  // 0. licht vervagen (3×3) tegen ruis, dan naar Lab
  const L = new Float32Array(n), Aa = new Float32Array(n), Bb = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, c = 0;
    for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue;
        const p = (yy * w + xx) * 4; r += data[p]; g += data[p + 1]; b += data[p + 2]; c++; } }
    const i = y * w + x; const lab = toLab(r / c, g / c, b / c); L[i] = lab[0]; Aa[i] = lab[1]; Bb[i] = lab[2];
  }
  const dE = (i, j) => Math.hypot(L[i] - L[j], Aa[i] - Aa[j], Bb[i] - Bb[j]);

  // 1. achtergrond: vanaf de fotorand "overstromen" zolang de pixel zelf op de randkleur lijkt en de kleur geleidelijk verandert
  const bpx = [];
  for (let x = 0; x < w; x++) bpx.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) bpx.push(y * w, y * w + w - 1);
  const med = (arr) => { const s = bpx.map((i) => arr[i]).sort((a, b) => a - b); return s[s.length >> 1]; };
  const bg = { L: med(L), a: med(Aa), b: med(Bb) };
  const dBg = (i) => Math.hypot(L[i] - bg.L, Aa[i] - bg.a, Bb[i] - bg.b);
  const isBg = new Uint8Array(n);
  const stack = [];
  for (const i of bpx) if (!isBg[i] && dBg(i) < bgTol * 1.4) { isBg[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= n || isBg[j]) continue;
      if (dBg(j) < bgTol && dE(i, j) < edgeTol * 1.6) { isBg[j] = 1; stack.push(j); }
    }
  }

  // 2. vlakken binnen het object (union-find): buren verbinden als het kleurverschil klein is
  const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a < b ? b : a] = a < b ? a : b; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    for (const j of [x < w - 1 ? i + 1 : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0) continue;
      if (isBg[i] !== isBg[j]) continue;
      if (isBg[i] || dE(i, j) < edgeTol) unite(i, j);
    }
  }
  // regio-id's compact maken + statistieken
  const rid = new Int32Array(n); const map = new Map(); const R = [];
  for (let i = 0; i < n; i++) {
    const r = find(i); let k = map.get(r);
    if (k === undefined) { k = R.length; map.set(r, k); R.push({ n: 0, L: 0, a: 0, b: 0, bg: !!isBg[i], alive: true, to: -1 }); }
    rid[i] = k; const s = R[k]; s.n++; s.L += L[i]; s.a += Aa[i]; s.b += Bb[i];
  }
  for (const s of R) { s.L /= s.n; s.a /= s.n; s.b /= s.n; }
  const dist = (s, t, wl = 1) => Math.hypot((s.L - t.L) * wl, s.a - t.a, s.b - t.b);
  const adj = () => {
    const A = new Map();
    const add = (p, q) => { if (p === q) return; const key = p < q ? p * 1e7 + q : q * 1e7 + p; A.set(key, (A.get(key) || 0) + 1); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x < w - 1) add(cur(rid[i]), cur(rid[i + 1]));
      if (y < h - 1) add(cur(rid[i]), cur(rid[i + w]));
    }
    const nb = new Map();
    for (const [key, c] of A) { const p = Math.floor(key / 1e7), q = key % 1e7; (nb.get(p) || nb.set(p, []).get(p)).push([q, c]); (nb.get(q) || nb.set(q, []).get(q)).push([p, c]); }
    return nb;
  };
  const cur = (k) => { while (R[k].to >= 0) k = R[k].to; return k; };
  const absorb = (k, into) => {
    const s = R[k], t = R[into]; const tot = s.n + t.n;
    t.L = (t.L * t.n + s.L * s.n) / tot; t.a = (t.a * t.n + s.a * s.n) / tot; t.b = (t.b * t.n + s.b * s.n) / tot;
    t.n = tot; s.alive = false; s.to = into;
  };

  // 3. kruimels (printlaagjes, randpixels, glimlichtjes, ruis) opnemen in de buur met de meest gelijkende kleur
  const minRegion = Math.max(10, n * 0.0006);
  for (let pass = 0; pass < 12; pass++) {
    const nb = adj(); let changed = false;
    const small = R.map((s, k) => k).filter((k) => R[k].alive && R[k].n < minRegion).sort((a, b) => R[a].n - R[b].n);
    for (const k of small) {
      if (!R[k].alive || R[k].n >= minRegion) continue;
      const tally = new Map();
      for (const [q0, c] of nb.get(k) || []) { const q = cur(q0); if (q !== k && R[q].alive) tally.set(q, (tally.get(q) || 0) + c); }
      if (!tally.size) continue;
      let best = -1, bs = Infinity;
      for (const [q, c] of tally) {
        const score = dist(R[k], R[q], 0.6) - Math.min(4, c / 6); // gelijkende kleur telt het zwaarst
        if (score < bs) { bs = score; best = q; }
      }
      // een klein stukje dat duidelijk anders is dan al zijn buren (bv. een zwart oog in een blauwe kop) blijft apart
      if (bs > 42 && R[k].n >= 25) continue;
      const wasBg = R[best].bg;
      absorb(k, best); R[best].bg = wasBg; changed = true;
    }
    if (!changed) break;
  }

  // 4. voorgrondvlakken met dezelfde kleur samenvoegen tot zones
  const fgR = R.map((s, k) => k).filter((k) => R[k].alive && !R[k].bg);
  const groups = fgR.map((k) => ({ members: [k], n: R[k].n, L: R[k].L, a: R[k].a, b: R[k].b }));
  const WL = 0.5;
  for (;;) {
    let bi = -1, bj = -1, bd = Infinity;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const d = dist(groups[i], groups[j], WL); if (d < bd) { bd = d; bi = i; bj = j; }
    }
    if (bi < 0 || (bd > mergeTol && groups.length <= MAX_ZONES)) break;
    const g = groups[bi], o = groups[bj], t = g.n + o.n;
    g.L = (g.L * g.n + o.L * o.n) / t; g.a = (g.a * g.n + o.a * o.n) / t; g.b = (g.b * g.n + o.b * o.n) / t; g.n = t;
    g.members.push(...o.members); groups.splice(bj, 1);
  }
  // piepkleine groepen (randjes, glimlichtjes) opgaan in de grootste aangrenzende groep
  const fgTotal = groups.reduce((a, g) => a + g.n, 0);
  const nbAll = adj();
  for (;;) {
    const tiny = groups.filter((g) => g.n < fgTotal * 0.009).sort((a, b) => a.n - b.n)[0];
    if (!tiny || groups.length === 1) break;
    const own = new Set(tiny.members);
    const tally = new Map();
    for (const k of tiny.members) for (const [q0, c] of nbAll.get(k) || []) {
      const q = cur(q0); if (own.has(q) || R[q].bg) continue;
      const g = groups.find((x) => x !== tiny && x.members.includes(q));
      if (g) tally.set(g, (tally.get(g) || 0) + c);
    }
    const into = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (into) { into.members.push(...tiny.members); into.n += tiny.n; }
    else tiny.members.forEach((k) => (R[k].bg = true)); // los stofje op de achtergrond
    groups.splice(groups.indexOf(tiny), 1);
  }
  groups.sort((a, b) => b.n - a.n);

  // 4b. "mengzones": een kleinere groep waarvan de kleur precies tussen twee grotere groepen ligt
  //     (bv. dicht opeengepakte witte stekels op een blauw lijf) is geen echt onderdeel.
  //     Die pixels worden later één voor één verdeeld over de twee echte kleuren.
  const mixOf = new Map(); // groep → [p, q]
  const W8 = (g) => [g.L * WL, g.a, g.b];
  for (const g of [...groups].reverse()) {
    if (g.n > fgTotal * 0.2) continue;
    let best = null;
    for (const p of groups) for (const q of groups) {
      if (p === g || q === g || p === q || p.n <= g.n || q.n <= g.n || mixOf.has(p) || mixOf.has(q)) continue;
      const P = W8(p), Q = W8(q), G = W8(g);
      const d = Q.map((v, i) => v - P[i]); const len2 = d.reduce((s, v) => s + v * v, 0);
      if (len2 < 1) continue;
      const t = G.reduce((s, v, i) => s + (v - P[i]) * d[i], 0) / len2;
      if (t < 0.12 || t > 0.88) continue;
      const res = Math.hypot(...G.map((v, i) => v - (P[i] + t * d[i])));
      if (res < Math.max(6, 0.22 * Math.sqrt(len2)) && (!best || res < best.res)) best = { p, q, res };
    }
    if (best) mixOf.set(g, [best.p, best.q]);
  }
  const real = groups.filter((g) => !mixOf.has(g));

  const zoneOf = new Int32Array(R.length).fill(0);
  real.forEach((g, z) => g.members.forEach((k) => (zoneOf[k] = z + 1)));
  const mixZone = new Int32Array(R.length).fill(-1);
  for (const [g, [p, q]] of mixOf) g.members.forEach((k) => (mixZone[k] = real.indexOf(p) * 16 + real.indexOf(q)));
  const labels = new Uint8Array(n);
  const mixPx = [];
  for (let i = 0; i < n; i++) {
    const k = cur(rid[i]);
    if (R[k].bg) continue;
    if (mixZone[k] >= 0) { mixPx.push(i, mixZone[k]); continue; }
    labels[i] = zoneOf[k];
  }
  // mengpixels: naar de echte zone waarvan de kleur het dichtst bij ligt
  for (let m = 0; m < mixPx.length; m += 2) {
    const i = mixPx[m], p = real[mixPx[m + 1] >> 4], q = real[mixPx[m + 1] & 15];
    const px = { L: L[i], a: Aa[i], b: Bb[i] };
    labels[i] = (dist(px, p, WL) <= dist(px, q, WL) ? real.indexOf(p) : real.indexOf(q)) + 1;
  }
  // en even ontkorrelen (meerderheid in 3×3), enkel voor die mengpixels
  if (mixPx.length) {
    const tmp = labels.slice();
    for (let m = 0; m < mixPx.length; m += 2) {
      const i = mixPx[m], x = i % w; if (x === 0 || x === w - 1 || i < w || i >= n - w) continue;
      const cnt = new Map(); let best = labels[i], bc = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const v = labels[i + dy * w + dx]; if (!v) continue;
        const c = (cnt.get(v) || 0) + 1; cnt.set(v, c); if (c > bc) { bc = c; best = v; }
      }
      tmp[i] = best;
    }
    labels.set(tmp);
  }
  groups.length = 0; groups.push(...real);

  // 5. representatieve kleur per zone: de goed belichte delen (70–92% helderheid), zonder schaduw of glimlicht
  const zones = groups.map((_, z) => {
    const idx = []; for (let i = 0; i < n; i++) if (labels[i] === z + 1) idx.push(i);
    idx.sort((a, b) => L[a] - L[b]);
    const mid = idx.slice(Math.floor(idx.length * 0.7), Math.ceil(idx.length * 0.92) || 1);
    const avg = [0, 0, 0]; for (const i of mid) { avg[0] += data[i * 4]; avg[1] += data[i * 4 + 1]; avg[2] += data[i * 4 + 2]; }
    return { id: z + 1, count: idx.length, rgb: avg.map((v) => Math.round(v / Math.max(1, mid.length))) };
  }).filter((z) => z.count > 0);
  return { labels, zones };
}
