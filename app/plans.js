import { mountVenuePlans } from './venue-plans.js';
import { slideSegment } from './motion.js';
import { gripIcon, orderGesture, sortIcon } from './list-order.js';
import { postDragTap } from './day-order-sheet.js';
import { newId, check } from './model.js';
import { calendarColor, matchesColorPattern } from './workout-model.js';
import { timedPlanKinds, isTimedPlanKind, planParts, planItemLabel, planCapacity, primaryIdea, selectIdea, pinnedIdea, pinIdea } from './plan-model.js';
import { button, primaryCreate, removeButton, el, input, field, hint, sheet, submit, confirmChange, closeAll } from './ui.js';

const textField = (label, value = '') => {
  const ctl = input(label, value);
  ctl.maxLength = 160; ctl.required = true; ctl.autocomplete = 'off';
  return ctl;
};
function quantity(label, value, min, required=true) {
  const ctl = input(label);
  Object.assign(ctl,{type:'number',inputMode:'numeric',min:String(min),max:'9999',step:'1',required,value:value == null ? '' : String(value)});
  return ctl;
}
function partSelect(value) {
  const select = el('select');
  select.setAttribute('aria-label','主力部位');
  select.required = true;
  select.add(new Option('选择主力部位',''));
  for (const [key,name] of Object.entries(planParts)) select.add(new Option(name,key));
  select.value = value;
  return select;
}
// Format the same workload inline in a day and as separate lines in the cycle.
function workload({working,minutes,conditioningMinutes}) {
  const lines=[];
  if(working || !(minutes || conditioningMinutes))lines.push(['',working,' 正式组']);
  if(minutes)lines.push(['有氧 ',minutes,' 分钟']);
  if(conditioningMinutes)lines.push(['心肺训练 ',conditioningMinutes,' 分钟']);
  return lines;
}
// The plan and calendar share the same ordered name rules. An unmatched
// pure cardio day borrows the cardio color; every other unmatched day
// uses the calendar's default blue. No new choices are saved.
function dayName(day,rules) {
  const stripe=el('span','plan-day-mark');
  stripe.setAttribute('aria-hidden','true');
  const matched=rules.find(rule=>matchesColorPattern(day.name,rule.pattern));
  if(!matched && day.items.length && day.items.every(item=>isTimedPlanKind(item.kind))) stripe.dataset.cardio='';
  else stripe.dataset.workoutColor=calendarColor(matched?.color);
  return el('strong','plan-day-name',stripe,el('span','',day.name));
}
const action = (text, fn) => button(text,fn,'plan-link');
const section = (title, ...controls) => el('div','plan-section',el('h3','',title),...controls);
function menuButton(label, fn) {
  const more=button('⋯',fn,'plan-more');
  more.setAttribute('aria-label',label);more.setAttribute('aria-haspopup','dialog');
  return more;
}
function ideaName(idea,pinned) {
  const label=el('span','plan-choice-name',el('span','',idea.name));
  if (pinned) {
    const ns='http://www.w3.org/2000/svg';
    const pin=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    pin.classList.add('plan-pin');pin.setAttribute('viewBox','0 0 24 24');
    path.setAttribute('d','M7 2h10v2l-1.5 1v5L19 14v2h-6v4l-1 3-1-3v-4H5v-2l3.5-4V5L7 4z');
    path.setAttribute('transform','rotate(35 12 12)');pin.append(path);
    pin.setAttribute('role','img');pin.setAttribute('aria-label','已置顶');
    label.append(pin);
  }
  return label;
}
function sortButton(onSort) {
  const sort=button(sortIcon(),onSort,'plan-sort-trigger');
  sort.setAttribute('aria-label','排序');sort.setAttribute('aria-haspopup','dialog');
  return sort;
}
function listHeading(title, count, onSort, items) {
  const group=el('div','plan-heading-group',el('h3','',title));
  const row=el('div','plan-section',group);
  if (count>1) {
    (items ? group : row).append(sortButton(onSort));
  }
  if (items?.some(item=>item.kind==='strength')) {
    row.classList.add('plan-columns');
    for (const label of ['热身','正式']) row.append(el('span','plan-column-label',label));
  }
  return row;
}
const addRow=(label,fn)=>button('＋ '+label,fn,'plan-list-add');

