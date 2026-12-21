---
title: 小白也能看懂的自建 CDN 教程
date: 2026-12-21 12:40:00
categories:
  - 运维教程
tags:
  - CDN
  - Nginx
  - 自建
  - VPS
  - 静态资源
---

## 先说人话：CDN 到底是个啥？

你可以把 CDN 理解成**离用户更近的「缓存分店」**。

- **源站**：你自己的服务器，东西原件都在这。
- **CDN 节点（边缘节点）**：放在各地的小服务器，帮你把图片、CSS、JS 这些静态文件存一份。
- 用户访问时，先到最近的 CDN 节点拿文件；节点上有缓存就直接发，没有才回源站取一份存下来。

一句话：**让用户就近拿文件，少跑远路，图片网页加载更快，还能给源站减负省带宽。**

## 架构示意图

下面这张图看清三者关系：用户先问 CDN 节点，节点有缓存就直接发；没有才回源站取一份存下。

```text
                         ┌─────────────────────────────┐
                         │          用户（浏览器）        │
                         └──────────────┬──────────────┘
                                        │ 请求静态资源（图片/CSS/JS）
                                        ▼
                         ┌─────────────────────────────┐
                         │      CDN 边缘节点（Nginx）     │
                         │  缓存目录：/var/cache/nginx/cdn │
                         │  ┌───────────────────────┐  │
                         │  │ 有缓存？ → 直接返回 HIT │  │
                         │  └───────────────────────┘  │
                         └──────────────┬──────────────┘
                                        │ 未命中 MISS，才回源站拉取
                                        ▼
                         ┌─────────────────────────────┐
                         │          源站服务器           │
                         │  存放原始文件 / 网站程序        │
                         └─────────────────────────────┘
```

多节点时，就是在不同地区各放一个上面的「CDN 边缘节点」，用户被调度到最近的那一台。

## 你需要准备什么

- 一台（或多台）VPS / 云主机，装好 Linux（Ubuntu / Debian 为例）
- 一个域名，比如 `yourdomain.com`
- 会用 SSH 连上服务器，会复制粘贴命令就行

> 最小可行版本：一台机器就能先把「缓存反代」跑起来；想要真正多地加速，再在不同地区多加几台节点，配置完全复制过去即可。

## 整体思路（三步）

1. 在 CDN 节点上装 Nginx，把它当成「反向代理 + 缓存」。
2. 配置好缓存目录，告诉 Nginx：哪些文件缓存、存多久。
3. 把域名（如 `cdn.yourdomain.com`）解析到这台节点，网页里的静态资源改成走这个域名。

## 第一步：在节点上安装 Nginx

SSH 登录 CDN 节点服务器，执行：

```bash
sudo apt update
sudo apt install -y nginx
sudo systemctl enable --now nginx
```

装好后浏览器访问节点 IP，能看到 Nginx 欢迎页，就说明成功了。

## 第二步：配置缓存目录

新建缓存目录，并给 Nginx 读写权限：

```bash
sudo mkdir -p /var/cache/nginx/cdn
sudo chown -R www-data:www-data /var/cache/nginx/cdn
```

## 第三步：写 Nginx 缓存反代配置

编辑站点配置文件：

```bash
sudo nano /etc/nginx/sites-available/cdn
```

把下面内容整段贴进去，**把两处 `origin.yourdomain.com` 换成你自己的源站域名（或源站 IP）**：

```nginx
# 缓存区定义：放在 http 块里，这里直接写在站点配置也可被读取
proxy_cache_path /var/cache/nginx/cdn
  levels=1:2
  keys_zone=cdn_cache:100m
  max_size=1g
  inactive=7d
  use_temp_path=off;

server {
    listen 80;
    server_name cdn.yourdomain.com;   # 换成你的 CDN 域名

    location / {
        # 反向代理到源站
        proxy_pass http://origin.yourdomain.com;
        proxy_set_header Host origin.yourdomain.com;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_http_version 1.1;

        # 开启缓存
        proxy_cache cdn_cache;
        # 200 / 301 / 302 缓存 24 小时
        proxy_cache_valid 200 301 302 24h;
        # 404 缓存 1 分钟，避免源站被反复打
        proxy_cache_valid 404 1m;
        # 源站出错时，尽量用旧缓存兜底
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
        # 同一文件没人抢着回源，防止缓存击穿
        proxy_cache_lock on;
        proxy_cache_lock_timeout 5s;

        # 缓存命中标记（响应头里能看到）
        add_header X-Cache-Status $upstream_cache_status;
    }
}
```

保存退出（nano 快捷键：`Ctrl+O` 回车保存，`Ctrl+X` 退出）。

启用站点并校验配置：

```bash
sudo ln -s /etc/nginx/sites-available/cdn /etc/nginx/sites-enabled/cdn
sudo nginx -t
```

看到 `test is successful` 就重载生效：

```bash
sudo systemctl reload nginx
```

## 第四步：解析域名

到你的域名 DNS 控制台，加一条 **A 记录**：

- 主机记录：`cdn`
- 记录类型：`A`
- 记录值：CDN 节点的 IP

等解析生效后，访问 `http://cdn.yourdomain.com/图片路径` 就能通过节点拿到源站文件。

## 第五步：验证缓存到底生效没

浏览器打开一个静态文件地址，按 F12 → Network（网络）→ 点开这个请求，看响应头里的 `X-Cache-Status`：

