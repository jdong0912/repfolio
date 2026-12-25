import assert from 'node:assert/strict';

// All these surfaces use the same catalog browser. Preserve the legacy
// four-facet proportions while checking the scoped picker fills three equal
// tracks; inspect actual layout (including child content and dividers).
export async function assertCatalogFilterLayout(page,bar,count,{selectedLongBrand=false,selectedType=false}={}) {
  const prior=page.viewportSize();
  try {
    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:844});
      const result=await bar.evaluate(node=>{
        const rect=e=>{const {left,right,width,top,bottom,height}=e.getBoundingClientRect();return {left,right,width,top,bottom,height};};
        const tracks=[...node.children].map(box=>{
          const action=box.querySelector('button:first-of-type'),label=action.querySelector('.clip'),reset=box.querySelector('.reset');
          const before=getComputedStyle(box,'::before');
          const children=[...action.children].map(rect).filter(r=>r.width>0&&r.height>0);
          return {box:rect(box),action:rect(action),children,label:rect(label),labelScroll:label.scrollWidth,labelClient:label.clientWidth,
            reset:reset?rect(reset):null,selected:box.classList.contains('selected'),
            divider:{content:before.content,width:parseFloat(before.width),height:parseFloat(before.height),left:parseFloat(before.left)}};
        });
        return {bar:rect(node),tracks,overflow:node.scrollWidth-node.clientWidth};
      });
      const names=await bar.locator(':scope > div > button:first-of-type').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')));
      const expected=count===2?['城市','器械']:count===3?['类型','部位','品牌']:['类型','部位','健身房','品牌'];
      if(selectedLongBrand){assert.match(names.at(-1),/^品牌，/);assert.deepEqual(names.slice(0,-1),expected.slice(0,-1));}
      else if(selectedType){assert.equal(names[0],'类型，器械');assert.deepEqual(names.slice(1),expected.slice(1));}
      else assert.deepEqual(names,expected);
      assert.equal(result.tracks.length,count);
      const tracks=result.tracks, widths=tracks.map(r=>r.box.width),total=widths.reduce((a,b)=>a+b,0);
      const weights=count===2?[1,1]:count===3?[1,1,1]:selectedType?[1.55,.92,1.22,.96]:[1,1,1.2,1];
      const divisor=weights.reduce((a,b)=>a+b,0);
      for(let i=0;i<count;i++){
        const track=tracks[i],expectedWidth=count===4&&selectedType&&total*weights[0]/divisor<86?(i===0?86:(total-86)*weights[i]/(divisor-weights[0])):total*weights[i]/divisor;
        assert(Math.abs(widths[i]-expectedWidth)<=1.5,'facet '+i+' width mismatch at '+width+': '+JSON.stringify(widths));
        assert(track.box.left>=result.bar.left-1&&track.box.right<=result.bar.right+1&&result.overflow<=1);
        assert(track.action.left>=track.box.left-1&&track.action.right<=track.box.right+1);
        if(track.selected){
          // The long label remains clipped within its reserved clickable
          // track and the independent reset control is still tappable.
          assert((i===count-1&&selectedLongBrand)||(i===0&&selectedType));
          if(selectedLongBrand)assert(track.labelScroll>track.labelClient,'long selected brand must truncate');
          assert(track.reset&&track.reset.width>=20&&track.reset.height>=40&&track.action.right<=track.reset.left+1&&track.reset.right<=track.box.right+1);
        }else{
          assert(track.children.length>=2);
          const contentLeft=Math.min(...track.children.map(r=>r.left)),contentRight=Math.max(...track.children.map(r=>r.right));
          assert(Math.abs((contentLeft+contentRight)/2-(track.box.left+track.box.right)/2)<=3,
            'facet content not centered at '+width+' index '+i);
        }
        if(i){
          const expectedDivider=(tracks[i-1].box.right+track.box.left)/2;
          assert.equal(track.divider.content,'""');
          assert.equal(track.divider.width,1);assert.equal(track.divider.height,19);
          assert(Math.abs(track.box.left+track.divider.left+track.divider.width/2-expectedDivider)<=1,
            'divider not centered in gap at '+width+' index '+i);
        }
      }
    }
  }finally{await page.setViewportSize(prior);}
}

