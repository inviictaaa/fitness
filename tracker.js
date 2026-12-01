import { sb, requireAuth, esc, avatar, tally, toast, todayStr, addDays, parseDay, debounce } from './app.js';

const { user, profile } = await requireAuth();
const $ = (id) => document.getElementById(id);

const MAX_BACK_DAYS = 60;
const S = {
  day: todayStr(),
  habits: [],            // my habits
  myLogs: [],            // my completed habit-days, last 90 days
  team: { profiles: [], habits: [], logs: [], water: [] }, // everyone, for the selected day
  edit: false,
  goal: profile.water_goal,
};

// ---------- data ----------
async function loadMine() {
  const since = addDays(todayStr(), -90);
  const [h, l] = await Promise.all([
    sb.from('habits').select('*').eq('user_id', user.id).order('sort').order('created_at'),
    sb.from('habit_logs').select('habit_id,log_date').eq('user_id', user.id).gte('log_date', since),
  ]);
  if (h.error || l.error) return toast((h.error || l.error).message, 'err');
  S.habits = h.data;
  S.myLogs = l.data;
}

async function loadTeam() {
  const [p, h, l, w] = await Promise.all([
    sb.from('profiles').select('id,username,water_goal,is_banned'),
    sb.from('habits').select('id,user_id'),
    sb.from('habit_logs').select('habit_id,user_id').eq('log_date', S.day),
    sb.from('water_logs').select('user_id,ounces').eq('log_date', S.day),
  ]);
  const err = p.error || h.error || l.error || w.error;
  if (err) return toast(err.message, 'err');
  S.team = { profiles: p.data.filter((x) => !x.is_banned), habits: h.data, logs: l.data, water: w.data };
}

