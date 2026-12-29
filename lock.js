try { document.documentElement.dataset.look = SultanTheme.traceLook() ? (localStorage.getItem('sultan-shellTheme') === 'white' ? 'trace light' : 'trace') : localStorage.getItem('sultan-shellTheme') === 'dark' ? 'dark' : 'light'; } catch { /* appearance must not prevent the lock from loading */ }
try { document.documentElement.dataset.motion = localStorage.getItem('sultan-motion') || 'full'; } catch { /* follows Windows */ }
const sayLock = text => typeof T === 'function' ? T(text) : text;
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
let busy = false;
let pendingCredential = false;
let stateGeneration = 0;
const retryLoad = document.getElementById('retry-load');
const closeLock = document.getElementById('close-lock');
const loadActions = document.getElementById('load-actions');
const less = document.getElementById('start-with-less');
let lessOffered = false;
function showLess(on) { if (less) less.hidden = !on; }
const clearCredentials = () => {
  for (const field of [pw, pw2, rkey, rpw, rpw2]) field.value = '';
};
go.disabled = rgo.disabled = true;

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
  showLess(lessOffered);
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
  const rules = [T('Use at least 10 characters.'), T('Remember it well: 5 wrong passwords in a row erase everything in Sultan.'), T('After unlocking, make a recovery key.')];
  warn.replaceChildren(rules[0], document.createElement('br'), rules[1], document.createElement('br'), rules[2]);
  warn.hidden = false;
  announceLock('warn-live', rules.join(' '));
  if (message) error.textContent = message;
  if (!keepTyped) pw.value = '';
  pw2.value = '';
  pw.focus();
}

function showUnlock() {
  showLess(lessOffered);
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
  showLess(false);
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

// State reads can be repeated; credential submissions never are.
function unavailable(message, canRetry = true) {
  authReady = false;
  showLess(false);
  setupMode = false;
  setBusy(false);
  go.disabled = rgo.disabled = true;
  subtitle.hidden = false;
  subtitle.textContent = sayLock('Could not open.');
  clearCredentials();
  hideAllPasswords();
  unlockParts.forEach(el => { el.hidden = true; });
  document.getElementById('pw2-wrap').hidden = true;
  document.getElementById('strength').hidden = true;
  announceLock('strength-live', '');
  warn.hidden = true;
  announceLock('warn-live', '');
  recoverBox.hidden = forgot.hidden = back.hidden = true;
  loadActions.hidden = false;
  retryLoad.disabled = !canRetry;
  error.textContent = sayLock(message);
  (canRetry ? retryLoad : closeLock).focus();
}
async function loadAuthState() {
  if (pendingCredential || retryLoad.disabled) return;
  const generation = ++stateGeneration;
  authReady = false;
  showLess(false);
  setBusy(true);
  go.disabled = rgo.disabled = true;
  for (const field of [pw, pw2, rkey, rpw, rpw2]) field.readOnly = false;
  subtitle.hidden = false;
  subtitle.textContent = sayLock('Loading…');
  error.textContent = '';
  retryLoad.disabled = true;
  loadActions.hidden = false;
  let timer;
  try {
    const state = await Promise.race([
      Promise.resolve().then(() => window.sultan.authState()),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 12000); })
    ]);
    if (generation !== stateGeneration) return;
    // Main's 3.3.1 auth state distinguishes an unreadable password file from a new profile.
    if (state?.unreadable === true) {
      unavailable('Sultan can’t read its password file at the moment. Nothing was deleted. Restart the PC and open Sultan again.');
      return;
    }
    if (!state || typeof state.hasPassword !== 'boolean') {
      unavailable('Could not read the lock settings. Try again or close.');
      return;
    }
    hasRecovery = state.recovery === true;
    lessOffered = state.startWithLess === true;
    authReady = true;
    setBusy(false);
    loadActions.hidden = true;
    retryLoad.disabled = false;
    if (state.hasPassword) { showUnlock(); showRemaining(state.remaining); }
    else { showSetup(undefined, true); rateStrength(); }
    if (typeof state.panicKey === 'string') document.getElementById('foot').textContent = state.panicKey.replace(/CommandOrControl|Control/g, 'Ctrl') + ' locks Sultan from any app';
  } catch {
    if (generation === stateGeneration) unavailable('Could not read the lock settings. Try again or close.');
  } finally { clearTimeout(timer); }
}
retryLoad.addEventListener('click', () => { if (!pendingCredential) loadAuthState(); });
closeLock.addEventListener('click', () => { clearCredentials(); hideAllPasswords(); window.close(); });

