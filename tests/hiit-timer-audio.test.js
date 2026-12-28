import test from 'node:test';
import {createHash} from 'node:crypto';
import {railstrikeReference} from './hiit-railstrike-reference.js';
import assert from 'node:assert/strict';
import {createHiitTimerAudio} from '../app/hiit-timer-audio.js';

class Param {
  calls = [];
  setValueAtTime(...args) { this.calls.push(['set', ...args]); }
  linearRampToValueAtTime(...args) { this.calls.push(['ramp', ...args]); }
}
class Session extends EventTarget {
  type = 'auto';
  state = 'inactive';
  change({type = this.type, state = this.state} = {}) {
    this.type = type; this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
function fixture({session = new Session(), manualResume = false, rejectResume = false, initialVolume = .5,
  enabled = true, unsupportedContext = false, failureStep = null, error = new Error("failed"), userActivation = undefined} = {}) {
  const doc = new EventTarget();
  doc.hidden = false;
  doc.hide = (hidden) => { doc.hidden = hidden; doc.dispatchEvent(new Event('visibilitychange')); };
  const instances = [];
  let ms = 0, id = 0;
  const timers = new Map();
  const setTimeout = (fn,delay) => { const key=++id; timers.set(key,{fn,at:ms+delay}); return key; };
  const clearTimeout = key => timers.delete(key);
  function advance(delta) {
    const end=ms+delta;
    for (;;) {
      const first=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
      if (!first || first[1].at>end) break;
      ms=first[1].at;timers.delete(first[0]);first[1].fn();
    }
    ms=end;
  }
  class Context extends EventTarget {
    state = 'suspended'; currentTime = 5; destination = {};
    sources = []; gains = []; resumeCalls = 0; closeCalls = 0;
    constructor() { super(); if (failureStep === 'construct') throw error; this.typeAtCreation = session?.type; instances.push(this); }
    changeState(next) { this.state = next; this.dispatchEvent(new Event('statechange')); }
    resume() {
      this.resumeCalls++;
      if (failureStep === 'resume-call') throw error;
      if (failureStep === 'resume-reject') return Promise.reject(error);
      if (rejectResume) return Promise.reject(Error('activation denied'));
      if (manualResume) return new Promise(resolve => {
        this.finishResume = () => { this.changeState('running'); resolve(); };
      });
      this.changeState('running');
      return Promise.resolve();
    }
    close() { this.closeCalls++; this.changeState('closed'); return Promise.resolve(); }
    createBuffer(channels,length,sampleRate) {
      assert.equal(channels,1);
      const data=new Float32Array(length);
      return {length,sampleRate,duration:length/sampleRate,getChannelData:()=>data};
    }
    createBufferSource() {
      const source = {
        starts: [], stops: [], disconnections: 0,
        connect(node) { this.target = node; },
        disconnect() { this.disconnections++; },
        start(t) { this.starts.push(t); },
        stop(t) { this.stops.push(t); }
      };
      this.sources.push(source); return source;
    }
    createGain() {
      const gain = {gain: new Param(), disconnections: 0,
        connect(node) { this.target = node; },
        disconnect() { this.disconnections++; }
      };
      this.gains.push(gain); return gain;
    }
  }
  const audio = createHiitTimerAudio({enabled, volume: initialVolume,
    navigator: {audioSession: session,userActivation}, document: doc,
    AudioContext: unsupportedContext ? null : Context,setTimeout,clearTimeout
  });
  return {audio, doc, session, instances, advance, timers, activation:userActivation, failNext(step){failureStep=step;}, get ctx() { return instances.at(-1); }};
}

test('audio is lazy and ambient is requested before the first context', async () => {
  const f = fixture();
  assert.equal(f.instances.length, 0);
  assert.equal(f.session.type, 'auto');
  assert.equal(f.audio.emit({kind:'work'}), false);
  const unlocked = f.audio.unlock();
  assert.equal(f.ctx.typeAtCreation, 'ambient');
  assert.equal(f.ctx.resumeCalls, 1); // called synchronously, within the input turn
  assert.equal(await unlocked, true);
  assert.equal(f.audio.ready, true);
  assert.equal(f.audio.emit({kind:'work'}), true);
  assert.equal(f.ctx.sources.length, 1);
  assert.equal(f.ctx.sources[0].buffer.length,railstrikeReference.work.frames);
  assert.ok(f.ctx.sources[0].starts[0] >= f.ctx.currentTime);
  assert.ok(f.ctx.sources[0].stops[0] - f.ctx.currentTime < .3);
  assert.ok(f.ctx.gains[0].gain.calls.every(([,v]) => v === 1));
  assert.equal(f.ctx.gains[0].gain.calls.length,1);
  assert.equal(await f.audio.unlock(), true);
  assert.equal(f.instances.length, 1);
  f.audio.dispose();
  assert.equal(f.ctx.closeCalls, 1);
  assert.equal(f.session.type, 'auto');
  assert.equal(f.ctx.sources[0].disconnections, 1);
  assert.equal(f.audio.ready, false);
  assert.equal(await f.audio.unlock(), false);
  f.audio.dispose();
  assert.equal(f.ctx.closeCalls, 1);
});

test('each supported transition has a bounded waveform and only the newest cue may play', async () => {
  const f = fixture();
  await f.audio.unlock();
  for (const kind of ['work','halfway','rest','stage-rest','cycle-rest','manual-rest','complete','countdown']) {
    const before = f.ctx.sources.length;
    const event = {kind, seconds:2};
    assert.equal(f.audio.emit(event), true, kind);
    const newNodes = f.ctx.sources.slice(before);
    assert.equal(newNodes.length,1);
    const node=newNodes[0], frames=railstrikeReference[kind].frames;
    assert.equal(node.buffer.length,frames,kind);
    assert.equal(node.buffer.sampleRate,48000);
    assert.ok(Math.abs(node.stops[0]-node.starts[0]-frames/48000)<1e-8);
    const bytes=Buffer.alloc(frames*2);
    node.buffer.getChannelData(0).forEach((v,i)=>bytes.writeInt16LE(v*32768,i*2));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),railstrikeReference[kind].sha256,kind);
    assert.ok(f.ctx.sources.slice(0,before).every(source => source.disconnections === 1));
    assert.equal(f.audio.emit(event), false, 'repeat render must not restart cue');
    f.ctx.currentTime += 1;
  }
  assert.equal(f.audio.emit({kind:'countdown',seconds:0}), false);
  assert.equal(f.audio.emit({kind:'not-a-cue'}), false);
  assert.equal(f.audio.emit({kind:'constructor'}), false);
  f.audio.cancel();
  assert.ok(f.ctx.sources.every(source => source.disconnections === 1));
  f.audio.dispose();
});

