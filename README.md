<div align="center">

<img src="docs/assets/logo.png" width="96" height="96" alt="CookieTap Logo" />

# CookieTap

**把浏览器里的 Cookie，按你的规则交给 Agent**

[![CI](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml/badge.svg)](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Chrome%20%7C%20Edge-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)
[![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)](docs/mcp.md)

简体中文 | [English](README.en.md)

</div>

写脚本或让 AI Agent 调接口时，不用再打开开发者工具手动翻找、复制 Cookie 了。

装上 CookieTap 扩展，勾选允许访问的网站和匹配规则，再把生成的访问密钥交给 Agent。扩展只按你的规则实时提供 Cookie，不缓存、不同步，用完随时暂停或撤销。

## ✨ 核心特性

- 🤖 **开箱接入 AI Agent**：原生支持 MCP，也提供 HTTP API 给脚本调用
- 🎯 **精准按规则筛选**：按域名、路径、名称过滤，支持正则、解码和 JSONPath 字段提取
- 🔒 **权限牢牢握在手里**：网站按需授权、默认只读；密钥支持过期时间，随时一键暂停或撤销
- ⚡ **本地自动直连**：Agent 启动时自动拉起本机中继，多会话共享
- 🌐 **轻量好用**：支持 Chrome / Edge，自带中英文界面和完整调用日志（不记录 Cookie 值）

## 🚀 3 步快速上手

### 1. 安装 MCP 工具

需要 Node.js 22+：

```sh
npm install -g cookie-tap
cookie-tap --version
```

### 2. 安装浏览器扩展并创建密钥

1. 前往 **[Chrome 应用商店](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)** 安装扩展（Chrome / Edge 均支持）
2. 打开扩展控制台，在 **策略** 页新建一条规则并授权目标网站
3. 在 **密钥** 页创建一个访问密钥，绑定刚建好的策略

### 3. 连接你的 Agent

在密钥右侧菜单点 **复制 MCP 配置**，粘贴到 Agent（如 Cursor、Claude Code 等）的 MCP 设置里并重新加载，扩展就会自动连上。

> 💡 需要通过 HTTP API 调用，或运行独立服务端 / Docker？查看 [接口文档](docs/api.md) 和 [部署指南](docs/deployment.md)。

## 📚 文档导航

| 你想做什么 | 看这篇 |
| --- | --- |
| 详细配置策略、JSONPath 提取、写入权限与排错 | [使用手册](docs/user-guide.md) |
| 手动配置 MCP、查看可用工具和升级步骤 | [MCP 指南](docs/mcp.md) |
| 通过 HTTP API 读写 Cookie | [接口文档](docs/api.md) |
| 使用预编译二进制、Docker 或远程访问 | [部署指南](docs/deployment.md) |
| 了解数据存放位置与浏览器权限 | [隐私说明](docs/privacy.md) · [安全策略](SECURITY.md) |
| 参与开发或从源码构建 | [开发指南](docs/development.md) · [源码构建](docs/build-from-source.md) |

👉 [查看完整文档目录](docs/README.md) · [提交问题或建议](https://github.com/mokeyjay/CookieTap/issues)

## 📄 许可证

[MIT](LICENSE) © 2026 mokeyjay
