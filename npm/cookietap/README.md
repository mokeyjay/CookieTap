# CookieTap MCP (`cookie-tap`)

[![MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/mokeyjay/CookieTap/blob/main/LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Chrome%20%7C%20Edge-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)
[![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)](https://github.com/mokeyjay/CookieTap)

把浏览器里的 Cookie 按你的规则交给 AI Agent。浏览器扩展负责网站授权和规则匹配，这个包提供 MCP 工具并自动拉起本机中继。

Give your AI Agent browser Cookies on your terms. The browser extension handles site permissions and policy matching; this package provides MCP tools and starts the local relay automatically.

## 🚀 快速安装 / Quick Start

需要 Node.js 22+ / Requires Node.js 22+:

```sh
npm install -g cookie-tap
cookie-tap --version
```

> ⚠️ **浏览器扩展需单独安装**：前往 **[Chrome 应用商店](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)** 安装（Chrome / Edge 均支持），也可从 [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases) 手动加载。
>
> **Install the browser extension separately**: get it from the **[Chrome Web Store](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)** (Chrome & Edge), or load it manually from [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases).

### 连接 Agent / Connect your Agent

1. 安装浏览器扩展，新建策略并授权网站，再创建访问密钥
2. 点击密钥菜单中的 **复制 MCP 配置**，粘贴到 Agent 的 MCP 设置并重载（也可按下方格式手动填写）：

1. Install the browser extension, create a policy with site access, and generate an access key
2. Click **Copy MCP configuration** from the key menu and paste it into your Agent's MCP config, or add it manually:

```json
{
  "mcpServers": {
    "cookie-tap": {
      "command": "cookie-tap",
      "args": [],
      "env": {
        "COOKIETAP_KEY": "ct_REPLACE_WITH_YOUR_ACCESS_KEY"
      }
    }
  }
}
```

> 💡 MCP 必须和浏览器运行在同一台电脑上。如果桌面端 Agent 找不到 `cookie-tap` 命令，把 `command` 改成 `which cookie-tap`（Windows 用 `where cookie-tap`）的完整路径即可。
>
> MCP must run on the same machine as your browser. If a desktop GUI client cannot find `cookie-tap`, set `command` to the full path from `which cookie-tap` (`where cookie-tap` on Windows).

## 🔄 升级 / Update

先关闭正在使用 CookieTap 的 Agent 会话，等本机中继退出（默认空闲 30 秒），再升级并重启 Agent；商店版扩展会自动更新：

Close active MCP sessions and wait for the local relay to exit (30 seconds idle by default), then upgrade and restart your Agent. Chrome Web Store installs update automatically:

```sh
npm update -g cookie-tap
cookie-tap --version
```

## 🔧 提供的工具 / Tools

- `get_status` — 查看当前密钥对应浏览器的连接与暂停状态 / Check browser connection and pause state
- `pull_cookies` — 按授权策略实时读取 Cookie / Read matching Cookies on demand
- `set_cookie` — 写入单个 Cookie（需在策略中显式开启写入） / Write a single Cookie (requires explicit policy opt-in)

## 📚 更多文档 / Documentation

- 中文：[项目首页](https://github.com/mokeyjay/CookieTap) · [MCP 指南](https://github.com/mokeyjay/CookieTap/blob/main/docs/mcp.md) · [隐私说明](https://github.com/mokeyjay/CookieTap/blob/main/docs/privacy.md)
- English: [Project Home](https://github.com/mokeyjay/CookieTap/blob/main/README.en.md) · [MCP Guide](https://github.com/mokeyjay/CookieTap/blob/main/docs/en/mcp.md) · [Privacy](https://github.com/mokeyjay/CookieTap/blob/main/docs/en/privacy.md)

## 📄 许可证 / License

[MIT](https://github.com/mokeyjay/CookieTap/blob/main/LICENSE) © 2026 mokeyjay
