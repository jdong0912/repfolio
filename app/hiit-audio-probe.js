const modes = Object.freeze(['osc-auto', 'osc-ambient', 'media-ambient']);
const frequency0 = 780, frequency1 = 1450, seconds = .19, peak = .175;

// Matches the amplitude envelope and frequency ramp of Repfolio's original work cue.
export function syntheticWav() {
  const sr = 48000, size = Math.round(sr * seconds);
  const array = new ArrayBuffer(44 + 2 * size), v = new DataView(array);
  const str = (at, s) => { for (let i=0; i<s.length; i++) v.setUint8(at+i,s.charCodeAt(i)); };
  str(0,'RIFF'); v.setUint32(4,36+2*size,true); str(8,'WAVEfmt ');
  v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
  v.setUint32(24,sr,true); v.setUint32(28,sr*2,true); v.setUint16(32,2,true);
  v.setUint16(34,16,true); str(36,'data'); v.setUint32(40,2*size,true);
  for (let i=0; i<size; i++) {
    const t=i/sr, env=Math.min(t/.009,1,(seconds-t)/.024);
    const phase=2*Math.PI*(frequency0*t+(frequency1-frequency0)*t*t/(2*seconds));
    v.setInt16(44+i*2,Math.round(32767*peak*env*Math.sin(phase)),true);
  }
  return array;
}
const read = (get) => { try { return get(); } catch { return undefined; } };
const oneOf = (value, values, fallback = '?') => values.includes(value) ? value : fallback;

