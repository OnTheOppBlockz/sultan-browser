// Original QR Model 2 byte-mode encoder, error correction L.
// Format: ISO/IEC 18004. Block sizes cross-checked against the numerical table
// at https://www.thonky.com/qr-code-tutorial/error-correction-table.
// No browser I/O, dependencies, storage or network access.
'use strict';
const LocalQR = (() => {
  // [data codewords, correction codewords per block, total blocks], versions 1–40.
  const layout = [
    [19,7,1],[34,10,1],[55,15,1],[80,20,1],[108,26,1],
    [136,18,2],[156,20,2],[194,24,2],[232,30,2],[274,18,4],
    [324,20,4],[370,24,4],[428,26,4],[461,30,4],[523,22,6],
    [589,24,6],[647,28,6],[721,30,6],[795,28,7],[861,28,8],
    [932,28,8],[1006,28,9],[1094,30,9],[1174,30,10],[1276,26,12],
    [1370,28,12],[1468,30,12],[1531,30,13],[1631,30,14],[1735,30,15],
    [1843,30,16],[1955,30,17],[2071,30,18],[2191,30,19],[2306,30,19],
    [2434,30,20],[2566,30,21],[2702,30,22],[2812,30,24],[2956,30,25]
  ];
  const bit = (number, index) => (number >>> index) & 1;
  function multiply(a, b) {
    let product = 0;
    while (b) {
      if (b & 1) product ^= a;
      b >>>= 1;
      a = a & 128 ? (a << 1) ^ 0x11d : a << 1;
    }
    return product;
  }
  function correction(data, count) {
    // Construct the generator polynomial in descending coefficient order.
    let polynomial = [1], root = 1;
    for (let i = 0; i < count; i++) {
      const next = new Uint8Array(polynomial.length + 1);
      polynomial.forEach((value, j) => {
        next[j] ^= value;
        next[j + 1] ^= multiply(value, root);
      });
      polynomial = next;
      root = multiply(root, 2);
    }
    const dividend = new Uint8Array(data.length + count);
    dividend.set(data);
    for (let i = 0; i < data.length; i++) {
      const factor = dividend[i];
      for (let j = 0; j < polynomial.length; j++) dividend[i + j] ^= multiply(polynomial[j], factor);
    }
    return dividend.slice(data.length);
  }
  function message(text) {
    if (typeof text !== 'string' || !text.length || text.length > 2953) return null;
    const bytes = new TextEncoder().encode(text);
    const utf8 = bytes.some(b => b >= 128);
    const index = layout.findIndex(([capacity], i) => {
      const count = i < 9 ? 8 : 16;
      return bytes.length < 2 ** count && 4 + count + bytes.length * 8 + (utf8 ? 12 : 0) <= capacity * 8;
    });
    if (index < 0) return null;
    const [capacity, ecc, blocks] = layout[index];
    const bits = [];
    function append(value, width) { for (let i = width - 1; i >= 0; i--) bits.push(bit(value, i)); }
    if (utf8) { append(7, 4); append(26, 8); } // ECI assignment 26: UTF-8.
    append(4, 4);
    append(bytes.length, index < 9 ? 8 : 16);
    bytes.forEach(b => append(b, 8));
    append(0, Math.min(4, capacity * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let value = 0;
      for (let j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
      data.push(value);
    }
    for (let pad = 0; data.length < capacity; pad++) data.push(pad % 2 ? 0x11 : 0xec);
    // Short blocks precede long blocks. Interleave columns, then parity columns.
    const short = Math.floor(capacity / blocks), longer = capacity % blocks;
    const parts = [], parity = [];
    let offset = 0;
    for (let b = 0; b < blocks; b++) {
      const length = short + Number(b >= blocks - longer);
      const part = data.slice(offset, offset + length);
      offset += length; parts.push(part); parity.push(correction(part, ecc));
    }
    const codewords = [];
    for (const group of [parts, parity]) {
      const width = Math.max(...group.map(x => x.length));
      for (let col = 0; col < width; col++) for (const row of group) if (col < row.length) codewords.push(row[col]);
    }
    return { version: index + 1, codewords };
  }
  function alignment(version, size) {
    if (version === 1) return [];
    const count = Math.floor(version / 7) + 2;
    const step = version === 32 ? 26 : 2 * Math.ceil((size - 13) / (2 * (count - 1)));
    const centers = [6];
    for (let i = count - 2; i >= 0; i--) centers.push(size - 7 - i * step);
    return centers;
  }
  function bch(value, shift, divisor) {
    const degree = Math.floor(Math.log2(divisor));
    let remainder = value << shift;
    for (let i = Math.floor(Math.log2(remainder || 1)); i >= degree; i--) {
      if (bit(remainder, i)) remainder ^= divisor << (i - degree);
    }
    return (value << shift) | remainder;
  }
  function format(grid, mask) {
    const size = grid.length;
    const code = bch(8 | mask, 10, 0x537) ^ 0x5412; // level L, format mask
    const put = (x, y, b) => { grid[y][x] = bit(code, b); };
    for (let i = 0; i < 6; i++) put(8, i, i);
    put(8, 7, 6); put(8, 8, 7); put(7, 8, 8);
    for (let i = 9; i < 15; i++) put(14 - i, 8, i);
    for (let i = 0; i < 8; i++) put(size - 1 - i, 8, i);
    for (let i = 8; i < 15; i++) put(8, size - 15 + i, i);
    grid[size - 8][8] = 1;
  }
  function patterns(version) {
    const size = version * 4 + 17;
    const grid = Array.from({length: size}, () => new Int8Array(size).fill(-1));
    const put = (x, y, value) => {
      if (x >= 0 && y >= 0 && x < size && y < size) grid[y][x] = Number(value);
    };
    for (let i = 8; i < size - 8; i++) { put(i, 6, i % 2 === 0); put(6, i, i % 2 === 0); }
    for (const [cx, cy] of [[3,3],[size-4,3],[3,size-4]]) {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        put(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    }
    const centers = alignment(version, size);
    for (const x of centers) for (const y of centers) {
      if ((x === 6 && (y === 6 || y === size - 7)) || (y === 6 && x === size - 7)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        put(x+dx, y+dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
    format(grid, 0); // reserve both copies of format info before putting data in place.
    if (version >= 7) {
      const code = bch(version, 12, 0x1f25);
      for (let i = 0; i < 18; i++) {
        const x = size - 11 + i % 3, y = Math.floor(i / 3);
        put(x,y,bit(code,i)); put(y,x,bit(code,i));
      }
    }
    return grid;
  }
  const masks = [
    (x,y) => (x+y)%2 === 0, (x,y) => y%2 === 0, (x,y) => x%3 === 0,
    (x,y) => (x+y)%3 === 0, (x,y) => (Math.floor(y/2)+Math.floor(x/3))%2 === 0,
    (x,y) => (x*y)%2 + (x*y)%3 === 0, (x,y) => ((x*y)%2+(x*y)%3)%2 === 0,
    (x,y) => ((x+y)%2+(x*y)%3)%2 === 0
  ];
  function penalty(grid) {
    const n = grid.length;
    let score = 0, dark = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      dark += grid[y][x];
      if (x && y && grid[y][x] === grid[y-1][x] && grid[y][x] === grid[y][x-1] && grid[y][x] === grid[y-1][x-1]) score += 3;
    }
    for (let transpose = 0; transpose < 2; transpose++) for (let line = 0; line < n; line++) {
      let last = -1, run = 0, window = 0;
      for (let i = 0; i < n; i++) {
        const v = transpose ? grid[i][line] : grid[line][i];
        run = v === last ? run + 1 : 1;
        if (run === 5) score += 3;
        else if (run > 5) score++;
        last = v;
        window = ((window << 1) | v) & 0x7ff;
        if (i >= 10 && (window === 0b00001011101 || window === 0b10111010000)) score += 40;
      }
    }
    return score + Math.floor(Math.abs(100 * dark / (n*n) - 50) / 5) * 10;
  }
  function encode(text) {
    const input = message(text);
    if (!input) return null;
    const {version, codewords} = input;
    const base = patterns(version), size = base.length;
    const coords = [];
    let up = true;
    for (let right = size - 1; right > 0; right -= 2) {
      if (right === 6) right--;
      for (let i = 0; i < size; i++) {
        const y = up ? size - 1 - i : i;
        for (const x of [right, right-1]) if (base[y][x] === -1) coords.push([x,y]);
      }
      up = !up;
    }
    if (coords.length < codewords.length * 8 || coords.length - codewords.length * 8 > 7) throw Error('QR layout mismatch');
    let best, lowest = Infinity;
    for (let mask = 0; mask < masks.length; mask++) {
      const grid = base.map(row => row.slice());
      coords.forEach(([x,y], i) => {
        const value = i < codewords.length*8 ? bit(codewords[Math.floor(i/8)], 7-i%8) : 0;
        grid[y][x] = value ^ Number(masks[mask](x,y));
      });
      format(grid, mask);
      const score = penalty(grid);
      if (score < lowest) { best = grid; lowest = score; }
    }
    return best;
  }
  return { encode };
})();
if (typeof module !== 'undefined') module.exports = LocalQR;
