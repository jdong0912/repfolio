import { sortIcon } from './list-order.js';
import { newId, check } from './model.js';
import { planParts, planCapacity, primaryIdea, selectIdea } from './plan-model.js';
import { button, removeButton, el, input, field, hint, sheet, submit, confirmChange, closeAll } from './ui.js';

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
const short = (day) => {
  const c = planCapacity([day]);
  return [c.working || !c.minutes ? c.working + ' 正式组' : '',c.minutes ? '有氧 ' + c.minutes + ' 分钟' : ''].filter(Boolean).join(' · ');
};
const action = (text, fn) => button(text,fn,'plan-link');
const section = (title, ...controls) => el('div','plan-section',el('h3','',title),...controls);
function menuButton(label, fn) {
  const more=button('⋯',fn,'plan-more');
  more.setAttribute('aria-label',label);more.setAttribute('aria-haspopup','dialog');
  return more;
}
function listHeading(title, count, onSort) {
  const row=section(title);
  if (count>1) {
    const sort=button(sortIcon(),onSort,'plan-sort-trigger');
    sort.setAttribute('aria-label','排序');sort.setAttribute('aria-haspopup','dialog');
    row.append(sort);
  }
  return row;
}
const addRow=(label,fn)=>button('＋ '+label,fn,'plan-list-add');
function capacity(days,title) {
  const c=planCapacity(days), stats=el('dl','plan-totals');
  const number=(n)=>el('span','plan-measure',el('b','',String(n)),el('small','',' 组'));
  function metric(label,n,choice=false) {
    const name=el('dt','',label);
    if(choice)name.append(el('small','plan-conditional','择一'));
    stats.append(el('div','plan-metric'+(choice?' plan-metric-choice':''),name,el('dd','',number(n))));
  }
  for(const [p,n] of c.parts)metric(planParts[p],n);
  for(const [key,n] of c.choices)metric(key.split('|').map(k=>planParts[k]).join(' / '),n,true);
  const node=el('section','plan-capacity',section(title,number(c.working)));
  if(stats.childElementCount)node.append(stats);
  return node;
}

