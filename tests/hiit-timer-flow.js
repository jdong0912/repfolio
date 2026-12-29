import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pack } from '../app/archive.js';
import { empty } from '../app/model.js';
import { hiitSessionKey } from '../app/hiit-timer-model.js';
import { testDevice } from './test-device.js';
import {railstrikeReference} from './hiit-railstrike-reference.js';
import {selectWorkoutDate} from './workout-calendar-flow.js';

const first = {
  id:'timer-fixed',name:'Classic 4X3',stage_rest_s:5,cycles:2,cycle_rest_s:7,
  stages:[
    {id:'stage-a',on_s:4,off_s:2,exercises:[
      {id:'r1',exercise_id:'hiit-rower',name:'划船机'},
      {id:'r2',exercise_id:'hiit-rower',name:'划船机'},
    ]},
    {id:'stage-b',on_s:3,off_s:0,exercises:[{id:'s1',exercise_id:'hiit-ski-erg',name:'滑雪机'}]},
  ],
};
const long = '单臂高举负重弓步走与转体稳定训练（Left / Right Alternating）';
const second = {
  id:'timer-manual',name:'Long WOD Title 需要保留的完整训练名称示例',stage_rest_s:0,cycles:null,cycle_rest_s:null,
  stages:[{id:'stage-one',on_s:2,off_s:0,exercises:[
    {id:'deleted-instance',exercise_id:'deleted-exercise',name:long},
    {id:'photo-instance',exercise_id:'custom-exercise',name:'自定义动作'},
  ]}],
};
const box = {
  id:'timer-box',name:'Box Jump',stage_rest_s:0,cycles:1,cycle_rest_s:0,
  stages:[{id:'stage-box',on_s:40,off_s:20,exercises:[
    {id:'row-before-box',exercise_id:'hiit-rower',name:'划船机'},
    {id:'box-instance',exercise_id:'hiit-box-jump',name:'Box Jump'},
  ]}],
};
// Real native Web Audio DSP against independent approved master hashes.
async function railstrikeRender(p) {
  const result=await p.evaluate(async reference=>{
    const {createHiitTimerAudio}=await import('/hiit-timer-audio.js');
    const rate=48000, lead=384;
    const out={};
    for(const [kind,{frames}] of Object.entries(reference)) {
      const native=new OfflineAudioContext(1,lead+frames+256,rate);
      // Only readiness/close adapted. All audio nodes and DSP are native.
      class OfflineAdapter extends EventTarget {
        state='running';
        destination=native.destination;
        get currentTime(){return native.currentTime;}
        createBuffer(...v){return native.createBuffer(...v);}
        createBufferSource(){return native.createBufferSource();}
        createGain(){return native.createGain();}
        close(){this.state='closed';return Promise.resolve();}
      }
      const audio=createHiitTimerAudio({navigator:{},document:{hidden:false},AudioContext:OfflineAdapter});
      if(!await audio.unlock()||!audio.emit({kind,seconds:3})) throw Error('native offline render setup failed: '+kind);
      const wave=(await native.startRendering()).getChannelData(0);
      audio.dispose();
      const pcm=new DataView(new ArrayBuffer(frames*2));
      for(let i=0;i<frames;i++) pcm.setInt16(i*2,Math.round(wave[lead+i]*32768),true);
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pcm.buffer)),
        v=>v.toString(16).padStart(2,'0')).join('');
      out[kind]={digest,quiet:wave.slice(0,lead).every(v=>v===0)&&wave.slice(lead+frames).every(v=>v===0)};
    }
    return out;
  },railstrikeReference);
  for(const [kind,{sha256}] of Object.entries(railstrikeReference)) {
    assert.equal(result[kind].digest,sha256,'native PCM vs audition: '+kind);
    assert.equal(result[kind].quiet,true,'native schedule bounds: '+kind);
  }
}
const collisionLengths=[1,2,3,4,5,6,7,8,10,20,40];
const collisions={
  id:'timer-collision',name:'Cue collision checks',stage_rest_s:0,cycles:1,cycle_rest_s:0,
  stages:collisionLengths.map(on_s=>({id:'cue-stage-'+on_s,on_s,off_s:0,
    exercises:[{id:'cue-exercise-'+on_s,exercise_id:'hiit-rower',name:'划船机'}]})),
};
const btn=(target,name)=>target.getByRole('button',{name,exact:true}).last();
const timer=p=>p.locator('dialog.hiit-timer[open]');
const phase = async (p,kind,name,label) => {
  const t=timer(p);
  await p.waitForFunction(k=>document.querySelector('dialog.hiit-timer[open]')?.dataset.timerPhase===k,kind);
  assert.equal(await t.locator('.timer-exercise-name').innerText(),name);
  assert.equal(await t.locator('.timer-exercise-label').innerText(),label);
  const image=t.locator('.timer-artwork img');
  assert(await image.evaluate(async im=>{await im.decode();return im.naturalWidth>0;}));
};
const layout = async p => assert(await timer(p).evaluate(d=>{
  const clock=d.querySelector('.timer-digits'),primary=d.querySelector('.timer-primary'),art=d.querySelector('.timer-artwork');
  const t=clock.getBoundingClientRect(), b=primary.getBoundingClientRect(), a=art.getBoundingClientRect();
  const name=d.querySelector('.timer-exercise-name').getBoundingClientRect();
  const image=art.querySelector('img'), i=image.getBoundingClientRect();
  const top=Number(art.style.getPropertyValue('--art-top')||0), height=Number(art.style.getPropertyValue('--art-height')||1);
  const paintedTop=i.top+i.height*top, paintedBottom=paintedTop+i.height*height;
  return d.scrollWidth<=d.clientWidth+1 && d.scrollHeight<=d.clientHeight+2 &&
    t.width>0 && t.top<a.top && parseFloat(getComputedStyle(clock).fontSize)>=100 &&
    a.width>=200 && a.height>=120 && b.height>=56 && b.bottom<=innerHeight && b.top>a.bottom && paintedTop>=name.bottom-1 && paintedBottom<=a.bottom+1;
}),'440×956 timer has no overflow or overlap and the primary target is reachable');

// Progress is core status, not explanatory copy. Keep its larger type across
// execution phases, including two-line wrapping when the available width is small.
const positionLayout=async p=>{
  const original=p.viewportSize();
  try {
    for (const width of [original.width,320]){
      if (width!==p.viewportSize().width) await p.setViewportSize({...original,width});
      assert(await timer(p).locator('.timer-position').evaluate(row=>{
        const r=row.getBoundingClientRect(), [cycle,stage]=row.children;
        const c=cycle.getBoundingClientRect(), s=stage.getBoundingClientRect();
        const within=x=>x.left>=r.left-1 && x.right<=r.right+1 && x.top>=r.top-1 && x.bottom<=r.bottom+1;
        return parseFloat(getComputedStyle(row).fontSize)>=15 && within(c) && within(s) &&
          (c.bottom<=s.top+1 || c.right<=s.left+1);
      }), 'cycle and Stage status stay readable and contained');
    }
  } finally {
    if (p.viewportSize().width!==original.width) await p.setViewportSize(original);
  }
};

