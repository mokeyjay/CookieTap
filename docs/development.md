# 开发指南

简体中文 | [English](en/development.md) · [文档目录](README.md)

## 结构与构建

| 路径 | 用途 |
| --- | --- |
| cmd/cookietap | Go CLI、启动与健康命令 |
| cmd/cookietap-mcp、internal/mcpserver | 官方 Go SDK stdio MCP 入口和三个工具 |
| internal/localrelay、npm/cookietap | 自动共享中继、key 双向认证、npm 启动器与包模板 |
| internal/gateway、internal/audit | HTTP / WS、路由、读写调度、审计 |
| extension/src | React 管理页、弹窗、后台与策略引擎 |
| extension/manifest.json | 无版本的清单模板 |
| version.json / version.go | 唯一版本源与 Go 嵌入 |
| scripts、tests | 构建、图标、许可、检查和独立联调 |
| docs、docs/en | 中文文档与英文镜像 |

环境：Go 1.27.5+、Node.js 22.12+、npm、Python 3；Chrome / Edge 116+。仅构建 Go 不需要前端工具。根目录与 extension/.npmrc 均使用 npm 官方源，锁文件不引用第三方镜像。

```sh
npm --prefix extension ci
make test
make build
make mcp
```

| 命令 | 做什么 |
| --- | --- |
| `make docs` | 检查中英文对应、本地链接、锚点和 JSON 示例 |
| `make test` | 运行版本测试、Go race / vet、前端单测、类型检查及文档检查 |
| `make build` | 整理许可、构建扩展、检查权限与 JS AST、交叉编译 Go 并生成扩展 ZIP |
| `make mcp` | 打包含六种平台程序的 `dist/cookie-tap-<版本>.tgz`，无需运行时下载 |
| `make release` | 依次构建服务端、扩展和 MCP，生成本版本的 `dist/SHA256SUMS` |

产物都在已忽略的 `dist/`。npm 模板位于 `npm/cookietap`，包名和命令都是 `cookie-tap`，版本由根目录 `version.json` 注入。构建只生成文件，上传 npm 按[发布指南](npm-publishing.md)手动执行。各发行包附带项目许可和相应的第三方许可。

## CI 与草稿发行

[CI 工作流](../.github/workflows/ci.yml)在 PR 或推送 `v` 开头的版本标签时执行以下检查；普通分支推送和手动操作不触发：

1. Go race/vet、前端单测和类型检查、双语文档检查、npm audit 与 govulncheck。
2. 完整发行构建、隔离 Chromium 的 HTTP/MCP 联调、启动脚本与 Docker 验收。
3. 在 Linux、macOS、Windows 安装同一份 MCP 包，验证校验值、署名许可、stdio、共享中继及自动退出。

标签触发的构建以标签为版本源，例如 `v0.1.0-beta.1` 会把 `0.1.0-beta.1` 写入构建目录的 `version.json`；PR 保留仓库中的开发版本。

检查通过后上传 `cookietap-distribution` 构建产物。版本标签还会触发 GHCR 镜像发布和草稿 GitHub Release；带预发布后缀的标签会标记为 Pre-release。维护者检查后公开 Release，再手动上传已验证的同一份 npm `.tgz`。CI 不自动发布 npm。

CI 使用 GitHub 自带 token，无需额外 Secrets。镜像发布任务有 `packages: write`，草稿 Release 任务有 `contents: write`，其余权限只读；外部 Actions 固定到提交 SHA。配置了检查不代表已经通过，实际结果以对应 Actions 运行记录为准。本机可用 `make mcp-smoke` 验证 MCP 安装与生命周期。

## 独立联调

```sh
cd extension && npx playwright install chromium
cd .. && make browser
make mcp-browser
node tests/start.mjs
docker build -t cookietap:local .
node tests/docker.mjs
```

浏览器测试使用临时配置和虚构 Cookie。正向测试只预授予回环域，另用生产清单验证未授权拒绝；覆盖读写、隔离、语言同步、权限、重连与生命周期。`make browser` 会重建测试二进制，准备发行产物时需再运行 `make build`。

启动脚本测试使用临时目录与空闲端口，容器测试会清理临时容器和卷。CI 配置了 Windows 原生安装检查；历史验证范围见[验证记录](validation.md)。

`make mcp-browser` 额外验证真实 npm 安装与 stdio 协议、假中继抢跑认证、错误 key、策略边界、共享进程、暂停/撤销/过期、崩溃恢复、审计无值与自动退出。测试使用临时端口和状态目录，不安装全局包、不修改个人 MCP 配置。

## 版本与图标

本地开发版本维护在根目录 version.json；CI 由标签覆盖此构建输入。版本仅支持三段数字，可附加 -alpha.1、-beta.2、-rc.1 等预发布后缀；数字部分每段不超过 65535，不带前导零，不可全零。所有界面、Go 程序、ZIP 与 tgz 文件名保留完整版本。

Chrome 的 manifest.version 只使用三段数字部分，version_name 保留完整版本。npm 元数据、Go 程序和安装包文件名均直接使用同一完整版本，不再进行四段版本映射。npm 正式版使用 `latest` 标签，预发布版使用 `next`；同一包名和版本不能重复发布。

| 项目版本 | Chrome version / version_name | npm 元数据 version |
| --- | --- | --- |
| 0.1.0 | 0.1.0 / 0.1.0 | 0.1.0 |
| 0.0.1-alpha.1 | 0.0.1 / 0.0.1-alpha.1 | 0.0.1-alpha.1 |

品牌 Logo 以根目录 `logo.png` 为源文件；运行 `npm --prefix extension run icons`，使用已安装的 Chromium 清理透明区域杂点、居中并生成 16、32、48、128 像素扩展图标、256 像素界面 Logo 和 512 像素文档 Logo。侧栏、弹窗、关于页、favicon、扩展清单和中英文 README 使用这些资源。生成资源随源码保留，普通构建不依赖浏览器。功能图标继续使用 lucide-react，交互组件使用 shadcn/ui。

## 国际化与文档

`extension/src/lib/i18n.ts` 以中文文案为键维护英文映射、t()、订阅与保存。默认 zh-CN，英文 en；偏好单独放在 storage.local.language，不修改连接配置、不改变读取状态代次、不重连。页面在首次渲染前读偏好，后续通过 storage 事件同步。

新增文案应包含可见文本、aria-label、Tooltip、空状态、确认框和错误提示。动态数据使用占位符；用户策略、密钥名称不翻译。日期按语言格式化，HTML lang 同步，title 始终为 CookieTap。清单说明由 public/_locales/zh_CN 和 en 提供。

公开文档中的每篇中文 Markdown 都需英文对应文件和顶部互链。README 讲清用途、主要能力和快速开始，详细说明放在 `docs/`。PRD 仅保留本地中文稿，不进入 Git、Docker 或公开文档检查，也不维护英文版。第三方许可保留原文，不翻译条款。

## 生产检查

scripts/verify-extension.mjs 检查版本、按需权限、资源和动态代码执行 / 远程导入。生产没有固定 host_permissions。不得把实际 Cookie、密码写入日志、审计或截图；联调只使用虚构值。

scripts/licenses.mjs 收集扩展和 Go 依赖许可，随扩展、服务端及 Docker 提供。项目使用 MIT，署名为 mokeyjay；再分发须保留版权及许可声明。第三方组件保留各自条款。
