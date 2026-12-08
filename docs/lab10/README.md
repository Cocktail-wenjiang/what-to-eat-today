# 实验10安全测试材料

安全回归用例位于 `tests/security.test.mjs`，机器可读用例清单位于 `security-cases.json`。测试调用项目选菜服务、RAG 输出过滤器、真实菜谱校验逻辑和云函数日志模块，模型响应使用测试夹具，不连接外部模型。云函数运行时已启用诊断字段脱敏，本地评测默认保留原始Trace以兼容已有评测流程。

从项目根目录运行：

```powershell
node --test tests/security.test.mjs
npm test
npm run build:h5
```

H5运行截图存放于 `figures/h5-home.png`。截图于2026年12月8日从本地开发服务器的实际页面采集。当前目录不包含用户数据或模型密钥。
