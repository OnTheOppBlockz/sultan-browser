document.documentElement.dataset.look = SultanTheme.traceLook() ? 'trace' : localStorage.getItem('sultan-shellTheme') === 'dark' ? 'dark' : 'light';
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
const unlockParts = [pw.parentElement, go];
let setupMode = false;
let hasRecovery = false;

// A persistent live region announces a changed state once, even when the
// visible hint was previously hidden. Never put password/key values here.
function announceLock(id, text) {
  const region = document.getElementById(id);
  if (region.textContent !== text) region.textContent = text;
}

// Show the current count supplied by the main process before an attempt.
function showRemaining(remaining) {
  document.getElementById('wipe-rule').hidden = remaining == null;
  if (remaining == null) { warn.hidden = true; announceLock('warn-live', ''); return; }
  warn.textContent = remaining === 1
    ? 'Last attempt. One more wrong password or recovery key erases everything in Sultan.'
    : remaining + ' attempts left before Sultan erases everything.';
  warn.hidden = false;
  announceLock('warn-live', T(warn.textContent));
}

function showSetup(message) {
  setupMode = true;
  subtitle.textContent = 'Create a password to protect Sultan.';
  go.textContent = 'Create password';
  document.getElementById('password-rule').hidden = false;
  document.getElementById('recovery-rule').hidden = false;
  document.getElementById('pw2-wrap').hidden = false;
  forgot.hidden = true;
  recoverBox.hidden = true;
  unlockParts.forEach((el) => { el.hidden = false; });
  showRemaining(null);
  if (message) error.textContent = message;
  pw.value = ''; pw2.value = '';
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
  unlockParts.forEach((el) => { el.hidden = false; });
  forgot.hidden = !hasRecovery;
  document.getElementById('password-rule').hidden = true;
  document.getElementById('recovery-rule').hidden = hasRecovery;
  error.textContent = '';
  pw.focus();
}

function showRecover() {
  document.getElementById('strength').hidden = true;
  announceLock('strength-live', '');
  subtitle.textContent = 'Enter your recovery key and choose a new password.';
  document.getElementById('password-rule').hidden = false;
  document.getElementById('recovery-rule').hidden = true;
  unlockParts.forEach((el) => { el.hidden = true; });
  forgot.hidden = true;
  recoverBox.hidden = false;
  error.textContent = '';
  rkey.focus();
}

(async () => {
  const state = await window.sultan.authState();
  hasRecovery = !!state.recovery;
  if (!state.hasPassword) showSetup(); else showUnlock();
  showRemaining(state.remaining);
})();

function handleFailure(res) {
  if (res.wiped) {
    hasRecovery = false;
    showSetup(res.error);
    // The returned wipe result has no count. Read the new settings, never guess.
    window.sultan.authState().then(state => {
      if (setupMode && !state.hasPassword) showRemaining(state.remaining);
    }).catch(() => {});
    return;
  }
  error.textContent = res.error;
  if (SultanGlow.lively()) document.querySelector('.card').animate({ transform: [0, -9, 8, -5, 3, 0].map((n) => 'translateX(' + n + 'px)') }, { duration: 340, easing: 'ease-out' });
  if (Object.hasOwn(res, 'remaining')) showRemaining(res.remaining);
}

let busy = false;
async function submit() {
  if (busy) return; // a second Enter while unlocking must not start another unlock
  busy = true;
  error.textContent = '';
  document.body.classList.add('opening');
  go.disabled = true;
  try {
    if (setupMode) {
      if (pw.value !== pw2.value) { error.textContent = 'Passwords don’t match.'; return; }
      const res = await window.sultan.setupPassword(pw.value);
      if (!res.ok) error.textContent = res.error;
      else subtitle.textContent = 'Opening…';
    } else {
      const res = await window.sultan.verifyPassword(pw.value);
      if (!res.ok) { handleFailure(res); pw.select(); }
      else subtitle.textContent = 'Opening…';
    }
  } finally {
    busy = false;
    go.disabled = false;
    if (subtitle.textContent !== T('Opening…') && subtitle.textContent !== 'Opening…') document.body.classList.remove('opening');
  }
}

async function recover() {
  if (busy) return;
  error.textContent = '';
  if (rpw.value !== rpw2.value) { error.textContent = 'The new passwords don’t match.'; return; }
  busy = true;
  rgo.disabled = true;
  try {
    const res = await window.sultan.recoverPassword(rkey.value, rpw.value);
    if (res.ok) subtitle.textContent = 'Password changed. Opening…';
    else handleFailure(res);
  } finally {
    busy = false;
    rgo.disabled = false;
  }
}

const isSubmitKey = e => e.key === 'Enter' && !e.repeat && !e.isComposing && !e.defaultPrevented;
go.addEventListener('click', submit);
pw.addEventListener('keydown', (e) => {
  if (!isSubmitKey(e)) return;
  if (setupMode && !pw2.value) pw2.focus(); // first box filled in: move on to "repeat password"
  else submit();
});
pw2.addEventListener('keydown', (e) => { if (isSubmitKey(e)) submit(); });
forgot.addEventListener('click', (e) => { e.preventDefault(); showRecover(); });
document.getElementById('back').addEventListener('click', (e) => { e.preventDefault(); showUnlock(); });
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

// Show the panic key you chose
window.sultan.authState().then((st) => {
  if (st && st.panicKey) document.getElementById('foot').textContent = st.panicKey.replace(/CommandOrControl|Control/g, 'Ctrl') + ' locks Sultan from any app';
}).catch(() => {});
