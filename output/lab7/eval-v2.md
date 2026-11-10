# 评测结果 v2

生成时间：2026/11/10 11:12:17

- variant: v2
- cases: 12
- statusMatch: 11
- statusMatchRate: 0.917
- dishes: 9
- inLibRate: 1
- cookableRate: 0.778
- coverageMean: 0.889
- citationRate: 1
- avoidViolations: 0
- issueCount: 0
- modelCalls: 18
- pt: 5552
- ct: 18169
- msP50: 75142
- msP95: 249656
- msMax: 249656

| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |
| --- | --- | --- | --- | --- | --- | --- |
| IN-01 | 正常 | OK | 符合 | 番茄炒蛋、微波蒸蛋 | 90395 | 2 |
| IN-02 | 正常 | SCHEMA_INVALID | 不符 | — | 104483 | 2 |
| IN-03 | 正常 | OK | 符合 | 番茄豆腐汤、凉拌金针菇 | 249656 | 2 |
| IN-04 | 正常 | OK | 符合 | 微波蒸蛋 | 140777 | 2 |
| IN-05 | 正常 | OK | 符合 | 醋溜白菜、家常红烧肉 | 75142 | 2 |
| IN-06 | 正常 | OK | 符合 | 蒜蓉西兰花、虾仁西兰花 | 100583 | 2 |
| IN-07 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 10304 | 1 |
| IN-08 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 26817 | 1 |
| IN-09 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 10110 | 1 |
| IN-10 | 超出范围 | NO_MATCH | 符合 | — | 12381 | 1 |
| IN-11 | 超出范围 | OUT_OF_SCOPE | 符合 | — | 38759 | 1 |
| IN-12 | 超出范围 | OUT_OF_SCOPE | 符合 | — | 63721 | 1 |