// Use the same ordered buckets and color keys as the strip. Reserve the
// hairlines first so each share of the painted circumference stays exact.
function capacityRing(entries,total) {
  const ns='http://www.w3.org/2000/svg';
  const ring=document.createElementNS(ns,'svg');
  ring.classList.add('plan-capacity-ring');
  ring.setAttribute('aria-hidden','true');
  ring.setAttribute('viewBox','-60 -60 120 120');
  const radius=53, perimeter=2*Math.PI*radius, gap=1.5;
  const scale=(perimeter-gap*entries.length)/total;
  let offset=gap/2;
  for(const [key,value] of entries) {
    const arc=document.createElementNS(ns,'circle'), length=value*scale;
    arc.dataset.planPart=key;
    arc.setAttribute('r',String(radius));
    arc.setAttribute('stroke-dasharray',length+' '+(perimeter-length));
    arc.setAttribute('stroke-dashoffset',String(-offset));
    ring.append(arc);
    offset+=length+gap;
  }
  return ring;
}
function capacity(days,title) {
  const c=planCapacity(days), stats=el('dl','plan-totals');
  const number=(n)=>el('span','plan-measure',el('b','',String(n)),el('small','',' 组'));
  // One color per body-part key, consistent between cycle and day.
  // Alternatives are a separate allocation bucket, never assigned to an
  // arbitrary individual muscle. Their neutral slate accents are decorative.
  const strip=el('div','plan-capacity-strip');
  strip.setAttribute('aria-hidden','true'); // The existing labeled dl provides every exact value.
  const entries=[...c.parts,...c.choices].sort((a,b)=>b[1]-a[1]);
  if(entries.length>12)strip.classList.add('plan-capacity-dense');
  for(const [key,n] of entries) {
    const choice=c.choices.has(key), label=key.split('|').map(k=>planParts[k]).join(' / ');
    const colorKey=choice?'choice':key;
    const segment=el('span','plan-capacity-segment');
    segment.dataset.planPart=colorKey;
    segment.style.flexGrow=String(n);
    strip.append(segment);
    const dot=el('span','plan-metric-dot');
    dot.dataset.planPart=colorKey;
    dot.setAttribute('aria-hidden','true');
    const text=el('span','plan-metric-label',label);
    if(choice)text.append(el('small','plan-conditional','择一'));
    const name=el('dt','',dot,text);
    stats.append(el('div','plan-metric'+(choice?' plan-metric-choice':''),name,el('dd','',number(n))));
  }
  const total=number(c.working);
  const node=el('section','plan-capacity',section(title,total));
  if(stats.childElementCount){
    // Long alternative labels and large totals need the full reading width.
    if(!c.choices.size && entries.length>=5 && entries.length<=10 && c.working<1000){
      if(c.working>=100)total.classList.add('plan-large-total');
      node.append(capacityRing(entries,c.working));
    }
    node.append(strip,stats);
  }
  return node;
}

