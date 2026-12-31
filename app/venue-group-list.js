import { button, el, sheet } from './ui.js';
import { check } from './model.js';
import { gymDisplayOrder } from './gym-order.js';
import { gymCover } from './catalog-row.js';
import { venuePlanTotals } from './venue-plan-model.js';
import { workoutBadgeColor } from './workout-model.js';
import { gripIcon, listEditIcon, orderGesture } from './list-order.js';
import { postDragTap } from './day-order-sheet.js';

export const venuePlansForGym = (data,id) => (data.training_plans??[]).filter(plan=>plan.gym_id===id);
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const outdated = '训练方案已更新，请重新打开';

// Replace only the slots occupied by this group's members; the positions and
// relative order of every other group, including missing gyms, are untouched.
export function reorderVenueGroup(data,id,before,order) {
  const current=venuePlansForGym(data,id);
  check(same(current,before),outdated);
  const byId=new Map(current.map(p=>[p.id,p]));
  check(order.length===current.length&&new Set(order).size===order.length&&order.every(key=>byId.has(key)),outdated);
  let index=0;
  data.training_plans=data.training_plans.map(p=>p.gym_id===id?byId.get(order[index++]):p);
}
function removePlan(data,id,before) {
  check(same(venuePlansForGym(data,id).find(p=>p.id===before.id),before),outdated);
  const plans=data.training_plans;
  plans.splice(plans.findIndex(p=>p.id===before.id),1);
  if(!plans.length)delete data.training_plans;
}
const planStats = (p,working=venuePlanTotals(p).working) => el('small','venue-plan-stats',
  el('span','',el('b','',String(p.items.length)),' 项 ·'),' ',
  el('span','',el('b','',String(working)),' 正式组'));
// Color is a view-derived calendar rule, not a stored property or a new
// plan category. Pass only the name: a plan's opaque extension fields
// must never be interpreted as a workout's manual color override.
function planName(plan,rules) {
  const mark=el('span','plan-day-mark');
  mark.setAttribute('aria-hidden','true');
  mark.dataset.workoutColor=workoutBadgeColor({name:plan.name},rules);
  return el('strong','plan-day-name',mark,el('span','',plan.name));
}
export function venueGroupHeading(name,src,toggle) {
  const avatar=el('span','venue-group-avatar',gymCover(src));
  avatar.setAttribute('aria-hidden','true');
  return el('div','venue-group-heading',avatar,el('strong','venue-group-label',name),...(toggle?[toggle]:[]));
}

export function appendVenuePlanRows(section,group,rules,openPlan) {
  // A short pair or trio can share a line. Longer directories, titles
  // and counts get a full row each, with no clamping or abbreviation.
  let compact=group.length===2 || group.length===3;
  for(const p of group){
    const {working}=venuePlanTotals(p);
    if(p.name.length>12 || p.items.length>=100 || working>=1000)compact=false;
    const content=el('div','plan-row-content',planName(p,rules),planStats(p,working),el('span','plan-chevron','›'));
    const row=button(content,()=>openPlan(p.id),'plan-row venue-plan-row');
    row.dataset.id=p.id;section.append(row);
  }
  if(compact)section.classList.add('venue-options');
}

function removeIcon() {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const circle=document.createElementNS(svg.namespaceURI,'circle');
  circle.setAttribute('cx','12');circle.setAttribute('cy','12');circle.setAttribute('r','9');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','M7 12h10');
  svg.append(circle,path);return svg;
}

