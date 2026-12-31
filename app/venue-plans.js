import { mountVenueGroupList } from './venue-group-list.js';
import { catalogThumb, catalogTitle, catalogEntity } from './catalog-row.js';
import { photoURLs } from './photos.js';
import { button, primaryCreate, el, input, field, hint, sheet, submit } from './ui.js';
import { check, newId, gymTitle, catalogTypes } from './model.js';
import { gymDisplayOrder } from './gym-order.js';
import { actionTarget, workoutActionKey } from './workout-model.js';
import { chooseMovements } from './workouts.js';
import { catalogSearch, catalogTools } from './list.js';
import { venuePlanCandidates, venueCandidateSnapshot, venueCandidateState, venuePlanTotals, ideaDayIssue, draftVenueIdea, completeVenueDraft } from './venue-plan-model.js';
import { primaryIdea, planCapacity } from './plan-model.js';
import { orderGesture, gripIcon, sortIcon } from './list-order.js';
import { postDragTap } from './day-order-sheet.js';

const noGym = '未指定健身房';
function labelGym(data, plan) {
  if(plan.gym_id===null)return noGym;
  const gym=data.gyms.find(g=>g.id===plan.gym_id);
  if(!gym)return plan.gym_name+' · 已删除';
  return data.gyms.some(g=>g.id!==gym.id&&g.name===gym.name)?gymTitle(gym):gym.name;
}
const planMeta = plan => {
  const {working,warmup} = venuePlanTotals(plan);
  return plan.items.length+' 个训练项 · 热身 '+warmup+' 组 · 正式 '+working+' 组';
};
const quantity = (label,value) => {
  const ctl=input(label);
  Object.assign(ctl,{type:'number',name:label,inputMode:'numeric',min:'0',max:'9999',step:'1',required:true,value:String(value)});
  return ctl;
};
const addRow = (label, fn) => button('＋ '+label,fn,'plan-list-add');
const glyph = (path) => {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const p=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',path);svg.append(p);return svg;
};
const location = label => el('div','venue-location',glyph('M12 22C9 19 4.5 14 4.5 9.5A7.5 7.5 0 1 1 19.5 9.5C19.5 14 15 19 12 22ZM9.5 9.5A2.5 2.5 0 1 0 14.5 9.5A2.5 2.5 0 1 0 9.5 9.5'),el('span','',label));
const keyOf = workoutActionKey;