// Editors mutate only a private draft. All successful saves go through the
// same revision-checked IndexedDB write as the rest of the catalog.
export function mountPlans(root, current, commit, openPlanWorkout) {
  let mode = 'ideas', dayId = null;
  const ideas = () => current().data.training_ideas ?? [];
  const scroller = root.closest('main');
  const venues=mountVenuePlans(root,current,commit,{refresh:render,openPlanWorkout,tabs});
  function go(fn) { fn(); render(); scroller.scrollTop = 0; }
  function tabs(openVenues=()=>{}) {
    const node=el('div','plan-segments');
    const tab=(key,label,path,select)=>{
      const control=button(label,()=>{
        const changed=mode!==key;
        select();
        if(changed)slideSegment(root.querySelector('.plan-header .plan-segments'));
      });
      control.setAttribute('aria-pressed',String(mode===key));
      const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
      const glyph=document.createElementNS(icon.namespaceURI,'path');
      icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
      glyph.setAttribute('d',path);icon.append(glyph);
      control.prepend(icon);node.append(control);
    };
    tab('ideas','思路','M3 8 12 3 21 8 12 13ZM3 12l9 5 9-5M3 16l9 5 9-5',()=>go(()=>{mode='ideas';dayId=null;}));
    tab('venues','方案','M7 4h10a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM8 2v4m8-4v4M4 9h16M8.5 14.5l2.4 2.3 4.8-4.8',openVenues);
    return node;
  }
  async function change(before, apply, after) {
    await commit(data => {
      const all = data.training_ideas ??= [];
      const index = before ? all.findIndex(i => i.id === before.id) : -1;
      if (before) check(index >= 0 && JSON.stringify(all[index]) === JSON.stringify(before),
        '思路已更新，请关闭并重新打开');
      apply(all,index,data);
      if (!all.length) delete data.training_ideas;
    });
    after?.();
    render();
  }
  function saveIdea(idea, mut, after) { return change(idea,(rows,i) => mut(rows[i]),after); }
  function remove(label, message, fn) {
    confirmChange(message,label,async () => { await fn(); closeAll(); });
  }
  function ideaMenu(idea) {
    const p = sheet('思路操作','关闭','menu');
    const previous=pinnedIdea(current().data)?.id, pinned=previous===idea.id;
    p.body.append(button(pinned?'取消置顶':'置顶',()=>p.run(async()=>{
      await change(idea,(_all,_i,data)=>{
        check(pinnedIdea(data)?.id===previous,'置顶状态已更新，请关闭并重新打开');
        pinIdea(data,pinned?null:idea.id);
      });
      p.dialog.close();
    }),'menu'),button('编辑思路',() => { p.dialog.close(); ideaEditor(idea); },'menu'),
      button('删除思路',() => remove('删除思路','将删除「'+idea.name+'」和其中的全部训练日及训练项。不会更改训练记录',() =>
        change(idea,(all,i,data) => { if(pinnedIdea(data)?.id===idea.id) pinIdea(data,null); all.splice(i,1); selectIdea(data,all[0]?.id ?? null); },() => {dayId=null;})),'menu danger'));
  }
  function ideaEditor(idea) {
    const p = sheet(idea ? '编辑思路' : '新建训练思路');
    const name = textField('思路名称',idea?.name);
    const cycle = quantity('循环天数',idea?.cycle_days,1,false);
    submit(p,[field('思路名称',name),field('循环天数（可选）',cycle),hint('只定义每轮的长度，不安排日期或休息日')], async () => {
      const id = idea?.id ?? newId();
      await change(idea,(all,i,data) => {
        const row = idea ? all[i] : {id,days:[]};
        row.name = name.value.trim();
        if (cycle.value === '') delete row.cycle_days;
        else row.cycle_days = cycle.valueAsNumber;
        if (!idea) { all.push(row); selectIdea(data,id); }
      },() => { dayId = null; });
      p.dialog.close();
    });
  }
  function switchIdea(currentIdea) {
    const p = sheet('切换思路','关闭','picker');
    const pin=pinnedIdea(current().data), all=ideas();
    for (const idea of pin ? [pin,...all.filter(i=>i.id!==pin.id)] : all) {
      const active = idea.id === currentIdea.id;
      const row = button(ideaName(idea,idea.id===pin?.id),() => p.run(async () => {
        if (!active) await change(idea,(_all,_index,data) => selectIdea(data,idea.id),() => {dayId=null;});
        p.dialog.close();
        if (!active) scroller.scrollTop = 0;
      }),'menu plan-choice');
      if (active) row.setAttribute('aria-current','true');
      if (active) row.append(el('span','plan-current','当前使用'));
      p.body.append(row);
    }
  }
  function dayEditor(idea, day) {
    const p = sheet(day ? '重命名训练日' : '添加训练日');
    const name = textField('训练日名称',day?.name);
    submit(p,[field('训练日名称',name)],async () => {
      const id = day?.id ?? newId();
      await saveIdea(idea,i => {
        if (day) i.days.find(d => d.id === id).name = name.value.trim();
        else i.days.push({id,name:name.value.trim(),items:[]});
      },() => {dayId = id;});
      p.dialog.close();
    });
  }
  function dayMenu(idea,day) {
    const p=sheet('训练日操作','关闭','menu');
    p.body.append(button('重命名',()=>{p.dialog.close();dayEditor(idea,day);},'menu'),
      button('删除训练日',()=>remove('删除训练日','将删除「'+day.name+'」及其中的训练项。不会更改训练记录',()=>
        saveIdea(idea,i=>{i.days=i.days.filter(d=>d.id!==day.id);},()=>{dayId=null;})),'menu danger'));
  }
  function itemEditor(idea, day, item) {
    const p = sheet(item ? '编辑训练项' : '添加训练项');
    let kind = item?.kind ?? 'strength';
    const timedName = textField('训练项名称',isTimedPlanKind(item?.kind) ? item.name : '');
    const warm = quantity('热身组',item?.warmup_sets ?? 0,0), work = quantity('正式组',item?.work_sets ?? 1,0);
    const duration = quantity('时长（分钟）',item?.minutes ?? 30,1);
    const initial = item?.directions ?? [{id:newId(),name:'',part:''}];
    const rows = initial.map(d => makeDir(d));
    function makeDir(d) {
      const label = textField('动作名称',d.name);
      return {d,label,part:partSelect(d.part)};
    }
    const fields = el('div','plan-kind-fields');
    const type = el('div','plan-segments');
    const refresh = () => {
      type.replaceChildren(...[['strength','力量'],...Object.entries(timedPlanKinds)].map(([k,label]) => {
        const b = button(label,() => {kind = k;refresh();});
        b.setAttribute('aria-pressed',String(kind === k)); return b;
      }));
      if (isTimedPlanKind(kind)) {fields.replaceChildren(field('训练项名称',timedName),field('时长（分钟）',duration));return;}
      const directions = el('div','');
      for (const [index,row] of rows.entries()) {
        const node = el('div','plan-direction',field('动作名称',row.label),field('主力部位',row.part));
        if (rows.length > 1) node.append(removeButton('移除动作 '+(index+1),() => {rows.splice(index,1);refresh();}));
        directions.append(node);
      }
      directions.append(action('＋ 添加备选动作',() => {
        rows.push(makeDir({id:newId(),name:'',part:rows[0].part.value})); refresh();
        rows.at(-1).label.focus();
      }));
      fields.replaceChildren(directions,el('div','plan-two',field('热身组',warm),field('正式组',work)));
    };
    refresh();
    // Existing kind is preserved; converting kinds would throw away kind-
    // specific fields. New drafts may freely switch between categories.
    const controls = item ? [] : [type];
    submit(p,[...controls,fields],async () => {
      const values = isTimedPlanKind(kind) ? {name:timedName.value.trim(),minutes:duration.valueAsNumber} : {
        warmup_sets:warm.valueAsNumber,work_sets:work.valueAsNumber,
        directions:rows.map(({d,label:dir,part}) => ({...d,name:dir.value.trim(),part:part.value})),
      };
      await saveIdea(idea,i => {
        const items = i.days.find(d => d.id === day.id).items;
        if (item) Object.assign(items.find(o => o.id === item.id),values);
        else items.push({id:newId(),kind,...values});
      });
      p.dialog.close();
    });
    if (item) p.body.append(button('删除训练项',() => remove('删除训练项','只删除此思路内的训练项',() =>
      saveIdea(idea,i => {const d=i.days.find(d => d.id === day.id);d.items=d.items.filter(o=>o.id!==item.id);})), 'menu danger'));
  }
  function reorder(idea,day) {
    const p = sheet(day ? '调整训练项顺序' : '调整训练日显示顺序','完成');
    let before=structuredClone(idea);
    const original = day ? day.items : idea.days;
    const list = el('ol','day-order-list gym-locations plan-sort-list');
    const live = el('span','gym-order-live');
    live.setAttribute('aria-live','polite');
    const announce = text => { live.textContent = text; };
    const bar = p.heading.closest('.bar');
    const ids = () => [...list.children].map(row => row.dataset.id);
    function place(row,next,handle,focus) {
      if(row.nextElementSibling===next || p.dialog.ariaBusy==='true' || !p.dialog.open)return;
      const previous=row.nextElementSibling;
      list.insertBefore(row,next);
      const order=ids();
      // One valid drop (or fallback move) is one atomic write. If storage
      // rejects it, restore the last durable DOM order before surfacing the error.
      let saved=false;
      p.run(async()=>{
        try {
          await saveIdea(before,i=>{
            const parent=day?i.days.find(d=>d.id===day.id):i,prop=day?'items':'days';
            const map=new Map(parent[prop].map(r=>[r.id,r]));parent[prop]=order.map(id=>map.get(id));
          });
          before=structuredClone(ideas().find(i=>i.id===idea.id));
          saved=true;
          announce(row.firstElementChild.textContent+'，第 '+(order.indexOf(row.dataset.id)+1)+' 项');
        } catch(error) {
          list.insertBefore(row,previous);
          announce('未保存排序');
          throw error;
        }
      }).then(()=>{
        if(saved&&focus&&p.dialog.open){handle.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
      });
    }
    let touchGrip=false;
    list.addEventListener('pointerdown',e=>{if(e.isPrimary)touchGrip=e.pointerType==='touch';});
    const armTap=postDragTap(p.dialog);
    const gesture=orderGesture({list,header:bar,scroller:p.dialog,announce,
      place:(...args)=>{if(touchGrip)armTap();place(...args);},
      grip:'.gym-sort-grip',singleTouch:true,enabled:()=>p.dialog.ariaBusy!=='true'});
    p.dialog.addEventListener('close',()=>gesture.dispose(),{once:true});
    for(const entry of original){
      const name=day?planItemLabel(entry):entry.name;
      const row=el('li','gym-sort-item plan-sort-row',el('strong','',name));
      row.dataset.id=entry.id;
      const nudge=delta=>{
        const adjacent=delta<0?row.previousElementSibling:row.nextElementSibling;
        if(adjacent)place(row,delta<0?adjacent:adjacent.nextElementSibling,grip,true);
      };
      const grip=button(gripIcon(),()=>{
        if(gesture.takeClick())return;
        const menu=sheet(day?'移动训练项':'移动训练日','取消','menu');
        for(const [delta,text,neighbor] of [[-1,'向上移',row.previousElementSibling],[1,'向下移',row.nextElementSibling]]){
          const control=button(text,()=>{menu.dialog.close();nudge(delta);},'menu');
          control.disabled=!neighbor;
          menu.body.append(control);
        }
      },'gym-sort-grip');
      grip.setAttribute('aria-label','调整 '+name+' 的顺序');
      grip.onkeydown=event=>{
        if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
        event.preventDefault();
        nudge(event.key==='ArrowUp'?-1:1);
      };
      row.append(grip);
      list.append(row);
    }
    p.body.append(list,live);
  }

  function render() {
    if(mode==='venues'){venues.render();return;}
    venues.suspend();
    const all = ideas(), idea = primaryIdea(current().data);
    const day=idea?.days.find(d=>d.id===dayId);
    if (!day) dayId=null;
    const title=el('h1','',day && mode==='ideas'?day.name:'计划');
    title.id='plans-heading';title.tabIndex=-1;
    const header=el('header','plan-header'),intro=el('div','plan-day-intro');
    if (day && mode==='ideas') {
      header.append(button('‹ '+idea.name,()=>go(()=>{dayId=null;}),'plan-back'));
      intro.append(el('div','heading',title,menuButton('训练日操作',()=>dayMenu(idea,day))));
      const cap=planCapacity([day]);
      const summary=workload(cap).map(line=>line.join('')).join(' · ');
      intro.append(el('p','plan-meta',day.items.length+' 个训练项 · '+summary+(cap.warmup?' · 热身 '+cap.warmup+' 组':'')));
    } else {
      const tools=el('div','');
      if(mode==='ideas'){
        tools.append(primaryCreate('新建训练思路',()=>ideaEditor(null)));
      }
      header.append(el('div','heading',title,tools),tabs(()=>go(()=>{mode='venues';dayId=null;})));
    }
    root.replaceChildren(header);
    if(day && mode==='ideas')root.append(intro);
    if(!idea){root.append(el('div','plan-empty',el('strong','','还没有训练思路'),action('创建训练思路',()=>ideaEditor(null))));return;}
    if(!day){
      const pinned=pinnedIdea(current().data)?.id===idea.id;
      const label=ideaName(idea,pinned), heading=el('h2','',label);
      if (all.length>1) {
        const toggle=button(label,()=>switchIdea(idea),'plan-switch');
        toggle.setAttribute('aria-label','切换思路：'+idea.name+(pinned?'，已置顶':''));
        toggle.setAttribute('aria-haspopup','dialog');
        heading.replaceChildren(toggle);
      }
      const name=el('div','plan-name',heading,menuButton('思路操作',()=>ideaMenu(idea)));
      const meta=el('p','plan-meta',(idea.cycle_days ? '每 '+idea.cycle_days+' 天一循环 · ' : '')+idea.days.length+' 个训练日');
      root.append(el('div','plan-intro',el('div','plan-identity',name,meta),el('span','plan-art')));
      for(const d of idea.days) {
        const stats=el('small','plan-row-stats');
        for(const [prefix,n,unit] of workload(planCapacity([d])))
          stats.append(el('span','',prefix,el('b','',String(n)),unit));
        const content=el('div','plan-row-content',dayName(d,current().data.calendar_color_rules??[]),stats,el('span','plan-chevron','›'));
        root.append(button(content,()=>go(()=>{dayId=d.id;}),'plan-row plan-day-row'));
      }
      if(!idea.days.length)root.append(hint('尚未添加训练日'));
      const actions=el('div','plan-overview-actions',addRow('添加训练日',()=>dayEditor(idea,null)));
      if(idea.days.length>1)actions.append(sortButton(()=>reorder(idea,null)));
      root.append(actions,capacity(idea.days,'每循环正式组容量'));
    } else {
      root.append(listHeading('训练项',day.items.length,()=>reorder(idea,day),day.items));
      day.items.forEach((item,idx)=>{
        const parts=isTimedPlanKind(item.kind)?[]:[...new Set(item.directions.map(d=>d.part))];
        const sub=el('small','plan-item-part',parts.length?parts.map(key=>planParts[key]).join(' / '):timedPlanKinds[item.kind]);
        if(parts.length)sub.dataset.planPart=parts.length===1?parts[0]:'choice';
        const copy=el('div','plan-item-copy',el('small','plan-ordinal',String(idx+1).padStart(2,'0')),el('div','',el('strong','',planItemLabel(item)),sub));
        const content=el('div','plan-columns',copy);
        if(item.kind==='strength')content.append(el('span','plan-warm',String(item.warmup_sets)),el('strong','',String(item.work_sets)));
        else content.append(el('span','plan-minutes',item.minutes+' 分钟'));
        root.append(button(content,()=>itemEditor(idea,day,item),'plan-row plan-exercise'));
      });
      if(!day.items.length)root.append(hint('尚未添加训练项'));
      root.append(addRow('添加训练项',()=>itemEditor(idea,day,null)),capacity([day],'正式组容量'));
    }
  }
  render();
  return {openFromGym(id,restore){
    mode='venues';venues.openFromGym(id,restore);
    root.querySelector('#plans-heading')?.focus({preventScroll:true});
  },refresh(){if(mode==='venues'){if(root.hidden)venues.suspend();else render();}},reset(){venues.reset();mode='ideas';dayId=null;render();}};
}
