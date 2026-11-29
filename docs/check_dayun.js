// Exercises the public browser snapshot API with the same cases as the PHP helper.
const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');
const cases = JSON.parse(execFileSync('php', [path.join(__dirname, 'check_dayun.php'), '--json']));
global.window = global;
global.__paipanShenshaConfigUrl = path.join(__dirname, '../lib/shensha_rules.json');
require('../js/shensha.js');
require('../js/paipan.js');
const gxScript = path.join(__dirname, '../js/paipan.gx.js');
require('vm').runInThisContext(require('fs').readFileSync(gxScript, 'utf8'), { filename: gxScript });
const form = { '#yy': 1990, '#mm': 5, '#dd': 8, '#hh': 12, '#mt': 0, '#ss': 0 };
global.jQuery = selector => ({ val: () => form[selector] });
require('../js/fortune-panel.js');

(async () => {
  const fatemaps = p.fatemaps;
  for (const { gender, year, month, panel, omit, dy } of cases) {
    p.fatemaps = function (...args) {
      const fm = fatemaps.apply(this, args);
      if (dy) fm.dy = dy;
      if (omit) delete fm.dy[omit[0]].ly[omit[1]];
      return fm;
    };
    form['input[name="xb"]:checked'] = gender;
    const snapshot = await PaipanFortuneApi.snapshot({
      mode: 'custom', datetime: `${year}-${String(month).padStart(2, '0')}-15T12:00:00`
    });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(snapshot.dayun_panel)), panel);
  }
  console.log('大运年表 PHP/browser snapshot parity passed');
})().catch(err => { console.error(err); process.exitCode = 1; });
