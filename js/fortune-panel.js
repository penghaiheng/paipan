(function (window, $) {
  if (!$ || !window.p) return;

  var STORAGE_KEY = 'paipan_fortune_review_v1';
  var PILLAR_LABELS = ['年柱', '月柱', '日柱', '时柱'];

  var profiles = [
    {
      id: 'default-v1',
      name: '默认配置（标准时）',
      year_boundary: 'lichun',
      month_boundary: 'jieqi',
      day_boundary: 'existing_zwz_setting',
      time_basis: 'standard',
      dayun_method: 'rough'
    },
    {
      id: 'true-solar-v1',
      name: '默认配置（真太阳时）',
      year_boundary: 'lichun',
      month_boundary: 'jieqi',
      day_boundary: 'existing_zwz_setting',
      time_basis: 'true_solar',
      dayun_method: 'rough'
    }
  ];

  function pad2(value) {
    return value < 10 ? '0' + value : '' + value;
  }

  function toChinaStandardInputValue(date) {
    return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 19);
  }

  function normalizeInputDateTime(value) {
    if (!value) return '';
    return value.length === 16 ? value + ':00' : value;
  }

  function parseInputDateTime(value) {
    var match = typeof value === 'string' && /^(-?\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
    if (!match) return null;
    var parts = partsFromArray([match[1], match[2], match[3], match[4], match[5], match[6] || '00']);
    if (parts.year < -1000 || parts.year > 3000 || !p.ValidDate(parts.year, parts.month, parts.day)
        || parts.hour > 23 || parts.minute > 59 || parts.second > 59) return null;
    return parts;
  }

  function escapeHtml(value) {
    if (value === undefined || value === null) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function partsToText(parts) {
    if (!parts) return '-';
    return parts.year + '-' + pad2(parts.month) + '-' + pad2(parts.day) + ' ' + pad2(parts.hour) + ':' + pad2(parts.minute) + ':' + pad2(parts.second);
  }

  function partsFromArray(parts) {
    return {
      year: parseInt(parts[0], 10),
      month: parseInt(parts[1], 10),
      day: parseInt(parts[2], 10),
      hour: parseInt(parts[3], 10),
      minute: parseInt(parts[4], 10),
      second: parseInt(parts[5], 10)
    };
  }

  function posMod(value, mod) {
    return ((value % mod) + mod) % mod;
  }

  function getSelectedProfile(profileId) {
    for (var i = 0; i < profiles.length; i++) {
      if (profiles[i].id === profileId) return profiles[i];
    }
    return profiles[0];
  }

  function getCityCoordinate() {
    try {
      if (typeof inf === 'undefined' || typeof JW === 'undefined' || !inf || !inf.get) return null;
      var id = inf.get();
      if (!JW[id] || !Number.isFinite(JW[id][2]) || Math.abs(JW[id][2]) > 180
          || !Number.isFinite(JW[id][3]) || Math.abs(JW[id][3]) > 90) return null;
      return {
        longitude: JW[id][2],
        latitude: JW[id][3]
      };
    } catch (e) {
      return null;
    }
  }

  function buildPillar(tg, dz) {
    var gz = p.GZ(tg, dz);
    return {
      tg: tg,
      dz: dz,
      gz: gz,
      text: p.ctg[tg] + p.cdz[dz],
      tg_text: p.ctg[tg],
      dz_text: p.cdz[dz]
    };
  }

  function locateJieMonth(spcjd, jr) {
    var tm = 0;
    for (var j = 0; ; j++) {
      if (spcjd < jr[21 + 2 * j]) {
        tm = j - 1;
        break;
      }
    }
    var startJieIndex = posMod(21 + 2 * tm, 24);
    var nextJieIndex = posMod(21 + 2 * tm + 2, 24);
    return {
      month_index: posMod(tm, 12),
      start_jd: jr[21 + 2 * tm],
      next_jd: jr[21 + 2 * tm + 2],
      start_jie_index: startJieIndex,
      next_jie_index: nextJieIndex,
      current_jie: p.jq[startJieIndex],
      next_jie: p.jq[nextJieIndex]
    };
  }

  function getWuhuMonthStem(yearTg, monthIndex) {
    var start;
    if (yearTg === 0 || yearTg === 5) start = 2;
    else if (yearTg === 1 || yearTg === 6) start = 4;
    else if (yearTg === 2 || yearTg === 7) start = 6;
    else if (yearTg === 3 || yearTg === 8) start = 8;
    else start = 0;
    return posMod(start + monthIndex, 10);
  }

  function resolveEffectiveDateTime(parts, coord) {
    var baseJd = p.Jdays(parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second);
    if (baseJd === false) return null;

    var rt = {
      input_datetime: parts,
      time_basis: 'standard',
      standard_jd: baseJd,
      effective_jd: baseJd,
      standard_datetime: parts,
      effective_datetime: parts,
      longitude: null,
      latitude: null,
      pty: null,
      zty: null
    };

    if (coord) {
      var ptyJd = baseJd - (p.J - coord.longitude) * 4 / 60 / 24;
      var ztyJd = p.zty(baseJd, coord.longitude, coord.latitude);
      if (!Number.isFinite(ztyJd)) throw new Error('真太阳时计算失败');
      rt.time_basis = 'true_solar';
      rt.longitude = coord.longitude;
      rt.latitude = coord.latitude;
      rt.pty = partsFromArray(p.Jtime(ptyJd));
      rt.zty = partsFromArray(p.Jtime(ztyJd));
      rt.effective_jd = ztyJd;
      rt.effective_datetime = rt.zty;
    }
    return rt;
  }

  function getFortunePillars(parts, coord) {
    var time = resolveEffectiveDateTime(parts, coord);
    if (!time) return null;
    var ed = time.effective_datetime;
    var gz = p.GetGZ(ed.year, ed.month, ed.day, ed.hour, ed.minute, ed.second, time.standard_jd);
    if (!gz) return null;

    var tg = gz[0];
    var dz = gz[1];
    var ob = gz[2];
    var jm = locateJieMonth(time.standard_jd, ob.jr);

    var yearStartJd = p.GetAdjustedJQ(ob.ty - 1, false)[21];
    var yearNextJd = p.GetAdjustedJQ(ob.ty, false)[21];

    var monthTgByWuhu = getWuhuMonthStem(tg[0], jm.month_index);
    var monthDzByJie = posMod(2 + jm.month_index, 12);

    return {
      input: {
        datetime: parts,
        longitude: time.longitude,
        latitude: time.latitude
      },
      time_basis: time.time_basis,
      effective_datetime: ed,
      effective_aux: {
        standard_datetime: time.standard_datetime,
        pty: time.pty,
        zty: time.zty
      },
      profile: {
        year_boundary: 'lichun',
        month_boundary: 'jieqi',
        day_boundary: p.zwz ? 'existing_zwz_setting' : 'zi_23'
      },
      target: {
        tg: tg,
        dz: dz,
        gz: [p.GZ(tg[0], dz[0]), p.GZ(tg[1], dz[1]), p.GZ(tg[2], dz[2]), p.GZ(tg[3], dz[3])]
      },
      year_panel: {
        pillar: buildPillar(tg[0], dz[0]),
        boundary: {
          type: 'lichun',
          effective_year: ob.ty,
          start: { name: '立春', datetime: partsFromArray(p.Jtime(yearStartJd)) },
          next: { name: '立春', datetime: partsFromArray(p.Jtime(yearNextJd)) }
        },
        evidences: [
          { id: 'year.pillar', layer: 'year', rule_id: 'calendar.lichun.year_pillar', title: '流年以立春换年', detail: '年柱由立春边界确定', polarity: 'neutral', participants: [{ scope: 'transit', layer: 'year', pillar: 'year' }] }
        ]
      },
      month_panel: {
        pillar: buildPillar(tg[1], dz[1]),
        boundary: {
          type: 'jieqi',
          month_index: jm.month_index,
          current_jie: jm.current_jie,
          next_jie: jm.next_jie,
          start: { name: jm.current_jie, datetime: partsFromArray(p.Jtime(jm.start_jd)) },
          next: { name: jm.next_jie, datetime: partsFromArray(p.Jtime(jm.next_jd)) }
        },
        wuhu_dun: {
          year_tg: tg[0],
          month_index_from_yin: jm.month_index,
          expected_month_tg: monthTgByWuhu,
          expected_month_dz: monthDzByJie,
          matches_getgz: monthTgByWuhu === tg[1] && monthDzByJie === dz[1]
        },
        evidences: [
          { id: 'month.pillar', layer: 'month', rule_id: 'calendar.jieqi.month_pillar', title: '流月以十二节换月', detail: '当前流月由节气月边界确定', polarity: 'neutral', participants: [{ scope: 'transit', layer: 'month', pillar: 'month' }] },
          { id: 'month.wuhu', layer: 'month', rule_id: 'calendar.wuhu_dun.month_stem', title: '流月干按五虎遁顺推', detail: '从流年干确定寅月干后顺推当月', polarity: 'neutral', participants: [{ scope: 'transit', layer: 'month', pillar: 'month' }] }
        ]
      },
      day_panel: {
        pillar: buildPillar(tg[2], dz[2]),
        boundary: {
          type: 'existing_zwz_setting',
          zwz: !!p.zwz,
          description: p.zwz ? '区分早晚子时(23:00-23:59按上一日柱)' : '不区分早晚子时(23:00换日)'
        },
        evidences: [
          { id: 'day.pillar', layer: 'day', rule_id: 'calendar.getgz.day_pillar', title: '流日复用 GetGZ 日柱', detail: '日柱按现有 GetGZ 与 zwz 开关计算', polarity: 'neutral', participants: [{ scope: 'transit', layer: 'day', pillar: 'day' }] }
        ]
      },
      hour_panel: {
        pillar: buildPillar(tg[3], dz[3]),
        boundary: {
          type: 'shichen',
          label: p.cdz[dz[3]] + '时（' + pad2((2 * dz[3] + 23) % 24) + ':00 至 ' + pad2((2 * dz[3] + 1) % 24) + ':00）'
        },
        evidences: [
          { id: 'hour.pillar', layer: 'hour', rule_id: 'calendar.getgz.hour_pillar', title: '流时复用 GetGZ 时柱', detail: '取实际计算时间的 GetGZ 时柱', polarity: 'neutral', participants: [{ scope: 'transit', layer: 'hour', pillar: 'hour' }] }
        ]
      }
    };
  }

  function buildRelations(natalTg, natalDz, panelKey, targetTg, targetDz, targetIndex) {
    var gxs = GetGX(natalTg.concat([targetTg]), natalDz.concat([targetDz]));
    var result = [];
    for (var comp = 0; comp < gxs.length; comp++) {
      var list = gxs[comp] || [];
      for (var i = 0; i < list.length; i++) {
        var posMap = list[i][0] || {};
        var meta = list[i][1] || [];
        var keys = Object.keys(posMap).map(function (k) { return parseInt(k, 10); });
        if (keys.indexOf(targetIndex) === -1) continue;
        var natalPositions = keys.filter(function (k) { return k >= 0 && k <= 3; });
        if (natalPositions.length === 0) continue;
        var values = meta[2].slice().sort(function (a, b) { return a - b; });
        result.push({
          rule_id: 'gx.' + (comp === 0 ? 'tg' : 'dz') + '.' + meta[1] + '.' + values.join('-') + '.' + meta[3],
          title: meta[4],
          component: comp === 0 ? 'tg' : 'dz',
          natal_pillars: natalPositions,
          target_pillar: panelKey.replace('_panel', '')
        });
      }
    }
    return result;
  }

  function appendRelationEvidences(panel, panelKey) {
    var rels = panel.relations || [];
    for (var i = 0; i < rels.length; i++) {
      var evidence = {
        id: panelKey + '.relation.' + i,
        layer: panelKey.replace('_panel', ''),
        rule_id: rels[i].rule_id,
        title: rels[i].title,
        detail: '命中本命与' + panelKey.replace('_panel', '') + '柱的干支关系',
        polarity: 'neutral',
        participants: [{ scope: 'transit', layer: panelKey.replace('_panel', ''), pillar: panelKey.replace('_panel', '') }].concat(
          (rels[i].natal_pillars || []).map(function (pos) {
            return { scope: 'natal', layer: 'natal', pillar: pos };
          })
        )
      };
      if (rels[i].component === 'dz' && rels[i].natal_pillars.length === 1 && rels[i].natal_pillars[0] === 2) {
        evidence.topic = '伴侣关系';
        evidence.detail = '流转地支与本命日支：' + rels[i].title;
      }
      panel.evidences.push(evidence);
    }
  }

  // Match the natal 年表, not the civil year or an inferred 交运 instant.
  function lookupDayun(dy, year) {
    var panel = { basis: 'fatemaps.dy.ly.year', precision: 'year_table', status: 'unknown', effective_year: year, decade: null, yearly: null };
    if (!Array.isArray(dy) || !Number.isInteger(year)) return panel;
    var first = Infinity, last = -Infinity;
    for (var k = 0; k < dy.length; k++) {
      var d = dy[k];
      if (!d || !Array.isArray(d.ly)) continue;
      for (var i = 0; i < d.ly.length; i++) {
        var row = d.ly[i];
        if (!row || !Number.isInteger(row.year)) continue;
        first = Math.min(first, row.year);
        last = Math.max(last, row.year);
        if (row.year !== year) continue;
        if (![d.zfma, d.zfmb, row.lye].every(function (s) { return typeof s === 'string' && s.trim() !== ''; }) ||
            ![d.zqage, d.zboz, row.age].every(Number.isInteger) ||
            d.zqage < 1 || row.age < d.zqage || row.age > d.zboz) return panel;
        panel.status = 'active';
        panel.decade = { index: k, text: d.zfma + d.zfmb, start_age: d.zqage, end_age: d.zboz };
        panel.yearly = { year: row.year, text: row.lye, age: row.age };
        return panel;
      }
    }
    if (first <= last) {
      if (year < first) panel.status = 'before';
      if (year > last) panel.status = 'after';
    }
    return panel;
  }

  function extractNatal(coord) {
    var xb = parseInt($('input[name="xb"]:checked').val() || '0', 10);
    var yy = parseInt($('#yy').val(), 10);
    var mm = parseInt($('#mm').val(), 10);
    var dd = parseInt($('#dd').val(), 10);
    var hh = parseInt($('#hh').val(), 10);
    var mt = parseInt($('#mt').val(), 10);
    var ss = parseInt($('#ss').val(), 10);
    if (!p.ValidDate(yy, mm, dd)) return null;

    var fm;
    if (coord) {
      fm = p.fatemaps(xb, yy, mm, dd, hh, mt, ss, coord.longitude, coord.latitude);
    } else {
      fm = p.fatemaps(xb, yy, mm, dd, hh, mt, ss);
    }
    return fm && fm.tg && fm.dz ? fm : null;
  }

  function describeNatal(fm) {
    return {
      tg: fm.tg,
      dz: fm.dz,
      gz: [p.GZ(fm.tg[0], fm.dz[0]), p.GZ(fm.tg[1], fm.dz[1]), p.GZ(fm.tg[2], fm.dz[2]), p.GZ(fm.tg[3], fm.dz[3])],
      pillar_text: [p.ctg[fm.tg[0]] + p.cdz[fm.dz[0]], p.ctg[fm.tg[1]] + p.cdz[fm.dz[1]], p.ctg[fm.tg[2]] + p.cdz[fm.dz[2]], p.ctg[fm.tg[3]] + p.cdz[fm.dz[3]]],
      shensha: {
        lines: fm.shensha || [],
        items: fm.shensha_detail || []
      }
    };
  }

  function analyzeFortune(payload) {
    var profile = getSelectedProfile(payload.profile_id || profiles[0].id);
    var parts = parseInputDateTime(payload.datetime);
    if (!parts) throw new Error('datetime 格式无效');

    var coord = null;
    if (profile.time_basis === 'true_solar') {
      coord = getCityCoordinate();
      if (!coord) throw new Error('真太阳时需要有效经纬度，请选择城市');
    }
    var fm = extractNatal(coord);
    if (!fm) throw new Error('当前本命输入无效，请先设置本命时间');
    var natal = describeNatal(fm);

    var fortune = getFortunePillars(parts, coord);
    if (!fortune) throw new Error('目标时刻计算失败');

    var panelDefs = [
      { key: 'year_panel', tg: fortune.year_panel.pillar.tg, dz: fortune.year_panel.pillar.dz, targetIndex: 4 },
      { key: 'month_panel', tg: fortune.month_panel.pillar.tg, dz: fortune.month_panel.pillar.dz, targetIndex: 4 },
      { key: 'day_panel', tg: fortune.day_panel.pillar.tg, dz: fortune.day_panel.pillar.dz, targetIndex: 4 },
      { key: 'hour_panel', tg: fortune.hour_panel.pillar.tg, dz: fortune.hour_panel.pillar.dz, targetIndex: 4 }
    ];

    for (var i = 0; i < panelDefs.length; i++) {
      var def = panelDefs[i];
      var panel = fortune[def.key];
      panel.relations = buildRelations(natal.tg, natal.dz, def.key, def.tg, def.dz, def.targetIndex);
      panel.shensha = {
        supported: false,
        source_scope: 'natal',
        target_scope: 'transit',
        items: [],
        reason: '当前规则引擎仅对单组四柱做本命神煞计算，未内置“本命触发、流转目标”跨组判定。'
      };
      panel.evidences.push({
        id: def.key + '.shensha.unsupported',
        layer: def.key.replace('_panel', ''),
        rule_id: 'shensha.transit.unsupported',
        title: '流转神煞检查未启用',
        detail: '仅输出本命神煞，流转目标检查暂未启用',
        polarity: 'neutral',
        participants: [{ scope: 'natal', layer: 'natal' }, { scope: 'transit', layer: def.key.replace('_panel', '') }]
      });
      appendRelationEvidences(panel, def.key);
      var layer = def.key.replace('_panel', '');
      var dayStem = natal.tg[2];
      var god = p.dgs[def.tg][dayStem];
      panel.evidences.push({
        id: layer + '.event.ten_god', layer: layer, rule_id: 'event.transit_stem.ten_god',
        topic: ['学业进修', '同辈合作', '创作表达', '财务收支', '事业任职'][Math.floor(god / 2)],
        ten_god: p.ssq[god], title: '流转天干相对本命日干的十神',
        detail: '本命日干' + p.ctg[dayStem] + '，流转天干' + p.ctg[def.tg] + '：' + p.ssq[god],
        polarity: 'neutral',
        participants: [{ scope: 'natal', layer: 'natal', pillar: 2 }, { scope: 'transit', layer: layer, pillar: layer }]
      });
    }

    return {
      input: fortune.input,
      time_basis: fortune.time_basis,
      effective_datetime: fortune.effective_datetime,
      effective_aux: fortune.effective_aux,
      profile: fortune.profile,
      natal: natal,
      natal_shensha: natal.shensha,
      life_events: payload.mode === 'daily' || payload.mode === 'today' ? window.PaipanLifeEvents.calculate(fm) : undefined,
      dayun_panel: lookupDayun(fm.dy, fortune.year_panel.boundary.effective_year),
      year_panel: fortune.year_panel,
      month_panel: fortune.month_panel,
      day_panel: fortune.day_panel,
      hour_panel: fortune.hour_panel,
      summary: {
        score: null,
        level: '未启用',
        text: '评分暂未启用，当前展示为确定性历法和关系计算。'
      },
      meta: {
        calculated_at: new Date().toISOString(),
        input_datetime: normalizeInputDateTime(payload.datetime),
        effective_datetime: partsToText(fortune.effective_datetime),
        profile_id: profile.id,
        score_enabled: false,
        is_mock: false,
        algorithm_version: 'fortune_panels_v2'
      }
    };
  }

  function readReviews() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveReviews(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  var api = {
    getProfiles: function () {
      return Promise.resolve({ profiles: profiles });
    },
    createSnapshot: function (payload) {
      if (!payload || !payload.datetime || !payload.mode) {
        return Promise.reject(new Error('datetime 和 mode 为必填'));
      }
      try {
        return Promise.resolve(analyzeFortune(payload));
      } catch (err) {
        return Promise.reject(err);
      }
    },
    createReview: function (payload) {
      var items = readReviews();
      var record = {
        id: 'review-' + Date.now(),
        event_time: payload.event_time,
        event_label: payload.event_label || '',
        note: payload.note || '',
        snapshot: payload.snapshot,
        created_at: new Date().toISOString()
      };
      items.unshift(record);
      saveReviews(items);
      return Promise.resolve(record);
    },
    listReview: function () {
      return Promise.resolve({ items: readReviews() });
    }
  };

  window.PaipanFortuneApi = {
    getProfiles: function () {
      return api.getProfiles();
    },
    getProfilesEndpoint: function () {
      return 'GET /api/fortune/profiles';
    },
    snapshot: function (payload) {
      return api.createSnapshot(payload);
    },
    snapshotEndpoint: function () {
      return 'POST /api/fortune/snapshot';
    },
    saveReview: function (payload) {
      return api.createReview(payload);
    },
    saveReviewEndpoint: function () {
      return 'POST /api/fortune/review';
    },
    listReview: function () {
      return api.listReview();
    },
    listReviewEndpoint: function () {
      return 'GET /api/fortune/review';
    }
  };

  function renderPanel(panelName, panel) {
    if (!panel) return '';

    var boundaryHtml = '';
    if (panel.boundary && panel.boundary.type === 'lichun') {
      boundaryHtml = '立春边界（北京时间）：' + escapeHtml(partsToText(panel.boundary.start.datetime)) + ' ～ ' + escapeHtml(partsToText(panel.boundary.next.datetime));
    } else if (panel.boundary && panel.boundary.type === 'jieqi') {
      boundaryHtml = '当前节（北京时间）：' + escapeHtml(panel.boundary.current_jie) + '（' + escapeHtml(partsToText(panel.boundary.start.datetime)) + '）→ 下节：' + escapeHtml(panel.boundary.next_jie) + '（' + escapeHtml(partsToText(panel.boundary.next.datetime)) + '）';
    } else if (panel.boundary && panel.boundary.type === 'shichen') {
      boundaryHtml = '时辰边界：' + escapeHtml(panel.boundary.label);
    } else if (panel.boundary) {
      boundaryHtml = '日界设置：' + escapeHtml(panel.boundary.description || '-');
    }

    var relationHtml = '';
    var relations = panel.relations || [];
    if (relations.length === 0) {
      relationHtml = '<li>无命中关系</li>';
    } else {
      for (var i = 0; i < relations.length; i++) {
        var rp = (relations[i].natal_pillars || []).map(function (idx) { return PILLAR_LABELS[idx]; }).join('、');
        relationHtml += '<li>' + escapeHtml(relations[i].title) + '（本命参与：' + escapeHtml(rp) + '）</li>';
      }
    }

    var evidenceHtml = '';
    var evidences = panel.evidences || [];
    if (evidences.length === 0) {
      evidenceHtml = '<li>无</li>';
    } else {
      for (var j = 0; j < evidences.length; j++) {
        evidenceHtml += '<li><strong>' + escapeHtml(evidences[j].title) + '</strong> [' + escapeHtml(evidences[j].rule_id) + '] - ' + escapeHtml(evidences[j].detail) + '</li>';
      }
    }

    var shenshaText = panel.shensha && panel.shensha.supported === false
      ? '未启用（' + escapeHtml(panel.shensha.reason || '') + '）'
      : '已启用';

    var extra = '';
    if (panelName === '流月盘' && panel.wuhu_dun) {
      extra = '<div>五虎遁核对：' + (panel.wuhu_dun.matches_getgz ? '一致' : '不一致') + '</div>';
    }

    return '' +
      '<div class="fortune-panel-block">' +
      '<div><strong>' + escapeHtml(panelName) + '</strong>：' + escapeHtml((panel.pillar || {}).text || '-') + '</div>' +
      '<div>' + boundaryHtml + '</div>' +
      extra +
      '<div>神煞（本命触发→流转目标）：' + shenshaText + '</div>' +
      '<div>关系：</div><ul class="fortune-evidence-list">' + relationHtml + '</ul>' +
      '<div>证据链：</div><ul class="fortune-evidence-list">' + evidenceHtml + '</ul>' +
      '</div>';
  }

  function renderEventTopics(snapshot) {
    var labels = { year: '流年', month: '流月', day: '流日', hour: '流时' };
    var rows = [];
    Object.keys(labels).forEach(function (layer) {
      var panel = snapshot[layer + '_panel'];
      (panel && panel.evidences || []).forEach(function (item) {
        if (item.topic) rows.push('<li>' + labels[layer] + ' · ' + escapeHtml(item.topic) + '：' + escapeHtml(item.detail) + '</li>');
      });
    });
    if (!rows.length) return '';
    return '<div class="fortune-panel-block"><strong>人生事项参考</strong>' +
      '<div>按传统十神、日支关系归类，供与实际经历对照。主题不是事件预告，也没有吉凶分数。</div><ul>' +
      rows.join('') + '</ul></div>';
  }

  function renderDayun(panel) {
    if (!panel) return ''; // Older saved snapshots have no natal 年表 lookup.
    var labels = { before: '早于年表范围', after: '晚于年表范围', unknown: '无对应年表条目' };
    var detail = labels[panel.status] || labels.unknown;
    if (panel.status === 'active' && panel.decade && panel.yearly) {
      detail = panel.decade.text + '大运（虚岁' + panel.decade.start_age + '～' + panel.decade.end_age +
        '），流年' + panel.yearly.text + '（虚岁' + panel.yearly.age + '）';
    }
    return '<div class="fortune-panel-block"><strong>大运年表</strong>（按节气年查表，非精确交运时刻）：' +
      escapeHtml(panel.effective_year) + '年 · ' + escapeHtml(detail) + '</div>';
  }

  function renderSnapshot(containerSelector, snapshot) {
    var meta = snapshot.meta || {};
    var summary = snapshot.summary || {};

    var html = '' +
      '<div class="fortune-placeholder-badge">评分暂未启用，当前展示为确定性历法和关系计算</div>' +
      '<div class="fortune-summary">总览：' + escapeHtml(summary.level || '-') + ' - ' + escapeHtml(summary.text || '-') + '</div>' +
      '<div class="fortune-meta">计算时间：' + escapeHtml(meta.calculated_at || '-') +
      '<br />输入时间：' + escapeHtml(meta.input_datetime || '-') +
      '<br />实际计算时间：' + escapeHtml(meta.effective_datetime || '-') +
      '<br />时制：' + escapeHtml(snapshot.time_basis || '-') + '</div>' +
      '<div class="fortune-meta">本命四柱：' + escapeHtml((snapshot.natal && snapshot.natal.pillar_text ? snapshot.natal.pillar_text.join(' / ') : '-')) + '</div>' +
      renderEventTopics(snapshot) +
      renderDayun(snapshot.dayun_panel) +
      renderPanel('流年盘', snapshot.year_panel) +
      renderPanel('流月盘', snapshot.month_panel) +
      renderPanel('流日盘', snapshot.day_panel) +
      renderPanel('流时盘', snapshot.hour_panel);

    if (snapshot.life_events) {
      var evidence = snapshot.day_panel.evidences.filter(function (item) { return item.topic; });
      html = '<h4>' + escapeHtml(meta.input_datetime.slice(0, 10)) + ' · 流日' +
        escapeHtml(snapshot.day_panel.pillar.text) + '</h4><ul>' + evidence.map(function (item) {
          return '<li>' + escapeHtml(item.topic) + '：' + escapeHtml(item.detail) + '</li>';
        }).join('') + '</ul><details><summary>查看当天四层排盘与依据</summary>' + html + '</details>';
      $('#fortune-life-events').html('<h3>重要事件 · 本命年表参考</h3><div class="event-grid">' +
        snapshot.life_events.map(function (event) {
          return '<article class="event-card"><h4>' + escapeHtml(event.title) + '</h4><p>' +
            escapeHtml(event.summary) + '</p><p class="fortune-meta">' + escapeHtml(event.note) + '</p>' +
            event.groups.map(function (group) {
              var label = escapeHtml(group[0]), rows = group[1];
              if (!rows.length) return '<p>' + label + '：无匹配年份</p>';
              return '<details><summary>' + label + '（' + rows.length + ' 个年份）</summary><ul>' +
                rows.map(function (row) { return '<li>' + escapeHtml(row) + '</li>'; }).join('') + '</ul></details>';
            }).join('') + '</article>';
        }).join('') + '</div>');
    }
    $(containerSelector).html(html);
  }

  function renderReviewList(items) {
    var $list = $('#fortune-review-list');
    if (!items || items.length === 0) {
      $list.html('<li>暂无回看记录</li>');
      return;
    }

    var html = '';
    for (var i = 0; i < items.length; i++) {
      var row = items[i];
      html += '<li><button type="button" class="fortune-review-item" data-id="' + escapeHtml(row.id) + '">'
        + escapeHtml(row.event_time) + ' - ' + escapeHtml(row.event_label || '未命名事件') + '</button></li>';
    }
    $list.html(html);
  }

  function loadReviewList() {
    return window.PaipanFortuneApi.listReview().then(function (res) {
      renderReviewList(res.items || []);
      return res.items || [];
    });
  }

  function initProfiles() {
    return window.PaipanFortuneApi.getProfiles().then(function (res) {
      var options = '';
      var items = res.profiles || [];
      for (var i = 0; i < items.length; i++) {
        options += '<option value="' + escapeHtml(items[i].id) + '">' + escapeHtml(items[i].name) + '</option>';
      }
      $('#fortune-profile-select').html(options);
    });
  }

  function runSnapshot(mode, inputValue, targetSelector, context) {
    return window.PaipanFortuneApi.snapshot({
      datetime: normalizeInputDateTime(inputValue),
      mode: mode,
      profile_id: $('#fortune-profile-select').val() || profiles[0].id,
      context: context || null
    }).then(function (snapshot) {
      renderSnapshot(targetSelector, snapshot);
      return snapshot;
    });
  }

  $(function () {
    if (!$('#fortune-panel').length) return;

    var now = new Date();
    var nowInput = toChinaStandardInputValue(now);
    $('#fortune-date').val(nowInput.slice(0, 10));
    $('#fortune-custom-datetime').val(nowInput);
    $('#fortune-review-time').val(nowInput);

    function refreshDay() {
      var date = $('#fortune-date').val();
      $('#fortune-life-events').html('');
      if (!date) {
        $('#fortune-today-card').text('请选择有效的查询日期');
        return;
      }
      var today = toChinaStandardInputValue(new Date()).slice(0, 10);
      return runSnapshot(date === today ? 'today' : 'daily', date + 'T12:00:00', '#fortune-today-card', null).catch(function (err) {
        $('#fortune-today-card').text('计算失败：' + err.message);
      });
    }
    initProfiles().then(refreshDay);
    $('#fortune-date').on('change', refreshDay);
    $('#fortune-today').on('click', function () {
      $('#fortune-date').val(toChinaStandardInputValue(new Date()).slice(0, 10));
      refreshDay();
    });
    $('#birth, #fortune-profile-select').on('change', function () {
      $('#fortune-custom-result').html('');
      refreshDay();
    });

    $('#fortune-custom-calc').on('click', function () {
      var value = $('#fortune-custom-datetime').val();
      if (!value) {
        $('#fortune-custom-result').html('请选择时间');
        return;
      }
      runSnapshot('custom', value, '#fortune-custom-result', null).catch(function (err) {
        $('#fortune-custom-result').html('计算失败：' + err.message);
      });
    });

    $('#fortune-review-save').on('click', function () {
      var eventTime = $('#fortune-review-time').val();
      var label = $('#fortune-review-label').val();
      var note = $('#fortune-review-note').val();
      if (!eventTime) {
        $('#fortune-review-result').html('请先输入事件时间');
        return;
      }

      runSnapshot('review', eventTime, '#fortune-review-result', { event_label: label, note: note }).then(function (snapshot) {
        return window.PaipanFortuneApi.saveReview({
          event_time: normalizeInputDateTime(eventTime),
          event_label: label,
          note: note,
          snapshot: snapshot
        });
      }).then(function () {
        $('#fortune-review-label').val('');
        $('#fortune-review-note').val('');
        return loadReviewList();
      }).catch(function (err) {
        $('#fortune-review-result').html('保存失败：' + err.message);
      });
    });

    $('#fortune-review-list').on('click', '.fortune-review-item', function () {
      var targetId = $(this).data('id');
      window.PaipanFortuneApi.listReview().then(function (res) {
        var items = res.items || [];
        for (var i = 0; i < items.length; i++) {
          if (items[i].id === targetId && items[i].snapshot) {
            renderSnapshot('#fortune-review-result', items[i].snapshot);
            break;
          }
        }
      });
    });

    loadReviewList();
  });
})(window, window.jQuery);
