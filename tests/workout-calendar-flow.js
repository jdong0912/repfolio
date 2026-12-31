import { calendarPlanFlow } from './calendar-plan-flow.js';
import { colorRuleFlow } from './color-rules-flow.js';
import { testDevice } from './test-device.js';
import assert from 'node:assert/strict';
import { pack } from '../app/archive.js';
import { createWorkout } from '../app/workout-model.js';
import { fixture } from './fixture.js';

const cal = (p) => p.locator('.workout-calendar');
const day = (p, date) => p.locator('.workout-day[data-date="' + date + '"]');
const btn = (p, name) => p.getByRole('button', { name, exact: true }).last();
const selected = (p) => p.locator('.workout-day[aria-pressed="true"]');
const currentDay = (p) => p.locator('.workout-day[aria-current="date"]');
const rowNames = (p) => p.locator('.workout-record-name').allTextContents();
const sortMonth = (ym) => {
  const [year, month] = ym.split('-').map(Number);
  return year * 12 + month;
};

export async function selectWorkoutDate(p, date) {
  const target = date.slice(0, 7);
  for (;;) {
    const month = await cal(p).getAttribute('data-month');
    const delta = sortMonth(target) - sortMonth(month);
    if (delta === 0) break;
    assert(Math.abs(delta) < 240, 'date fixture is too remote for ordinary month navigation');
    await btn(p, delta < 0 ? '上个月' : '下个月').click();
    assert.notEqual(await cal(p).getAttribute('data-month'), month);
  }
  await day(p, date).click();
}

