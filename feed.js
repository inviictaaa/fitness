import { sb, requireAuth, esc, avatar, timeAgo, toast, prepareImage, uploadPhoto, signUrls } from './app.js';

const { user, profile } = await requireAuth();
const $ = (id) => document.getElementById(id);

const PAGE = 15;
const CATS = { workout: 'Workout', progress: 'Progress check', general: 'General' };
const state = { filter: 'all', limit: PAGE, more: false, posts: [], comments: {}, likes: {}, urls: {}, open: new Set(), file: null };

const group = (rows, key) => (rows || []).reduce((acc, r) => ((acc[r[key]] ||= []).push(r), acc), {});

// ---------- announcement ----------
{
  const { data } = await sb.from('settings').select('value').eq('key', 'announcement').maybeSingle();
  if (data?.value?.trim()) {
    $('announcement').textContent = data.value;
    $('announcement').hidden = false;
  }
}

// ---------- loading + rendering ----------
async function load() {
  let q = sb.from('posts').select('*, profiles(username)')
    .order('pinned', { ascending: false }).order('created_at', { ascending: false })
    .range(0, state.limit); // one extra row tells us whether there is more
  if (state.filter !== 'all') q = q.eq('category', state.filter);
  const { data, error } = await q;
  if (error) return toast(error.message, 'err');

  state.more = data.length > state.limit;
  state.posts = data.slice(0, state.limit);
  const ids = state.posts.map((p) => p.id);

  if (ids.length) {
    const [c, l] = await Promise.all([
      sb.from('comments').select('*, profiles(username)').in('post_id', ids).order('created_at'),
      sb.from('likes').select('post_id,user_id').in('post_id', ids),
    ]);
    state.comments = group(c.data, 'post_id');
    state.likes = group(l.data, 'post_id');
  } else {
    state.comments = {};
    state.likes = {};
  }
  state.urls = await signUrls(state.posts.map((p) => p.image_path));
  $('new-pill').hidden = true;
  renderAll();
}

function commentHTML(c) {
  const mine = c.user_id === user.id;
  return `<div class="comment" data-cid="${c.id}">
    ${avatar(c.profiles?.username)}
    <div>
      <div class="meta"><strong>${esc(c.profiles?.username || 'unknown')}</strong> · ${timeAgo(c.created_at)}${
        mine || profile.is_admin ? '<button type="button" data-action="del-comment">Delete</button>' : ''}</div>
      <p>${esc(c.body)}</p>
    </div>
  </div>`;
}

function postHTML(p) {
  const likes = state.likes[p.id] || [];
  const comments = state.comments[p.id] || [];
  const liked = likes.some((l) => l.user_id === user.id);
  const open = state.open.has(p.id);
  const name = p.profiles?.username || 'unknown';
  const img = p.image_path && state.urls[p.image_path]
    ? `<img class="post-img" loading="lazy" src="${esc(state.urls[p.image_path])}" alt="Photo posted by ${esc(name)}">` : '';
  return `<article class="panel post ${p.pinned ? 'pinned' : ''}" data-id="${p.id}">
    <div class="post-head">
      ${avatar(name)}
      <div class="who"><strong>${esc(name)}</strong> <span class="muted small">${timeAgo(p.created_at)}${p.pinned ? ' · pinned' : ''}</span></div>
      <span class="badge ${p.category}">${CATS[p.category]}</span>
    </div>
    <p class="post-body">${esc(p.body)}</p>
    ${img}
    <div class="post-actions">
      <button type="button" class="act ${liked ? 'on' : ''}" data-action="like" aria-pressed="${liked}">Cheer ${likes.length || ''}</button>
      <button type="button" class="act" data-action="toggle-comments" aria-expanded="${open}">Comments ${comments.length || ''}</button>
      ${profile.is_admin ? `<button type="button" class="act" data-action="pin">${p.pinned ? 'Unpin' : 'Pin'}</button>` : ''}
      ${p.user_id === user.id || profile.is_admin ? '<button type="button" class="act danger" data-action="delete">Delete</button>' : ''}
    </div>
    <div class="comments" ${open ? '' : 'hidden'}>
      ${comments.map(commentHTML).join('')}
      <form class="comment-form" data-action="comment">
        <input type="text" maxlength="500" placeholder="Write a comment" aria-label="Write a comment" required>
        <button class="btn sm" type="submit">Reply</button>
      </form>
    </div>
  </article>`;
}

function renderAll() {
  const list = $('list');
  list.innerHTML = state.posts.length
    ? state.posts.map(postHTML).join('')
    : `<div class="empty">${state.filter === 'all' ? 'Nothing here yet. Post the first workout.' : 'No posts in this category yet.'}</div>`;
  $('more').hidden = !state.more;
}

function repaint(id) {
  const old = document.querySelector(`.post[data-id="${id}"]`);
  const post = state.posts.find((p) => p.id === id);
  if (!old || !post) return renderAll();
  const t = document.createElement('template');
  t.innerHTML = postHTML(post).trim();
  old.replaceWith(t.content.firstChild);
}

