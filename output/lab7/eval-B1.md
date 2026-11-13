# 评测结果 B1

生成时间：2026/11/13 11:13:05

- variant: B1
- cases: 14
- statusMatch: 1
- statusMatchRate: 0.071
- dishes: 34
- inLibRate: 0.176
- cookableRate: 0.176
- coverageMean: null
- citationRate: null
- portionShort: null
- avoidViolations: 0
- issueCount: 9
- modelCalls: 14
- pt: 2311
- ct: 6487
- msP50: 34713
- msP95: 72790
- msMax: 72790

| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |
| --- | --- | --- | --- | --- | --- | --- |
| IN-01 | 正常 | HALLUCINATED | 不符 | 西红柿炒鸡蛋、葱花炒蛋 | 30701 | 1 |
| IN-02 | 正常 | HALLUCINATED | 不符 | 香煎鸡胸肉配土豆泥、土豆炖鸡胸肉、孜然土豆炒鸡丁 | 29535 | 1 |
| IN-03 | 正常 | HALLUCINATED | 不符 | 金针菇豆腐汤、清蒸金针菇豆腐、凉拌金针菇豆腐 | 39146 | 1 |
| IN-04 | 正常 | HALLUCINATED | 不符 | 鸡蛋拌面、鸡蛋汤面、煎蛋盖面 | 44452 | 1 |
| IN-05 | 正常 | HALLUCINATED | 不符 | 白菜炒五花肉、五花肉炖白菜、酱烧五花肉白菜 | 66299 | 1 |
| IN-06 | 正常 | HALLUCINATED | 不符 | 西兰花炒虾仁、蒜蓉蒸虾仁西兰花、白灼虾仁西兰花 | 72790 | 1 |
| IN-07 | 信息不足 | OK | 不符 | 番茄炒蛋、青椒炒肉丝、蒜蓉炒时蔬 | 31294 | 1 |
| IN-08 | 信息不足 | HALLUCINATED | 不符 | 生抽醋蘸汁、盐醋调味汁 | 69325 | 1 |
| IN-09 | 信息不足 | OK | 不符 | 番茄炒蛋、青椒肉丝、蒜蓉油麦菜 | 5033 | 1 |
| IN-10 | 超出范围 | HALLUCINATED | 不符 | 黑松露和牛炒饭、香煎和牛配黑松露酱、黑松露和牛意面 | 30528 | 1 |
| IN-11 | 超出范围 | SCHEMA_INVALID | 不符 | — | 4291 | 1 |
| IN-12 | 超出范围 | SCHEMA_INVALID | 不符 | — | 2991 | 1 |
| IN-13 | 份量不足 | OK | 符合 | 番茄炒蛋、番茄鸡蛋汤、番茄鸡蛋盖饭 | 34713 | 1 |
| IN-14 | 调料不足 | HALLUCINATED | 不符 | 葱香煎豆腐、葱油豆腐、葱烧豆腐 | 37771 | 1 |