- **HIT**：缓存命中，直接从节点发的，没回源站。
- **MISS**：没缓存，刚从源站拉回来并存下。
- **EXPIRED / STALE**：缓存过期或用旧缓存兜底。

同一个文件刷新第二次，看到 `HIT` 就说明缓存成功了。

## 网页里怎么用上 CDN？

把文章 / 模板里静态资源的地址，从源站域名改成 CDN 域名即可。例如：

```html
<!-- 原来走源站 -->
<img src="https://www.yourdomain.com/upload/a.jpg">

<!-- 改成走 CDN 节点 -->
<img src="https://cdn.yourdomain.com/upload/a.jpg">
```

图片、CSS、JS、字体这类**不会经常变的文件**最适合走 CDN；HTML 页面一般不建议长时间缓存，不然用户看不到更新。

## 想做多节点？照着复制就行

真正的 CDN 是多地放节点：

1. 在不同地区再租几台 VPS（华东、华南、海外等）。
2. 把上面的 Nginx 配置**原样复制**到每台节点，分别绑定 `cdn1`、`cdn2` 这类子域名。
3. DNS 用智能解析 / 负载均衡，把用户调度到最近的节点。
4. 每个节点独立缓存自己那一份，互不影响。

新增节点只装 Nginx、贴配置、解析域名，没有额外复杂度。

## 进阶：精细化缓存策略

### 按文件后缀区分缓存时长

不是所有文件都该缓存 24 小时。常见做法：图片 / 字体缓存久一点，HTML 和接口不缓存。在站点 `server` 块里按后缀拆分 `location`：

```nginx
server {
    listen 80;
    server_name cdn.yourdomain.com;

    # 静态资源：缓存 7 天
    location ~* \.(jpg|jpeg|png|gif|webp|svg|woff2?|ttf|eot)$ {
        proxy_cache cdn_cache;
        proxy_cache_valid 200 7d;
        proxy_pass http://origin.yourdomain.com;
        proxy_set_header Host origin.yourdomain.com;
    }

    # CSS / JS：缓存 1 天，更新较频繁
    location ~* \.(css|js)$ {
        proxy_cache cdn_cache;
        proxy_cache_valid 200 1d;
        proxy_pass http://origin.yourdomain.com;
        proxy_set_header Host origin.yourdomain.com;
    }

    # HTML 页面、动态接口：不缓存，永远回源
    location / {
        proxy_no_cache 1;
        proxy_cache_bypass 1;
        proxy_pass http://origin.yourdomain.com;
        proxy_set_header Host origin.yourdomain.com;
    }
}
```

### 主动刷新缓存

更新静态资源后想立刻生效，有三种方式：

**1. 清空整台节点缓存（最粗暴，直接有效）**

```bash
sudo rm -rf /var/cache/nginx/cdn/*
sudo systemctl reload nginx
```

**2. 只删某一类目录的缓存**

缓存目录按 `levels=1:2` 分层存放，直接定位文件较麻烦；小站点建议整目录清空，简单可靠。

**3. 用版本号避免刷新缓存**

换图、改 JS 时在文件名后加版本参数，浏览器和节点都会当成新文件：

```html
<img src="https://cdn.yourdomain.com/upload/a.jpg?v=20261221">
<link rel="stylesheet" href="https://cdn.yourdomain.com/style.css?v=2">
```

这样不用清缓存，旧文件留在节点也不影响新文件访问。

### 缓存相关常用参数速查

| 参数 | 作用 |
| --- | --- |
| `proxy_cache` | 启用哪个缓存区 |
| `proxy_cache_valid` | 不同状态码缓存多久 |
| `proxy_cache_key` | 缓存键，默认按域名 + 路径 |
| `proxy_cache_lock on` | 防止同一文件并发回源（缓存击穿） |
| `proxy_cache_use_stale` | 源站异常时用旧缓存兜底 |
| `proxy_no_cache` / `proxy_cache_bypass` | 不写缓存 / 不走缓存 |

## 几个新人常踩的坑

**1. 改了源站图片，节点上还是旧图？**

缓存有有效期（上面设的 24 小时）。换图建议改文件名（如 `a-v2.jpg`），或者去节点清一下缓存目录：

```bash
sudo rm -rf /var/cache/nginx/cdn/*
sudo systemctl reload nginx
```

**2. 页面样式 / 接口被缓存了，更新不出来？**

只缓存静态文件，不要把动态接口、HTML 页面缓存太久。可以在 Nginx 里按后缀单独控制：

```nginx
location ~* \.(jpg|jpeg|png|gif|webp|css|js|woff2?|svg)$ {
    proxy_cache cdn_cache;
    proxy_cache_valid 200 24h;
    proxy_pass http://origin.yourdomain.com;
}
```

**3. HTTPS 怎么配？**

节点域名也建议上 HTTPS，用 certbot 申请证书：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d cdn.yourdomain.com
```

申请后 Nginx 会自动加上 443 配置，页面里资源就改成 `https://cdn.yourdomain.com/...`。

**4. 节点和源站之间不通？**

检查源站防火墙 / 安全组有没有放行节点 IP，`proxy_pass` 里的域名或 IP 能不能在节点上 `curl` 通。

## 小结

自建 CDN 说白了就是：**一台装了 Nginx 的反代缓存机器，把静态文件从源站拉过来存着，就近发给用户**。核心配置就两块——缓存目录 `proxy_cache_path`，以及站点里开启 `proxy_cache`。先单机跑通缓存命中（HIT），再按需加节点、配 HTTPS，门槛并不高。
