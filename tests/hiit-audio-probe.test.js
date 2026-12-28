import test from 'node:test';import assert from 'node:assert/strict';
import {createAudioProbe,syntheticWav} from '../app/hiit-audio-probe.js';
class Session extends EventTarget {type='auto';state='inactive';}
class Doc extends EventTarget{hidden=false}
function fixture(behavior={},session=new Session()) {
  const doc=new Doc(),win=new EventTarget(),nav={audioSession:session};
  const contexts=[],medias=[],voices=[],gains=[],urls=[],revoked=[];
  let resolveResume, resolvePlay;
  class Param {setValueAtTime(){}linearRampToValueAtTime(){}}
  class Gain {gain=new Param();connect(){} disconnect(){this.disconnected=true;}}
  class Osc {frequency=new Param();connect(){}disconnect(){this.disconnected=true;}
    start(){this.started=true;}
    stop(t){if(t===undefined){this.stopped=true;return;} if(!behavior.noEnd)queueMicrotask(()=>this.onended?.());}
  }
  class Context {
    state='suspended';currentTime=4;destination={};
    constructor(){if(behavior.constructError)throw behavior.constructError;contexts.push(this);}
    resume(){
      if(behavior.resumeCallError)throw behavior.resumeCallError;
      if(behavior.resumeReject)return Promise.reject(behavior.resumeReject);
      if(behavior.resumeHang)return new Promise(resolve=>{resolveResume=()=>{this.state='running';resolve();}});
      this.state='running';return Promise.resolve();
    }
    createGain(){const g=new Gain;gains.push(g);return g;}
    createOscillator(){const o=new Osc;voices.push(o);return o;}
    close(){this.closeCalled=true;this.state='closed';return behavior.closeReject?Promise.reject(Error('close failed')):Promise.resolve();}
  }
  class Audio extends EventTarget {
    currentTime=0;constructor(){super();medias.push(this);}
    play(){this.playCalled=true;this.policyAtPlay=session?.type;
      if(behavior.playReject)return Promise.reject(behavior.playReject);
      if(behavior.playHang)return new Promise(resolve=>{resolvePlay=resolve;});
      queueMicrotask(()=>{this.currentTime=.19;this.dispatchEvent(new Event('ended'));});return Promise.resolve();
    }
    pause(){this.paused=true;}
    removeAttribute(k){assert.equal(k,'src');this.src='';}
    load(){this.reloaded=true;}
  }
  const URL={createObjectURL(b){assert.equal(b.type,'audio/wav');urls.push('synthetic');return 'blob:test';},revokeObjectURL(u){revoked.push(u);}};
  const probe=createAudioProbe({navigator:nav,document:doc,window:win,Context,Audio,URL});
  return {probe,contexts,medias,voices,gains,urls,revoked,doc,session,win,resolveResume:()=>resolveResume?.(),resolvePlay:()=>resolvePlay?.()};
}
test('WAV is exactly 190ms, mono 48k PCM16 with bounded nonzero peak',()=>{
  const v=new DataView(syntheticWav());assert.equal(v.getUint32(24,true),48000);assert.equal(v.getUint16(22,true),1);assert.equal(v.getUint16(34,true),16);assert.equal(v.getUint32(40,true)/2/48000,.19);
  let peak=0;for(let i=44;i<v.byteLength;i+=2)peak=Math.max(peak,Math.abs(v.getInt16(i,true))/32767);assert(peak>.16&&peak<=.176);
});
test('all three intended paths dispose voices and restore auto without cross-mode use',async()=>{
  const f=fixture();
  for(const mode of ['osc-auto','osc-ambient','media-ambient']){
    const r=await f.probe.run(mode,true);assert.equal(r.status,'rendered');assert.equal(r.cleanup,'released');assert.equal(f.session.type,'auto');
  }
  assert.equal(f.contexts.length,2);assert(f.contexts.every(c=>c.closeCalled));assert(f.voices.every(o=>o.disconnected&&o.stopped&&!o.onended));
  assert(f.gains.every(g=>g.disconnected));assert.equal(f.medias.length,1);assert.equal(f.medias[0].policyAtPlay,'ambient');assert(f.medias[0].paused&&f.medias[0].reloaded&&!f.medias[0].src);assert.deepEqual(f.revoked,['blob:test']);
});
test('phase distinguishes construct, sync resume throw and async resume rejection',async()=>{
  const e=new DOMException('Failed to start the audio device','InvalidStateError');
  for(const [key,phase] of [['constructError','construct'],['resumeCallError','resume-call'],['resumeReject','resume']]){
    const f=fixture({[key]:e});const r=await f.probe.run('osc-ambient',true);assert.equal(r.phase,phase);assert.equal(r.status,'rejected');assert.equal(r.error.name,'InvalidStateError');assert.equal(r.error.message,'Failed to start the audio device');assert.equal(f.session.type,'auto');assert.equal(f.voices.length,0);assert(f.contexts.every(c=>c.closeCalled));assert(!JSON.stringify(r).includes('stack'));
  }
});
test('session absent/no acceptance, interruption, exclusive, untrusted, hidden all prevent media',async()=>{
  for (const session of [null,{type:'playback',state:'active'},{type:'auto',state:'interrupted'},{get type(){return 'auto';},set type(v){}}]){
    const f=fixture({},session);const r=await f.probe.run('media-ambient',true);assert(['blocked','skipped'].includes(r.status),JSON.stringify(r));assert.equal(f.medias.length,0);assert.equal(f.urls.length,0);
  }
  const absent=fixture({},null);assert.equal((await absent.probe.run('osc-auto',true)).status,'rendered');
  const f=fixture();assert.equal((await f.probe.run('media-ambient',false)).status,'blocked');f.doc.hidden=true;assert.equal((await f.probe.run('media-ambient',true)).status,'blocked');assert.equal(f.medias.length,0);
});
test('a late native resume after timeout does not create a graph or restore old session',async()=>{
 const f=fixture({resumeHang:true});const r=await f.probe.run('osc-ambient',true);assert.equal(r.status,'timeout');assert.equal(r.phase,'resume');assert.equal(f.contexts[0].closeCalled,true);assert.equal(f.session.type,'auto');f.resolveResume();await Promise.resolve();assert.equal(f.voices.length,0);
});
test('render deadline disconnects nodes with pending ended callback',async()=>{
 const f=fixture({noEnd:true});const r=await f.probe.run('osc-ambient',true);assert.equal(r.phase,'render');assert.equal(r.status,'timeout');assert(f.voices[0].stopped&&f.voices[0].disconnected&&!f.voices[0].onended);assert.equal(f.session.type,'auto');
});
test('media timeout and visibility cancellation revoke source before late play resolution',async()=>{
 for(const hidden of [false,true]){
   const f=fixture({playHang:true});const p=f.probe.run('media-ambient',true);
   await Promise.resolve();if(hidden){f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));}
   const r=await p;assert.equal(r.status,hidden?'cancelled':'timeout');assert.equal(f.medias[0].policyAtPlay,'ambient');assert(f.medias[0].paused&&f.medias[0].reloaded&&!f.medias[0].src);assert.deepEqual(f.revoked,['blob:test']);f.resolvePlay();await Promise.resolve();assert.equal(f.session.type,'auto');
 }
});
test('real rejection stage, sanitized message and preserved user audio policy',async()=>{
 const f=fixture({playReject:new DOMException('ref https://example.test/private\nblocked','NotAllowedError')});const r=await f.probe.run('media-ambient',true);assert.equal(r.phase,'media-play');assert.equal(r.status,'rejected');assert.equal(r.error.name,'NotAllowedError');assert(!r.error.message.includes('example.test'));assert.equal(f.session.type,'auto');
 const changed=fixture({playHang:true});const p=changed.probe.run('media-ambient',true);changed.session.type='playback';changed.session.dispatchEvent(new Event('statechange'));assert.equal((await p).status,'cancelled');assert.equal(changed.session.type,'playback');assert.equal(changed.medias[0].paused,true);
});
test('failed resource close blocks additional tests',async()=>{
 const f=fixture({closeReject:true});const r=await f.probe.run('osc-auto',true);assert.equal(r.cleanup,'context-close-rejected');assert.equal((await f.probe.run('media-ambient',true)).phase,'cleanup');assert.equal(f.medias.length,0);
});
test('cancel restores owned session immediately, and idle wait tracks asynchronous native close',async()=>{
  const f=fixture({resumeHang:true});let releaseNativeClose;
  const pending=f.probe.run('osc-ambient',true), ctx=f.contexts[0];
  assert.equal(f.session.type,'ambient');ctx.close=()=>new Promise(resolve=>{releaseNativeClose=()=>{ctx.state='closed';resolve();};});
  const idle=f.probe.cancel('closed sheet');
  assert.equal(f.session.type,'auto');assert.equal(f.probe.busy,true);
  let settled=false;idle.then(()=>settled=true);
  await Promise.resolve();await Promise.resolve();assert.equal(settled,false);
  f.session.type='ambient'; // unrelated later owner, never restore a second time.
  releaseNativeClose();await idle;assert.equal(f.session.type,'ambient');assert.equal(f.probe.busy,false);
  assert.equal((await pending).status,'cancelled');
});
test('unknown native state and error name are not propagated; redact private tokens, first line only',async()=>{
 const error={name:'Private data at private@example.test',message:'path /Users/private/secret data=PRIVATE person@example.test 04d3cb78-adff-1c1f-9210-3030a0581d56\nstack=private'};
 const f=fixture({resumeReject:error});const ctxResult=await f.probe.run('osc-auto',true);
 assert.equal(ctxResult.error.name,'UnknownError');
 assert(!JSON.stringify(ctxResult).includes('private'));assert(!JSON.stringify(ctxResult).includes('PRIVATE'));assert(!JSON.stringify(ctxResult).includes('04d3cb78'));
 const unknown=fixture({}, {type:'auto',state:'a secret'});const r=await unknown.probe.run('osc-auto',true);assert(!JSON.stringify(r).includes('a secret'));
});
test('session restoration must be verified; rendered graph is not a clean successful test',async()=>{
 let type='auto';
 const stubborn={get type(){return type;},set type(next){if(next==='ambient')type=next;},state:'inactive'};
 const f=fixture({},stubborn);const r=await f.probe.run('osc-ambient',true);
 assert.equal(r.status,'cleanup-failed');assert.equal(r.outcome,'rendered');assert.equal(r.cleanup,'session-restore-failed');assert.equal(f.probe.blocked,true);
 assert.equal((await f.probe.run('media-ambient',true)).phase,'cleanup');assert.equal(f.medias.length,0);
});
test('dispose cancels pending device and prevents later runs; closed state confirms resource release',async()=>{
 const f=fixture({resumeHang:true});const pending=f.probe.run('osc-ambient',true);const disposal=f.probe.dispose();assert.equal(f.session.type,'auto');
 await disposal;assert.equal(f.probe.busy,false);assert.equal((await pending).status,'cancelled');
 assert.equal((await f.probe.run('osc-auto',true)).status,'blocked');assert.equal(f.contexts.length,1);
 const g=fixture({resumeHang:true});let release;const p=g.probe.run('osc-auto',true);g.contexts[0].close=()=>Promise.resolve();
 await g.probe.cancel();assert.equal(g.probe.blocked,true);assert.equal((await p).cleanup,'context-close-state');
});
