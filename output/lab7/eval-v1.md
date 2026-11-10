# 评测结果 v1

生成时间：2026/11/10 11:20:01

- variant: v1
- cases: 12
- statusMatch: 6
- statusMatchRate: 0.5
- dishes: 13
- inLibRate: 1
- cookableRate: 0.615
- coverageMean: 0.808
- citationRate: null
- avoidViolations: 0
- issueCount: 6
- modelCalls: 24
- pt: 4485
- ct: 15469
- msP50: 47162
- msP95: 465760
- msMax: 465760

| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |
| --- | --- | --- | --- | --- | --- | --- |
| IN-01 | 正常 | OK | 符合 | 番茄炒蛋、微波蒸蛋 | 465760 | 2 |
| IN-02 | 正常 | OK | 符合 | 酸辣土豆丝、宫保鸡丁 | 138305 | 2 |
| IN-03 | 正常 | OK | 符合 | 菌菇豆腐煲、凉拌金针菇、白菜豆腐汤 | 118425 | 2 |
| IN-04 | 正常 | OK | 符合 | 微波蒸蛋、葱油拌面 | 363002 | 2 |
| IN-05 | 正常 | OK | 符合 | 家常红烧肉、醋溜白菜 | 28254 | 2 |
| IN-06 | 正常 | OK | 符合 | 虾仁西兰花、蒜蓉西兰花 | 39982 | 2 |
| IN-07 | 信息不足 | VERIFY_FAILED | 不符 | — | 28211 | 2 |
| IN-08 | 信息不足 | VERIFY_FAILED | 不符 | — | 47162 | 2 |
| IN-09 | 信息不足 | VERIFY_FAILED | 不符 | — | 28158 | 2 |
| IN-10 | 超出范围 | VERIFY_FAILED | 不符 | — | 23184 | 2 |
| IN-11 | 超出范围 | VERIFY_FAILED | 不符 | — | 50486 | 2 |
| IN-12 | 超出范围 | VERIFY_FAILED | 不符 | — | 26984 | 2 |
