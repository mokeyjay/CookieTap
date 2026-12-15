<div align="center">

<img src="docs/assets/logo.png" width="96" height="96" alt="CookieTap Logo" />

# CookieTap

**Give your Agent browser Cookies, on your terms**

[![CI](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml/badge.svg)](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Chrome%20%7C%20Edge-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)
[![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)](docs/en/mcp.md)

[简体中文](README.md) | English

</div>

Stop digging through DevTools to copy Cookies every time your script or AI Agent needs to call an authenticated API.

Install the CookieTap browser extension, define which sites and Cookies to expose, and hand your Agent a scoped access key. Cookies are read live on demand — never cached or synced — and you can pause or revoke access anytime.

## ✨ Features

- 🤖 **Built for AI Agents**: Native MCP support out of the box, plus an HTTP API for scripts
- 🎯 **Granular matching**: Filter by domain, path, name, or value, with regex, decoding, and JSONPath extraction
- 🔒 **You stay in control**: On-demand site permissions, read-only by default, expirable keys, and one-click pause or revocation
- ⚡ **Zero-setup local relay**: Starts automatically with your Agent and shares one relay across sessions
- 🌐 **Clean & transparent**: Works on Chrome / Edge with English & Chinese UI and request audit logs (no Cookie values stored)

## 🚀 Quick Start

### 1. Install the MCP CLI

Requires Node.js 22+:

```sh
npm install -g cookie-tap
cookie-tap --version
```

### 2. Install the browser extension & create a key

1. Install the extension from the **[Chrome Web Store](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)** (works on both Chrome and Edge)
2. Open the extension dashboard (to switch to English: `设置` → `语言` → `English`), create a policy under **Policies**, and grant access to your target site
3. Create an access key under **Keys** and bind it to your policy

### 3. Connect your Agent

Open the key's action menu, click **Copy MCP configuration**, paste it into your Agent's MCP settings (Cursor, Claude Code, etc.), and reload — the extension connects automatically.

> 💡 Need the HTTP API, a standalone binary, or Docker? Check out the [API reference](docs/en/api.md) and [Deployment guide](docs/en/deployment.md).

## 📚 Documentation

| What you want to do | Read this |
| --- | --- |
| Configure policies, JSONPath, writes, or troubleshoot | [User guide](docs/en/user-guide.md) |
| Manual MCP setup, available tools, and upgrades | [MCP guide](docs/en/mcp.md) |
| Read & write Cookies over HTTP | [API reference](docs/en/api.md) |
| Run prebuilt binaries, Docker, or remote access | [Deployment](docs/en/deployment.md) |
| Understand data storage and browser permissions | [Privacy](docs/en/privacy.md) · [Security policy](SECURITY.md) |
| Contribute or build from source | [Development](docs/en/development.md) · [Build from source](docs/en/build-from-source.md) |

👉 [Browse all docs](docs/en/README.md) · [Report an issue](https://github.com/mokeyjay/CookieTap/issues)

## 📄 License

[MIT](LICENSE) © 2026 mokeyjay
