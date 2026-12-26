const params = new URLSearchParams(location.search);
const code = Number(params.get('c'));
const target = params.get('u') || '';

// Theme colour from Sultan (checked to be a plain #rrggbb colour)
const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : null);
if (hex(params.get('a'))) document.documentElement.style.setProperty('--accent', params.get('a'));
if (hex(params.get('o'))) document.documentElement.style.setProperty('--on-accent', params.get('o'));
if (['trace', 'light', 'dark'].includes(params.get('look'))) document.documentElement.dataset.look = params.get('look');
if (params.has('calm')) document.documentElement.dataset.calm = '';
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
if (!params.has('calm') && !motion.matches) {
  const root = document.documentElement;
  const main = document.querySelector('main');
  root.dataset.entryMotion = '';
  const stopEntry = () => { delete root.dataset.entryMotion; };
  main.addEventListener('animationend', e => {
    if (e.target === main && e.animationName === 'page-arrive') stopEntry();
  });
  motion.addEventListener('change', e => { if (e.matches) stopEntry(); });
}

// Chromium net/base/net_error_list.h; user-facing descriptions are deliberately plain.
const MESSAGES = {
  '-7': ['Connection timed out', 'The site took too long to respond.'],
  '-21': ['Your connection changed', 'Your network changed while the page was loading. Try again when it is connected.'],
  '-22': ['Access is restricted', 'Your network or device administrator has blocked this address.'],
  '-103': ['Connection interrupted', 'The connection stopped before the page finished loading.'],
  '-104': ['Can’t reach this page', 'The connection to the site failed. Check your internet connection.'],
  '-107': ['Secure connection failed', 'Sultan could not establish a secure connection with this site.'],
  '-108': ['Invalid address', 'Check that the web address is correct.'],
  '-111': ['Can’t reach the proxy', 'The proxy could not connect to the site. Check your proxy settings.'],
  '-113': ['Secure connection failed', 'The site and Sultan could not agree on a secure connection.'],
  '-120': ['Can’t reach the proxy', 'The proxy could not connect to the site. Check your proxy settings.'],
  '-127': ['Proxy sign-in required', 'Your proxy requires authentication. Check your proxy settings.'],
  '-130': ['Can’t reach the proxy', 'The proxy could not connect to the site. Check your proxy settings.'],
  '-137': ['Can’t find this site', 'The address couldn’t be found. Check the spelling, or your internet connection.'],
  '-138': ['Access is restricted', 'Your network or device administrator has blocked this address.'],
  '-300': ['Invalid address', 'Check that the web address is correct.'],
  '-310': ['Too many redirects', 'The site kept sending you to another address. Try again later.'],
  '-320': ['Invalid response', 'The site sent a response that Sultan could not read.'],
  '-324': ['No response from the site', 'The site closed the connection without sending a page.'],
  '-802': ['Can’t find this site', 'The address couldn’t be found. Check the spelling, or your internet connection.'],
  '-803': ['Can’t find this site', 'Looking up the site took too long. Check your internet connection.'],
  '-105': ['Can’t find this site', 'The address couldn’t be found. Check the spelling, or your internet connection.'],
  '-106': ['You’re offline', 'Your device isn’t connected to the internet.'],
  '-102': ['Connection refused', 'The site didn’t accept the connection.'],
  '-109': ['Address unreachable', 'The site can’t be reached from your network.'],
  '-118': ['Connection timed out', 'The site took too long to respond.'],
  '-100': ['Connection closed', 'The connection was closed unexpectedly.'],
  '-101': ['Connection reset', 'The connection was reset while loading.'],
  '-20': ['Blocked', 'This was blocked by the content blocker. You can switch it off with the shield button.'],
  '-202': ['Connection isn’t private', 'The site’s security certificate can’t be trusted, so Sultan won’t load it.'],
  '-200': ['Connection isn’t private', 'The site’s security certificate doesn’t match its address, so it won’t be loaded.'],
  '-201': ['Connection isn’t private', 'Your device’s clock may be wrong, or the site’s certificate has a problem.'],
  '2001': ['Sultan stopped an ad page', 'Something tried to send this tab to an address on the ad and malware lists (the same lists Brave and uBlock Origin use), so it was stopped before it could take over the tab.'],
  '2002': ['This site is on a scam list', 'It was reported for scams, phishing or malware. Don’t enter passwords or card details there, and don’t download anything.'],
  '2003': ['Sultan stopped an ad for an adult site', 'A page tried to send you to an adult site, so it was stopped.'],
  '1001': ['This page crashed', 'The page stopped working, usually because it ran out of memory. Try again, or close some tabs first.'],
  '-501': ['Connection isn’t private', 'The site’s security certificate is invalid, so it won’t be loaded.'],
  '3001': ['This site has no secure connection', 'Sultan tried to open it securely (https), but the site doesn’t offer that. If you continue, what you see and type there can be read or changed by others on the network.'],
};

