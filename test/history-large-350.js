'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../history-ui.js'), 'utf8');
const sandbox = vm.createContext({});
vm.runInContext(src, sandbox);
const {historySearchText, compactHistoryVisits} = sandbox;
assert.equal(typeof historySearchText, 'function');
assert.equal(typeof compactHistoryVisits, 'function');
const visits = Array.from({length:50000}, (_,i) => ({
  at: i, title: 'Synthetic İ page ' + i, url: 'https://fixture.invalid/page%20'+i
}));
const decode = url => decodeURI(url);
for (const locale of ['en-US','en-GB','tr','lt','de','ar','ja']) {
  for (const v of visits) assert.equal(historySearchText(v,decode,locale),
    (v.title+' '+v.url+' '+decode(v.url)).toLocaleLowerCase(locale));
}
for (const title of ['I İ ı i', 'I\u0307 I\u0301 J\u0300', 'ΣΟΣ ẞ Straße', '𐐀 Ж اليابان']) {
  const visit = {title,url:'https://fixture.invalid/'};
  for (const locale of ['en-US','en-GB','tr','lt']) assert.equal(historySearchText(visit,decode,locale),
    (visit.title+' '+visit.url+' '+decode(visit.url)).toLocaleLowerCase(locale));
}
const targets = new Set(visits.filter((_,i)=>i%2===0));
const recent = {...visits[0]};
visits.push(recent);
const expected=visits.filter(v=>!targets.has(v));
const old=visits;
compactHistoryVisits(visits, targets);
assert.equal(visits,old);
assert.deepEqual(visits,expected);
assert.equal(visits.at(-1),recent,'new visit object with same URL is not removed');
compactHistoryVisits(visits,new Set(visits));
assert.equal(visits.length,0);
console.log('PASS 50,000 history visits: locale-exact search, stable identity/order, late arrivals, empty');
