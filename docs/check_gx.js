// node docs/check_gx.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const engine = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/paipan.gx.js'), 'utf8'), engine);

// A complete group excludes its own partial groups, not those of another group.
const vectors = [
  [[2, 5, 8, 1, 10], '寅巳申三刑', '寅巳相刑', '丑戌相刑'],
  [[2, 6, 10, 8, 0], '寅午戌三合火', '寅午半合火', '申子半合水'],
  [[2, 6, 10, 8, 4], '寅午戌三合火', '寅戌拱合午', '申辰拱合子'],
  [[2, 3, 4, 5, 7], '寅卯辰会木', '寅辰拱会卯', '巳未拱会午']
];
for (const [branches, full, excluded, retained] of vectors) {
  const found = engine.GetGX([], branches)[1];
  assert(found.some(([, rule]) => rule[4] === full), full);
  assert(!found.some(([, rule]) => rule[4] === excluded), excluded);
  assert(found.some(([positions, rule]) =>
    rule[4] === retained && Object.keys(positions).join(',') === '3,4'), retained);
}
console.log('GetGX: all four exclusion cases passed');
