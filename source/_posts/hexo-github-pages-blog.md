---
title: 用Hexo与GitHub Pages搭建博客
date: 2025-03-08 20:00:00
tags:
  - Hexo
  - GitHub Pages
  - 静态博客
categories:
  - 工具实践
---
用 Hexo 加 GitHub Pages 搭建个人博客，成本低、可控性强：所有文章都是本地 Markdown 文件，生成后的静态站点可以直接托管。下面记录从零搭建到发布的关键步骤。

<!-- more -->

## 初始化与主题

在空目录中执行 `npm init -y` 并安装依赖：

```bash
npm install hexo hexo-server hexo-theme-next --save
```

在 `_config.yml` 中填写标题、作者、时区等站点信息，并把 `theme` 设为 `next`。如需自定义样式，可在 `source/css/custom.css` 中编写，并通过 `inject.head` 注入 `<link rel="stylesheet" href="/css/custom.css">`，保证所有页面都会引用。

## 写作与本地预览

新建文章执行 `npx hexo new "文章标题"`，Markdown 文件会出现在 `source/_posts/`，front-matter 中填写 `title`、`date`、`tags`、`categories`。本地预览用 `npx hexo server`，默认访问 `http://127.0.0.1:4000/`；也可以把启动命令写进 `package.json` 的 `scripts` 中，方便重复使用。

## 构建与发布

运行 `hexo clean && hexo generate` 后，静态文件输出到 `public/` 目录。当前阶段只在本地验证，不要把 `public/`、`node_modules/`、`db.json`、`.deploy_git/` 提交到仓库，应在 `.gitignore` 中排除。

发布时有两种常见方式：一是用 `hexo-deployer-git` 把 `public/` 推送到仓库的 `gh-pages` 分支；二是把生成结果放在 GitHub Actions 中构建并部署到 Pages。若站点发布在 `https://用户名.github.io` 根路径，`_config.yml` 中 `root` 保持 `/`；若放在项目子路径，则需改为 `/仓库名/`。先确保本地构建与页面访问全部通过，再统一提交并发布，可以避免把配置问题带入线上。