less?.addEventListener('click', async () => {
  if (!authReady || busy || pendingCredential || !lessOffered || less.hidden) return;
  clearCredentials();
  hideAllPasswords();
  setBusy(true);
  pendingCredential = true;
  showLess(false);
  loadActions.hidden = false;
  retryLoad.disabled = true;
  subtitle.textContent = sayLock('Loading…'); error.textContent = ''; // (it asked for the password)
  let timer;
  try {
    const ok = await Promise.race([
      Promise.resolve().then(() => window.sultan.restart()),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), 12000); })
    ]);
    if (ok === true) {
      setTimeout(() => { pendingCredential = false; unavailable('Could not restart. Try again or close.'); }, 25000);
      return;
    }
  } catch { /* offer retry or close */ }
  finally { clearTimeout(timer); }
  pendingCredential = false;
  unavailable('Could not restart. Try again or close.');
});

let failureShake;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion.addEventListener('change', (event) => { if (event.matches) failureShake?.cancel(); });
function handleFailure(res) {
  if (res.wiped) { lessOffered = false; hasRecovery = false; showSetup(res.error); return; }
  error.textContent = res.error;
  failureShake?.cancel();
  if (typeof SultanGlow !== 'undefined' && SultanGlow.lively()) {
    const animation = document.querySelector('.card').animate({ transform: [0, -9, 8, -5, 3, 0].map((n) => 'translateX(' + n + 'px)') }, { duration: 340, easing: 'ease-out' });
    failureShake = animation;
    const clear = () => { if (failureShake === animation) failureShake = null; };
    animation.finished.then(clear, clear);
  }
  // A format/length or temporary error can omit the count. Keep the last
  // authoritative warning until main sends another one.
  if (res.remaining !== undefined) showRemaining(res.remaining);
}

function setBusy(on) {
  busy = on;
  if (less) less.disabled = on || !authReady;
  go.disabled = rgo.disabled = on || !authReady;
  for (const link of [forgot, back]) link.setAttribute('aria-disabled', String(on));
  for (const field of [pw, pw2, rkey, rpw, rpw2]) field.readOnly = on;
  document.body.classList.toggle('opening', on);
  announceLock('operation-status', on ? sayLock('Loading…') : '');
}
function showOpening(message) {
  showLess(false);
  subtitle.hidden = true;
  error.textContent = '';
  loadActions.hidden = false;
  retryLoad.disabled = true;
  announceLock('operation-status', sayLock(message));
  clearCredentials();
  hideAllPasswords();
  // The credential has already been accepted. Do not retry it on a timer.
  setTimeout(() => {
    unavailable('The window did not open. Try loading the lock again or close.');
  }, 25000);
}
async function submitCredential(operation, onFailure, message) {
  setBusy(true);
  pendingCredential = true;
  let timedOut = false;
  let opening = false;
  const timer = setTimeout(() => {
    timedOut = true;
    unavailable('Still waiting for the lock. Close or wait for the request to finish.', false);
  }, 25000);
  try {
    const res = await operation();
    if (!res || typeof res.ok !== 'boolean') {
      unavailable('Could not read the lock response. Try again or close.');
      return;
    }
    if (res.ok) {
      opening = true;
      showOpening(message);
    } else if (timedOut) {
      // Re-read state on an explicit Retry. Do not submit a password again.
      unavailable('The request finished. Try loading the lock again or close.');
    } else onFailure(res);
  } catch {
    unavailable('Could not read the lock response. Try again or close.');
  } finally {
    pendingCredential = false;
    clearTimeout(timer);
    if (!opening && authReady) setBusy(false);
    if (!opening && !loadActions.hidden) retryLoad.disabled = false;
  }
}
async function submit() {
  if (!authReady || busy || pendingCredential) return;
  error.textContent = '';
  if (setupMode && pw.value !== pw2.value) { error.textContent = 'Passwords don’t match.'; return; }
  const settingUp = setupMode;
  await submitCredential(() => settingUp ? window.sultan.setupPassword(pw.value) : window.sultan.verifyPassword(pw.value),
    res => {
      if (settingUp) error.textContent = res.error || sayLock('Try again');
      else { handleFailure(res); pw.select(); }
    }, 'Opening…');
}

async function recover() {
  if (!authReady || busy || pendingCredential) return;
  error.textContent = '';
  if (rpw.value !== rpw2.value) { error.textContent = 'The new passwords don’t match.'; return; }
  await submitCredential(() => window.sultan.recoverPassword(rkey.value, rpw.value), handleFailure, 'Password changed. Opening…');
}

const isSubmitKey = e => e.key === 'Enter' && !e.repeat && !e.isComposing && !e.defaultPrevented;
go.addEventListener('click', submit);
pw.addEventListener('keydown', (e) => {
  if (!authReady || !isSubmitKey(e)) return;
  if (setupMode && !pw2.value) pw2.focus(); // first box filled in: move on to "repeat password"
  else submit();
});
pw2.addEventListener('keydown', (e) => { if (isSubmitKey(e)) submit(); });
forgot.addEventListener('click', (e) => { e.preventDefault(); if (authReady && !busy) showRecover(); });
back.addEventListener('click', (e) => { e.preventDefault(); if (authReady && !busy) showUnlock(); });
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

loadAuthState();
