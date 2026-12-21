---
title: 云主机开启 BBR 网络加速教程
date: 2026-12-21 12:35:00
categories:
  - 运维教程
tags:
  - BBR
  - Linux
  - 网络优化
  - VPS
---

BBR（Bottleneck Bandwidth and Round-trip propagation time）是 Google 开发的 TCP 拥塞控制算法。和传统基于丢包来判断拥塞的 CUBIC / Reno 不同，BBR 会持续估算链路的瓶颈带宽和最小往返时延，按 pacing（平滑打节奏）的方式发包，在高延迟、有轻微丢包的链路上仍能保持较高吞吐，并降低排队延迟。

对于跨境 VPS、下载慢、网页打开卡顿的云主机，开启 BBR 通常能明显改善网络表现。

## 一、前置条件

- Linux 内核版本 **4.9 及以上**（主流云厂商 Ubuntu 18.04+、Debian 10+、CentOS 8+ 一般都满足）
- 拥有 root 或 sudo 权限

先查看内核版本：

```bash
uname -r
```

输出形如 `5.15.0-91-generic`，主版本 ≥ 4.9 即可。如果内核低于 4.9，需要先升级内核再继续。

## 二、查看当前拥塞控制算法

系统默认一般使用 `cubic`：

```bash
# 查看系统支持的拥塞控制算法
sysctl net.ipv4.tcp_available_congestion_control

# 查看当前正在使用的算法
sysctl net.ipv4.tcp_congestion_control
```

未开启 BBR 时，输出通常是：

```text
net.ipv4.tcp_available_congestion_control = reno cubic
net.ipv4.tcp_congestion_control = cubic
```

## 三、加载 BBR 内核模块

先手动加载 `tcp_bbr` 模块，并写入开机自加载配置，避免重启后失效：

```bash
# 立即加载模块
sudo modprobe tcp_bbr

# 写入开机自动加载
echo "tcp_bbr" | sudo tee /etc/modules-load.d/bbr.conf
```

## 四、写入 sysctl 配置

推荐使用 `/etc/sysctl.d/` 下的独立配置文件，便于管理和持久化：

```bash
cat <<'EOF' | sudo tee /etc/sysctl.d/99-bbr.conf
# BBR 拥塞控制需要 fq 队列调度器配合
net.core.default_qdisc = fq
net.ipv4.tcp_congestion_control = bbr
EOF
```

> 也可以直接把这两行追加到 `/etc/sysctl.conf` 末尾，效果相同。

使配置立即生效：

```bash
sudo sysctl --system
# 或
sudo sysctl -p
```

## 五、验证是否生效

依次执行下面三条命令确认：

```bash
# 拥塞控制算法应为 bbr
sysctl net.ipv4.tcp_congestion_control

# 默认队列调度器应为 fq
sysctl net.core.default_qdisc

# 内核模块已加载
lsmod | grep tcp_bbr
```

正常输出：

```text
net.ipv4.tcp_congestion_control = bbr
net.core.default_qdisc = fq
tcp_bbr  24576  0
```

如果当前算法已经是 `bbr`，说明开启成功。还可以用 `ss -tin` 查看活动连接上的拥塞控制状态。

## 六、可选：配套 TCP 缓冲区优化

在带宽较高、链路延迟较大的场景下，配合下面的缓冲区调优可以进一步发挥 BBR 效果。把参数追加到 `/etc/sysctl.d/99-bbr.conf` 后重新 `sysctl --system` 即可：

```ini
# 文件句柄上限
fs.file-max = 51200

# 套接字缓冲区（单位：字节，64M）
net.core.rmem_max = 67108864
net.core.wmem_max = 67108864
net.core.rmem_default = 65535
net.core.wmem_default = 65535
net.core.netdev_max_backlog = 65535
net.core.somaxconn = 4096

# TCP 连接保持与回收
net.ipv4.tcp_tw_reuse = 1
net.ipv4.tcp_fin_timeout = 30
net.ipv4.tcp_keepalive_time = 1200
net.ipv4.tcp_max_syn_backlog = 8192
net.ipv4.tcp_max_tw_buckets = 5000
net.ipv4.tcp_rmem = 4096 65536 67108864
net.ipv4.tcp_wmem = 4096 65536 67108864
net.ipv4.tcp_mtu_probing = 1
```

## 七、常见问题

**1. 开启后 `tcp_available_congestion_control` 里仍然看不到 bbr？**

先确认内核 ≥ 4.9，再执行 `sudo modprobe tcp_bbr` 加载模块；如果模块加载报错，说明内核缺少 BBR 支持，需要升级内核。

**2. 重启服务器后 BBR 失效？**

检查 `/etc/modules-load.d/bbr.conf` 是否存在 `tcp_bbr`，以及 `/etc/sysctl.d/99-bbr.conf` 中的两个参数是否被其他配置覆盖。

**3. 开启后速度没有明显变化？**

BBR 主要优化 TCP 拥塞控制，瓶颈如果出现在带宽限制、线路质量、服务端处理能力上，效果会有限。建议在开启前后分别用下载测速、`mtr` / `ping` 对比延迟和丢包情况。

**4. 容器化环境注意**

Docker / 容器内共享宿主机内核，BBR 一般需要在宿主机上开启；容器内修改 sysctl 通常不生效。

## 小结

开启 BBR 的核心只有两步：加载 `tcp_bbr` 模块，再把 `qdisc` 设为 `fq`、拥塞控制算法设为 `bbr`。整个过程无需重启，配置写入 sysctl 后即可持久化。对跨境、高延迟、轻微丢包的云主机，这是成本最低、收益明显的网络优化手段之一。
