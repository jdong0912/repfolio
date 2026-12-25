import assert from 'node:assert/strict';
import { workoutBadgeColor } from '../app/workout-model.js';

const near=(a,b,message)=>assert(Math.abs(a-b)<=1,message+': '+a+'/'+b);
const center=r=>r.left+r.width/2, middle=r=>r.top+r.height/2;
const palette={
  blue:['#a7bcfa','rgb(167, 188, 250)'],violet:['#cbaaf0','rgb(203, 170, 240)'],
  rose:['#f1a2bc','rgb(241, 162, 188)'],orange:['#f5ad74','rgb(245, 173, 116)'],
  gold:['#e8c96c','rgb(232, 201, 108)'],aqua:['#81c5d3','rgb(129, 197, 211)'],
};
function assertMark(mark,color,note){
  assert(mark,note+' missing calendar-rule mark');
  assert.equal(mark.key,color,note+' rule-selected color');
  assert.equal(mark.variable,palette[color][0],note+' existing selected badge tint');
  assert.equal(mark.background,palette[color][1],note+' painted calendar palette tint');
  assert.equal(mark.hidden,'true');
  near(mark.rect.width,4,note+' marker thickness');
  assert(mark.rect.height>=16&&mark.rect.height<=17,note+' marker height');
}

// One DOM read per viewport. The fixture specifies which groups should
// fit side by side, independent of the classes chosen by the renderer.
export async function assertVenueGroupLayout(groups,{data,ids,width,managing=null,across=[]}){
  const result=await groups.evaluateAll(sections=>sections.map(section=>{
    const rect=n=>n.getBoundingClientRect().toJSON();
    const pseudo=(node,which)=>{
      const s=getComputedStyle(node,which);
      const n=name=>parseFloat(s[name]);
      return {content:s.content,display:s.display,left:n('left'),top:n('top'),width:n('width'),height:n('height'),
        background:s.backgroundColor,pointer:s.pointerEvents};
    };
    const head=section.querySelector('.venue-group-heading'),avatar=head.querySelector('.venue-group-avatar'),
      label=head.querySelector('.venue-group-label'),toggle=head.querySelector('.venue-group-toggle'),hs=getComputedStyle(head);
    if(!avatar||!label)return {id:section.dataset.gymId,missing:true};
    const managed=section.classList.contains('is-managing');
    const rows=[...section.querySelectorAll(managed?'.venue-group-manage-row':'.venue-plan-row')].map(row=>{
      const title=row.querySelector('strong'),stats=row.querySelector('.venue-plan-stats'),right=row.querySelector(managed?'.gym-sort-grip':'.plan-chevron');
      const mark=row.querySelector('.plan-day-mark'),name=title.querySelector('span:last-child')??title,ms=mark&&getComputedStyle(mark);
      const remove=row.querySelector('.venue-group-delete'),style=getComputedStyle(row);
      return {id:row.dataset.id,name:title.textContent,stats:stats.textContent,row:rect(row),title:rect(title),nameRect:rect(name),stat:rect(stats),right:rect(right),
        titleColor:getComputedStyle(title).color,statColor:getComputedStyle(stats).color,
        mark:mark?{rect:rect(mark),key:mark.dataset.workoutColor,background:ms.backgroundColor,variable:ms.getPropertyValue('--strength-badge-selected').trim(),hidden:mark.getAttribute('aria-hidden')}:null,
        statParts:[...stats.children].map(n=>({text:n.textContent,rect:rect(n),lines:n.getClientRects().length})),
        remove:remove?rect(remove):null,before:pseudo(row,'::before'),after:pseudo(row,'::after'),
        border:parseFloat(style.borderBottomWidth),topBorder:parseFloat(style.borderTopWidth)};
    });
    const img=avatar.querySelector('img'),svg=avatar.querySelector('svg.gym-avatar'),icon=toggle.querySelector('.list-edit-icon');
    return {id:section.dataset.gymId,managed,label:label.textContent,section:rect(section),heading:rect(head),
      title:rect(label),avatar:rect(avatar),avatarChild:img?rect(img):svg?rect(svg):null,
      image:img?.getAttribute('src')??null,fallback:!!svg,toggle:rect(toggle),icon:icon?rect(icon):null,
      headBefore:pseudo(head,'::before'),headAfter:pseudo(head,'::after'),
      headingBorder:parseFloat(hs.borderBottomWidth),surface:getComputedStyle(section).backgroundImage,
      radius:parseFloat(getComputedStyle(section).borderRadius),rows,
      overflow:section.scrollWidth-section.clientWidth,globalOverflow:document.documentElement.scrollWidth-innerWidth};
  }));
  assert.deepEqual(result.map(r=>r.id),ids,'stable gym display order/missing/unbound grouping');
  const line=p=>p.content!=='none'&&p.content!=='normal'&&p.display!=='none';
  for(const group of result){
    const note='group '+group.id+' at '+width;
    assert(!group.missing,note+' has no avatar or aligned title');
    const {section:s,heading:h,avatar:a,title:t,toggle:g,rows}=group;
    const gym=data.gyms.find(g=>g.id===group.id), plans=data.training_plans.filter(p=>(p.gym_id??'')===group.id);
    const expectedTitle=group.id===''?'未指定健身房':gym?gym.name:plans[0].gym_name+' · 已删除';
    assert.equal(group.label,expectedTitle,note+' title changed');
    assert.equal(group.managed,group.id===managing);
    assert.deepEqual(rows.map(r=>r.id),plans.map(p=>p.id));
    assert.deepEqual(rows.map(r=>r.name),plans.map(p=>p.name));
    assert.deepEqual(rows.map(r=>r.stats),plans.map(p=>p.items.length+' 项 · '+p.items.reduce((n,i)=>n+i.work_sets,0)+' 正式组'));
    for(const r of rows){
      assert.deepEqual(r.statParts.map(part=>part.text),r.stats.split(' · ').map((text,i)=>i===0?text+' ·':text));
      assert(r.statParts.every(part=>part.lines===1&&part.rect.left>=r.stat.left-1&&part.rect.right<=r.stat.right+1),
        note+' stat words split or escaped their track');
      if(r.stats==='7 项 · 14 正式组')near(r.statParts[0].rect.top,r.statParts[1].rect.top,note+' normal counts fit one line');
      assert.equal(r.titleColor,'rgb(20, 22, 27)',note+' name must remain neutral');
      assert.equal(r.statColor,'rgb(101, 108, 121)',note+' stats must remain muted');
    }
    near(a.width,36,note+' avatar width');near(a.height,36,note+' avatar height');
    near(a.left-h.left,5,note+' padded avatar');
    near(t.left-h.left,51,note+' title aligned after avatar');
    near(h.left,s.left+8,note+' inset header');near(h.width,s.width-16,note+' symmetric inset');
    assert(group.surface.includes('rgb(242, 244, 247)')&&group.surface.includes('plan-traces.svg'),note+' silver venue surface');
    near(group.radius,22,note+' rounded group');
    assert(group.avatarChild&&group.avatarChild.width>0&&group.avatarChild.height>0);
    assert(group.avatarChild.left>=a.left-1&&group.avatarChild.right<=a.right+1&&group.avatarChild.top>=a.top-1&&group.avatarChild.bottom<=a.bottom+1,note+' avatar content escapes');
    if(gym?.cover_image){assert(group.image?.startsWith('blob:')&&!group.fallback,note+' live cover not shown');}
    else assert(group.fallback&&!group.image,note+' neutral fallback must not borrow another gym cover');
    assert(t.right<=g.left+1&&g.width>=44&&g.height>=44&&h.height>=48&&s.right<=width+1&&group.overflow<=1&&group.globalOverflow<=1,note+' group horizontal fit');
    assert(!line(group.headBefore)&&!line(group.headAfter),note+' obsolete A2 branch remains in header');
    assert.equal(group.headingBorder,0,note+' gray band needs no extra divider');
    if(!group.managed){
      const tiled=across.includes(group.id);
      assert(group.icon,note+' retained edit glyph');
      near(center(group.icon),h.right-22,note+' header edit control rail');
      assert(rows[0].row.top>=h.bottom-1&&rows[0].row.top<=h.bottom+4,note+' first row follows band');
      near(center(rows.at(-1).right),center(group.icon),note+' rightmost arrow and edit control align');
      for(let i=0;i<rows.length;i++){
        const r=rows[i],before=r.before;
        const slot=tiled?h.width/rows.length:h.width;
        near(r.row.left,h.left+(tiled?slot*i:0),note+' plan order');near(r.row.width,slot,note+' full slot hit width');
        near(r.title.left-r.row.left,12,note+' shallow marker rail');
        near(r.nameRect.left-r.row.left,tiled?22:25,note+' plan name start rail');
        assertMark(r.mark,workoutBadgeColor({name:plans[i].name},data.calendar_color_rules??[]),note);
        near(r.mark.rect.left,r.title.left,note+' marker aligned in title');
        near(middle(r.mark.rect),middle(r.title),note+' marker centered in title');
        near(center(r.right),r.row.right-22,note+' arrow on its own control rail');
        assert(r.title.top>=r.row.top-1&&r.stat.bottom<=r.row.bottom+1&&r.right.right<=r.row.right+1,note+' outside target');
        if(tiled){
          near(r.row.top,h.bottom,note+' one line of options');
          near(r.row.height,rows[0].row.height,note+' equal target heights');
          near(middle(r.title),middle(r.right),note+' tile title and chevron align');
          near(r.stat.left,r.title.left,note+' tile inset');
          assert(r.row.width>=110&&r.row.height>=76&&r.title.right<=r.right.left+1&&r.title.bottom<r.stat.top&&r.stat.right<=r.row.right+1,note+' tile collision');
        }else{
          near(middle(r.mark.rect),middle(r.row),note+' marker centered in row');
          assert(r.row.height>=44&&r.title.right<=r.stat.left+1&&r.stat.right<=r.right.left+1,note+' row title/stat/chevron collision');
          near(middle(r.stat),middle(r.right),note+' stats and chevron align');
          near(center(r.right),center(group.icon),note+' edit/arrow same horizontal rail');
        }
        assert.equal(r.border,0,note+' no full-width row border');
        assert.equal(r.topBorder,0);
        assert(!line(r.after),note+' obsolete connector remains');
        if(i){
          assert(line(before)&&before.pointer==='none',note+' missing sibling separator');
          if(tiled){
            near(before.left,0,note+' separator between adjacent buttons');
            near(before.width,1,note+' vertical hairline');
            near(before.top,r.row.height*.15,note+' top inset');
            near(before.height,r.row.height*.7,note+' symmetric ends');
            assert.equal(before.background,'rgb(228, 233, 241)',note+' quiet tile separator');
            near(rows[i-1].row.right,r.row.left,note+' continuous targets');
            continue;
          }
          near(before.left,25,note+' separator starts at name rail');
          near(before.top,0,note+' separator only between rows');
          near(before.height,1,note+' thin separator');
          near(before.left+before.width,r.row.width-16,note+' separator ends inset');
          assert.equal(before.background,'rgb(237, 240, 243)',note+' subtle separator');
          near(rows[i-1].row.bottom,r.row.top,note+' no unintended row gap');
        }else assert(!line(before),note+' no outer/first row separator');
      }
    }else{
      for(const r of rows){
        near(r.title.left-r.row.left,46,note+' existing management caption rail');
        assert(r.remove&&r.remove.width>=40&&r.right.width>=40&&r.remove.right<=r.title.left+1&&r.stat.right<=r.right.left+1&&r.right.right<=s.right+1,note+' management hit targets collide');
        assert(!r.mark&&!line(r.before)&&!line(r.after),note+' decorative mark/branch not layered on management controls');
      }
    }
  }
  return result;
}

