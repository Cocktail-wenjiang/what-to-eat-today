# 实验7：食材 → 一餐菜单（核心 AI 能力原型）

一句话说清冰箱里有什么，得到 2—3 道现在就能做、不用再买菜的菜，每道菜标注「用到你哪几样、还缺什么、多久能做完」。

不接 App 运行时链路，是开发态原型；产物在 `output/lab7/`。

## 目录

| 文件 | 作用 |
| --- | --- |
| `config.mjs` | 唯一配置入口：模型、超时、限流、检索阈值、常备调料、两版策略开关 |
| `prompt.mjs` | 版本化 Prompt（p1 / p2）与消息拼装 |
| `retrieve.mjs` | 同义词归一、510 条菜谱的倒排索引、覆盖率计算与候选排序 |
| `synonyms.json` | 57 组口语别名 → 库内标准名（v2 启用） |
| `llm.mjs` | 模型调用：限流、超时、429 退避、路由抖动重试、JSON 解析 |
| `verify.mjs` | 程序侧结果检查：菜在候选内、无忌口、覆盖率重算、引用可查 |
| `pipeline.mjs` | 端到端主链路，含基线 B0（无 AI）与 B1（直接调模型） |
| `logger.mjs` | 一次运行一个 JSONL，逐事件落盘 |
| `cli.mjs` | 命令行入口 |
| `eval/cases.json` | 12 条评测样例，编号 IN-01—IN-12 |
| `eval/metrics.mjs` | 判据与汇总口径 |
| `eval/run.mjs` | 批量评测 |

## 运行

需要 Node ≥ 18。密钥不在仓库里，按 `tools/agent/config.mjs` 的顺序读取：
环境变量 `AI_API_KEY / AI_API_URL / AI_MODEL` → `tools/agent/config.local.js` → `uniCloud-*/cloudfunctions/ragQuery/config.local.js`。

```bash
node tools/lab7/cli.mjs cases        # 看 12 条样例
node tools/lab7/cli.mjs ask "冰箱里还有两个西红柿、三个鸡蛋和半根葱" --v=v2
node tools/lab7/cli.mjs bench        # 实测各模型响应时间
node tools/lab7/cli.mjs versions     # 看两版策略差异
node tools/lab7/cli.mjs log <taskId> # 看一次运行的 JSONL 日志
```

评测（同一批输入跑不同版本/基线）：

```bash
node tools/lab7/eval/run.mjs all     # 依次跑 v1 v2 B0 B1
node tools/lab7/eval/run.mjs v2      # 只跑修订版
```

结果写入 `output/lab7/eval-<版本>.json` 与同名 `.md`。

## 已知限制

- 覆盖率按食材种类算，不区分份量（「半根葱」与「一把葱」等价）。
- 常备调料是硬编码白名单（`config.mjs` 的 `SEASONING` / `AROMATIC`）。
- 一次只出一餐，不支持「换一道」。
- 网关有每分钟请求数上限，调用层主动限速 12 s，因此单次链路 P95 偏大。

## 两版差异

| 项目 | v1（第 1 周） | v2（第 2 周） |
| --- | --- | --- |
| 同义词归一 | 关 | 开（`synonyms.json`） |
| 排序 | 仅覆盖率 | 覆盖率 − 缺料惩罚 − 超时惩罚 |
| 引用编号 | 无 | 必须写 `cite`，程序回查 |
| 信息不足 / 超范围 | 无出口 | 前置判断，先于检索 |
| 候选为空 | 仍调模型 | 直接 `NO_MATCH` |