test('completed buffer source disconnects both nodes; cancel stops a subsequent cue', async () => {
  const f=fixture();
  await f.audio.unlock();
  f.audio.emit({kind:'complete'});
  const first=f.ctx.sources[0];
  first.onended();
  assert.equal(first.disconnections,1);
  assert.equal(f.ctx.gains[0].disconnections,1);
  f.audio.emit({kind:'halfway'});
  const second=f.ctx.sources[1];
  f.audio.cancel();
  assert.equal(first.disconnections,1);
  assert.equal(second.disconnections,1);
  assert.equal(second.stops.at(-1),undefined);
  f.audio.dispose();
});

test('muting releases the context and page audio policy; enabling requires a new unlock', async () => {
  const f = fixture({enabled:false});
  assert.equal(await f.audio.unlock(), false);
  assert.equal(f.instances.length, 0);
  f.audio.setEnabled(true);
  assert.equal(await f.audio.unlock(), true);
  f.audio.emit({kind:'work'});
  const first = f.ctx;
  f.audio.setEnabled(false);
  assert.equal(first.sources[0].disconnections, 1);
  assert.equal(first.closeCalls, 1);
  assert.equal(f.session.type, 'auto');
  assert.equal(f.audio.emit({kind:'rest'}), false);
  f.audio.setEnabled(true);
  assert.equal(f.audio.emit({kind:'rest'}), false);
  assert.equal(await f.audio.unlock(), true);
  assert.notEqual(f.ctx, first);
  f.audio.setVolume(0);
  assert.equal(f.audio.emit({kind:'work'}), false);
  f.audio.setVolume(5);
  assert.equal(f.audio.emit({kind:'work'}), true);
  assert.ok(f.ctx.gains[0].gain.calls.every(([,v]) => v === 2));
  f.audio.setVolume(NaN);
  f.audio.dispose();
});

