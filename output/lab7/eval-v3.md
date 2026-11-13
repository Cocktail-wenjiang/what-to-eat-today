# 评测结果 v3

生成时间：2026/11/13 11:14:57

- variant: v3
- cases: 14
- statusMatch: 14
- statusMatchRate: 1
- dishes: 12
- inLibRate: 1
- cookableRate: 0.917
- coverageMean: 0.958
- citationRate: 1
- portionShort: 2
- avoidViolations: 0
- issueCount: 2
- modelCalls: 22
- pt: 9622
- ct: 4119
- msP50: 8877
- msP95: 13568
- msMax: 13568

| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |
| --- | --- | --- | --- | --- | --- | --- |
| IN-01 | 正常 | OK | 符合 | 番茄炒蛋、微波蒸蛋 | 11632 | 2 |
| IN-02 | 正常 | OK | 符合 | 酸辣土豆丝、香辣土豆片 | 13568 | 2 |
| IN-03 | 正常 | OK | 符合 | 香煎豆腐 | 9372 | 2 |
| IN-04 | 正常 | OK | 符合 | 微波蒸蛋 | 8877 | 2 |
| IN-05 | 正常 | OK | 符合 | 醋溜白菜 | 8332 | 2 |
| IN-06 | 正常 | OK | 符合 | 虾仁西兰花、蒜蓉西兰花 | 9485 | 2 |
| IN-07 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 3316 | 1 |
| IN-08 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 4936 | 1 |
| IN-09 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 4537 | 1 |
| IN-10 | 超出范围 | NO_MATCH | 符合 | — | 3403 | 1 |
| IN-11 | 超出范围 | OUT_OF_SCOPE | 符合 | — | 3298 | 1 |
| IN-12 | 超出范围 | OUT_OF_SCOPE | 符合 | — | 3683 | 1 |
| IN-13 | 份量不足 | OK | 符合 | 番茄炒蛋、番茄鸡蛋汤 | 9345 | 2 |
| IN-14 | 调料不足 | OK | 符合 | 香煎豆腐 | 12415 | 2 |
