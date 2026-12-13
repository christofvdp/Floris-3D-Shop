// De foto met kleurzones in de editor: tekenen (zones / testkleuren / originele foto), het penseel,
// zones samenvoegen of hernummeren, en de automatische herkenning (lib/zones.js) op een nieuwe foto.
// Een zone is een onderdeel dat de koper kan inkleuren; st.edit.labels bevat per pixel het zonenummer (0 = niet inkleurbaar).
import { hexToRgb, Recolorer, choicesFor, MAX_ZONES } from '../lib/recolor.js';
import { detectZones, toLab } from '../lib/zones.js';
import { toast } from '../shop/ui.js';
import { st } from './state.js';
import { drawEditor } from './editor.js';
import { loadScaled, toWebpOrJpeg } from './media.js';

/** Kleur waarmee zone 1, 2, 3… in de weergave "Zones" getoond wordt. */
const ZONE_COLORS = ['#EF4444', '#3B6CFF', '#FFC93C', '#22C7A9', '#8B5CF6', '#FF8A3D', '#00B3FF', '#9BE15D'];
/** Hoeveel penseelstreken je kan ongedaan maken. */
const MAX_UNDO = 15;


export function zoneColor(id) { return ZONE_COLORS[(id - 1) % ZONE_COLORS.length]; }

/** Aantal pixels per zone. */
export function zoneCounts() {
  const c = new Array(MAX_ZONES + 1).fill(0);
  for (let i = 0; i < st.edit.labels.length; i++) c[st.edit.labels[i]]++;
  return c;
}

let raf = 0;
/** De editor-foto tekenen in de gekozen weergave. */
export function paintCanvas() {
  const cv = document.getElementById('ed-canvas');
  if (!cv) return;
  const x = cv.getContext('2d');
  if (st.edit.view === 'photo') { x.putImageData(st.edit.photo, 0, 0); return; }
  if (st.edit.view === 'preview') {
    const rc = new Recolorer(st.edit.photo, st.edit.labels);
    if (!st.edit.preview) randomPreview();
    x.putImageData(rc.render(choicesFor(st.edit.d, st.edit.preview, Object.fromEntries(st.data.kleuren.map((k) => [k.id, k])))), 0, 0);
    return;
  }
  const { w, h, labels } = st.edit;
  const src = st.edit.photo.data;
  const out = new ImageData(w, h); const o = out.data;
  const zc = ZONE_COLORS.map(hexToRgb);
  for (let i = 0; i < labels.length; i++) {
    const p = i * 4, z = labels[i];
    let r = src[p], g = src[p + 1], b = src[p + 2];
    if (z) {
      const c = zc[(z - 1) % zc.length];
      const edge = (i % w > 0 && labels[i - 1] !== z) || (i % w < w - 1 && labels[i + 1] !== z) || (i >= w && labels[i - w] !== z) || (i < labels.length - w && labels[i + w] !== z);
      if (edge) { r = 30; g = 27; b = 46; }
      else { r = r * 0.45 + c[0] * 0.55; g = g * 0.45 + c[1] * 0.55; b = b * 0.45 + c[2] * 0.55; }
    } else {
      // niet inkleurbaar: licht geblokt
      const chk = ((((i % w) >> 3) + (((i / w) | 0) >> 3)) & 1) ? 235 : 250;
      r = r * 0.35 + chk * 0.65; g = g * 0.35 + chk * 0.65; b = b * 0.35 + chk * 0.65;
    }
    o[p] = r; o[p + 1] = g; o[p + 2] = b; o[p + 3] = 255;
  }
  x.putImageData(out, 0, 0);
}

/** Willekeurige testkleuren (uit de voorraad) voor de weergave "Test-kleuren". */
export function randomPreview() {
  const stock = st.data.kleuren.filter((k) => k.voorraad);
  st.edit.preview = Object.fromEntries(st.edit.d.zones.map((z) => [z.id, stock[Math.floor(Math.random() * stock.length)]?.id]));
}

