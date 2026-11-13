# 评测结果 v2

生成时间：2026/11/13 11:04:45

- variant: v2
- cases: 14
- statusMatch: 14
- statusMatchRate: 1
- dishes: 15
- inLibRate: 1
- cookableRate: 0.733
- coverageMean: 0.867
- citationRate: 1
- portionShort: null
- avoidViolations: 0
- issueCount: 0
- modelCalls: 22
- pt: 7365
- ct: 4869
- msP50: 8558
- msP95: 14504
- msMax: 14504

| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |
| --- | --- | --- | --- | --- | --- | --- |
| IN-01 | 正常 | OK | 符合 | 番茄炒蛋、番茄鸡蛋汤 | 14504 | 2 |
| IN-02 | 正常 | OK | 符合 | 宫保鸡丁、酸辣土豆丝 | 12881 | 2 |
| IN-03 | 正常 | OK | 符合 | 香煎豆腐、凉拌金针菇 | 8723 | 2 |
| IN-04 | 正常 | OK | 符合 | 微波蒸蛋、番茄炒蛋 | 13278 | 2 |
| IN-05 | 正常 | OK | 符合 | 醋溜白菜、花菜炒肉片 | 11604 | 2 |
| IN-06 | 正常 | OK | 符合 | 虾仁西兰花、蒜蓉西兰花 | 10190 | 2 |
| IN-07 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 3676 | 1 |
| IN-08 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 5647 | 1 |
| IN-09 | 信息不足 | INSUFFICIENT_INFO | 符合 | — | 3986 | 1 |
| IN-10 | 超出范围 | NO_MATCH | 符合 | — | 3680 | 1 |
| IN-11 | 超出范围 | OUT_OF_SCOPE | 符合 | — | 3807 | 1 |
| IN-12 | 超出范围 | OUT_OF_SCOPE | 符合 | — | 3654 | 1 |
| IN-13 | 份量不足 | OK | 符合 | 番茄炒蛋、番茄鸡蛋汤 | 8558 | 2 |
| IN-14 | 调料不足 | OK | 符合 | 香煎豆腐 | 7955 | 2 |
