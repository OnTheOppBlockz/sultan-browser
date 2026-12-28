// Test-only synthetic positive controls for previously preservation-only rules.
'use strict';
const assert=require('node:assert/strict');
function kind(rule) {
 if (/\+js\(trusted-edit-inbound-object, JSON.stringify, 0,/.test(rule)) return 'inbound';
 if (/\+js\(trusted-prevent-dom-bypass, Node.prototype.appendChild, (?:Request|fetch)\)/.test(rule)) return 'iframe';
 if (/\+js\(trusted-click-element,/.test(rule)) return 'click';
 if (/\+js\(href-sanitizer,/.test(rule)) return 'href';
 if (/\+js\(nano-stb,/.test(rule)) return 'timer';
 if (/\+js\(no-xhr-if,/.test(rule)) return 'xhr-block';
 if (/\+js\(rmnt,/.test(rule)) return 'remove-text';
 if (/\+js\(rpnt, script,/.test(rule)) return 'replace-text';
 if (/\+js\(set, ytInitialPlayerResponse.auxiliaryUi/.test(rule)) return 'constant-upsell';
 if (/\+js\(json-prune, playerResponse.adPlacements/.test(rule)) return 'parse';
 return '';
}
// Runs in a fresh loopback document, with or without the actual matched scriptlet.
async function probe(k,rule) {
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const copy=x=>JSON.parse(JSON.stringify(x));
 const suffix=rule.includes('*="oaeb"')?'oaeb':rule.includes('*="eafg"')?'eafg':'channel';
 if(k==='inbound'){
  const source={context:{client:{clientName:rule.includes('WEB_EMBEDDED_PLAYER')?'WEB_EMBEDDED_PLAYER':'WEB',userAgent:'Mozilla/5.0 (Fixture; '+suffix+')'},thirdParty:{embeddedPlayerContext:{fixture:true}}},playbackContext:{contentPlaybackContext:{referer:'https://fixture.invalid/view'}},viewer:{title:'invented',caption:'caption'},attestationRequest:{fixture:true},serializedThirdPartyEmbedConfig:'fixture',createCommentParams:'fixture'};
  const untouched={context:{client:{clientName:'WEB',userAgent:'Mozilla/5.0 (Fixture)'}},viewer:{title:'ordinary'}};
  const expected=copy(source);
  if(rule.includes('clientScreen'))expected.context.client.clientScreen='CHANNEL';
  else if(rule.includes('eAFgAQ'))expected.params='eAFgAQ';
  else if(rule.includes('oAEBogYBLg'))expected.params='oAEBogYBLg';
  else if(rule.includes('#reloadxhr'))expected.playbackContext.contentPlaybackContext.referer+='#reloadxhr';
  else if(rule.includes('createCommentParams'))expected.context.client.userAgent='Mozilla/5.0 (Fixture)';
  else return {unsupported:true};
  return {got:JSON.parse(JSON.stringify(source)),expected,original:source,ordinary:JSON.parse(JSON.stringify(untouched)),ordinaryExpected:untouched};
 }
 if(k==='iframe'){
  const key=rule.includes(', Request)')?'Request':'fetch',frame=document.createElement('iframe');
  document.body.appendChild(frame);
  return {got:frame.contentWindow[key]===window[key],expected:true,original:false,ordinary:frame.contentWindow.document!==document,ordinaryExpected:true};
 }
 if(k==='click'){
  let count=0,other=0;const b=document.querySelector(rule.includes(' + ')?'#consent2':'#consent1');
  b.addEventListener('click',()=>count++);document.getElementById('ordinary').addEventListener('click',()=>other++);
  await wait(900);document.getElementById('ordinary').click();await wait(1500);
  return {got:count,expected:1,original:0,ordinary:other,ordinaryExpected:1};
 }
 if(k==='href'){
  await wait(900);return {got:document.getElementById('redirect').href,expected:'https://fixture.invalid/target',original:'https://www.youtube.com/redirect?event=video_description&q=https%3A%2F%2Ffixture.invalid%2Ftarget',ordinary:document.getElementById('ordinary-link').getAttribute('href'),ordinaryExpected:'/ordinary'};
 }
 if(k==='xhr-block'){
  const request=(url,method)=>new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open(method,url);x.onload=()=>ok(x.responseText);x.onerror=()=>ok('');x.timeout=2000;x.ontimeout=no;x.send()});
  const target='/api/stats/atr?fixture=1&rt=1.2&x=1&volume=10&cbr=fixture&fexp=v1%'+ '0'.repeat(320)+'&x=1&muted=0&docid=fictional';
  const answer=await request(target,'POST'),ordinary=await request('/effect-control','GET');return {got:answer==='synthetic telemetry response',expected:false,original:true,ordinary,ordinaryExpected:'ordinary response'};
 }
 if(k==='timer'){
  const calls=[];setTimeout(Array.prototype.push.bind(calls,'target'),17000);setTimeout(()=>calls.push('ordinary'),50);await wait(400);
  return {got:calls.includes('target'),expected:true,original:false,ordinary:calls.includes('ordinary'),ordinaryExpected:true};
 }
 if(k==='remove-text'||k==='replace-text'){
  const el=document.createElement('script');el.type='application/json';el.textContent=k==='remove-text'?'window,"fetch"':'(function serverContract()';document.body.appendChild(el);
  await wait(200);const ordinary=document.getElementById('ordinary-data').textContent;
  return {got:k==='remove-text'?el.textContent:el.textContent!=='(function serverContract()',expected:k==='remove-text'?'':true,original:k==='remove-text'?'window,"fetch"':false,ordinary,ordinaryExpected:'{"viewer":"fixture"}'};
 }
 if(k==='constant-upsell'){
  window.ytInitialPlayerResponse={auxiliaryUi:{messageRenderers:{upsellDialogRenderer:{ad:true},viewerNotice:'notice'}}};
  const x=window.ytInitialPlayerResponse.auxiliaryUi.messageRenderers;
  return {got:x.upsellDialogRenderer===undefined,expected:true,original:false,ordinary:x.viewerNotice,ordinaryExpected:'notice'};
 }
 if(k==='parse'){
  const raw='{"adPlacements":[1],"playerAds":[2],"adSlots":[3],"legacyImportant":true,"playerResponse":{"adPlacements":[1],"playerAds":[2],"adSlots":[3],"title":"fixture"},"title":"viewer"}';
  const x=JSON.parse(raw);
  return {got:['adPlacements','playerAds','adSlots'].every(key=>!(key in x)&&!(key in x.playerResponse)),expected:true,original:false,ordinary:[x.title,x.playerResponse.title],ordinaryExpected:['viewer','fixture']};
 }
 return {unsupported:true};
}
const markup='<div class="ytd-consent-bump-v2-lightbox"><yt-button-shape><button id="consent1" aria-label="Accept the use of cookies and other data for the purposes described">Synthetic consent</button></yt-button-shape></div><ytd-button-renderer class="ytd-consent-bump-v2-lightbox"></ytd-button-renderer><ytd-button-renderer class="ytd-consent-bump-v2-lightbox"><button id="consent2" aria-label="Synthetic choice">Synthetic choice</button></ytd-button-renderer><button id="ordinary">Ordinary</button><a id="redirect" href="https://www.youtube.com/redirect?event=video_description&amp;q=https%3A%2F%2Ffixture.invalid%2Ftarget">Fixture link</a><a id="ordinary-link" href="/ordinary">Ordinary</a><script type="application/json" id="ordinary-data">{"viewer":"fixture"}</script>';
function reason(rule) {
 if(rule.includes('no-xhr-if'))return 'Specialized telemetry request matching is not established by the invented response fixture.';
 if(rule.includes('trusted-replace-xhr-response'))return 'Textual match requires an exact serialized nested response; existing content-preservation fixture is not positive proof.';
 if(rule.includes('trusted-rpfr'))return 'Specialized fetch URL pattern has no confirmed matching local response.';
 return 'No reliable synthetic trigger defined for this rule.';
}
function verify(control,active){
 assert(!control.unsupported&&!active.unsupported,'fixture unsupported');
 assert.deepEqual(control.got,control.original,'control must show unmodified target');
 assert.deepEqual(active.got,control.expected,'matched rule must change target');
 assert.deepEqual(control.ordinary,control.ordinaryExpected,'control viewer content');
 assert.deepEqual(active.ordinary,control.ordinaryExpected,'active viewer content');
}
module.exports={kind,probe,markup,reason,verify};
