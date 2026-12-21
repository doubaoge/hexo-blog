---
title: 一键重装系统：nori.sh 给 VPS 装最小化 Debian 13 / Alpine 教程
date: 2026-12-21 13:50:00
categories:
  - 运维教程
tags:
  - VPS
  - Debian
  - Alpine
  - 重装系统
  - Shell 脚本
---

新买 VPS 想换系统、或者系统用乱了想恢复干净环境时，很多人第一反应是去商家面板找「重装系统」。但有些小厂面板选项少、镜像旧，这时候可以用脚本在现有系统里直接重装。开源项目 [nori](https://github.com/tabe-hodai/nori) 就是一个极简的一键重装脚本：一条命令把机器装成干净的 Debian 13（trixie）或 Alpine，全程不用进救援控制台。

## 一、项目是个什么

- 仓库：<https://github.com/tabe-hodai/nori>
- 协议：GPL-3.0
- 形态：单个 Shell 脚本 `nori.sh`，无额外安装包
- 默认目标：最小化 Debian 13 (trixie)；加 `--alpine` 可改装最新稳定版 Alpine

官方实测数据（1 vCPU / 1 GB 内存的 VPS）：

| 指标 | Debian 13 | Alpine |
| --- | --- | --- |
| 命令执行到 SSH 可连 | 约 47 秒 | 约 13 秒 |
| 磁盘占用 | 约 269 MB | 约 124 MB |
| 新系统启动 | 5 秒以内 | 同套工具链 |

## 二、它是怎么做到不用控制台的

普通重装要进救援模式、挂镜像、手动分区；nori 的思路是：

1. 先把机器切到**内存里的救援系统（RAM 运行）**；
2. 在救援系统里完成分区、格式化、`debootstrap` 安装；
3. 装完通过 **kexec** 直接启动新系统，不需要重启进 BIOS / UEFI 控制台。

所以整个过程在 SSH 里就能完成，SSH 登录名和主机密钥保持不变，装完几秒后重新连上去即可。

## 三、环境要求

- 宿主机：Debian 9+、Alpine 3.6+、Ubuntu 22.04+，或任意 rescue / live 系统；
- 架构：x86_64（amd64）或 arm64（aarch64）；
- 网络：默认静态 IPv4/IPv6，也可切 DHCP；UEFI(GPT) 或 BIOS(MBR) 自动识别；arm64 需要 UEFI。

## 四、快速上手

### 1. 一键安装 Debian 13

```bash
curl -LO cdn.jsdelivr.net/gh/tabe-hodai/nori/nori.sh && sh nori.sh
```

如果既没给 SSH 公钥也没给密码，脚本会交互式询问两者；至少要提供公钥或密码之一。

### 2. 安装 Alpine

```bash
sh nori.sh --alpine
```

Alpine 装最新稳定版，配最新内核和同一套工具，约 13 秒可重新 SSH，磁盘约 124 MB。

### 3. 常用参数

| 参数 | 作用 |
| --- | --- |
| `--alpine` | 改装 Alpine，而非 Debian |
| `--ssh-key KEY` | 指定 SSH 公钥（如 `ssh-ed25519 AAAA...`） |
| `--password PASS` | 指定登录密码（脚本只存 SHA-512 哈希） |
| `--ssh-port PORT` | SSH 端口，默认沿用当前端口 |
| `--ifname NAME` | 指定网卡名，如 `eth0`，默认自动识别 |
| `--net dhcp\|static` | 网络模式，默认 static（静态） |
| `--tz ZONE` | 时区，默认按 IP 归属地，否则 UTC |
| `--cn` | 使用国内镜像（阿里云 Debian / Alpine 源） |

其他可选：`--btrfs`（Btrfs 文件系统）、`--sid`（用 sid 内核）、`--zram SIZE` / `--zswap [SIZE]`（压缩交换）。

### 4. 带参数的示例

```bash
# 指定公钥、密码、端口、国内镜像
sh nori.sh --ssh-key "ssh-ed25519 AAAA..." --password "YourPass123" --ssh-port 2222 --cn

# 静态网络 + 指定时区
sh nori.sh --net static --tz Asia/Shanghai
```

## 五、安装后自带什么

### 系统基础配置

- 静态 IPv4/IPv6 网络（systemd-networkd 管理），或 DHCP；
- BBR + FQ 拥塞控制；
- NTP 时间同步；
- `C.UTF-8` 本地化。

### 预装常用工具

```text
nano、vim、curl、wget、zip、unzip、jq、bc、tmux、mtr、nc、tree、patch、
whois、tcpdump、iperf3、rg、sqlite3、xxd、column、uuidgen、inotifywait、dmidecode
```

日常运维排查常用的网络、压缩、文本处理工具基本都在，装完不用再补一大包。

## 六、安装过程怎么观察

nori 把机器切入内存救援系统后，重新 SSH 连上去，可以看实时日志：

```bash
tail -f /var/log/nori.log
```

登录信息和主机密钥保持不变，不需要重新记密钥指纹。

## 七、工作流程拆解

对照脚本大致流程，便于理解出问题时卡在哪一步：

```text
1. 解析参数，校验端口 / 网卡名 / 时区 / 容量
2. 识别架构（amd64 / arm64）、UEFI 还是 BIOS
3. 准备宿主机依赖（debootstrap、parted、e2fsprogs、zstd 等）
4. 自动探测系统盘与默认网卡、IPv4/IPv6 地址和网关
5. 分区 + 格式化（UEFI 分 ESP + 根分区；BIOS 单根分区）
6. debootstrap 安装系统，写入网络、时区、BBR、工具包
7. 切入救援系统（--resume 阶段），kexec 启动新系统
```

## 八、注意事项

1. **重装会清空系统盘数据**：脚本会 `wipefs` 清盘并重建分区，操作前务必备份重要数据。
2. **密码只存哈希**：`--password` 经 SHA-512 crypt 后保存，明文不落盘；推荐优先用 `--ssh-key`。
3. **国内网络加 `--cn`**：默认源 `deb.debian.org`、`dl-cdn.alpinelinux.org` 在国内可能不稳，加 `--cn` 走阿里云镜像。
4. **磁盘自动探测**：脚本按根分区所在盘识别，兜底找 `vda / sda / nvme0n1 / xvda`；多盘机器建议确认只挂了目标盘，避免误清。
5. **Alpine 不支持部分高级选项**：`--btrfs`、`--sid`、`--zram`、`--zswap` 仅 Debian 可用。
6. **架构限制**：只支持 x86_64 和 arm64；arm64 必须 UEFI。

## 小结

nori 适合想快速得到一个干净、精简、带常用运维工具的 Debian 13 或 Alpine 环境：一条命令进内存救援系统，kexec 直起新系统，47 秒内重新 SSH。对比面板重装，它镜像新、体积小、参数可控；代价是重装会清盘，操作前一定要备份并确认好磁盘和网络参数。
