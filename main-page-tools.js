// Domain functions. The composition root supplies live references to shared state.
module.exports = function createPageTools(deps) {

async function gtxRequest(text, tl) {
  const url = deps.TRANSLATE_URL + '?client=gtx&sl=auto&tl=' + encodeURIComponent(tl) + '&dt=t&q=' + encodeURIComponent(text);
  const res = await deps.net.fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('translate ' + res.status);
  const data = await res.json();
  const parts = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  return { text: parts.map((p) => (Array.isArray(p) && typeof p[0] === 'string' ? p[0] : '')).join(''), from: typeof data[2] === 'string' ? data[2] : '' };
}

async function translateTexts(texts, to) {
  const tl = deps.GOOGLE_LANG[to] || to;
  const out = new Array(texts.length);
  let from = '';
  const todo = [];
  texts.forEach((t, i) => { const hit = deps.trCache.get(tl + '\u0000' + t); if (hit !== undefined) out[i] = hit; else todo.push(i); });
  // several texts per request, one per line; if the lines don't come back one for one, each text is sent alone
  const chunks = [];
  let cur = [], len = 0;
  for (const i of todo) {
    const t = texts[i];
    if (cur.length && (len + t.length > 1400 || cur.length >= 40)) { chunks.push(cur); cur = []; len = 0; }
    cur.push(i); len += t.length + 1;
  }
  if (cur.length) chunks.push(cur);
  const keep = (i, v) => { out[i] = v; if (deps.trCache.size > 8000) deps.trCache.clear(); deps.trCache.set(tl + '\u0000' + texts[i], v); };
  const one = async (chunk) => {
    try {
      const r = await gtxRequest(chunk.map((i) => texts[i]).join('\n'), tl);
      from = from || r.from;
      const lines = r.text.split('\n');
      if (lines.length === chunk.length) { chunk.forEach((i, k) => keep(i, lines[k])); return; }
    } catch (err) { if (chunk.length === 1) throw err; }
    if (chunk.length === 1) return;
    for (const i of chunk) { const r = await gtxRequest(texts[i], tl); from = from || r.from; keep(i, r.text); }
  };
  let next = 0;
  const worker = async () => { while (next < chunks.length) await one(chunks[next++]); };
  await Promise.all([worker(), worker(), worker()]);
  return { out: out.map((v, i) => (typeof v === 'string' ? v : texts[i])), from };
}

function luhn(num) {
  let sum = 0;
  for (let i = 0; i < num.length; i++) {
    let d = Number(num[num.length - 1 - i]);
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return num.length >= 12 && sum % 10 === 0;
}

function cleanAutofill(kind, rec) {
  if (!rec || typeof rec !== 'object') return null;
  const id = typeof rec.id === 'string' && /^[a-z0-9]{6,24}$/.test(rec.id) ? rec.id : deps.crypto.randomBytes(6).toString('hex');
  if (kind === 'address') {
    const out = { id };
    for (const k of deps.AF_ADDRESS) out[k] = deps.clip(rec[k], k === 'street' ? 300 : 120);
    if (!out.name && !out.street && !out.email && !out.phone) return null;
    return out;
  }
  if (kind === 'card') {
    const number = String(rec.number || '').replace(/[\s-]/g, '');
    if (!/^\d{12,19}$/.test(number) || !luhn(number)) return null;
    const m = Number(rec.expMonth), y = Number(rec.expYear);
    return { id, name: deps.clip(rec.name, 120), number, expMonth: m >= 1 && m <= 12 ? m : 0, expYear: y >= 2000 && y <= 2100 ? y : y >= 0 && y < 100 ? 2000 + y : 0 };
  }
  return null;
}

return { gtxRequest, translateTexts, luhn, cleanAutofill };
};