test('hidden page cancels future pulse, drops hidden events, never replays them', async () => {
  const f = fixture();
  await f.audio.unlock();
  f.audio.emit({kind:'cycle-rest'});
  f.doc.hide(true);
  assert.ok(f.ctx.sources.every(source => source.disconnections === 1));
  const n = f.ctx.sources.length;
  assert.equal(f.audio.emit({kind:'work'}), false);
  assert.equal(await f.audio.unlock(), false);
  f.doc.hide(false);
  assert.equal(f.ctx.sources.length,n);
  assert.equal(f.audio.emit({kind:'countdown', seconds:2}), false);
  assert.equal(await f.audio.unlock(),true);
  assert.equal(f.audio.emit({kind:'countdown', seconds:2}), true);
  assert.equal(f.ctx.sources.length,n+1);
  f.audio.dispose();
});

test('interrupted session or suspended context cannot emit; fresh user gesture re-enables without backlog', async () => {
  const f = fixture();
  await f.audio.unlock();
  f.audio.emit({kind:'stage-rest'});
  f.session.change({state:'interrupted'});
  assert.equal(f.audio.ready,false);
  assert.ok(f.ctx.sources.every(source => source.disconnections === 1));
  assert.equal(await f.audio.unlock(),false);
  f.session.change({state:'inactive'});
  assert.equal(f.audio.emit({kind:'work'}),false);
  assert.equal(await f.audio.unlock(),true);
  f.ctx.changeState('suspended');
  assert.equal(f.audio.emit({kind:'rest'}),false);
  f.ctx.changeState('running');
  assert.equal(f.audio.emit({kind:'rest'}),false);
  assert.equal(await f.audio.unlock(),true);
  assert.equal(f.audio.emit({kind:'work'}),true);
  f.audio.dispose();
});

test('cancel or dispose during async resume makes the pending unlock stale', async () => {
  const f = fixture({manualResume:true});
  const pending = f.audio.unlock();
  const ctx = f.ctx;
  f.audio.cancel();
  ctx.finishResume();
  assert.equal(await pending,false);
  assert.equal(f.audio.emit({kind:'work'}),false);
  const fresh = f.audio.unlock();
  assert.notEqual(f.ctx,ctx);
  assert.equal(ctx.closeCalls,1);
  f.ctx.finishResume();
  assert.equal(await fresh,true);
  f.audio.dispose();
  assert.equal(f.timers.size,0);
  const g = fixture({manualResume:true});
  const old = g.audio.unlock();
  g.audio.dispose();
  g.ctx.finishResume();
  assert.equal(await old,false);
  assert.equal(g.audio.emit({kind:'work'}),false);
  assert.equal(g.session.type,'auto');
});

