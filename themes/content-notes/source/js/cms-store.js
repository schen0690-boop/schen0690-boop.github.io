/* cms-store.js - 内容归纳 本地数据层（window.AICMS.store） */
window.AICMS = window.AICMS || {};
(function () {
  'use strict';

  var KEYS = {
    ITEMS: 'aicms_items_v1',
    DRAFTS: 'aicms_drafts_v1',
    MODE: 'aicms_edit_mode_v1'
  };
  var STORAGE_ERR = '本地存储空间不足或浏览器禁用了 localStorage';

  function nowIso() { return new Date().toISOString(); }

  function pad(n, l) { n = String(n); while (n.length < (l || 2)) n = '0' + n; return n; }

  function formatDate(d) {
    d = d instanceof Date ? d : new Date(d);
    if (isNaN(d.getTime())) d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function normalizeDate(s) {
    if (!s) return formatDate(new Date());
    var t = String(s).trim().replace('T', ' ');
    var m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?: (\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (!m) { var dd = new Date(t); return isNaN(dd.getTime()) ? formatDate(new Date()) : formatDate(dd); }
    return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) + ' ' + pad(m[4] || 0) + ':' + pad(m[5] || 0) + ':' + pad(m[6] || 0);
  }

  function trimStr(v) { return v == null ? '' : String(v).trim(); }

  function normalizeTags(tags) {
    var arr = [];
    if (Array.isArray(tags)) arr = tags;
    else if (typeof tags === 'string') arr = tags.split(/[,，]/);
    var out = [], seen = {};
    for (var i = 0; i < arr.length; i++) {
      var t = trimStr(arr[i]);
      if (t && !seen[t]) { seen[t] = true; out.push(t); }
    }
    return out;
  }

  function excerptFromBody(body) {
    var idx = String(body || '').indexOf('<!-- more -->');
    var part = idx >= 0 ? body.slice(0, idx) : String(body || '');
    return part.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^#{1,6}\s+/gm, '').replace(/^>\s?/gm, '').replace(/[*_~]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  function safeGet(key) {
    try { return window.localStorage ? window.localStorage.getItem(key) : null; } catch (e) { return null; }
  }
  function safeSet(key, val) {
    try { window.localStorage.setItem(key, val); }
    catch (e) { throw new Error(STORAGE_ERR); }
  }
  function safeRemove(key) {
    try { window.localStorage.removeItem(key); } catch (e) { throw new Error(STORAGE_ERR); }
  }

  function readMap(key) {
    var raw = safeGet(key);
    if (!raw) return {};
    try { var o = JSON.parse(raw); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; }
    catch (e) { return {}; }
  }
  function writeMap(key, map) { safeSet(key, JSON.stringify(map || {})); }

  function yamlString(s) {
    return '"' + String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r\n|\r|\n/g, '\\n') + '"';
  }

  function ensureTrailingSlash(p) { return p.endsWith('/') ? p : p + '/'; }

  function urlForPath(p) { return '/' + String(p || '').replace(/^\/+/, ''); }

  function hasBaseId(id) {
    var b = store.baseItems || [];
    for (var i = 0; i < b.length; i++) if (b[i].id === id) return true;
    return false;
  }

  function baseMapOf() {
    var m = {};
    (store.baseItems || []).forEach(function (it) { m[it.id] = it; });
    return m;
  }

  var store = {
    KEYS: KEYS,
    basePayload: null,
    baseItems: [],
    githubDefaults: null,
    _basePromise: null,

    /* ---------- base data ---------- */
    loadBase: function (force) {
      if (this._basePromise && !force) return this._basePromise;
      var self = this;
      var url = new URL('cms-data.json', location.origin + '/').toString();
      this._basePromise = fetch(url, { cache: 'no-store', signal: (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? AbortSignal.timeout(8000) : undefined })
        .then(function (r) { if (!r.ok) throw new Error('加载站内数据失败：HTTP ' + r.status); return r.json(); })
        .then(function (payload) {
          self.basePayload = payload || {};
          self.githubDefaults = self.basePayload.github || null;
          var items = Array.isArray(self.basePayload.items) ? self.basePayload.items : [];
          self.baseItems = items.map(function (it) {
            var copy = Object.assign({}, it);
            copy.baseExists = true;
            copy.sourcePath = copy.sourcePath || '';
            copy.layout = copy.layout || (copy.type === 'page' ? 'page' : 'post');
            copy.url = urlForPath(ensureTrailingSlash(String(copy.path || '')));
            copy.dirty = false;
            return copy;
          });
          // reconcile overrides with freshly built base
          try {
            var raw = self.getRawMap();
            var changed = false;
            var bmap = baseMapOf();
            Object.keys(raw).forEach(function (id) {
              var o = raw[id];
              if (!o) return;
              var b = bmap[id];
              if (!o.deleted && o.syncedAt && b && b.title === o.title && b.body === o.body) {
                delete raw[id]; changed = true;
              } else if (o.deleted && !o.dirty && !b) {
                delete raw[id]; changed = true;
              }
            });
            if (changed) self.saveRawMap(raw);
          } catch (e) { /* ignore reconcile errors */ }
          return self.baseItems;
        })
        .catch(function (e) { self._basePromise = null; throw e; });
      return this._basePromise;
    },

    getRawMap: function () { return readMap(KEYS.ITEMS); },
    saveRawMap: function (map) { writeMap(KEYS.ITEMS, map); },
    getDraftsMap: function () { return readMap(KEYS.DRAFTS); },
    saveDraftsMap: function (map) { writeMap(KEYS.DRAFTS, map); },

    _mergeBaseWithOverride: function (b, o) {
      var item = Object.assign({}, b);
      if (o && !o.deleted && !o.draftOnly) {
        var fields = ['title', 'slug', 'date', 'category', 'tags', 'cover', 'excerpt', 'body', 'description', 'dirty', 'clientUpdatedAt', 'syncedAt'];
        fields.forEach(function (f) { if (o[f] !== undefined) item[f] = o[f]; });
        item.dirty = !!o.dirty;
      }
      // base identity fields are locked
      item.id = b.id;
      item.sourcePath = b.sourcePath;
      item.path = b.path;
      item.layout = b.layout;
      item.baseExists = true;
      item.deleted = false;
      item.url = b.url;
      return item;
    },

    getMerged: function () {
      var self = this;
      return this.loadBase().then(function () {
        var raw = self.getRawMap();
        var bmap = baseMapOf();
        var out = [];
        Object.keys(bmap).forEach(function (id) {
          var b = bmap[id], o = raw[id];
          if (o && o.deleted) return;
          out.push(self._mergeBaseWithOverride(b, o));
        });
        Object.keys(raw).forEach(function (id) {
          var o = raw[id];
          if (bmap[id] || !o) return;
          if (o.deleted || o.draftOnly) return;
          var rec = Object.assign({}, o);
          rec.baseExists = false;
          rec.dirty = rec.dirty !== false;
          rec.url = '/cms-view/?id=' + encodeURIComponent(rec.id);
          out.push(rec);
        });
        return out;
      });
    },

    _sortByDateDesc: function (a, b) {
      var da = String(a.date || ''), db = String(b.date || '');
      return da < db ? 1 : da > db ? -1 : 0;
    },

    getPosts: function () {
      return this.getMerged().then(function (items) {
        return items.filter(function (i) { return i.type === 'post'; }).sort(store._sortByDateDesc);
      });
    },

    getPages: function () {
      return this.getMerged().then(function (items) {
        return items.filter(function (i) { return i.type === 'page'; }).sort(function (a, b) {
          return String(a.title || '').localeCompare(String(b.title || ''));
        });
      });
    },

    getItemById: function (id) {
      var self = this;
      return this.loadBase().then(function () {
        var raw = self.getRawMap();
        var o = raw[id];
        var b = baseMapOf()[id];
        if (b) {
          var merged = self._mergeBaseWithOverride(b, o);
          if (o && o.deleted) merged.deleted = true;
          if (o && o.draftOnly) merged.draftOnly = true;
          return merged;
        }
        if (o) {
          var rec = Object.assign({}, o);
          rec.baseExists = false;
          rec.url = '/cms-view/?id=' + encodeURIComponent(rec.id);
          return rec;
        }
        return null;
      });
    },

    getItemByPath: function (p) {
      var normP = function (s) { return String(s || '').replace(/^\/+/, '').replace(/index\.html?$/i, '').replace(/\/+$/g, ''); };
      var target = normP(p);
      return this.getMerged().then(function (items) {
        for (var i = 0; i < items.length; i++) {
          if (normP(items[i].path) === target) return items[i];
        }
        return null;
      });
    },

    /* ---------- id / slug ---------- */
    createId: function (type) {
      return 'local-' + (type || 'post') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    },

    slugify: function (s, fallbackPrefix) {
      var str = String(s == null ? '' : s).toLowerCase();
      str = str.replace(/[^a-z0-9-\s]/g, ' ').replace(/[\s_]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
      if (str.length > 48) str = str.slice(0, 48).replace(/-+$/g, '');
      if (!str) {
        var d = new Date();
        var ts = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
        str = (fallbackPrefix || 'item') + '-' + ts;
      }
      return str;
    },

    _cleanSlugInput: function (s) {
      return String(s == null ? '' : s).trim().replace(/[\\/]/g, '-').replace(/\.{2,}/g, '-').replace(/^\.+/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
    },

    _hash6: function (s) {
      var h = 0;
      for (var i = 0; i < s.length; i++) { h = ((h << 5) - h + s.charCodeAt(i)) | 0; }
      var out = Math.abs(h).toString(36).slice(0, 4);
      while (out.length < 4) out += 'x';
      return out;
    },

    makeRecordFromForm: function (form, existingItem) {
      form = form || {};
      var type = (form.type || (existingItem && existingItem.type) || 'post') === 'page' ? 'page' : 'post';
      var date = normalizeDate(form.date || (existingItem && existingItem.date) || '');
      var title = trimStr(form.title) || (existingItem && existingItem.title) || '未命名';
      var tags = normalizeTags(form.tags !== undefined ? form.tags : (existingItem && existingItem.tags));
      var category = trimStr(form.category) || (existingItem && existingItem.category) || '未分类';
      var cover = trimStr(form.cover) || '/img/default-cover.svg';
      var body = form.body == null ? ((existingItem && existingItem.body) || '') : String(form.body);
      var excerpt = trimStr(form.excerpt) || excerptFromBody(body);
      var description = trimStr(form.description) || excerpt;

      if (existingItem) {
        return {
          id: existingItem.id,
          type: existingItem.type || type,
          title: title,
          slug: existingItem.slug || '',
          date: date,
          category: category,
          tags: tags,
          cover: cover,
          excerpt: excerpt,
          description: description,
          body: body,
          sourcePath: existingItem.sourcePath,
          path: existingItem.path,
          layout: existingItem.layout || (type === 'page' ? 'page' : 'post'),
          url: existingItem.url,
          baseExists: existingItem.baseExists,
          dirty: true,
          deleted: false,
          clientUpdatedAt: Date.now()
        };
      }

      var prefix = type === 'page' ? 'page' : 'post';
      var slugSeed = this._cleanSlugInput(form.slug || '') || this._cleanSlugInput(title);
      var slug = this.slugify(slugSeed, prefix);
      var y = date.slice(0, 4), mo = date.slice(5, 7), da = date.slice(8, 10);
      var path = type === 'page' ? (slug + '/') : (y + '/' + mo + '/' + da + '/' + slug + '/');
      var sourcePath = type === 'page' ? ('source/' + slug + '/index.md') : ('source/_posts/' + slug + '.md');

      // resolve collisions against existing base + overrides
      var bmap = baseMapOf();
      var raw = this.getRawMap();
      var usedSources = {}, usedPaths = {};
      Object.keys(bmap).forEach(function (id) { usedSources[bmap[id].sourcePath] = true; usedPaths[String(bmap[id].path || '').replace(/\/+$/, '')] = true; });
      Object.keys(raw).forEach(function (id) { if (raw[id] && raw[id].sourcePath) usedSources[raw[id].sourcePath] = true; if (raw[id] && raw[id].path) usedPaths[String(raw[id].path).replace(/\/+$/, '')] = true; });
      if (usedSources[sourcePath] || usedPaths[path.replace(/\/+$/, '')]) {
        var suffix = '-' + this._hash6(sourcePath + Math.random());
        var newSlug = (slug + suffix).slice(0, 60);
        slug = newSlug;
        path = type === 'page' ? (slug + '/') : (y + '/' + mo + '/' + da + '/' + slug + '/');
        sourcePath = type === 'page' ? ('source/' + slug + '/index.md') : ('source/_posts/' + slug + '.md');
      }

      return {
        id: trimStr(form.id) || this.createId(type),
        type: type,
        title: title,
        slug: slug,
        date: date,
        category: category,
        tags: tags,
        cover: cover,
        excerpt: excerpt,
        description: description,
        body: body,
        sourcePath: sourcePath,
        path: path,
        layout: type === 'page' ? 'page' : 'post',
        url: type === 'page' ? ('/' + path) : ('/' + path),
        baseExists: false,
        dirty: true,
        deleted: false,
        clientUpdatedAt: Date.now()
      };
    },

    saveLocal: function (form, existingItem) {
      var record = this.makeRecordFromForm(form, existingItem);
      var map = this.getRawMap();
      map[record.id] = Object.assign({}, map[record.id] || {}, record, { dirty: true, deleted: false });
      this.saveRawMap(map);
      // clear related drafts
      var drafts = this.getDraftsMap();
      var dkey = (form && form.draftKey) || record.id;
      var changed = false;
      if (drafts[dkey]) { delete drafts[dkey]; changed = true; }
      Object.keys(drafts).forEach(function (k) {
        var d = drafts[k];
        if (d && (d.id === record.id || (form && d.draftKey === dkey))) { delete drafts[k]; changed = true; }
      });
      if (changed) this.saveDraftsMap(drafts);
      return record;
    },

    saveDraft: function (form, existingItem) {
      form = form || {};
      var type = (form.type || (existingItem && existingItem.type) || 'post') === 'page' ? 'page' : 'post';
      var draftKey = trimStr(form.draftKey) || trimStr(form.id) || ('new-' + type);
      var draft = {
        draftKey: draftKey,
        id: trimStr(form.id) || (existingItem && existingItem.id) || '',
        type: type,
        title: trimStr(form.title) || (existingItem && existingItem.title) || '未命名草稿',
        slug: trimStr(form.slug),
        date: normalizeDate(form.date || (existingItem && existingItem.date) || ''),
        category: trimStr(form.category) || (existingItem && existingItem.category) || '未分类',
        tags: normalizeTags(form.tags !== undefined ? form.tags : (existingItem && existingItem.tags)),
        cover: trimStr(form.cover) || '/img/default-cover.svg',
        excerpt: trimStr(form.excerpt),
        description: trimStr(form.description),
        body: form.body == null ? ((existingItem && existingItem.body) || '') : String(form.body),
        savedAt: nowIso()
      };
      var drafts = this.getDraftsMap();
      drafts[draftKey] = draft;
      this.saveDraftsMap(drafts);
      return draft;
    },

    listDrafts: function () {
      var drafts = this.getDraftsMap();
      return Object.keys(drafts).map(function (k) { return drafts[k]; }).filter(Boolean).sort(function (a, b) {
        return String(b.savedAt || '').localeCompare(String(a.savedAt || ''));
      });
    },
    getDraft: function (key) { return this.getDraftsMap()[key] || null; },
    deleteDraft: function (key) {
      var drafts = this.getDraftsMap();
      if (drafts[key]) { delete drafts[key]; this.saveDraftsMap(drafts); return true; }
      return false;
    },

    markDeleted: function (item) {
      var map = this.getRawMap();
      if (item.baseExists === false && !item.remoteSynced && !map[item.id]) {
        // purely local record, simply drop it
        if (map[item.id]) { delete map[item.id]; this.saveRawMap(map); }
        return Promise.resolve({ needRemoteDelete: false });
      }
      if (item.baseExists === false && !item.remoteSynced) {
        delete map[item.id];
        this.saveRawMap(map);
        return Promise.resolve({ needRemoteDelete: false });
      }
      var tomb = Object.assign({}, map[item.id] || {}, item, { deleted: true, dirty: true, clientUpdatedAt: Date.now() });
      map[item.id] = tomb;
      this.saveRawMap(map);
      return Promise.resolve({ needRemoteDelete: true, sourcePath: item.sourcePath, title: item.title, id: item.id });
    },

    purgeLocalDelete: function (id) {
      var map = this.getRawMap();
      if (!map[id]) return;
      if (map[id].baseExists === false) { delete map[id]; this.saveRawMap(map); return; }
      map[id].dirty = false;
      this.saveRawMap(map);
    },

    markSynced: function (id) {
      var map = this.getRawMap();
      if (!map[id]) return;
      map[id].dirty = false;
      map[id].syncedAt = nowIso();
      this.saveRawMap(map);
    },

    clearAllLocalChanges: function () {
      safeRemove(KEYS.ITEMS);
      safeRemove(KEYS.DRAFTS);
    },

    getEditMode: function () { return safeGet(KEYS.MODE) === '1'; },
    setEditMode: function (on) { safeSet(KEYS.MODE, on ? '1' : '0'); },

    /* ---------- markdown ---------- */
    toMarkdown: function (item) {
      var type = item.type === 'page' ? 'page' : 'post';
      var tags = normalizeTags(item.tags);
      var layout = item.layout || (type === 'page' ? 'page' : 'post');
      var lines = ['---'];
      lines.push('title: ' + yamlString(item.title || ''));
      lines.push('date: ' + yamlString(normalizeDate(item.date)));
      if (type === 'page') lines.push('layout: ' + (layout || 'page'));
      lines.push('categories:');
      lines.push('  - ' + yamlString(item.category || '未分类'));
      if (tags.length) {
        lines.push('tags:');
        tags.forEach(function (t) { lines.push('  - ' + yamlString(t)); });
      } else {
        lines.push('tags: []');
      }
      lines.push('cover: ' + yamlString(item.cover || '/img/default-cover.svg'));
      lines.push('excerpt: ' + yamlString(item.excerpt || ''));
      if (item.description || item.excerpt) lines.push('description: ' + yamlString(item.description || item.excerpt || ''));
      lines.push('---');
      lines.push('');
      var body = String(item.body || '').replace(/^\r?\n+/, '').replace(/\r\n/g, '\n');
      return lines.join('\n') + '\n' + body + (body.endsWith('\n') ? '' : '\n');
    },

    downloadText: function (filename, text, mime) {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 1000);
    },

    exportMarkdown: function (item) {
      var md = this.toMarkdown(item);
      var name = String(item.slug || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!name) name = String(item.id || 'post').replace(/[^a-zA-Z0-9_-]/g, '') || ('post-' + Date.now());
      this.downloadText(name + '.md', md, 'text/markdown;charset=utf-8');
    },

    exportJson: function () {
      var d = new Date();
      var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
      var payload = { app: 'ai-cms', version: 1, exportedAt: nowIso(), overrides: this.getRawMap(), drafts: this.getDraftsMap() };
      this.downloadText('content-cms-backup-' + stamp + '.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
      return payload;
    },

    importJsonText: function (text) {
      var obj;
      try { obj = JSON.parse(text); } catch (e) { throw new Error('JSON 解析失败：文件内容不是合法的 JSON'); }
      if (!obj || typeof obj !== 'object' || !obj.overrides || typeof obj.overrides !== 'object' || Array.isArray(obj.overrides)) {
        throw new Error('导入内容缺少有效的 overrides 对象');
      }
      var drafts = (obj.drafts && typeof obj.drafts === 'object' && !Array.isArray(obj.drafts)) ? obj.drafts : {};
      return { overrides: obj.overrides, drafts: drafts, count: Object.keys(obj.overrides).length };
    },

    applyImport: function (overrides, drafts) {
      var map = this.getRawMap();
      Object.keys(overrides || {}).forEach(function (id) { map[id] = overrides[id]; });
      this.saveRawMap(map);
      if (drafts && typeof drafts === 'object') {
        var dm = this.getDraftsMap();
        Object.keys(drafts).forEach(function (k) { dm[k] = drafts[k]; });
        this.saveDraftsMap(dm);
      }
      return Object.keys(map).length;
    }
  };

  window.AICMS.store = store;
})();
