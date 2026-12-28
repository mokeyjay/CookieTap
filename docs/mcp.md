# 本地 MCP 指南

简体中文 | [English](en/mcp.md) · [文档目录](README.md)

如果你希望 Cursor、Claude Code 等本机 AI Agent 直接读写浏览器 Cookie，推荐使用 **本地 MCP** 模式：装好 `cookie-tap` 和浏览器扩展，把配置贴进 Agent 就能用。

## 安装

### 1. 安装 MCP 命令行工具

需要 Node.js 22+：

```sh
npm install -g cookie-tap
cookie-tap --version
```

### 2. 安装浏览器扩展

- **推荐**：前往 **[Chrome 应用商店](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)** 安装（Chrome 和 Edge 均支持），后续会自动更新
- **手动安装**：如果不方便访问商店，可从 [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases) 下载扩展 ZIP 并解压，在 `chrome://extensions` 或 `edge://extensions` 开启「开发者模式」后点击「加载已解压的扩展程序」选中解压目录

---

## 连接你的 Agent

1. 打开扩展，确认 **设置 → 连接方式** 为 **本地 MCP**（全新安装默认就是它；之前配过 HTTP 服务的需要手动切过来）
2. 在 **策略** 页建好规则并授权网站，再到 **密钥** 页创建一个绑定该策略的访问密钥
3. 点密钥旁的 **复制 MCP 配置**，贴到 Agent 的 MCP 配置文件里并重新加载

需要手动写配置时，可以参考这个模板：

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

重新加载 Agent 的 MCP 后，扩展会在几秒内自动连上（也可以在设置页点 **重新连接** 立即触发）。

> [!TIP]
> 桌面端 GUI 应用有时读不到全局 `PATH`。如果启动提示找不到命令，把 `command` 改成终端里 `which cookie-tap`（Windows 用 `where cookie-tap`）输出的绝对路径即可。

> [!IMPORTANT]
> **MCP 必须和浏览器跑在同一台电脑上。**
> 云端 Agent、SSH 远程会话、容器或 WSL 的本机网络通常和宿主机浏览器不通，这类场景请改用 [部署指南](deployment.md) 里的 HTTP / 远程服务模式。

**多 Agent 权限隔离：**
每个 MCP 实例只绑定配置里的那一个密钥，工具调用无法切换或扩大权限。建议给不同 Agent 分配不同密钥，方便单独设有效期或随时吊销；换密钥后重启对应 MCP 实例即可生效。

---

## 可用的 MCP 工具

| 工具 | 参数与说明 |
| --- | --- |
| `get_status` | 无需参数。查询当前密钥关联浏览器的在线和暂停状态，以及可用的策略列表 |
| `pull_cookies` | 可选 `policy`（填绑定的策略 ID 或名称）。留空时执行所有已启用的绑定策略；返回的 `policies` 会说明每条策略的结果（[状态说明](api.md#策略状态)） |
| `set_cookie` | `policyId` 或 `policy` 二选一，加上 `cookie` 对象。仅对开启了写入权限的策略生效 |

**读取调用示例：**

```json
{"policy": "替换为策略 ID 或名称"}
```

**写入调用示例：**

```json
{
  "policyId": "REPLACE_WITH_POLICY_ID",
  "cookie": {
    "url": "https://app.example.com/",
    "name": "session",
    "value": "example-value"
  }
}
```

读取返回的结构与 HTTP 接口一致（同时提供文本和结构化数据），数组节点保留在单条结果的 `value` 中，不会拆散。所有字段、Cookie 属性和边界限制请看 [接口文档](api.md)。

> [!WARNING]
> 写入不会自动重试。如果调用返回 `SET_STATUS_UNKNOWN`，说明浏览器可能已经写入成功，请先调用 `pull_cookies` 确认，不要盲目重试。

---

## 工作原理与生命周期

- **多会话共享中继**：多个 Agent 同时开着时，会共用同一个本机中继（默认监听 `127.0.0.1:17877`）。关掉最先打开的那个 Agent 不会影响其他 Agent；如果中继意外退出，还活着的会话下次调用时会自动拉起。
- **双向密钥校验**：扩展和本机中继通过你配置的访问密钥互相验证身份，不在连接中传密钥明文；每次读写请求都会用对应密钥单独签名校验，低权限密钥没法冒用其他密钥的权限。
- **用完自动退出**：所有使用 CookieTap 的 Agent 都正常关闭后，中继默认等待 30 秒自动退出，不常驻后台；下次开 Agent 时扩展会自动重连。
- **版本隔离**：不同版本不会混用同一个中继。空闲的旧中继会自动让位；仍有旧 Agent 会话在使用时，新版会在它们关闭后自动接管。

> [!NOTE]
> 访问密钥保存在 Agent 宿主的 MCP 配置文件里，中继只在运行期内存中暂存它用于校验，不会写入磁盘状态文件或调用日志。不过，工具返回给 Agent 的 Cookie 可能会进入模型上下文和对话历史，请按所用 Agent 平台的设置管理数据保留。详见 [隐私说明](privacy.md)。

---

## 升级

1. 先关闭所有正在使用 CookieTap 的 Agent 会话
2. 执行升级命令并核对版本：

```sh
npm update -g cookie-tap
cookie-tap --version
```

3. 重新启动 Agent。从 Chrome 应用商店安装的扩展会自动更新；手动加载的扩展需单独替换并在扩展管理页点「重新加载」。

---

## 环境变量

默认配置适用于绝大多数场景，有需要可在 MCP 配置的 `env` 中自定义：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `COOKIETAP_KEY` | 必填 | 扩展生成的完整 `ct_…` 访问密钥 |
| `COOKIETAP_RELAY_PORT` | `17877` | 本机中继端口；修改时同步改扩展设置里的 **本机中继端口** |
| `COOKIETAP_STATE_DIR` | 系统用户配置目录 / `CookieTap/mcp` | 存放中继状态文件的目录（调用日志保存在浏览器扩展中） |
| `COOKIETAP_IDLE_TIMEOUT` | `30s` | 所有客户端关闭后的等待退出时间（`1s`–`1h`） |

默认配置目录按系统而定：macOS 在 `~/Library/Application Support`，Linux 通常在 `~/.config`，Windows 在 `%AppData%`。目录和状态文件仅限当前用户访问，请勿把状态文件内容发到日志或分享给别人。

---

## 常见问题

| 现象 | 怎么排查 |
| --- | --- |
| 一直显示「等待 Agent 启动」 | 确认 Agent 里已启用 CookieTap MCP、命令路径正确且没有启动报错；改好后在扩展 **设置** 页点 **重新连接** |
| 提示「MCP 密钥未匹配」或 `INVALID_KEY` | 确认填的密钥来自当前浏览器，且处于启用、未过期、已绑定策略的状态；Agent 刚启动时会自动等待扩展连接（最多 15 秒），仍报错请确认浏览器已打开 |
| 端口被占用 | 同时修改 `COOKIETAP_RELAY_PORT` 和扩展里的本机中继端口 |
| 升级后提示其他版本正在运行 | 关掉所有旧 Agent 会话，新版会自动接管，无需重载 MCP；从 0.1.x 升级时最多等待约 30 秒 |
| 工具调用报错 | 直接看返回的错误码即可，MCP 与 HTTP 走完全相同的策略和权限检查 |

> 想自行从源码编译安装？查看 [从源码构建](build-from-source.md)。
