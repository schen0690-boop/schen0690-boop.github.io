# 统计与算法笔记

个人静态博客，基于 Hexo + NEXT 主题，内容涵盖统计推断、数值分析、统计建模与 AI 实践。

## 目录结构

- `_config.yml`：站点配置（标题、作者、URL、主题、自定义 CSS 注入）
- `source/_posts/`：Markdown 文章
- `source/css/custom.css`：自定义浅色学术笔记风格样式
- `package.json`：依赖与 clean / build / server 脚本

## 安装依赖

```bash
npm install
```

## 写作

```bash
npx hexo new "文章标题"
```

在 `source/_posts/` 下的 Markdown 文件中填写 front-matter：

```yaml
---
title: 文章标题
date: 2025-01-01 09:00:00
tags:
  - 标签
categories:
  - 分类
---
```

## 本地预览

```bash
npm run server
# 等价于 hexo server -i 127.0.0.1 -p 4000
```

打开 <http://127.0.0.1:4000/>。后台运行可使用 PowerShell：

```powershell
Start-Process -FilePath "npx.cmd" -ArgumentList "hexo","server","-i","127.0.0.1","-p","4000" -WindowStyle Hidden
```

## 构建

```bash
npm run clean
npm run build
```

生成结果位于 `public/`，验证首页包含站点标题与文章链接即可。

## 发布（已上线）

- 仓库：<https://github.com/schen0690-boop/schen0690-boop.github.io>
- 博客：<https://schen0690-boop.github.io/>
- 托管方式：GitHub Pages 从 `gh-pages` 分支根目录发布（未使用 GitHub Actions / workflow 文件）。

### 以后写博客的 3 步流程

```powershell
# 1. 新建文章（生成 source/_posts/<slug>.md，带 title/date/tags/categories 模板）
powershell -NoProfile -ExecutionPolicy Bypass -File .\new-post.ps1 -Title "文章标题"

# 2. 编辑 source/_posts/<slug>.md，第一段后保留 <!-- more --> 作为首页摘要分隔

# 3. 一键构建并发布（构建 → 推送 main → 推送 gh-pages → 验证线上）
powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1
```

### 脚本用法

`publish.ps1`（也可 `npm run publish`）

1. 调用官方 hexo CLI 执行 `clean` 与 `generate`，任一失败立即停止，不会推送坏构建；并校验 `public/index.html` 的 `<head>` 含 `/css/custom.css`。
2. `git add -A`：有变更才 commit（默认信息带时间戳，可用 `-Message "说明"` 自定义），随后 `push origin main`。
3. 在 `%TEMP%` 下创建临时目录，克隆或初始化 `gh-pages`，清理后复制 `public/*` 并写入 `.nojekyll`，拼接后按需 commit 并 push `origin gh-pages`，最后安全清理临时目录。
4. 若 GitHub Pages 未配置，用 `gh api` 设为 `gh-pages` 分支根目录（`/`）；已配置则校验。
5. 轮询 <https://schen0690-boop.github.io/> 最多约 180 秒，确认 HTTP 200 且含“统计与算法笔记”，`/css/custom.css` 返回 200；超时会报错但保留已推送结果。

`new-post.ps1`（也可 `npm run new-post -- -Title "标题"`）

- `-Title`（必填）：文章标题，文件名由标题生成（保留中文，特殊字符转为 `-`，重名自动加后缀）。
- `-Publish`（可选）：创建后立即调用 `publish.ps1` 发布。

### 分支说明

- `main`：博客源码（文章、配置、样式、脚本），日常提交在这里。
- `gh-pages`：只存放 `public/` 构建产物与 `.nojekyll`，由 `publish.ps1` 自动推送，不要手工编辑。

`.gitignore` 已排除 `node_modules/`、`public/`、`.deploy_git/`、`db.json`、`.logs/`。

### 回滚方法

找到要撤销的那次提交（`git log --oneline`），执行：

```powershell
git checkout main
git revert <commit-hash>
git push origin main
powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1
```

`git revert` 只撤销改动、保留历史；重跑 `publish.ps1` 会用回滚后的源码重新构建并覆盖 `gh-pages`，线上随之回退。
