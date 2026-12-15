# 部署指南

简体中文 | [English](en/deployment.md) · [文档目录](README.md)

当你需要用脚本调 HTTP 接口、跑 Docker，或者从另一台机器远程访问浏览器 Cookie 时，可以部署 CookieTap 服务端。启动后，在扩展 **设置** 中切到 **HTTP / 远程服务**，填上服务地址和 `TAP_TOKEN` 即可。

> [!TIP]
> 如果 AI Agent 和浏览器在同一台电脑上，直接使用 [本地 MCP](mcp.md) 更简单。

---

## 方式一：预编译二进制（推荐）

从 [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases) 下载对应平台的 `cookietap` 单文件程序，生成接入密码 `TAP_TOKEN` 并启动：

```sh
./cookietap token
TAP_TOKEN='替换为生成的接入密码' ./cookietap --port 8787
```

直接启动时，审计日志默认保存在内存中（保留最近 2000 条）。如需落盘到 SQLite，加上 `--audit-db` 或设置 `TAP_AUDIT_DB`（父目录须已存在且可写）。

### 常用配置项

以下选项均支持环境变量和同名启动参数（`--listen`、`--port` / `-p`、`--allowed-hosts`、`--audit-db`、`--grace-window`、`--pull-timeout`）：

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `TAP_TOKEN` | 必填 | 扩展连接服务端的共享密码（注意与访问密钥不同） |
| `TAP_LISTEN` | `127.0.0.1:8787` | 监听地址与端口 |
| `TAP_ALLOWED_HOSTS` | 留空 | 允许的 Host（逗号分隔，不含端口；`*` 为不限制）。留空且监听本机时只允许 `localhost` / `127.0.0.1` / `::1` |
| `TAP_AUDIT_DB` | 留空 | SQLite 日志文件路径；留空则只存内存（最多 2000 条） |
| `TAP_GRACE_WINDOW` | `3s` | 浏览器断线后的重连宽限期（`0`–`1m`） |
| `TAP_PULL_TIMEOUT` | `5s` | 等待扩展响应的超时时间（`> 0` 且 `≤ 1m`） |
| `TAP_HEALTH_ADDRESS` | `127.0.0.1:8787` | `cookietap healthcheck` 探测的地址 |

---

## 方式二：Docker / Compose

每次发版会自动推送镜像到 `ghcr.io/mokeyjay/cookietap`（正式版带 `latest` 和版本号标签，预发布版带版本号标签）。也可以用仓库自带的 `Dockerfile` 和 `compose.yml` 启动：

```sh
docker build -t cookietap:local .
docker run --rm cookietap:local token
cp .env.example .env
```

把生成的密码填进 `.env` 的 `TAP_TOKEN`，再启动：

```sh
docker compose up -d
docker compose logs -f
```

**容器配置要点：**

- 默认仅暴露 `127.0.0.1:8787`，以非 root（UID/GID 65532）和只读根文件系统运行
- 审计日志保存在 `audit` 命名卷的 `/data/audit.db`；普通 `docker compose down` 保留数据，`down -v` 会清空
- 更换宿主机端口时修改端口映射左侧（如 `127.0.0.1:8788:8787`）；更换容器内监听端口时同步更新 `TAP_HEALTH_ADDRESS`

> [!TIP]
> 备份 SQLite 日志库前请先停掉服务，或使用 SQLite 的在线备份命令，不要在写入期间直接复制主库文件。

---

## 远程访问与反向代理

跨机器访问时，建议服务端继续监听 `127.0.0.1:8787`，由 Nginx / Caddy 等反向代理提供 HTTPS / WSS，扩展里填外部的 `https://...` 根地址即可。

反代必须转发这三条路径：

| 路径 | 转发要点 |
| --- | --- |
| `/healthz` | 无需认证的健康检查，漏配会导致扩展连不上 |
| `/ws/client` | 必须支持 WebSocket Upgrade，且空闲超时大于 20 秒（心跳间隔） |
| `/api/v1/` | 保留 `Authorization` 请求头，关闭缓存，不要在代理日志里记录请求/响应正文 |

> [!WARNING]
> **反代遇到 `403 HOST_DENIED`？**
> 服务端会校验 `Host` 请求头以防 DNS 重绑定。如果反代（如 Caddy）会原样转发外部域名，务必将其加入 `TAP_ALLOWED_HOSTS`（例如 `TAP_ALLOWED_HOSTS=tap.example.com`），Compose 部署则在 `.env` 中设置同名变量。

其他安全提醒：

- 不要在反代里移除 `Origin` 请求头，否则会绕过「拒绝网页直接调用」的保护
- 审计日志记录的是直连服务端的 TCP IP，不会自动信任 `X-Forwarded-For`；如需排查原始客户端 IP 可结合反代日志

---

## 轮换 `TAP_TOKEN`

需要更换接入密码时，浏览器里的策略、访问密钥和 SQLite 历史日志都不受影响：

1. 运行 `./cookietap token`（Docker 用 `docker run --rm ... token`）生成新密码（该命令只输出候选值，不修改运行中的进程）
2. 更新环境变量或 `.env` 中的 `TAP_TOKEN` 并重启服务（Compose 用 `docker compose up -d --force-recreate`）
3. 在各浏览器扩展的 **设置** 里更新 `TAP_TOKEN` 并重新连接

> [!NOTE]
> 服务重启后会清空已有连接，扩展重新注册完成前，API 可能会短暂返回 `401 INVALID_KEY`。

> 想自行从源码编译服务端或用 `./start.sh` 启动？查看 [从源码构建](build-from-source.md)。
