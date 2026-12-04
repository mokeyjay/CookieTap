# CookieTap

简体中文 | [English](README.en.md)

面向开发者和 AI Agent 的实时 Cookie 网关。通过本地 MCP 包自动启动中继，扩展按策略读写 Cookie；Agent 在 MCP 配置中填写访问密钥，权限始终限定在其绑定的浏览器和策略。支持 Chrome / Edge、中英文界面，同时保留 HTTP 与远程部署。

## 快速开始

准备 Go 1.27.4+、Node.js 22.12+、npm 和 Python 3，然后运行：

```sh
make build mcp
npm install -g ./dist/cookietap-0.1.0.tgz
```

1. 在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，加载 `dist/extension`。
2. 保持默认「本地 MCP」连接方式，在「策略」新建策略并授权网站，在「密钥」创建 key。
3. 从密钥菜单「复制 MCP 配置」，添加到 Agent 的 MCP 设置中，或手动设置 `command: cookietap-mcp` 和环境变量 `COOKIETAP_KEY`。
4. Agent 宿主启动 MCP 后，扩展自动校验相同 key 并连接，无需手动启动服务或填写 `TAP_TOKEN`。

npm 包包含六个平台的原生程序，安装后只需 Node.js 22+，不需要 Go。当前提供本地 `.tgz`，尚未发布 npm registry。本地默认端口 17877。HTTP / Docker / 远程场景使用 `./start.sh`，并在扩展切换「HTTP / 远程服务」；详细配置见下方文档。

## 文档

- [使用手册](docs/user-guide.md)：安装、策略、密钥、日志、语言、关于页与排错。
- [MCP 指南](docs/mcp.md)：本地安装、Agent 配置、工具、自动连接与共享中继。
- [接口文档](docs/api.md)：读取、写入、状态、认证、字段和错误码。
- [部署指南](docs/deployment.md)：单文件、Docker、端口、环境变量与密码轮换。
- [开发指南](docs/development.md)：构建、测试、版本、图标和国际化。
- [隐私说明](docs/privacy.md) · [完整文档目录](docs/README.md)

本项目使用 [MIT 许可证](LICENSE)，Copyright (c) 2026 mokeyjay。允许使用、修改、商用和再分发，须保留版权及许可声明；第三方组件继续遵守各自的许可证。
