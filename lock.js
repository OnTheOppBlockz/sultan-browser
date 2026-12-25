document.documentElement.dataset.look = SultanTheme.traceLook() ? 'trace' : '';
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

// From the third wrong attempt on, say how many are left before the wipe
function showRemaining(remaining) {
  if (remaining == null || remaining > 3) { warn.hidden = true; return; }
  warn.textContent = remaining === 1
    ? 'Last attempt. One more wrong password or recovery key erases everything in Sultan.'
    : remaining + ' attempts left before Sultan erases everything.';
  warn.hidden = false;
}

function showSetup(message) {
  setupMode = true;
  subtitle.textContent = 'Create a password to protect Sultan.';
  go.textContent = 'Create password';
  document.getElementById('pw2-wrap').hidden = false;
  forgot.hidden = true;
  recoverBox.hidden = true;
  unlockParts.forEach((el) => { el.hidden = false; });
  warn.hidden = true;
  if (message) error.textContent = message;
  pw.value = ''; pw2.value = '';
  pw.focus();
}

function showUnlock() {
  setupMode = false;
  document.getElementById('strength').hidden = true;
  subtitle.textContent = 'Enter your password to continue.';
  go.textContent = 'Unlock';
  document.getElementById('pw2-wrap').hidden = true;
  recoverBox.hidden = true;
  unlockParts.forEach((el) => { el.hidden = false; });
  forgot.hidden = !hasRecovery;
  error.textContent = '';
  pw.focus();
}

function showRecover() {
  document.getElementById('strength').hidden = true;
  subtitle.textContent = 'Enter your recovery key and choose a new password.';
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
  if (res.wiped) { hasRecovery = false; showSetup(res.error); return; }
  error.textContent = res.error;
  if (SultanGlow.lively()) document.querySelector('.card').animate({ transform: [0, -9, 8, -5, 3, 0].map((n) => 'translateX(' + n + 'px)') }, { duration: 340, easing: 'ease-out' });
  showRemaining(res.remaining);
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

go.addEventListener('click', submit);
pw.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (setupMode && !pw2.value) pw2.focus(); // first box filled in: move on to "repeat password"
  else submit();
});
pw2.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
forgot.addEventListener('click', (e) => { e.preventDefault(); showRecover(); });
document.getElementById('back').addEventListener('click', (e) => { e.preventDefault(); showUnlock(); });
rgo.addEventListener('click', recover);
[rkey, rpw].forEach((el, i) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') [rpw, rpw2][i].focus(); }));
rpw2.addEventListener('keydown', (e) => { if (e.key === 'Enter') recover(); });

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
    a.focus();
  });
}
function hideAllPasswords() {
  for (const [a, b] of eyePairs) {
    a.type = b.type = 'password';
    const eye = a.parentElement.querySelector('.eye');
    eye.classList.remove('on'); eye.title = 'Show password';
  }
}
window.addEventListener('blur', hideAllPasswords);

const caps = document.getElementById('caps');
const capsCheck = (e) => {
  if (typeof e.getModifierState !== 'function') return;
  const on = e.getModifierState('CapsLock');
  caps.hidden = !(on && document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.id !== 'rkey');
};
document.addEventListener('keydown', capsCheck);
document.addEventListener('keyup', capsCheck);
window.addEventListener('blur', () => { caps.hidden = true; });

// Only while creating a password: a quick sense of how hard it is to guess
const strength = document.getElementById('strength');
function rateStrength() {
  const v = pw.value;
  if (!setupMode || !v) { strength.hidden = true; return; }
  let score = 0;
  if (v.length >= 8) score++;
  if (v.length >= 12) score++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;
  const [cls, word] = v.length < 6 ? ['weak', 'too short'] : score <= 1 ? ['weak', 'weak'] : score <= 3 ? ['ok', 'okay'] : ['good', 'strong'];
  strength.className = cls;
  strength.innerHTML = 'Password strength: <b></b>';
  strength.querySelector('b').textContent = word;
  strength.hidden = false;
}
pw.addEventListener('input', rateStrength);

// Show the panic key you chose
window.sultan.authState().then((st) => {
  if (st && st.panicKey) document.getElementById('foot').textContent = st.panicKey.replace(/CommandOrControl|Control/g, 'Ctrl') + ' locks Sultan from any app';
}).catch(() => {});

/* ---------- the swords when Sultan starts ---------- */
// main.js asks for them once per start, with the sound volume. Any key or click ends them at once.
(() => {
  const level = new URLSearchParams(location.search).get('swords');
  if (level === null || document.documentElement.dataset.motion !== 'full' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cover = document.createElement('div');
  cover.id = 'swords';
  cover.setAttribute('aria-hidden', 'true');
  // One sword pointing up, its blade crossing the middle of the picture
  const sword = '<path class="steel" d="M0-150 7-134V56H-7V-134Z"/><path class="shade" d="M0-150 7-134V56H0Z"/><path class="hilt" d="M-30 56H30L24 66H-24ZM-4 66H4V100H-4ZM0 98 8 106 0 114-8 106Z"/>';
  const rays = Array.from({ length: 12 }, (_, i) => '<path d="M0-' + (i % 2 ? 16 : 22) + 'V-' + (i % 2 ? 44 : 70) + '" transform="rotate(' + (i * 30 + 15) + ')"/>').join('');
  cover.innerHTML = '<svg viewBox="-170 -170 340 340"><g class="blade">' + sword + '</g><g class="blade">' + sword + '</g><g class="burst">' + rays + '</g></svg>';
  document.body.append(cover);
  const end = () => { for (const type of ['keydown', 'pointerdown']) removeEventListener(type, end, true); cover.remove(); };
  for (const type of ['keydown', 'pointerdown']) addEventListener(type, end, true);

  const swings = [...cover.querySelectorAll('.blade')].map((blade, i) => {
    const side = i ? 1 : -1;
    const pose = (x, turn) => 'translate(' + side * x + 'px, 0) rotate(' + side * turn + 'deg)';
    // swing in, hit, spring back a little, rest crossed
    return blade.animate([
      { transform: pose(230, 120), easing: 'cubic-bezier(.6, 0, .9, .5)' },
      { transform: pose(0, -38), offset: .5, easing: 'ease-out' },
      { transform: pose(14, -26), offset: .68, easing: 'ease-in-out' },
      { transform: pose(0, -38) },
    ], { duration: 760, fill: 'both' });
  });
  setTimeout(() => {
    if (!cover.isConnected) return; // ended early: no sound either
    SultanSounds.play('swords', Number(level));
    cover.querySelector('.burst').animate([{ opacity: 1, transform: 'scale(.4)' }, { opacity: 0, transform: 'scale(1.7)' }], { duration: 380, easing: 'ease-out' });
  }, 380);
  Promise.all(swings.map((swing) => swing.finished))
    .then(() => cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 120, fill: 'forwards' }).finished)
    .then(end, end);
})();