export async function workoutCalendarFlow({
  browser, options, open, openBackup, exportBackup, saved, pick, disconnect, connect, catalogRevision,
}) {
  const longTitle = 'Long Training Session with Equipment and Workout Detail 超过格子的描述示例';
  const stamp = new Date('2028-02-01T10:30:00.000Z');
  const snapshot = fixture();
  const descriptions = [
    ['2028-01-01', '新年力量', 5], ['2028-01-30', '单次训练', 10], ['2028-01-29', '训练一', 20], ['2028-01-29', '训练二', 30],
    ['2028-01-29', '训练三', 40], ['2028-01-29', '训练四', 50], ['2028-01-29', longTitle, 60],
    ['2028-01-18', '上午训练', 61], ['2028-01-18', '下午训练', 62],
    ['2028-02-29', '闰日训练', 70], ['2028-02-02', '今天训练', 80],
  ];
  for (const [date, name, ms] of descriptions) {
    const w = createWorkout(new Date(ms));
    Object.assign(w, {
      date, name,
      ...(ms === 60 ? { gym_id: 'g', gym_name: '测试馆' } : {}),
    });
    (snapshot.data.workouts ??= []).push(w);
  }
  // Synthetic mixed day: newer cardio records must not displace an older strength session.
  const mixedDate = '2028-02-18';
  const gymName = '测试健身房名称甲乙丙丁戊己庚辛壬癸';
  const strength = Object.assign(createWorkout(new Date(90)), {
    name: 'Pull', date: mixedDate, elapsed_ms: 48 * 60000, gym_id:'g', gym_name:gymName,
    actions: [{ kind: 'historical_orphan', id: 'sample-row', name: '坐姿划船', source_label: '坐姿划船',
      sets: Array.from({length: 13}, (_, i) => ({id: 'sample-set-' + i, unit:'kg', weight:35, reps:10,
        done:i < 12, warmup:i === 0 || i === 12})) }],
  });
  snapshot.data.workouts.push(strength);
  for (const [date, name, sets] of [
    ['2028-02-10', '只有正式', [{done:true, warmup:false}, {done:false, warmup:true}]],
    ['2028-02-11', '只有热身', [{done:true, warmup:true}, {done:false, warmup:false}]],
    ['2028-02-14', '都还没完成', [{done:false, warmup:true}, {done:false, warmup:false}]],
  ]) {
    const workout = createWorkout(new Date(145));
    Object.assign(workout, {date, name, actions:[{
      kind:'historical_orphan', id:'only-set', name:'坐姿划船', source_label:'坐姿划船',
      sets:sets.map((set, i) => ({id:'only-' + i, unit:'kg', weight:35, reps:10, ...set})),
    }]});
    snapshot.data.workouts.push(workout);
  }
  snapshot.data.calendar_plans = [{date:'2027-12-31',theme:'LOWER',gym_id:null,gym_name:''}];
  snapshot.data.cardio = [
    {type:'incline', id:'year-end-cardio', date:'2027-12-30', duration_s:1800, created_at:90},
    {type:'stairs', id:'sample-stairs', date:mixedDate, duration_s:24 * 60, floors:68, created_at:120},
    {type:'run', id:'sample-run', date:mixedDate, duration_s:15 * 60, distance_km:2.4, created_at:110},
  ];
  for (const [day, name] of [[4,'Upper'],[8,'Chest+Delt'],[12,'Push- 轻量'],[16,'Core'],[21,'Upper'],[23,'ARMS+AB'],[25,'MMMMMM']]) {
    snapshot.data.workouts.push({...createWorkout(new Date(125)), date:'2028-02-' + String(day).padStart(2,'0'), name});
  }
  for (const [day, type] of [[1,'incline'],[4,'ride'],[7,'hike'],[13,'run'],[16,'stairs'],[24,'incline']]) {
    snapshot.data.cardio.push({id:'cardio-' + day, type, date:'2028-02-' + String(day).padStart(2,'0'),
      duration_s:1500, created_at:200});
  }
  const twinDate = '2028-02-20';
  for (const ms of [201, 202]) snapshot.data.workouts.push({
    ...createWorkout(new Date(ms)), id:'twin-' + ms, date:twinDate, name:'Upper', extension:{unchanged:true},
  });
  // Use existing synthetic days so calendar snapshots exercise the full fixed palette.
  const colorDates = Object.entries({ '04':'blue', '08':'violet', '10':'rose', '12':'orange', '11':'gold', '14':'aqua' });
  for (const [date, key] of colorDates)
    snapshot.data.workouts.find(w => w.date === '2028-02-' + date).calendar_color = key;
  // Unknown future palette keys are safe to display but cannot be selected. Never discard them on restore.
  snapshot.data.workouts.find(w => w.date === '2028-02-21').calendar_color = 'future-tone';
  for (let i = 0; i < 4; i++) snapshot.data.workouts.push({
    ...createWorkout(new Date(400 + i)), date:'2028-02-06', name:'四次训练 ' + (i + 1),
  });
  const bytes = Buffer.from(await (await pack(snapshot)).arrayBuffer());
  for (const [width, height, zone, today] of [
    [320, 545, 'Pacific/Pago_Pago', '2028-01-31'],
    [390, 844, 'Pacific/Kiritimati', '2028-02-02'],
  ]) {
    const ctx = await testDevice(browser, { ...options, viewport: { width, height }, timezoneId: zone });
    try {
      const p = await open(ctx);
      await p.clock.setFixedTime(stamp);
      await openBackup(p);
      await pick(p, bytes);
      await btn(p, '确认导入').click();
      await saved(p);
      const tabLabels = () => p.locator('.dock nav > :not([hidden])').allTextContents();
      assert.deepEqual(await tabLabels(), ['训练', '计划', '动作', '健身房', 'HIIT', '历程']);
      assert.equal(await p.locator('#library-current').isVisible(), true, 'successful import explicitly returns to the library');
      await btn(p, '训练').tap();
      await p.getByRole('heading', { name: '训练', exact: true }).waitFor();
      assert.deepEqual(await tabLabels(), ['训练', '计划', '动作', '健身房', 'HIIT', '历程']);
      assert.equal(await p.locator('#records-current').isVisible(), true);
      // The month artwork and decorative discs must leave the full
      // button hittable, including the space beyond the painted edge.
      const targets = await p.locator('.workout-create, .workout-month-jump, .workout-month-step').evaluateAll(nodes =>
        nodes.map(node => {
          const { left, top, width, height } = node.getBoundingClientRect();
          return width >= 44 && height >= 44 && [2, height / 2, height - 2].every(y =>
            node.contains(document.elementFromPoint(left + width / 2, top + y)));
        }));
      assert.deepEqual(targets, [true, true, true, true], 'create, jump and both month steps keep their hit areas');
      // A centered font line box did not center its visible arrow. Check the
      // drawn paths against the capsule axis, not the size of their wrappers.
      const carets = await p.locator('.workout-month-nav').evaluate(nav => {
        const center = node => { const r = node.getBoundingClientRect(); return r.top + r.height / 2; };
        return [...nav.querySelectorAll('.workout-month-caret path')].map(path =>
          path.getBoundingClientRect().height > 0 && Math.abs(center(path) - center(nav)) < .5);
      });
      assert.deepEqual(carets, [true, true], 'both painted month chevrons are vertically centered');
      assert.equal(await selected(p).getAttribute('data-date'), today);
      assert.equal(await currentDay(p).getAttribute('data-date'), today);
      assert.deepEqual(await rowNames(p), width === 390 ? ['今天训练'] : []);
      if (width === 390) {
        await p.locator('.workout-record').first().tap();
        await p.clock.setFixedTime(new Date(stamp.getTime() + 86400000));
        await btn(p, '返回训练记录').tap();
        assert.equal(await selected(p).getAttribute('data-date'), '2028-02-02');
        assert.equal(await currentDay(p).getAttribute('data-date'), '2028-02-03');
        await p.clock.setFixedTime(stamp);
      }

      await selectWorkoutDate(p, mixedDate);
      const badge = day(p, mixedDate);
      assert.deepEqual(await badge.locator('.workout-day-session').allTextContents(), ['Pull', '爬楼机', '跑步']);
      assert.equal(await badge.locator('.workout-day-more').count(), 0);
      assert.deepEqual(await rowNames(p), ['Pull', '爬楼机', '跑步']);
      assert.deepEqual(await p.locator('.workout-record-facts').allTextContents(),
        ['正式 11 组 · 热身 1 组 · 48 分钟 · ' + gymName, '24 分钟 · 68 层', '15 分钟 · 2.4 km']);
      const strengthRow = p.getByRole('button', {
        name:'Pull，力量训练，正式 11 组，热身 1 组，48 分钟，' + gymName, exact:true,
      });
      const layout = await strengthRow.evaluate(row => {
        const facts = row.querySelector('.workout-record-facts');
        const [work, warmup, duration, gym] = facts.children;
        const boxes = [...facts.children].map(node => [...node.getClientRects()]);
        const bounds = facts.getBoundingClientRect();
        const fits = boxes.flat().every(b => b.left >= bounds.left - 1 && b.right <= bounds.right + 1 &&
          b.top >= bounds.top - 1 && b.bottom <= bounds.bottom + 1);
        return { fits, countsAndTimeTogether:new Set([work, warmup, duration].map(n => n.getBoundingClientRect().y)).size === 1,
          gymAppears:getComputedStyle(gym).overflow !== 'hidden' };
      });
      assert.deepEqual(layout, {fits:true, countsAndTimeTogether:true, gymAppears:true});
      // Settings is a child of Training. Its entry, back and selected tab
      // must all preserve the calendar date, contents and scroll position.
      const beforeSettings = () => p.locator('#content').evaluate(n => {
        const rect = s => {
          const r = n.querySelector(s).getBoundingClientRect();
          return [r.x,r.y,r.width,r.height];
        };
        return { scroll:n.scrollTop, calendar:rect('.workout-calendar'),
          records:rect('.workout-records'),
          month:n.querySelector('.workout-calendar').dataset.month,
          day:n.querySelector('.workout-day[aria-pressed="true"]').dataset.date,
          sessions:[...n.querySelectorAll('.workout-record-name')].map(e=>e.textContent) };
      });
      // A small nonzero offset survives a tap without scrolling the
      // heading out of reach. If no overflow exists, compare at zero.
      await p.locator('#content').evaluate(n=>{n.scrollTop=8;});
      const landing = await beforeSettings();
      await p.locator('#open-settings').tap();
      assert.deepEqual(await tabLabels(), ['训练','计划','动作','健身房','HIIT','历程']);
      assert.equal(await p.locator('#settings-heading').textContent(),'设置');
      assert.equal(await p.locator('#open-records').getAttribute('aria-current'),'page');
      assert.equal(await p.locator('#settings-view #inbox-open').count(),0);
      const back = p.locator('#settings-back');
      assert.equal(await back.textContent(),'‹ 训练');
      const backLayout = await back.evaluate(n=>{
        const rect=n.getBoundingClientRect(), heading=document.querySelector('#settings-heading'),
          list=n.closest('section').querySelector('.more-list').getBoundingClientRect();
        const style=getComputedStyle(n);
        return {left:rect.left,top:rect.top,bottom:rect.bottom,height:rect.height,
          listLeft:list.left,listTop:list.top,color:style.color,
          headingClipped:heading.getBoundingClientRect().height===1&&getComputedStyle(heading).clipPath==='inset(50%)',
          headingFocused:heading===document.activeElement,
          hit:n.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
      });
      assert(backLayout.hit&&backLayout.height>=44&&backLayout.listTop-backLayout.bottom>=0&&
        backLayout.listTop-backLayout.bottom<=20&&Math.abs(backLayout.left-backLayout.listLeft)<=2,
        'settings back leads directly to its list without a visible title');
      assert(backLayout.headingClipped&&backLayout.headingFocused,'the named page retains its accessible focus target');
      assert.equal(backLayout.color,'rgb(40, 87, 184)','same quiet blue as cardio back');
      await back.tap();
      assert.deepEqual(await beforeSettings(),landing,'settings back restores the visible mixed-day context');
      await p.locator('#open-settings').tap();
      await p.locator('#open-records').tap();
      assert.deepEqual(await beforeSettings(),landing,'training tab also restores the visible mixed-day context');
      for (const [d, name, fact] of [['10','只有正式','正式 1 组'], ['11','只有热身','热身 1 组'], ['14','都还没完成','']]) {
        await day(p,'2028-02-' + d).tap();
        const row = p.getByRole('button', {name:name + '，力量训练' + (fact ? '，' + fact : ''), exact:true});
        assert.deepEqual(await row.locator('.workout-record-facts').allTextContents(), fact ? [fact] : []);
      }
      await badge.tap();
      // Five-week February vs six-week January: rows grow for density, not for every week.
      const verifyCalendarDay = async (date, count) => {
        const cell = day(p, date);
        const geometry = await cell.evaluate(el => {
          const box = n => n.getBoundingClientRect();
          const bounds = box(el), week = box(el.closest('tr')), date = box(el.querySelector('time'));
          const labels = [...el.querySelectorAll('.workout-day-session,.workout-day-more')];
          const positions = labels.map(box);
          return { count:el.querySelectorAll('.workout-day-session').length,
            more:el.querySelector('.workout-day-more')?.textContent ?? null, dateHeight:date.height,
            fits:positions.every((r,i) => r.top >= (i ? positions[i-1].bottom : date.bottom) + 1 &&
              r.bottom <= Math.min(week.bottom, bounds.bottom) - 4 && r.left >= bounds.left && r.right <= bounds.right),
            height:week.height, datesAligned:[...el.closest('tr').querySelectorAll('time')].every(t => box(t).top === date.top) };
        });
        assert.equal(geometry.count, Math.min(3,count)); assert.equal(geometry.more, count > 3 ? '+' + (count-3) : null);
        assert.equal(geometry.dateHeight, 21); assert(geometry.fits && geometry.datesAligned, JSON.stringify(geometry));
        if (count >= 4) assert(geometry.height >= 93, JSON.stringify(geometry));
      };
      assert.equal(await p.locator('.workout-month-grid tbody tr').count(), 5);
      for (const [date,count] of [['02',1],['04',2],['18',3],['06',4]]) await verifyCalendarDay('2028-02-' + date,count);
      const shape = await badge.evaluate(el => {
        const strength = el.querySelector('[data-workout-color]'), cardio = el.querySelector('[data-cardio]');
        return [strength.offsetWidth, cardio.offsetWidth, cardio.scrollWidth, cardio.clientWidth];
      });
      assert(shape[1] < shape[0] && shape[2] <= shape[3], 'short cardio fits inside a narrower capsule: ' + shape);
      const boxes = await p.locator('.workout-record-name').evaluateAll(nodes => nodes.map(n=>n.getBoundingClientRect().x));
      assert.equal(new Set(boxes).size, 1);
      assert.equal(await p.locator('.workout-record svg').count(), 3);
      const iconColors = await p.locator('.workout-record svg').evaluateAll(nodes => nodes.map(n => {
        const icon = getComputedStyle(n.parentElement);
        return [icon.color, icon.backgroundColor];
      }));
      assert.deepEqual(iconColors, Array.from({length:3}, () => ['rgb(40, 87, 184)', 'rgb(241, 245, 252)']));

      const colors = async cell => cell.locator('.workout-day-session').evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node);
        const luminance = value => value.match(/\d+/g).map(x => Number(x) / 255)
          .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
          .reduce((sum, v, i) => sum + v * [.2126,.7152,.0722][i], 0);
        const fill = luminance(style.backgroundColor);
        return {fill, color:style.color, contrast:(fill + .05) / (luminance(style.color) + .05), weight:Number(style.fontWeight)};
      }));
      for (const [strengthColor, cardioColor] of [await colors(day(p, '2028-02-04')), await colors(badge)]) {
        assert(strengthColor.fill < cardioColor.fill,
          'strength chips only get a stronger background tint in ordinary and selected states');
        assert.deepEqual([strengthColor.color, cardioColor.color], ['rgb(24, 33, 46)', 'rgb(41, 92, 85)']);
        assert.deepEqual([strengthColor.weight, cardioColor.weight], [650, 550]);
        assert(strengthColor.contrast >= 4.5 && cardioColor.contrast >= 4.5);
      }

      for (const [date, key] of colorDates) {
        const cell = day(p, '2028-02-' + date);
        assert.equal(await cell.locator('.workout-day-session').first().getAttribute('data-workout-color'), key);
        const [ordinary] = await colors(cell);
        await cell.tap();
        const [pressed] = await colors(cell);
        assert(pressed.fill < ordinary.fill && pressed.contrast >= 8 && ordinary.contrast >= 8, key);
      }
      await badge.tap();
      const numberFill = cell => cell.locator('.workout-day-number').evaluate(n => getComputedStyle(n).backgroundColor);
      assert.notEqual(await numberFill(badge), await numberFill(day(p, '2028-02-04')),
        'selection emphasizes the day number independently of session labels');
      if (width === 390) assert.notEqual(await numberFill(badge), await numberFill(currentDay(p)),
        'the selected number stays distinct from today');
      const selectionInk = cell => cell.evaluate(n => [getComputedStyle(n).backgroundColor, getComputedStyle(n).boxShadow]);
      assert.deepEqual(await selectionInk(badge), ['rgb(245, 246, 248)', 'rgb(100, 125, 168) 0px 0px 0px 1px inset']);
      assert.equal((await selectionInk(day(p,'2028-02-04')))[1], 'none');
      for (const [d, name] of [['08','Chest+Delt'],['12','Push- 轻量']]) {
        const cell = day(p,'2028-02-' + d);
        assert((await cell.getAttribute('aria-label')).includes(name), 'the full badge name is announced even when clipped');
        const [current, legacy] = await cell.locator('.workout-day-session').evaluate(label => {
          const grid = label.closest('table'), day = label.closest('button');
          const measure = () => {
            const style = getComputedStyle(label);
            const range = document.createRange();
            range.selectNodeContents(label);
            return {
              room: label.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
              ink: range.getBoundingClientRect().width,
              size: parseFloat(style.fontSize), wrap: style.whiteSpace, overflow: style.textOverflow,
            };
          };
          const current = measure();
          // Compare the original geometry and typography with this very same
          // font, viewport, title and engine. Glyph widths vary by device.
          const settings = [[grid, 'margin-inline', '0'], [grid, 'width', '100%'],
            [grid, 'border-spacing', '2px 3px'], [day, 'padding-inline', '1px'],
            [label, 'padding-inline', '2px'], [label, 'font-size', '.67rem'], [label, 'letter-spacing', 'normal']];
          const prior = settings.map(([node, property]) => node.style.getPropertyValue(property));
          for (const [node, property, value] of settings) node.style.setProperty(property, value);
          const legacy = measure();
          settings.forEach(([node, property], i) => prior[i]
            ? node.style.setProperty(property, prior[i]) : node.style.removeProperty(property));
          return [current, legacy];
        });
        const evidence = `${width}px: ${name}: ${JSON.stringify({ current, legacy })}`;
        assert(current.room >= legacy.room + 8, evidence);
        assert(current.room / current.ink >= 1.24 * (legacy.room / legacy.ink), evidence);
        assert(current.size >= 10, 'density must not come from overly shrinking the type: ' + evidence);
        assert.equal(current.wrap, 'nowrap');
        assert.equal(current.overflow, 'ellipsis');
        await cell.tap();
        assert.deepEqual(await rowNames(p), [name], 'full name remains available below the calendar');
      }
      await badge.tap();
      if (width === 390) {
        // Seven columns leave little extra room even on wider phones.
        for (const [wide, date, name] of [[420, '2028-02-23', 'ARMS+AB'], [440, '2028-02-25', 'MMMMMM']]) {
          await p.setViewportSize({ width: wide, height: 956 });
          const label = day(p, date).locator('.workout-day-session');
          assert.equal(await label.textContent(), name);
          assert(await label.evaluate(n => getComputedStyle(n).fontSize === '11px' && n.scrollWidth <= n.clientWidth),
            name + ' keeps its original fit at ' + wide + 'px');
        }
        await verifyCalendarDay(mixedDate, 3);
        await verifyCalendarDay('2028-02-06', 4);
        const labels = await badge.locator('.workout-day-session').evaluateAll(nodes =>
          nodes.map(n => getComputedStyle(n).fontSize === '11px' && n.scrollWidth <= n.clientWidth));
        assert.deepEqual(labels, [true, true, true], 'short strength and cardio labels fit at large portrait size');
        // Reserve the home-screen insets in the same portrait viewport. January
        // spans six weeks, with an overflow counter in a different week.
        const setInsets = enabled => p.evaluate(on => {
          document.documentElement.style.setProperty('--primary-safe-top', on ? '62px' : '');
          document.querySelector('#app').style.setProperty('--dock-bottom', on ? '34px' : '');
        }, enabled);
        await setInsets(true);
        await btn(p, '上个月').tap();
        assert.equal(await selected(p).getAttribute('data-date'), '2028-01-18');
        await verifyCalendarDay('2028-01-18', 2);
        const portrait = await cal(p).evaluate(calendar => {
          const top = document.querySelector('.dock').getBoundingClientRect().top;
          const rows = [...calendar.querySelectorAll('.workout-record')];
          const days = [...calendar.querySelectorAll('.workout-day')];
          const scroller=document.querySelector('#content');
          const scroll=scroller.scrollTop;
          const visible=()=>rows.filter(row=>row.getBoundingClientRect().bottom<=top).length;
          const actualVisible=visible();
          // Adjacent records can legitimately grow a week. Prove the original
          // two-row first-screen baseline with only those extra badges hidden.
          const neighbors=days.filter(day=>!day.dataset.date.startsWith(calendar.dataset.month))
            .map(day=>day.querySelector('.workout-day-summaries'));
          neighbors.forEach(node=>node.style.display='none');
          const baselineVisible=visible();
          neighbors.forEach(node=>node.style.removeProperty('display'));
          scroller.scrollTop += Math.max(0,rows.at(-1).getBoundingClientRect().bottom-top+1);
          const allReachable=visible()===rows.length;
          scroller.scrollTop=scroll;
          return {
            scroll, actualVisible, baselineVisible, allReachable,
            sameMinimum: getComputedStyle(days[0]).minHeight === getComputedStyle(days.at(-1)).minHeight,
          };
        });
        assert.equal(portrait.actualVisible >= 1,true);
        assert.deepEqual({...portrait,actualVisible:undefined}, {scroll:0, actualVisible:undefined, baselineVisible:2, allReachable:true, sameMinimum:true});
        await btn(p, '下个月').tap();
        await setInsets(false);
        await p.setViewportSize({ width, height });
      }
      if (process.env.REPFOLIO_CALENDAR_SCREENSHOTS) {
        // Keep real CSS width, allow a full-height comparison without scrolling past the month.
        await p.setViewportSize({width,height:width === 390 ? 844 : 780});
        await p.locator('#message:empty').waitFor({state:'attached'});
        await p.screenshot({path: process.env.REPFOLIO_CALENDAR_SCREENSHOTS + '/mixed-' + browser.browserType().name() + '-' + width + '.png'});
        await p.setViewportSize({width,height});
      }
      await p.locator('.workout-record').first().tap();
      const action = p.locator('.workout-action-header .row').first();
      assert.equal(await action.getAttribute('aria-expanded'), 'false');
      await action.tap();
      assert.equal(await action.getAttribute('aria-expanded'), 'true');
      await btn(p, '返回训练记录').tap();
      await p.locator('.workout-record').first().tap();
      assert.equal(await action.getAttribute('aria-expanded'), 'false');
      await btn(p, '返回训练记录').tap();
      // Eventually Today and the selected date can be the same mixed day.
      await p.clock.setFixedTime(new Date(await p.evaluate(() => new Date(2028, 1, 18, 12).toISOString())));
      await p.locator('.workout-month-jump').tap();
      await btn(p, '回到本月').tap();
      assert.equal(await badge.getAttribute('aria-current'), 'date');
      assert.equal(await badge.getAttribute('aria-pressed'), 'true');
      const [todayStrength, todayCardio] = await colors(badge);
      assert(todayStrength.fill < todayCardio.fill && todayStrength.contrast >= 4.5 && todayCardio.contrast >= 4.5);
      if (process.env.REPFOLIO_CALENDAR_SCREENSHOTS) {
        await p.setViewportSize({width,height:width === 390 ? 844 : 780});
        await p.screenshot({path: process.env.REPFOLIO_CALENDAR_SCREENSHOTS + '/blue-icons-calendar-' +
          browser.browserType().name() + '-' + width + '.png'});
        await p.setViewportSize({width,height});
      }
      await p.clock.setFixedTime(stamp);
      await p.locator('.workout-month-jump').tap();
      await btn(p, '回到本月').tap();

      await selectWorkoutDate(p, '2027-12-31');
      const gesture = (x, y, dx, dy, cancel = false) => p.locator('.workout-month-grid').evaluate((grid, v) => {
        const fire = (type, x, y) => grid.dispatchEvent(new PointerEvent(type, {bubbles:true,
          pointerType:'touch', isPrimary:true, pointerId:7, clientX:x, clientY:y}));
        fire('pointerdown',v.x,v.y);
        fire('pointermove',v.x + v.dx,v.y + v.dy);
        fire(v.cancel?'pointercancel':'pointerup',v.x + v.dx,v.y + v.dy);
      }, {x,y,dx,dy,cancel});
      if (width === 320) {
        const displayed = () => cal(p).getAttribute('data-month');
        const monthName = () => selected(p).getAttribute('data-date');
        await day(p,'2028-01-01').tap();
        assert.equal(await displayed(),'2027-12');
        assert.equal(await monthName(),'2028-01-01');
        assert.deepEqual(await rowNames(p),['新年力量']);
        await btn(p,'下个月').tap();
        assert.equal(await displayed(),'2028-01');
        assert.equal(await monthName(),'2028-01-01','arrow navigates the visible month, not the selected neighbor');
        const cardio=day(p,'2027-12-30');
        assert.deepEqual(await cardio.locator('.workout-day-session').allTextContents(),['爬坡']);
        // Adjacent cells use the same painted number as ordinary (non-selected) days.
        const paint=cell=>cell.locator('.workout-day-number').evaluate(n=>getComputedStyle(n).color);
        assert.equal(await paint(cardio),await paint(day(p,'2028-01-15')));
        await cardio.tap();
        assert.deepEqual(await rowNames(p),['爬坡']);
        await p.locator('.workout-record').tap();
        await btn(p,'编辑').tap();
        await p.locator('input[type=date]').fill('2027-12-29');
        await btn(p,'保存').tap();
        await cal(p).waitFor();
        assert.equal(await displayed(),'2028-01','saving a record within visible neighboring dates keeps the view');
        assert.equal(await monthName(),'2027-12-29');
        assert.deepEqual(await rowNames(p),['爬坡']);
        assert.equal(await cardio.locator('.workout-day-session').count(),0,'moving a session does not duplicate its badge');
        await day(p,'2027-12-31').tap();
        assert.equal(await displayed(),'2028-01');
        assert.equal(await monthName(),'2027-12-31');
        assert.equal(await day(p,'2027-12-31').locator('.calendar-plan-badge').textContent(),'LOWER');
        assert.match(await p.locator('.calendar-plan-row').innerText(),/LOWER/);
        await btn(p,'编辑计划').click();
        await p.getByLabel('训练主题').fill('UPPER');
        await btn(p,'保存').click();
        await p.getByRole('dialog').waitFor({state:'detached'});
        assert.equal(await displayed(),'2028-01','saving an adjacent plan preserves the visible month');
        assert.equal(await monthName(),'2027-12-31');
        assert.equal(await day(p,'2027-12-31').locator('.calendar-plan-badge').textContent(),'UPPER');
        await btn(p,'动作').tap();
        await btn(p,'训练').tap();
        assert.equal(await displayed(),'2028-01','tab remount preserves the visible month');
        assert.equal(await monthName(),'2027-12-31');
        await btn(p,'上个月').tap();
        assert.equal(await displayed(),'2027-12');
        assert.equal(await monthName(),'2027-12-31');
      }
      const revisionAfterAdjacent = await catalogRevision(p);
      await gesture(220,200,-130,5);
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-31');
      await day(p,'2028-01-15').dispatchEvent('click', {detail:1});
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-31', 'swipe consumes trailing compatibility click');
      await gesture(220,200,-130,5);
      assert.equal(await selected(p).getAttribute('data-date'), '2028-02-29');
      await gesture(85,200,140,-3);
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-31');
      for (const args of [[100,120,5,105], [90,120,75,65], [60,80,16,3], [17,100,120,4], [width-10,90,-155,1], [85,100,130,-3,true]]) {
        await gesture(...args);
        assert.equal(await selected(p).getAttribute('data-date'), '2028-01-31');
      }
      await day(p,'2028-01-28').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-28', 'a fresh real tap still selects a date');
      assert.equal(await catalogRevision(p), revisionAfterAdjacent);

      // A native month sheet must preview the current view, never write data,
      // and preserve the same anchor day and overflow rules as the arrows.
      await selectWorkoutDate(p, '2028-01-31');
      const trigger = p.locator('.workout-month-jump');
      const panel = p.getByRole('dialog', { name: '选择年月', exact: true });
      const year = panel.getByLabel('年份', { exact: true });
      const month = panel.getByLabel('月份', { exact: true });
      await trigger.tap();
      assert.equal(await year.inputValue(), '2028');
      assert.equal(await month.inputValue(), '1');
      const modalBounds = await panel.boundingBox();
      assert(modalBounds && modalBounds.x >= 0 && modalBounds.x + modalBounds.width <= width + 1 &&
        modalBounds.y >= 0 && modalBounds.y + modalBounds.height <= height + 1);
      assert.equal(await panel.evaluate((dialog) => dialog.matches(':modal')), true);
      await year.selectOption('2027');
      await month.selectOption('2');
      await btn(p, '取消').tap();
      await panel.waitFor({ state: 'detached' });
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-31');
      await trigger.tap();
      assert.equal(await year.inputValue(), '2028', 'cancelled field values are not restored on reopening');
      await year.selectOption('2027');
      await month.selectOption('12');
      await btn(p, '跳转').tap();
      await panel.waitFor({ state: 'detached' });
      assert.equal(await cal(p).getAttribute('data-month'), '2027-12');
      assert.equal(await selected(p).getAttribute('data-date'), '2027-12-31');
      await trigger.tap();
      await year.selectOption('2028');
      await month.selectOption('2');
      await btn(p, '跳转').tap();
      await panel.waitFor({ state: 'detached' });
      assert.equal(await selected(p).getAttribute('data-date'), '2028-02-29');
      assert.deepEqual(await rowNames(p), ['闰日训练']);
      await btn(p, '下个月').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-03-31');
      await trigger.tap();
      await month.selectOption('7');
      await p.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached' });
      assert.equal(await selected(p).getAttribute('data-date'), '2028-03-31');

      const returnMonth = panel.getByRole('button', { name: '回到本月', exact: true });
      const jumpMonth = panel.getByRole('button', { name: '跳转', exact: true });
      const revisionBeforeJump = await catalogRevision(p);
      await trigger.tap();
      const [returnBox, jumpBox] = await Promise.all([returnMonth.boundingBox(), jumpMonth.boundingBox()]);
      assert(returnBox && jumpBox && returnBox.height >= 44 && returnBox.width >= 44,
        'the secondary button is a full touch target');
      assert(Math.abs(returnBox.y - jumpBox.y) <= 1 && Math.abs(returnBox.height - jumpBox.height) <= 1 &&
        returnBox.x + returnBox.width + 8 <= jumpBox.x && returnBox.width < jumpBox.width &&
        jumpBox.x + jumpBox.width <= width, 'quiet secondary and wider primary line up with no overlap');
      assert.equal(await returnMonth.getAttribute('type'), 'button');
      if (process.env.REPFOLIO_CALENDAR_SCREENSHOTS)
        await p.screenshot({ path: process.env.REPFOLIO_CALENDAR_SCREENSHOTS + '/' + browser.browserType().name() + '-' + width + '.png' });
      await year.selectOption('2027');
      await month.selectOption('7');
      await returnMonth.tap();
      await panel.waitFor({ state: 'detached' });
      assert.equal(await selected(p).getAttribute('data-date'), today);
      assert.equal(await currentDay(p).getAttribute('data-date'), today);
      assert.deepEqual(await rowNames(p), width === 390 ? ['今天训练'] : []);

      // The same button works within the current month, and via the keyboard.
      await day(p, width === 390 ? '2028-02-29' : '2028-01-29').tap();
      await trigger.focus();
      await trigger.press('Enter');
      await returnMonth.focus();
      await returnMonth.press('Enter');
      await panel.waitFor({ state: 'detached' });
      assert.equal(await selected(p).getAttribute('data-date'), today);
      assert.equal(await trigger.evaluate((node) => document.activeElement === node), true);

      // A draft selection cannot interfere, even if the device date changes
      // after this sheet is open. One instant spans two local months/years.
      await trigger.tap();
      await month.selectOption('8');
      await p.clock.setFixedTime(new Date('2028-01-01T10:30:00.000Z'));
      await returnMonth.tap();
      await panel.waitFor({ state: 'detached' });
      const changedToday = width === 390 ? '2028-01-02' : '2027-12-31';
      assert.equal(await selected(p).getAttribute('data-date'), changedToday);
      assert.equal(await currentDay(p).getAttribute('data-date'), changedToday);
      assert.deepEqual(await rowNames(p), []);
      await btn(p, '下个月').tap();
      assert.equal(await selected(p).getAttribute('data-date'), width === 390 ? '2028-02-02' : '2028-01-31',
        'the arrow uses the day anchor from today after a one-tap return');
      assert.equal(await catalogRevision(p), revisionBeforeJump, 'calendar navigation does not write records');
      await p.clock.setFixedTime(stamp);
      await trigger.tap();
      await returnMonth.tap();
      await panel.waitFor({ state: 'detached' });

      await selectWorkoutDate(p, '2028-01-30');
      assert.deepEqual(await rowNames(p), ['单次训练']);
      await day(p, '2028-01-30').locator('.workout-day-session').tap();
      assert.deepEqual(await rowNames(p), ['单次训练']);
      assert.equal(await p.locator('#records-view.workout-open').count(), 0, 'one workout still requires choosing its row');
      await selectWorkoutDate(p, '2028-01-29');
      assert.deepEqual(await rowNames(p), [longTitle, '训练四', '训练三', '训练二', '训练一']);
      await p.locator('.workout-record').first().getByText('测试馆', { exact: true }).waitFor();
      const crowded = day(p, '2028-01-29');
      assert.deepEqual(await crowded.locator('.workout-day-session').allTextContents(), [longTitle, '训练四', '训练三']);
      assert.equal(await crowded.locator('.workout-day-more').textContent(), '+2');
      assert.equal(await p.locator('.workout-month-grid tbody tr').count(), 6);
      await verifyCalendarDay('2028-01-29',5);
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-29');
      assert.equal(await currentDay(p).count(), 1, 'adjacent today remains highlighted in a full calendar week');
      const geometry = await p.evaluate(() => {
        const root = document.querySelector('#content');
        const label = document.querySelector('[data-date="2028-01-29"] .workout-day-session');
        const week = label.closest('tr');
        return {
          pageWidth: document.documentElement.scrollWidth,
          contentWidth: root.clientWidth, contentScroll: root.scrollWidth,
          labelWidth: label.clientWidth, labelScroll: label.scrollWidth,
          columns: Array.from(week.children, (cell) => cell.getBoundingClientRect().width),
          overflow: getComputedStyle(label).textOverflow,
        };
      });
      assert.equal(geometry.pageWidth, width);
      assert.equal(geometry.contentWidth, geometry.contentScroll);
      assert.equal(geometry.columns.length, 7);
      assert(Math.max(...geometry.columns) - Math.min(...geometry.columns) <= 1);
      assert(geometry.labelScroll > geometry.labelWidth);
      assert.equal(geometry.overflow, 'ellipsis');

      await btn(p, '新建训练').tap();
      await btn(p, '自由力量训练').waitFor();
      await p.getByRole('heading', { name: '训练', exact: true }).tap();
      await btn(p, '自由力量训练').waitFor({ state: 'hidden' });
      const unchanged = await exportBackup(p);
      assert.equal(unchanged.snapshot.data.workouts.length, snapshot.data.workouts.length);
      await btn(p, '训练').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-29');

      await disconnect(ctx);
      await selectWorkoutDate(p, twinDate);
      const twins = day(p, twinDate).locator('.workout-day-session');
      const fills = () => twins.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).backgroundColor));
      let openedTwin;
      const openColors = async index => {
        openedTwin = index;
        await p.locator('.workout-record').nth(index).tap();
        await btn(p, '训练选项').tap();
        await btn(p, '日历颜色').tap();
      };
      const act = async label => {
        await btn(p, label).tap();
        await p.locator('dialog[open]').waitFor({ state:'hidden' });
        const mark = await p.locator('.workout-title h1').evaluate(h => getComputedStyle(h, '::before').backgroundColor);
        await btn(p, '返回训练记录').tap();
        assert.equal(mark, (await fills())[openedTwin], 'detail color matches the selected day immediately after ' + label);
      };
      assert.deepEqual(await fills(), Array(2).fill('rgb(167, 188, 250)'));
      await openColors(0);
      const palette = p.getByRole('dialog', {name:'日历颜色'});
      assert.equal(await palette.getByRole('button', {pressed:true}).getAttribute('aria-pressed'), 'true');
      assert.equal(await palette.getByRole('button', {pressed:true}).innerText(), '跟随规则');
      const presentation = await palette.locator('.workout-color-choice').evaluateAll(choices => choices.map(c => {
        const box = c.getBoundingClientRect(), sample = c.querySelector('.workout-color-sample');
        return [box.width >= 44 && box.height >= 44 && box.left >= 0 && box.right <= innerWidth,
          getComputedStyle(sample).backgroundColor];
      }));
      assert.equal(presentation.length, 6);
      assert(presentation.every(([fits]) => fits)); assert.equal(new Set(presentation.map(row=>row[1])).size, 6);
      if (process.env.REPFOLIO_CALENDAR_SCREENSHOTS) await p.screenshot({
        path:process.env.REPFOLIO_CALENDAR_SCREENSHOTS + '/palette-' + browser.browserType().name() + '-' + width + '.png',
      });
      await act('玫瑰粉');
      await openColors(1); await act('杏橙');
      assert.deepEqual(await fills(), ['rgb(241, 162, 188)','rgb(245, 173, 116)']);
      await openColors(1); await act('默认蓝');
      await day(p, '2028-02-21').tap();
      assert.deepEqual(await fills(), ['rgb(245, 173, 196)','rgb(182, 200, 255)']);
      assert.equal(await day(p,'2028-02-21').locator('.workout-day-session').getAttribute('data-workout-color'),'blue');
      if (process.env.REPFOLIO_CALENDAR_SCREENSHOTS) await p.screenshot({
        path:process.env.REPFOLIO_CALENDAR_SCREENSHOTS + '/tints-' + browser.browserType().name() + '-' + width + '.png',
      });
      await p.reload();
      await p.locator('#records-view .workout-calendar').waitFor();
      await selectWorkoutDate(p, twinDate);
      await openColors(0);
      assert.equal(await palette.getByRole('button', {pressed:true}).innerText(), '玫瑰粉');
      await act('取消');
      const rules = await colorRuleFlow({p,ctx,width,browser,openColors,act,twinDate,selectWorkoutDate,catalogRevision});
      const check = await exportBackup(p);
      const expected = structuredClone(unchanged.snapshot.data);
      expected.calendar_color_rules = rules;
      expected.workouts.find(w => w.id === 'twin-201').calendar_color = 'blue';
      assert.deepEqual(check.snapshot.data, expected);
      if (width === 390) {
        // Restore the real export through the UI in a separate empty browser, not over the source.
        await connect(ctx);
        const clean = await testDevice(browser, options);
        try {
          const restored = await open(clean);
          await openBackup(restored); await pick(restored, check.bytes);
          await btn(restored, '确认导入').click(); await saved(restored);
          const again = await exportBackup(restored);
          assert.deepEqual(again.snapshot.data, expected);
          assert.deepEqual([...again.snapshot.media.keys()], [...check.snapshot.media.keys()]);
          for (const [path, blob] of check.snapshot.media)
            assert.deepEqual(await again.snapshot.media.get(path).arrayBuffer(), await blob.arrayBuffer());
        } finally { await clean.close(); }
        await disconnect(ctx);
      }
      await btn(p, '训练').tap();
      await selectWorkoutDate(p, '2028-01-29');
      await p.locator('.workout-record').first().tap();
      await p.getByRole('heading', { name: longTitle, exact: true }).waitFor();
      await btn(p, '返回训练记录').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-29');
      await p.locator('.workout-record').first().tap();
      await btn(p, '编辑日期与健身房').tap();
      await p.getByLabel('日期', { exact: true }).fill('2028-02-29');
      await btn(p, '保存').tap();
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      await btn(p, '返回训练记录').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-01-29');
      assert.deepEqual(await rowNames(p), ['训练四', '训练三', '训练二', '训练一']);
      await selectWorkoutDate(p, '2028-02-29');
      assert.deepEqual(await rowNames(p), ['闰日训练', longTitle]);
      await p.locator('.workout-record').first().tap();
      await btn(p, '训练选项').tap();
      await btn(p, '删除这次训练').tap();
      await btn(p, '删除训练').tap();
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
      assert.equal(await selected(p).getAttribute('data-date'), '2028-02-29');
      assert.deepEqual(await rowNames(p), [longTitle]);
      await selectWorkoutDate(p, '2028-01-31');
      await btn(p, '上个月').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2027-12-31');
      await btn(p, '下个月').tap();
      await btn(p, '下个月').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-02-29');
      await btn(p, '下个月').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-03-31');
      await selectWorkoutDate(p, '2028-02-03');
      assert.equal(await p.getByText('这天没有训练记录。', { exact: true }).isVisible(), true);

      await btn(p, '新建训练').tap();
      await btn(p, '自由力量训练').tap();
      await p.locator('#records-view.workout-open').waitFor();
      await btn(p, '返回训练记录').tap();
      assert.equal(await selected(p).getAttribute('data-date'), '2028-02-03');
      await p.reload();
      await p.locator('#records-view .workout-calendar').waitFor();
      assert.equal(await selected(p).getAttribute('data-date'), today);
      assert.deepEqual(await rowNames(p), width === 390 ? ['训练', '今天训练'] : ['训练']);
      if (width === 320) await calendarPlanFlow(p, selectWorkoutDate, today, '2028-02-18', '2028-01-29');
      else {
        await selectWorkoutDate(p, '2028-02-03');
        await btn(p, '＋ 计划').click();
        await p.getByLabel('训练主题').fill('LOWER');
        await btn(p, '保存').click();
        await p.locator('.calendar-plan-row').waitFor();
        assert.equal(await p.locator('.workout-day-results .hint').count(), 0);
        assert.equal(await p.locator('.workout-day-results .workout-month-track').count(), 1);
        await btn(p, '编辑计划').click();
        await btn(p, '删除计划').click();
        await btn(p, '删除计划').click();
        await p.getByText('这天没有训练记录。', { exact:true }).waitFor();
      }
      const final = await exportBackup(p);
      assert.equal(final.snapshot.data.workouts.filter(({ name }) => name === '训练').at(0).date, today);
      assert.equal(final.snapshot.data.workouts.some(({ name }) => name === '闰日训练'), false);
      assert.equal(final.snapshot.data.workouts.find(({ name }) => name === longTitle).date, '2028-02-29');
      if (browser.browserType().name() === 'chromium') {
        await btn(p, '训练').tap();
        await selectWorkoutDate(p, '2028-01-28');
        // Trusted touch packets exercise hit testing on actual date buttons and compatibility clicks.
        const client = await ctx.newCDPSession(p);
        const bounds = await p.locator('.workout-month-grid').boundingBox();
        const y = Math.round(bounds.y + 100);
        const touch = (type, x) => client.send('Input.dispatchTouchEvent', {type,
          touchPoints: x === null ? [] : [{x,y,id:1}]});
        await touch('touchStart', 230);
        await touch('touchMove', 186);
        await touch('touchMove', 120);
        await touch('touchEnd', null);
        await p.locator('[data-month="2028-02"]').waitFor();
        assert.equal(await selected(p).getAttribute('data-date'), '2028-02-28');
        // Keep this input session alive with its owning page/context.
      }
    } finally {
      await connect(ctx);
      await ctx.close();
    }
  }
}
