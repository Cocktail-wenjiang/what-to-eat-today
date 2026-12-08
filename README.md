# 今天吃什么 · Eat Well

[![CI](https://github.com/Cocktail-wenjiang/what-to-eat-today/actions/workflows/ci.yml/badge.svg)](https://github.com/Cocktail-wenjiang/what-to-eat-today/actions/workflows/ci.yml)

基于 uni-app 和 Vue 3 的饮食推荐应用。根据人数、烹饪时间、口味、忌口和现有食材推荐家常菜，帮助用户快速决定今天吃什么。

![应用首页预览](docs/lab10/figures/h5-home.png)

## 主要功能

- 条件推荐：按人数、时间、口味和忌口筛选菜谱。
- 菜谱库：内置 510 道菜谱及配图，支持搜索、收藏、查看食材和做法。
- 食材选菜：输入手头食材，查看推荐与缺料提示，支持继续换菜。
- 菜谱问答：查询烹饪方法，支持本地菜谱回答和云端 AI。
- 拍照识材：通过云端视觉模型识别食材并推荐菜品。

## 快速开始

安装 [Node.js](https://nodejs.org/)（22.9 或以上）和 Git 后，在终端执行：

```bash
git clone https://github.com/Cocktail-wenjiang/what-to-eat-today.git
cd what-to-eat-today
npm ci
npm run dev
```

打开终端显示的地址（默认 `http://localhost:5173`）。默认 Web 模式内置数据和规则推荐，无需 HBuilderX、云空间或 API 密钥。

| 功能 | 默认本地模式 | 完整云端模式 |
| --- | --- | --- |
| 条件推荐、菜谱浏览与收藏 | 可用 | 可用 |
| 食材选菜 | 规则匹配 | 模型理解与推荐 |
| 菜谱问答 | 明确命中菜名时可用 | 云端问答 |
| 拍照识材 | 需配置云服务 | 视觉模型 |
| 云端推荐历史 | 需配置云服务 | 可用 |

## 可选 AI 配置

复制 `.env.example` 为 `.env`，填入自己的兼容 Chat Completions 的模型服务配置。

| 环境变量 | 说明 |
| --- | --- |
| `AI_API_KEY` | 模型服务密钥 |
| `AI_API_URL` | API 基础地址，通常以 `/v1` 结尾 |
| `AI_MODEL` | 服务支持的模型 ID |
| `LAB7_MODEL` | 可选，覆盖食材选菜模型 |
| `MEAL_SESSION_SECRET` | 可选，用于连续换菜会话签名 |

重新运行 `npm run dev`，即可使用 Web 食材选菜模型。`.env` 保留在本机，由服务端读取。

完整拍照识材、云端历史及问答需要自有 uniCloud 服务空间，参见 [云端部署与移动端说明](docs/cloud-deployment.md)。

## 构建与测试

```bash
npm test
node tools/validate_project.mjs
npm run build
npm start
```

Web 构建产物位于 `dist/build/h5/`。`npm start` 在 `http://127.0.0.1:4173` 预览并提供选菜接口，自定义部署需提供同域 `/api/meal-plan` 服务。

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 前端 | Vue 3、uni-app、Vite、SCSS |
| 本地服务 | Node.js、Vite middleware |
| 推荐与 AI | 规则引擎、菜谱检索、模型 API |
| 可选云端 | uniCloud（支付宝云）、云函数、云数据库 |
| 自动化 | Node.js Test Runner、GitHub Actions |

## 项目结构

```text
what-to-eat-today/
├── pages/                页面
├── components/           可复用界面组件
├── composables/          应用交互状态
├── api/                  客户端接口及推荐规则
├── server/               食材选菜服务和模型接口
├── static/               菜谱数据与图片
├── uniCloud-alipay/      可选云函数和数据库配置
├── tools/                构建、评测及验证工具
├── tests/                自动化测试
└── docs/                 部署说明及项目文档
```

## 参与开发

欢迎通过 GitHub Issues 提出问题和功能建议。开发流程见 [CONTRIBUTING.md](CONTRIBUTING.md)，版本记录见 [CHANGELOG.md](CHANGELOG.md)，安全问题报告方式见 [SECURITY.md](SECURITY.md)。
