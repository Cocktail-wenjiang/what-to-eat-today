# 实验7：食材 → 一餐菜单（核心 AI 能力原型）

一句话说清冰箱里有什么，得到现在就能做、不用再买菜的菜，每道菜标注「用到你哪几样、还缺什么、多久能做完」。

不接 App 运行时链路，是开发态原型；产物在 `output/lab7/`。

## 目录

| 文件 | 作用 |
| --- | --- |
| `config.mjs` | 唯一配置入口：模型降级链、超时、限流、检索阈值、常备调料、份量参数、三版策略开关 |
| `prompt.mjs` | 版本化 Prompt（p1 / p2 / p3）与消息拼装 |
| `retrieve.mjs` | 同义词归一、510 条菜谱的倒排索引、覆盖率计算、份量判定与候选排序 |
| `portions.mjs` | 从做法文本解析食材用量（510 条中 482 条可解析） |
| `synonyms.json` | 62 组口语别名 → 库内标准名（v2 起启用） |
| `llm.mjs` | 模型调用：降级链、限流、超时、429 退避、路由抖动重试、JSON 解析 |
| `verify.mjs` | 程序侧结果检查：菜在候选内、无忌口、覆盖率重算、引用可查、可做优先 |
| `pipeline.mjs` | 端到端主链路，含基线 B0（无 AI）与 B1（直接调模型） |
| `session.mjs` | 会话状态，支撑「换一道」 |
| `logger.mjs` | 一次运行一个 JSONL，逐事件落盘 |
| `cli.mjs` | 命令行入口 |
| `bench.mjs` | 模型选型实测：对两道真实任务测各型号耗时与输出合格情况 |
| `mine-synonyms.mjs` | 同义词候选挖掘：菜名分词 → 待确认别名清单 |
| `eval/cases.json` | 14 条评测样例，编号 IN-01—IN-14 |
| `eval/metrics.mjs` | 判据与汇总口径 |
| `eval/run.mjs` | 批量评测 |

## 运行

需要 Node ≥ 18。密钥不在仓库里，按 `tools/agent/config.mjs` 的顺序读取：
环境变量 `AI_API_KEY / AI_API_URL / AI_MODEL` → `tools/agent/config.local.js` → `uniCloud-*/cloudfunctions/ragQuery/config.local.js`。

```bash
node tools/lab7/cli.mjs cases                    # 看 14 条样例
node tools/lab7/cli.mjs ask "冰箱里还有两个西红柿、三个鸡蛋和半根葱"
node tools/lab7/cli.mjs swap <会话编号>           # 换一道
node tools/lab7/cli.mjs bench                    # 实测各型号耗时
node tools/lab7/cli.mjs versions                 # 看三版策略差异
node tools/lab7/cli.mjs log <taskId>             # 看一次运行的 JSONL 日志
node tools/lab7/mine-synonyms.mjs                # 挖同义词候选（--write 并入）
```

评测（同一批输入跑不同版本/基线）：

```bash
node tools/lab7/eval/run.mjs all     # 依次跑 v1 v2 v3 B0 B1
node tools/lab7/eval/run.mjs v3      # 只跑加固版
```

结果写入 `output/lab7/eval-<版本>.json` 与同名 `.md`。

## 模型与调用

- 主模型 `sensenova-6.8-flash`，备用 `sensenova-6.8-flash-lite`、`Qwen3.8-Flash-Next`。
  主模型超时或 5xx 时沿 `MODEL_CHAIN` 自动降级，整条链路不因单个型号抖动而失败。
- 选型依据是 `bench.mjs` 在两道真实任务上的实测，不是参数量。
- 输出预算 4000：该网关把推理 token 计入 `max_tokens`，给小了会出现 `finish_reason=length` 且 content 为空。

## 已知限制

- 份量判定只比较「同食材、同单位」，跨单位（个 vs 克）不比较，宁可漏报不误报。
- 份量需求来自做法文本的正则解析，482/510 条可解析，其余不做份量判断。
- 一次会话的候选池有限，换到没有替代品时返回 `NO_MORE`。
- 单字食材（蒜、葱、姜）默认按常备处理，用户声明没有时才计入缺料。

## 三版差异

| 项目 | v1（第 1 周） | v2（第 2 周） | v3（第 2 周收尾） |
| --- | --- | --- | --- |
| 同义词归一 | 关 | 开 | 开（62 组，含自动挖掘） |
| 排序 | 仅覆盖率 | 覆盖率 − 缺料惩罚 − 超时惩罚 | 零缺料加权 +0.35，缺料惩罚 0.25 |
| 引用编号 | 无 | 必须写 `cite`，程序回查 | 同 v2 |
| 信息不足 / 超范围 | 无出口 | 前置判断，先于检索 | 同 v2 |
| 常备调料 | 硬编码白名单 | 同 v1 | 可被用户声明覆盖（`noPantry`） |
| 份量 | 不判断 | 不判断 | 解析用量，不足时单独提示 |
| 主菜单 / 备选 | 混在一起 | 混在一起 | 主菜单只放零缺料，缺料菜单列备选 |
| 换一道 | 不支持 | 不支持 | 会话状态 + 排除已给过的菜 |
