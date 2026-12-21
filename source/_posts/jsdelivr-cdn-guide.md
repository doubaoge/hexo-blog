---
title: 免费开源的静态资源 CDN：jsDelivr 上手指南（npm / GitHub 链接用法）
date: 2026-12-21 13:30:00
categories:
  - 运维教程
tags:
  - CDN
  - jsDelivr
  - npm
  - GitHub
  - 前端资源
---

写网页、搭博客、做 Demo 时，jQuery、Bootstrap、字体、图标这些静态库，要么自己下载到本地引用，要么用公共 CDN 链接直接调。**jsDelivr** 就是最常用的免费公共 CDN 之一：只要资源在 npm 或 GitHub 上，拼一个链接就能用，不用自己搭服务器、不用备案。

官网：<https://www.jsdelivr.com/>

## 一、jsDelivr 是个啥

一句话：**一个免费、快速、可靠的开源项目 CDN，专门优化 JS 和 ESM 模块的分发。**

几个关键信息：

- 2012 年开始运营，服务超过 100 万个活跃开源项目；
- 支持 npm、GitHub、WordPress 插件/主题等多种来源，所有文件零配置直接引用；
- 多 CDN 全球网络：4 家 CDN + 3 家 DNS 提供商，540+ 边缘节点，智能负载均衡、多层缓存与故障切换；
- 支持 HTTP/3、按需压缩（Brotli）、按需 minify、source map、依赖预加载；
- 包被作者从 npm 删除后，jsDelivr 的永久存储仍会继续提供旧文件，不会让你的网站直接挂掉。

## 二、npm 资源链接格式

引用 npm 上的包，基础格式：

```text
https://cdn.jsdelivr.net/npm/package@version/file
```

### 1. 指定精确版本

```html
<!-- jQuery v3.6.4 -->
<script src="https://cdn.jsdelivr.net/npm/jquery@3.6.4/dist/jquery.min.js"></script>
```

### 2. 用版本范围代替精确版本

主版本、次版本号自动跟随最新补丁，避免手动升级：

```text
https://cdn.jsdelivr.net/npm/jquery@3.6/dist/jquery.min.js
https://cdn.jsdelivr.net/npm/jquery@3/dist/jquery.min.js
```

### 3. 省略版本号（不建议生产用）

省略版本会拉取最新版，刷新可能遇到不兼容，**生产环境务必锁版本**：

```text
https://cdn.jsdelivr.net/npm/jquery/dist/jquery.min.js
```

### 4. 自动生成压缩版

给 JS / CSS 文件名加 `.min`，如果原包没有压缩版，jsDelivr 会自动生成（带 source map）：

```text
https://cdn.jsdelivr.net/npm/jquery@3.6.4/src/core.min.js
```

### 5. 省略文件路径取默认文件

```text
https://cdn.jsdelivr.net/npm/jquery@3.6
```

### 6. 目录列表

链接末尾加 `/` 可查看目录下所有文件：

```text
https://cdn.jsdelivr.net/npm/jquery/
```

## 三、GitHub 资源链接格式

引用 GitHub 仓库里的文件，基础格式：

```text
https://cdn.jsdelivr.net/gh/user/repo@version/file
```

### 1. 指定分支 / Release / Commit

```text
<!-- 默认分支（main 或 master） -->
https://cdn.jsdelivr.net/gh/用户名/仓库名/路径/文件.js

<!-- 指定分支 -->
https://cdn.jsdelivr.net/gh/用户名/仓库名@main/路径/文件.js

<!-- 指定 Release 版本号 -->
https://cdn.jsdelivr.net/gh/用户名/仓库名@v1.0.0/路径/文件.js
```

> 用版本号（Release / Commit）引用的好处：仓库后续改动不会影响这条链接，也能避开 CDN 缓存导致的更新不生效问题。

### 2. 与 GitHub 原始链接对照

GitHub 上一个文件的原始地址是：

