/* cms-editor.js - 内容归纳 共享 UI / Markdown 工具 / 内容编辑器弹窗（window.AICMS.ui / md / editor） */
window.AICMS = window.AICMS || {};
(function () {
  'use strict';

  var MAX_TOASTS = 5;
  var MAIN_CATEGORIES = ['大模型与提示词', 'RAG 与知识库', 'AI Agent 与工作流', 'AI 工具与效率'];

  /* =====================================================
     AICMS.ui
     ===================================================== */
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getToastRoot() {
    if (typeof document === 'undefined') return null;
    return document.getElementById('toast-root') || document.body;
  }

  function toast(message, type, opts) {
    type = type || 'info';
    opts = opts || {};
    if (!document || !document.createElement) return null;
    var root = getToastRoot();
    var el = document.createElement('div');
    el.className = 'toast toast-' + type;
    el.setAttribute('role', 'status');

    var msg = document.createElement('span');
    msg.className = 'toast-msg';
    if (type === 'loading') {
      var sp = document.createElement('span');
      sp.className = 'cms-spinner';
      msg.appendChild(sp);
    }
    msg.appendChild(document.createTextNode(String(message == null ? '' : message)));
    el.appendChild(msg);

    if (opts.actionText && opts.onAction) {
      var act = document.createElement('button');
      act.type = 'button';
      act.className = 'toast-action';
      act.textContent = opts.actionText;
      act.addEventListener('click', function () {
        try {
          var r = opts.onAction();
          if (r && typeof r.catch === 'function') r.catch(function (e) { console.error(e); });
        } catch (e) { console.error(e); }
        el.close();
      });
      el.appendChild(act);
    }

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', '关闭提示');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', function () { el.close(); });
    el.appendChild(closeBtn);

    var timer = null;
    var closed = false;
    el.close = function () {
      if (closed) return;
      closed = true;
      if (timer) { clearTimeout(timer); timer = null; }
      if (el.parentNode) el.parentNode.removeChild(el);
    };

    root.appendChild(el);

    // keep at most MAX_TOASTS
    try {
      var nodes = Array.prototype.slice.call(root.querySelectorAll('.toast'));
      while (nodes.length > MAX_TOASTS) {
        var first = nodes.shift();
        if (first.close) first.close();
        else if (first.parentNode) first.parentNode.removeChild(first);
      }
    } catch (e) { /* ignore */ }

    var dur = opts.duration;
    if (dur === undefined || dur === null) {
      dur = type === 'error' ? 10000 : (type === 'success' || type === 'info') ? 4500 : 0;
    }
    if (dur > 0) {
      timer = setTimeout(function () { el.close(); }, dur);
    }
    return el;
  }

  var _confirmResolve = null;
  var _confirmKeyHandler = null;

  function confirmDialog(opts) {
    opts = opts || {};
    var title = opts.title || '确认操作';
    var message = opts.message || '';
    var okText = opts.okText || '确定';
    var cancelText = opts.cancelText || '取消';
    var extraText = opts.extraText || '';
    var danger = !!opts.danger;

    return new Promise(function (resolve) {
      var prev = _confirmResolve;
      _confirmResolve = resolve;
      if (prev) {
        _confirmOpen = false;
        try { prev(false); } catch (e) { /* ignore */ }
      }

      var backdrop = document.getElementById('cms-confirm-backdrop');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'cms-confirm-backdrop';
        backdrop.className = 'cms-modal-backdrop cms-confirm-backdrop';
        backdrop.innerHTML =
          '<div class="cms-modal cms-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="cms-confirm-title">' +
            '<div class="cms-modal-head"><h3 class="cms-modal-title" id="cms-confirm-title"></h3></div>' +
            '<div id="cms-confirm-msg" class="cms-modal-body"></div>' +
            '<div class="cms-modal-foot">' +
              '<button id="cms-confirm-cancel" type="button" class="btn btn-outline"></button>' +
              '<button id="cms-confirm-extra" type="button" class="btn btn-danger-outline" hidden></button>' +
              '<button id="cms-confirm-ok" type="button" class="btn btn-primary"></button>' +
            '</div>' +
          '</div>';
        document.body.appendChild(backdrop);
      }

      var elTitle = backdrop.querySelector('#cms-confirm-title');
      var elMsg = backdrop.querySelector('#cms-confirm-msg');
      var elOk = backdrop.querySelector('#cms-confirm-ok');
      var elCancel = backdrop.querySelector('#cms-confirm-cancel');
      var elExtra = backdrop.querySelector('#cms-confirm-extra');
      elTitle.textContent = title;
      elMsg.innerHTML = message ? String(message).replace(/\n/g, '<br>') : '';
      elOk.textContent = okText;
      elCancel.textContent = cancelText;
      if (extraText) { elExtra.textContent = extraText; elExtra.hidden = false; } else { elExtra.hidden = true; }
      if (danger) {
        elOk.style.background = '#dc2626'; elOk.style.borderColor = '#dc2626'; elOk.style.color = '#fff';
      } else {
        elOk.style.background = ''; elOk.style.borderColor = ''; elOk.style.color = '';
      }

      var settled = false;
      function settle(val) {
        if (settled) return;
        settled = true;
        backdrop.classList.remove('open');
        ui._confirmOpen = false;
        elOk.onclick = null; elCancel.onclick = null; elExtra.onclick = null; backdrop.onclick = null;
        if (_confirmKeyHandler) { document.removeEventListener('keydown', _confirmKeyHandler); _confirmKeyHandler = null; }
        if (_confirmResolve === resolve) _confirmResolve = null;
        resolve(val);
      }
      elOk.onclick = function () { settle(true); };
      elCancel.onclick = function () { settle(false); };
      elExtra.onclick = function () { settle('extra'); };
      backdrop.onclick = function (e) { if (e.target === backdrop) settle(false); };
      ui._confirmOpen = true;
      backdrop.classList.add('open');
      try { elOk.focus(); } catch (e) { /* ignore */ }
    });
  }

  function setButtonLoading(btn, loading, loadingText) {
    if (!btn) return;
    if (loading) {
      if (btn.dataset.origHtml === undefined) btn.dataset.origHtml = btn.innerHTML;
      btn.disabled = true;
      if (!btn.dataset.origDisplay) btn.dataset.origDisplay = btn.style.display || '';
      btn.style.display = 'inline-flex';
      btn.innerHTML = '<span class="cms-spinner"></span>' + escapeHtml(loadingText || '处理中…');
    } else {
      btn.disabled = false;
      if (btn.dataset.origHtml !== undefined) btn.innerHTML = btn.dataset.origHtml;
    }
  }

  var ui = {
    escapeHtml: escapeHtml,
    toast: toast,
    confirmDialog: confirmDialog,
    setButtonLoading: setButtonLoading,
    _confirmOpen: false
  };

  /* =====================================================
     AICMS.md
     ===================================================== */
  var _secCounter = 0;

  function safeCall(fn) {
    try { return fn(); } catch (e) { console.error(e); return null; }
  }

  function highlightInto(codeEl) {
    var text = codeEl.textContent || '';
    // combined tokenizer: strings, line comments, numbers, keywords
    var re = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\/\/[^\n]*|^\s*#[^\n]*)|(\b\d+(?:\.\d+)?\b)|(\b(?:function|const|let|var|return|if|else|for|while|import|from|export|def|class|async|await|try|catch|new|throw|True|False|None|true|false|null|print)\b)/gm;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) out += escapeHtml(text.slice(last, m.index));
      var cls = m[1] ? 'string' : m[2] ? 'comment' : m[3] ? 'number' : 'keyword';
      out += '<span class="' + cls + '">' + escapeHtml(m[0]) + '</span>';
      last = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (last < text.length) out += escapeHtml(text.slice(last));
    codeEl.innerHTML = out;
  }

  function renderMarkdown(mdText) {
    var text = String(mdText == null ? '' : mdText).replace(/<!--\s*more\s*-->/g, '');
    var markedLib = window.marked;
    var html = '';
    try {
      if (typeof markedLib === 'function') html = markedLib(text, { gfm: true, breaks: false });
      else if (markedLib && typeof markedLib.parse === 'function') html = markedLib.parse(text, { gfm: true, breaks: false });
      else html = escapeHtml(text).replace(/\n/g, '<br>');
    } catch (e) {
      console.error(e);
      html = escapeHtml(text).replace(/\n/g, '<br>');
    }
    var tmp = document.createElement('div');
    tmp.className = 'markdown-body';
    tmp.innerHTML = html;

    // external links
    var links = tmp.querySelectorAll('a[href^="http"]');
    for (var i = 0; i < links.length; i++) {
      links[i].setAttribute('target', '_blank');
      links[i].setAttribute('rel', 'noopener');
    }

    // heading ids: unique and non-conflicting with page + within temp
    var used = {};
    function assignHeadingId(scope) {
      var hs = scope.querySelectorAll('h1,h2,h3,h4');
      for (var k = 0; k < hs.length; k++) {
        var h = hs[k];
        if (h.closest && h.closest('pre,code,.highlight')) continue;
        var id = h.id || '';
        var conflict = !id || used[id] || (document.getElementById(id) && !tmp.contains(document.getElementById(id)));
        if (!conflict) { used[id] = true; continue; }
        var newId;
        do { newId = 'cms-sec-' + (++_secCounter); } while (used[newId] || document.getElementById(newId));
        while (h.id && used[h.id]) {
          // old id duplicated inside temp, rename duplicates too
        }
        if (h.id) used[h.id] = true;
        h.id = newId;
        used[newId] = true;
      }
    }
    assignHeadingId(tmp);

    // code highlight
    var codes = tmp.querySelectorAll('pre code');
    for (var c = 0; c < codes.length; c++) {
      codes[c].classList.add('cms-hl');
      safeCall(function (el) { return function () { highlightInto(el); }; }(codes[c]));
    }
    return tmp.innerHTML;
  }

  var md = { renderMarkdown: renderMarkdown };

  /* =====================================================
     AICMS.editor
     ===================================================== */
  var st = {
    existing: null,
    id: '',
    type: 'post',
    tags: [],
    dirty: false,
    publishing: false,
    draftKey: '',
    open: false,
    bound: false,
    els: null
  };

  function pad2(n) { n = String(n); return n.length < 2 ? '0' + n : n; }
  function nowLocalInput() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function nowTimeStr() {
    var d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function dateToInput(v) {
    var s = String(v == null ? '' : v).trim().replace('T', ' ');
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ ](\d{1,2}):(\d{1,2}))?/);
    if (!m) return nowLocalInput();
    return m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]) + 'T' + pad2(m[4] || 0) + ':' + pad2(m[5] || 0);
  }
  function inputToDate(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return '';
    s = s.replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return s.replace('T', ' ') + ':00';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s)) return s.slice(0, 19).replace('T', ' ');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s + ' 00:00:00';
    return s.replace('T', ' ');
  }
  function toArray(x) {
    if (!x) return [];
    if (Array.isArray(x)) return x;
    if (typeof x === 'string') return x.split(/[,，]/);
    return [];
  }
  function trim(x) { return x == null ? '' : String(x).trim(); }
  function $(id) { return document.getElementById(id); }

  function buildEditorDom() {
    var backdrop = document.getElementById('cms-editor-backdrop');
    if (backdrop) return backdrop;
    backdrop = document.createElement('div');
    backdrop.id = 'cms-editor-backdrop';
    backdrop.className = 'cms-modal-backdrop';
    backdrop.innerHTML =
      '<div class="cms-modal cms-editor-modal" role="dialog" aria-modal="true" aria-labelledby="cms-editor-modal-title">' +
        '<div class="cms-modal-head">' +
          '<h2 class="cms-modal-title" id="cms-editor-modal-title">新建内容</h2>' +
          '<button type="button" class="cms-modal-close" id="cms-editor-close" aria-label="关闭编辑器">×</button>' +
        '</div>' +
        '<div class="cms-modal-body">' +
          '<div id="cms-sync-error" hidden style="background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:12px 14px;border-radius:10px;margin-bottom:14px;font-size:13px;line-height:1.55;">' +
            '<div id="cms-sync-error-text" style="font-weight:600;"></div>' +
            '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="btn btn-outline" id="cms-btn-retry-sync" style="min-height:36px;">重试发布</button>' +
              '<button type="button" class="btn btn-ghost" id="cms-btn-open-settings-err" style="min-height:36px;">检查 GitHub 配置</button>' +
            '</div>' +
          '</div>' +
          '<div id="cms-draft-restored-hint" hidden style="background:#eef2ff;color:#3730a3;padding:8px 12px;border-radius:8px;font-size:12px;margin-bottom:10px;"></div>' +
          '<div id="cms-editor-target" class="field-hint" style="margin-bottom:10px;"></div>' +
          '<div class="editor-meta">' +
            '<div class="field">' +
              '<label class="field-label" for="cms-f-title">标题<span class="req">*</span></label>' +
              '<input id="cms-f-title" class="cms-input" type="text" placeholder="请输入内容标题">' +
              '<div class="field-error" id="cms-err-title"></div>' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="cms-f-type">内容类型</label>' +
              '<select id="cms-f-type" class="cms-input"><option value="post">文章</option><option value="page">独立页面</option></select>' +
              '<div class="field-hint" id="cms-f-type-hint"></div>' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="cms-f-date">发布日期</label>' +
              '<input id="cms-f-date" class="cms-input" type="datetime-local">' +
              '<div class="field-error" id="cms-err-date"></div>' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="cms-f-slug">访问标识（slug）</label>' +
              '<input id="cms-f-slug" class="cms-input" type="text" placeholder="英文/数字/连字符；留空自动生成">' +
              '<div class="field-error" id="cms-err-slug"></div>' +
              '<div class="field-hint">已有内容的 slug 与访问路径固定，新建内容建议使用英文或数字</div>' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="cms-f-category">分类</label>' +
              '<input id="cms-f-category" class="cms-input" type="text" list="cms-category-datalist" placeholder="如：大模型与提示词">' +
              '<datalist id="cms-category-datalist"></datalist>' +
            '</div>' +
            '<div class="field">' +
              '<label class="field-label" for="cms-f-tags-input">标签（逗号或回车添加）</label>' +
              '<div class="tag-input-box" id="cms-f-tags-box"></div>' +
              '<input type="hidden" id="cms-f-tags">' +
            '</div>' +
            '<div class="field full">' +
              '<label class="field-label" for="cms-f-cover">封面缩略图 URL</label>' +
              '<div class="cover-row">' +
                '<input id="cms-f-cover" class="cms-input" type="text" placeholder="/img/default-cover.svg 或 https://...">' +
                '<img id="cms-f-cover-preview" class="cover-preview" alt="封面缩略预览">' +
              '</div>' +
            '</div>' +
            '<div class="field full">' +
              '<label class="field-label" for="cms-f-excerpt">摘要</label>' +
              '<textarea id="cms-f-excerpt" class="cms-input" rows="2" placeholder="一句话概括本文要点（留空自动截取正文）"></textarea>' +
            '</div>' +
          '</div>' +
          '<div class="md-toolbar" role="toolbar" aria-label="Markdown 快捷工具栏">' +
            '<button type="button" class="md-tool-btn" data-md-action="heading">标题</button>' +
            '<button type="button" class="md-tool-btn" data-md-action="bold">加粗</button>' +
            '<button type="button" class="md-tool-btn" data-md-action="italic">斜体</button>' +
            '<button type="button" class="md-tool-btn" data-md-action="link">链接</button>' +
            '<button type="button" class="md-tool-btn" data-md-action="image">图片</button>' +
            '<button type="button" class="md-tool-btn" data-md-action="code">代码块</button>' +
            '<button type="button" class="md-tool-btn" data-md-action="ul">列表</button>' +
            '<button type="button" class="md-tool-btn" data-md-action="quote">引用</button>' +
          '</div>' +
          '<div id="cms-err-body" class="field-error" style="margin:6px 2px 0;"></div>' +
          '<div class="workbench mode-edit-mobile" id="cms-workbench">' +
            '<div class="workbench-tabs">' +
              '<button type="button" class="workbench-tab active" id="cms-tab-edit">编辑</button>' +
              '<button type="button" class="workbench-tab" id="cms-tab-preview">预览</button>' +
            '</div>' +
            '<div class="workbench-panes">' +
              '<textarea id="cms-f-body" class="md-input" placeholder="在这里输入 Markdown 正文…支持 # 标题、**加粗**、列表、代码块、链接和图片。"></textarea>' +
              '<div id="cms-f-preview" class="md-preview"><div class="markdown-body" id="cms-f-preview-inner"></div></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cms-modal-foot editor-actions">' +
          '<div class="editor-status-msg" id="cms-editor-status">内容默认保存到当前浏览器本地</div>' +
          '<div class="editor-action-group">' +
            '<button type="button" id="cms-btn-draft" class="btn btn-outline">保存草稿</button>' +
            '<button type="button" id="cms-btn-save" class="btn btn-primary">保存并更新</button>' +
            '<button type="button" id="cms-btn-publish" class="btn btn-success">保存并发布</button>' +
            '<button type="button" id="cms-btn-export" class="btn btn-outline">导出 Markdown</button>' +
            '<button type="button" id="cms-btn-cancel" class="btn btn-ghost">取消</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(backdrop);
    return backdrop;
  }

  function refreshCategoryDatalist() {
    var dl = $('cms-category-datalist');
    if (!dl) return;
    var list = MAIN_CATEGORIES.slice();
    try {
      var raw = window.AICMS.store.getRawMap();
      Object.keys(raw).forEach(function (id) {
        var c = trim(raw[id] && raw[id].category);
        if (c && list.indexOf(c) < 0) list.push(c);
      });
    } catch (e) { /* ignore */ }
    dl.innerHTML = list.map(function (c) { return '<option value="' + escapeHtml(c) + '"></option>'; }).join('');
  }

  function renderTagChips(focusInput, keepValue) {
    var box = $('cms-f-tags-box');
    var hidden = $('cms-f-tags');
    if (!box) return;
    var input = box.querySelector('#cms-f-tags-input');
    var pending = keepValue && input ? input.value : '';
    box.innerHTML = '';
    st.tags.forEach(function (t, idx) {
      var span = document.createElement('span');
      span.className = 'tag-token';
      span.appendChild(document.createTextNode(t + ' '));
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-remove-tag', String(idx));
      btn.setAttribute('aria-label', '删除标签');
      btn.textContent = '×';
      span.appendChild(btn);
      box.appendChild(span);
    });
    if (!input) {
      input = document.createElement('input');
      input.id = 'cms-f-tags-input';
      input.className = 'tag-inline-input';
      input.type = 'text';
      input.placeholder = '回车添加';
      input.setAttribute('data-tags-input', '1');
    }
    input.value = pending;
    box.appendChild(input);
    if (hidden) hidden.value = st.tags.join(',');
    if (focusInput) { try { input.focus(); } catch (e) { /* ignore */ } }
  }

  function addTagsFromText(raw) {
    var parts = String(raw || '').split(/[,，\n]/);
    var changed = false;
    parts.forEach(function (p) {
      var t = trim(p);
      if (t && st.tags.indexOf(t) < 0) { st.tags.push(t); changed = true; }
    });
    return changed;
  }

  function markDirty() {
    if (st.publishing) return;
    if (!st.dirty) { st.dirty = true; updateStatus('有未保存的修改'); }
  }

  function updateStatus(text, isError) {
    var el = $('cms-editor-status');
    if (!el) return;
    el.textContent = text;
    if (isError) el.classList.add('is-error'); else el.classList.remove('is-error');
  }

  function updateCoverPreview() {
    var inp = $('cms-f-cover');
    var img = $('cms-f-cover-preview');
    if (!inp || !img) return;
    var v = trim(inp.value) || '/img/default-cover.svg';
    if (img.getAttribute('src') !== v) img.setAttribute('src', v);
  }

  function updatePreview() {
    var body = $('cms-f-body');
    var inner = $('cms-f-preview-inner');
    if (!body || !inner) return;
    inner.innerHTML = md.renderMarkdown(body.value || '');
  }

  function setDirtyFalse() { st.dirty = false; }

  function showSyncError(text) {
    var box = $('cms-sync-error');
    var t = $('cms-sync-error-text');
    if (t) t.textContent = text;
    if (box) box.hidden = false;
  }
  function hideSyncError() {
    var box = $('cms-sync-error');
    if (box) box.hidden = true;
  }

  function collectForm() {
    var typeEl = $('cms-f-type');
    return {
      id: st.id,
      draftKey: st.existing ? 'draft-edit-' + st.id : st.id,
      type: st.existing ? st.existing.type : (typeEl ? typeEl.value : st.type),
      title: trim($('cms-f-title') ? $('cms-f-title').value : ''),
      slug: trim($('cms-f-slug') ? $('cms-f-slug').value : ''),
      date: inputToDate($('cms-f-date') ? $('cms-f-date').value : ''),
      category: trim($('cms-f-category') ? $('cms-f-category').value : ''),
      tags: st.tags.slice(),
      cover: trim($('cms-f-cover') ? $('cms-f-cover').value : ''),
      excerpt: trim($('cms-f-excerpt') ? $('cms-f-excerpt').value : ''),
      body: $('cms-f-body') ? $('cms-f-body').value : ''
    };
  }

  function setFieldError(inputId, errId, msg) {
    var input = $(inputId), err = $(errId);
    if (err) err.textContent = msg || '';
    if (input) {
      if (msg) { input.classList.add('invalid'); input.setAttribute('aria-invalid', 'true'); }
      else { input.classList.remove('invalid'); input.removeAttribute('aria-invalid'); }
    }
  }

  function validateForm() {
    var f = collectForm();
    var firstBad = null;
    var ok = true;

    if (!trim(f.title)) { setFieldError('cms-f-title', 'cms-err-title', '标题不能为空，请填写标题'); ok = false; firstBad = firstBad || $('cms-f-title'); }
    else setFieldError('cms-f-title', 'cms-err-title', '');

    if (!trim(f.body)) { setFieldError('cms-f-body', 'cms-err-body', '正文不能为空，请填写 Markdown 正文'); ok = false; firstBad = firstBad || $('cms-f-body'); }
    else setFieldError('cms-f-body', 'cms-err-body', '');

    if (!trim(f.date)) { setFieldError('cms-f-date', 'cms-err-date', '请选择发布日期'); ok = false; firstBad = firstBad || $('cms-f-date'); }
    else setFieldError('cms-f-date', 'cms-err-date', '');

    var editingExisting = !!(st.existing && st.existing.baseExists !== false && st.existing.path);
    var slugVal = trim(f.slug);
    if (!editingExisting && slugVal && !/^[A-Za-z0-9_-]+$/.test(slugVal)) {
      setFieldError('cms-f-slug', 'cms-err-slug', 'slug 仅支持英文字母、数字、连字符（-）和下划线'); ok = false; firstBad = firstBad || $('cms-f-slug');
    } else if (!editingExisting && slugVal && /^[0-9]+$/.test(slugVal)) {
      setFieldError('cms-f-slug', 'cms-err-slug', 'slug 仅支持英文字母、数字、连字符（-）和下划线'); ok = false; firstBad = firstBad || $('cms-f-slug');
    } else setFieldError('cms-f-slug', 'cms-err-slug', '');

    var bodyErr = $('cms-err-body');
    if (bodyErr) { if (!trim(f.body)) bodyErr.textContent = '正文不能为空，请填写 Markdown 正文'; }
    if (!ok) {
      updateStatus('请先修正表单中的错误（标红项）', true);
      if (firstBad && firstBad.focus) { try { firstBad.focus(); } catch (e) { /* ignore */ } }
      return false;
    }
    return true;
  }

  function lockIdentityControls() {
    var typeEl = $('cms-f-type'), slugEl = $('cms-f-slug'), typeHint = $('cms-f-type-hint');
    if (st.existing) {
      if (typeEl) typeEl.disabled = true;
      if (slugEl) slugEl.disabled = true;
      if (typeHint) typeHint.textContent = '已有内容的类型固定，不可修改';
    } else {
      if (typeEl) typeEl.disabled = false;
      if (slugEl) slugEl.disabled = false;
      if (typeHint) typeHint.textContent = '新建内容可在文章与独立页面之间切换';
    }
  }

  function updateTargetHint() {
    var el = $('cms-editor-target');
    if (!el) return;
    if (st.existing && st.existing.sourcePath) {
      el.textContent = '源文件：' + st.existing.sourcePath + ' · 保存会写入本地覆盖记录，发布后由 GitHub 同步更新该文件';
    } else {
      var type = $('cms-f-type') ? $('cms-f-type').value : st.type;
      el.textContent = '新建内容：将保存到浏览器本地并生成 ' + (type === 'page' ? 'source/<slug>/index.md' : 'source/_posts/<slug>.md') + ' · 发布后同步到 GitHub ' + (window.AICMS.sync ? window.AICMS.sync.getConfig().branch : 'main') + ' 分支';
    }
  }

  function fillForm(item) {
    var e = st.els || {};
    var $f = $;
    if ($f('cms-editor-modal-title')) $f('cms-editor-modal-title').textContent = (st.existing && st.existing.baseExists !== false) || (st.existing && st.existing.sourcePath && st.existing.baseExists) ? '编辑内容' : (st.existing && st.existing.id && st.existing.sourcePath ? '编辑内容' : '新建内容');
    if ($f('cms-f-title')) $f('cms-f-title').value = item.title || '';
    if ($f('cms-f-type')) $f('cms-f-type').value = (st.existing && st.existing.type) ? st.existing.type : (item.type || 'post');
    if ($f('cms-f-date')) $f('cms-f-date').value = dateToInput(item.date);
    if ($f('cms-f-slug')) $f('cms-f-slug').value = (st.existing && st.existing.slug) ? st.existing.slug : (item.slug || '');
    if ($f('cms-f-category')) $f('cms-f-category').value = item.category || '';
    st.tags = toArray(item.tags).map(trim).filter(Boolean);
    renderTagChips(false, false);
    if ($f('cms-f-cover')) $f('cms-f-cover').value = item.cover || '/img/default-cover.svg';
    updateCoverPreview();
    if ($f('cms-f-excerpt')) $f('cms-f-excerpt').value = item.excerpt || '';
    if ($f('cms-f-body')) $f('cms-f-body').value = item.body == null ? '' : item.body;
    updatePreview();
    lockIdentityControls();
    updateTargetHint();
    setFieldError('cms-f-title', 'cms-err-title', '');
    setFieldError('cms-f-body', 'cms-err-body', '');
    setFieldError('cms-f-date', 'cms-err-date', '');
    setFieldError('cms-f-slug', 'cms-err-slug', '');
  }

  function applyMarkdownAction(action) {
    var ta = $('cms-f-body');
    if (!ta) return;
    var start = ta.selectionStart || 0, end = ta.selectionEnd || 0;
    var val = ta.value;
    var sel = val.slice(start, end);
    var before = val.slice(0, start), after = val.slice(end);
    var ins = '', selStart = start, selEnd = start;
    function wrap(pre, post, placeholder) {
      var inner = sel || placeholder;
      ins = pre + inner + post;
      selStart = start + pre.length; selEnd = selStart + inner.length;
    }
    switch (action) {
      case 'heading': {
        var linePrefix = (start === 0 || val.charAt(start - 1) === '\n') ? '' : '\n';
        var txt = sel || '标题文本';
        ins = linePrefix + '## ' + txt;
        selStart = start + linePrefix.length + 3; selEnd = selStart + txt.length;
        break;
      }
      case 'bold': wrap('**', '**', '加粗文字'); break;
      case 'italic': wrap('*', '*', '斜体文字'); break;
      case 'link': {
        var label = sel || '链接文字';
        ins = '[' + label + '](https://example.com)';
        selStart = start + label.length + 3; selEnd = selStart + 'https://example.com'.length;
        break;
      }
      case 'image': {
        var alt = sel || '图片描述';
        ins = '![' + alt + '](/img/default-cover.svg)';
        selStart = start + alt.length + 4; selEnd = selStart + '/img/default-cover.svg'.length;
        break;
      }
      case 'code': {
        var code = sel || 'code';
        var pre = (start === 0 || val.charAt(start - 1) === '\n') ? '' : '\n';
        ins = pre + '```python\n' + code + '\n```\n';
        selStart = start + pre.length + 10; selEnd = selStart + code.length;
        break;
      }
      case 'ul': {
        var items = (sel || '列表项').split('\n').filter(function (l) { return l.trim(); });
        var block = items.map(function (l) { return '- ' + l.trim(); }).join('\n');
        var p = (start === 0 || val.charAt(start - 1) === '\n') ? '' : '\n';
        ins = p + block;
        selStart = start + p.length + 2; selEnd = start + ins.length;
        break;
      }
      case 'quote': {
        var q = sel || '引用内容';
        var pq = (start === 0 || val.charAt(start - 1) === '\n') ? '' : '\n';
        ins = pq + '> ' + q;
        selStart = start + pq.length + 2; selEnd = selStart + q.length;
        break;
      }
      default: return;
    }
    ta.value = before + ins + after;
    try { ta.focus(); ta.setSelectionRange(selStart, selEnd); } catch (e) { /* ignore */ }
    updatePreview();
    markDirty();
  }

  function restoreDraftIntoState(draft, existing) {
    // draft overwrites existing fields
    var base = existing ? Object.assign({}, existing) : {};
    return Object.assign(base, {
      title: draft.title,
      slug: draft.slug,
      date: draft.date,
      category: draft.category,
      tags: draft.tags,
      cover: draft.cover,
      excerpt: draft.excerpt,
      body: draft.body,
      type: draft.type || base.type,
      id: draft.id || base.id
    });
  }

  function open(opts) {
    opts = opts || {};
    var store = window.AICMS.store, sync = window.AICMS.sync;
    var existing = opts.existing || null;
    var draft = opts.draft || null;
    var defaultType = opts.defaultType === 'page' ? 'page' : 'post';
    var restoredDraft = null;
    var pendingDraft = draft;

    if (!existing && !draft) {
      st.type = defaultType;
      st.id = store.createId(defaultType);
      st.draftKey = st.id;
    } else if (!existing && draft) {
      st.type = draft.type || defaultType;
      st.id = draft.id || store.createId(st.type);
      st.draftKey = draft.draftKey || st.id;
    } else {
      st.id = existing.id;
      st.type = existing.type || 'post';
      st.draftKey = 'draft-edit-' + st.id;
      // auto restore saved draft for existing item
      var d2 = store.getDraft('draft-edit-' + st.id) || store.getDraft(st.id);
      if (d2) { restoredDraft = d2; pendingDraft = d2; }
    }

    st.existing = existing ? Object.assign({}, existing) : null;
    st.dirty = false;
    st.publishing = false;
    st.open = true;

    var backdrop = buildEditorDom();
    st.els = { backdrop: backdrop };

    // ensure bind once
    if (!st.bound) {
      bindEditorEvents(backdrop);
      st.bound = true;
    }

    // base item for filling
    var baseItem = st.existing ? Object.assign({}, st.existing) : {
      type: st.type, title: '', slug: '', date: inputToDate(nowLocalInput()), category: '', tags: [], cover: '/img/default-cover.svg', excerpt: '', body: ''
    };
    var fill = pendingDraft ? restoreDraftIntoState(pendingDraft, st.existing) : baseItem;
    if (!pendingDraft && st.existing) fill = st.existing;
    if (!existing && !pendingDraft) {
      // brand new blank: body/title/category empty
      fill.title = ''; fill.body = ''; fill.category = ''; fill.excerpt = ''; fill.slug = ''; fill.cover = '/img/default-cover.svg'; fill.tags = []; fill.date = inputToDate(nowLocalInput());
    }

    refreshCategoryDatalist();
    // set type select value before fill (type may differ)
    if ($('cms-f-type')) { $('cms-f-type').value = fill.type || st.type || 'post'; }
    fillForm(fill);

    var dHint = $('cms-draft-restored-hint');
    if (dHint) {
      if (restoredDraft || pendingDraft) {
        var sa = (restoredDraft || pendingDraft).savedAt || '';
        dHint.hidden = false;
        dHint.textContent = '已恢复本地未保存草稿' + (sa ? '（保存于 ' + String(sa).replace('T', ' ').slice(0, 19) + '）' : '');
      } else { dHint.hidden = true; dHint.textContent = ''; }
    }

    hideSyncError();
    var status = $('cms-editor-status');
    if (status) status.classList.remove('is-error');
    updateStatus(restoredDraft ? '已恢复该内容在本地的未保存草稿' : '内容默认保存到当前浏览器本地');

    // reset buttons state
    ['cms-btn-draft', 'cms-btn-save', 'cms-btn-publish', 'cms-btn-export'].forEach(function (id) {
      var b = $(id); if (b) { ui.setButtonLoading(b, false); }
    });

    backdrop.classList.add('open');
    try { $('cms-f-title').focus(); } catch (e) { /* ignore */ }

    return true;
  }

  function closeDirect() {
    var backdrop = document.getElementById('cms-editor-backdrop');
    if (backdrop) backdrop.classList.remove('open');
    st.open = false;
    st.dirty = false;
    st.existing = null;
    st.publishing = false;
  }

  function isOpen() {
    var backdrop = typeof document !== 'undefined' ? document.getElementById('cms-editor-backdrop') : null;
    return !!(st.open && backdrop && backdrop.classList.contains('open'));
  }

  function hasUnsaved() {
    return !!st.dirty;
  }

  function requestClose() {
    if (!isOpen()) return Promise.resolve(true);
    if (st.publishing) {
      try { toast('正在提交到 GitHub，请稍候…', 'info'); } catch (e) { /* ignore */ }
      return Promise.resolve(false);
    }
    if (!st.dirty) { closeDirect(); return Promise.resolve(true); }
    return ui.confirmDialog({
      title: '未保存的修改',
      message: '当前编辑器有尚未保存的更改。放弃这些更改并关闭吗？',
      okText: '放弃并关闭',
      cancelText: '继续编辑',
      danger: true
    }).then(function (ok) {
      if (ok === true) { closeDirect(); return true; }
      return false;
    });
  }

  function goLocalToast(recId) {
    var app = window.AICMS.app;
    var token = window.AICMS.sync.getToken();
    var item = null;
    try { item = st.existing; } catch (e) { /* ignore */ }
    if (!token) {
      ui.toast('已保存到本地浏览器，如需同步到线上请配置 GitHub Token 或导出 Markdown', 'info', {
        actionText: '配置 Token',
        onAction: function () { if (app && app.openSettings) app.openSettings(); else ui.toast('请先打开 GitHub 设置', 'info'); }
      });
    } else {
      var url = (st.existing && st.existing.baseExists) ? ('/' + String(st.existing.path || '').replace(/^\/+/, '')) : ('/cms-view/?id=' + encodeURIComponent(st.id));
      ui.toast('已保存到本地浏览器并立即生效。可点击「保存并发布」同步到 GitHub Pages', 'info', {
        actionText: '查看内容',
        onAction: function () { window.location.href = url; }
      });
    }
  }

  function finishSuccess(publishTargetId, sourceButton) {
    var recId = st.id;
    st.dirty = false;
    st.existing = null;
    // refresh existing in background not needed before closing
    closeDirect();
    var app = window.AICMS.app;
    var refresh = (app && app.refreshUI) ? app.refreshUI() : null;
    return Promise.resolve(refresh).catch(function () {}).then(function () { return recId; });
  }

  function doLocalOnlySave(rec, sourceButton) {
    st.existing = Object.assign({}, st.existing || {}, rec, { baseExists: rec.baseExists !== undefined ? rec.baseExists : (st.existing ? st.existing.baseExists : false) });
    // load fresh from store when possible
    var p = window.AICMS.store.getItemById(rec.id).then(function (fresh) { if (fresh) st.existing = fresh; });
    return p.then(function () {
      lockIdentityControls();
      updateTargetHint();
      st.dirty = false;
      hideSyncError();
      var app = window.AICMS.app;
      var token = window.AICMS.sync.getToken();
      var auto = !!(app && app.getAutoSync && app.getAutoSync());
      if (token && auto) {
        // keep editor open and publish
        var targetId = rec.id;
        return doGithubPublish(rec.id, sourceButton);
      }
      var doneId = rec.id, doneToken = !!token;
      return finishSuccess(rec.id, sourceButton).then(function () {
        ui.toast(doneToken
          ? '已保存到本地浏览器并立即生效。可点击「保存并发布」同步到 GitHub Pages'
          : '已保存到本地浏览器，如需同步到线上请配置 GitHub Token 或导出 Markdown', 'info');
      });
    });
  }

  function saveLocalOnly() {
    if (!validateForm()) return;
    var btn = $('cms-btn-save');
    var store = window.AICMS.store;
    try {
      ui.setButtonLoading(btn, true, '保存中…');
      var rec = store.saveLocal(collectForm(), st.existing);
      st.id = rec.id;
      doLocalOnlySave(rec, btn).catch(function (e) { console.error(e); }).then(function () { ui.setButtonLoading(btn, false); });
    } catch (e) {
      ui.setButtonLoading(btn, false);
      ui.toast('保存失败：' + (e && e.message ? e.message : String(e)), 'error');
    }
  }

  function saveDraftAction() {
    if (!validateForm()) return;
    var btn = $('cms-btn-draft');
    var store = window.AICMS.store;
    try {
      ui.setButtonLoading(btn, true, '保存中…');
      var f = collectForm();
      var d = store.saveDraft(f, st.existing);
      st.dirty = false;
      var t = nowTimeStr();
      updateStatus('草稿已保存于本地 ' + t + '（不会出现在公开列表）');
      ui.toast('草稿已保存到本地，可在「管理内容 → 草稿箱」继续编辑', 'success');
      var dHint = $('cms-draft-restored-hint');
      if (dHint) { dHint.hidden = false; dHint.textContent = '本地草稿保存于 ' + (d.savedAt || '').replace('T', ' ').slice(0, 19); }
    } catch (e) {
      ui.toast('保存草稿失败：' + (e && e.message ? e.message : String(e)), 'error');
    } finally {
      ui.setButtonLoading(btn, false);
    }
  }

  function doGithubPublish(recId, sourceButton) {
    var store = window.AICMS.store, sync = window.AICMS.sync;
    var app = window.AICMS.app;
    var publishBtn = sourceButton || $('cms-btn-publish');
    var dirtyBefore = false;

    function setButtonsLoading(on) {
      ['cms-btn-draft', 'cms-btn-save', 'cms-btn-publish'].forEach(function (id) {
        var b = $(id);
        if (!b) return;
        if (on) ui.setButtonLoading(b, true, id === 'cms-btn-publish' ? '发布中…' : '处理中…');
        else ui.setButtonLoading(b, false);
      });
      if (on) { st.publishing = true; } else { st.publishing = false; }
    }

    setButtonsLoading(true);
    return store.getItemById(recId).then(function (item) {
      if (!item) throw new Error('未找到刚保存的内容记录');
      st.existing = item;
      st.id = item.id;
      lockIdentityControls();

      if (!sync.getToken()) {
        setButtonsLoading(false);
        var msg = '未配置 GitHub Token，您的修改已保存到本地浏览器与本地更新中。请先在 GitHub 设置中配置 Token，然后点击「重试发布」；也可直接「导出 Markdown」。';
        showSyncError(msg);
        updateStatus(msg, true);
        ui.toast('已保存到本地浏览器，如需同步到线上请配置 GitHub Token 或导出 Markdown', 'info', {
          actionText: '去配置',
          onAction: function () { if (app && app.openSettings) app.openSettings(); else ui.toast('请先打开 GitHub 设置', 'info'); }
        });
        return { ok: false, noToken: true };
      }

      hideSyncError();
      updateStatus('正在提交到 GitHub…');
      var startIso = new Date().toISOString();
      return sync.publishItem(item).then(function (res) {
        setButtonsLoading(false);
        st.dirty = false;
        st.existing = Object.assign({}, st.existing || {}, item, { dirty: false });
        var shortSha = String(res && res.commitSha || '').slice(0, 7);
        updateStatus('已提交 GitHub（' + shortSha + '），等待 Pages 构建…');
        var recIdNow = st.id;
        var refresh = (app && app.refreshUI) ? app.refreshUI() : null;
        return Promise.resolve(refresh).catch(function () {}).then(function () {
          closeDirect();
          ui.toast('已提交 GitHub（commit ' + shortSha + '），Pages 自动构建已触发', 'success', res && res.htmlUrl ? {
            actionText: '查看提交', onAction: function () { window.open(res.htmlUrl, '_blank', 'noopener'); }
          } : {});
          // background poll
          try {
            var poll = sync.pollPagesBuild(startIso, { timeoutMs: 240000, intervalMs: 10000 });
            if (poll && poll.then) poll.then(function (result) {
              var cfg = sync.getConfig();
              if (result && result.status === 'completed' && result.conclusion === 'success') {
                ui.toast('GitHub Pages 已重新部署完成，线上内容已更新', 'success');
              } else if (result && result.status === 'completed') {
                ui.toast('GitHub Actions 构建未成功或超时，您的内容与远端提交已保留，可打开 Actions 查看原因', 'error', {
                  duration: 15000, actionText: '查看 Actions', onAction: function () { window.open(result.htmlUrl || ('https://github.com/' + cfg.owner + '/' + cfg.repo + '/actions'), '_blank', 'noopener'); }
                });
              } else if (result && result.timedOut) {
                ui.toast('GitHub Actions 构建未成功或超时，您的内容与远端提交已保留，可打开 Actions 查看原因', 'error', {
                  duration: 15000, actionText: '查看 Actions', onAction: function () { window.open('https://github.com/' + cfg.owner + '/' + cfg.repo + '/actions', '_blank', 'noopener'); }
                });
              }
            }).catch(function () {});
          } catch (e) { /* ignore */ }
          return { ok: true, res: res };
        });
      }, function (err) {
        setButtonsLoading(false);
        try { store.saveDraft(collectForm(), st.existing); } catch (e2) { /* ignore */ }
        var reason = err && err.message ? err.message : String(err);
        var msg = 'GitHub 同步失败：' + reason + '（您的编辑内容与本地草稿均已保留，可直接重试）';
        showSyncError(msg);
        updateStatus(msg, true);
        ui.toast(msg, 'error', {
          duration: 12000, actionText: '重试', onAction: function () { editor.saveAndPublish(); }
        });
        return { ok: false, error: err };
      });
    }).catch(function (err) {
      setButtonsLoading(false);
      var reason = err && err.message ? err.message : String(err);
      var msg = 'GitHub 同步失败：' + reason + '（您的编辑内容与本地草稿均已保留，可直接重试）';
      showSyncError(msg);
      updateStatus(msg, true);
      ui.toast(msg, 'error', { duration: 12000, actionText: '重试', onAction: function () { editor.saveAndPublish(); } });
      return { ok: false, error: err };
    });
  }

  function saveAndPublish() {
    if (st.publishing) return Promise.resolve({ ok: false, busy: true });
    if (!validateForm()) return Promise.resolve({ ok: false, invalid: true });
    var store = window.AICMS.store;
    var rec;
    try {
      var f = collectForm();
      // don't double-load: mark publishing first
      st.publishing = true;
      rec = store.saveLocal(f, st.existing);
      st.id = rec.id;
      hideSyncError();
    } catch (e) {
      st.publishing = false;
      ui.toast('保存失败：' + (e && e.message ? e.message : String(e)), 'error');
      return Promise.resolve({ ok: false, error: e });
    }
    return Promise.resolve().then(function () {
      st.publishing = false; // doGithubPublish manages its own flag
      return doGithubPublish(rec.id, $('cms-btn-publish'));
    });
  }

  function triggerSave() { return saveLocalOnly(); }

  function exportMarkdownAction() {
    if (!validateForm()) return;
    var f = collectForm();
    var obj = Object.assign({}, st.existing || {}, f, {
      type: f.type,
      layout: (st.existing && st.existing.layout) || (f.type === 'page' ? 'page' : 'post')
    });
    if (!obj.slug && f.slug) obj.slug = f.slug;
    try {
      window.AICMS.store.exportMarkdown(obj);
      ui.toast('已导出带标准 Front-Matter 的 Markdown 文件', 'success');
    } catch (e) {
      ui.toast('导出失败：' + (e && e.message ? e.message : String(e)), 'error');
    }
  }

  function bindEditorEvents(backdrop) {
    // escape intentionally NOT bound here; handled globally by cms-app.js

    var closeBtn = $('cms-editor-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { requestClose(); });
    var cancelBtn = $('cms-btn-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', function () { requestClose(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) requestClose(); });

    var retryBtn = $('cms-btn-retry-sync');
    if (retryBtn) retryBtn.addEventListener('click', function () { editor.saveAndPublish(); });
    var settingsBtn = $('cms-btn-open-settings-err');
    if (settingsBtn) settingsBtn.addEventListener('click', function () {
      var app = window.AICMS.app;
      if (app && app.openSettings) app.openSettings(); else ui.toast('请先打开 GitHub 设置', 'info');
    });

    // dirty detection on user input/change (excluding publishing)
    backdrop.addEventListener('input', function (e) {
      if (st.publishing) return;
      var t = e.target;
      if (t && (t.id === 'cms-f-tags-input')) return; // handled below
      markDirty();
    });
    backdrop.addEventListener('change', function (e) {
      if (st.publishing) return;
      markDirty();
    });

    // keep title/body validation error cleared on typing
    var titleEl = $('cms-f-title');
    if (titleEl) titleEl.addEventListener('input', function () { if (trim(titleEl.value)) setFieldError('cms-f-title', 'cms-err-title', ''); });
    var bodyEl = $('cms-f-body');
    if (bodyEl) {
      bodyEl.addEventListener('input', function () {
        updatePreview();
        if (trim(bodyEl.value)) setFieldError('cms-f-body', 'cms-err-body', '');
      });
      bodyEl.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
          e.preventDefault();
          triggerSave();
        }
      });
    }
    var dateEl = $('cms-f-date');
    if (dateEl) dateEl.addEventListener('change', function () { if (trim(dateEl.value)) setFieldError('cms-f-date', 'cms-err-date', ''); });
    var slugEl = $('cms-f-slug');
    if (slugEl) slugEl.addEventListener('input', function () { if (!trim(slugEl.value) || /^[A-Za-z0-9_-]+$/.test(trim(slugEl.value))) setFieldError('cms-f-slug', 'cms-err-slug', ''); });

    var typeEl = $('cms-f-type');
    if (typeEl) typeEl.addEventListener('change', function () { updateTargetHint(); });

    var coverEl = $('cms-f-cover');
    if (coverEl) coverEl.addEventListener('input', updateCoverPreview);
    var coverImg = $('cms-f-cover-preview');
    if (coverImg) coverImg.addEventListener('error', function () {
      if (coverImg.getAttribute('data-fallback') === '1') return;
      coverImg.setAttribute('data-fallback', '1');
      coverImg.setAttribute('src', '/img/default-cover.svg');
    });
    if (coverImg) coverImg.addEventListener('load', function () { coverImg.removeAttribute('data-fallback'); });

    // tags box
    var box = $('cms-f-tags-box');
    if (box) {
      box.addEventListener('click', function (e) {
        var rm = e.target && e.target.closest ? e.target.closest('[data-remove-tag]') : null;
        if (rm) {
          var idx = parseInt(rm.getAttribute('data-remove-tag'), 10);
          if (!isNaN(idx) && idx >= 0 && idx < st.tags.length) { st.tags.splice(idx, 1); renderTagChips(true, true); markDirty(); }
          return;
        }
        if (e.target === box) { var inp = box.querySelector('#cms-f-tags-input'); if (inp) inp.focus(); }
      });
      box.addEventListener('keydown', function (e) {
        if (e.target && e.target.id === 'cms-f-tags-input') {
          if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
            e.preventDefault();
            var v = e.target.value;
            e.target.value = '';
            if (addTagsFromText(v)) { st.tags = st.tags.map(trim).filter(Boolean); }
            renderTagChips(true, false);
            markDirty();
          } else if (e.key === 'Backspace' && !e.target.value && st.tags.length) {
            st.tags.pop(); renderTagChips(true, false); markDirty();
          }
        }
      });
      box.addEventListener('input', function (e) {
        if (e.target && e.target.id === 'cms-f-tags-input') {
          var v = e.target.value;
          if (v.indexOf(',') >= 0 || v.indexOf('，') >= 0) {
            var parts = v.split(/[,，]/);
            var rest = parts.pop();
            addTagsFromText(parts.join(','));
            e.target.value = rest;
            renderTagChips(true, true);
            markDirty();
          } else {
            markDirty();
          }
        }
      });
      box.addEventListener('focusout', function (e) {
        if (e.target && e.target.id === 'cms-f-tags-input') {
          var rel = e.relatedTarget;
          if (rel && rel.hasAttribute && rel.hasAttribute('data-remove-tag')) return;
          var v = e.target.value;
          if (trim(v)) {
            addTagsFromText(v);
            renderTagChips(true, false);
            markDirty();
          }
        }
      });
    }

    // markdown toolbar
    var toolbar = backdrop.querySelector('.md-toolbar');
    if (toolbar) toolbar.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-md-action]') : null;
      if (btn) { e.preventDefault(); applyMarkdownAction(btn.getAttribute('data-md-action')); }
    });

    // tabs
    var tabEdit = $('cms-tab-edit'), tabPreview = $('cms-tab-preview'), wb = $('cms-workbench');
    if (tabEdit) tabEdit.addEventListener('click', function () {
      if (!wb) return;
      wb.classList.remove('mode-preview-mobile'); wb.classList.add('mode-edit-mobile');
      tabEdit.classList.add('active'); if (tabPreview) tabPreview.classList.remove('active');
      try { bodyEl && bodyEl.focus(); } catch (e) { /* ignore */ }
    });
    if (tabPreview) tabPreview.addEventListener('click', function () {
      if (!wb) return;
      wb.classList.remove('mode-edit-mobile'); wb.classList.add('mode-preview-mobile');
      tabPreview.classList.add('active'); if (tabEdit) tabEdit.classList.remove('active');
      updatePreview();
    });

    // submit buttons
    var draftBtn = $('cms-btn-draft'); if (draftBtn) draftBtn.addEventListener('click', saveDraftAction);
    var saveBtn = $('cms-btn-save'); if (saveBtn) saveBtn.addEventListener('click', saveLocalOnly);
    var publishBtn = $('cms-btn-publish'); if (publishBtn) publishBtn.addEventListener('click', function () { editor.saveAndPublish(); });
    var exportBtn = $('cms-btn-export'); if (exportBtn) exportBtn.addEventListener('click', exportMarkdownAction);
  }

  var editor = {
    open: open,
    isOpen: isOpen,
    hasUnsaved: hasUnsaved,
    requestClose: requestClose,
    triggerSave: triggerSave,
    saveAndPublish: saveAndPublish,
    saveLocalOnly: saveLocalOnly,
    saveDraft: saveDraftAction,
    collectForm: collectForm,
    validateForm: validateForm,
    _state: st
  };

  window.AICMS.ui = ui;
  window.AICMS.md = md;
  window.AICMS.editor = editor;
})();
