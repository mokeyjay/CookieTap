# 本地 MCP 指南

简体中文 | [English](en/mcp.md) · [文档目录](README.md)

把扩展生成的访问密钥填进 Agent 的 MCP 配置，就能按策略读写 Cookie。Agent 会自动启动 MCP 和本机共享中继，扩展负责网站授权、规则匹配和实际读写。多个 Agent 可以共用中继，每个密钥仍只访问自己的浏览器和策略。

## 📦 安装

需要 Node.js 22+ 和 npm。包名和命令都是 `cookie-tap`，beta 版使用 `next` 通道：

```sh
npm install -g cookie-tap@next
cookie-tap --version
```

正式版使用 `npm install -g cookie-tap`。包内自带 macOS、Linux、Windows 的 x64 / arm64 程序，无需 Go，不在安装或运行时额外下载程序，也不注册开机服务。也可以按下面的方式从源码安装。

**浏览器扩展单独安装**：从 [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases) 下载并解压扩展 ZIP，在 Chrome / Edge 扩展管理页开启开发者模式，加载解压目录。也可从源码构建。

### 从源码安装

先准备[开发环境](development.md)，再执行：

```sh
git clone https://github.com/mokeyjay/CookieTap.git
cd CookieTap
npm --prefix extension ci
make build mcp
mcp_version=$(node -p "require('./version.json').version")
npm install -g "./dist/cookie-tap-${mcp_version}.tgz"
```

加载生成的 `dist/extension`，即可继续配置。扩展 ZIP 和 MCP `.tgz` 也在 `dist/`，文件名版本来自根目录 `version.json`。上述命令使用 macOS / Linux 的 shell 语法。

只构建扩展时，安装前端依赖后运行 `npm --prefix extension run build` 即可，无需 Go。

### 更新

更新前关闭使用 CookieTap 的 MCP 实例，等待共享中继退出，再安装新版并重新启动 Agent。正常关闭后默认等待 30 秒；强制结束进程时还要等待租约过期。扩展需单独更新并在浏览器中重新加载。

更新 beta 版：

```sh
npm install -g cookie-tap@next
cookie-tap --version
```

正式版使用 `npm update -g cookie-tap`。本地 `.tgz` 不会从 GitHub 自动更新，需手动安装新版文件，或改用 npm registry 安装。

## 🔌 连接 Agent

1. 扩展默认选择「本地 MCP」；原先已经配置过服务端的用户需要在「设置」手动切换。
2. 创建策略，授予目标网站权限，再创建密钥并绑定策略。配置时无需服务在线。
3. 在密钥菜单选择「复制 MCP 配置」，粘贴到 Agent 的 MCP 设置。手动配置可参考下面的示例，替换为扩展生成的完整密钥。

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

4. 重新加载 Agent 的 MCP 配置。Agent 启动中继后，扩展会自动重连，也可点击「重新连接」。

不同 Agent 的配置格式可能不同，`command` 和环境变量保持一致即可。GUI 应用找不到全局命令时，将 `command` 改为 `which cookie-tap`（Windows 用 `where cookie-tap`）输出的绝对路径。

**MCP 必须运行在浏览器所在的电脑上。** 云端、SSH、容器或 WSL 的回环地址通常指向另一个环境，需要单独配置连接方案。

每个 MCP 实例只使用配置中的一个密钥，工具调用不能更换它。不同 Agent 可使用不同密钥，分别管理权限和有效期。更换密钥后重启对应 MCP 实例。

## 工具

| 工具 | 参数与行为 |
| --- | --- |
| `get_status` | 无参数；查看当前密钥对应浏览器的在线、暂停状态 |
| `pull_cookies` | 可选 `policy`，填绑定策略 ID 或名称；不传则执行全部启用的绑定策略 |
| `set_cookie` | `policyId` 或 `policy` 二选一，加 `cookie` 对象；策略须允许写入 |

读取结果沿用 HTTP 的 browser + results 结构，同时返回 MCP 文本和 structuredContent。数组节点仍保存在一条结果的 value 中，不展平。Cookie 属性、字段、写入参数和策略边界见[接口文档](api.md)。