test('missing API or activation failure is fail-quiet; never promote to playback or alter foreign mode', async () => {
  const unsupported = fixture({unsupportedContext:true});
  assert.equal(await unsupported.audio.unlock(),false);
  assert.equal(unsupported.session.type,'auto');
  unsupported.audio.dispose();
  const legacy = fixture({session:null});
  assert.equal(await legacy.audio.unlock(),true);
  assert.equal(legacy.audio.emit({kind:'rest'}),true);
  legacy.audio.dispose();
  const denied = fixture({rejectResume:true});
  assert.equal(await denied.audio.unlock(),false);
  assert.equal(denied.session.type,'auto');
  assert.equal(denied.audio.emit({kind:'rest'}),false);
  assert.equal(denied.ctx.closeCalls,1);
  denied.audio.dispose();
  const foreign = fixture();
  foreign.session.type = 'playback';
  assert.equal(await foreign.audio.unlock(),false);
  assert.equal(foreign.session.type,'playback');
  assert.equal(foreign.instances.length,0);
  foreign.audio.dispose();
  const changed = fixture();
  await changed.audio.unlock();
  changed.session.change({type:'transient-solo'});
  assert.equal(changed.audio.ready,false);
  changed.audio.dispose();
  assert.equal(changed.session.type,'transient-solo');
  const unwritable = new Session();
  Object.defineProperty(unwritable,'type',{writable:false,value:'auto'});
  const refused = fixture({session:unwritable});
  assert.equal(await refused.audio.unlock(),false);
  assert.equal(refused.instances.length,0);
  refused.audio.dispose();
});

test('halfway delivers exactly seven equally spaced impacts; countdown overlap never cuts the volley', async () => {
  const f=fixture();
  await f.audio.unlock();
  assert.equal(f.audio.emit({kind:'halfway'}),true);
  assert.equal(f.ctx.sources.length,1);
  const source=f.ctx.sources[0], samples=source.buffer.getChannelData(0);
  const step=4752, duration=4128; // 99ms onsets, 86ms strike, total 680ms
  assert.equal(samples.length,32640);
  const energies=[];
  for(let i=0;i<7;i++) {
    const hit=samples.subarray(i*step,i*step+duration);
    const power=hit.reduce((sum,v)=>sum+v*v,0);
    assert.ok(power>1);
    energies.push(power);
    if(i<6) assert.ok(samples.subarray(i*step+duration,(i+1)*step).every(v=>v===0));
  }
  assert.ok(Math.max(...energies)/Math.min(...energies)<1.01);
  f.ctx.currentTime+=.5;
  assert.equal(f.audio.emit({kind:'countdown',seconds:1}),false);
  assert.equal(source.disconnections,0);
  f.ctx.currentTime+=.2;
  assert.equal(f.audio.emit({kind:'countdown',seconds:1}),true);
  assert.equal(source.disconnections,1);
  assert.equal(f.ctx.sources.length,2);
  f.audio.dispose();
});

test('approved manual recovery replacement is two dry impacts without a sustained latch tail', async () => {
  const f=fixture(); await f.audio.unlock();
  assert.equal(f.audio.emit({kind:'manual-rest'}),true);
  const samples=f.ctx.sources[0].buffer.getChannelData(0);
  assert.equal(samples.length,12816);
  // 139ms hit, 16ms gap, 112ms hit. The previous evolving noise layer is gone.
  const first=samples.subarray(0,6672), gap=samples.subarray(6672,7440), second=samples.subarray(7440);
  assert.ok(first.some(v=>Math.abs(v)>.1));
  assert.ok(gap.every(v=>v===0));
  assert.ok(second.some(v=>Math.abs(v)>.1));
  assert.ok(Math.abs(Math.max(...samples.map(Math.abs))-.3824)<.001);
  f.audio.dispose();
});

test('phase or natural finish cancels a short-ON midpoint without delaying the transition', async () => {
  for(const kind of ['work','rest','stage-rest','cycle-rest','manual-rest','complete']) {
    const f=fixture(); await f.audio.unlock(); f.audio.emit({kind:'halfway'});
    const old=f.ctx.sources[0], late=old.onended;
    f.ctx.currentTime+=.5;
    f.audio.cancelCue();
    assert.equal(f.audio.emit({kind}),true);
    assert.equal(old.disconnections,1);
    assert.ok(f.ctx.sources[1].starts[0]-f.ctx.currentTime<.009);
    late(); // already dispatched completion from cancelled half
    assert.equal(f.ctx.sources[1].disconnections,0);
    f.audio.dispose();
  }
});

