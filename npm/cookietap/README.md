# CookieTap MCP

[![MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/mokeyjay/CookieTap/blob/main/LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)](https://github.com/mokeyjay/CookieTap)

简体中文 | English

把浏览器 Cookie 按你的规则交给 Agent。扩展负责权限与读写，此包提供 MCP 工具并自动启动本机中继，无需手动启动服务或填写 `TAP_TOKEN`。

Give your Agent browser Cookies on your terms. The extension handles permissions and Cookie access; this package provides MCP tools and starts the local relay automatically. No manual server startup or `TAP_TOKEN` is needed.

## 🚀 安装与连接 / Install and connect

需要 Node.js 22+ 和 npm。包名和命令都是 `cookie-tap`；beta 版使用 `next` 通道，正式版省略 `@next`。

You need Node.js 22+ and npm. The package and command are both `cookie-tap`. Beta releases use `next`; omit `@next` for stable releases.

```sh
npm install -g cookie-tap@next
cookie-tap --version
```

**扩展需要单独安装**：从 [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases) 下载并解压扩展 ZIP，或按以下命令构建：

**Install the extension separately**: extract its ZIP from [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases), or build it below:

```sh
git clone https://github.com/mokeyjay/CookieTap.git
cd CookieTap
npm --prefix extension ci
npm --prefix extension run build
```

在 Chrome / Edge 扩展管理页开启开发者模式，加载解压目录或 `dist/extension`。保持「本地 MCP」模式，创建策略并授权网站，再创建绑定策略的密钥。将密钥菜单的「复制 MCP 配置」粘贴到 Agent 设置，或手动配置：

Enable developer mode in Chrome / Edge and load the extracted directory or `dist/extension`. Keep **Local MCP** selected, create a policy, grant site access and create a bound key. Paste **Copy MCP configuration** into your Agent's settings, or configure it manually:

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

将示例值替换为完整密钥，再重新加载 MCP 配置。MCP 程序必须运行在浏览器所在电脑上；若找不到命令，将 `command` 改为 `which cookie-tap`（Windows 用 `where cookie-tap`）输出的绝对路径。

Replace the placeholder with the complete key and reload MCP. The MCP process must run on the browser's computer. If it cannot find the command, use the absolute path from `which cookie-tap` (`where cookie-tap` on Windows).

## 更新 / Update

关闭所有 CookieTap MCP 实例，等待中继退出（正常关闭后默认 30 秒），再更新并重启 Agent。扩展需单独更新和重新加载。

Close all CookieTap MCP instances and wait for the relay to exit (30 seconds after normal shutdown by default), then update and restart your Agent. Update and reload the extension separately.

```sh
npm install -g cookie-tap@next
cookie-tap --version
```

上面命令更新 beta 版，正式版用 `npm update -g cookie-tap`。更多说明见 [MCP 指南](https://github.com/mokeyjay/CookieTap/blob/main/docs/mcp.md)。

The command above updates beta releases. For stable releases, use `npm update -g cookie-tap`. See the [MCP guide](https://github.com/mokeyjay/CookieTap/blob/main/docs/en/mcp.md) for details.

## 🔧 工具与数据 / Tools and data

提供 `get_status`、`pull_cookies`、`set_cookie`，分别查看状态、读取和写入。每次调用都检查策略、网站授权、暂停状态及密钥有效性；写入须由策略明确允许。

Use `get_status`, `pull_cookies` and `set_cookie` to check status, read and write. Every call checks policies, site permissions, pause state and key validity. Writes require explicit policy permission.

包内自带 macOS、Linux、Windows 的 x64 / arm64 程序，无需 Go、postinstall 或运行时下载。多个 Agent 共用本机中继，默认端口 17877。密钥保存在扩展、MCP 宿主配置和中继运行时内存中；审计不保存 Cookie 值或密钥明文。返回的 Cookie 可能进入模型上下文和工具历史，请按宿主设置管理保留期限。

Packages include macOS, Linux and Windows executables for x64 / arm64, with no Go requirement, postinstall script or runtime downloads. Agents share a local relay on port 17877 by default. Keys stay in the extension, MCP host configuration and relay memory; audit records contain no Cookie values or plaintext keys. Returned Cookies may enter model context and tool history; manage retention in your host.

[MCP 指南](https://github.com/mokeyjay/CookieTap/blob/main/docs/mcp.md) · [隐私说明](https://github.com/mokeyjay/CookieTap/blob/main/docs/privacy.md) · [MCP guide](https://github.com/mokeyjay/CookieTap/blob/main/docs/en/mcp.md) · [Privacy](https://github.com/mokeyjay/CookieTap/blob/main/docs/en/privacy.md)

## 📄 许可证 / License

[MIT](https://github.com/mokeyjay/CookieTap/blob/main/LICENSE) © 2026 mokeyjay。请保留版权与许可声明；第三方组件遵循各自许可。

Retain the copyright and permission notice. Third-party components retain their own licenses.
