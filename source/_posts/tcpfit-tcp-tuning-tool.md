---
title: 用 tcpfit 给 VPS 做 TCP 实测调优：不套固定参数，跑菜单就行
date: 2026-12-21 12:56:00
categories:
  - 运维教程
tags:
  - TCP
  - BBR
  - VPS
  - 网络优化
  - 开源工具
---

之前手动开 BBR、调缓冲区，参数都是网上抄的一套固定值。但每台机器的带宽、延迟、丢包情况都不一样，套同一个参数未必最优。最近看到开源项目 [tcpfit](https://github.com/Kylin010/tcpfit)，思路正好相反：**先在你这台机器上实测带宽和限速器拐点，再按实测结果推导缓冲区和整形值**，不靠经验拍脑袋。

## 一、tcpfit 是个什么工具

一句话概括：**一个按机器实测推导的 Linux TCP 调优脚本**，集成了 BBR 开启、缓冲区计算、队列整形、拐点扫描、快照回滚和配置存档。

- 开源地址：<https://github.com/Kylin010/tcpfit>
- 许可证：MIT
- 运行环境：Linux + systemd + iproute2（OpenVZ / LXC 上 `tc` 和 initcwnd 可能受限）
- 形式：Shell 脚本，跑一个菜单，也支持子命令远程调用

它和网上「一段 sysctl 抄到底」的脚本最大区别：

1. **不套用固定缓冲区参数**，根据实测 BDP（带宽时延积）推导 `tcp_rmem` / `tcp_wmem` 等。
2. **实测限速器拐点**，判断你这台 VPS 上游有没有被限速，再决定要不要做出向整形。
3. **改动前自动存快照**，可以逐项回滚，不会把系统调坏了没法退。

## 二、它能调哪些东西

| 类别 | 涉及参数 |
| --- | --- |
| 拥塞控制 | `tcp_congestion_control=bbr` + `default_qdisc=fq` |
| 缓冲区 | `tcp_rmem` / `tcp_wmem` / `rmem_max` / `wmem_max` / `tcp_mem` |
| 接收窗口 | `tcp_window_scaling` / `tcp_moderate_rcvbuf` / `tcp_adv_win_scale` |
| 队列 | `netdev_max_backlog` / `netdev_budget` / `somaxconn` 等 |
| 连接 | `tcp_tw_reuse` / `tcp_fin_timeout` / `ip_local_port_range` 等 |
| 慢启动 | `tcp_slow_start_after_idle=0` / `initcwnd 32` |
| 出向整形 | HTB 全局上限 + fq 叶子 pacing |

基础调优会写 30 个左右 sysctl 参数；缓冲区和整形值按本机实测得出，不是写死的常量。

## 三、安装与一键调优

### 1. 一键下载运行

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Kylin010/tcpfit/main/tcpfit.sh)
```

跑完会直接进入菜单，脚本安装到 `/usr/local/bin/tcpfit`，以后在终端敲 `tcpfit` 即可。

### 2. 菜单选项

```text
 1. 一键调优   Auto-tune (recommended)  ~10 min
 2. 基础调优   Base tuning only          ~1 min
 3. 拐点测试   Policer sweep             ~8 min
 4. 加 swap    Add swap (low-memory box)
 ────────────────────────────────────────────
 5. 查看状态   Status
 6. 端口验证   Verify port capability    ~1 min
 7. 回滚改动   Rollback all changes
 8. 检查更新   Check for updates
 9. 调优存档   Tuning archives
 u. 卸载 tcpfit
