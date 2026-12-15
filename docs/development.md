# 开发指南

简体中文 | [English](en/development.md) · [文档目录](README.md)

想在本地改代码、跑测试或参与贡献？这篇文档汇总了项目结构、常用命令和维护约定。单纯想从源码编译安装请看 [从源码构建](build-from-source.md)。

## 目录结构

| 目录 / 文件 | 负责什么 |
| --- | --- |
| `cmd/cookietap` | HTTP 服务端 CLI、密码生成与健康检查命令 |
| `cmd/cookietap-mcp`、`internal/mcpserver` | MCP 命令行入口与三个 MCP 工具 |
| `internal/localrelay`、`npm/cookietap` | 本机共享中继、双向认证以及 npm 包模板 |
| `internal/gateway`、`internal/audit` | HTTP / WebSocket 网关、请求调度与审计存储 |
| `extension/src` | 扩展管理页、弹窗、后台逻辑和策略引擎 |
| `version.json` / `version.go` | 全局唯一版本号来源 |
| `scripts`、`tests` | 构建脚本、图标生成、合规检查与集成测试 |
| `docs`、`docs/en` | 中文文档与英文对照 |

## 常用构建与检查命令

环境要求见 [从源码构建](build-from-source.md)，依赖锁文件统一指向 npm 官方源：

```sh
npm --prefix extension ci
make test
make build
make mcp
```

| 命令 | 做什么 |
| --- | --- |
| `make docs` | 检查中英文文档互链、本地链接、锚点和 JSON 示例格式 |
| `make test` | 运行版本检查、Go 竞态与静态检查、前端单测、TypeScript 检查和文档检查 |
| `make build` | 汇总第三方许可、构建扩展、执行生产安全检查、交叉编译服务端并生成扩展 ZIP |
| `make mcp` | 打包包含六大平台程序的 `dist/cookie-tap-<版本>.tgz` |
| `make release` | 一键构建服务端、扩展与 MCP 包，并生成 `dist/SHA256SUMS` 校验清单 |

所有构建产物都输出在已忽略的 `dist/` 目录中。

---

## 独立联调与端到端测试

```sh
cd extension && npx playwright install chromium
cd .. && make browser
make mcp-browser
node tests/start.mjs
docker build -t cookietap:local .
node tests/docker.mjs
```

- **完全隔离**：浏览器测试使用全新临时配置文件和虚构 Cookie，不会触碰日常浏览器或真实账号
- **覆盖全面**：涵盖真实 Cookie 读写、JSONPath、多浏览器隔离、语言同步、权限校验、异常重连、MCP 并发与崩溃恢复
- **自动清理**：启动脚本与 Docker 测试均使用临时目录、空闲端口和临时容器，跑完自动回收

> [!NOTE]
> `make browser` 会重建测试用的本地二进制；如果接着要准备发行包，记得再跑一次 `make build`。

---

## CI 与发版流程

[CI 工作流](../.github/workflows/ci.yml) 在 PR 以及推送 `v` 开头的版本标签时自动运行（普通分支推送不触发）：

1. 运行 Go / 前端测试、类型检查、双语文档检查以及安全漏洞扫描
2. 执行完整发行构建，并在隔离环境中跑 HTTP、MCP、启动脚本和 Docker 验收
3. 在 Linux、macOS、Windows 三个平台上分别安装同一份 MCP 包，验证校验值、许可文件和生命周期

推送版本标签时，CI 会自动以标签名作为构建版本、推送 GHCR 镜像并创建 GitHub Release 草稿（预发布标签自动勾选 Pre-release）。

---

## 版本号与品牌图标

- **统一版本源**：本地版本只改根目录 `version.json`，扩展清单、界面显示、Go 二进制和打包文件名会自动同步
- **版本格式**：三段数字，可选附加 `-alpha.1`、`-beta.2`、`-rc.1` 等后缀（Chrome 清单数字版本自动取前三段，完整展示版本保留后缀）

| 项目版本 | Chrome 清单版本 / 展示版本 | npm 版本 |
| --- | --- | --- |
| `0.1.0` | `0.1.0` / `0.1.0` | `0.1.0` |
| `0.0.1-alpha.1` | `0.0.1` / `0.0.1-alpha.1` | `0.0.1-alpha.1` |

- **重新生成图标**：品牌 Logo 源文件为根目录 `logo.png`。改图后运行 `npm --prefix extension run icons`，会自动导出各尺寸扩展图标和文档 Logo 并提交源码。界面功能图标统一使用 `lucide-react`，基础组件使用 `shadcn/ui`。

---

## 多语言、文档与生产规范

- **界面双语**：默认简体中文，支持即时切换 English，选择仅保存在本浏览器且不触发重连。新增界面文案（含无障碍标签、提示、确认框和报错）都要同步补齐英文翻译；动态内容用占位符，不要翻译用户自建的策略名或密钥名。
- **双语文档**：`docs/` 下的每篇中文文档都需要 `docs/en/` 英文对应和顶部互链。`README` 保持简洁友好，进阶说明放到 `docs/`。第三方开源许可保留原文不翻译。
- **生产合规检查**：构建阶段会自动校验版本号、按需权限声明，并扫描编译后的 JS 确保没有动态代码执行或远程代码导入。联调和截图一律使用虚构数据，绝不把真实 Cookie 或密码写进日志、代码或截图。
