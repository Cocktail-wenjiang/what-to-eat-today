# 今天吃什么后端

后端单独运行，前端通过 `VITE_API_BASE_URL` 访问。

```powershell
npm run backend:start
```

默认端口是 `8787`，接口包括 `/api/health`、`/api/recipes`、`/api/recommend`、`/api/meal-plan`、`/api/qa` 和 `/media/:file`。

图片目录由 `MEDIA_DIR` 指定，默认读取项目的 `static/images/recipes`。部署前端和后端时，可以把图片放在后端服务器或对象存储中，提交前端压缩包时无需携带原始图片。
