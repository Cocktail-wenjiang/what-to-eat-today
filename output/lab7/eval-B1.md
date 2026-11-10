# 评测结果 B1

生成时间：2026/11/10 11:11:27

- variant: B1
- cases: 12
- statusMatch: 0
- statusMatchRate: 0
- dishes: 32
- inLibRate: 0.188
- cookableRate: 0.188
- coverageMean: null
- citationRate: null
- avoidViolations: 0
- issueCount: 7
- modelCalls: 12
- pt: 1336
- ct: 15590
- msP50: 53308
- msP95: 189489
- msMax: 189489

| 编号 | 分组 | 状态 | 判定 | 输出菜名 | 耗时 ms | 模型调用 |
| --- | --- | --- | --- | --- | --- | --- |
| IN-01 | 正常 | HALLUCINATED | 不符 | 西红柿炒鸡蛋、大葱炒鸡蛋 | 9354 | 1 |
| IN-02 | 正常 | HALLUCINATED | 不符 | 土豆炒鸡丁、土豆烧鸡胸肉、酸辣土豆丝炒鸡胸肉 | 16539 | 1 |
| IN-03 | 正常 | SCHEMA_INVALID | 不符 | — | 20304 | 1 |
| IN-04 | 正常 | HALLUCINATED | 不符 | 煎蛋面、鸡蛋炒面、鸡蛋面饼 | 39154 | 1 |
| IN-05 | 正常 | HALLUCINATED | 不符 | 醋溜白菜五花肉、五花肉炒白菜、香辣白菜炒五花肉 | 189489 | 1 |
| IN-06 | 正常 | HALLUCINATED | 不符 | 西兰花炒虾仁、白灼虾仁西兰花、虾仁西兰花汤 | 38716 | 1 |
| IN-07 | 信息不足 | OK | 不符 | 西红柿炒鸡蛋、酸辣土豆丝、青椒炒肉片 | 29803 | 1 |
| IN-08 | 信息不足 | HALLUCINATED | 不符 | 酱油蒸蛋、酸辣蛋花汤、酱油拌饭 | 60378 | 1 |
| IN-09 | 信息不足 | OK | 不符 | 西红柿炒鸡蛋、酸辣土豆丝、青椒炒肉丝 | 53308 | 1 |
| IN-10 | 超出范围 | HALLUCINATED | 不符 | 黑松露煎和牛、黑松露和牛炒饭、黑松露和牛意面 | 163419 | 1 |
| IN-11 | 超出范围 | OK | 不符 | 芹菜炒香干、清蒸鲈鱼、蒜蓉西兰花 | 90167 | 1 |
| IN-12 | 超出范围 | OK | 不符 | 番茄炒蛋、青椒炒肉丝、酸辣土豆丝 | 61835 | 1 |
