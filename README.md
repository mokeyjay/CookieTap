<p align="center"><img src="docs/assets/logo.png" width="96" height="96" alt="CookieTap Logo" /></p>

# CookieTap

**把浏览器里的 Cookie，按你的规则交给 Agent。**

[![CI](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml/badge.svg)](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Chrome / Edge](https://img.shields.io/badge/browser-Chrome%20%7C%20Edge-4285F4)](docs/user-guide.md)
[![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)](docs/mcp.md)

简体中文 | [English](README.en.md)

CookieTap 让开发脚本和 AI Agent 按需读写浏览器 Cookie，省去手动复制。你在扩展里选好网站和匹配规则，再把访问密钥交给 Agent；每个密钥只访问它绑定的浏览器和策略。

## ✨ 能做什么

- **接入 Agent**：提供 MCP 工具，也支持 HTTP API 和远程部署。
- **按规则取值**：按域名、名称、路径等筛选，支持正则、解码和 JSONPath。
- **自己掌握权限**：网站按需授权，策略默认只读；密钥可单独过期、禁用或撤销。
- **本机自动连接**：Agent 启动 MCP 时自动启动共享中继，多个会话可以共用。支持 Chrome / Edge 和中英文界面。

## 🚀 快速开始

### 1. 安装 MCP 程序

准备 Node.js 22+ 和 npm。beta 版使用 `next` 通道：

```sh
npm install -g cookie-tap@next
cookie-tap --version
```

正式版安装使用 `npm install -g cookie-tap`，也可按 [MCP 指南从源码安装](docs/mcp.md#从源码安装)。安装包自带 macOS、Linux、Windows 的 x64 / arm64 程序，无需 Go。

### 2. 安装扩展并创建密钥

从 [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases) 下载并解压扩展 ZIP，或[从源码构建扩展](docs/mcp.md#从源码安装)。在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，加载解压或构建后的目录。

保持默认「本地 MCP」模式，在「策略」新建规则并授权网站，然后在「密钥」创建访问密钥。**扩展需要单独安装，npm 包只提供 MCP 程序。**

### 3. 连接 Agent

在密钥菜单选择「复制 MCP 配置」，粘贴到 Agent 的 MCP 设置并重新加载。Agent 会启动本机中继，扩展自动连接，无需手动启动服务或填写 `TAP_TOKEN`。

手动配置、工具说明和升级步骤见 [MCP 指南](docs/mcp.md)。需要用 curl、Docker 或远程服务？见[部署指南](docs/deployment.md)。

## 📚 文档

| 想做什么 | 看这里 |
| --- | --- |
| 配置策略、密钥，排查使用问题 | [使用手册](docs/user-guide.md) |
| 给 Agent 配置 MCP | [MCP 指南](docs/mcp.md) |
| 用 HTTP API 或部署服务 | [接口文档](docs/api.md) · [部署指南](docs/deployment.md) |
| 参与开发或发布 | [开发指南](docs/development.md) · [npm 发布指南](docs/npm-publishing.md) |
| 了解数据和权限 | [隐私说明](docs/privacy.md) · [安全策略](SECURITY.md) |

[完整文档目录](docs/README.md) · [反馈问题](https://github.com/mokeyjay/CookieTap/issues)

## 📄 许可证

[MIT](LICENSE) © 2026 mokeyjay。可使用、修改、商用和再分发，请保留版权与许可声明。第三方组件遵循各自的许可证。
