# 实验 9 选菜服务可靠性评测

评测进入应用实际使用的 `createMealPlanService`。服务、检索、校验、签名上下文与规则降级均运行仓库实现。模型边界指向本机回环 HTTP，固定返回解析或选菜响应，也可以注入 503、非 JSON、库外编号和错配引用。此评测需要 Git 和 Node.js 24，无需安装依赖或配置外部密钥。

```powershell
node tools/lab9/evaluate.mjs --out output/lab9/check-final.json
node tools/lab9/evaluate.mjs --repeat --out output/lab9/check-stability.json
git worktree add --detach ../lab9-baseline 59f961e
git worktree add --detach ../lab9-round1 4adec2c
node tools/lab9/evaluate.mjs --target ../lab9-baseline --out output/lab9/check-baseline.json
node tools/lab9/evaluate.mjs --target ../lab9-round1 --out output/lab9/check-round1.json
node tools/lab9/evaluate.mjs --target ../lab9-baseline --repeat --out output/lab9/check-stability-base.json
```

使用新的输出文件名。`--target` 选择被测项目目录，同一份评测脚本、用例和配置适用于三版。测试从实验 8 `59f961e` 开始，第一轮为 `4adec2c`，第二轮为 `ec43b98`。默认目录和 `--target` 都相对当前工作目录解析。

前两条命令评测当前项目工作区。正式对照的三版代码保存在本地 `lab9-harness` 分支中。要精确复跑报告中的第二轮，可以执行 `git worktree add --detach ../lab9-round2 ec43b98`，并在评测命令中加 `--target ../lab9-round2`。当前项目使用自己的菜谱快照和选菜提示词，现行复测结果保存在 `output/lab9/project-current.json` 与 `output/lab9/project-stability.json`。结果中的 `commit` 标识工作区 HEAD，`codeHashes`、`promptSha256` 和 `recipes.sha256` 标识实际读取的文件。

| 文件 | 用途 |
|---|---|
| `cases.json` | 23 条固定用例与预期，`parsed` 是模型返回夹具 |
| `config.example.json` | 测试模型、公开测试签名值、固定会话时钟、重复样例 |
| `output/lab9/{baseline,round1,round2}.json` | 三轮逐条记录、原始应答、候选、Trace 和汇总 |
| `output/lab9/stability-*.json` | H03、H15、H21、H23 的三次独立重复 |
| `output/lab9/manual-review.json` | 按开放文本判据复核 H06、H08、H10、H16 |
| `output/lab9/*tests*.txt` | 全项目测试对照及最终版选菜相关专项测试 |

每次运行创建新的临时日志目录，每例新建服务实例，只有同一用例的后续步骤会携带上一响应的上下文。菜谱为提交快照中的只读文件，进程内复用菜谱加载结果，无应答缓存。记录在每例结束后更新，被中断时读 `unexecuted`。`rows[].steps` 用应用任务编号追踪服务请求，`gateway` 记录固定模型端的请求和响应，`traces` 记录原型内部事件与运行编号。每批的平均耗时包含所有已执行用例，也包含模拟故障和失败。

受控模型的请求次数只统计回环端点实际收到的请求。费用为 0 元，无服务商 Token 用量。测试不测线上模型识别率、网络吞吐或部署后表现。共享选菜服务由 H5 和云函数共同使用，源码修改后运行 `npm run build:meal-cloud` 更新本机云函数副本，随后在目标云空间进行部署验收。
