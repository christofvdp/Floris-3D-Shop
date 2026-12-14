// Kleine stukjes gebruikersinterface die op elke pagina terugkomen: melding (toast), mandje-teller,
// paginatitel en confetti.
import { $, reduceMotion } from '../lib/util.js';
import { S } from './data.js';

let toastTimer;
/** Korte melding onderaan het scherm. `html` mag opmaak bevatten: zet invoer zelf door esc(). */
export function toast(html, ms = 3800) {
  const t = $('.toast');
  t.innerHTML = html; t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; // animatie opnieuw starten
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

/** Het getal op het mandje-icoon. `pop` = even laten opspringen. */
export function updateBadge(count, pop = false) {
  const b = $('[data-cartcount]');
  b.textContent = count; b.hidden = count === 0;
  if (pop && !reduceMotion) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}

/** Titel van het browsertabblad: "Pagina · Shopnaam". */
export function setTitle(t) { document.title = t ? `${t} · ${S.inst.shopNaam}` : S.inst.shopNaam; }

/** Feestelijke confetti op de bedankpagina (niet bij "minder beweging"). */
export function confetti() {
  if (reduceMotion) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  const cols = ['#00B3FF', '#FFC93C', '#3B6CFF', '#22C7A9', '#8B5CF6', '#FF8A3D'];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = cols[i % cols.length];
    c.style.animationDuration = 1.8 + Math.random() * 2 + 's';
    c.style.animationDelay = Math.random() * 0.6 + 's';
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(c);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 5000);
}

/** Achtergrondkleuren voor de kaartjes, om beurten. */
export const TILES = ['var(--tile1)', 'var(--tile2)', 'var(--tile3)', 'var(--tile4)', 'var(--tile5)'];
export const tileFor = (i) => TILES[Math.max(0, i) % TILES.length];
