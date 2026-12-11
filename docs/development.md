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

可单独运行 `make docs` 检查双语对应、本地链接、锚点及 JSON 示例；此检查也包含在 make test 中。

`make test` 运行 Go race、vet、Vitest 与严格类型检查。`make build` 整理许可、构建扩展、检查生产权限及 JS AST、交叉编译 Go 并生成 ZIP。产物位于已忽略的 dist 目录。

`make mcp` 生成 `dist/cookie-tap-<版本>.tgz`，包含六种平台二进制，无运行时下载。npm 包名为 `cookie-tap`，命令为 `cookie-tap`；模板仍位于 npm/cookietap，版本在构建时由根 version.json 覆盖。包配置允许发布到 npm 官方公共 registry；构建命令只生成文件，正式上传按 [npm 发布指南](npm-publishing.md)手动执行。

`make release` 顺序构建服务端、扩展和 MCP，再生成 dist/SHA256SUMS；清单只包含本版本的发行文件、项目许可证与服务端第三方声明。扩展 ZIP、npm 包与 Docker 镜像也包含项目 LICENSE。

## CI 与草稿发行

.github/workflows/ci.yml 仅在推送 v 开头的版本标签时执行；普通分支推送、PR 和手动操作不触发：

1. Go race/vet、前端单测和类型检查、双语文档检查、npm audit 与 govulncheck。
2. 完整发行构建、隔离 Chromium 的 HTTP/MCP 联调、启动脚本与 Docker 验收。
3. 在 Linux、macOS、Windows 安装同一份 MCP 包，验证校验值、署名许可、stdio、共享中继及自动退出。

标签是 CI 的版本来源，例如 v0.0.1 或 v0.0.1-alpha.1；工作流将去掉 v 的完整版本写入构建目录的 version.json，所有构建与原生测试使用同一版本，不要求提前修改仓库中的开发版本。工作流上传 cookietap-distribution 构建产物，通过全部检查后创建草稿 GitHub Release；标签带有 - 时标记为 Pre-release，重跑时也同步该标记。维护者检查后自行公开 Release，再按 npm 发布指南上传已验证的同一份 `.tgz`；当前 CI 不自动发布 npm 或容器镜像。无需额外 Secrets，只有草稿发行任务使用 contents: write，其余任务为只读；外部 Actions 固定到提交 SHA。

可运行 `make mcp-smoke` 在本机复现 MCP 安装与生命周期检查。首次创建仓库后需实际运行 GitHub Actions，才能确认托管 runner 的结果。

## 独立联调

```sh
cd extension && npx playwright install chromium
cd .. && make browser
make mcp-browser
node tests/start.mjs
docker build -t cookietap:local .
node tests/docker.mjs
```

浏览器使用临时配置和虚构 Cookie，不访问个人配置。正向测试副本只预授予回环域，另有生产清单无授权拒绝验证；覆盖实际读写、隔离、语言同步、权限、重连与生命周期。`make browser` 会重建原生测试二进制，交付前再运行 make build。启动脚本测试使用临时目录与空闲端口，容器测试自动清理临时容器和卷。Windows 当前只有交叉编译，见[验证边界](validation.md)。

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

公开文档中的每篇中文 Markdown 都需英文对应文件和顶部互链。README 只保留简介、快速开始与入口。PRD 仅保留本地中文稿，不进入 Git、Docker 或公开文档检查，也不维护英文版。第三方许可保留原文，不翻译条款。

## 生产检查

scripts/verify-extension.mjs 检查版本、按需权限、资源和动态代码执行 / 远程导入。生产没有固定 host_permissions。不得把实际 Cookie、密码写入日志、审计或截图；联调只使用虚构值。

scripts/licenses.mjs 收集扩展和 Go 依赖许可，随扩展、服务端及 Docker 提供。项目使用 MIT，署名为 mokeyjay；再分发须保留版权及许可声明。第三方组件保留各自条款；商店发布尚未执行。
