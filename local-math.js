// Address bar only. No script evaluation, units from the network or stored results.
const SultanMath = (() => {
  // [dimension, scale, offset] into metres, grams, seconds, litres, m/s or kelvin.
  const units = {
    mm: ['length', 0.001], cm: ['length', 0.01], m: ['length', 1], km: ['length', 1000],
    in: ['length', 0.0254], ft: ['length', 0.3048], yd: ['length', 0.9144], mi: ['length', 1609.344],
    mg: ['mass', 0.001], g: ['mass', 1], kg: ['mass', 1000], oz: ['mass', 28.349523125], lb: ['mass', 453.59237],
    ms: ['time', 0.001], s: ['time', 1], min: ['time', 60], h: ['time', 3600], d: ['time', 86400],
    ml: ['volume', 0.001], l: ['volume', 1],
    'm/s': ['speed', 1], 'km/h': ['speed', 1 / 3.6], mph: ['speed', 0.44704],
    c: ['temperature', 1, 273.15], f: ['temperature', 5 / 9, 273.15 - 32 * 5 / 9], k: ['temperature', 1],
  };

  function format(number) {
    if (!Number.isFinite(number) || Math.abs(number) > Number.MAX_SAFE_INTEGER) return null;
    return Number.isInteger(number) ? String(number) : String(Number(number.toPrecision(12)));
  }

  function convert(match) {
    const [, value, from, to] = match;
    const source = units[from], dest = units[to];
    if (!Object.hasOwn(units, from) || !Object.hasOwn(units, to) || source[0] !== dest[0]) return null;
    const base = Number(value) * source[1] + (source[2] || 0);
    if (source[0] === 'temperature' && base < -1e-10) return null;
    const answer = (base - (dest[2] || 0)) / dest[1];
    const out = format(source[0] === 'temperature' && Math.abs(answer) < 1e-10 ? 0 : answer);
    const suffix = { c: '°C', f: '°F', k: 'K', l: 'L', ml: 'mL' }[to] || to;
    return out === null ? null : out + ' ' + suffix;
  }

  function arithmetic(input) {
    const tokens = input.match(/\d+(?:\.\d+)?|\.\d+|[^\s]/gu) || [];
    if (!tokens.length || tokens.length > 64) return null;
    let pos = 0;
    function bounded(number) {
      if (!Number.isFinite(number) || Math.abs(number) > Number.MAX_SAFE_INTEGER) throw Error();
      return number;
    }
    function atom(depth) {
      if (depth > 12) throw Error();
      const token = tokens[pos++];
      if (token === '-' || token === '+') return (token === '-' ? -1 : 1) * atom(depth + 1);
      if (token === '(') {
        const value = sum(depth + 1);
        if (tokens[pos++] !== ')') throw Error();
        return value;
      }
      if (!/^(?:\d+|\d*\.\d+)$/.test(token) || Number(token) > Number.MAX_SAFE_INTEGER) throw Error();
      return Number(token);
    }
    function product(depth) {
      let value = atom(depth);
      while (tokens[pos] === '*' || tokens[pos] === '/') {
        const op = tokens[pos++], rhs = atom(depth);
        if (op === '/' && rhs === 0) throw Error();
        value = bounded(op === '*' ? value * rhs : value / rhs);
      }
      return value;
    }
    function sum(depth) {
      let value = product(depth);
      while (tokens[pos] === '+' || tokens[pos] === '-') {
        const op = tokens[pos++], rhs = product(depth);
        const result = bounded(op === '+' ? value + rhs : value - rhs);
        const residue = Math.max(Math.abs(value), Math.abs(rhs)) * Number.EPSILON;
        value = !Number.isInteger(result) && Math.abs(result) <= residue ? 0 : result;
      }
      return value;
    }
    try {
      const result = sum(0);
      return pos === tokens.length ? format(result) : null;
    } catch { return null; }
  }

  // undefined leaves ordinary navigation and search alone. null means a local
  // calculation failed and must not silently become a search on Enter.
  function solve(raw) {
    const text = raw.trim();
    const explicit = text.startsWith('=');
    if (text.length > 160) return explicit || /^[\d\s.()+*/×÷−-]+$/.test(text) ? null : undefined;
    const input = text.slice(explicit ? 1 : 0).trim().toLowerCase()
      .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    if (!explicit && (/^(?:\d{1,3}\.){3}\d{1,3}(?:[/:?#]|$)/.test(input) ||
        /^\d{1,4}([/-])\d{1,2}\1\d{1,4}$/.test(input))) return undefined;
    const match = /^([+-]?(?:\d+|\d*\.\d+))\s*°?([a-z/]+)\s+(?:to|in|→)\s+°?([a-z/]+)$/.exec(input);
    if (match && /°(?![cfk]\b)/.test(input)) return null;
    if (match && (explicit || Object.hasOwn(units, match[2]) && Object.hasOwn(units, match[3]))) return convert(match);
    if (!explicit && (!/^[\d\s.()+*/-]+$/.test(input) || !/[\d)]\s*[+*/-]/.test(input))) return undefined;
    return arithmetic(input);
  }
  return { solve };
})();
if (typeof module !== 'undefined') module.exports = SultanMath;