// Editors mutate only a private draft. All successful saves go through the
// same revision-checked IndexedDB write as the rest of the catalog.
export function mountPlans(root, current, commit) {
  let mode = 'ideas', dayId = null;
  const ideas = () => current().data.training_ideas ?? [];
  const scroller = root.closest('main');
  function go(fn) { fn(); render(); scroller.scrollTop = 0; }
  async function change(before, apply, after) {
    await commit(data => {
      const all = data.training_ideas ??= [];
      const index = before ? all.findIndex(i => i.id === before.id) : -1;
      if (before) check(index >= 0 && JSON.stringify(all[index]) === JSON.stringify(before),
        '思路已更新，请取消并重新打开');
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
    p.body.append(button('编辑思路',() => { p.dialog.close(); ideaEditor(idea); },'menu'),
      button('删除思路',() => remove('删除思路','将删除「'+idea.name+'」和其中的全部训练日及训练项。不会更改训练记录',() =>
        change(idea,(all,i,data) => { all.splice(i,1); selectIdea(data,all[0]?.id ?? null); },() => {dayId=null;})),'menu danger'));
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
    for (const idea of ideas()) {
      const active = idea.id === currentIdea.id;
      const row = button(el('span','plan-choice-name',idea.name),() => p.run(async () => {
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
    const name = textField('训练项名称',item?.name);
    const warm = quantity('热身组',item?.warmup_sets ?? 0,0), work = quantity('正式组',item?.work_sets ?? 1,0);
    const duration = quantity('时长（分钟）',item?.minutes ?? 30,1);
    const initial = item?.directions ?? [{id:newId(),name:'',part:''}];
    const rows = initial.map(d => makeDir(d));
    function makeDir(d) {
      const label = textField('方向名称',d.name);
      label.placeholder = '方向名称';
      return {d,label,part:partSelect(d.part)};
    }
    const fields = el('div','plan-kind-fields');
    const type = el('div','plan-segments');
    const refresh = () => {
      type.replaceChildren(...[['strength','力量'],['cardio','有氧']].map(([k,label]) => {
        const b = button(label,() => {kind = k;refresh();});
        b.setAttribute('aria-pressed',String(kind === k)); return b;
      }));
      if (kind === 'cardio') {fields.replaceChildren(field('时长（分钟）',duration));return;}
      const add = action('＋ 添加备选方向',() => {
        if (rows.length === 1 && !rows[0].label.value) rows[0].label.value = name.value;
        rows.push(makeDir({id:newId(),name:'',part:rows[0].part.value})); refresh();
        rows.at(-1).label.focus();
      });
      const directions = el('div','');
      if (rows.length === 1) {
        const row=rows[0];
        if (row.label.value && row.label.value !== name.value) directions.append(field('方向名称',row.label));
        directions.append(field('主力部位',row.part),add);
      }
      else {
        directions.append(section('备选方向',add));
        for (const [index,row] of rows.entries()) {
          const drop = removeButton('移除备选方向 '+(index+1),() => {rows.splice(index,1);refresh();});
          directions.append(el('div','plan-direction',field('方向名称',row.label),field('主力部位',row.part),drop));
        }
      }
      fields.replaceChildren(directions,el('div','plan-two',field('热身组',warm),field('正式组',work)));
    };
    refresh();
    // Existing kind is preserved; converting kinds would throw away kind-
    // specific fields. New drafts may freely switch between the two.
    const controls = item ? [] : [type];
    submit(p,[...controls,field('训练项名称',name),fields],async () => {
      const label = name.value.trim();
      const values = kind === 'cardio' ? {minutes:duration.valueAsNumber} : {
        warmup_sets:warm.valueAsNumber,work_sets:work.valueAsNumber,
        directions:rows.map(({d,label:dir,part}) => ({...d,name:rows.length === 1 && (!dir.value.trim() || dir.value === item?.name) ? label : dir.value.trim(),part:part.value})),
      };
      await saveIdea(idea,i => {
        const items = i.days.find(d => d.id === day.id).items;
        if (item) Object.assign(items.find(o => o.id === item.id),{name:label,...values});
        else items.push({id:newId(),kind,name:label,...values});
      });
      p.dialog.close();
    });
    if (item) p.body.append(button('删除训练项',() => remove('删除训练项','只删除此思路内的训练项',() =>
      saveIdea(idea,i => {const d=i.days.find(d => d.id === day.id);d.items=d.items.filter(o=>o.id!==item.id);})), 'menu danger'));
  }
  function reorder(idea,day) {
    const p = sheet(day ? '调整训练项顺序' : '调整训练日显示顺序');
    const original = day ? day.items : idea.days, ids = original.map(r=>r.id), byId = new Map(original.map(r=>[r.id,r]));
    const list = el('div','');
    function draw() {
      list.replaceChildren();
      ids.forEach((id,idx) => {
        const name=byId.get(id).name;
        const move=(by,dir) => {
          const b=button(dir,() => { [ids[idx],ids[idx+by]]=[ids[idx+by],ids[idx]];draw(); },'plan-link');
          b.disabled=idx+by<0 || idx+by>=ids.length; b.setAttribute('aria-label',name+' '+dir); return b;
        };
        list.append(el('div','plan-sort-row',el('strong','',name),move(-1,'上移'),move(1,'下移')));
      });
    }
    draw();
    p.body.append(list,button('保存排序',()=>p.run(async()=>{
      await saveIdea(idea,i => {
        const parent=day?i.days.find(d=>d.id===day.id):i, prop=day?'items':'days';
        const map=new Map(parent[prop].map(r=>[r.id,r]));parent[prop]=ids.map(id=>map.get(id));
      });p.dialog.close();
    }),'primary'));
  }
  function render() {
    const all = ideas(), idea = primaryIdea(current().data);
    const day=idea?.days.find(d=>d.id===dayId);
    if (!day) dayId=null;
    const title=el('h1','',day && mode==='ideas'?day.name:'计划');
    title.id='plans-heading';title.tabIndex=-1;
    const header=el('header','plan-header'),intro=el('div','plan-day-intro');
    if (day && mode==='ideas') {
      header.classList.add('plan-day-header');
      header.append(button('‹ '+idea.name,()=>go(()=>{dayId=null;}),'plan-back'));
      intro.append(el('div','heading',title,menuButton('训练日操作',()=>dayMenu(idea,day))));
      const cap=planCapacity([day]);
      intro.append(el('p','plan-meta',day.items.length+' 个训练项 · '+short(day)+(cap.warmup?' · 热身 '+cap.warmup+' 组':'')));
    } else {
      const tools=el('div','');
      if(mode==='ideas'){
        const plus=button('＋',()=>ideaEditor(null),'plan-add');plus.setAttribute('aria-label','新建训练思路');tools.append(plus);
      }
      const tabs=el('div','plan-segments');
      for (const [key,label] of [['ideas','训练思路'],['venues','场馆方案']]){
        const b=button(label,()=>go(()=>{mode=key;dayId=null;}));b.setAttribute('aria-pressed',String(mode===key));tabs.append(b);
      }
      header.append(el('div','heading',title,tools),tabs);
    }
    root.replaceChildren(header);
    if(day && mode==='ideas')root.append(intro);
    if(mode==='venues'){root.append(el('p','plan-empty','暂无场馆方案'));return;}
    if(!idea){root.append(el('div','plan-empty',el('strong','','还没有训练思路'),action('创建训练思路',()=>ideaEditor(null))));return;}
    if(!day){
      const heading=el('h2','',idea.name);
      if (all.length>1) {
        const toggle=button(el('span','plan-choice-name',idea.name),()=>switchIdea(idea),'plan-switch');
        toggle.append(el('span','workout-month-chevron'));
        toggle.setAttribute('aria-label','切换思路：'+idea.name);
        toggle.setAttribute('aria-haspopup','dialog');
        heading.replaceChildren(toggle);
      }
      root.append(el('div','plan-intro',el('div','plan-name',heading,menuButton('思路操作',()=>ideaMenu(idea))),
        el('p','plan-meta',(idea.cycle_days ? '每 '+idea.cycle_days+' 天一循环 · ' : '')+idea.days.length+' 个训练日')),
        listHeading('训练日',idea.days.length,()=>reorder(idea,null)));
      for(const d of idea.days)root.append(button(el('div','plan-row-content',el('strong','',d.name),el('small','plan-row-stats',...short(d).split(' · ').map(label=>el('span','',label))),el('span','plan-chevron','›')),()=>go(()=>{dayId=d.id;}),'plan-row'));
      if(!idea.days.length)root.append(hint('尚未添加训练日'));
      root.append(addRow('添加训练日',()=>dayEditor(idea,null)),capacity(idea.days,'每循环正式组容量'));
    } else {
      root.append(listHeading('训练项',day.items.length,()=>reorder(idea,day)));
      if(day.items.some(i=>i.kind==='strength'))root.append(el('div','plan-columns plan-column-names',el('span','',''),el('span','','热身'),el('span','','正式')));
      day.items.forEach((item,idx)=>{
        const sub=item.kind==='strength'?(item.directions.length>1?item.directions.map(d=>d.name).join(' / ')+' · 择一':[item.directions[0].name===item.name?'':item.directions[0].name,planParts[item.directions[0].part]].filter(Boolean).join(' · ')):'有氧';
        const copy=el('div','plan-item-copy',el('small','plan-ordinal',String(idx+1).padStart(2,'0')),el('div','',el('strong','',item.name),el('small','',sub)));
        const content=el('div','plan-columns',copy);
        if(item.kind==='strength')content.append(el('span','plan-warm',String(item.warmup_sets)),el('strong','',String(item.work_sets)));
        else content.append(el('span','plan-minutes',item.minutes+' 分钟'));
        root.append(button(content,()=>itemEditor(idea,day,item),'plan-row'));
      });
      if(!day.items.length)root.append(hint('尚未添加训练项'));
      root.append(addRow('添加训练项',()=>itemEditor(idea,day,null)),capacity([day],'正式组容量'));
    }
  }
  render();
  return {reset(){mode='ideas';dayId=null;render();}};
}
