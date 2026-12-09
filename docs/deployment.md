# 部署指南

简体中文 | [English](en/deployment.md) · [文档目录](README.md)

本机 Agent 默认使用[MCP 本地包](mcp.md)，由宿主自动管理中继，不需要以下手动部署步骤。本文适用于保留的 HTTP、Docker 和远程服务；扩展需选择「HTTP / 远程服务」。

## 启动脚本

需要 Go；脚本自动编译单文件，默认监听 `127.0.0.1:8787`：

```sh
./start.sh
./start.sh --port 8788
```

也支持 `./start.sh 8788`、`--port=8788`、`-p 8788`。端口参数覆盖 `--listen` 的端口并保留主机，范围 1–65535。改端口后同步修改扩展地址。

首次生成 `.local/tap-token`（权限 600），之后复用；二进制为 `.local/cookietap`，审计为 `.local/audit.db`。`COOKIETAP_DATA_DIR` 可改目录。按 Ctrl+C 停止。服务成功绑定端口后才显示已启动；端口占用时可用 `lsof -nP -iTCP:8787 -sTCP:LISTEN` 排查，脚本不会终止未知进程。

## Go 单文件

```sh
make build
./dist/cookietap token
TAP_TOKEN='替换为生成的接入密码' ./dist/cookietap --port 8787
```

仅构建服务端可运行 `CGO_ENABLED=0 go build -o cookietap ./cmd/cookietap`，无需 Node 或运行期版本文件。`make build` 还生成 macOS ARM64、Linux AMD64 / ARM64、Windows AMD64 和扩展 ZIP。直接启动二进制默认使用内存审计；SQLite 的父目录须已存在且可写。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| TAP_TOKEN | 必填 | 唯一通用的扩展接入密码 |
| TAP_LISTEN | 127.0.0.1:8787 | HTTP / WS 监听地址 |
| TAP_AUDIT_DB | 留空 | SQLite 路径；空值为最近 2000 条内存审计 |
| TAP_GRACE_WINDOW | 3s | 从断线时刻起算的闪断窗口 |
| TAP_PULL_TIMEOUT | 5s | 扩展响应超时，也用于写入 |
| TAP_HEALTH_ADDRESS | 127.0.0.1:8787 | healthcheck 命令探测地址 |

CLI 支持 `--listen`、`--port` / `-p`、`--audit-db`、`--grace-window`、`--pull-timeout`。闪断窗口允许 0–1 分钟；超时大于 0 且不超过 1 分钟。`COOKIETAP_DATA_DIR` 仅属于启动脚本；脚本的 TAP_TOKEN 环境变量优先于密码文件。

## Docker / Compose

```sh
docker build -t cookietap:local .
docker run --rm cookietap:local token
cp .env.example .env
```

将生成值填入 `.env` 的 TAP_TOKEN，再执行 `docker compose up -d`。用 `docker compose logs -f` 查看状态。

`compose.yml` 默认发布 `127.0.0.1:8787`，镜像为 scratch 单文件，以 UID/GID 65532 运行，根文件系统只读，审计写入 `audit` 命名卷 `/data/audit.db`。更换宿主端口时修改映射左侧，例如 `127.0.0.1:8788:8787`，扩展使用宿主端口。

正式版标签推送时，CI 会把同一镜像构建并推送到 `ghcr.io/mokeyjay/cookietap`：稳定版同时带 `latest` 与版本号标签，预发布只推版本号。可直接 `docker pull`，或将 `compose.yml` 中的 `image` 改为该地址。

普通 `docker compose down` 保留命名卷；`down -v` 删除审计数据。备份 SQLite 时停止服务或使用一致性备份，不只复制正在写入的数据库主文件。

## 远程访问

服务端可保持回环监听，由反向代理终止 TLS，对外提供 HTTPS / WSS。代理需转发 `/healthz`（无凭证就绪检查）、`/ws/client`（WebSocket Upgrade，空闲超时大于 20 秒心跳间隔）与 `/api/v1/`（保留 Authorization、禁用缓存、不记录敏感请求/响应体）。扩展填写外部 HTTPS 根地址；遗漏健康接口会导致连接失败。

Cookie / 状态接口拒绝网页 Origin，不应由代理移除该 Header 来绕过限制。审计 IP 是直连 TCP 对端，不自动信任 X-Forwarded-For，原始调用方可由代理日志补充。容器内更换监听端口后，同步更新 TAP_HEALTH_ADDRESS 和端口映射。

## 轮换接入密码

脚本部署先停止服务，再执行：

```sh
.local/cookietap token > .local/tap-token
chmod 600 .local/tap-token
./start.sh
```

自定义数据目录时替换路径。二进制部署生成新值后更新环境并重启；Compose 更新 `.env` 后执行 `docker compose up -d --force-recreate`。单独运行 token 命令只生成候选值，不修改运行进程。

新值生效后所有旧连接与路由失效，各浏览器手动更新后重新登记。原有策略和仍有效的访问密钥继续使用；SQLite 历史保留，内存审计随进程结束清空。每次服务端重启也会清空路由，重新注册前接口返回 `401 INVALID_KEY`。
