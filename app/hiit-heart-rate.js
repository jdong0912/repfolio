import {el,input} from './ui.js';
import {parseCardioMetric,parseCardioZoneDuration} from './cardio-model.js';

// The same optional heart-rate controls serve timed and manual HIIT.
// Missing wearable measurements stay missing, while explicit zero is retained.
export function hiitHeartRateFields(record={}) {
  const metricInput=(label,key,value,max)=>{
    const control=input(label,value);
    control.placeholder='—';control.name=key;control.inputMode='numeric';control.maxLength=max;
    return control;
  };
  const hr=metricInput('平均心率（可选）','avg_hr_bpm',record.avg_hr_bpm??'',3);
  const zones=[5,4,3].map(zone=>{
    const key='zone'+zone+'_s',label='Zone '+zone+' 时长',value=record[key];
    return {key,zone,
      minutes:metricInput(label+'（分钟）',key+'_minutes',value===undefined?'':Math.floor(value/60),4),
      seconds:metricInput(label+'（秒）',key+'_seconds',value===undefined||value%60===0?'':value%60,2)};
  });
  const control=el('fieldset','hiit-heart-rate',
    el('legend','','心率',el('small','','可选')),
    el('div','hiit-heart-panel',
      el('label','hiit-average',el('span','','平均心率'),
        el('span','hiit-average-value',hr,el('span','','bpm'))),
      el('div','hiit-zone-heading',el('span','','区间时长'),el('span','','分 : 秒')),
      el('div','hiit-zones',...zones.map(z=>el('div','hiit-zone',
        el('span','hiit-zone-title','Zone '+z.zone),
        el('div','hiit-zone-value',z.minutes,el('span','hiit-colon',':'),z.seconds))))));
  const clear=(node)=>{node.setCustomValidity('');node.removeAttribute('aria-invalid');};
  hr.addEventListener('input',()=>clear(hr));
  for (const z of zones) {
    // A partially entered time reads as m:ss without committing an absent zone as zero.
    const placeholder=()=>{
      z.minutes.placeholder=z.seconds.value?'0':'—';
      z.seconds.placeholder=z.minutes.value?'00':'—';
    };
    placeholder();
    for (const node of [z.minutes,z.seconds])
      node.addEventListener('input',()=>{clear(z.minutes);clear(z.seconds);placeholder();});
  }
  const invalid=(node,error)=>{
    node.setAttribute('aria-invalid','true');node.setCustomValidity(error.message);node.reportValidity();
    return null;
  };
  function read() {
    const values={};
    try {
      const value=parseCardioMetric(hr.value,'avg_hr_bpm');
      if (value!==undefined) values.avg_hr_bpm=value;
      clear(hr);
    } catch(e) { return invalid(hr,e); }
    for (const z of zones) {
      try {
        const value=parseCardioZoneDuration(z.minutes.value,z.seconds.value,z.key);
        if (value!==undefined) values[z.key]=value;
        clear(z.minutes);clear(z.seconds);
      } catch(e) { return invalid(e.part==='minutes'?z.minutes:z.seconds,e); }
    }
    return values;
  }
  return {control,read};
}
