// 输入为 fatemaps 的原始返回值（含带命名属性的数组），不需要重新排盘。
(function (window) {
  'use strict';

  const stems = '甲乙丙丁戊己庚辛壬癸';
  const branches = '子丑寅卯辰巳午未申酉戌亥';

  function index(value, length) {
    return Number.isInteger(value) && value >= 0 && value < length;
  }

  function branchRelation(a, b) {
    if (!index(a, 12) || !index(b, 12)) return '';
    if ((a + b) % 12 === 1) return '六合';
    if (Math.abs(a - b) === 6) return '六冲';
    return '';
  }

  // 木火土金水依次相生；相隔两位为我克，相隔三位为克我。
  function stemOffset(day, annual) {
    if (!index(day, 10) || !index(annual, 10)) return -1;
    return (Math.floor(annual / 2) - Math.floor(day / 2) + 5) % 5;
  }

  function calculate(chart) {
    chart = chart || {};
    const day = (chart.tg || [])[2];
    const dz = chart.dz || [];
    const years = [];
    if (Array.isArray(chart.dy)) chart.dy.forEach(period => {
      if (period && Array.isArray(period.ly)) period.ly.forEach(row => {
        if (row && Number.isSafeInteger(row.year)) years.push(row);
      });
    });
    years.sort((a, b) => a.year - b.year);

    function examples(rule) {
      const hits = [];
      for (const row of years) {
        const reason = rule(row);
        if (reason) hits.push(`${row.year}年（${reason}）`);
      }
      return hits;
    }
    function card(title, summary, groups, note) {
      const text = [summary, ...groups.map(([label, hits]) =>
        label + '：' + (hits.join('、') || '盘中无可列举的年份')), note].join('。');
      return { title, text, summary, groups, note };
    }

    function palace(pillar, label) {
      return examples(row => {
        const relation = branchRelation(row.lyebn, dz[pillar]);
        return relation && `流年${branches[row.lyebn]}与${label}${branches[dz[pillar]]}${relation}`;
      });
    }

    const wealth = examples(row => stemOffset(day, row.lyean) === 2 &&
      `流年${stems[row.lyean]}为${day % 2 === row.lyean % 2 ? '偏财' : '正财'}`);
    const peers = examples(row => stemOffset(day, row.lyean) === 0 &&
      `流年${stems[row.lyean]}为${day % 2 === row.lyean % 2 ? '比肩' : '劫财'}`);
    const office = examples(row => stemOffset(day, row.lyean) === 3 &&
      `流年${stems[row.lyean]}为${day % 2 === row.lyean % 2 ? '七杀' : '正官'}`);
    const rhythm = examples(row => branchRelation(row.lyebn, dz[1]) === '六冲' &&
      `流年${branches[row.lyebn]}冲月支${branches[dz[1]]}`);

    const marriage = palace(2, '日支');
    return [
      card('婚姻关系', `年表内有 ${marriage.length} 个关系参考年份。`, [['夫妻宫 · 六合 / 六冲', marriage]], '参考年份不是婚期，也不代表婚姻次数。'),
      card('财运强弱', `年表流年天干中${wealth.length ? '出现财星' : '未见财星'}。`, [['财星较强 · 正财 / 偏财', wealth], ['财星较弱 · 比肩 / 劫财', peers]], '强弱仅指财星是否显现，不表示实际盈亏。'),
      card('事业转折', '以流年官杀为线索，回顾职责变化。', [['官杀 · 正官 / 七杀', office]], '不据此预测升迁或转职。'),
      card('子女与照护', '以时支合冲为线索，回顾家庭照护。', [['子女宫 · 六合 / 六冲', palace(3, '时支')]], '八字不能判断是否会有后代或子女性别。'),
      card('健康与作息', '以月支六冲为线索，回顾生活节律。', [['月支 · 六冲', rhythm]], '这些年份不表示健康风险。八字不能预测重病时间或预期寿命。')
    ];
  }

  window.PaipanLifeEvents = { calculate };
})(window);
