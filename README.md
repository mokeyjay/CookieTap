# CookieTap

<p><img src="docs/assets/logo.png" width="96" height="96" alt="CookieTap Logo" /></p>

简体中文 | [English](README.en.md)

面向开发者和 AI Agent 的实时 Cookie 网关。通过本地 MCP 包自动启动中继，扩展按策略读写 Cookie；Agent 在 MCP 配置中填写访问密钥，权限始终限定在其绑定的浏览器和策略。支持 Chrome / Edge、中英文界面，同时保留 HTTP 与远程部署。

## 快速开始

npm 包名和运行命令统一为 `cookie-tap`。准备 Node.js 22+ 和 npm，然后运行：

```sh
npm install -g cookie-tap
cookie-tap --version
```

1. 从 GitHub Release 下载并解压扩展 ZIP；在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，加载解压后的目录。npm 包只提供 MCP 程序，扩展需要单独安装。
2. 保持默认「本地 MCP」连接方式，在「策略」新建策略并授权网站，在「密钥」创建 key。
3. 从密钥菜单「复制 MCP 配置」，添加到 Agent 的 MCP 设置中，或手动设置 `command: cookie-tap` 和环境变量 `COOKIETAP_KEY`。
4. Agent 宿主启动 MCP 后，扩展自动校验相同 key 并连接，无需手动启动服务或填写 `TAP_TOKEN`。

npm 包包含 macOS、Linux、Windows 的 x64 / arm64 六种原生程序，不需要 Go。也可按 [MCP 指南](docs/mcp.md)从源码生成并安装本地 `.tgz`。后续使用 `npm update -g cookie-tap` 更新，并关闭旧 MCP、等待中继退出后重新启动 Agent。本地默认端口 17877。HTTP / Docker / 远程场景使用 `./start.sh`，并在扩展切换「HTTP / 远程服务」。

## 文档

- [使用手册](docs/user-guide.md)：安装、策略、密钥、日志、语言、关于页与排错。
- [MCP 指南](docs/mcp.md)：本地安装、Agent 配置、工具、自动连接与共享中继。
- [接口文档](docs/api.md)：读取、写入、状态、认证、字段和错误码。
- [部署指南](docs/deployment.md)：单文件、Docker、端口、环境变量与密码轮换。
- [开发指南](docs/development.md)：构建、测试、版本、图标和国际化。
- [npm 发布指南](docs/npm-publishing.md)：首次发布、版本、预发布与发布后验证。
- [隐私说明](docs/privacy.md) · [完整文档目录](docs/README.md)

本项目使用 [MIT 许可证](LICENSE)，Copyright (c) 2026 mokeyjay。允许使用、修改、商用和再分发，须保留版权及许可声明；第三方组件继续遵守各自的许可证。
