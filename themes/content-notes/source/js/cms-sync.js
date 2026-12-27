/* cms-sync.js - 内容归纳 GitHub 同步服务（window.AICMS.sync） */
window.AICMS = window.AICMS || {};
(function () {
  'use strict';

  var KEYS = { TOKEN: 'aicms_gh_token_v1', CONFIG: 'aicms_gh_config_v1' };
  var DEFAULTS = { owner: 'schen0690-boop', repo: 'schen0690-boop.github.io', branch: 'main' };
  var API = 'https://api.github.com';

  function getLS(key) { try { return window.localStorage ? window.localStorage.getItem(key) : null; } catch (e) { return null; } }
  function setLS(key, val) { try { window.localStorage.setItem(key, val); } catch (e) { throw new Error('本地存储不可用或空间不足'); } }
  function rmLS(key) { try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ } }

  function getToken() { return (getLS(KEYS.TOKEN) || '').trim(); }
  function setToken(token) { token = String(token == null ? '' : token).trim(); if (!token) { clearToken(); return; } setLS(KEYS.TOKEN, token); }
  function clearToken() { rmLS(KEYS.TOKEN); }

  function getConfig() {
    var cfg = Object.assign({}, DEFAULTS);
    var stored = null;
    try { stored = JSON.parse(getLS(KEYS.CONFIG) || 'null'); } catch (e) { stored = null; }
    if (stored && stored.owner && stored.repo) {
      cfg.owner = stored.owner; cfg.repo = stored.repo; cfg.branch = stored.branch || cfg.branch;
      return cfg;
    }
    var gh = window.AICMS && window.AICMS.store && window.AICMS.store.basePayload && window.AICMS.store.basePayload.github;
    if (gh && gh.owner && gh.repo) {
      cfg.owner = gh.owner; cfg.repo = gh.repo; cfg.branch = gh.branch || cfg.branch;
    }
    return cfg;
  }

  function saveConfig(input) {
    var cfg = Object.assign({}, getConfig(), input || {});
    cfg.owner = String(cfg.owner || '').trim();
    cfg.repo = String(cfg.repo || '').trim();
    cfg.branch = String(cfg.branch || '').trim();
    var nameRe = /^[A-Za-z0-9._-]+$/;
    if (!nameRe.test(cfg.owner) || cfg.owner === '.' || cfg.owner === '..') throw new Error('owner 不合法（只允许字母、数字、点、下划线、连字符）');
    if (!nameRe.test(cfg.repo)) throw new Error('repo 不合法（只允许字母、数字、点、下划线、连字符）');
    if (!cfg.branch || /[\s~^:?*\[\]\\]/.test(cfg.branch) || cfg.branch.indexOf("..") >= 0) throw new Error("branch 不合法");
    setLS(KEYS.CONFIG, JSON.stringify(cfg));
    return cfg;
  }

  function encodeRepoPath(p) {
    return String(p || '').split('/').filter(function (s) { return s !== ''; }).map(encodeURIComponent).join('/');
  }

  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(String(str == null ? '' : str));
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    var clean = String(b64 || '').replace(/\s/g, '');
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function buildHeaders(token, hasBody) {
    var h = { 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) h['Authorization'] = 'Bearer ' + token;
    if (hasBody) h['Content-Type'] = 'application/json';
    return h;
  }

  function makeError(res, data) {
    var msg = (data && data.message) || '';
    var extra = '';
    if (data && Array.isArray(data.errors) && data.errors.length) {
      extra = data.errors.map(function (e) { return typeof e === 'string' ? e : (e.message || e.code || ''); }).filter(Boolean).slice(0, 3).join('; ');
    }
    var raw = (msg + (extra ? ' - ' + extra : '')).trim();
    var text, err;
    if (res.status === 401) text = 'GitHub 认证失败（Token 无效或已过期，请重新配置）';
    else if (res.status === 403) text = 'GitHub 拒绝访问（Token 权限不足或 API 限流）: ' + raw;
    else if (res.status === 404) text = 'GitHub 资源不存在或无权限访问（请检查仓库名、分支与 Token 权限）: ' + raw;
    else if ((res.status === 409 || res.status === 422) && /sha|does not match/i.test(raw)) text = '远端文件版本冲突（SHA 冲突），远端内容可能已被他人修改，请刷新核对后重试';
    else text = 'GitHub API 错误（HTTP ' + res.status + '）：' + raw;
    err = new Error(text);
    err.status = res.status;
    return err;
  }

  function request(endpoint, opts) {
    opts = opts || {};
    var method = opts.method || 'GET';
    var body = opts.body;
    var token = opts.token !== undefined ? opts.token : getToken();
    var hasBody = body !== undefined && body !== null && method !== 'GET';
    var init = { method: method, headers: buildHeaders(token, hasBody) };
    if (hasBody) init.body = JSON.stringify(body);
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(20000);
    return fetch(API + endpoint, init).then(function (res) {
      if (res.status === 204) return {};
      return res.text().then(function (txt) {
        var data = {};
        if (txt) { try { data = JSON.parse(txt); } catch (e) { data = { message: txt }; } }
        if (!res.ok) throw makeError(res, data);
        return data;
      });
    }, function (netErr) {
      var e = new Error('网络请求失败：' + (netErr && netErr.message ? netErr.message : '未知错误'));
      e.network = true;
      throw e;
    });
  }

  function repoBase(cfg) { return '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo); }

  function testConnection(cfgOverride) {
    var cfg = Object.assign({}, getConfig(), cfgOverride || {});
    var token = (cfgOverride && cfgOverride.token) ? String(cfgOverride.token).trim() : getToken();
    if (!token) return Promise.reject(new Error('请填写 GitHub Personal Access Token'));
    return request('/user', { token: token }).then(function (user) {
      return request(repoBase(cfg), { token: token }).then(function (repo) {
        if (repo.permissions && repo.permissions.push === false) {
          throw new Error('当前 Token 对该仓库没有写入权限（Contents: Write）');
        }
        return {
          login: user.login,
          repo: repo.full_name,
          defaultBranch: repo.default_branch,
          canPush: !(repo.permissions && repo.permissions.push === false)
        };
      });
    });
  }

  function getFileSha(repoPath, cfg) {
    cfg = Object.assign({}, getConfig(), cfg || {});
    var ep = repoBase(cfg) + '/contents/' + encodeRepoPath(repoPath) + '?ref=' + encodeURIComponent(cfg.branch);
    return request(ep).then(function (res) { return res.sha; }, function (err) {
      if (err && err.status === 404) return null;
      throw err;
    });
  }

  function putFile(repoPath, content, message, cfgOverride) {
    var cfg = Object.assign({}, getConfig(), cfgOverride || {});
    return getFileSha(repoPath, cfg).then(function (sha) {
      return request(repoBase(cfg) + '/contents/' + encodeRepoPath(repoPath), {
        method: 'PUT',
        body: { message: message, content: utf8ToBase64(content), branch: cfg.branch, sha: sha || undefined }
      }).then(function (res) {
        return {
          path: repoPath,
          commitSha: res.commit && res.commit.sha,
          htmlUrl: res.commit && res.commit.html_url,
          contentSha: res.content && res.content.sha
        };
      });
    });
  }

  function deleteFile(repoPath, message, cfgOverride) {
    var cfg = Object.assign({}, getConfig(), cfgOverride || {});
    return getFileSha(repoPath, cfg).then(function (sha) {
      if (sha === null) return { alreadyGone: true };
      return request(repoBase(cfg) + '/contents/' + encodeRepoPath(repoPath), {
        method: 'DELETE',
        body: { message: message, sha: sha, branch: cfg.branch }
      }).then(function (res) { return { commitSha: res.commit && res.commit.sha }; });
    });
  }

  function syncMessage(item) {
    var title = String(item.title || '').replace(/[\r\n\t]+/g, ' ').slice(0, 50);
    var verb = item._isNew || item.baseExists === false ? 'Create' : 'Update';
    return '[CMS] ' + verb + ' ' + item.type + ' - ' + title;
  }

  function publishItem(item) {
    var content = window.AICMS.store.toMarkdown(item);
    return putFile(item.sourcePath, content, syncMessage(item)).then(function (res) {
      try { window.AICMS.store.markSynced(item.id); } catch (e) { /* ignore */ }
      return res;
    });
  }

  function deleteRemoteItem(item, cfgOverride) {
    var title = String(item.title || '').replace(/[\r\n\t]+/g, ' ').slice(0, 50);
    var message = '[CMS] Delete ' + (item.type || 'post') + ' - ' + title;
    return deleteFile(item.sourcePath, message, cfgOverride).then(function (res) {
      try { window.AICMS.store.purgeLocalDelete(item.id); } catch (e) { /* ignore */ }
      return res;
    });
  }

  function getLatestActionRun(sinceIso) {
    var cfg = getConfig();
    var ep = repoBase(cfg) + '/actions/runs?branch=' + encodeURIComponent(cfg.branch) + '&per_page=5';
    return request(ep).then(function (data) {
      var runs = (data && data.workflow_runs) || [];
      var since = sinceIso ? new Date(sinceIso).getTime() - 60000 : 0;
      var best = null, bestTs = -1;
      runs.forEach(function (run) {
        if (!run || run.head_branch !== cfg.branch) return;
        var ts = new Date(run.created_at).getTime();
        if (ts < since) return;
        var isPR = run.event === 'pull_request';
        var score = ts + (isPR ? 0 : 1e12);
        if (score > bestTs) { bestTs = score; best = run; }
      });
      if (!best) return null;
      return { status: best.status, conclusion: best.conclusion, htmlUrl: best.html_url, runId: best.id, createdAt: best.created_at };
    });
  }

  function pollPagesBuild(sinceIso, opts) {
    opts = opts || {};
    var timeoutMs = opts.timeoutMs || 240000;
    var intervalMs = opts.intervalMs || 10000;
    var onUpdate = opts.onUpdate || function () {};
    var start = Date.now();
    var lastRun = null, lastErr = null;

    return new Promise(function (resolve) {
      function finish(extra) {
        var result = lastRun ? Object.assign({}, lastRun, extra || {}) : (extra || null);
        resolve(result);
      }
      function tick() {
        getLatestActionRun(sinceIso).then(function (run) {
          if (run) { lastRun = run; try { onUpdate(run); } catch (e) { /* ignore */ } }
          if (run && run.status === 'completed') { finish(); return; }
          if (Date.now() - start + intervalMs > timeoutMs) { finish({ timedOut: true, lastError: lastErr }); return; }
          setTimeout(tick, intervalMs);
        }).catch(function (err) {
          lastErr = err && err.message ? err.message : String(err);
          if (Date.now() - start + intervalMs > timeoutMs) { finish({ timedOut: true, lastError: lastErr }); return; }
          setTimeout(tick, intervalMs);
        });
      }
      tick();
    });
  }

  window.AICMS.sync = {
    KEYS: KEYS,
    DEFAULTS: DEFAULTS,
    getToken: getToken,
    setToken: setToken,
    clearToken: clearToken,
    getConfig: getConfig,
    saveConfig: saveConfig,
    encodeRepoPath: encodeRepoPath,
    utf8ToBase64: utf8ToBase64,
    base64ToUtf8: base64ToUtf8,
    testConnection: testConnection,
    getFileSha: getFileSha,
    putFile: putFile,
    deleteFile: deleteFile,
    publishItem: publishItem,
    deleteRemoteItem: deleteRemoteItem,
    getLatestActionRun: getLatestActionRun,
    pollPagesBuild: pollPagesBuild
  };
})();
