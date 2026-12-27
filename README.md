# 内容归纳

围绕 **AI 相关内容整理、归纳与总结** 的静态博客，覆盖四个核心栏目：

1. 大模型与提示词
2. RAG 与知识库
3. AI Agent 与工作流
4. AI 工具与效率

- 线上地址：<https://schen0690-boop.github.io/>
- 源码仓库：<https://github.com/schen0690-boop/schen0690-boop.github.io>
- 技术栈：Hexo 7.3 + 自研内置 EJS 主题 `content-notes`（视觉参考 Mic_Theme：全屏 Intro + 吸顶毛玻璃 Nav + MainFirst 特色卡 + 高对比卡片流）+ 原生 JS 前端 CMS（`localStorage` + GitHub Contents API）+ GitHub Actions 自动构建发布。

## 目录结构

```text
_config.yml                         站点配置（标题「内容归纳」、URL、EJS 主题 content-notes）
themes/content-notes/               自定义主题（EJS 模板 + theme.css + CMS 前端脚本 + 本地 SVG 素材）
  layout/                           layout.ejs、index、post、page、gallery、archive、categories/tags、cms-view
  layout/_partial/                  intro、nav、mainfirst、article-card、footer
  source/css/theme.css              全站主题变量、布局、响应式与 CMS 组件样式
  source/js/cms-store.js            本地存储层：合并、覆盖、草稿、导入导出、Front-Matter 生成
  source/js/cms-sync.js             GitHub REST API 封装（Contents API、连通性测试、Actions 状态查询）
  source/js/cms-editor.js           编辑器弹窗、Markdown 工具栏/实时预览、Toast 与确认弹窗
  source/js/cms-app.js              全站数据合并挂载、Admin Bar、内容管理/草稿箱/备份、Token 设置
  source/js/vendor/marked.min.js    本地内置 Markdown 解析器（无外部 CDN 依赖）
scripts/cms-data.js                 构建时生成 public/cms-data.json（CMS 与静态页面的数据源）
source/_posts/                      Markdown 文章源文件（Front-Matter + Markdown）
source/{about,gallery,categories,tags,cms-view}/index.md  独立页面
.github/workflows/deploy-pages.yml  GitHub Actions 自动构建与部署 Pages 工作流
publish.ps1                         本地一键构建、推送 main 并等待 Actions 部署与公网校验脚本
new-post.ps1                        命令行快速新建文章模板脚本
```

## 分支与发布机制（重要）

- 日常源码只提交到 **`main`** 分支。
- 仓库 Pages 设置使用 **GitHub Actions（`build_type: workflow`）** 发布：任何推送到 `main` 的提交（包括网页 CMS 通过 GitHub Contents API 提交的 Markdown）都会自动触发 `.github/workflows/deploy-pages.yml`，在云端 `hexo clean && hexo generate` 后部署到 GitHub Pages。
- 旧的 `gh-pages` 分支保留未删，仅作为历史版本回滚参考，不再用于日常发布。

## 网页端内容管理（CMS）使用指南

页面右下角常驻 **CMS 工具栏（Admin Bar）**：`＋ 新建文章`、`编辑模式` 开关、`管理内容`、`同步`（显示待同步条数）、`GitHub 设置`。

### 1. 添加 / 编辑 / 保存

- **添加**：点击右下角「＋ 新建内容」或导航栏「＋ 新建」按钮，选择类型（文章 / 独立页面）、填标题（必填）、日期、slug（英文/数字/连字符）、分类、标签（逗号或回车添加）、封面 URL、摘要与 Markdown 正文（工具栏提供标题/加粗/斜体/链接/图片/代码块/列表/引用）。
- **实时预览**：桌面端左右分栏实时预览；移动端（<900px）自动切换「编辑 / 预览」双 Tab。
- **保存按钮说明**：
  - **保存草稿**：写入浏览器草稿箱（`管理内容 → 草稿箱`），不出现在公开列表。
  - **保存并更新**：立即写入当前浏览器 `localStorage` 并在页面实时生效；未配置 Token 时提示「已保存到本地浏览器，如需同步到线上请配置 GitHub Token 或导出 Markdown」。
  - **保存并发布**：先保存到本地保底，再通过 GitHub Contents API 把 `.md` 文件提交到 GitHub `main` 分支，自动触发 GitHub Actions 重新构建 Pages。构建约 1–3 分钟。
