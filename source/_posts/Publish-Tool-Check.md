---
title: "Publish Tool Check"
date: 2026-12-27 18:00:00
tags:
  - 工具验收
categories:
  - 工具实践
---

本文由 `new-post.ps1 -Title "Publish Tool Check"` 自动创建，用来验收博客的自动化发布工具链。

<!-- more -->

`new-post.ps1` 会在 `source/_posts/` 下生成带 title/date/tags/categories 的 Markdown 模板；补全正文后运行 `publish.ps1`，脚本会依次执行 `hexo clean` 与 `hexo generate`、校验首页 `<head>` 引用了 `/css/custom.css`、把源码推送到 `main` 分支、把 `public/` 推送到 `gh-pages` 分支，并等待 GitHub Pages 构建完成、确认公网首页与样式表均可访问。

这篇示例文章会保留在仓库中，作为工具验收记录；今后写新文章时同样只需新建、写作、运行一个发布脚本即可。
