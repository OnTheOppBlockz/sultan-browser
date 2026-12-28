'use strict';
// Local fixtures only: node test/address-card-forms.js --fixtures-only
// Native: PART=1/10 node test/address-card-forms.js (run each part separately).
// All addresses are invented and card numbers are public payment-provider test
// numbers. No real payment, personal information, external URL or order is used.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const A = {name:'Riley Example',org:'Example Workshop',street:'Musterweg 42',zip:'12345',city:'Exampletown',state:'Example State',country:'Germany',email:'riley@example.test',phone:'5550100'};
const B = {name:'Morgan Sample',org:'Sample Workshop',street:'Sample Lane 17',zip:'54321',city:'Sampletown',state:'Sample State',country:'France',email:'morgan@example.test',phone:'5550199'};
const C = {name:'Riley Example',number:'4242424242424242',expMonth:9,expYear:2034};
const D = {name:'Morgan Sample',number:'5555555555554444',expMonth:11,expYear:2035};
const f = (id, ac, extra='') => ({id,html:'<label for="'+id+'">'+id+'</label><input id="'+id+'" '+(ac?'autocomplete="'+ac+'" ':'')+extra+'>'});
const select = (id,ac,choices) => ({id,html:'<label for="'+id+'">'+id+'</label><select id="'+id+'" autocomplete="'+ac+'"><option value="">Choose</option>'+choices.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select>'});
const adr = (prefix='') => [f(prefix+'name','name'),f(prefix+'street','street-address'),f(prefix+'zip','postal-code'),f(prefix+'city','address-level2')];
const card = () => [f('holder','cc-name'),f('number','cc-number'),f('expiry','cc-exp','maxlength="5"'),f('csc','cc-csc','maxlength="3"')];
const adrV = (x,prefix='')=>Object.fromEntries(['name','street','zip','city'].map(k=>[prefix+k,x[k]]));
const cardV = x=>({holder:x.name,number:x.number,expiry:String(x.expMonth).padStart(2,'0')+'/'+String(x.expYear).slice(-2),csc:''});
const address = (id,fields,focus,fill,manual,why,extra={})=>({id,kind:'address',fields,focus,fill,manual,why,offer:{kind:'address',rec:{street:B.street,city:B.city,zip:B.zip}},...extra});
const payment = (id,fields,focus,fill,manual,why,extra={})=>({id,kind:'card',fields,focus,fill,manual,why,offer:{kind:'card',rec:{number:D.number,expMonth:D.expMonth,expYear:35}},...extra});
const countries = [['DE','Germany'],['FR','France']];
const cases = [
 address('01 full name',adr(),'street',adrV(A),adrV(B),'A single full-name field and complete address should fill.'),
 address('02 first and last',[f('first','given-name'),f('last','family-name'),...adr().slice(1)],'street',{first:'Riley',last:'Example',...Object.fromEntries(Object.entries(adrV(A)).slice(1))},{first:'Morgan',last:'Sample',...Object.fromEntries(Object.entries(adrV(B)).slice(1))},'Split the saved name and preserve address roles.'),
 address('03 street and house number',[f('name','name'),f('street','address-line1'),f('house','','name="house_number"'),f('zip','postal-code'),f('city','address-level2')],'street',{...adrV(A),street:'Musterweg',house:'42'},{...adrV(B),street:'Sample Lane',house:'17'},'Street and house number belong in separate boxes.',{offer:{kind:'address',rec:{street:B.street,city:B.city,zip:B.zip}}}),
 address('04 country select',[...adr(),select('country','country',countries)],'street',{...adrV(A),country:'DE'},{...adrV(B),country:'FR'},'Select the matching country label rather than a guessed code.'),
 address('05 typed country',[...adr(),f('country','country-name')],'street',{...adrV(A),country:A.country},{...adrV(B),country:B.country},'Fill country name as text.'),
 address('06 postcode before city',[f('zip','postal-code'),f('city','address-level2'),f('street','street-address'),f('name','name')],'zip',adrV(A),adrV(B),'Field order must not affect explicitly named roles.'),
 address('07 company and contact',[...adr(),f('org','organization'),f('email','email','type="email"'),f('phone','tel','type="tel"')],'street',{...adrV(A),org:A.org,email:A.email,phone:A.phone},{...adrV(B),org:B.org,email:B.email,phone:B.phone},'Fill business and contact details as part of a complete address.'),
 address('08 optional apartment',[...adr(),f('apt','address-line2')],'street',{...adrV(A),apt:''},{...adrV(B),apt:'Unit 5'},'Do not invent an apartment or repeat the street.'),
 address('09 existing city',[...adr().slice(0,3),f('city','address-level2','value="Chosen City"')],'street',{...adrV(A),city:'Chosen City'},adrV(B),'Preserve a user-entered city.'),
 address('10 localized labels',[f('name','','name="vollständiger_name"'),f('street','','name="straße"'),f('zip','','name="plz"'),f('city','','name="wohnort"')],'street',adrV(A),adrV(B),'Recognize common German address labels.'),
 payment('11 card and combined expiry',card(),'number',cardV(C),{...cardV(D),csc:'987'},'A card choice fills number and expiry, never the security code.'),
 payment('12 separate month and year',[f('holder','cc-name'),f('number','cc-number'),f('month','cc-exp-month','maxlength="2"'),f('year','cc-exp-year','maxlength="4"'),f('csc','cc-csc')],'number',{holder:C.name,number:C.number,month:'09',year:'2034',csc:''},{holder:D.name,number:D.number,month:'11',year:'2035',csc:'987'},'Separate numeric expiry fields use full year.',{offer:{kind:'card',rec:{number:D.number,expMonth:11,expYear:2035}}}),
 payment('13 split card number',[f('holder','cc-name'),...Array.from({length:4},(_,i)=>f('n'+i,'cc-number','maxlength="4"')),f('expiry','cc-exp','maxlength="5"'),f('csc','cc-csc')],'n0',{holder:C.name,...Object.fromEntries(Array.from({length:4},(_,i)=>['n'+i,C.number.slice(i*4,i*4+4)])),expiry:'09/34',csc:''},{holder:D.name,...Object.fromEntries(Array.from({length:4},(_,i)=>['n'+i,D.number.slice(i*4,i*4+4)])),expiry:'11/35',csc:'987'},'Segmented payment fields require four matching chunks.'),
 payment('14 month year menus',[f('holder','cc-name'),f('number','cc-number'),select('month','cc-exp-month',[['9','9'],['11','11']]),select('year','cc-exp-year',[['2034','2034'],['2035','2035']]),f('csc','cc-csc')],'number',{holder:C.name,number:C.number,month:'9',year:'2034',csc:''},{holder:D.name,number:D.number,month:'11',year:'2035',csc:'987'},'Match month and year select choices.',{offer:{kind:'card',rec:{number:D.number,expMonth:11,expYear:2035}}}),
 payment('15 four digit combined expiry',[f('holder','cc-name'),f('number','cc-number'),f('expiry','cc-exp','maxlength="7"'),f('csc','cc-csc')],'number',{...cardV(C),expiry:'09/2034'},{...cardV(D),expiry:'11/2035',csc:'987'},'Honor a four digit year in combined expiry.',{offer:{kind:'card',rec:{number:D.number,expMonth:11,expYear:2035}}}),
 payment('16 existing cardholder',[f('holder','cc-name','value="Chosen Name"'),...card().slice(1)],'number',{...cardV(C),holder:'Chosen Name'},{...cardV(D),csc:'987'},'Preserve entered cardholder while filling other fields.'),
 { ...address('17 separate shipping and billing', [...adr('ship'),...adr('bill')],'shipstreet',{...adrV(A,'ship'),...Object.fromEntries(adr('bill').map(x=>[x.id,'']))},adrV(B,'ship'),'Choose shipping form without filling separate billing form.'), groups:[4,4]},
 address('18 shipping and billing sections',[...adr('ship').map(x=>({...x,html:x.html.replace('autocomplete="','autocomplete="section-ship shipping ')})),...adr('bill').map(x=>({...x,html:x.html.replace('autocomplete="','autocomplete="section-bill billing ')}))],'shipstreet',{...adrV(A,'ship'),...Object.fromEntries(adr('bill').map(x=>[x.id,'']))},adrV(B,'ship'),'Honor explicit shipping/billing autofill sections.'),
 address('19 address plus payment',[...adr(),...card()],'street',{...adrV(A),holder:'',number:'',expiry:'',csc:''},adrV(B),'Choosing an address must not fill payment fields.'),
 payment('20 payment plus address',[...card(),...adr()],'number',{...cardV(C),name:'',street:'',zip:'',city:''},{...cardV(D),csc:'987'},'Choosing a card must leave unrelated address fields alone.')
];
const css='<style>body{margin:12px;font:14px sans-serif}form{display:grid;grid-template-columns:repeat(2,minmax(120px,240px));gap:4px 14px;align-items:center}input,select{box-sizing:border-box;width:100%;height:28px}button{height:30px}</style>';
function html(c){
 const groups=c.groups||[c.fields.length];let pos=0;
 return '<!doctype html><meta charset="utf-8">'+css+'<body>'+groups.map((n,i)=>'<form id="form'+i+'">'+c.fields.slice(pos,pos+=n).map(x=>x.html).join('')+'<button id="submit'+i+'">Review order (fixture only)</button></form>').join('')+'<script>document.addEventListener("submit",e=>{e.preventDefault();document.body.dataset.reviewed="yes"})</script></body>';
}
function initial(c){return Object.fromEntries(c.fields.map(f=>[f.id,(f.html.match(/<input[^>]* value="([^"]*)"/ )||[])[1]||'']));}
function validate(){
 assert.equal(cases.length,20);assert.equal(new Set(cases.map(c=>c.id)).size,20);
 for(const c of cases){const ids=c.fields.map(f=>f.id);assert.equal(new Set(ids).size,ids.length,c.id);assert(ids.includes(c.focus),c.id);assert.deepEqual(Object.keys(c.fill).sort(),ids.sort(),c.id);assert(Object.keys(c.manual).every(id=>ids.includes(id)),c.id);assert(html(c).includes('<body>')&&html(c).includes('preventDefault'),c.id);assert(!html(c).includes('http:'),c.id);assert.equal(initial(c).number||'', '',c.id);}
 console.log('20 fixture definitions valid; 4 expectations per form; no native result claimed.');
}
const same = (a,b)=>Object.keys(b).every(k=>a?.[k]===b[k]);
async function native(){
 const {start,sleep,step,done}=require('./app');
 const [part,parts]=(process.env.PART||'1/10').split('/').map(Number);
 assert(parts===10&&part>=1&&part<=10&&Number.isInteger(part),'Run PART=1/10 through 10/10.');
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-checkout-'));let s,server;
 // No real checkout endpoint exists. Only the local fixture pages are served.
 const shard=cases.slice((part-1)*2,part*2);
 try{
  server=http.createServer((req,res)=>{const index=Number(req.url?.slice(1));const c=shard[index];res.writeHead(c?200:404,{'Content-Type':'text/html; charset=utf-8'});res.end(c?html(c):'Not found');});
  await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'localhost',ok)});
  s=await start(profile);const m=await s.unlock('checkout-fixture-test-123',true);
  const seeded=await m.evaluate(async(a,c)=>[await window.sultan.autofillSave('address',a),await window.sultan.autofillSave('card',c)],A,C);
  assert(seeded.every(x=>x.ok),'Seed invented address and test card');
  const guest=js=>m.evaluate(js=>current().view.executeJavaScript(js),js);
  const point=async(id)=>guest('(()=>{const e=document.getElementById('+JSON.stringify(id)+');const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  const clickAt=async p=>{const [x,y]=await m.evaluate(()=>{const r=current().view.getBoundingClientRect();return [r.x,r.y]});await m.mouse.click(x+p.x,y+p.y)};
  const read=async c=>guest('Object.fromEntries('+JSON.stringify(c.fields.map(f=>f.id))+'.map(id=>[id,document.getElementById(id)?.value??null]))');
  const popup=()=>guest('(()=>{const e=[...document.documentElement.children].find(e=>e.tagName==="DIV"&&e.style.position==="fixed"&&e.style.zIndex==="2147483647"&&e.style.display==="block");if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+20,y:r.y+18,width:r.width,height:r.height}})()');
  const open=async i=>{await m.evaluate(u=>{hideSavebar();newTab(u)},'http://localhost:'+server.address().port+'/'+i);await sleep(1800)};
  const within=(a,b)=>same(a,b)||{expected:b,observed:a};
  for(let i=0;i<shard.length;i++){
   const c=shard[i];await open(i);
   const before=await read(c);
   await step(c.id+' / focus offers saved '+c.kind+' without filling',async()=>{await clickAt(await point(c.focus));await sleep(450);const p=await popup();return p&&p.width>200&&p.height>25?true:{expected:'visible chooser',observed:p}},4000);
   await step(c.id+' / no values changed before selection',async()=>same(before,initial(c))?within(await read(c),initial(c)):{expected:initial(c),observedBeforeFocus:before},3000);
   await step(c.id+' / choose and fill: '+c.why,async()=>{const p=await popup();if(!p)return {expected:'chooser before selection',observed:p};await clickAt(p);await sleep(450);return within(await read(c),c.fill)},4000);
   await step(c.id+' / manual order offers to save correct '+c.kind+' (no security code)',async()=>{
    await open(i);
    // Set invented fixture values in the local page, then use a genuine click.
    // The form's submit listener prevents every network submission.
    await guest('(()=>{for(const [id,value] of Object.entries('+JSON.stringify(c.manual)+'))document.getElementById(id).value=value})()');
    await clickAt(await point('submit0'));await sleep(500);
    const got=await m.evaluate(()=>pendingAutofill?{kind:pendingAutofill.kind,rec:pendingAutofill.rec}:null);
    if(!got||got.kind!==c.offer.kind||!same(got.rec,c.offer.rec)||Object.keys(got.rec).some(k=>/csc|cvv|cvc|security/i.test(k)))return {expected:c.offer,observed:got};
    return true;
   },6000);
  }
 }finally{if(s)await s.kill();if(server){server.closeAllConnections();server.close()}fs.rmSync(profile,{recursive:true,force:true})}
 done();
}
validate();if(!process.argv.includes('--fixtures-only'))native().catch(e=>{console.error('FAIL '+require('./error-detail').errorDetail(e));process.exit(1)});
