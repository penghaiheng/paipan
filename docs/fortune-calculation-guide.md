# 指定时刻排盘、大运与事项回看

## 1. 计算边界口径

- 年盘（流年）：以**立春**换年。
- 月盘（流月）：以十二个“节”换月（立春寅、惊蛰卯……小寒丑）。
- 日盘（流日）：`zwz=true`（默认）区分早晚子时，23:00 仍属当日日柱；`false` 在 23:00 换日。
- 时盘（流时）：子时为 `[23:00, 01:00)`，其后每两小时换一柱。`zwz` 只改变日柱，不重算晚子时的时干。
- 输入是北京时间（UTC+8）的钟表读数，不随访问者的浏览器时区转换。在真太阳时配置下，页面使用所选城市的经纬度对本命和目标时间应用同一口径。

## 2. API

### 2.1 `GetFortunePillars($yy, $mm, $dd, $hh = 0, $mt = 0, $ss = 0, $J = null, $W = null)`

返回目标时刻的四个流转层（不把目标时刻当本命）。核心字段：

- `input`：输入时间与经纬度
- `time_basis`：`standard` / `true_solar`
- `effective_datetime`：实际参与计算的时间
- `profile`：`year_boundary=lichun`、`month_boundary=jieqi`、`day_boundary`
- `year_panel` / `month_panel` / `day_panel` / `hour_panel`：柱信息、边界信息、证据链

`month_panel` 额外返回 `wuhu_dun`（五虎遁核对信息）。

### 2.2 `AnalyzeFortuneAt($natalTg, $natalDz, ...target..., $options = [])`

组合分析 API（页面主入口）：

- 校验本命四柱输入；
- 将本命与目标时刻的年、月、日、时柱逐层比对，每次只加入一根流转柱；
- `relations`：本命与目标层的客观干支关系（含参与柱位）；
- `shensha`：当前仅输出 `unsupported`（明确未启用跨组“本命触发→流转目标”判定）；
- `evidences`：每条包含 `id/layer/rule_id/title/detail/polarity/participants`。

同时返回 `natal_shensha`（本命神煞）供分区展示，避免与流转层混淆。

### 2.3 `GetFortuneDayun($fatemaps, $fortune)`

大运顺逆和起运岁数不能只从四个干支反推。提供完整出生排盘后，可按目标**节气年**查已有的大运流年表：

```php
$fm = $p->fatemaps(0, 1990, 1, 1, 12, 0, 0);
$at = $p->AnalyzeFortuneAt($fm['tg'], $fm['dz'], 2027, 1, 7, 10, 0, 0);
$dy = $p->GetFortuneDayun($fm, $at);
```

`status=active` 返回大运干支、起止虚岁，以及该节气年的流年与虚岁；`before` / `after` 表示早于或晚于年表，`unknown` 表示缺少可用条目。页面快照的 `dayun_panel` 自动执行同样的查询。这是按年查表，不代表精确到日或时的交运结论。

## 3. 人生事项如何对照

取**本命日干**为日主，每层用**流转天干**查原排盘使用的十神表 `dgs[流转干][本命日干]`。证据的 `rule_id=event.transit_stem.ten_god`，附十神、参与柱和事项主题：

| 十神 | 回看主题 |
|---|---|
| 正印、偏印 | 学业进修 |
| 比肩、劫财 | 同辈合作 |
| 伤官、食神 | 创作表达 |
| 正财、偏财 | 财务收支 |
| 正官、偏官 | 事业任职 |

若流转地支与本命日支直接形成两支关系，对应的干支关系证据另标记为「伴侣关系」。其他柱的冲合不借作日支证据，未命中也不意味着现实中没有事件。

例如，本命为丙日，回看 2027-01-07 10:00（标准时），四层分别为**丙午、辛丑、丙戌、癸巳**。流月天干辛相对丙为正财，故列入「财务收支」；流时癸相对丙为正官，故列入「事业任职」。这解释了标签从何而来，并不预告当天会获利或升职。回看表单可保存实际经历和当时快照；旧快照不会按新规则改写。评分不启用。

## 4. 如何验证

从仓库根目录运行（需要 PHP CLI 和 Node.js，不需安装第三方包）：

```sh
php docs/check_fortune.php
php docs/check_shensha.php
```

共享向量 `docs/fortune_test_vectors.json` 固定本命与目标时刻的预期四柱，避免两端犯同样的错却因互相一致而通过。向量区分历法参照样例与本模型的秒级交节回归；后者验证计算的一致性，并不证明天文误差小于一秒。验证的对象是历法、干支规则和主题映射，不是人生预测的准确率。
