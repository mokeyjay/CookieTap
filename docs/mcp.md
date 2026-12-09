# 本地 MCP 指南

简体中文 | [English](en/mcp.md) · [文档目录](README.md)

CookieTap 的本地 MCP 包由 Agent 宿主自动启动，通过 stdio 提供工具，并自动启动或复用本机共享中继。扩展使用 WebSocket 连接中继；策略、网站授权和 Cookie 操作都在扩展执行。多个 Agent、会话或浏览器可共用中继，每个 key 仍只绑定一个浏览器。

## 安装

npm 包名为 `cookie-tap`，安装后提供 `cookie-tap` 命令。需要 Node.js 22+ 和 npm。首次发布完成后，从 npm 官方 registry 安装：

```sh
npm install -g cookie-tap
cookie-tap --version
```

首次发布前，请使用下方的源码构建与本地安装方式。包内提供 macOS、Linux、Windows 的 x64 / arm64 六种原生程序，无 postinstall、运行时下载、Go 依赖或开机服务注册。浏览器扩展需要单独安装：从 GitHub Release 下载并解压扩展 ZIP，然后在 Chrome / Edge 扩展管理页开启开发者模式，加载解压后的目录。

从源码生成扩展和完整安装包：

```sh
npm --prefix extension ci
make build mcp
npm install -g ./dist/cookie-tap-0.1.0.tgz
```

这一步需要 [开发环境](development.md)。产物为 `dist/extension`、扩展 ZIP 和 `dist/cookie-tap-0.1.0.tgz`；文件名中的版本来自根目录 version.json，安装时使用实际版本。将扩展目录加载到 Chrome / Edge 开发者模式。

### 更新与旧包迁移

从 registry 安装后，通过 npm 更新到 `latest` 对应的正式版本：

```sh
npm update -g cookie-tap
cookie-tap --version
```

更新前关闭使用 CookieTap 的 MCP 实例，等待共享中继退出，再更新并重新启动 Agent。正常关闭后默认等待 30 秒；异常终止还可能需要等待租约过期。扩展需要另行更新并在浏览器扩展管理页重新加载；npm 不更新扩展。

如果曾安装旧包名 `cookietap` 的本地 `.tgz`，先执行 `npm uninstall -g cookietap`，再安装 `cookie-tap`。旧 MCP 配置的 `command` 从 `cookietap-mcp` 改为 `cookie-tap`，也可从扩展重新复制配置；已有 key 继续使用。安装本地 `.tgz` 不会让 npm 从 GitHub Release 自动发现新版本；后续请改用 registry 安装，或手动安装新版 `.tgz`。

## Agent 配置

1. 扩展默认选择「本地 MCP」；原先已经配置过服务端的用户需要在「设置」手动切换。
2. 创建策略，授予目标网站权限，再创建 key 并绑定策略。无需服务在线即可完成。
3. 从密钥菜单「复制 MCP 配置」，或手动填写以下配置。示例 key 必须替换成扩展生成的完整值。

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

4. 按 MCP 宿主要求重新加载配置。宿主会启动 MCP，本机中继随后启动，扩展自动退避重连；可点「重新连接」立即尝试。

上面是采用 mcpServers 的通用 JSON 示例；具体宿主的配置格式可能不同，但命令和环境变量保持一致。GUI 应用可能没有 npm 全局命令的 PATH，必要时把 command 改成 `which cookie-tap`（Windows 使用 `where cookie-tap`）输出的绝对路径。宿主必须在浏览器所在电脑上执行 MCP；云端、SSH、容器或 WSL 内的回环地址通常不是宿主电脑，需要另行部署连接方案。

每个 MCP 实例只使用配置中的一个 key，工具没有 key 覆盖参数。为不同 Agent 创建不同 key 即可分别控制策略、有效期和撤销。更换配置 key 后重新启动相应 MCP 实例。

## 工具

| 工具 | 参数与行为 |
| --- | --- |
| get_status | 无参数；查询此 key 对应浏览器的在线、暂停状态 |
| pull_cookies | 可选 policy，接受绑定策略 ID 或名称；不传则执行全部启用的绑定策略 |
| set_cookie | policyId 或 policy 二选一，加 cookie 对象；必须是允许写入的绑定策略 |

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

## 排错

| 现象 | 处理 |
| --- | --- |
| 等待 Agent 启动 | 检查宿主是否启用此 MCP、命令路径和启动错误；扩展可点重新连接 |
| MCP 密钥未匹配 / INVALID_KEY | 核对 key 属于当前浏览器，且已启用、未过期、绑定策略；首次调用时等待扩展登记完成 |
| 端口被占用 | 同时修改 MCP 的 COOKIETAP_RELAY_PORT 和扩展端口；不自动终止其他服务 |
| 升级后提示其他版本正在运行 | 关闭旧宿主或会话，等待中继自动退出后重试 |
| 工具调用失败 | 查看工具返回的错误码；策略边界与 HTTP 相同，不会通过 MCP 绕过 |

HTTP、Docker 和远程模式继续使用[部署指南](deployment.md)，在扩展选择「HTTP / 远程服务」并配置地址与 TAP_TOKEN。
