import { sb, configured, toEmail } from './app.js';

const $ = (id) => document.getElementById(id);
let mode = 'login';

const params = new URLSearchParams(location.search);
if (params.get('banned')) showNotice('This account has been disabled. Contact the person who runs this crew.');
if (!configured) showNotice('Setup needed: add your Supabase URL and key in js/config.js (see the README).');

function showNotice(text) {
  const n = $('notice');
  n.textContent = text;
  n.hidden = false;
}

if (configured) {
  const { data: { session } } = await sb.auth.getSession();
  if (session && !params.get('banned')) location.replace('feed.html');
}

function setMode(next) {
  mode = next;
  const signup = mode === 'signup';
  $('tab-login').setAttribute('aria-selected', String(!signup));
  $('tab-signup').setAttribute('aria-selected', String(signup));
  $('code-field').hidden = !signup;
  $('username-hint').hidden = !signup;
  $('password-hint').hidden = !signup;
  $('password').autocomplete = signup ? 'new-password' : 'current-password';
  $('submit').textContent = signup ? 'Create account' : 'Log in';
  $('error').textContent = '';
}
$('tab-login').addEventListener('click', () => setMode('login'));
$('tab-signup').addEventListener('click', () => setMode('signup'));

function friendlyError(err) {
  const msg = (err.message || '').toLowerCase();
  if (msg.includes('invalid login')) return 'Wrong username or password.';
  if (msg.includes('already registered')) return 'That username is taken. Pick another.';
  if (msg.includes('database error')) return "Couldn't create the account. The username may be taken, or the invite code is wrong.";
  if (msg.includes('email') && msg.includes('invalid')) return 'Signup was rejected by the server. If you run this site, change EMAIL_DOMAIN in js/config.js (see README).';
  if (msg.includes('rate limit')) return 'Too many attempts. Wait a minute and try again.';
  return err.message || 'Something went wrong. Try again.';
}

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!configured) return;
  const username = $('username').value.trim().toLowerCase();
  const password = $('password').value;
  const err = $('error');
  err.textContent = '';

  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    err.textContent = 'Usernames are 3–20 letters, numbers, or underscores.';
    return;
  }
  if (mode === 'signup' && password.length < 8) {
    err.textContent = 'Use a password with at least 8 characters.';
    return;
  }

  const btn = $('submit');
  btn.disabled = true;
  try {
    if (mode === 'signup') {
      const { data, error } = await sb.auth.signUp({
        email: toEmail(username),
        password,
        options: { data: { username, invite_code: $('code').value.trim() } },
      });
      if (error) throw error;
      if (!data.session) {
        err.textContent = 'Account created, but the server wants email confirmation. Turn off "Confirm email" in Supabase (see README).';
        return;
      }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email: toEmail(username), password });
      if (error) throw error;
    }
    location.href = 'feed.html';
  } catch (ex) {
    err.textContent = friendlyError(ex);
  } finally {
    btn.disabled = false;
  }
});
