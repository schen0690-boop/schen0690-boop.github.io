# 统计与算法笔记

个人静态博客，基于 Hexo 7 + NEXT 主题，记录统计推断、数值分析、统计建模与 AI 实践。

- 源码仓库：<https://github.com/schen0690-boop/schen0690-boop.github.io>
- 博客地址：<https://schen0690-boop.github.io/>

## 目录结构

```
_config.yml        站点配置（标题、作者、URL 等）
_config.next.yml   NEXT 主题覆盖配置（scheme / darkmode / motion / inject.head）
scripts/           Hexo 自定义脚本（把 inject.head 注入页面 <head>）
source/_posts/     Markdown 文章
source/css/custom.css  自定义样式
public/            构建产物（已被 .gitignore 忽略）
publish.ps1        一键发布脚本
new-post.ps1       新建文章脚本
```

## 分支说明

| 分支 | 内容 | 说明 |
| --- | --- | --- |
| `main` | 博客源码（文章、配置、样式、脚本） | 日常只提交到这里 |
| `gh-pages` | 纯静态页面（`public/` 内容 + `.nojekyll`） | 由 `publish.ps1` 自动覆盖推送，不要手工修改 |

GitHub Pages 的发布源设置为 `gh-pages` 分支根目录（`build_type: legacy`），**不使用 GitHub Actions / workflow 文件**（账号的 gh token 没有 workflow 权限，也避免多维护一套 CI）。

## 以后怎么写博客

### 方式一：先建文章，再发布

```powershell
# 1. 新建文章：在 source/_posts/ 下生成带 title/date/tags/categories 的 Markdown
powershell -NoProfile -ExecutionPolicy Bypass -File .\new-post.ps1 -Title "文章标题"

# 2. 编辑 source/_posts/文章标题.md：第一段后保留 <!-- more --> 作为首页摘要分隔

# 3. 构建并发布
powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1
```

也可以一条命令直接创建模板并发布：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\new-post.ps1 -Title "文章标题" -Publish
```

### 方式二：直接改已有文章

修改 `source/_posts/` 下的任意 `.md` 后运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1
# 或
npm run publish
```

`publish.ps1` 可选参数 `-Message "提交说明"` 自定义 main 分支的提交信息，默认带时间戳。

## publish.ps1 做了什么

1. 用官方 hexo CLI 执行 `clean` 与 `generate`，任何一步失败立即停止（绝不推送坏构建）。
2. 用正则检查 `public/index.html` 的 `<head>` 引用了 `/css/custom.css`。
3. `git add -A`，有源码变更才 commit 并 `push origin main`。
4. 在 `%TEMP%` 下新建 GUID 临时目录，克隆现有 `gh-pages`（或初始化 orphan 分支），清空后复制 `public/*` 并写入 `.nojekyll`，有变更才 commit 并 push，最后自动删除临时目录。
5. 用 `gh api` 确认 Pages 配置为 `build_type=legacy`、`source=gh-pages/`，不一致时才 PUT 修正。
6. 轮询 `pages/builds/latest`：有新静态提交时要求最新构建的 commit 等于本次部署 SHA 且 status 为 `built`，再检查公网首页与 `/css/custom.css` 均返回 200 才算成功（构建出错会自动触发一次重建，最多轮询约 4 分钟）。GitHub Pages 构建一般约 30–90 秒。

## 本地预览

```powershell
npm run server        # hexo server -i 127.0.0.1 -p 4000
# 打开 http://127.0.0.1:4000/
```

## 失败排查与回滚

- 失败时看 `.logs/publish.log`（每一步的完整输出在 `.logs/publish-*.log`，例如 `publish-generate.log`、`publish-git-push-gh-pages.log`）。
- 如需撤销某次发布：找到对应提交后执行

```powershell
git checkout main
git revert <commit-hash>
git push origin main
powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1
```

`git revert` 只撤销改动、保留历史；重跑 `publish.ps1` 会用回滚后的源码重新构建并覆盖 `gh-pages`，线上随之回退。

`.gitignore` 已排除 `node_modules/`、`public/`、`.deploy_git/`、`.deploy_cache/`、`db.json`、`.logs/`、`.hexo/`。