test('late resume across prepare and work boundaries enables future cues, never replays old ones', async () => {
  const f=fixture({manualResume:true});
  const pending=f.audio.unlock(), ctx=f.ctx;
  assert.equal(f.audio.status,'activating');
  // The engine may dispatch suspended while initial activation is in flight.
  ctx.changeState('suspended');
  f.advance(1500);
  assert.equal(await pending,false);
  assert.equal(f.audio.status,'resume-timeout');
  f.advance(1500); // prepare -> ON
  f.audio.cancelCue();
  assert.equal(f.audio.emit({kind:'work'}),false);
  ctx.finishResume();
  assert.equal(f.audio.ready,true);
  assert.equal(f.audio.status,'ready');
  assert.equal(ctx.sources.length,0);
  f.audio.cancelCue(); // ON -> OFF
  assert.equal(f.audio.emit({kind:'rest'}),true);
  assert.equal(ctx.sources.length,1);
  assert.equal(f.instances.length,1);
  f.audio.dispose();
  assert.equal(f.timers.size,0);
});

test('hung resume is bounded; repeated taps share one attempt and retry rebuilds once on next gesture', async () => {
  const f=fixture({manualResume:true});
  const first=f.audio.unlock(), old=f.ctx;
  assert.equal(f.audio.unlock(),first,'repeat gesture shares pending activation');
  assert.equal(old.resumeCalls,1);
  assert.equal(f.instances.length,1);
  f.advance(1500);
  assert.equal(await first,false);
  assert.equal(f.audio.status,'resume-timeout');
  f.advance(5000);
  assert.equal(f.instances.length,1,'never automatically recreate context');
  const retry=f.audio.unlock(), next=f.ctx;
  assert.notEqual(next,old);
  assert.equal(old.closeCalls,1);
  assert.equal(f.audio.unlock(),retry);
  assert.equal(next.resumeCalls,1);
  old.finishResume();
  assert.equal(f.audio.ready,false,'old context cannot activate current receiver');
  next.finishResume();
  assert.equal(await retry,true);
  assert.equal(f.audio.status,'ready');
  assert.equal(next.sources.length,0);
  f.audio.dispose();
  assert.equal(next.closeCalls,1);
  assert.equal(f.timers.size,0);
});

test('statechange to running can grant a pending user gesture even if resume Promise stays pending', async () => {
  const f=fixture({manualResume:true});
  const p=f.audio.unlock();
  f.ctx.changeState('running');
  assert.equal(await p,true);
  assert.equal(f.audio.status,'ready');
  assert.equal(f.timers.size,0);
  f.audio.dispose();
});

test('audition reports graph completion, missing completion, retry, mute and cancellation accurately', async () => {
  const f=fixture();
  await f.audio.unlock();
  const first=f.audio.audition();
  f.ctx.sources.at(-1).onended();
  assert.equal(await first,'rendered');
  const stalled=f.audio.audition();
  const old=f.ctx;
  assert.equal(old.sources.length,2,'explicit repeat is a fresh request');
  f.advance(1000);
  assert.equal(await stalled,'render-timeout');
  assert.equal(f.audio.status,'render-timeout');
  assert.equal(f.audio.ready,false);
  assert.equal(old.sources[1].disconnections,1);
  assert.equal(f.instances.length,1,'no retry without a fresh gesture');
  assert.equal(await f.audio.unlock(),true);
  assert.notEqual(f.ctx,old);
  assert.equal(old.closeCalls,1);
  f.audio.setVolume(0);
  assert.equal(await f.audio.audition(),'zero-volume');
  f.audio.setVolume(.5);
  const hidden=f.audio.audition();
  f.doc.hide(true);
  assert.equal(await hidden,'cancelled');
  assert.equal(f.audio.status,'hidden');
  f.doc.hide(false);
  assert.equal(await f.audio.unlock(),true);
  const muted=f.audio.audition();
  f.audio.setEnabled(false);
  assert.equal(await muted,'cancelled');
  assert.equal(f.audio.status,'off');
  assert.equal(f.timers.size,0);
  f.audio.dispose();
});

