import { estimateArchive } from './archive.js';
import { maxBytes } from './model.js';
import { readCapacityRevision } from './storage.js';
import { el } from './ui.js';

const MiB=1024*1024;
const labels=['瞬间照片','瞬间视频','其他资料'];
const colors=['photos','videos','other'];
const format=n=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1}).format(n);
function validEstimate(value){
  return value && Array.isArray(value.parts) && value.parts.length===3 &&
    value.parts.every(n=>Number.isSafeInteger(n)&&n>=0) &&
    Number.isSafeInteger(value.total)&&value.total===value.parts.reduce((a,b)=>a+b,0);
}

// The ZIP estimate belongs to a committed revision, never a stale tab. A
// same-origin peer may supply its already-loaded size summary, not media
// bytes. No persistent index, cross-window write, or forced library reload.
export function capacityMonitor(current){
  let active=null, memo=null, generation=0, newest=0;
  let channel;
  try {if(typeof BroadcastChannel==='function') channel=new BroadcastChannel('repfolio-capacity-v1');}catch{/* The state-only check is sufficient on reopen. */}
  const send=value=>{try{channel?.postMessage(value);}catch{/* Display is optional. */}};
  function remember(snapshot){
    if(memo?.revision!==snapshot.revision) memo={revision:snapshot.revision,value:estimateArchive(snapshot)};
    return memo.value;
  }
  function display(value,revision){
    if(active && revision===active.revision) active.render(value);
  }
  async function refresh(){
    if(!active)return;
    const watching=active, token=++generation;
    watching.request=null;watching.revision=null;
    watching.render(null,'正在核对资料容量');
    try {
      const revision=await readCapacityRevision();
      if(active!==watching||token!==generation)return;
      watching.revision=revision;
      if(revision<current().revision || revision<newest){
        watching.render(null,'资料已更新，重新打开 Repfolio 后查看');return;
      }
      newest=revision;
      if(current().revision===revision) {display(remember(current()),revision);return;}
      if(memo?.revision===revision) {display(memo.value,revision);return;}
      watching.render(null,'资料已更新，重新打开 Repfolio 后查看');
      watching.request=crypto.randomUUID();
      send({kind:'request',revision,id:watching.request});
    }catch{
      if(active===watching&&token===generation)watching.render(null,'暂无法核对资料容量');
    }
  }
  if(channel)channel.onmessage=({data:m})=>{
    if(!m||!Number.isSafeInteger(m.revision)||m.revision<0)return;
    if(m.kind==='update'){
      newest=Math.max(newest,m.revision);
      if(active) void refresh();
    }else if(m.kind==='request'&&typeof m.id==='string'&&current().revision===m.revision){
      try {send({kind:'response',revision:m.revision,id:m.id,value:remember(current())});}catch{/* Not a source of truth. */}
    }else if(m.kind==='response'&&active?.request===m.id&&active.revision===m.revision&&
      m.revision===newest&&validEstimate(m.value)){
      memo={revision:m.revision,value:m.value};display(memo.value,m.revision);
    }
  };
  function visible(){if(!document.hidden)void refresh();}
  window.addEventListener('pageshow',visible);
  window.addEventListener('focus',visible);
  document.addEventListener('visibilitychange',visible);
  return {
    watch(render){
      const watching={render,revision:null,request:null};active=watching;void refresh();
      return ()=>{if(active===watching){active=null;generation++;}};
    },
    changed(){const revision=current().revision;newest=Math.max(newest,revision);send({kind:'update',revision});void refresh();},
    captured(snapshot){
      try {
        if(snapshot.revision>=newest){
          const value=remember(snapshot);newest=snapshot.revision;
          if(active){generation++;active.request=null;active.revision=snapshot.revision;display(value,snapshot.revision);}
        }
      }catch{/* The backup flow retains its independent validation. */}
    },
  };
}

// A single display unit per estimate: integer KiB below one MiB, otherwise
// tenths of a MiB. Allocate the nearest rounded total via largest remainder,
// so the categories visibly add up without exaggerating an almost empty ZIP.
function byteUnit(bytes){
  return bytes<MiB?{scale:1024,divisor:1,unit:'KB'}:{scale:MiB/10,divisor:10,unit:'MB'};
}
export function displayMediaSize(bytes){
  const {scale,divisor,unit}=byteUnit(bytes);
  return format(Math.round(bytes/scale)/divisor)+' '+unit;
}
export function displayCapacity(value){
  const {scale,divisor,unit}=byteUnit(value.total);
  const exact=value.parts.map(n=>n/scale), units=exact.map(Math.floor);
  const total=Math.round(value.total/scale);
  const order=exact.map((n,i)=>i).sort((a,b)=>(exact[b]-units[b])-(exact[a]-units[a])||a-b);
  for(let n=total-units.reduce((a,b)=>a+b,0),i=0;n>0;n--,i++)units[order[i%3]]++;
  return {total:format(total/divisor),parts:units.map(n=>format(n/divisor)),unit,limit:format(maxBytes/MiB)};
}

export function capacitySection(panel, monitor){
  const section=el('section','backup-capacity');
  const title=el('h3','','资料容量');
  const total=el('span','backup-capacity-total','正在核对资料容量');
  total.setAttribute('aria-live','polite');
  const head=el('div','backup-capacity-head',title,total);
  const meter=el('div','backup-capacity-meter');meter.setAttribute('aria-hidden','true');
  const detail=el('div','backup-capacity-breakdown');
  const warning=el('p','backup-capacity-warning','接近完整备份容量上限');
  section.append(head,meter,detail,warning);section.setAttribute('aria-label','资料容量');
  function render(value,message){
    meter.replaceChildren();detail.replaceChildren();warning.hidden=true;
    meter.hidden=detail.hidden=!value;
    if(!value){total.textContent=message;return;}
    const display=displayCapacity(value);
    total.textContent='约 '+display.total+' '+display.unit+' / '+display.limit+' MB';
    // Numeric data attributes are convenient for accessibility-independent
    // regression assertions; the visible values use a common rounding rule.
    section.dataset.bytes=String(value.total);
    const hasMoments=value.parts[0]>0||value.parts[1]>0;
    for(let i=0;i<3;i++){
      const amount=value.parts[i];
      const fill=el('span','backup-capacity-fill '+colors[i]);
      fill.style.width=Math.min(100,amount/maxBytes*100)+'%';meter.append(fill);
      if(!hasMoments||!amount)continue;
      const row=el('div','backup-capacity-row',el('span','backup-capacity-label',el('i','backup-capacity-dot '+colors[i]),labels[i]),el('span','',display.parts[i]+' '+display.unit));
      row.dataset.bytes=String(amount);row.dataset.kind=colors[i];detail.append(row);
    }
    warning.hidden=value.total<maxBytes*.9;
    detail.hidden=!hasMoments;
  }
  const stop=monitor.watch((value,message)=>{if(!value)delete section.dataset.bytes;render(value,message);});
  panel.dialog.addEventListener('close',stop,{once:true});
  return section;
}
