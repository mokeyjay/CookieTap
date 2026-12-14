<p align="center"><img src="docs/assets/logo.png" width="96" height="96" alt="CookieTap Logo" /></p>

# CookieTap

**Give your Agent browser Cookies, on your terms.**

[![CI](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml/badge.svg)](https://github.com/mokeyjay/CookieTap/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Chrome / Edge](https://img.shields.io/badge/browser-Chrome%20%7C%20Edge-4285F4)](docs/en/user-guide.md)
[![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)](docs/en/mcp.md)

[简体中文](README.md) | English

CookieTap lets developer scripts and AI Agents read and write browser Cookies on demand, saving you from copying them by hand. Choose sites and matching rules in the extension, then give your Agent an access key. Each key can access only its browser and bound policies.

## ✨ Features

- **Connect your Agent** through MCP tools, HTTP APIs or a remote server.
- **Pick the values you need** with domain, name and path filters, regex, decoding and JSONPath.
- **Control access** with site permissions, read-only policies by default, and keys you can expire, disable or revoke independently.
- **Connect automatically** when your Agent starts MCP. Multiple sessions share a local relay. Supports Chrome / Edge and Chinese / English UI.

## 🚀 Quick start

### 1. Install MCP

You need Node.js 22+ and npm. Beta releases use the `next` channel:

```sh
npm install -g cookie-tap@next
cookie-tap --version
```

For stable releases, use `npm install -g cookie-tap`. You can also [install from source](docs/en/mcp.md#install-from-source). Packages include macOS, Linux and Windows executables for x64 / arm64; no Go installation is needed.

### 2. Install the extension and create a key

Download and extract the extension ZIP from [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases), or [build it from source](docs/en/mcp.md#install-from-source). Enable developer mode at `chrome://extensions` or `edge://extensions` and load the extracted or built directory.

Keep **Local MCP** selected, create a policy, grant site access and create an access key under **Keys**. **Install the extension separately; the npm package provides MCP only.** To switch the UI to English, open 设置 → 语言 → English.

### 3. Connect your Agent

Choose **Copy MCP configuration** from the key menu, paste it into your Agent's MCP settings and reload. The Agent starts the local relay and the extension connects automatically. No manual server startup or `TAP_TOKEN` is needed.

See the [MCP guide](docs/en/mcp.md) for manual configuration, tools and updates. For curl, Docker or remote servers, see [Deployment](docs/en/deployment.md).

## 📚 Documentation

| What you want to do | Where to go |
| --- | --- |
| Set up policies and keys, or troubleshoot | [User guide](docs/en/user-guide.md) |
| Configure MCP for your Agent | [MCP guide](docs/en/mcp.md) |
| Call HTTP APIs or deploy a server | [API reference](docs/en/api.md) · [Deployment](docs/en/deployment.md) |
| Contribute or publish a release | [Development](docs/en/development.md) · [npm publishing](docs/en/npm-publishing.md) |
| Understand data handling and permissions | [Privacy](docs/en/privacy.md) · [Security policy](SECURITY.md) |

[All documentation](docs/en/README.md) · [Report an issue](https://github.com/mokeyjay/CookieTap/issues)

## 📄 License

[MIT](LICENSE) © 2026 mokeyjay. Use, modify, sell and redistribute with the copyright and permission notice included. Third-party components retain their own licenses.
