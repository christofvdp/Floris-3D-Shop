// Inkleurmotor: kleurt zones van een productfoto opnieuw in, met behoud van schaduw en glans.
// Het zonemasker is een PNG waarin de rode waarde = zonenummer × 30 (0 = niet inkleurbaar).

export const MASK_STEP = 30;
export const MAX_ZONES = 8;

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Afbeelding kon niet geladen worden: ' + src));
    img.src = src;
  });
}

export function hexToRgb(hex) {
  const h = (hex || '#888888').replace('#', '');
  const f = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}

export function isLight(hex) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 170;
}

/** Tekent een afbeelding op een canvas en geeft de pixels terug. */
export function imageData(img, w, h, smooth = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = smooth;
  x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h);
}

export function decodeLabels(maskImg, w, h) {
  const d = imageData(maskImg, w, h, false).data;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(MAX_ZONES, Math.round(d[i * 4] / MASK_STEP));
  return out;
}

export function encodeLabels(labels, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  const id = x.createImageData(w, h);
  for (let i = 0; i < labels.length; i++) {
    id.data[i * 4] = labels[i] * MASK_STEP;
    id.data[i * 4 + 3] = 255;
  }
  x.putImageData(id, 0, 0);
  return c.toDataURL('image/png');
}

export class Recolorer {
  /**
   * @param {ImageData} photo  pixels van de basisfoto
   * @param {Uint8Array} labels zonenummer per pixel
   */
  constructor(photo, labels) {
    this.w = photo.width; this.h = photo.height;
    this.src = photo.data;
    this.labels = labels;
    this.out = new ImageData(this.w, this.h);
    this.lum = new Float32Array(this.w * this.h);
    const s = this.src;
    for (let i = 0, n = this.lum.length; i < n; i++) {
      this.lum[i] = (0.299 * s[i * 4] + 0.587 * s[i * 4 + 1] + 0.114 * s[i * 4 + 2]) / 255;
    }
    this.computeRefs();
  }

  /** Mediaan-helderheid per zone: het "normale" licht op dat onderdeel. */
  computeRefs() {
    const hist = Array.from({ length: MAX_ZONES + 1 }, () => new Uint32Array(256));
    const count = new Uint32Array(MAX_ZONES + 1);
    for (let i = 0; i < this.labels.length; i++) {
      const z = this.labels[i];
      if (!z) continue;
      hist[z][Math.min(255, (this.lum[i] * 255) | 0)]++;
      count[z]++;
    }
    this.ref = new Float32Array(MAX_ZONES + 1).fill(0.5);
    this.count = count;
    for (let z = 1; z <= MAX_ZONES; z++) {
      if (!count[z]) continue;
      let acc = 0; const half = count[z] / 2;
      for (let b = 0; b < 256; b++) { acc += hist[z][b]; if (acc >= half) { this.ref[z] = Math.max(0.04, (b + 0.5) / 255); break; } }
    }
  }

  /**
   * @param {Object} choices  { [zoneId]: { rgb:[r,g,b], type, schaduw, keep } }
   *   keep=true → originele pixels behouden (gekozen kleur = kleur op de foto)
   * @param {number} spotlight  zone die even extra in de verf gezet wordt (0 = geen)
   */
  render(choices, spotlight = 0) {
    const s = this.src, o = this.out.data, L = this.lum, lab = this.labels;
    const n = lab.length;
    // per zone voorbereiden
    const cfg = [];
    for (let z = 0; z <= MAX_ZONES; z++) {
      const c = choices[z];
      if (!z || !c || c.keep) { cfg[z] = null; continue; }
      const type = c.type || 'mat';
      // heel donkere kleuren (bv. #000000) iets optillen, anders verdwijnt alle reliëf
      const dark = (0.299 * c.rgb[0] + 0.587 * c.rgb[1] + 0.114 * c.rgb[2]) < 40;
      const lift = (v) => (dark ? 26 + v * 0.9 : v);
      cfg[z] = {
        r: lift(c.rgb[0]), g: lift(c.rgb[1]), b: lift(c.rgb[2]),
        ref: this.ref[z],
        k: (c.schaduw ?? 1) * (type === 'silk' ? 1.25 : 1),
        spec: type === 'silk' ? 1.6 : 1,
        glitter: type === 'glitter',
        glow: type === 'glow',
      };
    }
    for (let i = 0; i < n; i++) {
      const p = i * 4, z = lab[i], c = cfg[z];
      let r, g, b;
      if (!c) {
        r = s[p]; g = s[p + 1]; b = s[p + 2];
      } else {
        const Lr = c.ref, l = L[i];
        let f = l / Lr;                       // relatieve belichting
        f = 1 + (f - 1) * c.k;
        if (f < 0) f = 0;
        const fd = f < 1.25 ? f : 1.25;       // diffuus deel (vermenigvuldigen)
        let sp = l - Lr * 1.25;               // glans (optellen)
        sp = sp > 0 ? sp * 255 * c.spec : 0;
        r = c.r * fd + sp; g = c.g * fd + sp; b = c.b * fd + sp;
        if (c.glow) { r = r * 0.85 + 38; g = g * 0.85 + 40; b = b * 0.85 + 30; }
        if (c.glitter) {
          const hsh = ((i * 2654435761) >>> 0) / 4294967296;
          if (hsh < 0.035) { const k = 60 + hsh * 3000; r += k; g += k; b += k; }
          else if (hsh > 0.985) { r *= 0.8; g *= 0.8; b *= 0.8; }
        }
      }
      if (spotlight && z !== spotlight) {
        // andere delen even vervagen zodat de gekozen zone opvalt
        r = r * 0.45 + 140; g = g * 0.45 + 140; b = b * 0.45 + 140;
      }
      o[p] = r > 255 ? 255 : r; o[p + 1] = g > 255 ? 255 : g; o[p + 2] = b > 255 ? 255 : b; o[p + 3] = 255;
    }
    return this.out;
  }

  zoneAt(x, y) {
    const xi = Math.max(0, Math.min(this.w - 1, Math.round(x)));
    const yi = Math.max(0, Math.min(this.h - 1, Math.round(y)));
    return this.labels[yi * this.w + xi];
  }
}

/** Laadt foto + masker van een product en maakt een Recolorer. */
export async function loadProduct(product, urlFor = (p) => p) {
  const [photo, mask] = await Promise.all([loadImage(urlFor(product.foto)), loadImage(urlFor(product.masker))]);
  const w = photo.naturalWidth, h = photo.naturalHeight;
  const rc = new Recolorer(imageData(photo, w, h), decodeLabels(mask, w, h));
  rc.photoImg = photo;
  return rc;
}

/** Zet keuzes (zone → kleur-id) om naar render-instructies. */
export function choicesFor(product, selection, colorsById) {
  const out = {};
  for (const z of product.zones) {
    const col = colorsById[selection[z.id]];
    if (!col) continue;
    out[z.id] = {
      rgb: hexToRgb(col.hex), type: col.type, schaduw: z.schaduw ?? 1,
      keep: col.id === z.fotokleur,
    };
  }
  return out;
}
