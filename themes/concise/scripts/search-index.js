'use strict';

/**
 * 生成全站文章索引：source/search/index.json
 *
 * 每条记录包含标题、链接、分类、标签、摘要与纯文本正文，供站内搜索脚本做本地检索，
 * 不依赖任何第三方搜索服务。
 */

const path = require('node:path');

hexo.extend.generator.register('search-index', function () {
  const posts = [];

  hexo.locals.get('posts').forEach((post) => {
    const categories = (post.categories && post.categories.toArray()) || [];
    const tags = (post.tags && post.tags.toArray()) || [];

    const plainText = (post.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

    posts.push({
      title: post.title || '',
      slug: post.slug || '',
      url: post.path,
      categories: categories.map((c) => c.name),
      tags: tags.map((t) => t.name),
      excerpt: post.intro || plainText.slice(0, 120),
      text: plainText.slice(0, 3000),
      date: post.date ? post.date.format('YYYY-MM-DD') : '',
    });
  });

  return {
    path: path.join('search', 'index.json'),
    data: JSON.stringify({ posts }),
  };
});
