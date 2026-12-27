/* global hexo */
'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const SKIP_DIRS = new Set(['_posts', 'css', 'cms-view', 'js', 'img', 'images']);

function formatDate(v) {
  if (!v) return '';
  var p = function (n) { return String(n).padStart(2, '0'); };
  if (typeof v.format === 'function') return v.format('YYYY-MM-DD HH:mm:ss');
  if (v instanceof Date || typeof v === 'string' || typeof v === 'number') {
    var d = v instanceof Date ? v : new Date(String(v).replace(' ', 'T'));
    if (!isNaN(d.getTime())) return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  return String(v);
}

function parseFrontMatter(raw) {
  const text = raw.replace(/^\uFEFF/, '');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:[ \t]*\r?\n|[ \t]*$)/);
  if (!m) return { data: {}, body: text };
  let data = {};
  try {
    data = yaml.load(m[1]) || {};
  } catch (e) {
    data = {};
  }
  const body = text.slice(m[0].length).replace(/^\r?\n/, '');
  return { data, body };
}

function firstString(v) {
  if (v == null) return '';
  if (Array.isArray(v)) {
    for (const item of v) {
      const s = firstString(item);
      if (s) return s;
    }
    return '';
  }
  if (typeof v === 'object') {
    if (v.name != null) return String(v.name);
    return '';
  }
  return String(v).trim();
}

function toTagArray(v) {
  if (v == null) return [];
  if (Array.isArray(v)) {
    const out = [];
    for (const item of v) {
      const s = firstString(item);
      if (s) out.push(s);
    }
    return out;
  }
  return String(v).split(',').map(s => s.trim()).filter(Boolean);
}

function plainExcerpt(body, fmExcerpt) {
  if (fmExcerpt) return plainText(String(fmExcerpt)).slice(0, 120);
  const idx = body.indexOf('<!-- more -->');
  const part = idx >= 0 ? body.slice(0, idx) : body;
  return plainText(part).slice(0, 120);
}

function plainText(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

hexo.extend.generator.register('cms-data-json', function (locals) {
  const baseDir = hexo.base_dir;
  const sourceDir = path.join(baseDir, 'source');
  const postsDir = path.join(sourceDir, '_posts');

  // map absolute source path -> Hexo post
  const postMap = new Map();
  const posts = locals.posts && locals.posts.toArray ? locals.posts.toArray() : [];
  posts.forEach(p => {
    if (p.full_source) {
      postMap.set(path.resolve(p.full_source), p);
    }
  });

  const items = [];

  // posts
  if (fs.existsSync(postsDir)) {
    const files = fs.readdirSync(postsDir).filter(f => /\.md$/i.test(f));
    files.forEach(file => {
      const abs = path.join(postsDir, file);
      const raw = fs.readFileSync(abs, 'utf8');
      const { data, body } = parseFrontMatter(raw);
      const stat = fs.statSync(abs);
      const baseName = file.replace(/\.md$/i, '');
      const slug = firstString(data.slug) || baseName;
      const hpost = postMap.get(path.resolve(abs));
      let postPath = '';
      if (hpost && hpost.path) {
        postPath = hpost.path;
      } else {
        const d = hpost ? hpost.date : (data.date ? new Date(formatDate(data.date).replace(' ', 'T')) : stat.mtime);
        const y = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const da = String(d.getDate()).padStart(2, '0');
        postPath = `${y}/${mo}/${da}/${slug}/`;
      }
      postPath = postPath.replace(/^\/+/, '');
      const dateStr = hpost ? formatDate(hpost.date) : (formatDate(data.date) || formatDate(stat.mtime));
      const cat = firstString(data.categories) || firstString(data.category) || '未分类';
      const tags = toTagArray(data.tags != null ? data.tags : data.tag);
      const cover = firstString(data.cover) || '/img/default-cover.svg';
      const excerpt = plainExcerpt(body, data.excerpt);
      items.push({
        id: 'post:' + baseName,
        type: 'post',
        title: firstString(data.title) || slug,
        slug,
        date: dateStr,
        category: cat,
        tags,
        cover,
        excerpt,
        description: firstString(data.description) || excerpt,
        body,
        sourcePath: toPosix(path.relative(baseDir, abs)),
        path: postPath,
        layout: firstString(data.layout) || 'post',
        updatedAt: stat.mtime.toISOString(),
        remote: true
      });
    });
  }

  // standalone pages: source/<dir>/index.md (first-level dirs only)
  if (fs.existsSync(sourceDir)) {
    const dirs = fs.readdirSync(sourceDir, { withFileTypes: true }).filter(d => d.isDirectory());
    dirs.forEach(d => {
      const name = d.name;
      if (name.startsWith('_') || name.startsWith('.') || SKIP_DIRS.has(name)) return;
      const abs = path.join(sourceDir, name, 'index.md');
      if (!fs.existsSync(abs)) return;
      const raw = fs.readFileSync(abs, 'utf8');
      const { data, body } = parseFrontMatter(raw);
      const stat = fs.statSync(abs);
      const cover = firstString(data.cover) || '/img/default-cover.svg';
      const excerpt = plainExcerpt(body, data.excerpt);
      items.push({
        id: 'page:' + name,
        type: 'page',
        title: firstString(data.title) || name,
        slug: name,
        date: formatDate(data.date) || formatDate(stat.mtime),
        category: firstString(data.categories) || firstString(data.category) || '页面',
        tags: toTagArray(data.tags != null ? data.tags : data.tag),
        cover,
        excerpt,
        description: firstString(data.description) || excerpt,
        body,
        sourcePath: toPosix(path.relative(baseDir, abs)),
        path: name + '/',
        layout: firstString(data.layout) || 'page',
        updatedAt: stat.mtime.toISOString(),
        remote: true
      });
    });
  }

  const site = {
    title: hexo.config.title || '',
    subtitle: hexo.config.subtitle || '',
    description: hexo.config.description || '',
    url: hexo.config.url || ''
  };
  const themeCfg = (hexo.theme && hexo.theme.config) || {};
  const github = themeCfg.github || { owner: 'schen0690-boop', repo: 'schen0690-boop.github.io', branch: 'main' };

  const payload = {
    site,
    github,
    generatedAt: new Date().toISOString(),
    items
  };

  return {
    path: 'cms-data.json',
    data: JSON.stringify(payload, null, 2)
  };
});
