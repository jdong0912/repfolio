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