function nativeError(error) {
  if (error == null) return null;
  const name = oneOf(read(()=>error.name),[
    'Error','TypeError','RangeError','NotAllowedError','NotSupportedError','InvalidStateError',
    'AbortError','OperationError','SecurityError','QuotaExceededError','UnknownError','InvalidAccessError',
    'NetworkError','NotFoundError','NotReadableError','EncodingError','IndexSizeError'
  ],'UnknownError');
  const raw = read(()=>error.message);
  // Native exception messages can occasionally contain URLs, file paths or
  // dynamic IDs. Keep the short first line only; elide identifying tokens.
  let message = typeof raw === 'string' ? raw.split(/\r?\n/u,1)[0].slice(0,400) : '';
  message = message.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,' ')
    .replace(/\S*(?::\/\/|@|[\/\\]|=)\S*/gu,'[redacted]')
    .replace(/\b(?:[A-Fa-f0-9]{8}-(?:[A-Fa-f0-9]{4}-){3}[A-Fa-f0-9]{12}|0x[A-Fa-f0-9]+|[0-9]{9,}|[A-Za-z0-9_-]{36,})\b/gu,'[redacted]')
    .replace(/\s+/gu,' ').trim();
  if (message.length>128) message = message.slice(0,127)+'…';
  return {name,message};
}
function safeText(value) {return nativeError({message:value})?.message ?? '';}
function errorInfo(error) {return nativeError(error) ?? {name:'UnknownError',message:''};}
const types=['auto','ambient','playback','transient','transient-solo','play-and-record','none'];
const states=['active','inactive','interrupted'];
function sessionType(s) {
  return s ? oneOf(read(()=>s.type),types) : 'unsupported';
}
function sessionState(s) {
  return s ? oneOf(read(()=>s.state),states) : 'unsupported';
}
function contextState(ctx) {
  return ctx ? oneOf(read(()=>ctx.state),['suspended','running','interrupted','closed']) : 'none';
}
function bounded(promise, ms, signal) {
  return new Promise(resolve=>{
    let timer;
    const finish = value=>{
      clearTimeout(timer); signal?.removeEventListener('abort',abort); resolve(value);
    };
    const abort = ()=>finish({result:'cancelled',reason:signal.reason});
    Promise.resolve(promise).then(data=>finish({result:'ok',data}),error=>finish({result:'rejected',error}));
    if(signal?.aborted){abort();return;}
    signal?.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>finish({result:'timeout'}),ms);
  });
}
function requireResult(r, phase, result) {
  r.phase=phase;
  if (result.result==='ok') return result.data;
  r.status=result.result;
  if(result.reason) r.error={name:'Cancelled',message:safeText(result.reason)};
  if(result.result==='rejected') r.error=errorInfo(result.error);
  throw r; // local sentinel, not a browser exception
}
function add(target,type,listener,off) {
  if (!target?.addEventListener) return;
  target.addEventListener(type,listener);
  off.push(()=>target.removeEventListener(type,listener));
}
export function createAudioProbe({
  navigator:nav=globalThis.navigator,document:doc=globalThis.document,window:win=globalThis.window,
  Context=globalThis.AudioContext ?? globalThis.webkitAudioContext,Audio=globalThis.Audio,
  URL:urls=globalThis.URL, now=()=>performance.now()
}={}) {
  let active=null, closeBlocked=false, disposed=false;
  const host = nav?.standalone===true || win?.matchMedia?.('(display-mode: standalone)').matches ? 'installed' : 'browser';
  const clock = begin => Math.round(now()-begin);
  function cancel(reason='user') {
    const job=active;
    if (!job) return Promise.resolve();
    job.controller.abort(reason);
    job.stop();
    return job.idle;
  }
  async function run(mode, trusted=false, onProgress=()=>{}) {
    const r={mode,host,status:'checking',phase:'gesture',trusted,sessionBefore:'unknown',sessionDuring:'unknown'};
    if (!modes.includes(mode)) {r.status='unsupported';return r;}
    if (!trusted||doc?.hidden||disposed){r.status='blocked';return r;}
    if (active||closeBlocked){r.status='blocked';r.phase='cleanup';r.error={name:'Busy',message:'Previous test has not released its audio resources'};return r;}
    const begin=now(), controller=new AbortController(), signal=controller.signal;
    let settleIdle; const idle=new Promise(resolve=>{settleIdle=resolve;});
    const ua=read(()=>nav?.userActivation?.isActive);r.userActivation=typeof ua==='boolean'?ua:null;
    let session=null, savedType=null, ctx=null, osc=null, gain=null, media=null, blobUrl=null, closePromise=null, stopped=false;
    const off=[];
    function stop() {
      if(stopped) return; stopped=true;
      for(const fn of off.splice(0)) {try{fn();}catch{}}
      try{if(osc){osc.onended=null;osc.stop();}}catch{}
      try{osc?.disconnect();}catch{r.cleanup='disconnect-failed';}
      try{gain?.disconnect();}catch{r.cleanup='disconnect-failed';}
      if(media) {
        for(const f of [()=>media.pause(),()=>media.removeAttribute('src'),()=>media.load()]) {
          try{f();}catch{r.cleanup='media-release-failed';}
        }
      }
      if(blobUrl){try{urls.revokeObjectURL(blobUrl);}catch{r.cleanup='blob-release-failed';}}
      if(ctx) {
        try{if(ctx.state!=='closed')closePromise=Promise.resolve(ctx.close());}
        catch(error){closePromise=Promise.reject(error);}
        // Handle a rejection immediately; the bounded wait later still records it.
        closePromise?.catch(()=>{});
      }
      // Restore the session synchronously after stopping/disconnecting the source.
      // A late native close must never overwrite the next workout's audio policy.
      if(savedType && session) {
        try{
          if(session.type==='ambient'&&nav.audioSession===session) {
            session.type=savedType;
            if(session.type!==savedType)r.cleanup='session-restore-failed';
          }
          r.sessionAfter=sessionType(session)+' / '+sessionState(session);
        }catch{r.cleanup='session-restore-failed';}
      }
    }
    active={controller,stop,idle};
    function readSession() {
      r.sessionDuring=sessionType(session)+' / '+sessionState(session);
    }
    function fail(stage,status,name,message) {r.phase=stage;r.status=status;r.error={name,message};throw r;}
    try {
      r.phase='session-read';
      session=nav?.audioSession;
      r.sessionBefore=sessionType(session)+' / '+sessionState(session);
      if(session && !['auto','ambient'].includes(session.type)) fail('session','blocked','AudioSession','Not an auto/ambient session');
      if (session?.state==='interrupted') fail('session','blocked','AudioSession','Session interrupted');
      if(mode==='osc-auto') {
        if(session && session.type!=='auto') fail('session','blocked','AudioSession','Already explicitly managed; not changing it');
      } else {
        if (!session) fail('session','skipped','AudioSession','No explicit ambient API; no media fallback');
        if(session.type==='auto'){ savedType='auto';r.phase='session-set';session.type='ambient'; }
        if(session.type!=='ambient')fail('session','blocked','AudioSession','Ambient request not honored');
      }
      const typeExpected=mode==='osc-auto'?'auto':'ambient';
      const policyValid=()=>!doc?.hidden && !signal.aborted && (!session||nav.audioSession===session&&session.type===typeExpected&&session.state!=='interrupted');
      const monitor=()=>{
        try{if(!policyValid())cancel('session or visibility changed');}
        catch{cancel('session unavailable');}
      };
      add(session,'statechange',monitor,off);
      add(doc,'visibilitychange',monitor,off);
      add(win,'pagehide',()=>cancel('page hidden'),off);
      readSession();
      if(mode.startsWith('osc-')) {
        r.phase='construct'; onProgress('正在创建 Web Audio');
        if(typeof Context!=='function')fail('construct','unsupported','AudioContext','Constructor unavailable');
        ctx=new Context();
        r.contextBefore=contextState(ctx);
        r.phase='resume-call';onProgress('正在启动 Web Audio');
        let p=ctx.state==='running'?undefined:ctx.resume(); // Synchronous native call inside click turn.
        const resumed=await bounded(p,1500,signal);
        r.contextAfter=contextState(ctx);r.resumeMs=clock(begin);readSession();
        requireResult(r,'resume',resumed);
        if(ctx.state!=='running')fail('resume-state','blocked','AudioContext',contextState(ctx));
        if(!policyValid())fail('session','cancelled','AudioSession','Policy changed before cue');
        r.phase='graph';onProgress('正在播放短音');
        const first=ctx.currentTime+.008, last=first+seconds;
        osc=ctx.createOscillator();gain=ctx.createGain();
        osc.type='sine';osc.frequency.setValueAtTime(frequency0,first);osc.frequency.linearRampToValueAtTime(frequency1,last);
        gain.gain.setValueAtTime(0,first);gain.gain.linearRampToValueAtTime(peak,first+.009);
        gain.gain.setValueAtTime(peak,last-.024);gain.gain.linearRampToValueAtTime(0,last);
        osc.connect(gain);gain.connect(ctx.destination);
        const ended=new Promise(resolve=>osc.onended=resolve);
        osc.start(first);osc.stop(last);
        const completion=await bounded(ended,1000,signal);
        r.clockMs=Math.round((ctx.currentTime-(first-.008))*1000);
        r.contextAfter=contextState(ctx);readSession();requireResult(r,'render',completion);
      } else {
        if(typeof Audio!=='function')fail('media-construct','unsupported','HTMLAudioElement','Constructor unavailable');
        r.phase='media-construct';onProgress('正在准备媒体短音');
        media=new Audio();
        const wav=syntheticWav();
        blobUrl=urls.createObjectURL(new Blob([wav],{type:'audio/wav'}));media.src=blobUrl;
        // Explicit ambient only. Never invoke media with auto/playback, autoplay or delayed retry.
        if(!policyValid())fail('session','cancelled','AudioSession','Ambient changed before play');
        const ended=new Promise(resolve=>{
          add(media,'ended',()=>resolve({ended:true}),off);
          add(media,'error',()=>resolve({error:{name:'MediaError '+oneOf(read(()=>media.error?.code),[1,2,3,4]),message:safeText(media.error?.message)}}),off);
          add(media,'playing',()=>{r.mediaPlaying=true;},off);
        });
        r.phase='media-play-call';onProgress('正在播放媒体短音');
        let p=media.play(); // Called in the same trusted click turn, no preceding await.
        const played=await bounded(p,1500,signal);r.playMs=clock(begin);readSession();
        requireResult(r,'media-play',played);
        const completed=await bounded(ended,1000,signal);
        r.clockMs=Math.round(media.currentTime*1000);readSession();
        const outcome=requireResult(r,'media-render',completed);
        if(outcome.error){r.status='rejected';r.error=outcome.error;throw r;}
      }
      if(!policyValid())fail('session','cancelled','AudioSession','Session or visibility changed');
      r.status='rendered';
    } catch(error) {
      if (error!==r) {r.status='rejected';r.error=errorInfo(error);}
    } finally {
      r.elapsedMs=clock(begin);if(!stopped)readSession();
      stop();
      if(closePromise) {
        const c=await bounded(closePromise,1000);
        if(c.result!=='ok') {closeBlocked=true;r.cleanup='context-close-'+c.result;}
        else if(contextState(ctx)!=='closed'){closeBlocked=true;r.cleanup='context-close-state';}
      }
      if(r.cleanup){closeBlocked=true;if(r.status==='rendered'){r.outcome='rendered';r.status='cleanup-failed';}}
      r.cleanup??='released';
      active=null;
      settleIdle();
    }
    return r;
  }
  function dispose(){disposed=true;return cancel('disposed');}
  return {run,cancel,dispose,whenIdle:()=>active?.idle??Promise.resolve(),get busy(){return !!active;},get blocked(){return closeBlocked;}};
}