export function mountVenueGroupList({root,current,commit,refresh,openPlan,labelGym,urls,onEmpty}) {
  const scroller=root.closest('main');
  let active=false, groupId=null, gesture=null, repairListeners=null, saving=false;
  const dispose=()=>{gesture?.dispose();gesture=null;repairListeners?.abort();repairListeners=null;};
  const reset=()=>{dispose();active=false;groupId=null;};
  function render() {
    dispose();
    const {data,media}=current(), all=data.training_plans??[];
    if(!all.length){reset();onEmpty();return;}
    const gymIds=gymDisplayOrder(data).map(g=>g.id);
    const byGym=new Map();
    for(const plan of all){if(!byGym.has(plan.gym_id))byGym.set(plan.gym_id,[]);byGym.get(plan.gym_id).push(plan);}
    if(active&&!byGym.has(groupId))reset();
    const ids=[...gymIds,...[...byGym.keys()].filter(id=>id!==null&&!gymIds.includes(id)),null];
    const redraw=new Map();
    for(const id of ids) {
      const group=byGym.get(id);if(!group)continue;
      const section=el('section','venue-gym-group');
      section.dataset.gymId=id??'';
      const toggle=button('',()=>{
        if(saving)return;
        const scroll=scroller?.scrollTop;
        const previous=active?redraw.get(groupId):null;
        const managing=active&&groupId===id;
        dispose();
        active=!managing;groupId=active?id:null;
        // Changing mode only changes the plan rows, not the directory or
        // its decoded covers. Refresh the previous group first when
        // switching directly to another group's management controls.
        if(previous&&previous!==redraw.get(id))previous();
        redraw.get(id)();
        if(scroller&&scroll!==undefined)scroller.scrollTop=scroll;
      },'venue-group-toggle');
      // Only resolve the currently associated gym. A missing or unbound
      // gym uses the same neutral avatar as the gym library, not a snapshot
      // or similarly named venue's photo. The view owns these photo URLs.
      const gym=data.gyms.find(g=>g.id===id);
      const heading=venueGroupHeading(labelGym(data,group[0]),urls.get(media.get(gym?.cover_image)),toggle);
      const groupLabel=heading.querySelector('.venue-group-label');
      groupLabel.id='venue-group-label-'+(id===null?'unbound':'gym-'+id);
      toggle.setAttribute('aria-describedby',groupLabel.id);
      section.append(heading);root.append(section);
      function renderRows(group=venuePlansForGym(current().data,id)) {
        const {data}=current();
        const managing=active&&groupId===id;
        toggle.replaceChildren(managing?'完成':listEditIcon());
        toggle.classList.toggle('plan-link',managing);
        toggle.classList.toggle('plan-more',!managing);
        toggle.setAttribute('aria-label',managing?'完成':'管理');
        section.classList.remove('venue-options','is-managing');
        // Leave the existing heading and its image connected throughout.
        while(section.lastChild!==heading)section.lastChild.remove();
        if(!managing) {
          appendVenuePlanRows(section,group,data.calendar_color_rules??[],id=>{if(!saving){reset();openPlan(id);}});
          return;
        }
        section.classList.add('is-managing');
        const list=el('ol','gym-locations venue-group-management');
        const problem=el('p','gym-order-problem');problem.hidden=true;problem.setAttribute('role','status');
        const live=el('span','gym-order-live');live.setAttribute('role','status');
        section.append(list,problem,live);
        let before=structuredClone(group);
        const order=()=>[...list.children].map(r=>r.dataset.id);
        const announce=t=>{live.textContent=t;};
        const busy=value=>{
          saving=value;
          for(const node of root.querySelectorAll('.venue-group-toggle,.venue-group-delete,.venue-group-manage-row .gym-sort-grip'))node.disabled=value;
          list.setAttribute('aria-busy',String(value));
        };
        const moveNode=(row,next)=>typeof list.moveBefore==='function'?list.moveBefore(row,next):list.insertBefore(row,next);
        async function place(row,next,handle,focus) {
          if(saving||!section.isConnected||row.nextElementSibling===next)return;
          const previous=row.nextElementSibling;
          busy(true);problem.hidden=true;
          moveNode(row,next);
          try{
            const nextOrder=order();
            await commit(draft=>reorderVenueGroup(draft,id,before,nextOrder));
            before=structuredClone(venuePlansForGym(current().data,id));
            if(section.isConnected)announce('第 '+(nextOrder.indexOf(row.dataset.id)+1)+' 项');
          }catch(error){
            if(section.isConnected){moveNode(row,previous);problem.textContent='排序未保存，原顺序已保留。'+error.message;problem.hidden=false;}
          }finally{
            busy(false);
            if(section.isConnected&&focus){handle.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
          }
        }
        // Captured touch drags can suppress the following genuine tap's
        // compatibility click. Apply the same one-gesture repair as the existing
        // plan sorting sheet, bound to this mounted management session.
        repairListeners=new AbortController();
        const signal=repairListeners.signal;
        let touchGrip=false;
        list.addEventListener('pointerdown',e=>{if(e.isPrimary)touchGrip=e.pointerType==='touch';},{signal});
        const armTap=postDragTap(root.closest('#app')??root,{
          active:()=>active&&groupId===id&&section.isConnected&&!root.hidden,
          busy:()=>saving,signal,oneShot:true
        });
        gesture=orderGesture({list,header:root.querySelector('header')??heading,scroller:scroller??root,
          place:(...args)=>{if(touchGrip)armTap();place(...args);},announce,grip:'.gym-sort-grip',singleTouch:true,enabled:()=>!saving&&section.isConnected});
        const localGesture=gesture;
        for(const plan of group){
          const erase=button(removeIcon(),()=>{
            if(saving)return;
            const confirm=sheet('确认删除方案');
            confirm.body.append(el('p','copy','将删除「'+plan.name+'」及其全部训练项，不会更改动作库或训练记录'),
              button('删除方案',()=>confirm.run(async()=>{
                await commit(draft=>removePlan(draft,id,plan));
                confirm.dialog.close();
                if(!venuePlansForGym(current().data,id).length)reset();
                refresh();
              }),'danger primary'));
          },'venue-group-delete');
          erase.setAttribute('aria-label','删除「'+plan.name+'」');
          const caption=el('div','venue-group-caption',el('strong','',plan.name),planStats(plan));
          const row=el('li','gym-sort-item venue-group-manage-row',erase,caption);row.dataset.id=plan.id;
          function nudge(delta) {
            const sibling=delta<0?row.previousElementSibling:row.nextElementSibling;
            if(sibling)place(row,delta<0?sibling:sibling.nextElementSibling,grip,true);
          }
          const grip=button(gripIcon(),()=>{
            if(saving||localGesture.takeClick())return;
            const menu=sheet('移动方案','取消','menu');
            for(const [delta,label,sibling] of [[-1,'向上移',row.previousElementSibling],[1,'向下移',row.nextElementSibling]]){
              const choice=button(label,()=>{menu.dialog.close();nudge(delta);},'menu');
              choice.disabled=!sibling;menu.body.append(choice);
            }
          },'gym-sort-grip');
          grip.setAttribute('aria-label','调整「'+plan.name+'」的顺序');
          grip.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();nudge(e.key==='ArrowUp'?-1:1);}};
          row.append(grip);list.append(row);
        }
      }
      redraw.set(id,renderRows);
      renderRows(group);
    }
  }
  return {render,reset,dispose};
}