- **编辑**：开启「编辑模式」后，卡片右上角与详情页会显示明显的「编辑」「删除」按钮；也可随时直接点击卡片上的「编辑」按钮。点击编辑会自动回填完整元数据与原始 Markdown 正文。
- **删除**：纯本地新建项直接确认后删除；仓库已有项提供「本地删除」（可在管理面板恢复）或「删除并同步 GitHub」（直接删远端源文件并触发重新部署）。
- **快捷键与保护**：`Ctrl/Cmd + S` 在编辑器内保存；`Esc` 逐层关闭弹窗；有未保存修改时关闭/取消/刷新页面会弹出二次确认。表单标题或正文为空、slug 非法会阻止保存并标红提示。
- **失败保护**：GitHub API 报错（如 Token 过期 401、SHA 冲突 409、网络失败）不会丢失编辑器内容，会自动保留本地草稿并在编辑器顶部显示具体错误和「重试发布」按钮。

### 2. 配置 GitHub Token 实现一键同步发布到 Pages

1. 在 GitHub 生成 Personal Access Token：
   - Classic Token：勾选 `repo` 权限；
   - Fine-grained Token：限定仓库 `schen0690-boop/schen0690-boop.github.io`，授予 `Contents: Read and write` 权限。
2. 打开网站右下角 **「GitHub 设置」**（或「管理内容 → GitHub Token 设置」）。
3. 确认仓库信息（默认 `schen0690-boop` / `schen0690-boop.github.io` / `main`），粘贴 Token，点击 **「测试连通性」** 确认能访问且有写权限，再点 **「保存配置」**。
4. Token **只保存在当前浏览器的 `localStorage`**，不会写入代码库，也不会出现在导出的 JSON 备份中；换电脑或换浏览器需重新配置。可随时点「清除 Token」移除。
5. 配置后使用编辑器 **「保存并发布」**，或在「管理内容」点 **「同步全部本地更改到 GitHub」** 批量提交。

### 3. 导出 Markdown 与备份恢复

- **单篇导出**：编辑器内点「导出 Markdown」下载带标准 YAML Front-Matter 的 `.md` 文件，可手工放入 `source/_posts/` 后用命令行发布。
- **JSON 备份**：`管理内容 → 导入 / 导出与备份` 支持导出全站合并 JSON、导出本地修改/草稿备份 JSON、导入恢复，以及二次确认后清空本地修改（清空只清本浏览器，不动 GitHub 远端）。
- **多设备同步注意**：`localStorage` 是单浏览器本地存储，想跨设备或让公网访客看到修改，请使用「保存并发布」（或导出 `.md` 后走 `publish.ps1`）。

## 命令行写博客与本地预览

### 本地预览

```powershell
cd D:\code\blog
npm install
powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1 -BuildOnly
npm run server
# 浏览器打开 http://127.0.0.1:4000/
```

> 若修改后 4000 端口仍显示旧页面，重启 `npm run server`（Hexo server 有内存路由缓存）或强制刷新浏览器。

### 命令行新建与发布

```powershell
# 新建文章模板（-Publish 可创建后直接发布）
powershell -NoProfile -ExecutionPolicy Bypass -File .\new-post.ps1 -Title "新文章标题"

# 本地构建 -> 校验无空 HTML -> 自动确保 Pages build_type=workflow -> 推送 main -> 等待 Actions 成功 -> 验证公网 200
powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1 -CommitMessage "Add new post"
```

## 故障排查与回滚

- **Actions 构建失败**：打开 `https://github.com/schen0690-boop/schen0690-boop.github.io/actions` 查看日志；线上 Pages 会继续保留上一次成功部署的版本，不会被坏构建覆盖。
- **本地内容冲突 / 显示异常**：进入「管理内容 → 导入 / 导出与备份」先导出备份，再点「清空本地修改与草稿」即可恢复仓库静态内容。
- **代码级回滚**：

```powershell
git revert <commit-sha>
git push origin main
```

- **退回 legacy（gh-pages 分支）托管模式**（仅应急使用，退回后网页「保存并发布」将不再自动更新线上）：

```powershell
gh api -X PUT repos/schen0690-boop/schen0690-boop.github.io/pages -f build_type=legacy -f source[branch]=gh-pages -f source[path]=/
```