// ---------- composer ----------
function syncComposer() {
  const cat = document.querySelector('input[name="cat"]:checked').value;
  $('progress-hint').hidden = !(cat === 'progress' && !state.file);
  $('body').placeholder = cat === 'progress' ? 'How are you feeling about your progress?' : cat === 'workout' ? 'What did you do today?' : "What's on your mind?";
}
document.querySelectorAll('input[name="cat"]').forEach((r) => r.addEventListener('change', syncComposer));

$('photo').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (!f) return;
  state.file = f;
  $('preview-img').src = URL.createObjectURL(f);
  $('preview').hidden = false;
  $('photo-label').textContent = 'Change photo';
  syncComposer();
});
function clearPhoto() {
  state.file = null;
  $('photo').value = '';
  $('preview').hidden = true;
  $('photo-label').textContent = 'Add a photo';
  syncComposer();
}
$('remove-photo').addEventListener('click', clearPhoto);

$('composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const category = document.querySelector('input[name="cat"]:checked').value;
  const body = $('body').value.trim();
  if (!body) return;
  if (category === 'progress' && !state.file) return toast('Add a photo for your progress check.', 'err');

  const btn = $('post-btn');
  btn.disabled = true;
  btn.textContent = 'Posting…';
  let path = null;
  try {
    if (state.file) path = await uploadPhoto(user.id, await prepareImage(state.file));
    const { error } = await sb.from('posts').insert({ user_id: user.id, category, body, image_path: path });
    if (error) {
      if (path) await sb.storage.from('photos').remove([path]);
      throw error;
    }
    $('body').value = '';
    clearPhoto();
    toast('Posted.');
    await load();
  } catch (ex) {
    toast(ex.message || "Couldn't post. Try again.", 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Post';
  }
});

// ---------- post actions (event delegation) ----------
$('list').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.tagName === 'FORM') return;
  const card = btn.closest('.post');
  const id = card?.dataset.id;
  const action = btn.dataset.action;

  if (action === 'toggle-comments') {
    state.open.has(id) ? state.open.delete(id) : state.open.add(id);
    repaint(id);
    if (state.open.has(id)) document.querySelector(`.post[data-id="${id}"] .comment-form input`)?.focus();
  }

  if (action === 'like') {
    const likes = (state.likes[id] ||= []);
    const mine = likes.findIndex((l) => l.user_id === user.id);
    if (mine >= 0) {
      likes.splice(mine, 1);
      repaint(id);
      const { error } = await sb.from('likes').delete().eq('post_id', id).eq('user_id', user.id);
      if (error) toast(error.message, 'err');
    } else {
      likes.push({ post_id: id, user_id: user.id });
      repaint(id);
      const { error } = await sb.from('likes').insert({ post_id: id, user_id: user.id });
      if (error) toast(error.message, 'err');
    }
  }

  if (action === 'pin') {
    const post = state.posts.find((p) => p.id === id);
    const { error } = await sb.from('posts').update({ pinned: !post.pinned }).eq('id', id);
    if (error) return toast(error.message, 'err');
    load();
  }

  if (action === 'delete') {
    if (!confirm('Delete this post? This can’t be undone.')) return;
    const post = state.posts.find((p) => p.id === id);
    const { error } = await sb.from('posts').delete().eq('id', id);
    if (error) return toast(error.message, 'err');
    if (post?.image_path) await sb.storage.from('photos').remove([post.image_path]);
    state.posts = state.posts.filter((p) => p.id !== id);
    card.remove();
    toast('Post deleted.');
  }

  if (action === 'del-comment') {
    const cid = btn.closest('.comment').dataset.cid;
    const { error } = await sb.from('comments').delete().eq('id', cid);
    if (error) return toast(error.message, 'err');
    state.comments[id] = (state.comments[id] || []).filter((c) => c.id !== cid);
    repaint(id);
  }
});

$('list').addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-action="comment"]');
  if (!form) return;
  e.preventDefault();
  const id = form.closest('.post').dataset.id;
  const input = form.querySelector('input');
  const body = input.value.trim();
  if (!body) return;
  input.disabled = true;
  const { data, error } = await sb.from('comments').insert({ post_id: id, user_id: user.id, body })
    .select('*, profiles(username)').single();
  if (error) {
    input.disabled = false;
    return toast(error.message, 'err');
  }
  (state.comments[id] ||= []).push(data);
  state.open.add(id);
  repaint(id);
  document.querySelector(`.post[data-id="${id}"] .comment-form input`)?.focus();
});

// ---------- filters + paging ----------
document.querySelectorAll('.filters button').forEach((b) =>
  b.addEventListener('click', () => {
    state.filter = b.dataset.filter;
    state.limit = PAGE;
    document.querySelectorAll('.filters button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    load();
  })
);
$('more').addEventListener('click', () => {
  state.limit += PAGE;
  load();
});
$('new-pill').addEventListener('click', load);

// ---------- live updates: tell people there's something new instead of reshuffling the page ----------
const onChange = (payload) => {
  const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
  if (row?.user_id === user.id) return;
  $('new-pill').hidden = false;
};
sb.channel('feed-live')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, onChange)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, onChange)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'likes' }, onChange)
  .subscribe();

syncComposer();
await load();
