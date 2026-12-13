// Foto's en filmpjes inlezen in de editor: verkleinen, omzetten naar webp (of jpg) en als dataURL bewaren
// tot ze bij het opslaan geüpload worden.
import { loadImage } from '../lib/recolor.js';
import { st, $$ } from './state.js';
import { urlFor } from './dashboard.js';
import { drawEditor } from './editor.js';

/** Maximale grootte van een filmpje (of GIF), want het gaat in de repository. */
export const MAX_VIDEO_MB = 15;

/** Afbeelding inlezen en tekenen op een canvas van maximaal `max` px breed of hoog. */
export async function loadScaled(file, max) {
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { bmp = await loadImage(URL.createObjectURL(file)); } // bv. oudere Safari
  const sw = bmp.width || bmp.naturalWidth, sh = bmp.height || bmp.naturalHeight;
  const s = Math.min(1, max / Math.max(sw, sh));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(sw * s); canvas.height = Math.round(sh * s);
  const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

/** Canvas als webp (kleiner), of jpg als de browser geen webp kan maken (Safari). */
export function toWebpOrJpeg(canvas) {
  let url = canvas.toDataURL('image/webp', 0.86), ext = 'webp';
  if (!url.startsWith('data:image/webp')) { url = canvas.toDataURL('image/jpeg', 0.88); ext = 'jpg'; }
  return { url, ext };
}


/** Voorbeelden van de al opgeslagen extra foto's laden. */
export async function loadMediaThumbs() {
  for (const el of $$('[data-msrc]')) {
    try { el.src = await urlFor(el.dataset.msrc); } catch { /* geen voorbeeld */ }
  }
}

const readAsDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

/** Gekozen foto's en filmpjes toevoegen aan st.edit.media. Foto's worden verkleind tot 1200 px. */
export async function addMedia(files) {
  for (const file of files) {
    const type = file.type || '';
    const video = type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    try {
      if (video) {
        if (file.size > MAX_VIDEO_MB * 1024 * 1024) { alert(`"${file.name}" is te groot (${(file.size / 1048576).toFixed(1)} MB). Maximaal ${MAX_VIDEO_MB} MB: maak het filmpje korter.`); continue; }
        const ext = (file.name.match(/\.(mp4|webm|mov|m4v)$/i)?.[1] || (type.includes('webm') ? 'webm' : type.includes('quicktime') ? 'mov' : 'mp4')).toLowerCase();
        st.edit.media.push({ video: true, ext, dataURL: await readAsDataURL(file) });
      } else if (type === 'image/gif') {
        if (file.size > MAX_VIDEO_MB * 1024 * 1024) { alert(`"${file.name}" is te groot. Maximaal ${MAX_VIDEO_MB} MB.`); continue; }
        st.edit.media.push({ video: false, ext: 'gif', dataURL: await readAsDataURL(file) });
      } else {
        const { url, ext } = await shrinkImage(file, 1200);
        st.edit.media.push({ video: false, ext, dataURL: url });
      }
    } catch (e) { alert(`"${file.name}" kon niet geladen worden.`); }
  }
  drawEditor();
}

async function shrinkImage(file, max) {
  return toWebpOrJpeg((await loadScaled(file, max)).canvas);
}