const countdownVisual=async (p,digits,red,beat=false)=>{
  const clock=timer(p).locator('.timer-digits');
  assert.equal(await clock.innerText(),digits);
  const v=await clock.evaluate(n=>{
    const style=getComputedStyle(n);
    return {red:style.color==='rgb(197, 31, 54)',beat:n.dataset.countdownPulse,
      animation:style.animationName,iterations:style.animationIterationCount,duration:style.animationDuration};
  });
  assert.equal(v.red,red,'only final finite countdown digits are red');
  assert.equal(Boolean(v.beat),beat,'one beat on each new active second');
  if (beat) {
    assert.match(v.animation,/^timer-countdown-beat-[ab]$/);
    assert.equal(v.iterations,'1');
    assert.equal(v.duration,'0.26s');
  } else assert.equal(v.animation,'none');
  return v.beat;
};

export async function hiitTimerFlow({browser,options,open,openBackup,exportBackup,pick,saved,catalogRevision, capture=undefined, viewport={width:440,height:956}}) {
  const context=await testDevice(browser,{...options,viewport});
  // Controlled success and explicit failure allow both warning and ordinary
  // foreground layouts to be exercised consistently in headless browsers.
  await context.addInitScript(()=>{
    Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{
      const lease=new EventTarget();lease.released=false;
      lease.release=async()=>{lease.released=true;lease.dispatchEvent(new Event('release'));};
      return lease;
    }}});
  });
  const p=await open(context);
  const data={...empty(),hiit_wods:[first,second,box,collisions],
    hiit_exercise_preset_revision:2,hiit_exercises:[
      {id:'hiit-rower',name:'划船机',icon_key:'rower',image:null},
      {id:'hiit-ski-erg',name:'滑雪机',icon_key:'ski-erg',image:null},
      {id:'hiit-box-jump',name:'Box Jump',icon_key:'box-jump',image:null},
      {id:'custom-exercise',name:'自定义动作',icon_key:'default',image:'media/hiit-synthetic.jpg'},
    ],gyms:[{id:'g',name:'测试馆',city:'北京'}]};
  const mediaBytes=await readFile('tests/capacity-preview.jpg');
  const file=await pack({data,media:new Map([['media/hiit-synthetic.jpg',new Blob([mediaBytes],{type:'image/jpeg'})]])});
  try {
    await openBackup(p);await pick(p,Buffer.from(await file.arrayBuffer()));
    await btn(p,'确认导入').tap();await saved(p);
    await railstrikeRender(p);
    await btn(p.locator('nav'),'HIIT').tap();
    await btn(p.getByRole('group',{name:'HIIT 内容'}),'WOD').tap();
    const revision=await catalogRevision(p);
    const launch=async id=>{await p.locator('[data-wod-start="'+id+'"]').tap();await timer(p).waitFor();};
    await launch(first.id);
    await countdownVisual(p,'0:04',false);
    assert.equal(await timer(p).locator('.timer-exercise-name').innerText(),'划船机');
    await layout(p);await positionLayout(p);await capture?.(p,'ready');
    await btn(timer(p),'提示音与试听').tap();
    await btn(p.locator('dialog[open]').last(),'试听提示音').tap();
    assert(await p.getByText('静音模式可能听不到提示音',{exact:false}).isVisible());
    await p.locator('dialog[open]').last().getByRole('slider',{name:'提示音音量'}).fill('25');
    await btn(p.locator('dialog[open]').last(),'已开启').tap();
    await btn(p.locator('dialog[open]').last(),'完成').tap();
    assert(await timer(p).locator('.timer-sound-button.is-muted').isVisible());
    // Freeze Playwright's clock while advancing actual timer callbacks, not its
    // DOM/model state. This keeps the test short and deterministic in both engines.
    await p.clock.install({time:new Date()});
    await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+10000));
    const startedOn=await p.evaluate(()=>{
      const d=new Date();
      return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    });
    await btn(timer(p),'开始训练').tap();
    const prepareBeat=await countdownVisual(p,'0:03',true,true);
    await p.clock.runFor(375);
    assert.equal(await countdownVisual(p,'0:03',true,true),prepareBeat,'125ms renders do not replay a pulse');
    await p.clock.runFor(625);
    assert.notEqual(await countdownVisual(p,'0:02',true,true),prepareBeat);
    await p.clock.runFor(1000);
    await countdownVisual(p,'0:01',true,true);
    await p.clock.runFor(1000);
    await phase(p,'work','划船机','当前动作');
    await countdownVisual(p,'0:04',false);
    assert.equal(await timer(p).locator('.timer-phase').innerText().then(s=>s.trim()),'ON');
    assert.equal(await timer(p).locator('.timer-phase-detail').isVisible(),false);
    assert.equal(await timer(p).locator('.timer-notice').isVisible(),false,'healthy foreground run has no routine footer');
    await layout(p);await positionLayout(p);await capture?.(p,'on');
    assert.equal(await catalogRevision(p),revision,'start and execution are temporary, not training records');
    await p.clock.runFor(1000);
    await countdownVisual(p,'0:03',true,true);
    await p.clock.runFor(1000);
    await countdownVisual(p,'0:02',true,true);
    await p.clock.runFor(1000);
    const finalWorkBeat=await countdownVisual(p,'0:01',true,true);
    // The same countdown beat applies across system settings.
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.clock.runFor(1000);
    await phase(p,'rest','划船机','下一动作 · ON 4s');
    assert.notEqual(await countdownVisual(p,'0:02',true,true),finalWorkBeat);
    assert.equal(await timer(p).locator('.timer-phase').innerText().then(s=>s.trim()),'OFF');
    assert.equal(await timer(p).locator('.timer-next').isVisible(),false);
    assert.equal(await timer(p).getByText('休息结束即开始',{exact:true}).count(),0);
    await layout(p);await positionLayout(p);await capture?.(p,'off');
    await p.clock.runFor(1000);
    await countdownVisual(p,'0:01',true,true);
    await p.clock.runFor(1000);
    await phase(p,'work','划船机','当前动作');
    await p.emulateMedia({reducedMotion:'no-preference'});
    await countdownVisual(p,'0:04',false);
    assert.match(await timer(p).locator('.timer-stage').innerText(),/动作 2 \/ 2/);
    await p.clock.runFor(4000);
    await phase(p,'stage-rest','滑雪机','下一动作 · ON 3s');
    await layout(p);await positionLayout(p);await capture?.(p,'stage-rest');
    await p.clock.runFor(2000);
    await countdownVisual(p,'0:03',true,true);
    // End while running in fixed recovery, then return to exactly the paused
    // checkpoint. A review interval never reaches the training clock.
    await btn(timer(p),'结束').tap();
    const preReview=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('repfolio.hiit-timer.progress.v1')));
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    assert(await btn(timer(p),'返回').isVisible());
    assert.equal(await timer(p).locator('.timer-result-time').innerText(),'0:12');
    await p.clock.runFor(5000);
    await btn(timer(p),'返回').tap();
    assert.deepEqual(await p.evaluate(()=>JSON.parse(sessionStorage.getItem('repfolio.hiit-timer.progress.v1'))),preReview);
    await countdownVisual(p,'0:03',true);
    assert.equal(await timer(p).getAttribute('data-timer-state'),'paused');
    await p.clock.runFor(2000);
    await countdownVisual(p,'0:03',true);
    await btn(timer(p),'继续训练').tap();
    // Simulated lifecycle boundary: uses the app's actual pagehide handler.
    await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    assert.equal(await timer(p).getAttribute('data-timer-state'),'paused');
    const remaining=await timer(p).locator('.timer-digits').innerText();
    await countdownVisual(p,'0:03',true);
    await p.clock.runFor(12000);
    assert.equal(await timer(p).locator('.timer-digits').innerText(),remaining,'hidden elapsed must not advance the clock');
    await layout(p);await positionLayout(p);await capture?.(p,'paused');
    await p.clock.resume();
    await open(context,p); // actual app reload; current page sessionStorage remains
    await btn(p.locator('nav'),'HIIT').tap();
    assert(await p.locator('.wod-timer-resume').isVisible(),'pending session is visible immediately in WOD mode after reload');
    await btn(p,'返回计时').tap();
    assert.equal(await timer(p).getAttribute('data-timer-state'),'paused');
    assert.equal(await timer(p).locator('.timer-digits').innerText(),remaining);
    await btn(timer(p),'提示音与试听').tap();
    assert(await btn(p.locator('dialog[open]').last(),'已关闭').isVisible());
    assert.equal(await p.locator('dialog[open]').last().getByRole('slider',{name:'提示音音量'}).inputValue(),'25');
    await btn(p.locator('dialog[open]').last(),'完成').tap();
    assert.equal(await catalogRevision(p),revision,'reload recovery does not save training');
    // Reinstall/pause the time controller for deterministic continued ticks.
    await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+10000));
    await btn(timer(p),'继续训练').tap();
    await countdownVisual(p,'0:03',true);
    await p.clock.runFor(3000);
    await phase(p,'work','滑雪机','当前动作');
    await countdownVisual(p,'0:03',true,true);
    await p.clock.runFor(3000);
    await phase(p,'cycle-rest','划船机','下一动作 · ON 4s');
    await layout(p);await positionLayout(p);await capture?.(p,'cycle-rest');
    await countdownVisual(p,'0:07',false);
    await p.clock.runFor(4000);
    await countdownVisual(p,'0:03',true,true);
    await p.clock.runFor(21000);
    await p.waitForFunction(()=>document.querySelector('dialog.hiit-timer[open]')?.dataset.timerState==='finished');
    assert.equal(await timer(p).locator('.timer-result-time').innerText(),'0:43');
    assert.equal(await btn(timer(p),'返回').count(),0,'natural completion has no return-to-countdown action');
    assert.equal(await btn(timer(p),'关闭').count(),0,'bottom discard is the only destructive path');
    await timer(p).evaluate(d=>d.dispatchEvent(new Event('cancel',{cancelable:true})));
    assert.equal(await timer(p).getAttribute('data-timer-state'),'finished');

    assert.deepEqual(await timer(p).locator('.timer-result-counts dd').allTextContents(),['2','6']);
    assert.equal(await catalogRevision(p),revision,'completion is not implicit save');
    assert.equal(await timer(p).getByText('将保存到训练记录 · HIIT',{exact:true}).count(),0);
    await capture?.(p,'finished');
    await p.clock.resume();
    await timer(p).getByLabel('健身房（可选）',{exact:true}).selectOption('g');
    assert(await timer(p).locator('.hiit-heart-rate input').evaluateAll(nodes=>nodes.length===7 && nodes.every(n=>{
      const r=n.getBoundingClientRect();return r.width>=44 && r.height>=44;
    })));
    assert(await timer(p).locator('.timer-result-fields').evaluate(n=>{
      const gym=n.querySelector('.hiit-section-caption'),heart=n.querySelector('legend');
      const type=e=>{const s=getComputedStyle(e);return [s.fontSize,s.fontWeight,s.color].join(':');};
      return type(gym)===type(heart) && type(gym.querySelector('small'))===type(heart.querySelector('small'));
    }), 'the optional field captions have one visual hierarchy');
    assert(await timer(p).locator('.hiit-heart-rate input').evaluateAll(nodes=>nodes.every(n=>{
      const placeholder=n.placeholder;
      n.focus();const empty=n.value==='' && document.activeElement===n;
      n.blur();return empty && n.value==='' && n.placeholder===placeholder;
    })));
    const heartRate=timer(p).getByLabel('平均心率（可选）',{exact:true});
    await heartRate.fill('301');
    await btn(timer(p),'保存训练记录').tap();
    assert(await heartRate.evaluate(n=>!n.validity.valid && n.validationMessage.includes('平均心率') && !n.closest('.body').inert),
      'invalid optional heart rate is reported while the field is interactive');
    assert.equal(await catalogRevision(p),revision);
    await heartRate.fill('153');
    const zone4Seconds=timer(p).getByLabel('Zone 4 时长（秒）',{exact:true});
    await zone4Seconds.fill('60');await btn(timer(p),'保存训练记录').tap();
    assert(await zone4Seconds.evaluate(n=>!n.validity.valid && n.validationMessage.includes('Zone 4') && !n.closest('.body').inert));
    assert.equal(await catalogRevision(p),revision);
    await zone4Seconds.fill('23');
    await timer(p).getByLabel('Zone 5 时长（分钟）',{exact:true}).fill('0');
    await capture?.(p,'result-metrics');
    await timer(p).evaluate(d=>{d.style.paddingBlockStart='60px';d.style.paddingBlockEnd='34px';});
    const saveRect=await btn(timer(p),'保存训练记录').boundingBox();
    assert(saveRect.y+saveRect.height<=viewport.height && saveRect.height>=56);
    await capture?.(p,'result-safe-area');
    await timer(p).evaluate(d=>{d.style.removeProperty('padding-block-start');d.style.removeProperty('padding-block-end');});
    assert(await heartRate.evaluate(n=>n.validity.valid && !n.validationMessage),'correcting input clears its validation error');
    await btn(timer(p),'保存训练记录').tap();await saved(p);
    assert.equal(await p.locator('.wod-timer-resume').isVisible(),false);
    // Explicitly ended indefinite recovery: upcoming work uses missing-ref
    // name snapshot and generic fallback, then a real stored personal photo.
    await launch(second.id);
    await countdownVisual(p,'0:02',false);
    assert(await timer(p).locator('.timer-sound-button.is-muted').isVisible(),'muting survives the next WOD run');
    assert.equal(await timer(p).locator('.timer-exercise-name').innerText(),long);
    assert.equal(await timer(p).locator('.timer-artwork img').getAttribute('src'),'/icon-hiit.svg');
    await layout(p);await capture?.(p,'long-missing');
    await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+10000));
    await btn(timer(p),'开始训练').tap();
    await p.clock.runFor(5000);
    await phase(p,'work','自定义动作','当前动作');
    await countdownVisual(p,'0:02',true,true);
    assert.match(await timer(p).locator('.timer-artwork img').getAttribute('src'),/^blob:/);
    assert(await timer(p).locator('.timer-artwork img').evaluate(n=>n.naturalWidth>n.naturalHeight &&
      getComputedStyle(n).objectFit==='contain' && !n.parentElement.style.getPropertyValue('--art-top')),
      'non-square personal photo is never optically shifted/cropped');
    await layout(p);await capture?.(p,'photo');
    await p.clock.runFor(2000);
    await phase(p,'manual-rest',long,'下一动作 · ON 2s');
    assert.equal(await timer(p).locator('.timer-digits').innerText(),'0:00');
    await p.clock.runFor(3000);
    await countdownVisual(p,'0:03',false);
    await p.clock.runFor(1200);
    await countdownVisual(p,'0:04',false);
    assert(await btn(timer(p),'开始下一循环').isVisible());await layout(p);await capture?.(p,'manual-rest');
    await btn(timer(p),'结束').tap();
    assert.equal(await timer(p).getAttribute('data-timer-state'),'paused');
    await p.clock.runFor(10000);
    await btn(p.locator('dialog[open]').last(),'取消').tap();
    assert.equal(await timer(p).getAttribute('data-timer-state'),'paused','cancelled end confirmation remains paused');
    // Indefinite recovery returns to elapsed-up paused state too. Keep even
    // unfinished form values when revisiting the result within this timer.
    await btn(timer(p),'结束').tap();
    const manualReview=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('repfolio.hiit-timer.progress.v1')));
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    await timer(p).getByLabel('健身房（可选）',{exact:true}).selectOption('g');
    await timer(p).getByLabel('平均心率（可选）',{exact:true}).fill('148');
    await timer(p).locator('[name=zone5_s_minutes]').fill('0');
    await p.clock.runFor(10000);
    await btn(timer(p),'返回').tap();
    assert.equal(await timer(p).getAttribute('data-timer-phase'),'manual-rest');
    assert.deepEqual(await p.evaluate(()=>JSON.parse(sessionStorage.getItem('repfolio.hiit-timer.progress.v1'))),manualReview);
    await countdownVisual(p,'0:04',false);
    await btn(timer(p),'结束').tap();
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    assert.equal(await timer(p).getByLabel('健身房（可选）',{exact:true}).inputValue(),'g');
    assert.equal(await timer(p).getByLabel('平均心率（可选）',{exact:true}).inputValue(),'148');
    assert.equal(await timer(p).locator('[name=zone5_s_minutes]').inputValue(),'0');
    await btn(timer(p),'返回').tap();
    await btn(timer(p),'继续训练').tap();
    await btn(timer(p),'开始下一循环').tap();
    await phase(p,'work',long,'当前动作');
    await btn(timer(p),'结束').tap();
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    assert.equal(await timer(p).locator('.timer-result-title').innerText(),'本次训练已结束');
    assert.deepEqual(await timer(p).locator('.timer-result-counts dd').allTextContents(),['1','2']);
    await capture?.(p,'early-end');
    const savedRevision=await catalogRevision(p);
    await p.clock.resume();
    await btn(timer(p),'不保存').tap();
    await btn(p.locator('dialog[open]').last(),'不保存').tap();await saved(p);
    assert.equal(await catalogRevision(p),savedRevision,'discard never creates another cardio entry');
    // Tall bundled master (painted nearly to the bottom of its 1000² canvas).
    // Audio denied intentionally, foreground/visibility behavior is unchanged.
    await p.evaluate(()=>{
      Object.defineProperty(window,'AudioContext',{configurable:true,value:class {constructor(){throw Error('denied');}}});
      Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{throw Error('denied');}}});
    });
    await launch(box.id);
    await btn(timer(p),'提示音与试听').tap();
    await btn(p.locator('dialog[open]').last(),'已关闭').tap();
    await btn(p.locator('dialog[open]').last(),'完成').tap();
    await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+10000));
    await btn(timer(p),'开始训练').tap();
    await capture?.(p,'preparing');
    await p.clock.runFor(43000);
    await phase(p,'rest','Box Jump','下一动作 · ON 40s');
    assert(await timer(p).getByText('提示音未就绪，仅视觉提示',{exact:false}).isVisible());
    assert(await timer(p).getByText('无法自动保持亮屏，请勿锁屏',{exact:false}).isVisible());
    await layout(p);await capture?.(p,'box-dual-warning');
    await timer(p).evaluate(d=>{d.style.paddingBlockStart='60px';d.style.paddingBlockEnd='34px';});
    await layout(p);await capture?.(p,'box-safe-area');
    await timer(p).evaluate(d=>{d.style.removeProperty('padding-block-start');d.style.removeProperty('padding-block-end');});
    await btn(timer(p),'结束').tap();await capture?.(p,'end-confirm');
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    await p.clock.resume();
    await btn(timer(p),'不保存').tap();await btn(p.locator('dialog[open]').last(),'不保存').tap();await saved(p);
    assert.equal(await catalogRevision(p),savedRevision);
    // Simulate the iOS failure where resume is slow or never settles. The
    // actual controller and audio receiver are used; only the platform APIs
    // are replaced. No playback or clock state is directly changed.
    await p.evaluate(()=>{
      const contexts=[];
      class AudioContextProbe extends EventTarget {
        state='suspended'; destination={}; resumeCalls=0; closed=0; tones=0;
        constructor(){super();contexts.push(this);}
        get currentTime(){return this.stalledAt ?? performance.now()/1000;}
        change(next){this.state=next;this.dispatchEvent(new Event('statechange'));}
        resume(){
          ++this.resumeCalls;
          return new Promise(resolve=>{this.release=()=>{this.change('running');resolve();};});
        }
        close(){this.closed++;this.change('closed');return Promise.resolve();}
        createBuffer(channels,length,sampleRate){
          const data=new Float32Array(length);
          return {length,duration:length/sampleRate,sampleRate,getChannelData:()=>data};
        }
        createBufferSource(){
          const ctx=this;
          return {
            connect(){},disconnect(){clearTimeout(this.timer);},
            start(){ctx.tones++;},
            stop(at){
              clearTimeout(this.timer);
              if (at!==undefined && ctx.stalledAt===undefined) this.timer=setTimeout(()=>this.onended?.(),Math.max(0,(at-ctx.currentTime)*1000));
            }};
        }
        createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}
      }
      Object.defineProperty(window,'AudioContext',{configurable:true,value:AudioContextProbe});
      window.timerAudioProbe={
        release(){contexts.at(-1).release();},
        suspend(){contexts.at(-1).change('suspended');},
        stall(){const ctx=contexts.at(-1);ctx.stalledAt=ctx.currentTime;},
        counts(){return contexts.map(c=>({resume:c.resumeCalls,closed:c.closed,tones:c.tones}));}
      };
    });
    await launch(box.id);
    await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+10000));
    await btn(timer(p),'开始训练').tap();
    await p.clock.runFor(3000);
    await phase(p,'work','划船机','当前动作');
    assert(await timer(p).getByText('提示音启动超时，可暂停后试听重试',{exact:false}).isVisible());
    await p.evaluate(()=>timerAudioProbe.release());
    await p.clock.runFor(125);
    assert.equal(await timer(p).getByText('提示音未就绪，仅视觉提示',{exact:false}).count(),0);
    assert.deepEqual(await p.evaluate(()=>timerAudioProbe.counts()),[{resume:1,closed:0,tones:0}],
      'late activation must not replay READY or ON cues');
    await p.clock.runFor(20000);
    assert.equal(await p.evaluate(()=>timerAudioProbe.counts()[0].tones),1,'future halfway cue plays after late activation');
    await btn(timer(p),'暂停').tap();
    await btn(timer(p),'提示音与试听').tap();
    const soundSheet=p.locator('dialog[open]').last();
    await p.evaluate(()=>timerAudioProbe.suspend());
    await btn(soundSheet,'试听提示音').tap();
    await p.clock.runFor(500); // exceeds live cue freshness guard
    await p.evaluate(()=>timerAudioProbe.release());
    await p.clock.runFor(300);
    assert(await soundSheet.getByText('试听已完成，请确认是否听到',{exact:false}).isVisible(),
      'an explicit audition survives activation longer than 300ms');
    await p.evaluate(()=>timerAudioProbe.suspend());
    await btn(soundSheet,'试听提示音').tap();
    await p.clock.runFor(1500);
    assert(await soundSheet.getByText('提示音启动超时，再点试听可重试',{exact:true}).isVisible());
    assert.equal(await p.evaluate(()=>timerAudioProbe.counts().length),1);
    await btn(soundSheet,'试听提示音').tap();
    assert.deepEqual(await p.evaluate(()=>timerAudioProbe.counts().map(c=>c.closed)),[1,0],
      'fresh retry closes only the old stalled audio context');
    await p.evaluate(()=>timerAudioProbe.release());
    await p.clock.runFor(300);
    assert(await soundSheet.getByText('试听已完成，请确认是否听到',{exact:false}).isVisible());
    await btn(soundSheet,'完成').tap();
    await btn(timer(p),'结束').tap();
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    await p.clock.resume();
    await btn(timer(p),'不保存').tap();await btn(p.locator('dialog[open]').last(),'不保存').tap();await saved(p);
    await p.waitForFunction(()=>timerAudioProbe.counts().every(c=>c.closed===1));
    assert.deepEqual(await p.evaluate(()=>timerAudioProbe.counts().map(c=>c.closed)),[1,1]);
    assert.equal(await catalogRevision(p),savedRevision,'audio retries never save timer or catalog data');

    // A normal start (no audition and no background transition) when the native
    // context reports running but its first countdown node never completes.
    await launch(box.id);
    await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+10000));
    await btn(timer(p),'开始训练').tap();
    await p.evaluate(()=>{timerAudioProbe.stall(); timerAudioProbe.release();});
    await p.clock.runFor(900);
    assert(await timer(p).getByText('提示音未完成播放，可暂停后试听重试',{exact:false}).isVisible());
    await p.clock.runFor(2200);
    await phase(p,'work','划船机','当前动作');
    assert.equal(await p.evaluate(()=>timerAudioProbe.counts().at(-1).tones),1,'no stale or subsequent tones while stalled');
    await btn(timer(p),'暂停').tap();
    await btn(timer(p),'提示音与试听').tap();
    const retrySheet=p.locator('dialog[open]').last();
    await btn(retrySheet,'试听提示音').tap();
    await p.evaluate(()=>timerAudioProbe.release());
    await p.clock.runFor(300);
    assert(await retrySheet.getByText('试听已完成，请确认是否听到',{exact:false}).isVisible());
    await btn(retrySheet,'完成').tap();
    await btn(timer(p),'结束').tap(); await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    await p.clock.resume();
    await btn(timer(p),'不保存').tap(); await btn(p.locator('dialog[open]').last(),'不保存').tap(); await saved(p);
    assert.equal(await catalogRevision(p),savedRevision,'live watchdog does not modify history');

    // Real WOD/start/tick path at short and normal ON lengths. Trace native
    // output scheduling against Playwright's foreground virtual clock.
    await p.evaluate(()=>{
      const records=[];
      class CueTraceContext extends EventTarget {
        state='running'; destination={};
        get currentTime(){return performance.now()/1000;}
        createBuffer(channels,length,sampleRate){
          const data=new Float32Array(length);
          return {length,duration:length/sampleRate,getChannelData:()=>data};
        }
        createBufferSource(){
          const ctx=this;
          return {connect(){},disconnect(){clearTimeout(this.timer);},
            start(at){this.row={frames:this.buffer.length,at,finished:false,cancelled:false};records.push(this.row);},
            stop(at){
              clearTimeout(this.timer);
              if(at===undefined){if(!this.row.finished)this.row.cancelled=true;return;}
              this.timer=setTimeout(()=>{this.row.finished=true;this.onended?.();},Math.max(0,(at-ctx.currentTime)*1000));
            }};
        }
        createGain(){return {gain:{setValueAtTime(){}},connect(){},disconnect(){}};}
        close(){this.state='closed';return Promise.resolve();}
      }
      Object.defineProperty(window,'AudioContext',{configurable:true,value:CueTraceContext});
      window.cueTrace=records;
    });
    await launch(collisions.id);
    await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+10000));
    await btn(timer(p),'开始训练').tap();
    await p.clock.runFor(3000);
    await phase(p,'work','划船机','当前动作');
    for(const len of collisionLengths){
      await p.clock.runFor(len*1000);
      if(len!==40) assert.equal(await timer(p).getAttribute('data-timer-phase'),'work');
    }
    await timer(p).locator('.timer-result-title').waitFor();
    assert.deepEqual(await timer(p).locator('.timer-result-counts dd').allTextContents(),['1',String(collisionLengths.length)]);
    await p.clock.runFor(750); // final 567ms cue settles after natural finish
    const traces=await p.evaluate(()=>cueTrace);
    const work=traces.filter(x=>x.frames===railstrikeReference.work.frames);
    const halves=traces.filter(x=>x.frames===railstrikeReference.halfway.frames);
    const finish=traces.filter(x=>x.frames===railstrikeReference.complete.frames);
    assert.equal(work.length,collisionLengths.length);
    assert.equal(halves.length,collisionLengths.length);
    assert.equal(finish.length,1);
    assert.equal(finish[0].finished,true);
    let at=work[0].at;
    for(let i=0;i<collisionLengths.length;i++){
      const len=collisionLengths[i];
      assert.ok(Math.abs(work[i].at-at)<.126,'ON boundary drift');
      assert.ok(Math.abs(halves[i].at-(at+len/2))<.126,'midpoint crossing');
      assert.equal(halves[i].finished,len!==1,'full seven-hit volley whenever interval permits');
      assert.equal(halves[i].cancelled,len===1);
      at+=len;
    }
    assert.ok(Math.abs(finish[0].at-at)<.126,'final boundary never waits for audio');
    await p.clock.resume();
    await btn(timer(p),'不保存').tap();await btn(p.locator('dialog[open]').last(),'不保存').tap();await saved(p);
    assert.equal(await catalogRevision(p),savedRevision);

    // Explicit preview shows the actual native exception only after a failure;
    // distinguishing constructor vs rejected resume must not affect data or sound policy.
    await p.evaluate(()=>{Object.defineProperty(window,'AudioContext',{configurable:true,value:class {
      constructor(){throw new DOMException('Document is not fully active','InvalidStateError');}
    }});});
    await launch(box.id);
    await btn(timer(p),'提示音与试听').tap();
    const diagnosticSheet=p.locator('dialog[open]').last();
    const detail=diagnosticSheet.locator('.timer-audio-diagnostic');
    assert(!await detail.isVisible(),'no technical information on a normal sound sheet');
    await btn(diagnosticSheet,'试听提示音').tap();
    assert(await diagnosticSheet.getByText('提示音启动失败，请重试',{exact:true}).isVisible());
    assert(await detail.isVisible());
    assert.match(await detail.innerText(),/construct · InvalidStateError/);
    assert.match(await detail.innerText(),/Document is not fully active/);
    await btn(diagnosticSheet,'完成').tap();
    await btn(timer(p),'取消').tap();
    assert.equal(await catalogRevision(p),savedRevision);

    await p.evaluate(()=>{Object.defineProperty(window,'AudioContext',{configurable:true,value:class extends EventTarget {
      state='suspended'; resume(){return Promise.reject(new DOMException('AudioDestinationNode is not initialized','InvalidStateError'));}
      close(){this.state='closed';return Promise.resolve();}
    }});});
    await launch(box.id);
    await btn(timer(p),'提示音与试听').tap();
    const rejectedSheet=p.locator('dialog[open]').last();
    await btn(rejectedSheet,'试听提示音').tap();
    assert.match(await rejectedSheet.locator('.timer-audio-diagnostic').innerText(),/resume-reject · InvalidStateError/);
    assert.match(await rejectedSheet.locator('.timer-audio-diagnostic').innerText(),/AudioDestinationNode is not initialized/);
    assert.match(await rejectedSheet.locator('.timer-audio-diagnostic').innerText(),/Context: suspended/);
    const fit=await rejectedSheet.locator('.timer-audio-diagnostic').evaluate(n=>n.scrollWidth<=n.clientWidth+1);
    assert(fit,'long technical details must wrap inside the mobile sheet');
    await btn(rejectedSheet,'已开启').tap();
    assert(!await rejectedSheet.locator('.timer-audio-diagnostic').isVisible(),'turning off clears old diagnostics');
    // Restore preference in the sheet, but do not retry a failed preview automatically.
    await btn(rejectedSheet,'已关闭').tap();
    assert(!await rejectedSheet.locator('.timer-audio-diagnostic').isVisible());
    await btn(rejectedSheet,'完成').tap();
    await btn(timer(p),'取消').tap();
    assert.equal(await catalogRevision(p),savedRevision);

    // Same installed-window A/B/C comparison appears only after explicit failed preview.
    // Simulate WebKit rejecting ambient start; the default oscillator succeeds.
    // Media is real HTMLAudioElement playing the app's generated Blob WAV.
    await p.evaluate(()=>{
      class Session extends EventTarget {type='auto';state='inactive';}
      const session=new Session();
      Object.defineProperty(navigator,'audioSession',{configurable:true,value:session});
      const calls=[];
      let stalled=false;
      class ProbeContext extends EventTarget {
        state='suspended'; destination={};
        constructor(){super();this.index=calls.push({kind:'context',type:session.type,closed:false})-1;}
        get currentTime(){return performance.now()/1000;}
        resume(){ calls[this.index].gesture=navigator.userActivation?.isActive ?? true;
          if(stalled)return new Promise(()=>{});
          if(session.type==='ambient')return Promise.reject(new DOMException('Failed to start the audio device','InvalidStateError'));
          this.state='running';this.dispatchEvent(new Event('statechange'));return Promise.resolve();}
        close(){this.state='closed';calls[this.index].closed=true;return Promise.resolve();}
        createOscillator(){return {
          frequency:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},
          start(){},stop(when){clearTimeout(this.timer);if(when!==undefined)this.timer=setTimeout(()=>this.onended?.(),195);},
          disconnect(){clearTimeout(this.timer);}
        };}
        createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}
      }
      Object.defineProperty(window,'AudioContext',{configurable:true,value:ProbeContext});
      const NativeAudio=window.Audio;
      Object.defineProperty(window,'Audio',{configurable:true,value:function(){
        const media=new NativeAudio();
        const idx=calls.push({kind:'media',type:session.type,released:false})-1;
        const play=media.play.bind(media),load=media.load.bind(media);
        media.play=()=>{calls[idx].gesture=navigator.userActivation?.isActive ?? true;calls[idx].src=media.src.startsWith('blob:');return play();};
        media.load=()=>{calls[idx].released=!media.getAttribute('src');return load();};
        return media;
      }});
      window.compareProbe={calls,session,stall(){stalled=true;}};
    });
    await launch(box.id);
    await btn(timer(p),'提示音与试听').tap();
    const compareSheet=p.locator('dialog[open]').last();
    const comparePanel=compareSheet.locator('.timer-audio-compare');
    assert(!await comparePanel.isVisible());
    await btn(compareSheet,'试听提示音').tap();
    await comparePanel.waitFor();
    assert.match(await compareSheet.locator('.timer-audio-diagnostic').innerText(),/Failed to start the audio device/);
    assert.deepEqual(await p.evaluate(()=>compareProbe.calls.map(c=>c.type)),['ambient']);
    const rows=comparePanel.locator('.timer-audio-compare-row');
    await btn(comparePanel,'A · Web Audio（系统默认）').tap();
    await rows.nth(0).getByText('已完成声音处理',{exact:false}).waitFor();
    await btn(rows.nth(0),'A · Web Audio（系统默认） · 听到').tap();
    assert.match(await rows.nth(0).locator('.timer-audio-compare-result').innerText(),/听到/);
    await btn(comparePanel,'B · Web Audio（环境混音）').tap();
    await rows.nth(1).getByText('Failed to start the audio device',{exact:false}).waitFor();
    await btn(rows.nth(1),'B · Web Audio（环境混音） · 没听到').tap();
    assert.match(await rows.nth(1).locator('.timer-audio-compare-result').innerText(),/没听到/);
    await btn(comparePanel,'C · 音频文件（环境混音）').tap();
    await rows.nth(2).getByText('已完成声音处理',{exact:false}).waitFor();
    assert.equal(await p.evaluate(()=>compareProbe.session.type),'auto','all session overrides released');
    assert.deepEqual(await p.evaluate(()=>compareProbe.calls.map(c=>c.type)),['ambient','auto','ambient','ambient']);
    assert(await p.evaluate(()=>compareProbe.calls.every(c=>c.gesture)));
    assert(await p.evaluate(()=>compareProbe.calls.filter(c=>c.kind==='context').every(c=>c.closed)));
    assert(await p.evaluate(()=>compareProbe.calls.at(-1).src&&compareProbe.calls.at(-1).released));
    await btn(rows.nth(2),'C · 音频文件（环境混音） · 听到').tap();
    assert(await rows.nth(0).locator('.timer-audio-compare-result').isVisible(),'previous independent results retained');
    assert(await comparePanel.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'comparison panel fits mobile sheet');
    await btn(compareSheet,'完成').tap();
    await btn(timer(p),'取消').tap();
    assert.equal(await catalogRevision(p),savedRevision,'comparison never writes workout/catalog data');

    // Closing the sheet during an outstanding comparison releases the
    // oscillator and policy; cannot replay when the next timer is opened.
    await launch(box.id);
    await btn(timer(p),'提示音与试听').tap();
    const closeCompareSheet=p.locator('dialog[open]').last();
    await btn(closeCompareSheet,'试听提示音').tap();
    await closeCompareSheet.locator('.timer-audio-compare').waitFor();
    await p.evaluate(()=>compareProbe.stall());
    await btn(closeCompareSheet,'B · Web Audio（环境混音）').tap();
    assert(await btn(closeCompareSheet,'试听提示音').isDisabled(),'comparison holds normal audition while active');
    await btn(closeCompareSheet,'完成').tap();
    await p.waitForFunction(()=>compareProbe.calls.at(-1).closed&&compareProbe.session.type==='auto');
    await btn(timer(p),'取消').tap();
    assert.equal(await catalogRevision(p),savedRevision);
    // Existing Training row and detail use the saved WOD snapshot, while its
    // day/calendar category and Journey statistics remain ordinary HIIT.
    await btn(p.locator('nav'),'训练').tap();
    // The virtual timer can cross midnight while later unrelated sound tests
    // run. Browse the saved start day, not whatever today has become. The
    // separate trainingWodEntryFlow still asserts automatic midnight routing.
    await selectWorkoutDate(p,startedOn);
    const row=p.locator('.workout-record').filter({hasText:'HIIT · Classic 4X3'});
    await row.waitFor();await row.tap();
    await p.locator('#records-view').getByText('Classic 4X3',{exact:true}).waitFor();
    assert.equal(await p.getByText('完整循环',{exact:true}).count(),0);
    assert.equal(await p.getByText('计时结束方式',{exact:true}).count(),0);
    assert(await p.getByText('Zone 4 时长',{exact:true}).isVisible());
    await btn(p,'‹ 训练').tap();
    const backup=await exportBackup(p);
    assert.equal(backup.snapshot.data.cardio.length,1);
    const record=backup.snapshot.data.cardio[0];
    assert.equal(record.date,startedOn);
    assert.equal(record.type,'hiit');assert.equal(record.duration_s,43);
    assert.equal(record.gym_id,'g');assert.equal(record.avg_hr_bpm,153);
    assert.equal(record.zone5_s,0);assert.equal(record.zone4_s,23);assert(!Object.hasOwn(record,'zone3_s'));
    assert.deepEqual(record[hiitSessionKey],{format:'repfolio/hiit-session@1',wod_id:first.id,wod_name:first.name,
      completed_cycles:2,completed_actions:6,ended:'complete'});
    assert.deepEqual(backup.snapshot.data.hiit_wods,[first,second,box,collisions]);
    assert.equal(createHash('sha256').update(Buffer.from(await backup.snapshot.media.get('media/hiit-synthetic.jpg').arrayBuffer())).digest('hex'),
      createHash('sha256').update(mediaBytes).digest('hex'),'timer does not duplicate, orphan, or modify media');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('repfolio.hiit-timer.progress.v1')),null);
    // Exercise the real full-backup restore into a genuinely empty device,
    // not just a parser round trip or the existing baseline restore fixtures.
    const fresh=await testDevice(browser,{...options,viewport:{width:440,height:956}});
    try {
      const restored=await open(fresh);
      await openBackup(restored);await pick(restored,backup.bytes);
      await btn(restored,'确认导入').tap();await saved(restored);
      assert.equal(await restored.evaluate(()=>localStorage.getItem('repfolio.hiit-timer.sound.v1')),null,'device sound preference is not imported from the backup');
      await btn(restored.locator('nav'),'训练').tap();
      await selectWorkoutDate(restored,startedOn);
      await restored.locator('.workout-record').filter({hasText:'HIIT · Classic 4X3'}).waitFor();
      const secondBackup=await exportBackup(restored);
      assert.deepEqual(secondBackup.snapshot.data,backup.snapshot.data);
      assert.equal(createHash('sha256').update(Buffer.from(await secondBackup.snapshot.media.get('media/hiit-synthetic.jpg').arrayBuffer())).digest('hex'),
        createHash('sha256').update(mediaBytes).digest('hex'));
    } finally { await fresh.close(); }
  } finally {
    await context.close();
  }
}


