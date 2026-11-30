'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
global.window = global;
require('../js/life-events.js');
require('../js/paipan.js');
const { calculate } = window.PaipanLifeEvents;
const years = item => Array.from(item.text.matchAll(/(-?\d+)年/g), m => Number(m[1]));

test('真实排盘：五项纯文本，每个示例年份都来自原始流年表', () => {
  const chart = p.fatemaps(0, 1990, 5, 8, 12, 0, 0);
  const table = new Set(chart.dy.flatMap(period => period.ly.map(row => row.year)));
  const result = calculate(chart);
  assert.equal(result.length, 5);
  for (const item of result) {
    assert.deepEqual(item.groups.flatMap(([, hits]) => hits.map(hit => parseInt(hit, 10))), years(item));
    assert.doesNotMatch(item.title + item.text, /[<>]|undefined|NaN/);
    assert.ok(years(item).length > 0);
    assert.ok(years(item).every(year => table.has(year)));
  }
  // 癸酉日，1999 己卯冲日支；2000 庚辰合日支。
  assert.deepEqual(years(result[0]).slice(0, 2), [1999, 2000]);
  // 同一合冲每十二年再现；不能只显示年表开头而遗漏成年阶段。
  assert.ok(years(result[0]).includes(2036));
  // 癸水日干遇戊土为正官。
  assert.ok(years(result[2]).includes(2038));
});

test('跨运稀疏年表：区分各宫位、十神及强弱，不按数组下标推算年份', () => {
  const row = (year, lyean, lyebn) => ({ year, lyean, lyebn });
  const chart = {
    tg: [2, 4, 0, 8], dz: [0, 2, 0, 5], // 甲日；日支子、时支巳、月支寅
    dy: [
      { ly: [row(2064, 0, 8), row(2061, 7, 5)] },
      { ly: [row(2049, 5, 1), , row(2060, 6, 4), row(2050, 4, 6)] }
    ]
  };
  const [marriage, wealth, career, children, health] = calculate(chart);
  assert.deepEqual(years(marriage), [2049, 2050]);
  assert.match(marriage.text, /丑与日支子六合.*午与日支子六冲/);
  assert.deepEqual(years(wealth), [2049, 2050, 2064]);
  assert.match(wealth.text, /较强.*己为正财.*戊为偏财.*较弱.*甲为比肩/);
  assert.deepEqual(years(career), [2060, 2061]);
  assert.match(career.text, /庚为七杀.*辛为正官/);
  assert.deepEqual(years(children), [2064]);
  assert.match(children.text, /申与时支巳六合/);
  assert.deepEqual(years(health), [2064]);
  assert.match(health.text, /申冲月支寅/);
});

test('无盘、缺值或非法索引不产生伪年份或未经校验的文本', () => {
  for (const chart of [false, {
    tg: [], dz: [0, 1, 2, 3], dy: [null, { ly: [
      { year: 2090, lyean: null, lyebn: -1 }, { year: '<注入>', lyean: 4, lyebn: 9 }
    ] }]
  }]) {
    const result = calculate(chart);
    assert.equal(result.length, 5);
    for (const item of result) {
      assert.deepEqual(years(item), []);
      assert.match(item.text, /无可列举的年份/);
      assert.doesNotMatch(item.text, /注入/);
    }
  }
});

test('直接区分零个、一个和多个关系参考年份，以及有无财星', () => {
  const rows = [
    { year: 2048, lyean: 6, lyebn: 2 },
    { year: 2049, lyean: 5, lyebn: 1 },
    { year: 2050, lyean: 4, lyebn: 6 }
  ];
  for (const n of [0, 1, 2]) {
    const [marriage, wealth] = calculate({ tg: [2, 4, 0, 8], dz: [0, 2, 0, 5], dy: [{ ly: rows.slice(0, n + 1) }] });
    assert.ok(marriage.text.includes(`有 ${n} 个关系参考年份`));
    assert.ok(wealth.text.includes(n ? '出现财星' : '未见财星'));
    assert.deepEqual(years(wealth), [2049, 2050].slice(0, n));
  }
});
