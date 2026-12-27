/* global hexo */
'use strict';

// NEXT 主题通过 theme_inject 过滤器收集 head 注入内容，这里把 _config.next.yml 中的 inject.head 写入
hexo.extend.filter.register('theme_inject', injects => {
  const head = (hexo.theme.config.inject && hexo.theme.config.inject.head) || [];
  head.forEach((raw, i) => {
    injects.head.raw('custom-' + i, raw, {}, 10 + i);
  });
}, 98);
