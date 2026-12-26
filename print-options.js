// Display one-based page numbers. Electron expects inclusive zero-based pairs.
// Both processes validate the small request. Never pass arbitrary print flags.
const SultanPrint = (() => {
  const margins = Object.freeze(['default', '0', '24', '48', '96']);
  function options(request = {}) {
    if (!request || Object.prototype.toString.call(request) !== '[object Object]') return null;
    let { pages = '', margin = 'default' } = request;
    if (typeof pages !== 'string' || pages.length > 256 || !margins.includes(margin)) return null;
    const result = { silent:false, printBackground:true };
    if (margin === '0') result.margins = { marginType:'none' };
    else if (margin !== 'default') {
      const px = Number(margin);
      result.margins = { marginType:'custom', top:px, bottom:px, left:px, right:px };
    }
    if (!pages.trim()) return result;
    // Accept decimal digits used by the supported interface languages.
    // Normalize only the decimal digit blocks, not signs, fractions, or
    // other numeric characters. The same strict ASCII range grammar follows.
    const zeros = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0ae6, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50, 0xff10];
    pages = pages.replace(/[٠-٩۰-۹०-९০-৯૦-૯௦-௯౦-౯೦-೯൦-൯๐-๙０-９]/g, digit => {
      const code = digit.charCodeAt(0);
      return String(code - zeros.find(zero => code >= zero && code < zero + 10));
    });
    const ranges = [];
    for (const token of pages.split(/[,،，]/)) {
      // Bidi marks can surround punctuation in copied RTL ranges. Accept
      // them as separators only, never within a page number.
      const match = /^[\s\u061c\u200e\u200f]*([1-9]\d{0,3})(?:[\s\u061c\u200e\u200f]*[-–־−－][\s\u061c\u200e\u200f]*([1-9]\d{0,3}))?[\s\u061c\u200e\u200f]*$/.exec(token);
      if (!match) return null;
      const from = Number(match[1]) - 1, to = Number(match[2] || match[1]) - 1;
      if (from > to) return null;
      ranges.push({ from, to });
    }
    ranges.sort((a,b) => a.from - b.from);
    result.pageRanges = [];
    for (const range of ranges) {
      const last = result.pageRanges.at(-1);
      if (last && last.to + 1 >= range.from) last.to = Math.max(last.to, range.to);
      else result.pageRanges.push(range);
    }
    return result;
  }
  return { margins, options };
})();
if (typeof module !== 'undefined') module.exports = SultanPrint;