export function mountVenuePlans(root,current,commit,{refresh,tabs,openPlanWorkout}) {
  let planId=null,returnToGym=null;
  const plans=()=>current().data.training_plans??[];
  const scroller=root.closest('main');
  const viewURLs=photoURLs();
  const groups=mountVenueGroupList({root,current,commit,refresh,openPlan:go,labelGym,urls:viewURLs,
    onEmpty:()=>root.append(el('div','plan-empty',el('strong','','还没有训练方案')))});
  function go(id,restore=null) {groups.reset();planId=id;returnToGym=restore;refresh();scroller.scrollTop=0;}
  function suspend(){
    groups.reset();viewURLs.release();
    if(returnToGym){planId=null;returnToGym=null;}
  }
  function back(){
    if(!returnToGym){go(null);return;}
    const restore=returnToGym;planId=null;returnToGym=null;restore();
  }
  async function change(before, apply, next) {
    await commit(data=>{
      const all=data.training_plans??=[];
      const index=before?all.findIndex(p=>p.id===before.id):-1;
      if(before)check(index>=0&&JSON.stringify(all[index])===JSON.stringify(before),'训练方案已更新，请关闭并重新打开');
      apply(all,index,data);
      if(!all.length)delete data.training_plans;
    });
    next?.();refresh();
  }
  const savePlan=(before,mutate,next)=>change(before,(all,index,data)=>mutate(all[index],data),next);
  function closeConfirm(p,message,label,fn,after) {
    const confirm=sheet('确认'+label);
    confirm.body.append(el('p','copy',message),button(label,()=>confirm.run(async()=>{
      await fn();confirm.dialog.close();p.dialog.close();after?.();
    }),'danger primary'));
  }
  function protectDraft(p,dirty) {
    function cancel() {
      if(!p.dialog.open||p.dialog.ariaBusy==='true'||p.dialog!==[...document.querySelectorAll('dialog[open]')].at(-1))return;
      if(!dirty()){p.dialog.close();return;}
      closeConfirm(p,'未保存的修改不会保留','放弃修改',async()=>{});
    }
    p.dialog.querySelector('.bar-tools button').onclick=cancel;
    p.dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});
  }
  function chooseGym(p,selected,onPick,invoker) {
    const {search,erase,view}=catalogSearch('搜索健身房或城市');
    const urls=photoURLs();
    const choices=el('div','venue-gym-options catalog-list');
    const content=el('div','',catalogTools(view),choices);
    const back=p.replace('选择健身房',content,null,invoker,{backdrop:'picker',onLeave:urls.release});
    const render=()=>{
      const s=search.value.normalize('NFKC').toLowerCase().trim();
      const gyms=gymDisplayOrder(current().data);
      const list=[{id:null,name:noGym},...gyms.filter(g=>gymTitle(g).normalize('NFKC').toLowerCase().includes(s))];
      erase.hidden=!search.value;
      choices.replaceChildren(...list.map(g=>{
        const row=button('',()=>{back();onPick(g);},'menu catalog-entity-row catalog-single-choice');
        row.replaceChildren(...catalogEntity({label:g.name,detail:g.city,gym:g},current().media,urls));
        row.setAttribute('aria-label',g.id===null?noGym:gymTitle(g));
        row.setAttribute('aria-pressed',String(selected===g.id));return row;
      }));
      if(s&&list.length===1)choices.append(hint('没有匹配的健身房'));
    };
    erase.onclick=()=>{search.value='';render();search.focus();};
    let composing=false;
    search.addEventListener('compositionstart',()=>{composing=true;});
    search.addEventListener('compositionend',()=>{composing=false;render();});
    search.oninput=e=>{if(!composing&&!e.isComposing)render();};
    render();
  }
  function metadataEditor(plan) {
    const p=sheet(plan?'编辑方案':'新建训练方案');
    const ctl=input('方案名称',plan?.name??'');
    Object.assign(ctl,{required:true,maxLength:160,autocomplete:'off',name:'plan-name'});
    let gymId=plan?.gym_id??null, gymName=plan?.gym_name??'';
    const gymControl=button('',()=>chooseGym(p,gymId,g=>{
      gymId=g.id;gymName=g.id===null?'':g.name;sync();
    },gymControl),'venue-gym-control');
    gymControl.setAttribute('aria-label','健身房');
    const duplicate=hint('同一健身房已有同名方案');
    duplicate.hidden=true;
    function sync(){
      gymControl.replaceChildren(el('span','',labelGym(current().data,{gym_id:gymId,gym_name:gymName})),glyph('m6 9 6 6 6-6'));
      duplicate.hidden=!ctl.value.trim()||!plans().some(other=>other.id!==plan?.id&&other.gym_id===gymId&&other.name.trim()===ctl.value.trim());
    }
    ctl.oninput=sync;sync();
    const commitMetadata=async()=>{
      const id=plan?.id??newId();
      await change(plan,(all,i,data)=>{
        const gym=data.gyms.find(g=>g.id===gymId);
        check(gymId===null||gym||gymId===plan?.gym_id,'健身房已删除，请重新选择');
        const name=ctl.value.trim();check(name.length>0,'请填写方案名称');
        const row=plan?all[i]:{id,items:[]};
        Object.assign(row,{name,gym_id:gymId,gym_name:gymId===null?'':gym?.name??gymName});
        if(!plan)all.push(row);
      },()=>{planId=id;scroller.scrollTop=0;});
      p.dialog.close();
    };
    submit(p,[el('div','field venue-gym-field',el('span','','健身房 ',el('small','','可选')),gymControl),
      field('方案名称',ctl),duplicate],async()=>{
      if(plan&&gymId!==plan.gym_id&&gymId!==null) {
        const allowed=venuePlanCandidates(current().data,gymId);
        const affected=plan.items.flatMap((item,i)=>item.candidates.filter(candidate=>!allowed.has(keyOf(candidate))).map(c=> '第 '+(i+1)+' 项 · '+(c.use||c.name)));
        if(affected.length) {
          const confirm=sheet('更改健身房');
          confirm.body.append(el('p','copy','以下候选不属于新场馆或已不可用。仍会保留，可随后编辑'),el('ul','venue-affected',...affected.map(t=>el('li','',t))),
            button('保留候选并更改',()=>confirm.run(async()=>{await commitMetadata();confirm.dialog.close();}),'primary'));
          return;
        }
      }
      await commitMetadata();
    },plan?'保存':'创建方案');
  }
  function createMenu(){
    const p=sheet('新建训练方案','取消','menu');
    p.dialog.classList.add('venue-create-menu');
    const options=[
      ['从零创建','M6 3h9l4 4v14H6zM14 3v5h5M9 14h7m-3.5-3.5v7',()=>metadataEditor(null)],
      ['基于思路创建','M4 4h13v14H4zM7 8h7m-7 4h7M20 7v14H7',fromIdea],
    ];
    for(const [label,path,open] of options){
      const row=button(el('span','venue-create-option',glyph(path),el('strong','',label),el('span','plan-chevron','›')),()=>{p.dialog.close();open();},'menu');
      row.setAttribute('aria-label',label);p.body.append(row);
    }
  }

  // A document restored from the browser's back/forward cache must not
  // resurrect abandoned setup or arrangement state. Only this sheet's own
  // stack is closed; the listener lives no longer than the transient flow.
  function discardOnLeave(p){
    const discard=()=>{
      const stack=[...document.querySelectorAll('dialog[open]')],start=stack.indexOf(p.dialog);
      if(start!==-1)stack.slice(start).reverse().forEach(dialog=>dialog.close());
    };
    window.addEventListener('pagehide',discard);
    p.dialog.addEventListener('close',()=>window.removeEventListener('pagehide',discard),{once:true});
  }

  function fromIdea(){
    const p=sheet('基于思路创建');
    p.dialog.classList.add('venue-idea-setup');discardOnLeave(p);
    let idea=primaryIdea(current().data), day=null, gymId=null, gymName='', nameEdited=false;
    const name=input('方案名称');Object.assign(name,{required:true,maxLength:160,autocomplete:'off',name:'plan-name'});
    const summary=el('p','venue-source-summary');
    const duplicate=hint('同一健身房已有同名方案');duplicate.hidden=true;
    const choose=(label,values,selected,onPick,invoker)=>{
      const choices=el('div','venue-source-options');
      const back=p.replace('选择'+label,choices,null,invoker,{backdrop:'picker'});
      for(const row of values){
        const issue=label==='训练日'?ideaDayIssue(row):'';
        const caption=el('span','venue-source-option',el('span','',row.name));
        if(issue)caption.append(el('small','',issue));
        else if(label==='训练日'){
          const {working,warmup}=planCapacity([row]);
          caption.append(el('small','',row.items.length+' 项 · 热身 '+warmup+' 组 · 正式 '+working+' 组'));
        }
        const control=button(caption,()=>{back();onPick(row);},'menu venue-source-choice');
        control.disabled=Boolean(issue);control.setAttribute('aria-pressed',String(row.id===selected));
        choices.append(control);
      }
      if(!values.length)choices.append(hint(label==='训练思路'?'还没有训练思路':'还没有训练日'));
    };
    const control=(label,onClick)=>{
      const ctl=button('',onClick,'venue-gym-control');
      ctl.setAttribute('aria-label',label);ctl.setAttribute('aria-haspopup','dialog');
      ctl.setAttribute('aria-describedby','venue-source-'+newId());return ctl;
    };
    const ideaCtl=control('训练思路',()=>choose('训练思路',current().data.training_ideas??[],idea?.id,row=>{
      if(row.id!==idea?.id){day=null;if(!nameEdited)name.value='';}idea=row;sync();
    },ideaCtl));
    const dayCtl=control('训练日',()=>choose('训练日',current().data.training_ideas?.find(i=>i.id===idea?.id)?.days??[],day?.id,row=>{
      day=structuredClone(row);if(!nameEdited)name.value=row.name;sync();
    },dayCtl));
    const gymCtl=control('健身房',()=>chooseGym(p,gymId,g=>{gymId=g.id;gymName=g.id===null?'':g.name;sync();},gymCtl));
    const choiceField=(label,ctl,optional=false)=>el('div','field venue-gym-field',el('span','',label,...(optional?[el('small','',' 可选')]:[])),ctl);
    const form=submit(p,[choiceField('训练思路',ideaCtl),choiceField('训练日',dayCtl),summary,choiceField('健身房',gymCtl,true),field('方案名称',name),duplicate],async()=>{
      const draft=draftVenueIdea(current().data,idea?.id,day,name.value,gymId);
      p.dialog.close();ideaDraft(draft);
    },'继续编排');
    const forward=form.querySelector('.primary');
    function sync(){
      for(const [ctl,label] of [[ideaCtl,idea?.name??'选择训练思路'],[dayCtl,day?.name??'选择训练日'],[gymCtl,labelGym(current().data,{gym_id:gymId,gym_name:gymName})]]){
        const value=el('span','',label);value.id=ctl.getAttribute('aria-describedby');
        ctl.replaceChildren(value,glyph('m6 9 6 6 6-6'));
      }
      dayCtl.disabled=!idea;
      summary.textContent=day?day.items.length+' 项 · 热身 '+planCapacity([day]).warmup+' 组 · 正式 '+planCapacity([day]).working+' 组':!idea?'请先创建训练思路':!idea.days.length?'此思路还没有训练日':'';
      summary.hidden=!summary.textContent;
      duplicate.hidden=!name.value.trim()||!plans().some(other=>other.gym_id===gymId&&other.name.trim()===name.value.trim());
      forward.disabled=Boolean(ideaDayIssue(day))||!name.value.trim();
    }
    name.oninput=()=>{nameEdited=true;sync();};sync();
  }

  function ideaDraft({plan,references}){
    const p=sheet('编排方案');
    p.dialog.classList.add('venue-idea-draft');discardOnLeave(p);
    const urls=photoURLs();
    p.dialog.addEventListener('close',()=>urls.release(),{once:true});
    const intro=el('div','plan-day-intro',el('h1','venue-draft-name',plan.name));
    const progress=el('span','venue-draft-progress');progress.setAttribute('role','status');
    const heading=el('div','plan-section venue-draft-heading',el('h3','','训练项'),progress);
    const columns=el('div','plan-section plan-columns venue-detail-columns venue-draft-columns',el('span'),el('span','plan-column-label','热身'),el('span','plan-column-label','正式'));
    const rows=el('div','venue-draft-rows');
    const remaining=el('p','venue-draft-remaining');
    const save=button('保存方案',()=>p.run(async()=>{
      await change(null,(all,_i,data)=>{
        check(!all.some(row=>row.id===plan.id),'训练方案已保存，请关闭并重新打开');
        all.push(completeVenueDraft(data,plan));
      },()=>{planId=plan.id;scroller.scrollTop=0;});
      p.dialog.close();
    }),'primary');
    const footer=el('div','venue-draft-footer',save,remaining);
    p.body.append(intro,heading,columns,rows,footer);
    function renderDraft(){
      const {data,media}=current();
      intro.querySelector('.venue-plan-overview')?.remove();intro.append(overview(plan,data));
      const allowed=venuePlanCandidates(data,plan.gym_id), directory=venuePlanCandidates(data,null);
      const complete=item=>item.candidates.length&&item.candidates.every(c=>allowed.get(keyOf(c))?.row.type===c.type);
      const selected=plan.items.filter(complete).length;
      progress.replaceChildren(el('b','',selected+' / '+plan.items.length),' 已选');
      rows.replaceChildren(...plan.items.map((item,i)=>itemRow(data,media,plan,item,i,directory,()=>{
        itemEditor(plan,item,[],{reference:references[i],apply:values=>{Object.assign(item,values);renderDraft();rows.children[i]?.focus({preventScroll:true});}});
      },{reference:references[i],urls})));
      const left=plan.items.length-selected;
      remaining.textContent=left?'为剩余 '+left+' 个训练项选择动作':'';
      remaining.hidden=!left;save.disabled=Boolean(left);
    }
    renderDraft();
    // This full-height modal has no persisted state. Nested editors and
    // pickers cannot activate the dock; confirmed cancel discards all drafts.
    protectDraft(p,()=>plan.items.some(item=>item.candidates.length));
  }

  function planMenu(plan) {
    const p=sheet('方案操作','关闭','menu');
    const remove=()=>closeConfirm(p,'将删除「'+plan.name+'」及其中的全部训练项，不会更改动作库或训练记录','删除训练方案',
      ()=>change(plan,(all,i)=>all.splice(i,1),()=>{planId=null;scroller.scrollTop=0;}),
      ()=>{if(returnToGym)back();});
    p.body.append(button('编辑方案',()=>{p.dialog.close();metadataEditor(plan);},'menu'),
      button('删除训练方案',remove,'menu danger'));
  }
  function candidateCopy(data,plan,c,directory) {
    const {name,use,status}=venueCandidateState(data,plan,c,directory);
    const copy=el('div','venue-candidate-copy',el('strong','',use||name));
    if(use)copy.append(el('small','',name));
    if(status)copy.append(el('small','venue-unavailable',status));
    return copy;
  }
  // Plans keep text snapshots, not pictures. Resolve today's exact catalog
  // identity for imagery; stale candidates still display their saved label and
  // their type icon, never a same-name machine or someone else's photo.
  function detailCandidateList(data,media,plan,candidates,directory,urls=viewURLs){
    const wrap=el('div','venue-candidates');
    candidates.forEach((candidate,i)=>{
      if(i)wrap.append(el('span','venue-or','或'));
      const {name,use,status}=venueCandidateState(data,plan,candidate,directory);
      const match=directory.get(keyOf(candidate));
      const exact=match&&match.row.type===candidate.type?match:null;
      const thumb=catalogThumb(exact?{...exact.row,actions:[exact.action]}:{type:candidate.type,actions:[]},media,urls);
      thumb.classList.add('venue-plan-photo','compact-catalog-thumb');
      const copy=el('div','venue-candidate-copy compact-catalog',catalogTitle(name,exact?.row.equipment,'strong'));
      // Named machine or station first. Free-weight rows retain the catalog
      // action name as primary, and the type is useful only when specific.
      const secondary=use||(['dumbbell','barbell','smith'].includes(candidate.type)?catalogTypes[candidate.type]:'');
      if(secondary)copy.append(el('small','',secondary));
      if(status)copy.append(el('small','venue-unavailable',status));
      wrap.append(el('div','venue-candidate',thumb,copy));
    });
    return wrap;
  }
  function itemRow(data,media,plan,item,i,directory,open,draft=null){
    const content=draft?el('div',''):detailCandidateList(data,media,plan,item.candidates,directory);
    if(draft)content.append(el(item.candidates.length?'small':'strong','venue-reference',draft.reference));
    if(draft&&item.candidates.length)content.append(detailCandidateList(data,media,plan,item.candidates,directory,draft?.urls));
    else if(draft)content.append(el('span','venue-draft-pick','＋ 选择动作'));
    const copy=el('div','plan-item-copy',el('small','plan-ordinal',String(i+1).padStart(2,'0')),content);
    return button(el('div','plan-columns venue-detail-columns',copy,el('span','plan-warm',String(item.warmup_sets)),el('strong','',String(item.work_sets))),open,'plan-row venue-item-row'+(draft?' venue-draft-row':''));
  }
  function overview(plan,data){
    const {working,warmup}=venuePlanTotals(plan);
    const meta=el('p','plan-meta',plan.items.length+' 项 · 热身 '+warmup+' · 正式 '+working);
    const full=planMeta(plan);
    meta.setAttribute('aria-label',full);meta.title=full;
    return el('div','venue-plan-overview',location(labelGym(data,plan)),meta);
  }
  function selectCandidates(plan,existing,add) {
    const allowed=venuePlanCandidates(current().data,plan.gym_id);
    chooseMovements({
      current,existing:new Set(existing.map(keyOf)),title:'添加候选动作',noun:'候选',existingLabel:'已添加',showGymFilter:plan.gym_id===null,
      gymContext:labelGym(current().data,plan),
      scope:(equipment,action)=>allowed.has(keyOf(actionTarget({equipment},action))),
      add:async selections=>{
        const now=venuePlanCandidates(current().data,plan.gym_id);
        const used=new Set(existing.map(keyOf)), additions=[];
        for(const {row,action} of selections) {
          const key=keyOf(actionTarget(row,action));
          const found=now.get(key);
          check(found,'动作已更新，请重新选择');
          if(!used.has(key)){used.add(key);additions.push(venueCandidateSnapshot(found.row,found.action));}
        }
        if(!additions.length)return false;
        add(additions);return true;
      }
    });
  }
  function addItem(plan) {
    selectCandidates(plan,[],candidates=>{
      // The picker closes synchronously after its fulfilled add callback;
      // start the next editor in the next task, after the picker is dismissed.
      setTimeout(()=>itemEditor(plan,null,candidates),0);
    });
  }
  function itemEditor(plan,item,initial=[],draftOptions=null) {
    const idx=plan.items.findIndex(i=>i.id===item?.id);
    const p=sheet(draftOptions?'第 '+(idx+1)+' 项 · '+draftOptions.reference:item?'编辑第 '+(idx+1)+' 项':'添加训练项');
    if(draftOptions)p.dialog.classList.add('venue-draft-item-editor');
    p.dialog.classList.add('venue-item-editor');
    const draft=structuredClone(item?.candidates??initial);
    const warm=quantity('热身组',item?.warmup_sets??0), work=quantity('正式组',item?.work_sets??1);
    const candidates=el('div','venue-candidate-editor');
    const title=el('div','plan-section',el('h3','','候选动作'));
    const warning=hint('至少保留一个候选动作');warning.hidden=true;
    const add=addRow('添加候选动作',()=>selectCandidates(plan,draft,added=>{draft.push(...added);renderCandidates();}));
    const live=el('span','gym-order-live');live.role='status';
    const announce=text=>{live.textContent=text;};
    const scope=new AbortController();
    const armTap=postDragTap(p.dialog,{signal:scope.signal,oneShot:true});
    let gesture;
    p.dialog.addEventListener('close',()=>{gesture?.dispose();scope.abort();},{once:true});
    function renderCandidates(){
      gesture?.dispose();gesture=null;
      const data=current().data,directory=venuePlanCandidates(data,null);
      const sortable=draft.length>1;
      const list=el('div','venue-candidates gym-locations venue-candidate-order'+(sortable?' can-sort':''));
      const rows=new Map();
      let touchGrip=false;
      const active=()=>p.dialog.open&&p.dialog.ariaBusy!=='true'&&p.dialog===[...document.querySelectorAll('dialog[open]')].at(-1);
      function relabel(){
        [...list.children].forEach((row,index)=>{
          row.querySelector('.venue-candidate-remove').setAttribute('aria-label','移除候选动作 '+(index+1));
          const grip=row.querySelector('.gym-sort-grip');
          if(grip)grip.setAttribute('aria-label','调整候选动作 '+(index+1)+' '+row.dataset.sortLabel+' 的顺序');
        });
      }
      function place(row,next,handle,focus){
        if(!active()||row.nextElementSibling===next)return;
        // The existing editor is a draft; do not write to the database until Save.
        if(typeof list.moveBefore==='function')list.moveBefore(row,next);
        else list.insertBefore(row,next);
        draft.splice(0,draft.length,...[...list.children].map(node=>rows.get(node)));
        relabel();announce('移至第 '+(draft.indexOf(rows.get(row))+1)+' 个候选动作');
        if(focus){row.scrollIntoView({block:'nearest'});handle.focus({preventScroll:true});}
      }
      for(const candidate of draft){
        const row=el('div','venue-candidate gym-sort-item',el('span','venue-or','或'),candidateCopy(data,plan,candidate,directory));
        rows.set(row,candidate);
        const {name,use}=venueCandidateState(data,plan,candidate,directory);
        row.dataset.sortLabel=[use,name].filter(Boolean).join('，');
        const remove=button(glyph('M5 12h14'),()=>{
          const index=draft.indexOf(candidate);
          if(index!==-1){draft.splice(index,1);renderCandidates();}
        },'venue-candidate-remove');
        row.append(remove);
        if(sortable){
          const move=delta=>{
            const sibling=delta<0?row.previousElementSibling:row.nextElementSibling;
            if(sibling)place(row,delta<0?sibling:sibling.nextElementSibling,grip,true);
          };
          const grip=button(gripIcon(),()=>{
            if(gesture.takeClick())return;
            const menu=sheet('移动候选动作','取消','menu');
            for(const [delta,label,sibling] of [[-1,'向上移',row.previousElementSibling],[1,'向下移',row.nextElementSibling]]){
              const choice=button(label,()=>{menu.dialog.close();move(delta);},'menu');choice.disabled=!sibling;menu.body.append(choice);
            }
          },'gym-sort-grip');
          grip.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();move(e.key==='ArrowUp'?-1:1);}};
          row.append(grip);
        }
        list.append(row);
      }
      relabel();
      candidates.replaceChildren(list,warning,add,live);
      if(sortable){
        list.addEventListener('pointerdown',e=>{if(e.isPrimary)touchGrip=e.pointerType==='touch';});
        gesture=orderGesture({list,header:p.heading.closest('.bar'),scroller:p.dialog,announce,
          place:(...args)=>{if(touchGrip)armTap();place(...args);},grip:'.gym-sort-grip',singleTouch:true,enabled:active,gripDropTargets:true});
      }
      warning.hidden=draft.length!==0;
    }
    renderCandidates();
    const counts=el('div','venue-counts',el('div','plan-section',el('h3','','组数'),el('small','','同项候选共用')),
      el('div','plan-two',field('热身组',warm),field('正式组',work)));
    submit(p,[title,candidates,counts],async()=>{
      check(draft.length>0,'至少保留一个候选动作');
      const values={candidates:draft,warmup_sets:warm.valueAsNumber,work_sets:work.valueAsNumber};
      if(draftOptions){
        const allowed=venuePlanCandidates(current().data,plan.gym_id);
        check(draft.every(c=>allowed.get(keyOf(c))?.row.type===c.type),'候选动作已更新，请重新选择');
        p.dialog.close();draftOptions.apply(values);return;
      }
      const priorKeys=new Set(item?.candidates.map(keyOf)??[]);
      await savePlan(plan,(row,data)=>{
        const allowed=venuePlanCandidates(data,row.gym_id);
        check(draft.every(c=>priorKeys.has(keyOf(c))||allowed.has(keyOf(c))),'候选动作已更新，请重新选择');
        if(item)Object.assign(row.items.find(i=>i.id===item.id),values);
        else row.items.push({id:newId(),...values});
      });p.dialog.close();
    });
    const original=JSON.stringify(item?.candidates??initial);
    protectDraft(p,()=>JSON.stringify(draft)!==original||warm.value!==String(item?.warmup_sets??0)||work.value!==String(item?.work_sets??1));
    if(item&&!draftOptions)p.body.append(button('删除训练项',()=>closeConfirm(p,'只删除本方案内第 '+(idx+1)+' 项，不会更改动作库或训练记录','删除训练项',()=>savePlan(plan,row=>{row.items=row.items.filter(i=>i.id!==item.id);})), 'menu danger'));
  }
  function reorder(plan) {
    const p=sheet('排序训练项','完成');
    const list=el('ol','day-order-list gym-locations plan-sort-list');
    const live=el('span','gym-order-live');live.setAttribute('aria-live','polite');
    const announce=t=>{live.textContent=t;};
    let before=structuredClone(plan),touchGrip=false;
    const data=current().data,directory=venuePlanCandidates(data,null);
    // Ordinals describe the displayed order, not identity. Recompute on
    // every move and rollback while leaving the persisted item IDs intact.
    function numberRows(){
      [...list.children].forEach((row,index)=>{
        const number=index+1;
        row.querySelector('.venue-sort-ordinal').textContent=String(number).padStart(2,'0');
        row.querySelector('.gym-sort-grip').setAttribute('aria-label','调整第 '+number+' 项 '+row.dataset.sortLabel+' 的顺序');
      });
    }
    list.addEventListener('pointerdown',e=>{if(e.isPrimary)touchGrip=e.pointerType==='touch';});
    function place(row,next,handle,focus) {
      if(row.nextElementSibling===next||p.dialog.ariaBusy==='true'||!p.dialog.open)return;
      const previous=row.nextElementSibling;list.insertBefore(row,next);numberRows();
      const order=[...list.children].map(r=>r.dataset.id);
      let saved=false;
      p.run(async()=>{
        try{
          await savePlan(before,current=>{const map=new Map(current.items.map(i=>[i.id,i]));current.items=order.map(id=>map.get(id));});
          before=structuredClone(plans().find(p=>p.id===plan.id));saved=true;
          announce('第 '+(order.indexOf(row.dataset.id)+1)+' 项');
        }catch(error){list.insertBefore(row,previous);numberRows();announce('未保存排序');throw error;}
      }).then(()=>{if(saved&&focus&&p.dialog.open){handle.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}});
    }
    const armTap=postDragTap(p.dialog);
    const gesture=orderGesture({list,header:p.heading.closest('.bar'),scroller:p.dialog,announce,
      place:(...args)=>{if(touchGrip)armTap();place(...args);},grip:'.gym-sort-grip',singleTouch:true,enabled:()=>p.dialog.ariaBusy!=='true'});
    p.dialog.addEventListener('close',()=>gesture.dispose(),{once:true});
    for(const item of plan.items){
      const first=item.candidates[0], rest=item.candidates.length-1;
      const {name,use,status}=venueCandidateState(data,plan,first,directory);
      const caption=candidateCopy(data,plan,first,directory);
      const extra=rest?'另有 '+rest+' 个候选':'';
      if(extra)caption.append(el('small','venue-sort-more',extra));
      const row=el('li','gym-sort-item plan-sort-row venue-sort-row',el('span','plan-ordinal venue-sort-ordinal'),caption);
      row.dataset.id=item.id;
      row.dataset.sortLabel=[use||name,use?name:'',extra,status].filter(Boolean).join('，');
      const nudge=delta=>{const sibling=delta<0?row.previousElementSibling:row.nextElementSibling;if(sibling)place(row,delta<0?sibling:sibling.nextElementSibling,grip,true);};
      const grip=button(gripIcon(),()=>{
        if(gesture.takeClick())return;
        const menu=sheet('移动训练项','取消','menu');
        for(const [delta,label,sibling] of [[-1,'向上移',row.previousElementSibling],[1,'向下移',row.nextElementSibling]]){
          const choice=button(label,()=>{menu.dialog.close();nudge(delta);},'menu');choice.disabled=!sibling;menu.body.append(choice);
        }
      },'gym-sort-grip');
      grip.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();nudge(e.key==='ArrowUp'?-1:1);}};
      row.append(grip);list.append(row);
    }
    numberRows();p.body.append(list,live);
  }
  function render() {
    groups.dispose();viewURLs.release();
    const {data,media}=current(),all=plans(), plan=all.find(p=>p.id===planId);
    if(!plan)planId=null;
    const header=el('header','plan-header');
    const title=el('h1','',plan?.name??'计划');title.id='plans-heading';title.tabIndex=-1;
    if(!plan) {
      const plus=primaryCreate('新建训练方案',createMenu);
      header.append(el('div','heading',title,plus),tabs());
      root.replaceChildren(header);
      groups.render();return;
    }
    header.append(button(returnToGym?'‹ 场馆方案':'‹ 方案',back,'plan-back'));
    root.replaceChildren(header);
    const more=button('⋯',()=>planMenu(plan),'plan-more');more.setAttribute('aria-label','方案操作');more.setAttribute('aria-haspopup','dialog');
    root.append(el('div','plan-day-intro',el('div','heading',title,more),overview(plan,data)));
    const start=button('开始训练',()=>openPlanWorkout(plan),'primary venue-start-workout');
    start.disabled=!plan.items.length;root.append(start);
    const tools=el('div','plan-heading-group',el('h3','','训练项'));
    if(plan.items.length>1){const sort=button(sortIcon(),()=>reorder(plan),'plan-sort-trigger');sort.setAttribute('aria-label','排序');tools.append(sort);}
    root.append(el('div','plan-section plan-columns venue-detail-columns',tools,el('span','plan-column-label','热身'),el('span','plan-column-label','正式')));
    if(!plan.items.length)root.append(hint('还没有训练项'));
    const directory=venuePlanCandidates(data,null);
    plan.items.forEach((item,i)=>root.append(itemRow(data,media,plan,item,i,directory,()=>itemEditor(plan,item))));
    root.append(addRow('添加训练项',()=>addItem(plan)));
  }
  return {render,suspend,openFromGym:go,reset(){suspend();planId=null;}};
}
