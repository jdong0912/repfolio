import assert from 'node:assert/strict';
const b=(p,name)=>p.getByRole('button',{name,exact:true}).last();
const media=p=>p.locator('.moment-video');
const active=async p=>assert.equal(await p.locator('.moment-story-segment[data-current]').count(),1);
async function progression(p,minimum=1) {
  const v=media(p);await v.waitFor();
  await p.waitForFunction(()=>document.querySelector('.moment-video')?.readyState>=2);
  if(await b(p,'播放视频').isVisible())await b(p,'播放视频').click();
  await p.waitForFunction(min=>{
    const n=document.querySelector('.moment-video');return n&&!n.paused&&n.currentTime>=min;
  },minimum,{timeout:10000});
  assert(await v.evaluate(n=>n.duration>=6.9&&n.duration<=7.1&&n.currentTime>=1));
  assert.equal(await p.locator('.moment-poster:visible').count(),0,'native video not occluded by poster');
}
async function installFreeze(p,mode) {
  await p.evaluate(mode=>{
    const proto=HTMLMediaElement.prototype, originals=Object.fromEntries(['play','pause','paused','currentTime','readyState','seeking'].map(k=>[k,Object.getOwnPropertyDescriptor(proto,k)]));
    const frozen=new WeakMap();
    const state={mode,calls:0,pauses:0,seek:false};
    window.__storyFreeze={proto,originals,state};
    const inViewer=n=>n.classList?.contains('moment-video');
    const get=(key,node)=>originals[key].get.call(node);
    const override=(key,getter)=>Object.defineProperty(proto,key,{...originals[key],get:getter});
    override('paused',function(){return frozen.has(this)?frozen.get(this).paused:get('paused',this)});
    override('currentTime',function(){return frozen.has(this)?0:get('currentTime',this)});
    override('readyState',function(){return frozen.has(this)?(state.mode==='buffer'?0:4):get('readyState',this)});
    override('seeking',function(){return frozen.has(this)?state.seek:get('seeking',this)});
    proto.play=function(){
      if(!inViewer(this))return originals.play.value.call(this);
      state.calls++;
      if(state.mode==='recover'&&state.calls===2){frozen.delete(this);return originals.play.value.call(this);}
      if(state.mode==='buffer'){frozen.set(this,{paused:true});return new Promise(resolve=>{state.resolve=resolve});}
      frozen.set(this,{paused:false});this.dispatchEvent(new Event('play'));this.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    };
    proto.pause=function(){
      if(!frozen.has(this))return originals.pause.value.call(this);
      state.pauses++;frozen.get(this).paused=true;this.dispatchEvent(new Event('pause'));
      return originals.pause.value.call(this);
    };
  },mode);
}
async function restore(p) {
  await p.evaluate(()=>{const f=window.__storyFreeze;if(!f)return;for(const [k,d]of Object.entries(f.originals))Object.defineProperty(f.proto,k,d);delete window.__storyFreeze;});
}
const calls=p=>p.evaluate(()=>window.__storyFreeze.state.calls);
export async function exercisePlaybackClock({p,openMotion,capture}) {
  // Simulate missing frame callback delivery, not missing native decoding.
  // Previously a real advancing video stayed covered by the separate poster.
  await p.evaluate(()=>{window.__rVFC=HTMLVideoElement.prototype.requestVideoFrameCallback;HTMLVideoElement.prototype.requestVideoFrameCallback=function(){return 123}});
  try {
    await openMotion();await progression(p,1.2);await active(p);
    await capture('playback-moving',p.locator('.moment-viewer'));
    const v=media(p),start=await v.evaluate(n=>n.currentTime);
    await p.waitForFunction(t=>document.querySelector('.moment-video').currentTime>t+.45,start);
    await v.evaluate(n=>n.pause());const paused=await v.evaluate(n=>n.currentTime);
    await p.waitForTimeout(3300);
    assert(await v.evaluate(n=>n.paused));assert(Math.abs(await v.evaluate(n=>n.currentTime)-paused)<.1);
    // Manual seek and replay must stay at the chosen position and never move stories.
    await v.evaluate(n=>{n.currentTime=2.5;});await p.waitForFunction(()=>!document.querySelector('.moment-video').seeking);
    assert(Math.abs(await v.evaluate(n=>n.currentTime)-2.5)<.15);
    await v.evaluate(n=>n.play());await p.waitForFunction(()=>document.querySelector('.moment-video').currentTime>3.2);
    await p.waitForFunction(()=>document.querySelector('.moment-video').ended,{},{timeout:10000});await active(p);
    await p.waitForTimeout(3100);assert(await v.evaluate(n=>n.ended&&n.paused));
    await v.evaluate(n=>n.play());await p.waitForFunction(()=>document.querySelector('.moment-video').currentTime>.5&&!document.querySelector('.moment-video').paused);
    await b(p,'关闭').click();
  } finally {await p.evaluate(()=>{const old=window.__rVFC;if(old)HTMLVideoElement.prototype.requestVideoFrameCallback=old;else delete HTMLVideoElement.prototype.requestVideoFrameCallback;delete window.__rVFC;});}
  // Silent WebKit freeze: play resolves, paused=false, readyState=4, but time
  // stays zero with no waiting/stalled/error. One restart can recover.
  await installFreeze(p,'recover');
  try {
    await openMotion();await p.waitForFunction(()=>window.__storyFreeze.state.calls===1);
    await progression(p,1.2);assert.equal(await calls(p),2);
    assert.equal(await p.locator('.moment-play-error:visible').count(),0);
    await b(p,'关闭').click();
  } finally {await restore(p);}
  // If the native pipeline remains frozen, stop after exactly one automatic
  // recovery and expose an honest retry. A fresh instance must really move.
  await installFreeze(p,'permanent');let old;
  try {
    await openMotion();await p.waitForFunction(()=>window.__storyFreeze.state.calls===1);old=await media(p).elementHandle();
    await b(p,'重试播放视频').waitFor({timeout:10000});
    assert.equal(await calls(p),2);assert(await p.getByText('视频播放停滞',{exact:true}).isVisible());
    assert(await p.locator('.moment-poster').isVisible());assert(await old.evaluate(n=>n.muted&&!n.hasAttribute('src')));
    // A stale native event may be queued after detaching the broken source.
    await old.evaluate(n=>{n.dispatchEvent(new Event('play'));n.dispatchEvent(new Event('playing'));});
    assert(await b(p,'重试播放视频').isVisible());assert(await p.locator('.moment-poster').isVisible());
    await p.waitForTimeout(600);assert.equal(await calls(p),2);
  } finally {await restore(p);}
  await b(p,'重试播放视频').click();await progression(p,1.0);
  assert(await old.evaluate(n=>!n.isConnected));await old.dispose();await active(p);
  await b(p,'关闭').click();
  // User manual pause/seek/background suppress the recovery watchdog.
  await installFreeze(p,'permanent');
  try {
    await openMotion();await p.waitForFunction(()=>window.__storyFreeze.state.calls===1);
    await media(p).evaluate(n=>n.pause());await p.waitForTimeout(3300);
    assert.equal(await calls(p),1);assert.equal(await p.locator('.moment-play-error:visible').count(),0);
    await media(p).evaluate(n=>n.play());
    await p.evaluate(()=>{window.__storyFreeze.state.seek=true;document.querySelector('.moment-video').dispatchEvent(new Event('seeking'));});
    await p.waitForTimeout(3300);assert.equal(await calls(p),2);
    await p.evaluate(()=>{window.__storyFreeze.state.seek=false;document.querySelector('.moment-video').dispatchEvent(new Event('seeked'));window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));});
    await p.waitForTimeout(3300);assert.equal(await calls(p),2);
    assert(await media(p).evaluate(n=>n.paused&&n.muted));
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await b(p,'关闭').click();await p.waitForTimeout(3300);assert.equal(await calls(p),2);
  } finally {await restore(p);}
  // Initial buffering is distinct from a clock freeze: an unresolved play
  // with no decoded frame gets a manual retry, never an automatic restart.
  await installFreeze(p,'buffer');let pending;
  try {
    await openMotion();await p.waitForFunction(()=>window.__storyFreeze.state.calls===1);
    pending=await media(p).elementHandle();
    await b(p,'重试播放视频').waitFor({timeout:10000});
    assert.equal(await calls(p),1);assert(await p.getByText('视频加载未完成',{exact:true}).isVisible());
    assert(await p.locator('.moment-poster').isVisible());
    await b(p,'关闭').click();
    await p.evaluate(()=>window.__storyFreeze.state.resolve());
    await p.waitForTimeout(400);
    assert(await pending.evaluate(n=>n.paused&&n.muted&&!n.hasAttribute('src')&&!n.isConnected));
    await pending.dispose();
  } finally {await restore(p);}
  console.log('Story playback clock: actual progression, native pause/seek/end/replay, one bounded stall recovery, fresh retry, hidden/close cancellation');
}