// Entry-point acceptance: choose (not start), leave the calendar untouched on
// cancellation, persist the start date across midnight, and share one draft.
export async function trainingWodEntryFlow({browser,options,open,openBackup,exportBackup,pick,saved,catalogRevision,capture}) {
  const context=await testDevice(browser,{...options,viewport:{width:440,height:956},timezoneId:'UTC'});
  const p=await open(context);
  const short={id:'entry-short',name:'Midnight WOD',stage_rest_s:0,cycles:1,cycle_rest_s:0,
    stages:[{id:'entry-stage',on_s:4,off_s:0,exercises:[{id:'entry-ex',exercise_id:'hiit-rower',name:'划船机'}]}]};
  const data={...empty(),hiit_wods:[short,first],
    cardio:[{id:'legacy-hiit',type:'hiit',date:'2028-12-27',created_at:Date.parse('2028-12-27T10:00:00Z'),duration_s:360,
      brand:'Legacy brand',avg_hr_bpm:145,zone5_s:0,zone4_s:90}]};
  try {
    await openBackup(p); const file=await pack({data,media:new Map()});
    await pick(p,Buffer.from(await file.arrayBuffer()));await btn(p,'确认导入').tap();await saved(p);
    await p.clock.install({time:new Date('2028-12-28T23:59:40Z')});
    await p.clock.pauseAt(new Date('2028-12-28T23:59:51Z'));
    if (await p.locator('#open-records').isVisible()) await btn(p.locator('nav'),'训练').tap();
    const day=date=>p.locator('.workout-day[data-date="'+date+'"]');
    await day('2028-12-27').tap();
    assert.equal(await day('2028-12-27').getAttribute('aria-pressed'),'true');
    const scroll=await p.locator('#content').evaluate(n=>n.scrollTop);
    const revision=await catalogRevision(p);
    const picker=p.locator('dialog.wod-launch-picker[open]');
    const choose=async()=>{
      await btn(p,'新建训练').tap();await btn(p,'按 WOD 训练').tap();await picker.waitFor();
    };
    await choose();
    assert.equal(await picker.locator('[data-wod-launch]').count(),2);
    await capture?.(p,'wod-picker');
    await picker.locator('[data-wod-launch="entry-short"]').tap();await timer(p).waitFor();
    assert.equal(await timer(p).getAttribute('data-timer-state'),'ready');
    await btn(timer(p),'取消').tap();await timer(p).waitFor({state:'hidden'});
    assert.equal(await day('2028-12-27').getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('#content').evaluate(n=>n.scrollTop),scroll);
    assert.equal(await catalogRevision(p),revision);
    await choose();await picker.locator('[data-wod-launch="entry-short"]').tap();await timer(p).waitFor();
    await p.clock.runFor(7000);
    await btn(timer(p),'开始训练').tap();
    await p.clock.runFor(1000);
    await btn(timer(p),'结束').tap();
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    assert(await btn(timer(p),'保存训练记录').isDisabled(),'preparation review cannot create a zero-duration record');
    assert(await btn(timer(p),'返回').isVisible());
    await p.clock.runFor(5000);
    await btn(timer(p),'返回').tap();
    await countdownVisual(p,'0:02',true);
    await btn(timer(p),'继续训练').tap();
    await p.clock.runFor(3000);
    await countdownVisual(p,'0:03',true,true);
    await btn(timer(p),'结束').tap();
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    await timer(p).locator('[name=zone5_s_minutes]').fill('0');
    await p.clock.runFor(8000);
    await btn(timer(p),'返回').tap();
    await countdownVisual(p,'0:03',true);
    await btn(timer(p),'继续训练').tap();
    await p.clock.runFor(3000);
    await p.waitForFunction(()=>document.querySelector('dialog.hiit-timer[open]')?.dataset.timerState==='finished');
    assert.equal(await timer(p).locator('[name=zone5_s_minutes]').inputValue(),'0');
    assert.equal(await timer(p).getByRole('button',{name:'返回',exact:true}).count(),0);
    assert.equal(await p.evaluate(()=>new Date().toISOString().slice(0,10)),'2028-12-29');
    await timer(p).locator('[name=zone5_s_minutes]').fill('0');
    await btn(timer(p),'保存训练记录').tap();await timer(p).waitFor({state:'hidden'});await saved(p);
    await p.waitForFunction(()=>document.querySelector('.workout-day[data-date="2028-12-28"]')?.getAttribute('aria-pressed')==='true');
    await p.locator('.workout-record').filter({hasText:'Midnight WOD'}).waitFor();
    const backup=await exportBackup(p);
    const record=backup.snapshot.data.cardio.find(r=>r.id!=='legacy-hiit');
    assert.equal(record.date,'2028-12-28');
    assert.equal(record.duration_s,4);assert.equal(record.zone5_s,0);
    assert.equal(backup.snapshot.data.cardio.length,2);
    // Edit the prior manual record; its brand isn't requested but survives.
    if (await p.locator('#open-records').isVisible()) await btn(p.locator('nav'),'训练').tap();
    await day('2028-12-27').tap();
    await p.locator('.workout-record').filter({hasText:'HIIT'}).tap();
    await btn(p,'编辑').tap();
    assert.equal(await p.locator('.hiit-heart-rate').count(),1);
    assert.equal(await p.locator('.cardio-form [name=brand]').count(),0);
    await capture?.(p,'manual-hiit');
    assert.equal(await p.locator('.cardio-form [name=zone5_s_minutes]').inputValue(),'0');
    await p.locator('.cardio-form [name=zone4_s_minutes]').fill('2');
    await p.locator('.cardio-form [name=zone4_s_seconds]').fill('');
    await btn(p,'保存').tap();await btn(p,'‹ 训练').tap();
    const updated=await exportBackup(p);
    const legacy=updated.snapshot.data.cardio.find(r=>r.id==='legacy-hiit');
    assert.equal(legacy.brand,'Legacy brand');assert.equal(legacy.zone5_s,0);assert.equal(legacy.zone4_s,120);
    // A pending run begun in the HIIT tab must be the only launch choice.
    await btn(p.locator('nav'),'HIIT').tap();
    await btn(p.getByRole('group',{name:'HIIT 内容'}),'WOD').tap();
    await p.locator('[data-wod-start="entry-short"]').tap();await timer(p).waitFor();
    await btn(timer(p),'开始训练').tap();await p.clock.runFor(4000);
    await p.reload();await p.locator('#records-view .workout-calendar').waitFor();
    await choose();
    assert.equal(await picker.locator('[data-wod-launch]').count(),0);
    await btn(picker,'返回计时').tap();await timer(p).waitFor();
    await btn(timer(p),'结束').tap();
    await btn(p.locator('dialog[open]').last(),'结束训练').tap();
    await btn(timer(p),'不保存').tap();await btn(p.locator('dialog[open]').last(),'不保存').tap();
    await timer(p).waitFor({state:'hidden'});
    await choose();assert.equal(await picker.locator('[data-wod-launch]').count(),2);
    await btn(picker,'取消').tap();
    const final=await exportBackup(p);assert.equal(final.snapshot.data.cardio.length,2);
  } finally {await context.close();}
}
