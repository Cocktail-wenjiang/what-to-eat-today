# uniCloud 部署与移动端说明

默认 Web 模式可直接运行。需要完整拍照识材、云端问答和历史记录时，请使用自己的支付宝云服务空间进行部署。

## 1. 关联工程

在 HBuilderX 打开项目根目录，右键 `uniCloud-alipay` 关联自己的云服务空间。App 或小程序可通过 `VITE_CLOUD_SPACE_ID` 指定空间 ID。H5 使用 HBuilderX 关联的空间。允许云端调用时设置 `VITE_LOCAL_MODE=false`。

## 2. 导入数据

上传 `uniCloud-alipay/database/` 下的数据库 schema，将该目录的 `recipes.json` 以 JSON Lines 格式导入 `recipes` 集合。导入后应有 510 条菜谱。可部署并运行 `stats` 云函数，传入 `{"expected":510}` 核对数据。

## 3. 部署云函数

```bash
npm ci
npm run build:meal-cloud
```

在 HBuilderX 上传 `recommend`、`aiParseRequest`、`ragQuery`、`visionRecipe`、`mealPlan` 和 `stats`。通过云控制台配置各 AI 云函数所需的 `AI_API_KEY`（或 `DASHSCOPE_API_KEY`）、`AI_API_URL`、`AI_MODEL` 等变量。`visionRecipe` 需要支持图片理解的模型，具体设置见函数源码。如果云平台需要出网域名白名单，请加入所使用的模型网关域名。

密钥也可放在对应云函数的 `config.local.js` 中。这类文件已被 Git 忽略。

## 4. 运行

在 HBuilderX 运行到浏览器、App 或小程序。微信小程序也可用 `npm run dev:mp-weixin` 编译，再通过微信开发者工具打开 `dist/dev/mp-weixin/`。发布时需要自行配置应用 ID 和发布权限。

自定义 Web 部署若需要保留 HTTP 选菜功能，可在构建时设置 `VITE_MEAL_PLAN_HTTP=true`，同时提供同域 `/api/meal-plan` 服务。
