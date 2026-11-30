// Run with Node; use a DST-observing host zone to catch accidental Date parsing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

process.env.TZ = 'America/New_York';
const fields = { '#yy': '1990', '#mm': '4', '#dd': '5', '#hh': '9', '#mt': '0', '#ss': '0' };
let ready;
const handlers = {}, rendered = {};
function jQuery(selector) {
  if (typeof selector === 'function') { ready = selector; return; }
  return {
    length: 1,
    html(value) { rendered[selector] = value; }, text(value) { rendered[selector] = value; },
    on(name, fn) { handlers[selector + ':' + name] = fn; },
    val(value) {
      if (arguments.length) fields[selector] = value;
      return fields[selector];
    }
  };
}
const clock = Date.parse('2024-12-31T16:05:37Z');
const ctx = vm.createContext({
  jQuery,
  Date: class extends Date { constructor(...args) { super(...(args.length ? args : [clock])); } }
});
ctx.window = ctx;
for (const name of ['paipan', 'paipan.gx', 'life-events', 'fortune-panel']) {
  const file = path.resolve(__dirname, '../js', name + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}

async function check() {
  const api = ctx.PaipanFortuneApi;
  const snapshot = (datetime, profile_id) => api.snapshot({ datetime, profile_id, mode: 'custom' });
  const dst = await snapshot('2024-03-10T02:30:45');
  assert.equal(dst.meta.effective_datetime, '2024-03-10 02:30:45');
  assert.equal(dst.time_basis, 'standard');
  assert.equal(dst.input.longitude, null);
  assert.equal((await snapshot('1500-02-29T12:34')).meta.effective_datetime, '1500-02-29 12:34:00');
  for (const datetime of ['1582-10-10T12:00', '1900-02-29T12:00', '2024-04-31T12:00',
    '2024-04-01T24:00', '2024-04-01T12:60', '2024-04-01T12:00:60', '2024-04-01T12:00Z']) {
    await assert.rejects(snapshot(datetime), /datetime/);
  }
  const solar = () => snapshot('2024-03-10T02:30:45', 'true-solar-v1');
  await assert.rejects(solar(), /经纬度/);
  ctx.inf = { get: () => 1 };
  for (const row of [[0, '省'], [0, '市', null, 30], [0, '市', 120, NaN], [0, '市', 181, 30], [0, '市', 120, -91]]) {
    ctx.JW = [null, row];
    await assert.rejects(solar(), /经纬度/);
  }
  ctx.JW[1] = [0, '南山区', 113.93, 22.5332];
  const result = await solar();
  assert.equal(result.time_basis, 'true_solar');
  const expected = ctx.p.Jtime(ctx.p.zty(ctx.p.Jdays(2024, 3, 10, 2, 30, 45), 113.93, 22.5332));
  assert.deepEqual(Object.values(result.effective_datetime), Array.from(expected));
  assert.notEqual(result.meta.effective_datetime, dst.meta.effective_datetime);

  const birth = [2024, 2, 4, 16, 30, 0];
  const lichun = await snapshot('2024-02-04T16:30:00', 'true-solar-v1');
  assert.equal(lichun.month_panel.boundary.current_jie, '立春');
  assert.equal(lichun.month_panel.boundary.month_index, 0);
  for (const gender of [0, 1]) {
    const standard = ctx.p.fatemaps(gender, ...birth);
    const local = ctx.p.fatemaps(gender, ...birth, 113.93, 22.5332);
    assert.deepEqual(Array.from(local.zty.slice(3, 5)), [15, 51]);
    assert.equal(local.qyy_desc, standard.qyy_desc);
    assert.equal(local.qyy_desc2, standard.qyy_desc2);
  }
  assert.equal(ctx.p.GetGZ(...birth, ctx.p.Jdays(...birth) + 10), false);

  // Capture the Today request made by the actual DOM ready handler.
  let today;
  const calculate = api.snapshot;
  api.snapshot = payload => { today = payload; return calculate(payload); };
  ready();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(today.mode, 'today');
  assert.equal(today.datetime, '2025-01-01T12:00:00');
  assert.equal(fields['#fortune-custom-datetime'], '2025-01-01T00:05:37');
  assert.equal(fields['#fortune-review-time'], fields['#fortune-custom-datetime']);
  const initial = rendered['#fortune-today-card'];
  assert.match(initial, /2025-01-01 · 流日/);
  assert.equal(rendered['#fortune-life-events'].match(/class="event-card"/g).length, 5);
  assert.match(rendered['#fortune-life-events'], /<details><summary>夫妻宫[^<]*<\/summary><ul><li>\d+年[^<]+<\/li><li>\d+年/);
  fields['#fortune-date'] = '2024-02-29';
  await handlers['#fortune-date:change']();
  assert.equal(today.mode, 'daily');
  assert.match(rendered['#fortune-today-card'], /2024-02-29 · 流日/);
  fields['#fortune-date'] = '';
  await handlers['#fortune-date:change']();
  assert.equal(rendered['#fortune-life-events'], '');
  assert.match(rendered['#fortune-today-card'], /查询日期/);
  handlers['#fortune-today:click']();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(rendered['#fortune-today-card'], initial);
}
check().then(() => console.log('Fortune civil input and time basis: PASS'))
  .catch(error => { console.error(error); process.exitCode = 1; });