// Explicit colors independent of the shared matcher assert actual dynamic
// rule priority, case, wildcard and default rather than trusting the DOM key.
export async function assertVenueRuleMark(row,color){
  const mark=await row.locator('.plan-day-mark').evaluate(n=>{
    const s=getComputedStyle(n);return {rect:n.getBoundingClientRect().toJSON(),key:n.dataset.workoutColor,
      background:s.backgroundColor,variable:s.getPropertyValue('--strength-badge-selected').trim(),hidden:n.getAttribute('aria-hidden')};
  });
  assertMark(mark,color,'dynamic calendar rule');
}

export async function traceVenueAvatarURLs(page){
  await page.evaluate(()=>{
    const create=URL.createObjectURL,revoke=URL.revokeObjectURL;
    window.__venueAvatarURLTrace={blobs:new Map(),revoked:[]};
    URL.createObjectURL=function(blob){const url=create.call(URL,blob);window.__venueAvatarURLTrace.blobs.set(url,blob);return url;};
    URL.revokeObjectURL=function(url){window.__venueAvatarURLTrace.blobs.delete(url);window.__venueAvatarURLTrace.revoked.push(url);return revoke.call(URL,url);};
  });
}
export async function assertVenueAvatarBytes(page,group,blob){
  const image=group.locator('.venue-group-avatar img');
  await image.waitFor();await page.waitForFunction(n=>n.complete&&n.naturalWidth>0,await image.elementHandle());
  const url=await image.getAttribute('src');
  const bytes=await page.evaluate(async url=>Array.from(new Uint8Array(await window.__venueAvatarURLTrace.blobs.get(url).arrayBuffer())),url);
  assert.deepEqual(Buffer.from(bytes),Buffer.from(await blob.arrayBuffer()),'group avatar uses exact live cover bytes');
  return url;
}
export async function assertVenueAvatarReleased(page,url){
  await page.waitForFunction(url=>!window.__venueAvatarURLTrace.blobs.has(url),url);
  assert.equal(await page.evaluate(url=>window.__venueAvatarURLTrace.revoked.filter(u=>u===url).length,url),1,'render/suspend releases exactly its own cover URL once');
}
