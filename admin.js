import { sb, requireAuth, esc, avatar, timeAgo, toast } from './app.js';

const { user } = await requireAuth({ admin: true });
const $ = (id) => document.getElementById(id);

// ---------- stats ----------
async function loadStats() {
  const count = (table) => sb.from(table).select('*', { count: 'exact', head: true });
  const [m, p, c, h] = await Promise.all([count('profiles'), count('posts'), count('comments'), count('habit_logs')]);
  const box = (n, l) => `<div class="stat-box"><div class="n">${n ?? '–'}</div><div class="l">${l}</div></div>`;
  $('stats').innerHTML = box(m.count, 'Members') + box(p.count, 'Posts') + box(c.count, 'Comments') + box(h.count, 'Habits checked off');
}

// ---------- settings ----------
async function loadSettings() {
  const { data } = await sb.from('settings').select('key,value');
  const get = (k) => data?.find((r) => r.key === k)?.value ?? '';
  $('announcement').value = get('announcement');
  $('invite').value = get('invite_code');
}
async function saveSetting(key, value, okMsg) {
  const { error } = await sb.from('settings').upsert({ key, value }, { onConflict: 'key' });
  if (error) return toast(error.message, 'err');
  toast(okMsg);
}
$('announce-form').addEventListener('submit', (e) => {
  e.preventDefault();
  saveSetting('announcement', $('announcement').value.trim(), 'Announcement saved.');
});
$('invite-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('invite').value.trim();
  saveSetting('invite_code', v, v ? 'Invite code saved.' : 'Signups are now open to anyone.');
});

// ---------- members ----------
let members = [];
async function loadMembers() {
  const { data, error } = await sb.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) return toast(error.message, 'err');
  members = data;
  $('member-count').textContent = `${members.length} total`;
  $('members').innerHTML = members.map((m) => {
    const me = m.id === user.id;
    return `<tr data-id="${m.id}">
      <td><span style="display:inline-flex;align-items:center;gap:10px">${avatar(m.username)}<strong>${esc(m.username)}</strong>${me ? ' <span class="badge you">You</span>' : ''}</span></td>
      <td>${new Date(m.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
      <td>${m.is_admin ? '<span class="badge admin">Admin</span> ' : ''}${m.is_banned ? '<span class="badge banned">Banned</span>' : m.is_admin ? '' : 'Member'}</td>
      <td><div class="act-row">${me ? '<span class="muted small">This is you</span>' : `
        <button class="btn sm" data-action="admin">${m.is_admin ? 'Remove admin' : 'Make admin'}</button>
        <button class="btn sm ${m.is_banned ? '' : 'danger'}" data-action="ban">${m.is_banned ? 'Unban' : 'Ban'}</button>`}</div></td>
    </tr>`;
  }).join('');
}

$('members').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const m = members.find((x) => x.id === btn.closest('tr').dataset.id);
  let patch;
  if (btn.dataset.action === 'ban') {
    if (!m.is_banned && !confirm(`Ban ${m.username}? They'll be signed out and can't view or post anything.`)) return;
    patch = { is_banned: !m.is_banned };
  } else {
    if (!confirm(m.is_admin ? `Remove admin rights from ${m.username}?` : `Give ${m.username} full admin rights?`)) return;
    patch = { is_admin: !m.is_admin };
  }
  const { error } = await sb.from('profiles').update(patch).eq('id', m.id);
  if (error) return toast(error.message, 'err');
  toast('Updated.');
  loadMembers();
});

// ---------- post moderation ----------
let posts = [];
async function loadPosts() {
  const { data, error } = await sb.from('posts').select('*, profiles(username)').order('created_at', { ascending: false }).limit(40);
  if (error) return toast(error.message, 'err');
  posts = data;
  $('posts').innerHTML = posts.length ? posts.map((p) => `
    <div class="mod-post" data-id="${p.id}">
      ${avatar(p.profiles?.username)}
      <div>
        <strong>${esc(p.profiles?.username || 'unknown')}</strong>
        <span class="muted small">${timeAgo(p.created_at)} · ${esc(p.category)}${p.image_path ? ' · has photo' : ''}${p.pinned ? ' · pinned' : ''}</span>
        <p>${esc(p.body.length > 220 ? p.body.slice(0, 220) + '…' : p.body)}</p>
      </div>
      <div class="acts">
        <button class="btn sm" data-action="pin">${p.pinned ? 'Unpin' : 'Pin'}</button>
        <button class="btn sm danger" data-action="delete">Delete</button>
      </div>
    </div>`).join('') : '<div class="empty">No posts yet.</div>';
}

$('posts').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const p = posts.find((x) => x.id === btn.closest('.mod-post').dataset.id);
  if (btn.dataset.action === 'pin') {
    const { error } = await sb.from('posts').update({ pinned: !p.pinned }).eq('id', p.id);
    if (error) return toast(error.message, 'err');
  } else {
    if (!confirm('Delete this post and its photo?')) return;
    const { error } = await sb.from('posts').delete().eq('id', p.id);
    if (error) return toast(error.message, 'err');
    if (p.image_path) await sb.storage.from('photos').remove([p.image_path]);
    toast('Post deleted.');
  }
  loadPosts();
  loadStats();
});

await Promise.all([loadStats(), loadSettings(), loadMembers(), loadPosts()]);
