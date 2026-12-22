---
title: 自建 LogVar 弹幕 API：danmu_api 一键部署指南，多平台弹幕聚合与播放器对接
date: 2026-12-22 12:10:00
categories:
  - 开源工具
tags:
  - 弹幕
  - API
  - 自建服务
  - Vercel
  - Docker
  - 开源工具
---

用本地播放器或影视库追剧时，常常希望把弹幕也挂上，但各大平台弹幕分散、格式不一，一个个手动找很麻烦。开源项目 [danmu_api](https://github.com/huangxd-/danmu_api)（LogVar 弹幕 API 服务器）把这件事做成了一个**可自部署的弹幕聚合服务**：对外提供一套兼容弹弹 Play（dandanplay）规范的搜索、详情、弹幕获取接口，聚合爱优腾芒、B站、咪咕、人人、韩剧、巴哈姆特等多个平台的弹幕，输出 JSON / XML / ASS 等多种格式，支持 Vercel、Netlify、EdgeOne、Cloudflare、Hugging Face、Docker 等多种部署方式，没有 NAS 或小鸡也能一键部署。

## 一、项目是个什么东西

一句话：**一个基于 JavaScript 的弹幕 API 服务器，按剧名/集数检索并聚合多平台弹幕，再按播放器需要的格式返回。**

- 开源地址：<https://github.com/huangxd-/danmu_api>
- 语言：Node.js（要求 v18.0.0 及以上）
- 默认端口：`9321`，默认 `TOKEN=87654321`
- 部署形态：本地 Node 运行、Docker 容器、Serverless 一键部署（Vercel / Netlify / EdgeOne Makers / Cloudflare / HF Spaces）
- 接口规范：兼容弹弹 Play 的搜索、详情查询、弹幕获取接口，可直接对接支持该规范的播放器/影视库插件
- 弹幕输出：JSON、XML（B站标准 8 字段）、ASS 字幕，以及 dan-any 支持的多种导出格式
- 附加能力：收藏缓存、定时刷新、智能缓存、日志记录、本地弹幕文件上传、自定义弹幕源

> 项目仅用于个人学习交流，代码开源；请遵守各平台相关规则，注意版权与合规。

## 二、整体工作流程

```text
播放器 / 影视库发起请求（剧名 + 集数，或视频 URL）
  ↓ 1. 接口检索：按关键词搜索匹配作品，定位剧集与弹幕 ID
  ↓ 2. 多源聚合：按 SOURCE_ORDER 优先级查询各弹幕源，可配置源合并
  ↓ 3. 格式转换：按播放器要求输出 JSON / XML / ASS 等格式
  ↓ 4. 缓存命中：搜索结果、弹幕、永久收藏先查缓存，减少重复请求
返回弹幕数据（供播放器渲染或字幕轨使用）
```

## 三、核心接口一览

| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `/api/v2/search/anime?keyword=剧名` | GET | 按关键词搜索动漫/剧集 |
| `/api/v2/match` | POST | 自动匹配作品与集数，支持文件名解析、`@平台` 指定优先级、外语标题匹配 |
| `/api/v2/search/episodes` | GET | 搜索匹配剧集的分集信息 |
| `/api/v2/bangumi/:animeId` | GET | 获取指定作品详情 |
| `/api/v2/comment/:commentId?format=json` | GET | 按弹幕 ID 获取弹幕，`duration=true` 附带视频时长 |
| `/api/v2/comment?url=视频URL&format=json` | GET | 直接按视频 URL 获取弹幕（兼容第三方弹幕服务器格式） |
| `/api/logs` | GET | 查看最近日志（最多 500 行） |
| `/api/v2/favorite/list` | GET | 收藏列表（公开只读，无需 token） |
| `/api/v2/favorite/add` | POST | 收藏搜索结果整组缓存，适合长剧集 |

默认 `TOKEN=87654321` 时可不带 token 请求；自定义 `TOKEN` 后，接口路径需写成 `/{TOKEN}/api/v2/...`。

## 四、快速上手

### 1. 本地运行

前置条件：Node.js ≥ 18、npm（Docker 为可选项）。

```bash
# 克隆仓库
git clone https://github.com/huangxd-/danmu_api.git
cd danmu_api

# 安装依赖
npm install

# 可选：复制并修改配置
cp config/.env.example config/.env

# 启动服务
npm start
```

服务运行在 `http://{ip}:9321`，默认 token `87654321`。修改端口可设置环境变量 `DANMU_API_PORT`，例如 `DANMU_API_PORT=8080 npm start`。`config/.env` 修改后支持热更新，无需重启进程。

测试检索：

```text
http://127.0.0.1:9321/api/v2/search/anime?keyword=生万物
```

### 2. Docker 一键启动（推荐自建）

```bash
# 拉取镜像
docker pull logvar/danmu-api:latest

# 运行容器
docker run -d -p 9321:9321 --name danmu-api \
  -e TOKEN=87654321 \
  logvar/danmu-api:latest
```

需要加载完整配置时用 `--env-file .env`；要支持 `.env` 热更新，挂载 `config` 目录：

```bash
docker run -d -p 9321:9321 --name danmu-api \
  -v $(pwd)/config:/app/config \
  --env-file .env \
  logvar/danmu-api:latest
```

docker compose 方式更便于管理配置和缓存持久化，可在挂载目录下加上 `.cache` 卷保存缓存与收藏：

```yaml
services:
  danmu-api:
    image: logvar/danmu-api:latest
    ports:
      - "9321:9321"
    volumes:
      - ./config:/app/config
      - ./.cache:/app/.cache
    restart: unless-stopped
```

### 3. Serverless 一键部署

没有服务器时，可把仓库推到自己的 GitHub 仓库后，通过平台一键按钮部署：

- **Vercel（推荐）**：部署后在项目环境变量里添加 `TOKEN`；Functions Region 建议选新加坡/韩国/日本以提速。Vercel 在国内被墙，需配合代理或绑定自定义域名。
- **Netlify**：可一键部署，但免费额度用于 API 代理/弹幕转发有封号风险，不建议把长期服务押在 Netlify 上。
- **EdgeOne Makers**：部署时环境变量填写 `TOKEN`，加速区域建议选「全球可用区（不含中国大陆）」。
- **Cloudflare Workers**：添加 `TOKEN` 变量后部署；CF 可能被部分源风控、存在单次请求数量限制，弹幕可能后半段缺失，稳定性一般。
- **Hugging Face Spaces**：SDK 选 Docker，推送代码并在 Settings 里至少配置 `TOKEN`。

示例请求（替换为自己的域名）：

```text
https://{your_domain}/api/v2/search/anime?keyword=子夜归
```

## 五、常用环境变量

| 变量 | 说明 |
| --- | --- |
| `TOKEN` | 自定义用户 token，不填默认 `87654321` |
| `ADMIN_TOKEN` | 系统管理访问令牌；未配置时管理类接口一律返回 401 |
| `SOURCE_ORDER` | 弹幕源优先级，如 `douban,360,renren,hanjutv`；可加入 `custom`、`local` 自定义/本地源 |
| `MERGE_SOURCE_PAIRS` | 源合并配置，多源弹幕合并后一起返回 |
| `DANMU_OUTPUT_FORMAT` | 默认弹幕输出格式：`json` / `xml` / `ass` 等；查询参数 `?format=` 优先级最高 |
| `RATE_LIMIT_MAX_REQUESTS` | 单 IP 每分钟限流次数，默认 3，设为 0 不限流 |
| `SEARCH_CACHE_MINUTES` | 搜索结果缓存分钟数，默认 1，0 表示不缓存 |
| `COMMENT_CACHE_MINUTES` | 弹幕缓存分钟数，默认 5 |
| `BILIBILI_COOKIE` | B 站 cookie，填入后可抓完整弹幕并启用港澳台 App 接口 |
| `OTHER_SERVER` | 兜底第三方弹幕服务器，默认 `https://api.danmu.icu` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis，启用后收藏可跨冷启动持久化 |

> 配置优先级：系统环境变量 > `.env` 文件。Serverless 平台改环境变量后需重新部署才生效。

## 六、缓存与收藏

- **普通缓存**：搜索结果与弹幕保存在实例内存中，重启清空；可通过 `SEARCH_CACHE_MINUTES`、`COMMENT_CACHE_MINUTES` 调整时长。
- **永久收藏**：在调试界面手动匹配成功后点「收藏」，整组搜索结果进永久缓存，不受普通缓存 TTL 和 500 条上限影响；适合《火影忍者》《名侦探柯南》这类长剧集。
- **定时刷新**：Node/Docker 部署可对收藏设置每天/每周定时刷新，固定按北京时间执行；Serverless 平台不启动调度器，该功能置灰。
- **持久化**：Node/Docker 挂载 `.cache` 目录即可把缓存和收藏落盘；serverless 平台需配置 Redis 才能跨冷启动保留收藏。

## 七、注意事项

- 日志只存在内存中，服务器重启后清空；搜索与弹幕缓存默认也在内存，需要持久化请挂 `.cache` 或配 Redis。
- Cloudflare 可能被 B 站风控、有请求数量限制导致弹幕缺失；最稳定的方式仍是自己用 Docker 部署，其次推荐 Vercel。
- TMDB 源需要在 `SOURCE_ORDER` 加入 `tmdb`，并额外配置 `TMDB_API_KEY`；其链路较长（search → tmdbId → imdbId → doubanId），单次请求可能 5–10 秒。
- 自定义弹幕源需配置 `CUSTOM_SOURCE_API_URL`，并在 `SOURCE_ORDER` 中加入 `custom`。
- 本地弹幕文件可通过管理接口上传解析，最大 10MB；管理/上传删除接口受 `TOKEN` / `ADMIN_TOKEN` 权限控制。

## 小结

danmu_api 把「多平台弹幕检索 → 自动匹配剧集 → 格式转换 → 缓存与收藏」打包成了一套可自部署的 API 服务。对接支持弹弹 Play 规范的播放器或影视库时，填自己的服务地址就能拉到弹幕；没有服务器可以先用 Vercel 一键部署，追求稳定和数据持久化则用 Docker 自建并挂载缓存目录。适合需要在本地播放器、影视库中统一挂载弹幕的场景。
