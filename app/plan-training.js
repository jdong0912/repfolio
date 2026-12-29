import { animate } from './motion.js';
import { button, el, hint, sheet } from './ui.js';
import { catalogThumb, catalogTitle } from './catalog-row.js';
import { photoURLs } from './photos.js';
import { gymTitle } from './model.js';
import { gymDisplayOrder } from './gym-order.js';
import { venuePlanTotals } from './venue-plan-model.js';
import { planTrainingChoices } from './plan-training-model.js';

const counts=plan=>{
  const {working,warmup}=venuePlanTotals(plan);
  return plan.items.length+' 项 · 热身 '+warmup+' · 正式 '+working;
};
function gymLabel(data,plan) {
  if(plan.gym_id===null)return '未指定健身房';
  const gym=data.gyms.find(g=>g.id===plan.gym_id);
  if(!gym)return plan.gym_name+' · 已删除';
  return data.gyms.some(g=>g.id!==gym.id&&g.name===gym.name)?gymTitle(gym):gym.name;
}
// Same global gym ordering and stable plan order as the editable plan list.
// This selector is read-only: no management, sorting or editing controls.
function groups(data) {
  const byGym=new Map();
  for(const p of data.training_plans??[]){
    if(!byGym.has(p.gym_id))byGym.set(p.gym_id,[]);
    byGym.get(p.gym_id).push(p);
  }
  const ordered=gymDisplayOrder(data).map(g=>g.id);
  return [...ordered,...[...byGym.keys()].filter(id=>id!==null&&!ordered.includes(id)),null]
    .filter(id=>byGym.has(id)).map(id=>byGym.get(id));
}

export function openPlanTraining({current,plan=null,create,enter}) {
  const panel=sheet(plan?'选择本次动作':'选择训练方案','取消','picker');
  panel.dialog.classList.add('workout-picker','plan-training-picker');
  function preview(source,invoker=null) {
    const expected=structuredClone(source);
    const {data,media}=current();
    const {missingGym,items}=planTrainingChoices(data,expected);
    const urls=photoURLs(), selections=new Map();
    const list=el('div','workout-picker-list plan-training-list');
    const summary=el('p','plan-training-progress');
    summary.setAttribute('role','status');
    const apply=button('创建训练',()=>panel.run(async()=>{
      const session=await create(expected,new Map(selections),!!ack?.checked);
      panel.dialog.close();
      enter(session);
    }),'primary');
    const footer=el('div','workout-picker-footer',summary,apply);
    let ack;
    if(missingGym) {
      ack=el('input');ack.type='checkbox';
      const warning=el('label','plan-training-gym-warning',ack,
        el('span','','原健身房已删除，本次不标记场馆'));
      list.append(warning);
      ack.onchange=update;
    }
    if(!items.length)list.append(hint('还没有训练项'));
    items.forEach(({item,choices,defaultId},i)=>{
      const legend=el('legend','',el('span','','第 '+(i+1)+' 项'),
        el('small','','热身 '+item.warmup_sets+' · 正式 '+item.work_sets));
      const fieldset=el('fieldset','plan-training-item',legend);
      const radios=[];
      for(const choice of choices) {
        const {candidate,match,status,available,outside,name,use}=choice;
        const radio=el('input');
        Object.assign(radio,{type:'radio',name:'plan-training-'+item.id,value:candidate.id,
          disabled:!available,checked:defaultId===candidate.id});
        const text=el('span','plan-training-copy compact-catalog',catalogTitle(name,match?.row.equipment,'strong'));
        if(use)text.append(el('small','',use));
        if(status)text.append(el('small','venue-unavailable',status));
        const thumb=catalogThumb(match?.row??{type:candidate.type},media,urls);
        thumb.classList.add('compact-catalog-thumb');
        const label=el('label','plan-training-choice',thumb,text,radio);
        label.classList.toggle('is-selected',radio.checked);
        label.classList.toggle('is-unavailable',!available);
        if(radio.checked)selections.set(item.id,{id:candidate.id,outside});
        radios.push({radio,label});
        radio.onchange=()=>{
          if(!radio.checked)return;
          selections.set(item.id,{id:candidate.id,outside});
          for(const row of radios)row.label.classList.toggle('is-selected',row.radio.checked);
          update();
          animate(radio, { transform: ['scale(.75)', 'scale(1.18)', 'none'] }, 225);
          animate(label, { backgroundColor: ['#ccddff', '#edf2ff'] }, 255);
          animate(summary, { transform: ['translateY(5px)', 'none'], opacity: [.5, 1] }, 220);
        };
        fieldset.append(label);
      }
      if(!choices.some(c=>c.available))fieldset.append(hint('没有可用候选动作，请先编辑方案'));
      list.append(fieldset);
    });
    function update(){
      const wasDisabled=apply.disabled;
      summary.textContent=selections.size+' / '+items.length+' 已选';
      apply.disabled=!items.length||selections.size!==items.length||(missingGym&&!ack.checked);
      if(wasDisabled&&!apply.disabled) {
        animate(apply, {
          backgroundSize: ['0% 100%', '100% 100%'], backgroundPosition: ['right', 'right'],
          backgroundRepeat: ['no-repeat', 'no-repeat'], backgroundColor: ['var(--soft)', 'var(--soft)'],
          color: ['var(--gray)', 'white'],
        }, 280, 50);
      }
    }
    update();
    const context=el('div','plan-training-context',el('strong','',source.name),
      el('p','plan-meta',gymLabel(data,source)+' · '+counts(source)));
    // Context can contain legitimate long names. Let it travel with the
    // existing candidate scroll rail so the action footer never gets crowded out.
    list.prepend(context);
    const content=el('div','plan-training-frame',list,footer);
    if(invoker)panel.replace('选择本次动作',content,null,invoker,{backLabel:'返回',backdrop:'picker',onLeave:urls.release});
    else {
      panel.body.append(content);
      panel.dialog.addEventListener('close',urls.release,{once:true});
    }
  }
  if(plan)preview(plan);
  else {
    const data=current().data,list=el('div','workout-picker-list');
    if(!data.training_plans?.length)list.append(hint('还没有训练方案'));
    for(const rows of groups(data)){
      list.append(el('h3','plan-training-gym',gymLabel(data,rows[0])));
      for(const p of rows){
        const caption=el('div','plan-row-content',el('strong','',p.name),
          el('small','',p.items.length?counts(p):'还没有训练项'),el('span','plan-chevron','›'));
        const row=button(caption,()=>preview(p,row),'plan-row plan-training-plan');
        row.dataset.planId=p.id;row.disabled=!p.items.length;list.append(row);
      }
    }
    panel.body.append(list);
  }
  return panel.dialog;
}
