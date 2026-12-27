/* cms-app.js - 内容归纳 前端 CMS 主程序（Admin Bar / 管理弹窗 / GitHub 设置 / 全站合并刷新 / 同步 / 快捷键） */
window.AICMS = window.AICMS || {};
(function () {
  'use strict';

  var AUTO_KEY = 'aicms_autosync_v1';
  var MAIN_CATEGORY_LIST = ['大模型与提示词', 'RAG 与知识库', 'AI Agent 与工作流', 'AI 工具与效率'];
  var refreshQueue = Promise.resolve();
  var inited = false;
  var mgrState = { tab: 'items', search: '', type: 'all', showDeleted: false };

  function q(id) { return document.getElementById(id); }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function trim(s) { return s == null ? '' : String(s).trim(); }
  function pad2(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

  function safe(fn, fallback) {
    try { return fn(); } catch (e) { console.error(e); return fallback; }
  }

  function escapeHtml(s) {
    return (window.AICMS.ui && window.AICMS.ui.escapeHtml) ? window.AICMS.ui.escapeHtml(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function escapeAttr(s) { return escapeHtml(s).replace(/`/g, '&#96;'); }
  function toast(msg, type, opts) {
    try { if (window.AICMS.ui && window.AICMS.ui.toast) return window.AICMS.ui.toast(msg, type, opts); } catch (e) { console.error(e); }
    return null;
  }
  function confirmDialog(opts) {
    if (window.AICMS.ui && window.AICMS.ui.confirmDialog) return window.AICMS.ui.confirmDialog(opts);
    return Promise.resolve(window.confirm((opts && opts.message) || '确认？'));
  }
  function setButtonLoading(btn, loading, text) {
    if (btn && window.AICMS.ui && window.AICMS.ui.setButtonLoading) window.AICMS.ui.setButtonLoading(btn, loading, text);
  }

  function publicUrl(item) {
    if (!item) return '/';
    if (item.baseExists) return '/' + String(item.path || '').replace(/^\/+/, '');
    return '/cms-view/?id=' + encodeURIComponent(item.id);
  }

  function safeCover(c) {
    var v = trim(c);
    if (!v) return '/img/default-cover.svg';
    if (/^(https?:\/\/|\/|data:)/i.test(v)) return v;
    return '/' + v.replace(/^\/+/, '');
  }

  function plainExcerpt(md) {
    var s = String(md || '');
    s = s.replace(/<!--\s*more\s*-->/g, ' ');
    s = s.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
    s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
    s = s.replace(/<[^>]*>/g, ' ').replace(/^#{1,6}\s+/gm, '').replace(/^>\s?/gm, '').replace(/^[-*+]\s+/gm, '').replace(/^\d+\.\s+/gm, '');
    s = s.replace(/[*_~]/g, '').replace(/\s+/g, ' ').trim();
    return s.length > 115 ? s.slice(0, 115) + '…' : s;
  }

  function nowStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function localTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).replace('T', ' ').slice(0, 19);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function getPageType() {
    return (document.body && document.body.getAttribute('data-page-type')) || 'page';
  }

  function readContext() {
    var el = q('cms-page-context');
    if (!el) return null;
    try { return JSON.parse(el.textContent || '{}'); } catch (e) { return null; }
  }

  function downloadBlob(name, text, mime) {
    if (window.AICMS.store && window.AICMS.store.downloadText) { window.AICMS.store.downloadText(name, text, mime); return; }
    var blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 800);
  }

  function closeDrawer() {
    var d = q('mobile-drawer'), b = q('drawer-backdrop'), t = qs('.nav-toggle');
    if (d) d.classList.remove('open');
    if (b) b.classList.remove('open');
    document.body.classList.remove('drawer-open');
    document.body.style.overflow = '';
    if (t) t.setAttribute('aria-expanded', 'false');
  }

  /* =====================================================
     Admin Bar
     ===================================================== */
  function ensureAdminBar() {
    var bar = q('cms-admin-bar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.className = 'cms-admin-bar';
    bar.id = 'cms-admin-bar';
    bar.innerHTML =
      '<button type="button" class="cms-bar-btn primary-mini" id="cms-bar-new" data-cms-new>＋ 新建文章</button>' +
      '<label class="cms-switch-label" for="cms-edit-switch"><input type="checkbox" id="cms-edit-switch" role="switch" aria-label="编辑模式开关" style="accent-color:#4f46e5;width:18px;height:18px;margin:0;"> 编辑模式</label>' +
      '<button type="button" class="cms-bar-btn" id="cms-bar-manager">管理内容</button>' +
      '<button type="button" class="cms-bar-btn" id="cms-bar-sync">同步<span id="cms-dirty-count" hidden style="background:#f59e0b;color:#fff;border-radius:999px;font-size:11px;padding:1px 6px;margin-left:4px;">0</span></button>' +
      '<button type="button" class="cms-bar-btn" id="cms-bar-settings">GitHub 设置</button>';
    document.body.appendChild(bar);

    var sw = q('cms-edit-switch');
    sw.checked = !!window.AICMS.store.getEditMode();
    document.body.classList.toggle('cms-edit-mode', sw.checked);
    sw.addEventListener('change', function () {
      var on = sw.checked;
      document.body.classList.toggle('cms-edit-mode', on);
      try { window.AICMS.store.setEditMode(on); } catch (e) { console.error(e); }
      if (on) toast('编辑模式已开启：文章卡片与详情页会显示删除等管理按钮', 'info');
    });
    q('cms-bar-manager').addEventListener('click', function () { openManager(); });
    q('cms-bar-settings').addEventListener('click', function () { openSettings(); });
    q('cms-bar-sync').addEventListener('click', function (e) { syncAllLocalChanges(e.currentTarget); });
    return bar;
  }

  function syncDirtyBadges(count) {
    var n = count || 0;
    var cnt = q('cms-dirty-count');
    if (cnt) { cnt.textContent = String(n); cnt.hidden = !(n > 0); }
    var badge = q('cms-local-badge');
    if (badge) {
      if (n > 0) { badge.hidden = false; badge.textContent = '本地待同步修改：' + n; }
      else badge.hidden = true;
    }
  }

  /* =====================================================
     内容管理弹窗
     ===================================================== */
  function ensureManagerDom() {
    var backdrop = q('cms-mgr-backdrop');
    if (backdrop) return backdrop;
    backdrop = document.createElement('div');
    backdrop.id = 'cms-mgr-backdrop';
    backdrop.className = 'cms-modal-backdrop';
    backdrop.innerHTML =
      '<div class="cms-modal" role="dialog" aria-modal="true" aria-label="内容管理">' +
        '<div class="cms-modal-head">' +
          '<h2 class="cms-modal-title">内容管理</h2>' +
          '<button type="button" class="cms-modal-close" id="cms-mgr-close" aria-label="关闭内容管理">×</button>' +
        '</div>' +
        '<div class="cms-modal-body">' +
          '<div class="cms-tabs">' +
            '<button type="button" class="cms-tab active" id="cms-mgr-tab-items">全部内容</button>' +
            '<button type="button" class="cms-tab" id="cms-mgr-tab-drafts">草稿箱</button>' +
            '<button type="button" class="cms-tab" id="cms-mgr-tab-backup">导入 / 导出与备份</button>' +
          '</div>' +
          '<div id="cms-mgr-panel-items">' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px;">' +
              '<input id="cms-mgr-search" class="cms-input" style="flex:1;min-width:160px;" placeholder="搜索标题、分类、标签…">' +
              '<select id="cms-mgr-type" class="cms-input" style="width:136px;flex-shrink:0;"><option value="all">全部类型</option><option value="post">文章</option><option value="page">独立页面</option></select>' +
              '<label style="display:flex;align-items:center;gap:6px;min-height:44px;font-size:13px;white-space:nowrap;"><input type="checkbox" id="cms-mgr-show-deleted">显示本地已删项</label>' +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">' +
              '<button type="button" class="btn btn-primary" data-mgr-new-type="post">＋ 新建文章</button>' +
              '<button type="button" class="btn btn-outline" data-mgr-new-type="page">＋ 新建独立页面</button>' +
              '<button type="button" class="btn btn-success" id="cms-mgr-sync-all">同步全部本地更改到 GitHub</button>' +
              '<button type="button" class="btn btn-outline" id="cms-mgr-open-gh-settings">GitHub Token 设置</button>' +
            '</div>' +
            '<div id="cms-mgr-list" class="cms-manager-list"></div>' +
          '</div>' +
          '<div id="cms-mgr-panel-drafts" hidden>' +
            '<p class="field-hint" style="margin-top:0;">草稿仅保存在当前浏览器本地，不会出现在公开列表，也不会自动同步到 GitHub。</p>' +
            '<div id="cms-draft-list" class="cms-manager-list"></div>' +
          '</div>' +
          '<div id="cms-mgr-panel-backup" hidden>' +
            '<p class="field-hint" style="margin-top:0;">导出全站 JSON 是合并后的完整文章/页面数据；导出本地备份 JSON 含本地覆盖与草稿但不含 Token，可用于导入恢复；导入 JSON 只写本浏览器 localStorage，不会自动修改 GitHub 远端。</p>' +
            '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px;align-items:center;">' +
              '<button type="button" id="cms-export-site-json" class="btn btn-primary">导出全站内容 JSON</button>' +
              '<button type="button" id="cms-export-local-json" class="btn btn-outline">导出本地备份 JSON</button>' +
              '<label class="btn btn-outline" for="cms-import-json-file" style="cursor:pointer;margin:0;">导入 JSON 备份</label>' +
              '<input type="file" id="cms-import-json-file" accept=".json,application/json" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;">' +
              '<button type="button" id="cms-clear-local-all" class="btn btn-danger-outline">清空本地修改与草稿</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(backdrop);

    // close handlers
    q('cms-mgr-close').addEventListener('click', closeManager);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeManager(); });

    // tabs
    q('cms-mgr-tab-items').addEventListener('click', function () { switchManagerTab('items'); });
    q('cms-mgr-tab-drafts').addEventListener('click', function () { switchManagerTab('drafts'); });
    q('cms-mgr-tab-backup').addEventListener('click', function () { switchManagerTab('backup'); });

    // filters (do not rebuild toolbar)
    q('cms-mgr-search').addEventListener('input', function (e) {
      mgrState.search = trim(e.target.value);
      renderManagerItems();
    });
    q('cms-mgr-type').addEventListener('change', function (e) {
      mgrState.type = e.target.value || 'all';
      renderManagerItems();
    });
    q('cms-mgr-show-deleted').addEventListener('change', function (e) {
      mgrState.showDeleted = !!e.target.checked;
      renderManagerItems();
    });

    // sync all
    q('cms-mgr-sync-all').addEventListener('click', function (e) { syncAllLocalChanges(e.currentTarget); });
    q('cms-mgr-open-gh-settings').addEventListener('click', function () { openSettings(); });

    // backup buttons
    q('cms-export-site-json').addEventListener('click', function () {
      window.AICMS.store.getMerged().then(function (items) {
        var d = new Date();
        var stamp = '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
        downloadBlob('content-site-backup-' + stamp + '.json', JSON.stringify({ app: 'ai-cms-site', version: 1, exportedAt: new Date().toISOString(), items: items }, null, 2), 'application/json;charset=utf-8');
        toast('已导出全站内容 JSON', 'success');
      }).catch(function (e) { toast('导出失败：' + (e && e.message ? e.message : String(e)), 'error'); });
    });
    q('cms-export-local-json').addEventListener('click', function () {
      try { window.AICMS.store.exportJson(); toast('已导出本地备份 JSON（不含 Token）', 'success'); }
      catch (e) { toast('导出失败：' + (e && e.message ? e.message : String(e)), 'error'); }
    });
    q('cms-import-json-file').addEventListener('change', function (e) {
      var input = e.target;
      var file = input.files && input.files[0];
      if (!file) return;
      (file.text ? file.text() : Promise.resolve('')).then(function (text) {
        var res;
        try { res = window.AICMS.store.importJsonText(text); }
        catch (err) { toast('导入失败：' + (err && err.message ? err.message : String(err)), 'error'); input.value = ''; return; }
        return confirmDialog({
          title: '确认导入备份',
          message: '将合并导入 ' + res.count + ' 条本地覆盖记录与草稿到当前浏览器，同 id 记录会被覆盖。是否继续？',
          okText: '确认导入', cancelText: '取消'
        }).then(function (ok) {
          if (!ok) { input.value = ''; return; }
          try {
            window.AICMS.store.applyImport(res.overrides, res.drafts || {});
            toast('已导入本地备份', 'success');
            return refreshUI().then(function () { renderManagerItems(); renderManagerDrafts(); });
          } catch (err2) { toast('导入失败：' + (err2 && err2.message ? err2.message : String(err2)), 'error'); }
        }).then(function () { input.value = ''; }, function () { input.value = ''; });
      }).catch(function (err) { toast('读取文件失败：' + (err && err.message ? err.message : String(err)), 'error'); input.value = ''; });
    });
    q('cms-clear-local-all').addEventListener('click', function () {
      confirmDialog({
        title: '清空全部本地修改与草稿？',
        message: '将清除当前浏览器中的所有本地新增/修改覆盖与草稿，恢复到最近一次构建的仓库静态内容。已推送到 GitHub 远端仓库的文件不会被删除。此操作不可撤销（建议先导出备份）。',
        okText: '确认清空', cancelText: '取消', danger: true
      }).then(function (ok) {
        if (!ok) return;
        try {
          window.AICMS.store.clearAllLocalChanges();
          toast('已清空本地修改与草稿', 'success');
        } catch (e) { toast('清空失败：' + (e && e.message ? e.message : String(e)), 'error'); return; }
        return refreshUI().then(function () { renderManagerItems(); renderManagerDrafts(); });
      });
    });
    return backdrop;
  }

  function isManagerOpen() {
    var b = q('cms-mgr-backdrop');
    return !!(b && b.classList.contains('open'));
  }
  function openManager() {
    var b = ensureManagerDom();
    closeDrawer();
    b.classList.add('open');
    switchManagerTab(mgrState.tab || 'items');
    renderManagerItems();
    renderManagerDrafts();
  }
  function closeManager() {
    var b = q('cms-mgr-backdrop');
    if (b) b.classList.remove('open');
  }
  function switchManagerTab(tab) {
    mgrState.tab = tab;
    var map = { items: ['cms-mgr-tab-items', 'cms-mgr-panel-items'], drafts: ['cms-mgr-tab-drafts', 'cms-mgr-panel-drafts'], backup: ['cms-mgr-tab-backup', 'cms-mgr-panel-backup'] };
    Object.keys(map).forEach(function (k) {
      var tb = q(map[k][0]), pn = q(map[k][1]);
      if (tb) tb.classList.toggle('active', k === tab);
      if (pn) pn.hidden = k !== tab;
    });
    if (tab === 'drafts') renderManagerDrafts();
    if (tab === 'items') renderManagerItems();
  }

  function statusBadgeFor(item) {
    if (item._isDeletedView || item.deleted) return '<span class="status-badge badge-deleted">本地已删</span>';
    if (item.baseExists === false) return '<span class="status-badge badge-local">本地新建</span>';
    if (item.dirty) return '<span class="status-badge badge-local">本地待同步</span>';
    return '<span class="status-badge badge-synced">仓库原文</span>';
  }

  function renderManagerItems() {
    var list = q('cms-mgr-list');
    if (!list) return Promise.resolve();
    var store = window.AICMS.store;
    return store.getMerged().then(function (merged) {
      var items = merged.slice();
      if (mgrState.showDeleted) {
        var raw = store.getRawMap();
        var seen = {};
        items.forEach(function (i) { seen[i.id] = true; });
        Object.keys(raw).forEach(function (id) {
          var r = raw[id];
          if (r && r.deleted && !seen[id]) {
            var copy = Object.assign({}, r, { _isDeletedView: true, baseExists: r.baseExists !== undefined ? r.baseExists : true });
            copy.url = copy.baseExists ? ('/' + String(copy.path || '').replace(/^\/+/, '')) : publicUrl(copy);
            items.push(copy);
          }
        });
      }
      var kw = mgrState.search.toLowerCase();
      var type = mgrState.type;
      items = items.filter(function (it) {
        if (type !== 'all' && it.type !== type) return false;
        if (!kw) return true;
        var hay = [it.title, it.category, it.sourcePath, (it.tags || []).join(' ')].join(' ').toLowerCase();
        return hay.indexOf(kw) >= 0;
      });
      items.sort(function (a, b) { return String(a.type + (b.date || '')).localeCompare(String(b.type + (b.date || ''))); });
      if (!items.length) {
        list.innerHTML = '<div class="empty-state">暂无匹配的内容</div>';
        return;
      }
      list.innerHTML = items.map(function (it) {
        var id = escapeAttr(it.id), url = escapeAttr(publicUrl(it));
        var typeLabel = it.type === 'page' ? '独立页面' : '文章';
        var smallTxt = escapeHtml(typeLabel + ' · ' + String(it.date || '').slice(0, 10) + ' · ' + (it.category || '未分类') + ' · ' + (it.sourcePath || ''));
        var actions;
        if (it._isDeletedView || it.deleted) {
          actions = '<button type="button" class="btn btn-outline" data-mgr-restore="' + id + '">恢复</button>';
        } else {
          actions = '<a class="btn btn-ghost" href="' + url + '" target="_blank" rel="noopener">查看</a>' +
            '<button type="button" class="btn btn-outline" data-mgr-edit="' + id + '">编辑</button>' +
            '<button type="button" class="btn btn-danger-outline" data-mgr-delete="' + id + '">删除</button>';
        }
        return '<div class="cms-manager-row" data-mgr-row="' + id + '">' +
          '<div class="cms-manager-info"><strong>' + escapeHtml(it.title || '未命名') + statusBadgeFor(it) + '</strong><small>' + smallTxt + '</small></div>' +
          '<div class="cms-manager-actions">' + actions + '</div>' +
        '</div>';
      }).join('');
    }).catch(function (e) {
      list.innerHTML = '<div class="empty-state">加载内容列表失败：' + escapeHtml(e && e.message ? e.message : String(e)) + '</div>';
    });
  }

  function renderManagerDrafts() {
    var list = q('cms-draft-list');
    if (!list) return;
    var store = window.AICMS.store;
    var drafts;
    try { drafts = store.listDrafts(); } catch (e) { drafts = []; }
    if (!drafts || !drafts.length) {
      list.innerHTML = '<div class="empty-state">草稿箱为空</div>';
      return;
    }
    list.innerHTML = drafts.map(function (d) {
      var key = escapeAttr(d.draftKey || '');
      var typeLabel = d.type === 'page' ? '独立页面' : '文章';
      var excerpt = String(d.body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/[#>*`\-\[\]\(\)]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
      return '<div class="cms-manager-row" data-draft-row="' + key + '">' +
        '<div class="cms-manager-info"><strong>' + escapeHtml(d.title || '未命名草稿') + '<span class="status-badge badge-draft">草稿</span></strong>' +
        '<small>' + escapeHtml(typeLabel + ' · 保存于 ' + localTime(d.savedAt) + (excerpt ? ' · ' + excerpt : '')) + '</small></div>' +
        '<div class="cms-manager-actions">' +
          '<button type="button" class="btn btn-primary" data-draft-edit="' + key + '">继续编辑</button>' +
          '<button type="button" class="btn btn-danger-outline" data-draft-delete="' + key + '">删除草稿</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* =====================================================
     GitHub 设置弹窗
     ===================================================== */
  function getAutoSync() { return safe(function () { return window.localStorage.getItem(AUTO_KEY) === '1'; }, false); }
  function setAutoSync(on) { safe(function () { window.localStorage.setItem(AUTO_KEY, on ? '1' : '0'); }); }

  function ensureSettingsDom() {
    var backdrop = q('cms-settings-backdrop');
    if (backdrop) return backdrop;
    backdrop = document.createElement('div');
    backdrop.id = 'cms-settings-backdrop';
    backdrop.className = 'cms-modal-backdrop';
    backdrop.innerHTML =
      '<div class="cms-modal" role="dialog" aria-modal="true" aria-label="GitHub 同步设置">' +
        '<div class="cms-modal-head">' +
          '<h2 class="cms-modal-title">GitHub 同步设置</h2>' +
          '<button type="button" class="cms-modal-close" id="cms-settings-close-x" aria-label="关闭设置">×</button>' +
        '</div>' +
        '<div class="cms-modal-body">' +
          '<div class="warning-note">Token 只保存在当前浏览器的 localStorage，不会写入代码仓库，也不会包含在导出的 JSON 备份里。Classic Token 请勾选 repo 权限；Fine-grained Token 请对目标仓库授予 Contents: Read and write。点击「保存并发布」会通过 GitHub Contents API 把 Markdown 文件提交到 main 分支，随后仓库的 GitHub Actions 自动构建并发布到 GitHub Pages。</div>' +
          '<div class="settings-section">' +
            '<div class="editor-meta">' +
              '<div class="field"><label class="field-label" for="cms-cfg-owner">仓库所有者（owner）</label><input id="cms-cfg-owner" class="cms-input" type="text" placeholder="schen0690-boop"></div>' +
              '<div class="field"><label class="field-label" for="cms-cfg-repo">仓库名（repo）</label><input id="cms-cfg-repo" class="cms-input" type="text" placeholder="schen0690-boop.github.io"></div>' +
              '<div class="field"><label class="field-label" for="cms-cfg-branch">分支（branch）</label><input id="cms-cfg-branch" class="cms-input" type="text" placeholder="main"></div>' +
              '<div class="field"><label class="field-label">自动同步</label>' +
                '<label style="display:flex;align-items:center;gap:8px;min-height:44px;font-size:14px;"><input type="checkbox" id="cms-cfg-autosync"> 点「保存并更新」时若已配置 Token 也自动同步到 GitHub</label>' +
              '</div>' +
              '<div class="field full">' +
                '<label class="field-label" for="cms-cfg-token">Personal Access Token（仅存本地浏览器）</label>' +
                '<div class="token-input-row"><input id="cms-cfg-token" class="cms-input" type="password" autocomplete="off" placeholder="ghp_... 或 github_pat_..."><button type="button" class="btn btn-outline" id="cms-toggle-token">显示</button></div>' +
                '<div id="cms-token-status" class="token-status"></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cms-modal-foot">' +
          '<button type="button" class="btn btn-primary" id="cms-btn-save-cfg">保存配置</button>' +
          '<button type="button" class="btn btn-outline" id="cms-btn-test-gh">测试连通性</button>' +
          '<button type="button" class="btn btn-danger-outline" id="cms-btn-clear-token">清除 Token</button>' +
          '<button type="button" class="btn btn-ghost" id="cms-settings-close">关闭</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(backdrop);

    function close() { backdrop.classList.remove('open'); }
    q('cms-settings-close').addEventListener('click', close);
    q('cms-settings-close-x').addEventListener('click', close);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });

    q('cms-toggle-token').addEventListener('click', function () {
      var inp = q('cms-cfg-token'), btn = q('cms-toggle-token');
      if (inp.type === 'password') { inp.type = 'text'; btn.textContent = '隐藏'; }
      else { inp.type = 'password'; btn.textContent = '显示'; }
    });

    function updateTokenStatus(text, color) {
      var el = q('cms-token-status');
      if (!el) return;
      if (text) { el.textContent = text; el.style.color = color || ''; return; }
      var has = !!window.AICMS.sync.getToken();
      el.textContent = has ? '状态：已在本浏览器保存 Token（点击测试可验证有效性）' : '状态：未配置 Token，保存操作默认仅写入当前浏览器 localStorage';
      el.style.color = '';
    }

    function saveCfgFromForm() {
      var sync = window.AICMS.sync;
      var cfg = sync.saveConfig({
        owner: trim(q('cms-cfg-owner').value),
        repo: trim(q('cms-cfg-repo').value),
        branch: trim(q('cms-cfg-branch').value)
      });
      sync.setToken(trim(q('cms-cfg-token').value));
      setAutoSync(!!q('cms-cfg-autosync').checked);
      return cfg;
    }

    q('cms-btn-save-cfg').addEventListener('click', function () {
      try {
        saveCfgFromForm();
        updateTokenStatus();
        toast('GitHub 配置已保存到当前浏览器', 'success');
      } catch (e) {
        toast('保存失败：' + (e && e.message ? e.message : String(e)), 'error');
      }
    });

    q('cms-btn-test-gh').addEventListener('click', function () {
      var btn = q('cms-btn-test-gh');
      var tokenVal = trim(q('cms-cfg-token').value);
      if (!tokenVal) { toast('请先填写 GitHub Personal Access Token 再测试', 'error'); return; }
      try { saveCfgFromForm(); } catch (e) { toast('保存失败：' + (e && e.message ? e.message : String(e)), 'error'); return; }
      setButtonLoading(btn, true, '测试中…');
      window.AICMS.sync.testConnection().then(function (r) {
        var okTxt = '连接成功：@' + r.login + '，仓库 ' + r.repo + '，写入权限正常';
        updateTokenStatus(okTxt, '#059669');
        toast(okTxt, 'success');
      }, function (e) {
        var msg = e && e.message ? e.message : String(e);
        updateTokenStatus('连接失败：' + msg, '#dc2626');
        toast('连通性测试失败：' + msg, 'error', { duration: 10000 });
      }).then(function () { setButtonLoading(btn, false); });
    });

    q('cms-btn-clear-token').addEventListener('click', function () {
      confirmDialog({
        title: '清除 GitHub Token？',
        message: '确定清除保存在当前浏览器中的 GitHub Token 吗？（不会删除仓库里已同步的文件）',
        okText: '确认清除', cancelText: '取消', danger: true
      }).then(function (ok) {
        if (!ok) return;
        try { window.AICMS.sync.clearToken(); } catch (e) { console.error(e); }
        q('cms-cfg-token').value = '';
        updateTokenStatus('已清除 Token：当前保存操作将仅保存到本地浏览器', '');
        toast('已清除本地保存的 Token', 'success');
      });
    });

    backdrop._updateTokenStatus = updateTokenStatus;
    return backdrop;
  }

  function openSettings() {
    var b = ensureSettingsDom();
    var sync = window.AICMS.sync;
    var cfg = sync.getConfig();
    q('cms-cfg-owner').value = cfg.owner || '';
    q('cms-cfg-repo').value = cfg.repo || '';
    q('cms-cfg-branch').value = cfg.branch || '';
    var inp = q('cms-cfg-token');
    inp.value = sync.getToken();
    inp.type = 'password';
    q('cms-toggle-token').textContent = '显示';
    q('cms-cfg-autosync').checked = getAutoSync();
    if (b._updateTokenStatus) b._updateTokenStatus();
    b.classList.add('open');
  }
  function closeSettings() {
    var b = q('cms-settings-backdrop');
    if (b) b.classList.remove('open');
  }

  /* =====================================================
     卡片 HTML 与列表渲染
     ===================================================== */
  function cardHTML(item) {
    var url = escapeAttr(publicUrl(item));
    var tags = (item.tags || []).slice(0, 3).map(function (t) {
      return '<a class="tag-chip" href="/tags/' + encodeURIComponent(t) + '/"># ' + escapeHtml(t) + '</a>';
    }).join('');
    return '<article class="post-card" data-cms-card-path="' + escapeAttr(item.path) + '">' +
      '<div class="post-card-tools">' +
        '<button type="button" class="btn-card-edit" data-cms-edit="' + escapeAttr(item.path) + '" data-cms-edit-id="' + escapeAttr(item.id) + '">编辑</button>' +
        '<button type="button" class="btn-card-delete edit-only" data-cms-delete="' + escapeAttr(item.path) + '" data-cms-delete-id="' + escapeAttr(item.id) + '">删除</button>' +
      '</div>' +
      '<a class="post-card-cover" href="' + url + '"><img src="' + escapeAttr(safeCover(item.cover)) + '" alt="' + escapeAttr(item.title) + '" loading="lazy"><span class="post-card-cat">' + escapeHtml(item.category || 'AI 归纳') + '</span></a>' +
      '<div class="post-card-body">' +
        '<time class="post-card-date">' + escapeHtml(String(item.date || '').slice(0, 10)) + '</time>' +
        '<h3 class="post-card-title"><a href="' + url + '">' + escapeHtml(item.title || '') + '</a></h3>' +
        '<p class="post-card-excerpt">' + escapeHtml(plainExcerpt(item.excerpt || item.body || '')) + '</p>' +
        '<div class="post-card-foot"><div class="post-card-tags">' + tags + '</div><a class="post-card-more" href="' + url + '">阅读全文 →</a></div>' +
      '</div>' +
    '</article>';
  }

  function hidePaginationNear(container) {
    if (!container) return;
    var wrap = container.parentNode ? qs('.pagination-wrap', container.parentNode) : null;
    if (!wrap) wrap = qs('.pagination-wrap');
    if (wrap) wrap.style.display = 'none';
  }

  function renderCategoryQuick(posts) {
    var box = q('category-quick');
    if (!box) return;
    var counts = {};
    var order = [];
    posts.forEach(function (p) {
      var c = p.category || '未分类';
      if (!counts[c]) { counts[c] = 0; order.push(c); }
      counts[c]++;
    });
    var html = order.map(function (c) {
      return '<a class="chip" href="/categories/' + encodeURIComponent(c) + '/">' + escapeHtml(c) + ' <span class="chip-count">' + counts[c] + '</span></a>';
    }).join('');
    html += '<a class="chip chip-more" href="/categories/">全部分类 →</a>';
    box.innerHTML = html;
  }

  function updateVisibleList(container, list, emptyMsg) {
    if (!container) return;
    if (!list.length) {
      container.innerHTML = '<div class="empty-state">' + escapeHtml(emptyMsg || '暂无内容') + '</div>';
      return;
    }
    container.innerHTML = list.map(cardHTML).join('');
  }

  /* =====================================================
     详情页 / 独立页 / cms-view 合并
     ===================================================== */
  function setTargetId(el, id) {
    if (!el) return;
    el.setAttribute('data-target-id', id);
    el.dataset.targetId = id;
  }

  function updatePostDetail(item, rawMap, ctx) {
    var titleEl = q('cms-post-title');
    var bodyEl = q('cms-post-body');
    var detail = qs('.article-detail');
    var raw = rawMap[item.id] || item;
    var isDeleted = !!(raw && raw.deleted) || !!item.deleted;

    // edit/delete buttons target
    setTargetId(qs('[data-cms-edit-current]'), item.id);
    setTargetId(qs('[data-cms-delete-current]'), item.id);

    if (isDeleted) {
      if (detail && !qs('[data-cms-deleted-banner]', detail)) {
        var banner = document.createElement('div');
        banner.className = 'warning-note';
        banner.setAttribute('data-cms-deleted-banner', '1');
        banner.innerHTML = '该文章已在本浏览器标记删除（仅本地生效）。<button type="button" class="btn btn-outline" data-cms-restore="' + escapeAttr(item.id) + '" style="margin-left:10px;">恢复显示</button>';
        detail.insertBefore(banner, detail.firstChild);
      }
      return;
    }
    if (!rawMap[item.id]) return; // no local override -> keep static HTML

    document.title = (item.title || '') + ' - 内容归纳';
    if (titleEl) titleEl.textContent = item.title || '';
    if (bodyEl) bodyEl.innerHTML = window.AICMS.md.renderMarkdown(item.body || '');

    // meta bar
    var meta = qs('.post-meta-bar');
    if (meta) {
      var tags = (item.tags || []).map(function (t) {
        return '<a class="tag-chip" href="/tags/' + encodeURIComponent(t) + '/"># ' + escapeHtml(t) + '</a>';
      }).join('');
      var cats = item.category ? '<a class="cat-pill" href="/categories/' + encodeURIComponent(item.category) + '/">' + escapeHtml(item.category) + '</a>' : '';
      var plain = String(item.body || '').replace(/```[\s\S]*?```/g, '').replace(/[#>*`\-\[\]\(\)!]/g, '').replace(/\s+/g, '');
      meta.innerHTML = '<time>' + escapeHtml(String(item.date || '').slice(0, 10)) + '</time>' + cats + tags +
        '<span class="word-count">约 ' + plain.length + ' 字</span>';
    }

    // cover
    var coverEl = qs('.post-cover');
    var wantedCover = safeCover(item.cover);
    if (coverEl) coverEl.setAttribute('src', wantedCover);
    else if ((item.cover || raw.cover) && meta && item.cover && item.cover !== '/img/default-cover.svg') {
      // insert cover after meta bar if not present and cover is non default
      var img = document.createElement('img');
      img.className = 'post-cover';
      img.src = wantedCover;
      img.alt = item.title || '';
      if (meta.parentNode) meta.parentNode.insertBefore(img, meta.nextSibling);
    }

    // TOC
    var tocEl = q('post-toc');
    if (tocEl && bodyEl) {
      var heads = qsa('h2,h3', bodyEl);
      heads.forEach(function (h, i) { if (!h.id) h.id = 'cms-d-h-' + i; });
      tocEl.innerHTML = '<div class="toc-title">本文目录</div>' +
        (heads.length ? '<ul>' + heads.map(function (h) {
          return '<li><a href="#' + escapeAttr(h.id) + '">' + escapeHtml(h.textContent || '') + '</a></li>';
        }).join('') + '</ul>' : '<p class="field-hint">本文暂无目录</p>');
    }
  }

  function updatePageDetail(item, rawMap) {
    setTargetId(qs('[data-cms-edit-page]'), item.id);
    setTargetId(qs('[data-cms-delete-page]'), item.id);
    var raw = rawMap[item.id];
    if (!raw) return;
    if (raw.deleted) {
      var paper = qs('.page-paper');
      if (paper && !qs('[data-cms-deleted-banner]', paper)) {
        var banner = document.createElement('div');
        banner.className = 'warning-note';
        banner.setAttribute('data-cms-deleted-banner', '1');
        banner.innerHTML = '该页面已在本浏览器标记删除（仅本地生效）。<button type="button" class="btn btn-outline" data-cms-restore="' + escapeAttr(item.id) + '" style="margin-left:10px;">恢复显示</button>';
        paper.insertBefore(banner, paper.firstChild);
      }
      return;
    }
    document.title = (item.title || '') + ' - 内容归纳';
    var titleEl = qs('.page-paper .page-title') || qs('.page-title');
    if (titleEl) titleEl.textContent = item.title || '';
    var bodyEl = q('cms-page-body');
    if (bodyEl) bodyEl.innerHTML = window.AICMS.md.renderMarkdown(item.body || '');
  }

  function renderCmsView(item) {
    var box = q('cms-dynamic-view');
    if (!box) return;
    if (!item || item.deleted) {
      box.innerHTML = '<div class="empty-state">' +
        '<p>未找到该内容。它可能仅保存在创建它的浏览器中，或已被删除/尚未同步到远端。</p>' +
        '<p>已同步到 GitHub 的内容可访问其正式地址。</p>' +
        '<p style="margin-top:14px;"><a class="btn btn-primary" href="/">返回首页</a> <button type="button" class="btn btn-outline" data-cms-new>＋ 新建文章</button></p>' +
      '</div>';
      return;
    }
    document.title = (item.title || '') + ' - 内容归纳';
    var id = escapeAttr(item.id);
    var tags = (item.tags || []).map(function (t) { return '<a class="tag-chip" href="/tags/' + encodeURIComponent(t) + '/"># ' + escapeHtml(t) + '</a>'; }).join('');
    var cats = item.category ? '<a class="cat-pill" href="/categories/' + encodeURIComponent(item.category) + '/">' + escapeHtml(item.category) + '</a>' : '';
    var staticLink = item.baseExists ? ' · <a href="/' + escapeAttr(String(item.path || '').replace(/^\/+/, '')) + '">前往正式静态地址</a>' : '';
    var coverHtml = item.cover && item.cover !== '/img/default-cover.svg' ? '<img class="post-cover" src="' + escapeAttr(safeCover(item.cover)) + '" alt="' + escapeAttr(item.title) + '">' : '';
    box.innerHTML =
      '<a class="back-link" href="/">← 返回首页</a>' +
      '<div class="post-meta-bar"><span class="local-badge">本地即时视图 · 内容已保存在当前浏览器 localStorage' + staticLink + '</span></div>' +
      '<div class="post-title-row"><h1 class="post-title" id="cms-post-title">' + escapeHtml(item.title || '') + '</h1>' +
        '<div class="post-admin-actions">' +
          '<button type="button" class="btn btn-outline" data-cms-edit-id-direct="' + id + '">编辑</button>' +
          '<button type="button" class="btn btn-danger-outline edit-only" data-cms-delete-id-direct="' + id + '">删除</button>' +
        '</div>' +
      '</div>' +
      '<div class="post-meta-bar"><time>' + escapeHtml(String(item.date || '').slice(0, 10)) + '</time>' + cats + tags + '</div>' +
      coverHtml +
      '<div class="markdown-body" id="cms-post-body">' + window.AICMS.md.renderMarkdown(item.body || '') + '</div>';
  }

  /* =====================================================
     全站刷新
     ===================================================== */
  function doRefresh() {
    var store = window.AICMS.store;
    return Promise.resolve().then(function () {
      return store.loadBase();
    }).then(function () {
      return true;
    }, function (err) {
      console.error('loadBase failed', err);
      return false;
    }).then(function (baseOk) {
      // badges always
      var rawMap = safe(function () { return store.getRawMap(); }, {}) || {};
      var dirtyCount = Object.keys(rawMap).filter(function (id) { return rawMap[id] && rawMap[id].dirty; }).length;
      syncDirtyBadges(dirtyCount);
      var sw = q('cms-edit-switch');
      if (sw) {
        var mode = !!safe(function () { return store.getEditMode(); }, false);
        sw.checked = mode;
        document.body.classList.toggle('cms-edit-mode', mode);
      }
      if (!baseOk) return;

      var pt = getPageType();
      var pathname = location.pathname;
      var ctx = readContext();

      return Promise.resolve().then(function () {
        // list pages
        if (pt === 'home' && (pathname === '/' || pathname === '/index.html' || pathname === '')) {
          return store.getPosts().then(function (posts) {
            var grid = q('post-grid');
            if (grid) {
              updateVisibleList(grid, posts, '暂无内容');
              hidePaginationNear(grid);
            }
            var empty = q('cms-empty-state');
            if (empty) empty.hidden = posts.length > 0;
            renderCategoryQuick(posts);
          });
        }
        var grid = q('post-grid');
        if ((pt === 'archive' || pt === 'category' || pt === 'tag') && grid) {
          return store.getPosts().then(function (posts) {
            var head = qs('.archive-head-paper .page-title');
            var txt = trim(head ? head.textContent : '');
            var list = posts;
            var mCat = txt.match(/^分类：(.+)$/);
            var mTag = txt.match(/^标签：(.+)$/);
            var mYear = txt.match(/^(\d{4})\s*年(?:\s*(\d{1,2})\s*月)?/);
            if (mCat) list = posts.filter(function (p) { return p.category === mCat[1].trim(); });
            else if (mTag) list = posts.filter(function (p) { return (p.tags || []).indexOf(mTag[1].trim()) >= 0; });
            else if (mYear) {
              var prefix = mYear[1] + '-' + (mYear[2] ? pad2(mYear[2]) + '-' : '');
              list = posts.filter(function (p) { return String(p.date || '').indexOf(prefix) === 0; });
            }
            updateVisibleList(grid, list, '暂无匹配文章');
            hidePaginationNear(grid);
            var empty = q('cms-empty-state');
            if (empty) { empty.hidden = list.length > 0; empty.textContent = list.length ? '' : '暂无匹配文章'; }
          });
        }
        // fill edit ids for any [data-cms-edit] not yet having id
        var edits = qsa('[data-cms-edit]:not([data-cms-edit-id])');
        if (edits.length && pt !== 'home') {
          return Promise.all(edits.map(function (el) {
            return store.getItemByPath(el.getAttribute('data-cms-edit')).then(function (it) { if (it) setTargetId(el, it.id); }, function () {});
          }));
        }
      }).then(function () {
        if (pt === 'post') {
          if (!ctx || !ctx.path) return;
          return store.getItemByPath(ctx.path).then(function (item) {
            if (!item) {
              var qid = new URLSearchParams(location.search).get('id');
              if (qid) return store.getItemById(qid).then(function (it2) { if (it2) updatePostDetail(it2, rawMap); });
              return;
            }
            updatePostDetail(item, rawMap);
          });
        }
        if (pt === 'page' || pt === 'gallery') {
          if (!ctx || !ctx.path) return;
          return store.getItemByPath(ctx.path).then(function (item) { if (item) updatePageDetail(item, rawMap); });
        }
        if (pt === 'cms-view' || q('cms-dynamic-view')) {
          var id = new URLSearchParams(location.search).get('id');
          if (!id) { renderCmsView(null); return; }
          return store.getItemById(id).then(function (item) { renderCmsView(item); });
        }
      }).catch(function (e) { console.error('refresh step failed', e); });
    }).catch(function (e) { console.error('doRefresh failed', e); });
  }

  function refreshUI() {
    var p = refreshQueue.catch(function () {});
    refreshQueue = p.then(doRefresh, doRefresh).catch(function (e) { console.error(e); });
    return refreshQueue;
  }

  /* =====================================================
     打开编辑器辅助
     ===================================================== */
  function openEditorForItem(item) {
    if (!item || !window.AICMS.editor) { toast('未找到该内容的可编辑数据', 'error'); return Promise.resolve(); }
    closeDrawer();
    if (isManagerOpen()) closeManager();
    try { window.AICMS.editor.open({ existing: item, defaultType: item.type || 'post' }); }
    catch (e) { console.error(e); toast('无法打开编辑器：' + (e && e.message ? e.message : String(e)), 'error'); }
    return Promise.resolve();
  }

  function openEditorForId(id) {
    if (!id) { toast('未找到该内容的可编辑数据', 'error'); return Promise.resolve(); }
    return window.AICMS.store.getItemById(id).then(function (item) { return openEditorForItem(item); }, function () { toast('未找到该内容的可编辑数据', 'error'); });
  }

  function openEditorForNew(type) {
    closeDrawer();
    if (isManagerOpen()) closeManager();
    try { window.AICMS.editor.open({ defaultType: type === 'page' ? 'page' : 'post' }); }
    catch (e) { console.error(e); toast('无法打开编辑器：' + (e && e.message ? e.message : String(e)), 'error'); }
  }

  function openEditorForPath(path, fallbackId) {
    if (fallbackId) return openEditorForId(fallbackId);
    if (!path) { toast('未找到该内容的可编辑数据', 'error'); return Promise.resolve(); }
    return window.AICMS.store.getItemByPath(path).then(function (item) { return openEditorForItem(item); }, function () { toast('未找到该内容的可编辑数据', 'error'); });
  }

  function findItemForCurrent() {
    var btn = qs('[data-cms-edit-current]') || qs('[data-cms-delete-current]');
    var tid = btn && btn.getAttribute('data-target-id');
    if (tid) return window.AICMS.store.getItemById(tid);
    var pt = getPageType();
    var ctx = readContext();
    if (pt === 'cms-view') {
      var id = new URLSearchParams(location.search).get('id');
      return id ? window.AICMS.store.getItemById(id) : Promise.resolve(null);
    }
    if (ctx && ctx.path) return window.AICMS.store.getItemByPath(ctx.path);
    return Promise.resolve(null);
  }

  /* =====================================================
     恢复 / 删除
     ===================================================== */
  function restoreDeleted(id) {
    try {
      var map = window.AICMS.store.getRawMap();
      var r = map[id];
      if (!r) { toast('未找到该本地删除记录', 'error'); return Promise.resolve(); }
      r = Object.assign({}, r, { deleted: false, dirty: true, clientUpdatedAt: Date.now() });
      map[id] = r;
      window.AICMS.store.saveRawMap(map);
      toast('已恢复该内容显示', 'info');
    } catch (e) { toast('恢复失败：' + (e && e.message ? e.message : String(e)), 'error'); return Promise.resolve(); }
    return refreshUI();
  }

  function clearDraftsForItem(id) {
    try {
      var drafts = window.AICMS.store.getDraftsMap();
      var changed = false;
      Object.keys(drafts).forEach(function (k) {
        var d = drafts[k];
        if (d && (d.id === id || k === id || k === 'draft-edit-' + id)) { delete drafts[k]; changed = true; }
      });
      if (changed) window.AICMS.store.saveDraftsMap(drafts);
    } catch (e) { /* ignore */ }
  }

  function isOnThisContent(item, pt) {
    if (!item) return false;
    if (pt === 'cms-view') {
      var id = new URLSearchParams(location.search).get('id');
      return id === item.id;
    }
    if (pt === 'post' || pt === 'page') {
      var ctx = readContext();
      if (ctx && ctx.path && String(ctx.path).replace(/^\/+|\/+$/g, '') === String(item.path || '').replace(/^\/+|\/+$/g, '')) return true;
    }
    return false;
  }

  function pagesBuildFallbackConfig() { return window.AICMS.sync.getConfig(); }

  function handleDelete(input) {
    var store = window.AICMS.store, sync = window.AICMS.sync;
    var p = (typeof input === 'string') ? store.getItemById(input) : Promise.resolve(input);
    return p.then(function (item) {
      if (!item) { toast('未找到要删除的内容', 'error'); return; }
      var pt = getPageType();
      if (item.baseExists === false) {
        // pure local new item
        return confirmDialog({
          title: '删除本地内容',
          message: '确定删除「' + (item.title || '') + '」吗？删除后将从当前浏览器移除，同时清理它的本地草稿。',
          okText: '确认删除', cancelText: '取消', danger: true
        }).then(function (ok) {
          if (!ok) return;
          return store.markDeleted(item).then(function () {
            clearDraftsForItem(item.id);
            toast('已删除本地新建内容', 'success');
            return refreshUI().then(function () {
              if (isOnThisContent(item, pt)) window.location.href = '/';
            });
          });
        });
      }
      // existing repository item
      return confirmDialog({
        title: '删除「' + (item.title || '') + '」？',
        message: '「本地删除」只在当前浏览器隐藏/移除，可随时在管理中恢复；「删除并同步 GitHub」会立即调用 GitHub API 删除仓库中的源文件并触发 Pages 重新部署。',
        okText: '本地删除', cancelText: '取消', extraText: '删除并同步 GitHub', danger: true
      }).then(function (choice) {
        if (choice === false) return;
        if (choice === true) {
          return store.markDeleted(item).then(function () {
            toast('已在本浏览器删除该内容（可在 管理内容 → 显示本地已删项 中恢复）', 'success');
            return refreshUI().then(function () {
              if (pt === 'post' && isOnThisContent(item, pt)) window.location.href = '/';
            });
          });
        }
        if (choice === 'extra') {
          if (!sync.getToken()) {
            toast('未配置 GitHub Token，未执行任何删除。请先配置 Token，或改选本地删除。', 'error');
            return;
          }
          return store.markDeleted(item).then(function () {
            return sync.deleteRemoteItem(item).then(function () {
              var startIso = new Date().toISOString();
              toast('已从 GitHub 仓库删除源文件，Actions 正在自动重新部署', 'success');
              try {
                var poll = sync.pollPagesBuild(startIso, { timeoutMs: 240000, intervalMs: 10000 });
                if (poll && poll.then) poll.then(function (result) {
                  if (result && result.status === 'completed' && result.conclusion === 'success') {
                    toast('GitHub Pages 已重新部署完成，线上内容已更新', 'success');
                  } else {
                    var cfg = pagesBuildFallbackConfig();
                    toast('GitHub Actions 构建未成功或超时，可打开 Actions 查看原因', 'error', {
                      duration: 15000, actionText: '查看 Actions', onAction: function () { window.open((result && result.htmlUrl) || ('https://github.com/' + cfg.owner + '/' + cfg.repo + '/actions'), '_blank', 'noopener'); }
                    });
                  }
                }, function () {});
              } catch (e) { /* ignore */ }
              return refreshUI().then(function () {
                if (pt === 'post' && isOnThisContent(item, pt)) window.location.href = '/';
              });
            }, function (err) {
              // ensure tombstone remains dirty for retry
              try {
                var map = store.getRawMap();
                if (map[item.id]) { map[item.id].deleted = true; map[item.id].dirty = true; store.saveRawMap(map); }
              } catch (e2) { /* ignore */ }
              toast('GitHub 删除失败：' + (err && err.message ? err.message : String(err)) + '（本地删除标记已保留，可重试）', 'error', {
                duration: 12000, actionText: '重试同步', onAction: function () { syncAllLocalChanges(); }
              });
              return refreshUI();
            });
          });
        }
      });
    }).catch(function (e) {
      toast('删除操作失败：' + (e && e.message ? e.message : String(e)), 'error');
    });
  }
  function handleDeleteById(id) { return handleDelete(id); }

  /* =====================================================
     批量同步
     ===================================================== */
  function syncAllLocalChanges(triggerBtn) {
    var store = window.AICMS.store, sync = window.AICMS.sync;
    if (!sync.getToken()) {
      toast('当前未配置 GitHub Token，本地更改已保存在浏览器中', 'info');
      openSettings();
      return Promise.resolve({ ok: false, noToken: true });
    }
    var raw = store.getRawMap();
    var ids = Object.keys(raw).filter(function (id) { return raw[id] && raw[id].dirty; });
    if (!ids.length) {
      toast('没有需要同步的本地更改', 'info');
      return Promise.resolve({ ok: true, synced: 0 });
    }
    var btn = triggerBtn || q('cms-mgr-sync-all');
    setButtonLoading(btn, true, '同步中…');
    var synced = 0, errors = [], failedTitle = '';
    var startIso = new Date().toISOString();

    var chain = Promise.resolve();
    var stopped = false;
    ids.forEach(function (id) {
      chain = chain.then(function () {
        if (stopped) return;
        var r = raw[id];
        var title = String(r.title || r.id).replace(/[\r\n]+/g, ' ').slice(0, 50);
        if (r.deleted) {
          return sync.getFileSha(r.sourcePath).then(function (sha) {
            if (sha === null) return null;
            return sync.deleteFile(r.sourcePath, '[CMS] Delete - ' + title);
          }).then(function () {
            store.purgeLocalDelete(id);
            synced++;
          }, function (err) { errors.push('第 ' + (synced + 1) + ' 项「' + (r.title || id) + '」失败：' + (err && err.message ? err.message : String(err))); failedTitle = r.title || id; stopped = true; });
        }
        return store.getItemById(id).then(function (item) {
          if (!item) throw new Error('未找到内容记录');
          return sync.putFile(r.sourcePath, store.toMarkdown(item), '[CMS] Sync ' + r.type + ' - ' + String(r.title || '').replace(/[\r\n]+/g, ' ').slice(0, 50)).then(function () {
            store.markSynced(id);
            synced++;
          });
        }).catch(function (err) { errors.push('第 ' + (synced + 1) + ' 项「' + (r.title || id) + '」失败：' + (err && err.message ? err.message : String(err))); failedTitle = r.title || id; stopped = true; });
      });
    });

    return chain.then(function () {
      setButtonLoading(btn, false);
      return refreshUI().then(function () {
        if (!errors.length) {
          toast('已将 ' + synced + ' 项本地更改同步到 GitHub，Actions 自动构建已触发', 'success', { duration: 8000 });
          try {
            var poll = sync.pollPagesBuild(startIso, { timeoutMs: 240000, intervalMs: 10000 });
            if (poll && poll.then) poll.then(function (result) {
              var cfg = sync.getConfig();
              if (result && result.status === 'completed' && result.conclusion === 'success') {
                toast('GitHub Pages 已重新部署完成，线上内容已更新', 'success');
              } else {
                toast('GitHub Actions 构建未成功或超时，可打开 Actions 查看原因', 'error', {
                  duration: 15000, actionText: '查看 Actions', onAction: function () { window.open((result && result.htmlUrl) || ('https://github.com/' + cfg.owner + '/' + cfg.repo + '/actions'), '_blank', 'noopener'); }
                });
              }
            }, function () {});
          } catch (e) { /* ignore */ }
          return { ok: true, synced: synced };
        }
        toast('同步失败（已同步 ' + synced + ' 项，剩余保持本地待同步）：' + errors[0], 'error', {
          duration: 15000, actionText: '重试同步', onAction: function () { syncAllLocalChanges(); }
        });
        return { ok: false, synced: synced, errors: errors };
      });
    }).catch(function (e) {
      setButtonLoading(btn, false);
      toast('同步失败：' + (e && e.message ? e.message : String(e)), 'error', { duration: 12000, actionText: '重试同步', onAction: function () { syncAllLocalChanges(); } });
      return { ok: false, error: e };
    });
  }

  /* =====================================================
     事件委托
     ===================================================== */
  function handleClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var el;

    // 1. manager specific
    el = t.closest('[data-mgr-new-type]');
    if (el) { e.preventDefault(); openEditorForNew(el.getAttribute('data-mgr-new-type')); return; }
    el = t.closest('[data-mgr-edit]');
    if (el) { e.preventDefault(); var id1 = el.getAttribute('data-mgr-edit'); openEditorForId(id1); return; }
    el = t.closest('[data-mgr-delete]');
    if (el) {
      e.preventDefault();
      var id2 = el.getAttribute('data-mgr-delete');
      Promise.resolve(handleDelete(id2)).then(function () { if (isManagerOpen()) renderManagerItems(); });
      return;
    }
    el = t.closest('[data-mgr-restore]');
    if (el) { e.preventDefault(); var id3 = el.getAttribute('data-mgr-restore'); restoreDeleted(id3).then(function () { if (isManagerOpen()) renderManagerItems(); }); return; }
    el = t.closest('[data-cms-restore]');
    if (el) { e.preventDefault(); restoreDeleted(el.getAttribute('data-cms-restore')); return; }

    el = t.closest('[data-draft-edit]');
    if (el) {
      e.preventDefault();
      var dk = el.getAttribute('data-draft-edit');
      var store = window.AICMS.store;
      var draft = store.getDraft(dk);
      if (!draft) { toast('未找到该草稿', 'error'); return; }
      closeManager();
      var getExisting = draft.id ? store.getItemById(draft.id).catch(function () { return null; }) : Promise.resolve(null);
      getExisting.then(function (existing) {
        closeDrawer();
        try { window.AICMS.editor.open({ draft: draft, existing: existing, defaultType: draft.type || 'post' }); }
        catch (err) { console.error(err); toast('无法打开草稿：' + (err && err.message ? err.message : String(err)), 'error'); }
      });
      return;
    }
    el = t.closest('[data-draft-delete]');
    if (el) {
      e.preventDefault();
      var dk2 = el.getAttribute('data-draft-delete');
      var d2 = window.AICMS.store.getDraft(dk2);
      confirmDialog({ title: '删除草稿？', message: '确定删除草稿「' + ((d2 && d2.title) || dk2) + '」吗？此操作不可撤销。', okText: '确认删除', cancelText: '取消', danger: true }).then(function (ok) {
        if (!ok) return;
        try { window.AICMS.store.deleteDraft(dk2); toast('草稿已删除', 'success'); } catch (err) { toast('删除草稿失败：' + (err && err.message ? err.message : String(err)), 'error'); }
        renderManagerDrafts();
      });
      return;
    }

    // 2. generic new / edit / delete
    el = t.closest('[data-cms-new]');
    if (el) { e.preventDefault(); openEditorForNew('post'); return; }

    el = t.closest('[data-cms-edit-id-direct]');
    if (el) { e.preventDefault(); openEditorForId(el.getAttribute('data-cms-edit-id-direct')); return; }
    el = t.closest('[data-cms-delete-id-direct]');
    if (el) { e.preventDefault(); handleDelete(el.getAttribute('data-cms-delete-id-direct')); return; }

    el = t.closest('[data-cms-edit]');
    if (el) { e.preventDefault(); openEditorForPath(el.getAttribute('data-cms-edit'), el.getAttribute('data-cms-edit-id')); return; }

    el = t.closest('[data-cms-edit-page]');
    if (el) {
      e.preventDefault();
      var pgEditId = el.getAttribute('data-target-id');
      if (pgEditId) openEditorForId(pgEditId);
      else openEditorForPath(el.getAttribute('data-cms-edit-page') || 'about/', null);
      return;
    }

    el = t.closest('[data-cms-edit-current]');
    if (el) {
      e.preventDefault();
      findItemForCurrent().then(function (item) { openEditorForItem(item); });
      return;
    }

    el = t.closest('[data-cms-delete]');
    if (el) {
      e.preventDefault();
      var pathAttr = el.getAttribute('data-cms-delete');
      var idAttr = el.getAttribute('data-cms-delete-id');
      if (idAttr) handleDelete(idAttr);
      else if (pathAttr) window.AICMS.store.getItemByPath(pathAttr).then(function (item) { if (item) handleDelete(item); else toast('未找到要删除的内容', 'error'); });
      return;
    }
    el = t.closest('[data-cms-delete-current]');
    if (el) {
      e.preventDefault();
      findItemForCurrent().then(function (item) { handleDelete(item); });
      return;
    }
  }

  /* =====================================================
     快捷键 / beforeunload / storage
     ===================================================== */
  function onKeyDown(e) {
    try {
      if (e.key === 'Escape' || e.keyCode === 27) {
        if (window.AICMS.ui && window.AICMS.ui._confirmOpen) {
          var cancel = q('cms-confirm-cancel');
          if (cancel) { cancel.click(); return; }
        }
        var sb = q('cms-settings-backdrop');
        if (sb && sb.classList.contains('open')) { closeSettings(); return; }
        if (window.AICMS.editor && window.AICMS.editor.isOpen()) {
          var confirmOpen = window.AICMS.ui && window.AICMS.ui._confirmOpen;
          if (!confirmOpen) { window.AICMS.editor.requestClose(); }
          return;
        }
        if (isManagerOpen()) { closeManager(); return; }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's') {
        if (window.AICMS.editor && window.AICMS.editor.isOpen()) {
          e.preventDefault();
          window.AICMS.editor.triggerSave();
        }
      }
    } catch (err) { console.error(err); }
  }

  /* =====================================================
     初始化
     ===================================================== */
  function init() {
    if (inited) return;
    inited = true;
    try {
      ensureAdminBar();
      ensureManagerDom();
      ensureSettingsDom();
      document.addEventListener('click', handleClick);
      document.addEventListener('keydown', onKeyDown);
      window.addEventListener('beforeunload', function (e) {
        try {
          if (window.AICMS.editor && window.AICMS.editor.isOpen() && window.AICMS.editor.hasUnsaved()) { e.preventDefault(); e.returnValue = ''; }
        } catch (err) { /* ignore */ }
      });
      window.addEventListener('storage', function (e) {
        try {
          if (e.key === 'aicms_items_v1' || e.key === 'aicms_drafts_v1') refreshUI();
        } catch (err) { /* ignore */ }
      });
      refreshUI().catch(function (e) { console.error(e); });
    } catch (err) { console.error('cms-app init failed', err); }
  }

  var app = {
    init: init,
    refreshUI: refreshUI,
    openManager: openManager,
    closeManager: closeManager,
    openSettings: openSettings,
    closeSettings: closeSettings,
    handleDelete: handleDelete,
    handleDeleteById: handleDeleteById,
    openEditorForId: openEditorForId,
    syncAllLocalChanges: syncAllLocalChanges,
    restoreDeleted: restoreDeleted,
    getAutoSync: getAutoSync,
    setAutoSync: setAutoSync,
    publicUrl: publicUrl,
    renderManagerItems: renderManagerItems,
    renderManagerDrafts: renderManagerDrafts
  };

  window.AICMS.app = app;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})();
