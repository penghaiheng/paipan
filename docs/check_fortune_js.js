#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const { isDeepStrictEqual } = require('util');

const suite = require('./fortune_test_vectors.json');
const layers = ['year', 'month', 'day', 'hour'];
const stems = '甲乙丙丁戊己庚辛壬癸';
const branches = '子丑寅卯辰巳午未申酉戌亥';
const cycle = Array.from({ length: 60 }, (_, i) => stems[i % 10] + branches[i % 12]);
const script = name => path.resolve(__dirname, '../js', name);

// Date is used only as a civil-clock carrier in the UI. Never let the
// runner's own DST gaps/offsets alter the fixture's Beijing clock reading.
process.env.TZ = 'UTC';
global.window = global;
global.__paipanShenshaConfigUrl = path.resolve(__dirname, '../lib/shensha_rules.json');
let inputs;
global.jQuery = selector => {
  if (typeof selector === 'function') return; // Do not start the UI's on-ready handlers.
  if (!Object.hasOwn(inputs, selector)) throw new Error(`Unknown form field: ${selector}`);
  return { val: () => inputs[selector] };
};
require(script('shensha.js'));
require(script('paipan.js'));
vm.runInThisContext(fs.readFileSync(script('paipan.gx.js'), 'utf8'), { filename: script('paipan.gx.js') });
require(script('fortune-panel.js'));

// Rule identities describe the GX definition, not an occurrence in a chart.
const ruleIdsByTitle = new Map(GX.map(([component, type, values, result, title]) =>
  [title, `gx.${component ? 'dz' : 'tg'}.${type}.${[...values].sort((a, b) => a - b).join('-')}.${result}`]));

function snapshot(v, chart) {
  const birth = chart.birth.split(/[-T:]/);
  inputs = { 'input[name="xb"]:checked': chart.gender };
  ['#yy', '#mm', '#dd', '#hh', '#mt', '#ss'].forEach((key, i) => { inputs[key] = birth[i]; });
  global.p.zwz = v.zwz ?? true;
  global.inf = { get: () => 'fixture' };
  global.JW = v.location ? { fixture: [null, null, v.location.longitude, v.location.latitude] } : {};
  return window.PaipanFortuneApi.snapshot({
    datetime: v.target, mode: 'custom', profile_id: v.location ? 'true-solar-v1' : 'default-v1'
  });
}