```

新手直接选 **1 一键调优**，约 10 分钟跑到底。

### 3. 一键调优会问什么

只问三个问题：**带宽、测速对端（近处 iperf3 服务器）、机器用途**，确认后不再打断。

带宽输入有四种方式：

| 输入 | 行为 |
| --- | --- |
| 数字 | 按该带宽推导缓冲区，再实测拐点 |
| 直接回车 | 现场实测带宽，再实测拐点（预计流量超 50 GB 会先询问） |
| `m` | 直接填限速值，跳过拐点扫描 |
| `0` | 不做出向整形 |

## 四、常用子命令

菜单需要终端，远程 SSH 执行建议用 `ssh -t <主机> tcpfit`；脚本或自动化场景用子命令：

```bash
tcpfit detect                                   # 机器画像
tcpfit probe --peer <近处 iperf3 服务器>          # 探测可用带宽
tcpfit tune --role proxy --bw 500               # 基础调优
tcpfit tune --role proxy --bw 500 --save 换机房前 # 调优并存档命名
tcpfit sweep --peer <近处 iperf3 服务器> --nominal 500  # 扫拐点，加 --yes 跳过流量确认
tcpfit shape --rate 510                          # 应用整形
tcpfit shape --off                               # 移除整形，保留基础调优
tcpfit harden --swap 2G                          # 加 swap
tcpfit verify --peer <近处 iperf3 服务器>         # 测速验证
tcpfit status                                    # 查看当前配置
tcpfit rollback                                  # 回滚全部改动
tcpfit update                                    # 检查更新
```

### 存档相关

```bash
tcpfit archive list                  # 列出存档
tcpfit archive save "晚间配置"        # 保存当前状态
tcpfit archive restore 0010          # 恢复第 10 份存档
tcpfit archive rename 0010 "备用配置" # 存档改名
tcpfit archive show 0010            # 查看某份存档内容
tcpfit archive delete 0010          # 删除指定存档
```

## 五、拐点扫描是怎么判断的

脚本先不限速跑一次，观察丢包和吞吐：

| 观察结果 | 动作 |
| --- | --- |
| 丢包低 | 没有限速器，不做整形 |
| 丢包高 | 上游有限速器，从实测吞吐往上扫找拐点 |
| 吞吐 > 10000 Mbit | 超出扫描上限，不扫（可用 `--cap` 调整） |

拐点在「不限速吞吐」的**上方**：一旦打穿限速器，吞吐反而会掉下来，所以是往上找。扫描前会按实测速率估算流量，超过 50 GB 或明显超出预估时先征求确认，默认不扫。

## 六、回滚与安全性

首次改动前会自动存快照到 `/var/lib/tcpfit/pre-tune.snapshot`，记录全部 33 项参数的原始值，0.5.7 起这份出厂状态固定为 `0000`，不可改名或单独删除。

```bash
tcpfit rollback                # 按快照逐项写回，不是恢复成默认值
tcpfit rollback --purge-swap   # 同时删掉 harden 建的 /swapfile
tcpfit shape --off             # 只去掉整形，保留基础调优
```

改动只落在下列文件，**不会去改 `/etc/sysctl.conf`**：

```text
/etc/sysctl.d/99-tcpfit.conf
/etc/systemd/system/tcpfit-qdisc.service
/usr/local/sbin/tcpfit-qdisc.sh
/etc/modules-load.d/tcpfit-bbr.conf
/var/lib/tcpfit/
```

> 注意：`harden --swap` 会创建 `/swapfile` 并写入 `/etc/fstab`，`rollback` 默认不动它，避免删掉正在用的 swap 导致机器 OOM；要一并撤销需显式加 `--purge-swap`。

## 七、PPPoE 拨号线路支持

家宽 PPPoE、以及默认路由是 `default dev ppp0 scope link` 这种点对点线路，0.5.8 起支持。这类机器每次重拨都是新网卡，qdisc 和路由窗口会跟着消失，所以脚本会往 `/etc/ppp/ip-up.d/50-tcpfit` 放一个钩子，拨通后自动把整形和 initcwnd 恢复回来。钩子只对调优时那块网卡生效，不影响其他 ppp 链路。

## 八、已知限制（先看再跑）

- 瓶颈在国际链路而非端口时，整形不会带来提升，但输出看起来一切正常。
- 扫满区间仍没找到拐点就不会整形，结果页会说明原因；已知限速值可直接用 `m` 手动指定。
- 需要 Linux + systemd + iproute2；OpenVZ / LXC 上 `tc` 和 initcwnd 可能受限。
- `sweep` 需要一台近处的 iperf3 对端。
- 多机编排功能尚未在真实环境验证，暂不建议生产使用。

## 九、上手建议

1. 先跑 `tcpfit detect` 看机器画像，再跑 `tcpfit status` 确认当前参数。
2. 第一次用选菜单 **1 一键调优**，测速对端填一台离你近的 iperf3 服务器。
3. 调完用 `tcpfit verify` 对比调优前后吞吐；不满意直接 `tcpfit rollback` 退回快照。
4. 换机房、换配置前先 `tcpfit archive save` 存一份，方便随时切回。

## 小结

tcpfit 把「开 BBR + 调缓冲区 + 整形 + 拐点测试 + 快照回滚」打包成了一个菜单脚本，核心卖点是**按本机实测推导参数，而不是复制网上固定数值**。对 VPS 转发、代理、小内存机器，想省心又不想手动算 BDP，跑一遍实测调优再按快照回滚，成本很低、风险可控。
