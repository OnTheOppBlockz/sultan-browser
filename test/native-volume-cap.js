'use strict';
// Disposable real guest media fixture; silent inputs, actual HTMLMediaElement values.
// Does not measure speakers or claim coverage of WebAudio/embedded-frame output.
const fs=require('node:fs');
const path=require('node:path');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function silence(){const n=16000,b=Buffer.alloc(44+n*2);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);return 'data:audio/wav;base64,'+b.toString('base64');}
async function run({main,lane,ok}){
  const evidence=path.join(__dirname,'..','evidence','native-volume-cap');fs.mkdirSync(evidence,{recursive:true});
  const report={lane,checks:[]};const record=(name,value)=>{report.checks.push({name,value});fs.writeFileSync(path.join(evidence,lane+'.json'),JSON.stringify(report,null,2));console.log('NATIVE VOLUME CAP',JSON.stringify({name,value}));};
  const guest=code=>main.evaluate(code=>tabs[0].view.executeJavaScript(code,true),code);
  const state=()=>guest(`({cap:window[Symbol.for('\\u200b')]?.cap,video:document.getElementById('v').volume,audio:document.getElementById('cap-audio')?.volume,videoPlaying:!document.getElementById('v').paused,audioPlaying:document.getElementById('cap-audio')?!document.getElementById('cap-audio').paused:false})`);
  const until=async(fn,label)=>{const end=Date.now()+6000;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(100)}throw Error('timed out '+label);};
  const near=(a,b)=>Math.abs(a-b)<0.00001;
  const setCap=async percent=>{await main.evaluate(p=>saveSetting({volumeCap:p}),percent);return until(async()=>{const q=await state();return near(q.cap,percent/100)?q:null;},'shipping cap injection '+percent);};
  try{
    await setCap(65);
    await guest(`(async()=>{const v=document.getElementById('v'),c=document.createElement('canvas'),a=document.createElement('audio');c.width=320;c.height=180;const ctx=c.getContext('2d');const timer=setInterval(()=>{ctx.fillStyle='#336699';ctx.fillRect(0,0,320,180)},60);window.__capFixture={timer,c};v.muted=true;v.srcObject=c.captureStream(12);a.id='cap-audio';a.muted=true;a.loop=true;a.src=${JSON.stringify(silence())};document.body.appendChild(a);await Promise.all([v.play(),a.play()]);v.volume=.95;a.volume=.95;return true})()`);
    const high=await until(async()=>{const q=await state();return near(q.video,.65)&&near(q.audio,.65)&&q.videoPlaying&&q.audioPlaying?q:null;},'both actual playing media clamped to 65%');
    record('playing-clamped-at-65',high);ok(true,'actual playing video and audio respect initial volume cap');
    await setCap(25);await sleep(900);
    const lower=await state();record('lowered-cap-without-media-events',lower);
    ok(near(lower.cap,.25)&&lower.video<=.25001&&lower.audio<=.25001&&lower.videoPlaying&&lower.audioPlaying,'lower cap immediately updates existing playing video and audio');
    await guest(`(()=>{document.getElementById('v').volume=.95;document.getElementById('cap-audio').volume=.95;return true})()`);
    const event=await until(async()=>{const q=await state();return near(q.video,.25)&&near(q.audio,.25)?q:null;},'volumechange clamp 25');record('volumechange-at-25',event);ok(true,'volumechange still clamps both media');
    await setCap(80);await sleep(300);const raised=await state();record('raised-cap-no-forced-increase',raised);ok(near(raised.video,.25)&&near(raised.audio,.25),'raising cap does not increase current media volume');
    const late=await guest(`(()=>{const a=document.createElement('audio'),v=document.createElement('video');a.id='cap-late-audio';v.id='cap-late-video';a.muted=v.muted=true;a.volume=v.volume=.96;document.body.append(a,v);return true})()`);
    const dynamic=await until(async()=>{const q=await guest(`({audio:document.getElementById('cap-late-audio').volume,video:document.getElementById('cap-late-video').volume})`);return near(q.audio,.8)&&near(q.video,.8)?q:null;},'late media clamp');record('dynamic-media-80',dynamic);ok(!!late,'newly inserted audio and video respect changed cap');
  }catch(e){record('fixture-error',String(e.stack||e));ok(false,'native volume cap fixture: '+e.message);}
  finally{await guest(`(()=>{const v=document.getElementById('v'),a=document.getElementById('cap-audio');v.pause();a?.pause();v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;if(window.__capFixture)clearInterval(window.__capFixture.timer);for(const id of ['cap-audio','cap-late-audio','cap-late-video'])document.getElementById(id)?.remove()})()`).catch(()=>{});}
}
module.exports={run};