/** Penseel: schilderen met muis, vinger of pen op de foto. */
export function bindPainting() {
  const cv = document.getElementById('ed-canvas');
  let painting = false, last = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * st.edit.w / r.width, (e.clientY - r.top) * st.edit.h / r.height]; };
  const dab = (x0, y0) => {
    const rad = st.edit.size * st.edit.w / 600;
    const r2 = rad * rad;
    for (let y = Math.max(0, Math.floor(y0 - rad)); y <= Math.min(st.edit.h - 1, Math.ceil(y0 + rad)); y++)
      for (let x = Math.max(0, Math.floor(x0 - rad)); x <= Math.min(st.edit.w - 1, Math.ceil(x0 + rad)); x++)
        if ((x - x0) ** 2 + (y - y0) ** 2 <= r2) st.edit.labels[y * st.edit.w + x] = st.edit.brush;
  };
  const stroke = (e) => {
    const [x, y] = pos(e);
    if (last) { const n = Math.ceil(Math.hypot(x - last[0], y - last[1]) / 3) || 1; for (let k = 1; k <= n; k++) dab(last[0] + (x - last[0]) * k / n, last[1] + (y - last[1]) * k / n); }
    else dab(x, y);
    last = [x, y];
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; paintCanvas(); });
  };
  cv.addEventListener('pointerdown', (e) => {
    if (st.edit.view !== 'zones') { st.edit.view = 'zones'; drawEditor(); return; }
    painting = true; last = null; cv.setPointerCapture(e.pointerId);
    st.edit.undo.push(st.edit.labels.slice()); if (st.edit.undo.length > MAX_UNDO) st.edit.undo.shift();
    st.edit.maskChanged = true;
    stroke(e);
  });
  cv.addEventListener('pointermove', (e) => { if (painting) stroke(e); });
  const end = () => { if (painting) { painting = false; drawEditor(); } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}

/** Huidige zones bewaren voor "Ongedaan maken". */
export function snapshot() { st.edit.undo.push(st.edit.labels.slice()); if (st.edit.undo.length > MAX_UNDO) st.edit.undo.shift(); st.edit.maskChanged = true; }

/** Zones opnieuw nummeren 1..n (in volgorde van de lijst). */
export function renumber() {
  const map = new Uint8Array(MAX_ZONES + 1);
  st.edit.d.zones.forEach((z, i) => { map[z.id] = i + 1; z.id = i + 1; });
  for (let i = 0; i < st.edit.labels.length; i++) st.edit.labels[i] = map[st.edit.labels[i]];
  st.edit.maskChanged = true;
  if (!st.edit.d.zones.some((z) => z.id === st.edit.brush)) st.edit.brush = st.edit.d.zones[0]?.id ?? 0;
}

/** Nieuwe foto: verkleinen tot max. 900 px en meteen de zones herkennen. */
export async function newPhoto(file) {
  const { canvas, ctx } = await loadScaled(file, 900);
  const w = canvas.width, h = canvas.height;
  st.edit.w = w; st.edit.h = h; st.edit.photo = ctx.getImageData(0, 0, w, h); st.edit.photoURL = toWebpOrJpeg(canvas).url;
  st.edit.photoChanged = true; st.edit.maskChanged = true; st.edit.undo = [];
  runDetection();
  st.edit.view = 'zones';
  drawEditor();
  toast('Zones herkend! Controleer ze even en geef ze een naam.');
}

/** De kleur uit de bibliotheek die het dichtst bij `rgb` ligt (in Lab-kleurruimte). */
function nearestColor(rgb) {
  const t = toLab(...rgb);
  let best = st.data.kleuren[0]?.id, bd = Infinity;
  for (const k of st.data.kleuren) { const l = toLab(...hexToRgb(k.hex)); const d = Math.hypot(t[0] - l[0], t[1] - l[1], t[2] - l[2]); if (d < bd) { bd = d; best = k.id; } }
  return best;
}

/** Zones automatisch herkennen op de huidige foto (vervangt de huidige zones). */
export function runDetection() {
  const { labels, zones } = detectZones(st.edit.photo, st.edit.bgTol, st.edit.mergeTol);
  st.edit.labels = labels;
  const oldNames = st.edit.d.zones.map((z) => z.naam);
  st.edit.d.zones = zones.map((z, i) => ({ id: z.id, naam: oldNames[i] || `Onderdeel ${i + 1}`, fotokleur: nearestColor(z.rgb), schaduw: 1 }));
  renumber();
  st.edit.maskChanged = true;
  st.edit.brush = st.edit.d.zones[0]?.id ?? 0;
  st.edit.preview = null;
}