test('activation interrupted before completion remains blocked until another gesture', async () => {
  const f=fixture({manualResume:true});
  const waiting=f.audio.unlock(), old=f.ctx;
  f.session.change({state:'interrupted'});
  assert.equal(await waiting,false);
  assert.equal(f.audio.status,'session-interrupted');
  old.finishResume();
  assert.equal(f.audio.ready,false);
  assert.equal(await f.audio.unlock(),false);
  assert.equal(f.instances.length,1);
  f.session.change({state:'inactive'});
  const retry=f.audio.unlock();
  assert.notEqual(f.ctx,old);
  f.ctx.finishResume();
  assert.equal(await retry,true);
  f.audio.dispose();
  assert.equal(f.timers.size,0);
});

test('diagnostics reflect unavailable or interrupted system state without claiming speaker audibility', async () => {
  const unsupported = fixture({unsupportedContext:true});
  assert.equal(unsupported.audio.status,'unsupported');
  assert.equal(await unsupported.audio.unlock(),false);
  unsupported.audio.dispose();
  const f=fixture();
  await f.audio.unlock();
  assert.equal(f.audio.status,'ready');
  // State can change before the platform event is dispatched.
  f.ctx.state='suspended';
  assert.equal(f.audio.ready,false);
  assert.equal(f.audio.status,'context-suspended');
  f.ctx.state='interrupted';
  assert.equal(f.audio.status,'context-interrupted');
  f.audio.dispose();
});

test('ordinary workout detects an unretired live cue without preview, drops stale nodes, retries only on gesture', async () => {
  const f=fixture(); await f.audio.unlock();
  const old=f.ctx;
  assert.equal(f.audio.emit({kind:'countdown',seconds:3}),true);
  const late=old.sources[0].onended;
  f.advance(700);
  assert.equal(f.audio.ready,true);
  f.advance(60);
  assert.equal(old.state,'running','native state can lie while render clock is stopped');
  assert.equal(f.audio.status,'render-timeout');
  assert.equal(old.sources[0].disconnections,1);
  assert.equal(old.gains[0].disconnections,1);
  old.currentTime+=10; late(); // already queued callback from the old graph
  assert.equal(f.audio.emit({kind:'work'}),false);
  assert.equal(f.instances.length,1);
  assert.equal(await f.audio.unlock(),true);
  assert.notEqual(f.ctx,old); assert.equal(old.closeCalls,1);
  assert.equal(f.ctx.sources.length,0,'no expired countdown or start replayed');
  assert.equal(f.audio.emit({kind:'rest'}),true);
  f.ctx.sources[0].onended(); f.advance(10000);
  assert.equal(f.audio.ready,true); assert.equal(f.timers.size,0);
  f.audio.dispose();
});

test('complete seven-hit halfway and natural-finish buffers use full duration for watchdog', async () => {
  for (const kind of ['halfway','complete']) {
    for (const lastEnds of [true,false]) {
      const f=fixture(); await f.audio.unlock(); f.audio.emit({kind});
      const sources=f.ctx.sources; assert.equal(sources.length,1);
      const source=sources[0], deadline=Math.ceil((.008+source.buffer.duration)*1000)+650;
      f.advance(deadline-1);
      assert.equal(f.audio.ready,true); assert.equal(source.disconnections,0);
      if(lastEnds) source.onended();
      f.advance(1);
      assert.equal(f.audio.status,lastEnds?'ready':'render-timeout');
      assert.equal(source.disconnections,1); assert.equal(f.timers.size,0);
      f.audio.dispose();
    }
  }
});

test('superseded and lifecycle-cancelled live watchdogs cannot invalidate later cues', async () => {
  for(const operation of ['phase','supersede','pause','mute','hide','dispose']) {
    const f=fixture(); await f.audio.unlock(); f.audio.emit({kind:'halfway'});
    const late=f.ctx.sources.map(o=>o.onended);
    if(operation==='phase') f.audio.cancelCue();
    if(operation==='supersede') f.audio.emit({kind:'rest'});
    if(operation==='pause') f.audio.cancel();
    if(operation==='mute') f.audio.setEnabled(false);
    if(operation==='hide') f.doc.hide(true);
    if(operation==='dispose') f.audio.dispose();
    assert.ok(f.ctx.sources.slice(0,1).every(o=>o.disconnections===1));
    if(operation==='phase') f.audio.emit({kind:'work'});
    late.forEach(fn=>fn());
    if(operation==='supersede'||operation==='phase') f.ctx.sources.at(-1).onended();
    f.advance(5000);
    assert.notEqual(f.audio.status,'render-timeout',operation);
    assert.equal(f.timers.size,0); f.audio.dispose();
  }
});