读取示例：

```json
{"policy":"替换为策略 ID 或名称"}
```

写入示例：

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

工具操作仍受密钥启用、过期、撤销、策略匹配、网站授权和暂停状态限制。写入不自动重试；返回 SET_STATUS_UNKNOWN 时，先读取确认实际状态。

## 自动连接和生命周期

- MCP 与宿主通过 stdio 通信；stdout 只包含 MCP 消息，启动错误写入 stderr。
- 中继只监听 `127.0.0.1:17877`，验证固定 Host 并拒绝网页访问 Cookie 接口。首次启动时，扩展与中继通过 key 的 HMAC-SHA256 随机挑战双向证明身份，不在连接中发送 key 明文；无需另配 TAP_TOKEN 或配对码。
- 每个 key 的注册单独证明持有该 key；每次读写也由目标 key 签名，绑定本次连接、完整请求体、时间戳和唯一请求 ID。扩展拒绝未签名、跨 key、跨连接和重复请求，避免一个低权限 key 被用于调用其他 key。
- 每个 MCP 进程通过私有控制文件取得中继身份，并建立有期限的内存租约。控制接口拒绝所有带 Origin 的请求，不向扩展公开控制凭证。
- 多个 MCP 进程共享中继。关闭最先启动中继的 Agent，不会中断其他 Agent；中继崩溃后，存活的 MCP 可在调用或心跳时重新拉起它。
- 正常关闭最后一个 MCP 后，中继等待 30 秒退出。客户端被强杀时，先等待最多 20 秒租约过期，再开始空闲计时。扩展显示等待 Agent，下次自动恢复。
- 不同版本不会自动替换正在使用的中继；升级时关闭全部旧 MCP，等待旧中继退出，再启动新版。

## 环境变量

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| COOKIETAP_KEY | 必填 | 扩展生成的完整 ct_… 访问密钥，只在 MCP 配置中提供 |
| COOKIETAP_RELAY_PORT | 17877 | 本机中继端口；修改时同步设置扩展「本机中继端口」 |
| COOKIETAP_STATE_DIR | 当前用户配置目录 / CookieTap / mcp | 私有控制文件与 SQLite 审计的目录 |
| COOKIETAP_IDLE_TIMEOUT | 30s | 无客户端后的退出等待，范围 1s–1h |

默认用户配置目录由操作系统确定：macOS 为 `~/Library/Application Support`，Linux 通常为 `~/.config`，Windows 为 `%AppData%`。控制文件为 `relay-端口.json`，审计库为 `audit-端口.db`。POSIX 下目录权限为 700，控制文件为 600。不要把控制文件内容发到日志或分享给其他人。

MCP 宿主会自行保存配置中的 key；中继只在有效租约内存中暂存它以完成双向校验，不写入控制文件或审计。Cookie 只经过当前请求。工具返回的完整 Cookie 可能进入 Agent 的模型上下文、工具记录或提供方保存的历史；需要按该宿主的数据保留设置管理。详见[隐私说明](privacy.md)。

## 🔎 常见问题

| 现象 | 处理 |
| --- | --- |
| 等待 Agent 启动 | 检查宿主是否启用此 MCP、命令路径和启动错误；扩展可点重新连接 |
| MCP 密钥未匹配 / INVALID_KEY | 核对 key 属于当前浏览器，且已启用、未过期、绑定策略；首次调用时等待扩展登记完成 |
| 端口被占用 | 同时修改 MCP 的 COOKIETAP_RELAY_PORT 和扩展端口；不自动终止其他服务 |
| 升级后提示其他版本正在运行 | 关闭旧宿主或会话，等待中继自动退出后重试 |
| 工具调用失败 | 查看工具返回的错误码；策略边界与 HTTP 相同，不会通过 MCP 绕过 |

HTTP、Docker 和远程模式继续使用[部署指南](deployment.md)，在扩展选择「HTTP / 远程服务」并配置地址与 TAP_TOKEN。
