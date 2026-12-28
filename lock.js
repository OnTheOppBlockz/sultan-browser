document.documentElement.dataset.look = SultanTheme.traceLook() ? (localStorage.getItem('sultan-shellTheme') === 'white' ? 'trace light' : 'trace') : localStorage.getItem('sultan-shellTheme') === 'dark' ? 'dark' : 'light';
try { document.documentElement.dataset.motion = localStorage.getItem('sultan-motion') || 'full'; } catch { /* follows Windows */ }
const pw = document.getElementById('pw');
const pw2 = document.getElementById('pw2');
const go = document.getElementById('go');
const subtitle = document.getElementById('subtitle');
const error = document.getElementById('error');
const warn = document.getElementById('warn');
const forgot = document.getElementById('forgot');
const recoverBox = document.getElementById('recover');
const rkey = document.getElementById('rkey');
const rpw = document.getElementById('rpw');
const rpw2 = document.getElementById('rpw2');
const rgo = document.getElementById('rgo');
const back = document.getElementById('back');
const unlockParts = [pw.parentElement, go];
let setupMode = false;
let hasRecovery = false;
let authReady = false;
go.disabled = true;

// A persistent live region announces a changed state once, even when the
// visible hint was previously hidden. Never put password/key values here.
function announceLock(id, text) {
  const region = document.getElementById(id);
  if (region.textContent !== text) region.textContent = text;
}

// From the first wrong attempt on, say how many are left before the wipe
function showRemaining(remaining) {
  if (remaining == null || remaining >= 5) { warn.hidden = true; announceLock('warn-live', ''); return; }
  warn.textContent = remaining === 1
    ? 'Last attempt. One more wrong password or recovery key erases everything in Sultan.'
    : remaining + ' attempts left before Sultan erases everything.';
  warn.hidden = false;
  announceLock('warn-live', T(warn.textContent));
}

function showSetup(message, keepTyped = false) {
  setupMode = true;
  subtitle.textContent = 'Create a password to protect Sultan.';
  go.textContent = 'Create password';
  document.getElementById('pw2-wrap').hidden = false;
  forgot.hidden = true;
  recoverBox.hidden = true;
  back.hidden = true;
  go.before(document.getElementById('caps'));
  unlockParts.forEach((el) => { el.hidden = false; });
  // Said before it is too late: nobody expects it
  const rules = [T('Use at least 10 characters.'), T('Remember it well: 5 wrong passwords in a row erase everything in Sultan.')];
  warn.replaceChildren(rules[0], document.createElement('br'), rules[1]);
  warn.hidden = false;
  announceLock('warn-live', rules.join(' '));
  if (message) error.textContent = message;
  if (!keepTyped) pw.value = '';
  pw2.value = '';
  pw.focus();
}

function showUnlock() {
  setupMode = false;
  document.getElementById('strength').hidden = true;
  announceLock('strength-live', '');
  subtitle.textContent = 'Enter your password to continue.';
  go.textContent = 'Unlock';
  document.getElementById('pw2-wrap').hidden = true;
  recoverBox.hidden = true;
  back.hidden = true;
  go.before(document.getElementById('caps'));
  unlockParts.forEach((el) => { el.hidden = false; });
  forgot.hidden = !hasRecovery;
  error.textContent = '';
  pw.focus();
}

function showRecover() {
  document.getElementById('strength').hidden = true;
  announceLock('strength-live', '');
  subtitle.textContent = 'Enter your recovery key and choose a new password.';
  unlockParts.forEach((el) => { el.hidden = true; });
  forgot.hidden = true;
  recoverBox.hidden = false;
  back.hidden = false;
  rgo.before(document.getElementById('caps'));
  error.textContent = '';
  rkey.focus();
}

(async () => {
  const state = await window.sultan.authState();
  if (state.unreadable) { showUnlock(); unlockParts.forEach((el) => { el.hidden = true; }); error.textContent = T('Sultan can’t read its password file at the moment. Nothing was deleted. Restart the PC and open Sultan again.'); return; }
  hasRecovery = !!state.recovery;
  if (!state.hasPassword) { showSetup(undefined, true); rateStrength(); } else { showUnlock(); showRemaining(state.remaining); }
  if (state.panicKey) document.getElementById('foot').textContent = state.panicKey.replace(/CommandOrControl|Control/g, 'Ctrl') + ' locks Sultan from any app';
  authReady = true;
  go.disabled = false;
})().catch(() => { error.textContent = 'Something went wrong while loading the page.'; });

let failureShake;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion.addEventListener('change', (event) => { if (event.matches) failureShake?.cancel(); });
function handleFailure(res) {
  if (res.wiped) { hasRecovery = false; showSetup(res.error); return; }
  error.textContent = res.error;
  failureShake?.cancel();
  if (SultanGlow.lively()) {
    const animation = document.querySelector('.card').animate({ transform: [0, -9, 8, -5, 3, 0].map((n) => 'translateX(' + n + 'px)') }, { duration: 340, easing: 'ease-out' });
    failureShake = animation;
    const clear = () => { if (failureShake === animation) failureShake = null; };
    animation.finished.then(clear, clear);
  }
  // A format/length or temporary error can omit the count. Keep the last
  // authoritative warning until main sends another one.
  if (res.remaining !== undefined) showRemaining(res.remaining);
}

