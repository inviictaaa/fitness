// Shared helpers used by every page.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, EMAIL_DOMAIN, SITE_NAME } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
export const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR-ANON');
export { SITE_NAME };

export const toEmail = (username) => `${username}@${EMAIL_DOMAIN}`;

// ---------- small utilities ----------

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Local calendar date as YYYY-MM-DD (not UTC, so "today" matches the person's clock). */
export function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(str, n) {
  const [y, m, d] = str.split('-').map(Number);
  return todayStr(new Date(y, m - 1, d + n));
}

export function parseDay(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function avatar(name, cls = '') {
  const n = String(name || '?');
  let hash = 0;
  for (const ch of n) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="avatar ${cls}" style="--h:${hash}" aria-hidden="true">${esc(n[0].toUpperCase())}</span>`;
}

/** Streak drawn the way you'd count it on a wall: four strokes and a slash per five days. */
export function tally(n, maxStrokes = 30) {
  const shown = Math.min(n, maxStrokes);
  const full = Math.floor(shown / 5);
  const rest = shown % 5;
  let html = '';
  for (let g = 0; g < full; g++) html += '<span class="tally-group"><i></i><i></i><i></i><i></i><i class="slash"></i></span>';
  if (rest) html += `<span class="tally-group">${'<i></i>'.repeat(rest)}</span>`;
  return `<span class="tally" role="img" aria-label="${n} day streak">${html}</span>`;
}

export function toast(message, type = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), type === 'err' ? 6000 : 3000);
}

export function debounce(fn, ms = 400) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// ---------- photos ----------

/** Shrinks a photo in the browser so uploads are fast and the free storage lasts. */
export async function prepareImage(file, max = 1400, quality = 0.82) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (JPG or PNG).');
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error("Couldn't read that image. Try a JPG or PNG.");
  }
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image conversion failed.'))), 'image/jpeg', quality)
  );
}

export async function uploadPhoto(userId, blob) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

/** Photos are private, so each one needs a temporary signed link. */
export async function signUrls(paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {};
  const { data } = await sb.storage.from('photos').createSignedUrls(unique, 3600);
  const map = {};
  (data || []).forEach((d) => {
    if (d.signedUrl) map[d.path] = d.signedUrl;
  });
  return map;
}

// ---------- auth guard + navigation ----------

function showSetupNeeded() {
  document.body.innerHTML = `
    <main class="center-msg">
      <h1>Almost there</h1>
      <p>This site isn't connected to a database yet. Open <code>js/config.js</code>, paste in your Supabase URL and anon key, and reload. The README walks through it.</p>
    </main>`;
}

function renderNav(profile) {
  const el = document.getElementById('nav');
  if (!el) return;
  const here = location.pathname.split('/').pop() || 'index.html';
  const links = [['feed.html', 'Feed'], ['tracker.html', 'Tracker'], ...(profile.is_admin ? [['admin.html', 'Admin']] : [])]
    .map(([href, label]) => `<a href="${href}" ${here === href ? 'aria-current="page"' : ''}>${label}</a>`)
    .join('');
  el.innerHTML = `
    <div class="nav-inner">
      <a class="brand" href="feed.html">${esc(SITE_NAME)}</a>
      <nav class="nav-links" aria-label="Main">${links}</nav>
      <div class="nav-user">
        ${avatar(profile.username)}
        <span class="nav-name">${esc(profile.username)}</span>
        <button class="btn quiet sm" id="logout" type="button">Log out</button>
      </div>
    </div>`;
  el.querySelector('#logout').addEventListener('click', async () => {
    await sb.auth.signOut();
    location.href = 'index.html';
  });
}

/**
 * Call at the top of every signed-in page. Resolves with { user, profile } or,
 * if the visitor isn't allowed here, redirects and never resolves.
 */
export async function requireAuth({ admin = false } = {}) {
  if (!configured) {
    showSetupNeeded();
    return new Promise(() => {});
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    location.replace('index.html');
    return new Promise(() => {});
  }
  const { data: profile } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (!profile) {
    await sb.auth.signOut();
    location.replace('index.html');
    return new Promise(() => {});
  }
  if (profile.is_banned) {
    await sb.auth.signOut();
    location.replace('index.html?banned=1');
    return new Promise(() => {});
  }
  if (admin && !profile.is_admin) {
    location.replace('feed.html');
    return new Promise(() => {});
  }
  renderNav(profile);
  return { user: session.user, profile };
}