test('startup failures distinguish native constructor, synchronous resume and Promise rejection', async () => {
  const message = 'AudioDestinationNode is not initialized';
  for(const step of ['construct','resume-call','resume-reject']) {
    const f=fixture({failureStep:step,error:new DOMException(message,'InvalidStateError'),userActivation:{isActive:true}});
    const p=f.audio.unlock();
    f.activation.isActive=false; // asynchronous rejection happens after activation expires
    assert.equal(await p,false); assert.equal(f.audio.status,'resume-failed');
    assert.match(f.audio.diagnostic,new RegExp(step+' · InvalidStateError'));
    assert.ok(f.audio.diagnostic.includes(message));
    assert.match(f.audio.diagnostic,/Tap: yes/);
    assert.match(f.audio.diagnostic,/Session: ambient\/inactive/);
    assert.match(f.audio.diagnostic,step==='construct'?/Context: none/:/Context: suspended/);
    assert.equal(f.session.type,'auto','diagnostic should have captured native state before restoring policy');
    assert.equal(f.timers.size,0);
    f.audio.setEnabled(false);
    assert.equal(f.audio.diagnostic,'');
    f.audio.dispose();
  }
});

test('diagnostic does not expose stack or identifiers and clears when a fresh gesture succeeds', async () => {
  const f=fixture({failureStep:'resume-reject',error:new Error('Unable to start audio https://example.com/private user@example.com 12345678-90ab-cdef-1234-567890abcdef /Users/person/secret token=private\nmore private details')});
  assert.equal(await f.audio.unlock(),false);
  assert.match(f.audio.diagnostic,/resume-reject · Error\nUnable to start audio/);
  assert.match(f.audio.diagnostic,/Context: suspended · Tap: n\/a/);
  for (const privateText of ['example.com','private','12345678-90ab','Users/person','more private details']) assert.ok(!f.audio.diagnostic.includes(privateText));
  f.failNext(null);
  assert.equal(await f.audio.unlock(),true);
  assert.equal(f.audio.diagnostic,'');
  const preview=f.audio.audition(); f.ctx.sources.at(-1).onended();
  assert.equal(await preview,'rendered'); assert.equal(f.audio.diagnostic,'');
  f.audio.dispose();
});

test('native state reads and non-Error rejection cannot mask the original startup failure',async()=>{
  const f=fixture({failureStep:'resume-reject',error:null,userActivation:{get isActive(){throw Error('not available');}}});
  assert.equal(await f.audio.unlock(),false);
  assert.match(f.audio.diagnostic,/resume-reject/);
  assert.match(f.audio.diagnostic,/Tap: n\/a/);
  assert.equal(f.audio.status,'resume-failed');
  f.audio.dispose();
});

test('manual comparison wait reports native close completion, rejection and timeout without opening any context',async()=>{
  for(const mode of ['closed','rejected','pending']) {
    const f=fixture();await f.audio.unlock();
    const ctx=f.ctx;
    ctx.close=()=>mode==='rejected'?Promise.reject(Error('failed')):mode==='pending'?new Promise(()=>{}):(ctx.state='closed',Promise.resolve());
    f.audio.setEnabled(false);
    const waiting=f.audio.whenReleased();
    if(mode==='pending') f.advance(1000);
    assert.equal(await waiting,mode==='closed');
    assert.equal(f.instances.length,1,'waiting cannot start a fresh context');
    assert.equal(f.timers.size,0);
    f.audio.dispose();
  }
});