// Scope the native scrollbar to the physical sheet edge while the reading/
// touch rail remains inset. Account for a classic scrollbar's own width;
// native overlay indicators are OS-painted, not DOM-inspectable.
export async function assertWorkoutPickerScrollRail(page,panel,{options=false,requireOverflow=false}={}) {
  const prior=page.viewportSize();
  try {
    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:844});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const data=await panel.evaluate((d,options)=>{
        const p=d.querySelector(options?'.workout-picker-options':'.workout-picker-list');
        const rail=d.querySelector(options?'.bar':'.workout-picker-search');
        const footer=d.querySelector('.workout-picker-footer');
        const rect=n=>n.getBoundingClientRect(),D=rect(d),P=rect(p),R=rect(rail),s=getComputedStyle(p);
        const rightInset=parseFloat(getComputedStyle(d).paddingInlineEnd);
        const classic=p.offsetWidth-p.clientWidth;
        const rows=[...p.querySelectorAll(options?'.menu':'.row,.workout-use-option')].map(n=>rect(n).toJSON());
        const controls=[...p.querySelectorAll('.row .arrow,.workout-use-option input')].map(n=>rect(n).toJSON());
        p.scrollLeft=1000;const horizontalTravel=p.scrollLeft;p.scrollLeft=0;
        return {dialog:D.toJSON(),port:P.toJSON(),rail:R.toJSON(),footer:footer?.getBoundingClientRect().toJSON(),
          rightInset,classic,contentRight:R.right-classic,rows,controls,
          paddingEnd:parseFloat(s.paddingInlineEnd),overflowY:s.overflowY,scrollbarWidth:s.scrollbarWidth,
          overflowX:p.scrollWidth-p.clientWidth,horizontalTravel,dialogOverflow:d.scrollWidth-d.clientWidth,
          verticalTravel:p.scrollHeight-p.clientHeight};
      },options);
      assert(Math.abs(data.port.right-data.dialog.right)<=1&&data.rightInset>=16&&
        Math.abs(data.paddingEnd-data.rightInset)<=1,'native scroll indicator must use sheet edge '+width+': '+JSON.stringify(data));
      assert.equal(data.overflowY,'auto');
      assert.notEqual(data.scrollbarWidth,'none');
      assert(data.overflowX<=1&&data.horizontalTravel===0&&data.dialogOverflow<=1,'picker must retain vertical-only scroll at '+width);
      assert(data.rows.length>0);
      assert(data.rows.every(r=>r.left>=data.rail.left-1&&r.right<=data.contentRight+1),'row rail overlaps scroll indicator at '+width);
      assert(data.rows.some(r=>Math.abs(r.right-data.contentRight)<=1),'reading rail should retain existing inset at '+width);
      if(!options){
        assert(data.footer&&Math.abs(data.rail.right-data.footer.right)<=1&&Math.abs(data.rail.left-data.footer.left)<=1);
        assert(data.controls.length>0&&data.controls.every(r=>data.port.right-r.right>=data.rightInset-1),'control crosses native indicator rail at '+width);
      }
      if(requireOverflow)assert(data.verticalTravel>100,'fixture must actually overflow vertically at '+width);
    }
  }finally{await page.setViewportSize(prior);}
}

// Reuse actual cable/ordinary expandable rows so a real scroll and selection
// is exercised, without changing the caller's eventual picked set.
export async function exerciseWorkoutPickerScrollRail(page,panel,engine) {
  const port=panel.locator('.workout-picker-list');
  const row=id=>port.locator('.row[data-equipment-id="'+id+'"]');
  for(const id of ['e0','e1','cs'])await row(id).tap();
  await assertWorkoutPickerScrollRail(page,panel,{requireOverflow:true});
  const geometry=()=>panel.evaluate(d=>{
    const rect=n=>n.getBoundingClientRect().toJSON();
    return [...d.querySelectorAll('.workout-picker-search,.catalog-filters,.workout-picker-footer')].map(rect);
  });
  await port.evaluate(n=>n.scrollTop=0);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const fixed=await geometry();
  const checkbox=port.locator('.workout-choice:has(.row[data-equipment-id=cs]) input[type=checkbox]:enabled').last();
  assert(await checkbox.count()===1);
  if(engine==='chromium'){
    const b=await port.boundingBox();assert(b);
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.wheel(0,Math.min(700,b.height*1.5));
    await page.waitForFunction(n=>n.scrollTop>50,await port.elementHandle());
  }else{
    // WPE Playwright does not reliably synthesize native wheel/scrollbar
    // gestures; scroll the actual distant checkbox into view before tapping.
    await checkbox.scrollIntoViewIfNeeded();
    assert(await port.evaluate(n=>n.scrollTop)>50);
  }
  assert.deepEqual(await geometry(),fixed,'search, filters and footer stay fixed while only picker list scrolls');
  assert.equal(await checkbox.isChecked(),false);
  await checkbox.tap();assert.equal(await checkbox.isChecked(),true);
  await checkbox.tap();assert.equal(await checkbox.isChecked(),false);
  assert.deepEqual(await geometry(),fixed,'checkbox interaction must not move search or footer');
  if(process.env.PICKER_RAIL_SHOTS)await page.screenshot({path:process.env.PICKER_RAIL_SHOTS+'/'+engine+'-picker-scroll-'+await panel.locator('.catalog-filters > div').count()+'.png'});
  for(const id of ['cs','e1','e0'])await row(id).tap();
  await port.evaluate(n=>n.scrollTop=0);
}
