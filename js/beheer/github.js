// Praten met de GitHub-API: bestanden lezen en wijzigingen als één commit op `main` zetten.
// GitHub Pages zet de site daarna vanzelf opnieuw online (±1 minuut).
// De sleutel is een fijnmazige token met enkel "Contents: Read and write" op deze repository.
import { CONFIG } from '../config.js';
import { st } from './state.js';

/** Map waarin de iPhone-opdracht nieuwe foto's zet (nog geen print). */
export const INBOX = 'img/inbox';

/**
 * Eén API-oproep. opts: { method, body, token, accept, raw }.
 * Bij een fout wordt een Error gegooid met `status` (bv. 401 = sleutel verlopen, 422 = iemand anders sloeg net iets op).
 */
export async function gh(path, opts = {}) {
  const { owner, repo } = CONFIG.github;
  const r = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, {
    method: opts.method || 'GET',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${opts.token || st.token}`,
      Accept: opts.accept || 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) {
    let msg = ''; try { msg = (await r.json()).message; } catch { /* geen JSON */ }
    const e = new Error(`GitHub ${r.status}: ${msg}`); e.status = r.status; throw e;
  }
  return opts.raw ? r : r.json();
}

const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
/** Een bestand uit de repository lezen (rechtstreeks, dus ook als het nog niet op de site staat). */
export const readRaw = (p) => gh(`/contents/${encPath(p)}?ref=${CONFIG.github.branch}`, { accept: 'application/vnd.github.raw+json', raw: true });
export const readJSON = async (p) => (await readRaw(p)).json();

/**
 * Bestanden schrijven en wissen in één commit (via de Git Data API: blobs → tree → commit → ref).
 * files: [{ path, text } | { path, base64 }]; deletes: [pad].
 * Was `main` intussen veranderd, dan weigert GitHub de laatste stap (422) en verandert er niets.
 * @returns {Object} per geschreven pad de git-sha van de nieuwe inhoud
 */
export async function commitFiles(files, deletes, message) {
  const br = CONFIG.github.branch;
  const ref = await gh(`/git/ref/heads/${br}`);
  const base = ref.object.sha;
  const baseCommit = await gh(`/git/commits/${base}`);
  const tree = [], shas = {};
  for (const f of files) {
    const blob = await gh('/git/blobs', { method: 'POST', body: f.base64 ? { content: f.base64, encoding: 'base64' } : { content: f.text, encoding: 'utf-8' } });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    shas[f.path] = blob.sha;
  }
  for (const d of deletes) tree.push({ path: d, mode: '100644', type: 'blob', sha: null });
  const t = await gh('/git/trees', { method: 'POST', body: { base_tree: baseCommit.tree.sha, tree } });
  const c = await gh('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [base] } });
  await gh(`/git/refs/heads/${br}`, { method: 'PATCH', body: { sha: c.sha } });
  return shas;
}

/**
 * Versie (git-sha) van elk bestand in data/, bv. { 'data/producten.json': 'a1b2…' }.
 * Zo zien we bij het opslaan of iemand anders (ander toestel of tabblad) intussen iets veranderde.
 */
export async function dataVersions() {
  const list = await gh(`/contents/data?ref=${CONFIG.github.branch}`);
  return Object.fromEntries((Array.isArray(list) ? list : []).map((f) => [f.path, f.sha]));
}

/** Foto's in de inbox, nieuwste eerst. Geen inbox (of fout) = lege lijst. */
export async function readInbox() {
  try {
    const list = await gh(`/contents/${INBOX}?ref=${CONFIG.github.branch}`);
    return (Array.isArray(list) ? list : []).filter((f) => f.type === 'file' && /\.(jpe?g|png|webp|heic)$/i.test(f.name))
      .map((f) => f.path).sort().reverse();
  } catch { return []; }
}
