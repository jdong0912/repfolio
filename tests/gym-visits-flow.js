import assert from 'node:assert/strict';
import { join } from 'node:path';
import { testDevice } from './test-device.js';
import { fixture } from './fixture.js';
import { pack } from '../app/archive.js';
import { createWorkout } from '../app/workout-model.js';
import { createCardio } from '../app/cardio-model.js';
import { selectWorkoutDate } from './workout-calendar-flow.js';

export async function gymVisitsFlow({browser, options, open, openBackup, pick, saved, exportBackup}) {
  const stamp = new Date('2028-02-03T12:00:00Z');
  const d = '2028-02-01', d2 = '2028-02-02';
  const btn = (p,name) => p.getByRole('button',{name,exact:true});
  const gyms = async p => { await p.locator('#open-gyms').tap(); await p.locator('#gyms-view:visible').waitFor(); };
  const restore = async (p,b) => {
    await p.clock.setFixedTime(stamp);
    await openBackup(p); await pick(p,b); await btn(p,'确认导入').tap(); await saved(p);
  };
  const counts = async (p,expected) => {
    const seen = await p.locator('#gyms-view [data-gym-id]').evaluateAll(rows => Object.fromEntries(rows.map(row => {
      const metric = row.querySelector('.gym-visit-count');
      return [row.dataset.gymId,[metric.textContent,metric.getAttribute('aria-label'),metric.classList.contains('is-zero')]];
    })));
    assert.deepEqual(seen,Object.fromEntries(Object.entries(expected).map(([id,n])=>[id,[String(n),'力量训练 '+n+' 天',n===0]])));
  };
  const source = fixture();
  source.data.gyms.push({id:'b',name:'测试馆',city:'南区'}, {id:'c',name:'长名称俱乐部 · 新城区训练中心'});
  source.data.gym_order = {version:1,ids:['b','c','g']};
  source.data.workouts = [
    ['早训','g',d], ['晚训','g',d], ['另一天','g',d2], ['同日另馆','b',d],
    ['无关联',null,d], ['已删除场馆','removed',d],
  ].map(([name,gym_id,date])=>({...createWorkout(stamp),name,gym_id,date,gym_name:gym_id?'测试馆':''}));
  source.data.cardio = [{...createCardio('run',stamp),duration_s:700,date:d2,gym_id:'c',gym_name:'长名称俱乐部'}];
  const bytes = Buffer.from(await (await pack(source)).arrayBuffer());
  for (const width of [320,390]) {
    const opts = {...options,viewport:{width,height:740}};
    const context = await testDevice(browser,opts);
    let receiver;
    try {
      const p = await open(context);
      await restore(p,bytes); await gyms(p);
      await counts(p,{g:2,b:1,c:0});
      const order = () => p.locator('.gym-row').evaluateAll(rows=>rows.map(row=>row.dataset.gymId));
      assert.deepEqual(await order(),['b','c','g']);
      // Check rendered geometry, including long names, missing city and wider counts.
      // Only resize this snapshot, not the expensive end-to-end restore/delete flows.
      const widths = width === 390 ? [390,430] : [320];
      for (const probeWidth of widths) {
        await p.setViewportSize({width:probeWidth,height:740});
        const geometry = await p.locator('.gym-row').evaluateAll(rows => {
          const box = el => el.getBoundingClientRect();
          const cy = r => r.top + r.height / 2;
          return rows.flatMap(row => {
            const metric = row.querySelector('.gym-visit-count');
            const digits = metric.querySelector('span'), original = digits.textContent;
            try {
              return [original,'44','123'].map(n => {
                digits.textContent = n;
                const m = box(metric), a = box(row.querySelector('.arrow'));
                const c = box(row.querySelector('.caption')), r = box(row);
                return {id:row.dataset.gymId,n,dy:Math.abs(cy(m)-cy(a)),gap:a.left-m.right,
                  captionGap:m.left-c.right,width:m.width,right:r.right,metricRight:m.right,
                  nested:metric.querySelectorAll('button').length};
              });
            } finally { digits.textContent = original; }
          });
        });
        for (const g of geometry) assert(g.dy<=1 && g.gap>=16 && g.captionGap>=7 &&
          g.width>0 && g.right<=probeWidth && g.nested===0, JSON.stringify(g));
        assert(Math.max(...geometry.map(g=>g.metricRight))-Math.min(...geometry.map(g=>g.metricRight))<=1);
        if(process.env.GYM_VISIT_SCREENSHOTS) await p.locator('.gym-view').screenshot({path:join(process.env.GYM_VISIT_SCREENSHOTS,browser.browserType().name()+'-'+probeWidth+'.png')});
      }
      await p.setViewportSize(opts.viewport);
      await p.locator('.gym-row[data-gym-id="g"] .gym-visit-count').tap();
      await p.locator('dialog[open].gym-detail').waitFor(); await btn(p,'关闭').tap();
      await btn(p,'排序').tap(); await counts(p,{g:2,b:1,c:0});
      await p.locator('.gym-sort-item[data-gym-id="c"] .gym-sort-grip').tap(); await btn(p,'向上移').tap();
      await p.waitForFunction(()=>document.querySelector('.gym-sort-item')?.dataset.gymId==='c');
      await btn(p,'完成健身房排序').tap(); assert.deepEqual(await order(),['c','b','g']);
      const session = async (name,date) => {
        await p.locator('#open-records').tap();
        await selectWorkoutDate(p,date);
        await p.locator('.workout-record').getByText(name,{exact:true}).tap();
      };
      const back = () => btn(p,'返回训练记录').tap();
      await session('晚训',d); await btn(p,'编辑日期与健身房').tap();
      await p.locator('[name="workout-gym"]').selectOption('b');
      await p.locator('[name="workout-date"]').fill(d2); await btn(p,'保存').tap(); await saved(p);
      await back(); await gyms(p); await counts(p,{g:2,b:2,c:0});
      await session('另一天',d2); await btn(p,'训练选项').tap();
      await btn(p,'删除这次训练').tap(); await btn(p,'删除训练').tap(); await saved(p);
      await gyms(p); await counts(p,{g:1,b:2,c:0});
      await p.reload(); await gyms(p); await counts(p,{g:1,b:2,c:0});
      const exported=await exportBackup(p);
      assert.deepEqual(exported.snapshot.data.gyms,source.data.gyms);
      receiver=await testDevice(browser,opts); const q=await open(receiver);
      await restore(q,exported.bytes); await gyms(q); await counts(q,{g:1,b:2,c:0});
      console.log('Gym strength days '+browser.browserType().name()+' '+width+'px: duplicates, distinct IDs and dates, cardio, reassignment, delete, reorder, reload and restore passed');
    } finally { await receiver?.close(); await context.close(); }
  }
}
