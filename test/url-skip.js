// Links past click counters go straight to their page: node test/url-skip.js [folder with uBlock's lists]
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { parse, load, target } = require('../url-skip');
const rules = load(JSON.parse(JSON.stringify(parse([`! test
||l.facebook.com/l.php?u=$doc,urlskip=?u
||count.example/*^url=http$doc,urlskip=?url -blocked
||b64.example/go?id=$urlskip=?id -base64
||re.example/links/*/dlg/http$doc,urlskip=/\\/dlg\\/(http[^?]+)/
||path.example/url/http$doc,urlskip=/\\/url\\/(http.+)/ -uricomponent
||plain.example/?q=$doc,urlskip=?q +https
||narrow.example/?q=$doc,to=other.example,urlskip=?q
||odd.example/?q=$doc,urlskip=?q &1
@@||l.facebook.com^$doc
||ads.example^$popup`]))));
const go = (u, blocked = false) => target(rules, new URL(u), () => blocked);
const to = encodeURIComponent('https://news.example/a?b=1&c=2');
assert.equal(go('https://l.facebook.com/l.php?u=' + to + '&h=AT0'), 'https://news.example/a?b=1&c=2');
assert.equal(go('https://www.facebook.com/l.php?u=' + to), '');
assert.equal(go('https://l.facebook.com.evil.example/l.php?u=' + to), '');
assert.equal(go('https://evil.example/?x=https://l.facebook.com/l.php?u=' + to), '');
assert.equal(go('https://count.example/x?a=1&url=' + to), '', 'only when the page would be stopped');
assert.equal(go('https://count.example/x?a=1&url=' + to, true), 'https://news.example/a?b=1&c=2');
assert.equal(go('https://b64.example/go?id=' + Buffer.from('https://news.example/').toString('base64')), 'https://news.example/');
assert.equal(go('https://b64.example/go?id=12345'), '');
assert.equal(go('https://re.example/links/9/type/dlg/https://shop.example/x?sid=1'), 'https://shop.example/x');
assert.equal(go('https://path.example/url/' + to), 'https://news.example/a?b=1&c=2');
assert.equal(go('https://plain.example/?q=shop.example/x'), 'https://shop.example/x');
for (const bad of ['javascript:alert(1)', 'file:///C:/x', 'data:text/html,x', 'intranet', 'sultan-video://x', '%E0%A4%A']) assert.equal(go('https://l.facebook.com/l.php?u=' + encodeURIComponent(bad)), '', bad);
assert.equal(go('https://narrow.example/?q=' + to), '');
assert.equal(go('https://odd.example/?q=' + to), '');
if (process.argv[2]) {
  const texts = fs.readdirSync(process.argv[2]).filter((f) => f.endsWith('.txt')).map((f) => fs.readFileSync(path.join(process.argv[2], f), 'utf8'));
  const real = parse(texts), t = Date.now(), all = load(real);
  for (let i = 0; i < 20000; i++) target(all, new URL('https://www.example.org/some/page?url=http://x.example/' + i), () => false);
  console.log(real.length, 'of', texts.join('\n').split('\n').filter((l) => l[0] !== '!' && l.includes('urlskip=')).length, 'rules used; per page', ((Date.now() - t) / 20).toFixed(1), 'µs');
}
console.log('PASS links past click counters');
