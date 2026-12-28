# Contributing to `zk-library`

感谢参与高校图书定位与馆藏盘点微信小程序的研发与维护。

## 1. 分支与提交规范
- `main` 分支受保护，禁止直接推送；请基于 `main` 创建 `feat/*`、`fix/*`、`docs/*` 分支并提交 PR。
- 提交信息建议使用 Conventional Commits 格式（`feat:`、`fix:`、`docs:`、`chore:`）。

## 2. 本地验证（提交 PR 前必跑）
```bash
npm ci
npx tsc --noEmit
npm run build:weapp
```

## 3. 配置与安全规范
- 请勿提交真实 `.env`、`project.private.config.json`、微信小程序 AppSecret 或上传私钥。
- 新增环境变量请同步补充到 `.env.example`。