// ---------- helpers ----------
function dayLabel(d) {
  const t = todayStr();
  if (d === t) return 'Today';
  if (d === addDays(t, -1)) return 'Yesterday';
  return parseDay(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Fraction of that day's checklist I finished (only counting habits that already existed that day). */
function dayRatio(d) {
  const required = S.habits.filter((h) => todayStr(new Date(h.created_at)) <= d);
  if (!required.length) return 0;
  const ids = new Set(required.map((h) => h.id));
  const done = S.myLogs.filter((l) => l.log_date === d && ids.has(l.habit_id)).length;
  return done / required.length;
}

function streak() {
  let d = todayStr();
  if (dayRatio(d) < 1) d = addDays(d, -1); // today isn't over yet, so an unfinished today doesn't break the streak
  let n = 0;
  while (dayRatio(d) >= 1 && n < 90) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

const myWater = () => S.team.water.find((w) => w.user_id === user.id)?.ounces || 0;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';

// ---------- rendering ----------
function renderDay() {
  $('day-label').textContent = dayLabel(S.day);
  $('next').disabled = S.day >= todayStr();
  $('prev').disabled = S.day <= addDays(todayStr(), -MAX_BACK_DAYS);
  $('today').hidden = S.day === todayStr();
}

function renderMine() {
  const doneIds = new Set(S.myLogs.filter((l) => l.log_date === S.day).map((l) => l.habit_id));
  const total = S.habits.length;
  const done = S.habits.filter((h) => doneIds.has(h.id)).length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  const rows = S.habits.map((h) => `
    <li class="habit ${doneIds.has(h.id) ? 'done' : ''}" data-id="${h.id}">
      <button type="button" class="habit-row" data-action="toggle" aria-pressed="${doneIds.has(h.id)}">
        <span class="box">${CHECK}</span><span class="habit-name">${esc(h.name)}</span>
      </button>
      ${S.edit ? `<button type="button" class="rm" data-action="remove" aria-label="Remove ${esc(h.name)}">Remove</button>` : ''}
    </li>`).join('');

  $('mine').innerHTML = `
    <div class="panel-title">
      <h2>Your checklist</h2>
      <button type="button" class="btn quiet sm" data-action="edit">${S.edit ? 'Done editing' : 'Edit list'}</button>
    </div>
    <div class="meter ${total && done === total ? 'full' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Checklist progress"><div style="width:${pct}%"></div></div>
    <p class="small muted" style="margin:6px 0 0">${total ? `${done} of ${total} done` : 'No habits yet'}</p>
    ${total ? `<ul class="habit-list">${rows}</ul>` : '<div class="empty" style="margin:16px 0">Your list is empty. Add the first thing you want to do every day.</div>'}
    <form class="add-habit" id="add-habit">
      <input type="text" id="new-habit" maxlength="60" placeholder="Add a daily habit" aria-label="New habit name" required>
      <button class="btn" type="submit">Add</button>
    </form>`;
}

function renderWater() {
  const oz = myWater();
  const pct = Math.min(100, Math.round((oz / S.goal) * 100));
  $('water').innerHTML = `
    <div class="panel-title"><h2>Water</h2><span class="small muted">${pct}% of goal</span></div>
    <div class="water-readout"><span class="oz">${oz}</span><span class="muted">of ${S.goal} oz</span></div>
    <div class="bottle" role="progressbar" aria-valuemin="0" aria-valuemax="${S.goal}" aria-valuenow="${oz}" aria-label="Water intake"><div style="width:${pct}%"></div></div>
    <div class="water-btns">
      <button type="button" class="btn" data-water="8">+8 oz</button>
      <button type="button" class="btn" data-water="16">+16 oz</button>
      <button type="button" class="btn" data-water="24">+24 oz</button>
      <button type="button" class="btn quiet" data-water="-8">Undo 8 oz</button>
    </div>
    <label class="goal-row">Daily goal
      <input type="number" id="goal" min="8" max="400" step="4" value="${S.goal}" aria-label="Daily water goal in ounces"> oz
    </label>`;
}

function renderStreak() {
  const n = streak();
  const t = todayStr();
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  $('streak').innerHTML = `
    <div class="panel-title"><h2>Streak</h2></div>
    <div class="streak">
      <div class="num">${n}<small>${n === 1 ? 'day in a row' : 'days in a row'}</small></div>
      ${n ? tally(n) : '<span class="muted">Finish your whole checklist to start one.</span>'}
    </div>
    <h3 style="margin:22px 0 8px">Last 7 days</h3>
    <div class="week">${week.map((d) => `
      <button type="button" data-day="${d}" ${d === S.day ? 'aria-current="date"' : ''} aria-label="${esc(dayLabel(d))}, ${Math.round(dayRatio(d) * 100)}% done">
        <span class="bar"><i style="height:${Math.round(dayRatio(d) * 100)}%"></i></span>
        ${parseDay(d).toLocaleDateString(undefined, { weekday: 'short' })}
      </button>`).join('')}</div>`;
}

function renderTeam() {
  const rows = S.team.profiles.map((p) => {
    const total = S.team.habits.filter((h) => h.user_id === p.id).length;
    const done = Math.min(total, S.team.logs.filter((l) => l.user_id === p.id).length);
    const oz = S.team.water.find((w) => w.user_id === p.id)?.ounces || 0;
    const goal = p.id === user.id ? S.goal : p.water_goal;
    return { p, total, done, oz, goal, pct: total ? done / total : 0 };
  }).sort((a, b) => b.pct - a.pct || b.oz / b.goal - a.oz / a.goal || a.p.username.localeCompare(b.p.username));

  $('team').innerHTML = `
    <div class="panel-title"><h2>The crew</h2><span class="small muted">${esc(dayLabel(S.day))}</span></div>
    ${rows.length ? `<ul class="team">${rows.map((r) => `
      <li class="${r.p.id === user.id ? 'me' : ''}">
        ${avatar(r.p.username, 'lg')}
        <div class="name">${esc(r.p.username)}${r.p.id === user.id ? ' <span class="badge you">You</span>' : ''}${r.total && r.done === r.total ? ' <span class="full-note">Finished</span>' : ''}</div>
        <div class="stats">
          <div class="stat"><div class="meter" aria-hidden="true"><div style="width:${Math.round(r.pct * 100)}%"></div></div><span>${r.total ? `${r.done}/${r.total} habits` : 'No checklist'}</span></div>
          <div class="stat"><div class="meter water" aria-hidden="true"><div style="width:${Math.min(100, Math.round((r.oz / r.goal) * 100))}%"></div></div><span>${r.oz}/${r.goal} oz</span></div>
        </div>
      </li>`).join('')}</ul>` : '<div class="empty">Nobody here yet.</div>'}`;
}

const renderAll = () => { renderDay(); renderMine(); renderWater(); renderStreak(); renderTeam(); };

// ---------- actions ----------
async function toggleHabit(id) {
  const done = S.myLogs.some((l) => l.habit_id === id && l.log_date === S.day);
  if (done) {
    S.myLogs = S.myLogs.filter((l) => !(l.habit_id === id && l.log_date === S.day));
    S.team.logs = S.team.logs.filter((l) => !(l.habit_id === id && l.user_id === user.id));
  } else {
    S.myLogs.push({ habit_id: id, log_date: S.day });
    S.team.logs.push({ habit_id: id, user_id: user.id });
  }
  renderMine(); renderStreak(); renderTeam();

  const { error } = done
    ? await sb.from('habit_logs').delete().eq('habit_id', id).eq('log_date', S.day)
    : await sb.from('habit_logs').insert({ habit_id: id, user_id: user.id, log_date: S.day });
  if (error) {
    toast(error.message, 'err');
    await Promise.all([loadMine(), loadTeam()]);
    renderAll();
  }
}

async function addWater(delta) {
  const next = Math.max(0, Math.min(1000, myWater() + delta));
  const entry = S.team.water.find((w) => w.user_id === user.id);
  if (entry) entry.ounces = next;
  else S.team.water.push({ user_id: user.id, ounces: next });
  renderWater(); renderTeam();
  const { error } = await sb.from('water_logs').upsert({ user_id: user.id, log_date: S.day, ounces: next }, { onConflict: 'user_id,log_date' });
  if (error) {
    toast(error.message, 'err');
    await loadTeam();
    renderWater(); renderTeam();
  }
}

$('mine').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = btn.closest('.habit')?.dataset.id;
  if (btn.dataset.action === 'toggle') toggleHabit(id);
  if (btn.dataset.action === 'edit') { S.edit = !S.edit; renderMine(); }
  if (btn.dataset.action === 'remove') {
    const h = S.habits.find((x) => x.id === id);
    if (!confirm(`Remove "${h.name}"? Its history is deleted too.`)) return;
    const { error } = await sb.from('habits').delete().eq('id', id);
    if (error) return toast(error.message, 'err');
    S.habits = S.habits.filter((x) => x.id !== id);
    S.myLogs = S.myLogs.filter((l) => l.habit_id !== id);
    S.team.habits = S.team.habits.filter((x) => x.id !== id);
    S.team.logs = S.team.logs.filter((l) => l.habit_id !== id);
    renderMine(); renderStreak(); renderTeam();
  }
});

$('mine').addEventListener('submit', async (e) => {
  if (e.target.id !== 'add-habit') return;
  e.preventDefault();
  const input = $('new-habit');
  const name = input.value.trim();
  if (!name) return;
  const sort = S.habits.length ? Math.max(...S.habits.map((h) => h.sort)) + 1 : 0;
  const { data, error } = await sb.from('habits').insert({ user_id: user.id, name, sort }).select().single();
  if (error) return toast(error.message, 'err');
  S.habits.push(data);
  S.team.habits.push({ id: data.id, user_id: user.id });
  renderMine(); renderStreak(); renderTeam();
  $('new-habit').focus();
});

$('water').addEventListener('click', (e) => {
  const b = e.target.closest('[data-water]');
  if (b) addWater(Number(b.dataset.water));
});
$('water').addEventListener('change', async (e) => {
  if (e.target.id !== 'goal') return;
  const v = Math.round(Number(e.target.value));
  if (!(v >= 8 && v <= 400)) {
    toast('Pick a goal between 8 and 400 oz.', 'err');
    e.target.value = S.goal;
    return;
  }
  const { error } = await sb.from('profiles').update({ water_goal: v }).eq('id', user.id);
  if (error) return toast(error.message, 'err');
  S.goal = v;
  renderWater(); renderTeam();
});

$('streak').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-day]');
  if (b) await goTo(b.dataset.day);
});

async function goTo(d) {
  const t = todayStr();
  if (d > t) d = t;
  if (d < addDays(t, -MAX_BACK_DAYS)) return;
  S.day = d;
  await loadTeam();
  renderAll();
}
$('prev').addEventListener('click', () => goTo(addDays(S.day, -1)));
$('next').addEventListener('click', () => goTo(addDays(S.day, 1)));
$('today').addEventListener('click', () => goTo(todayStr()));

// ---------- live updates: other people's check-ins appear on the crew board ----------
const refreshTeam = debounce(async () => { await loadTeam(); renderTeam(); }, 400);
const onChange = (payload) => {
  const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
  if (row?.user_id === user.id) return;
  refreshTeam();
};
sb.channel('tracker-live')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'habit_logs' }, onChange)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'water_logs' }, onChange)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'habits' }, onChange)
  .subscribe();

// ---------- go ----------
await Promise.all([loadMine(), loadTeam()]);
renderAll();
