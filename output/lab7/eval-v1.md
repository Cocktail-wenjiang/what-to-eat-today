# 评测结果 v1

生成时间：2026/11/13 11:02:53

- variant: v1
- cases: 14
- statusMatch: 8
- statusMatchRate: 0.571
- dishes: 17
- inLibRate: 1
- cookableRate: 0.706
- coverageMean: 0.853
- citationRate: null
- portionShort: null
- avoidViolations: 0
- issueCount: 5
- modelCalls: 27
- pt: 6084
- ct: 5230
- msP50: 9568
- msP95: 30546
- msMax: 30546

| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |
| --- | --- | --- | --- | --- | --- | --- |
| IN-01 | 正常 | OK | 符合 | 番茄炒蛋、微波蒸蛋、冰镇糖拌西红柿 | 8507 | 2 |
| IN-02 | 正常 | OK | 符合 | 酸辣土豆丝、宫保鸡丁 | 11243 | 2 |
| IN-03 | 正常 | OK | 符合 | 菌菇豆腐煲、香煎豆腐、凉拌金针菇 | 6612 | 2 |
| IN-04 | 正常 | OK | 符合 | 微波蒸蛋 | 9451 | 2 |
| IN-05 | 正常 | OK | 符合 | 家常红烧肉、醋溜白菜 | 7597 | 2 |
| IN-06 | 正常 | OK | 符合 | 虾仁西兰花、蒜蓉西兰花 | 10452 | 2 |
| IN-07 | 信息不足 | VERIFY_FAILED | 不符 | — | 6333 | 2 |
| IN-08 | 信息不足 | VERIFY_FAILED | 不符 | — | 7879 | 2 |
| IN-09 | 信息不足 | VERIFY_FAILED | 不符 | — | 8421 | 2 |
| IN-10 | 超出范围 | VERIFY_FAILED | 不符 | — | 12033 | 2 |
| IN-11 | 超出范围 | SCHEMA_INVALID | 不符 | — | 17270 | 1 |
| IN-12 | 超出范围 | VERIFY_FAILED | 不符 | — | 11230 | 2 |
| IN-13 | 份量不足 | OK | 符合 | 番茄炒蛋、番茄鸡蛋汤 | 30546 | 2 |
| IN-14 | 调料不足 | OK | 符合 | 香煎豆腐、番茄豆腐汤 | 9568 | 2 |