```text
https://github.com/用户名/仓库名/blob/main/css/style.css
```

换成 jsDelivr 就是：

```text
https://cdn.jsdelivr.net/gh/用户名/仓库名@main/css/style.css
```

## 四、ESM 模块直连

现代浏览器里可以直接用 `esm.run` 加载 npm 上的 ES 模块，无需本地打包：

```js
import { Fireworks } from 'https://esm.run/fireworks-js';

let container = document.querySelector('.container');
let options = {
  gravity: 1.4,
  opacity: 0.4,
  autoresize: true,
  acceleration: 1.0
};
let fireworks = new Fireworks(container, options);
fireworks.start();
```

支持现代浏览器、Node.js 和 Deno；网络层自带 HTTP/3、minify、Brotli 压缩、缓存调优和依赖预加载。

## 五、常用进阶功能

| 功能 | 说明 |
| --- | --- |
| 多文件合并 | 多个 JS/CSS 文件可在一个请求里按需合并，减少请求数 |
| 按需压缩 | 自动生成 minified 版本，附 source map，方便开发调试 |
| 版本别名 | 用主版本 / 次版本范围自动跟随兼容更新 |
| 永久存储 | 文件首次拉取后存入 S3 永久存储，npm 挂了或包被删仍可访问 |
| 统计数据 | 官网可查看各项目、版本、文件的下载量与全网用量统计 |
| 开放 API | `data.jsdelivr.com` 提供包版本、标签、文件列表、入口文件、下载统计等接口 |

### 入口文件 API 示例

查询一个包的推荐入口文件：

```text
https://data.jsdelivr.com/v1/packages/npm/bootstrap@5.1.0/entrypoints
```

返回：

```json
{
  "entrypoints": {
    "js": { "file": "/dist/js/bootstrap.min.js", "guessed": false },
    "css": { "file": "/dist/css/bootstrap.min.css", "guessed": false }
  }
}
```

## 六、实际使用建议

1. **生产环境锁版本**：写成 `包名@精确版本/文件路径`，别省略版本，避免自动升级到不兼容版本。
2. **GitHub 资源用 Release 或 Commit**：分支会变动，缓存也可能滞后；发版后用 tag 引用最稳。
3. **留意国内访问情况**：jsDelivr 全球节点多，但在国内的连通性偶尔会波动；重要项目可以准备备用 CDN 或本地副本。
4. **大文件谨慎外链**：图片、视频等大体积资源更适合放自己的对象存储；jsDelivr 主要服务 JS/CSS/字体等前端库文件。
5. **排查 404**：先核对包名、版本、文件路径是否存在；目录列表链接末尾带 `/` 可以直接看到包里有哪些文件。

## 七、链接速查表

| 来源 | 格式 | 示例 |
| --- | --- | --- |
| npm 指定版本 | `/npm/包@版本/文件` | `cdn.jsdelivr.net/npm/jquery@3.6.4/dist/jquery.min.js` |
| npm 版本范围 | `/npm/包@版本范围/文件` | `cdn.jsdelivr.net/npm/jquery@3/dist/jquery.min.js` |
| GitHub | `/gh/用户/仓库@版本/文件` | `cdn.jsdelivr.net/gh/owner/repo@v1.0.0/css/style.css` |
| ESM 模块 | `esm.run/包名` | `esm.run/fireworks-js` |
| 目录列表 | 路径末尾加 `/` | `cdn.jsdelivr.net/npm/jquery/` |

## 小结

jsDelivr 把 npm 和 GitHub 上的开源前端资源统一成了一套好记的链接规则：`/npm/...` 调 npm 包，`/gh/...` 调 GitHub 仓库文件，`esm.run` 直接跑 ES 模块。做博客主题、页面 Demo、开源项目文档时，用它替代自己下载静态库，省事还能省源站带宽。记住一条原则：**线上用精确版本，版本范围只用于开发调试**。
