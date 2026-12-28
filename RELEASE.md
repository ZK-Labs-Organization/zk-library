# Release Guide (`zk-library`)

## 0. 发版前置条件
- GitHub Actions `CI`（`tsc --noEmit` + `build:weapp`）全部通过。
- `project.config.json` 中的 `appid` 与版本号已确认无误。
- 线上 `remote` 模式后端服务与 HTTPS 证书正常。

## 1. 构建产物
```bash
npm ci
npx tsc --noEmit
npm run build:weapp
```
构建产物输出在 `dist/` 目录，使用微信开发者工具导入并上传体验版 / 提交审核。

## 2. 上线后冒烟验证清单
- [ ] 读者端：书名 / 索书号检索与扫码查询定位正常
- [ ] 馆员端：扫码上架（标准格位二维码识别与暂存提交）正常
- [ ] 馆员端：单格巡架与盘点结算流程正常
- [ ] 远程 API 鉴权（Bearer Auth）与本地模式切换无异常

## 3. 回滚方案
- 小程序端：在微信公众平台版本管理中直接回退至上一个线上稳定版本。
- 源码端：`git checkout <last-good-commit>` 后重新构建上传。