function equal(label, actual, expected) {
  if (!isDeepStrictEqual(actual, expected)) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function validate(label, row, v, chart) {
  if (!row || row.error) throw new Error(`${label}: no snapshot: ${JSON.stringify(row)}`);
  equal(`${label}.time_basis`, row.time_basis, v.location ? 'true_solar' : 'standard');
  equal(`${label}.natal.pillar_text`, row.natal.pillar_text, chart.pillars);
  for (const [i, layer] of layers.entries()) {
    const text = v.pillars[i];
    if (!cycle.includes(text)) throw new Error(`Invalid fixture pillar ${layer}: ${text}`);
    const panel = row[`${layer}_panel`];
    if (!panel) throw new Error(`${label}: missing ${layer}_panel`);
    const { tg, dz, gz } = panel.pillar;
    equal(`${label}.${layer}.pillar [text,tg,dz,gz]`, [panel.pillar.text, tg, dz, gz],
      [text, stems.indexOf(text[0]), branches.indexOf(text[1]), cycle.indexOf(text)]);
    equal(`${label}.${layer}.transit_shensha`, panel.shensha.supported, false);
    panel.relations.forEach((relation, index) => {
      const ruleId = ruleIdsByTitle.get(relation.title);
      if (!ruleId) throw new Error(`Unknown GX definition: ${relation.title}`);
      equal(`${label}.${layer}.${relation.title}.rule_id`, relation.rule_id, ruleId);
      const occurrence = panel.evidences.filter(item => item.id === `${layer}_panel.relation.${index}`);
      equal(`${label}.${layer}.occurrence ${index}`, occurrence.map(item => item.rule_id), [ruleId]);
    });
    const events = panel.evidences.filter(e => e.rule_id === 'event.transit_stem.ten_god');
    equal(`${label}.${layer}.event count`, events.length, 1);
    const e = events[0];
    equal(`${label}.${layer}.event.id`, e.id, `${layer}.event.ten_god`);
    equal(`${label}.${layer}.event.participants`, e.participants, [
      { scope: 'natal', layer: 'natal', pillar: 2 }, { scope: 'transit', layer, pillar: layer }
    ]);
    if (!e.topic || !e.ten_god) throw new Error(`${label}.${layer}: missing event topic/ten_god`);
    if (v.ten_gods) equal(`${label}.${layer}.event.ten_god`, e.ten_god, v.ten_gods[i]);
    if (v.topics) equal(`${label}.${layer}.event.topic`, e.topic, v.topics[i]);
    const cues = panel.evidences.filter(item => item.topic === '伴侣关系');
    for (const cue of cues) {
      equal(`${label}.${layer}.${cue.title}.participants`, cue.participants, [
        { scope: 'transit', layer, pillar: layer }, { scope: 'natal', layer: 'natal', pillar: 2 }
      ]);
      const direct = panel.relations.some(r => r.rule_id === cue.rule_id && r.title === cue.title &&
        r.component === 'dz' && r.target_pillar === layer && isDeepStrictEqual(r.natal_pillars, [2]));
      equal(`${label}.${layer}.${cue.title} direct natal day-branch relation`, direct, true);
    }
    if (v.partner_cues && v.partner_cues[layer]) {
      equal(`${label}.${layer}.partner cues`, cues.map(cue => cue.title).sort(), v.partner_cues[layer]);
    }
  }
}

// Compare rule identities and natal positions without relying on encounter order.
function relationKeys(panel) {
  return panel.relations.map(r => JSON.stringify([r.rule_id, r.component, r.title, r.target_pillar,
    [...r.natal_pillars].sort((a, b) => a - b)])).sort();
}

async function main() {
  if (!suite.vectors.length) throw new Error('Empty fixture set');
  const php = JSON.parse(execFileSync(process.argv[2] || 'php',
    [path.resolve(__dirname, 'check_fortune.php'), '--vectors-json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 8 * 1024 * 1024 }));
  equal('PHP case names', Object.keys(php), suite.vectors.map(v => v.name));
  for (const v of suite.vectors) {
    try {
      const chart = suite.natal_charts[v.natal];
      const js = await snapshot(v, chart);
      const reference = php[v.name];
      validate('PHP', reference, v, chart);
      validate('JS', js, v, chart);
      equal('effective_datetime PHP/JS', js.effective_datetime, reference.effective_datetime);
      for (const layer of layers) {
        const key = `${layer}_panel`, a = js[key], b = reference[key];
        equal(`${key}.boundary PHP/JS`, a.boundary, b.boundary);
        equal(`${key}.relations PHP/JS`, relationKeys(a), relationKeys(b));
        const cues = panel => panel.evidences.filter(e => e.topic === '伴侣关系').map(e => e.title).sort();
        equal(`${key}.partner cues PHP/JS`, cues(a), cues(b));
        const event = panel => panel.evidences.find(e => e.rule_id === 'event.transit_stem.ten_god');
        for (const field of ['id', 'topic', 'ten_god', 'participants']) {
          equal(`${key}.event.${field} PHP/JS`, event(a)[field], event(b)[field]);
        }
      }
      console.log(`[PASS] ${v.name}: ${v.pillars.join(' ')}`);
    } catch (error) {
      console.error(`[FAIL] ${v.name} (${v.target}, natal=${v.natal}): ${error.message}`);
      process.exitCode = 1;
    }
  }
}

main().catch(error => { console.error(`[FAIL] fortune vectors: ${error.message}`); process.exitCode = 1; });