const httpStatus = code === 0 ? /^HTTP ([45]\d{2})$/.exec(params.get('d') || '') : null;
const HTTP = {
  '401': ['Sign-in required', 'This page needs you to sign in.'],
  '403': ['Access denied', 'The site did not allow access to this page.'],
  '404': ['Page not found', 'This page may have moved or been removed. Check the address.'],
  '429': ['Too many requests', 'The site has asked you to wait before trying again.'],
  '500': ['Site error', 'The site had a problem while preparing the page. Try again later.'],
  '502': ['Site error', 'The site had a problem while preparing the page. Try again later.'],
  '503': ['Site unavailable', 'The site is temporarily unavailable. Try again later.'],
  '504': ['Site unavailable', 'The site is temporarily unavailable. Try again later.'],
};
const httpMessage = httpStatus && (HTTP[httpStatus[1]] || (httpStatus[1][0] === '5'
  ? ['Site error', 'The site had a problem while preparing the page. Try again later.']
  : ['Can’t reach this page', 'The site could not provide this page.']));
const certificateMessage = code <= -200 && code > -220 ? ['Connection isn’t private', 'The site’s security certificate has a problem, so it won’t be loaded.'] : null;
const [title, detail] = MESSAGES[String(code)] || certificateMessage || httpMessage || ['Can’t reach this page', 'Something went wrong while loading the page.'];
document.getElementById('title').textContent = title;
document.getElementById('detail').textContent = detail;
document.getElementById('url').textContent = target;
document.getElementById('code').textContent = params.get('d') ? params.get('d') : '';
document.title = title;

const retry = document.getElementById('retry');
if (!/^https?:\/\//i.test(target)) retry.hidden = true;
retry.addEventListener('click', () => { location.href = target; });
// A site without https: "Go back" first, "Continue to the insecure site" if you really want it
const ownCertificate = code <= -200 && code > -220 && !!(window.sultanPage && window.sultanPage.cert(target)); // a router or storage box at home
if (code === 3001 || ownCertificate) {
  retry.textContent = 'Continue to the insecure site';
  retry.classList.add('ghost');
  retry.hidden = !ownCertificate && !/^http:\/\//i.test(target);
  retry.replaceWith(retry.cloneNode(true));
  const go = document.getElementById('retry');
  go.addEventListener('click', () => {
    let ok = false;
    try { ok = window.sultanPage && (ownCertificate ? window.sultanPage.cert(target, true) : window.sultanPage.allowHttp(target)); } catch { ok = false; }
    if (ok) location.href = target;
  });
  const back = document.createElement('button');
  back.id = 'back';
  back.textContent = 'Go back';
  back.addEventListener('click', () => { if (history.length > 1) history.back(); else location.href = 'about:blank'; });
  go.before(back);
}
// A stopped page: "Go back" first, "Open anyway" if you really wanted it
if (code >= 2001 && code <= 2003) {
  retry.textContent = 'Open anyway';
  retry.classList.add('ghost');
  const back = document.createElement('button');
  back.id = 'back';
  back.textContent = 'Go back';
  back.addEventListener('click', () => { if (history.length > 1) history.back(); else location.href = 'about:blank'; });
  retry.before(back);
}


// Ordinary errors also need an escape route, even when there is no valid retry address.
// Keep the existing action order and consent behavior on special warning pages.
if (!document.getElementById('back')) {
  const back = document.createElement('button');
  back.id = 'back';
  back.textContent = 'Go back';
  back.classList.add('ghost');
  back.addEventListener('click', () => { if (history.length > 1) history.back(); else location.href = 'about:blank'; });
  retry.after(back);
}
