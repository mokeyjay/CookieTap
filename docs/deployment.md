# 部署指南

简体中文 | [English](en/deployment.md) · [文档目录](README.md)

本文用于运行 HTTP 网关、Docker 或远程服务。扩展中选择「HTTP / 远程服务」，填写服务地址和 `TAP_TOKEN`。Agent 与浏览器在同一台电脑上时，推荐[本地 MCP](mcp.md)，由 Agent 自动管理服务。

## 🚀 用脚本启动

需要 Go；脚本自动编译单文件，默认监听 `127.0.0.1:8787`：

```sh
./start.sh
./start.sh --port 8788
```

更换端口后，同步修改扩展中的服务地址。也支持 `./start.sh 8788`、`--port=8788` 和 `-p 8788`；端口范围为 1–65535，只覆盖 `--listen` 的端口，保留主机地址。

脚本首次生成接入密码，之后复用。默认文件如下，可用 `COOKIETAP_DATA_DIR` 更换目录：

| 文件 | 用途 |
| --- | --- |
| `.local/tap-token` | 接入密码，文件权限 600 |
| `.local/cookietap` | 服务端程序 |
| `.local/audit.db` | SQLite 审计记录 |

按 Ctrl+C 停止服务。端口占用时，用 `lsof -nP -iTCP:8787 -sTCP:LISTEN` 查找占用进程；脚本只在监听成功后显示已启动，不会终止其他进程。

## 直接运行二进制

```sh
make build
./dist/cookietap token
TAP_TOKEN='替换为生成的接入密码' ./dist/cookietap --port 8787
```

只构建服务端可运行 `CGO_ENABLED=0 go build -o cookietap ./cmd/cookietap`，无需 Node.js；程序运行时也不需要版本文件。`make build` 会额外生成 macOS ARM64、Linux AMD64 / ARM64、Windows AMD64 程序和扩展 ZIP。

直接运行二进制时，审计默认保存在内存中。使用 SQLite 时，父目录须已存在且可写。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| TAP_TOKEN | 必填 | 所有扩展共用的接入密码，与访问密钥不同 |
| TAP_LISTEN | 127.0.0.1:8787 | HTTP / WS 监听地址 |
| TAP_ALLOWED_HOSTS | 留空 | 允许的 Host，逗号分隔、不含端口；`*` 表示不限制。留空时回环监听只接受 localhost / 127.0.0.1 / ::1，其他监听地址不限制 |
| TAP_AUDIT_DB | 留空 | SQLite 路径；空值为最近 2000 条内存审计 |
| TAP_GRACE_WINDOW | 3s | 从断线时刻起算的闪断窗口 |
| TAP_PULL_TIMEOUT | 5s | 扩展响应超时，也用于写入 |
| TAP_HEALTH_ADDRESS | 127.0.0.1:8787 | healthcheck 命令探测地址 |

CLI 支持 `--listen`、`--port` / `-p`、`--allowed-hosts`、`--audit-db`、`--grace-window`、`--pull-timeout`。闪断窗口允许 0–1 分钟；超时大于 0 且不超过 1 分钟。`COOKIETAP_DATA_DIR` 仅属于启动脚本；脚本的 TAP_TOKEN 环境变量优先于密码文件。

## 🐳 Docker / Compose

```sh
docker build -t cookietap:local .
docker run --rm cookietap:local token
cp .env.example .env
```

将生成值填入 `.env` 的 TAP_TOKEN，再执行 `docker compose up -d`。用 `docker compose logs -f` 查看状态。

`compose.yml` 默认发布 `127.0.0.1:8787`，镜像为 scratch 单文件，以 UID/GID 65532 运行，根文件系统只读，审计写入 `audit` 命名卷 `/data/audit.db`。更换宿主端口时修改映射左侧，例如 `127.0.0.1:8788:8787`，扩展使用宿主端口。

发布标签触发 CI 后，镜像会推送到 `ghcr.io/mokeyjay/cookietap`。正式版带 `latest` 和版本号标签，预发布版只有版本号标签；下载时选用已发布的标签。

普通 `docker compose down` 保留命名卷；`down -v` 删除审计数据。备份 SQLite 时停止服务或使用一致性备份，不只复制正在写入的数据库主文件。

## 远程访问

服务端可继续监听回环地址，由反向代理处理 TLS，对外提供 HTTPS / WSS。扩展填写外部 HTTPS 根地址。代理需转发：

| 路径 | 要求 |
| --- | --- |
| `/healthz` | 无凭证就绪检查，遗漏会导致扩展连接失败 |
| `/ws/client` | 支持 WebSocket Upgrade，空闲超时大于 20 秒心跳间隔 |
| `/api/v1/` | 保留 `Authorization`，禁用缓存，不记录敏感请求或响应体 |

服务端校验 Host 以防 DNS rebinding。代理若原样转发外部域名（如 Caddy 默认行为），需将该域名加入 TAP_ALLOWED_HOSTS，例如 `TAP_ALLOWED_HOSTS=tap.example.com`，否则请求返回 `403 HOST_DENIED`；Compose 部署在 `.env` 中设置同名变量。Cookie / 状态接口拒绝网页 Origin，不应由代理移除该 Header 来绕过限制。审计 IP 是直连 TCP 对端，不自动信任 X-Forwarded-For，原始调用方可由代理日志补充。容器内更换监听端口后，同步更新 TAP_HEALTH_ADDRESS 和端口映射。

## 轮换接入密码

脚本部署先停止服务，再执行：

```sh
.local/cookietap token > .local/tap-token
chmod 600 .local/tap-token
./start.sh
```

自定义数据目录时替换路径。二进制部署生成新值后更新环境并重启；Compose 更新 `.env` 后执行 `docker compose up -d --force-recreate`。单独运行 token 命令只生成候选值，不修改运行进程。

新密码生效后，各浏览器需手动更新接入密码，再重新连接。原有策略和仍有效的访问密钥继续使用；SQLite 历史保留，内存审计随进程结束清空。

服务端重启会清空连接和密钥路由。扩展重新登记前，接口可能返回 `401 INVALID_KEY`。
