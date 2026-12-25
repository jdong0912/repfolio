import assert from 'node:assert/strict';

const near=(a,b,message)=>assert(Math.abs(a-b)<=1,message+': '+a+'/'+b);

// One actual DOM read per viewport. Check geometry of generated CSS lines as
// well as row/heading content: thin connectors, not a full-width separator.
export async function assertVenueGroupLayout(groups,{data,ids,width,managing=null}){
  const result=await groups.evaluateAll(sections=>sections.map(section=>{
    const rect=n=>n.getBoundingClientRect().toJSON();
    const pseudo=(node,which)=>{
      const s=getComputedStyle(node,which);
      const n=name=>parseFloat(s[name]);
      return {content:s.content,display:s.display,left:n('left'),top:n('top'),width:n('width'),height:n('height'),
        background:s.backgroundColor,pointer:s.pointerEvents};
    };
    const head=section.querySelector('.venue-group-heading'),avatar=head.querySelector('.venue-group-avatar'),
      label=head.querySelector('.venue-group-label'),toggle=head.querySelector('.venue-group-toggle');
    if(!avatar||!label)return {id:section.dataset.gymId,missing:true};
    const managed=section.classList.contains('is-managing');
    const rows=[...section.querySelectorAll(managed?'.venue-group-manage-row':'.venue-plan-row')].map(row=>{
      const title=row.querySelector('strong'),stats=row.querySelector('.venue-plan-stats'),right=row.querySelector(managed?'.gym-sort-grip':'.plan-chevron');
      const remove=row.querySelector('.venue-group-delete'),style=getComputedStyle(row);
      return {id:row.dataset.id,name:title.textContent,stats:stats.textContent,row:rect(row),title:rect(title),stat:rect(stats),right:rect(right),
        statParts:[...stats.children].map(n=>({text:n.textContent,rect:rect(n),lines:n.getClientRects().length})),
        remove:remove?rect(remove):null,vertical:pseudo(row,'::before'),horizontal:pseudo(row,'::after'),
        border:parseFloat(style.borderBottomWidth),topBorder:parseFloat(style.borderTopWidth)};
    });
    const img=avatar.querySelector('img'),svg=avatar.querySelector('svg.gym-avatar');
    return {id:section.dataset.gymId,managed,label:label.textContent,section:rect(section),heading:rect(head),
      title:rect(label),avatar:rect(avatar),avatarChild:img?rect(img):svg?rect(svg):null,
      image:img?.getAttribute('src')??null,fallback:!!svg,toggle:rect(toggle),vertical:pseudo(head,'::after'),
      headingBorder:parseFloat(getComputedStyle(head).borderBottomWidth),rows,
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
    }
    near(a.width,36,note+' avatar width');near(a.height,36,note+' avatar height');
    near(a.left,h.left,note+' avatar on page gutter');
    near(t.left-h.left,46,note+' aligned title left rail');
    assert(group.avatarChild&&group.avatarChild.width>0&&group.avatarChild.height>0);
    assert(group.avatarChild.left>=a.left-1&&group.avatarChild.right<=a.right+1&&group.avatarChild.top>=a.top-1&&group.avatarChild.bottom<=a.bottom+1,note+' avatar content escapes');
    if(gym?.cover_image){assert(group.image?.startsWith('blob:')&&!group.fallback,note+' live cover not shown');}
    else assert(group.fallback&&!group.image,note+' neutral fallback must not borrow another gym cover');
    assert(t.right<=g.left+1&&g.width>=44&&g.height>=44&&s.right<=width+1&&group.overflow<=1&&group.globalOverflow<=1,note+' group horizontal fit');
    assert.equal(group.headingBorder,group.managed?1:0,note+' normal divider removed, management retained');
    if(!group.managed){
      const v=group.vertical;
      assert(line(v)&&v.pointer==='none',note+' missing decorative avatar branch');
      near(v.left,a.left+a.width/2-h.left,note+' avatar branch axis');
      near(v.top,a.bottom-h.top,note+' branch begins at avatar bottom');
      near(v.width,1,note+' avatar branch thickness');near(v.top+v.height,h.height,note+' branch reaches first row');
      assert(v.background!=='rgba(0, 0, 0, 0)',note+' transparent branch');
      near(rows[0].row.top,h.bottom,note+' first row follows heading');
      for(let i=0;i<rows.length;i++){
        const r=rows[i],last=i===rows.length-1,V=r.vertical,H=r.horizontal;
        near(r.title.left,t.left,note+' row label on title rail');
        assert(r.row.height>=44&&r.title.right<=r.stat.left+1&&r.stat.right<=r.right.left+1&&r.right.right<=s.right+1,note+' row title/stat/chevron collision');
        near(r.stat.top+r.stat.height/2,r.right.top+r.right.height/2,note+' stats and chevron align');
        assert.equal(r.border,0,note+' normal row must not retain full horizontal divider');
        assert.equal(r.topBorder,0);
        assert(line(V)&&line(H)&&V.pointer==='none'&&H.pointer==='none',note+' missing or interactive row decoration');
        near(V.width,1,note+' branch stroke');near(H.height,1,note+' connector stroke');
        near(V.left+r.row.left,a.left+a.width/2,note+' vertical axis continues');
        near(H.left+r.row.left,a.left+a.width/2,note+' connector begins at axis');
        near(V.top,0,note+' vertical begins at row top');
        near(V.height,last?r.row.height/2:r.row.height,note+' vertical stops at last row center');
        near(H.top,r.row.height/2,note+' connector at row center');near(H.width,15,note+' thin connector length');
        assert(H.left+r.row.left+H.width<r.title.left-3,note+' connector extends into text');
        assert.equal(V.background,v.background);assert.equal(H.background,v.background);
        if(i)near(rows[i-1].row.bottom,r.row.top,note+' branch not continuous between rows');
      }
    }else{
      assert(!line(group.vertical),note+' management must not cover delete controls with a branch');
      for(const r of rows){
        near(r.title.left,t.left,note+' management caption on title rail');
        assert(r.remove&&r.remove.width>=40&&r.right.width>=40&&r.remove.right<=r.title.left+1&&r.stat.right<=r.right.left+1&&r.right.right<=s.right+1,note+' management hit targets collide');
        assert(!line(r.vertical)&&!line(r.horizontal),note+' decorative connectors remain during management');
      }
    }
  }
  return result;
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