let busy = false;
function setBusy(on) {
  busy = on;
  go.disabled = rgo.disabled = on;
  for (const link of [forgot, back]) link.setAttribute('aria-disabled', String(on));
  for (const field of [pw, pw2, rkey, rpw, rpw2]) field.readOnly = on;
  document.body.classList.toggle('opening', on);
  announceLock('operation-status', on ? T('Loading…') : '');
}
function showOpening(message) {
  subtitle.hidden = true;
  announceLock('operation-status', T(message));
  // Busy until this window closes. Should Sultan's window not appear, you can try again.
  setTimeout(() => {
    subtitle.hidden = false;
    setBusy(false);
    error.textContent = T('Try again');
  }, 25000);
}
async function submit() {
  if (!authReady || busy) return;
  error.textContent = '';
  if (setupMode && pw.value !== pw2.value) { error.textContent = 'Passwords don’t match.'; return; }
  setBusy(true);
  let opening = false;
  try {
    const res = setupMode ? await window.sultan.setupPassword(pw.value) : await window.sultan.verifyPassword(pw.value);
    if (!res.ok) {
      if (setupMode) error.textContent = res.error;
      else { handleFailure(res); pw.select(); }
    } else { opening = true; showOpening('Opening…'); }
  } catch { error.textContent = T('Try again'); }
  finally { if (!opening) setBusy(false); }
}

async function recover() {
  if (!authReady || busy) return;
  error.textContent = '';
  if (rpw.value !== rpw2.value) { error.textContent = 'The new passwords don’t match.'; return; }
  setBusy(true);
  let opening = false;
  try {
    const res = await window.sultan.recoverPassword(rkey.value, rpw.value);
    if (res.ok) { opening = true; showOpening('Password changed. Opening…'); }
    else handleFailure(res);
  } catch { error.textContent = T('Try again'); }
  finally { if (!opening) setBusy(false); }
}

const isSubmitKey = e => e.key === 'Enter' && !e.repeat && !e.isComposing && !e.defaultPrevented;
go.addEventListener('click', submit);
pw.addEventListener('keydown', (e) => {
  if (!authReady || !isSubmitKey(e)) return;
  if (setupMode && !pw2.value) pw2.focus(); // first box filled in: move on to "repeat password"
  else submit();
});
pw2.addEventListener('keydown', (e) => { if (isSubmitKey(e)) submit(); });
forgot.addEventListener('click', (e) => { e.preventDefault(); if (!busy) showRecover(); });
back.addEventListener('click', (e) => { e.preventDefault(); if (!busy) showUnlock(); });
rgo.addEventListener('click', recover);
[rkey, rpw].forEach((el, i) => el.addEventListener('keydown', (e) => { if (isSubmitKey(e)) [rpw, rpw2][i].focus(); }));
rpw2.addEventListener('keydown', (e) => { if (isSubmitKey(e)) recover(); });

/* ---------- show password, Caps Lock warning, strength hint ---------- */
// The eye shows what you typed (both boxes of a pair); it hides again when you unlock or switch away
const eyePairs = [[pw, pw2], [rpw, rpw2]];
for (const [a, b] of eyePairs) {
  const eye = a.parentElement.querySelector('.eye');
  eye.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor in the box
  eye.addEventListener('click', () => {
    const show = a.type === 'password';
    a.type = b.type = show ? 'text' : 'password';
    eye.classList.toggle('on', show);
    eye.title = eye.ariaLabel = show ? 'Hide password' : 'Show password';
    // Pointer activation keeps the current input; keyboard activation keeps
    // the eye focused so Tab advances instead of returning to it.
    if (document.activeElement !== eye) a.focus();
  });
}
function hideAllPasswords() {
  for (const [a, b] of eyePairs) {
    a.type = b.type = 'password';
    const eye = a.parentElement.querySelector('.eye');
    eye.classList.remove('on'); eye.title = eye.ariaLabel = 'Show password';
  }
}
window.addEventListener('blur', hideAllPasswords);

const caps = document.getElementById('caps');
let capsOn = false;
const renderCaps = () => {
  const visible = capsOn && [pw, pw2, rpw, rpw2].includes(document.activeElement);
  caps.hidden = !visible;
  announceLock('caps-live', visible ? T('Caps Lock is on') : '');
};
const capsCheck = (e) => {
  if (typeof e.getModifierState !== 'function') return;
  capsOn = e.getModifierState('CapsLock');
  renderCaps();
};
document.addEventListener('keydown', capsCheck);
document.addEventListener('keyup', capsCheck);
document.addEventListener('focusin', renderCaps);
window.addEventListener('blur', () => { capsOn = false; renderCaps(); });

// Only while creating a password: a quick sense of how hard it is to guess
const strength = document.getElementById('strength');
function rateStrength() {
  const v = pw.value;
  if (!setupMode || !v) { strength.hidden = true; announceLock('strength-live', ''); return; }
  let score = 0;
  if (v.length >= 8) score++;
  if (v.length >= 12) score++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;
  const [cls, word] = v.length < 10 ? ['weak', 'too short'] : score <= 1 ? ['weak', 'weak'] : score <= 3 ? ['ok', 'okay'] : ['good', 'strong'];
  if (strength.dataset.state !== word) {
    strength.dataset.state = word;
    strength.className = cls;
    strength.innerHTML = 'Password strength: <b></b>';
    strength.querySelector('b').textContent = word;
  }
  strength.hidden = false;
  announceLock('strength-live', T('Password strength: ') + T(word));
}
pw.addEventListener('input', rateStrength);
