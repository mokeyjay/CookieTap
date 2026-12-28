# 接口文档

简体中文 | [English](en/api.md) · [文档目录](README.md)

CookieTap 提供简洁的 HTTP JSON 接口，给脚本、后端服务或 Agent 调用。本地默认地址为 `http://127.0.0.1:8787`，远程部署请使用你的 HTTPS 地址。

## 接口一览

| 方法 | 路径 | 认证方式 | 用途 |
| --- | --- | --- | --- |
| `GET` | `/healthz` | 无需认证 | 服务健康与协议版本检查 |
| `GET` | `/api/v1/status` | 访问密钥 | 查看浏览器在线与暂停状态 |
| `GET` | `/api/v1/pull` | 访问密钥 | 按绑定策略实时读取 Cookie |
| `POST` | `/api/v1/set` | 访问密钥 | 按允许写入的策略设置单个 Cookie |

## 调用约定

- **认证方式**：把扩展生成的完整 `ct_…` 访问密钥放在请求头 `Authorization: Bearer <密钥>` 里（注意不是 `TAP_TOKEN`，也不接受 URL 参数传密钥）
- **请求限制**：所有 Cookie / 状态接口都拒绝普通网页直接 `fetch`（带 `Origin` 请求头会被拒绝），响应统一禁止缓存
- **时间单位**：Cookie 过期时间用 **Unix 秒**，密钥过期时间和审计日志时间用 **Unix 毫秒**
- **错误处理**：所有错误响应统一返回 `{"error":{"code":"...","message":"..."}}`，代码判断请以 `error.code` 为准（不受扩展界面语言影响）

> [!NOTE]
> `GET /healthz` 无需认证，返回 `{"ok":true,"service":"CookieTap","protocol":1}`，不会暴露任何浏览器、密钥或 Cookie 信息。

---

## GET /api/v1/pull

按当前密钥绑定的策略实时读取 Cookie。不传参数时会执行全部已启用的绑定策略，并合并返回结果；已禁用的策略和未授权网站会自动跳过，并在 `policies` 中说明。

| Query 参数 | 类型 | 说明 |
| --- | --- | --- |
| `policy` | string，可选 | 按绑定策略的 ID 或名称筛选（最长 128 字符）；留空表示不筛选 |

> [!TIP]
> 如果存在同名策略，按名称筛选会把它们全部查出来；想精确指定某一条，传策略 ID 即可。传入重复或未知 Query 参数会返回 `400 INVALID_PARAM`。

### 请求示例

```sh
# 执行全部已启用的绑定策略
curl --fail-with-body http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY"

# 按策略 ID 或名称筛选
curl --fail-with-body --get http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  --data-urlencode 'policy=替换为策略ID'
```

### 响应示例

```json
{
  "browser": { "id": "browser-id", "alias": "Chrome 147.0.1" },
  "results": [
    {
      "policyId": "policy-id",
      "policyName": "示例会话",
      "type": "cookie",
      "name": "session",
      "domain": "app.example.com",
      "path": "/",
      "value": "example-value",
      "expirationDate": null,
      "size": 20,
      "httpOnly": true,
      "secure": true,
      "session": true,
      "hostOnly": true,
      "sameSite": "lax",
      "storeId": "0"
    }
  ],
  "policies": [
    { "policyId": "policy-id", "policyName": "示例会话", "status": "ok" }
  ]
}
```

### 字段说明

| 字段 | 含义 |
| --- | --- |
| `policyId` / `policyName` | 命中的策略 ID 和名称 |
| `type` | `cookie`（原始字符串）或 `json_extract`（JSONPath 提取值） |
| `name` / `domain` / `path` | Cookie 自身的名称、域名和路径 |
| `value` | 原始字符串，或单个 JSONPath 提取节点（保留原 JSON 类型） |
| `expirationDate` | 过期时间戳（Unix 秒）；会话 Cookie 为 `null` |
| `size` | 原始名称与值的 UTF-8 字节总长（JSONPath 提取后仍反映原 Cookie 大小） |
| `httpOnly` / `secure` | `HttpOnly` 与 `Secure` 标记 |
| `session` / `hostOnly` | 是否为会话 Cookie、是否仅限当前主机 |
| `sameSite` | `lax`、`strict`、`no_restriction`（即 None）或 `unspecified` |
| `storeId` | 浏览器 Cookie 存储区标识（仅操作默认存储） |
| `partitionKey` | 仅分区（CHIPS）Cookie 返回，值为所属的顶级网站；同名时普通 Cookie 排在前面 |

**返回细节：**

- 没命中任何 Cookie 时返回 HTTP 200 和 `results: []`，原因见 [策略状态](#策略状态)
- `type=cookie` 时原值永远作为字符串返回，即使内容长得像 JSON 也不会自动解析
- `type=json_extract` 时，如果命中的是一个数组节点（包括空数组），整组会作为一条结果的 `value` 返回，不会强行拆散
- 提取到 `0`、`false`、`""`、`null`、`{}`、`[]` 都算有效命中
- 同一个 Cookie 命中多条策略时各自保留，不会按名称互相覆盖
- 完全相同的并发读取会自动合并，只向浏览器请求一次，完成后立即释放，不做缓存；每次调用仍单独记审计日志

### 策略状态

`policies` 说明本次执行的每条策略的结果，每项包含 `policyId`、`policyName` 和 `status`。它不会透露 Cookie 名称或值；连接旧版扩展时会省略该字段。

| `status` | 含义 |
| --- | --- |
| `ok` | 至少返回一条结果 |
| `no_match` | 没有符合条件的 Cookie，可能是用户尚未登录 |
| `extract_failed` | 找到了 Cookie，但未能解码、解析 JSON 或提取到符合条件的值；JSONPath 超过遍历或命中上限时也返回此状态，该策略不返回任何结果 |
| `not_authorized` | 浏览器尚未完整授予该策略的网站权限，且没有读到结果 |
| `disabled` | 策略已停用 |

### 读取错误码

| HTTP | `error.code` | 含义 |
| --- | --- | --- |
| `400` | `INVALID_PARAM` | 请求参数非法、重复或包含不支持的参数 |
| `401` | `INVALID_KEY` | 密钥缺失、无效、已撤销或已过期（服务端刚重启尚未重新注册也会返回） |
| `403` | `POLICY_DENIED` | 指定的策略不在当前密钥的绑定范围内 |
| `403` | `ORIGIN_DENIED` | 网页直接发起的请求被拒绝 |
| `429` | `BUSY` | 该浏览器当前并发读取数达到上限 |
| `502` | `EXTENSION_ERROR` / `INVALID_RESPONSE` / `RESULT_LIMIT` | 扩展读取出错、回包异常或命中数超出上限 |
| `503` | `BROWSER_OFFLINE` | 浏览器已离线且超过重连宽限期 |
| `503` | `BROWSER_PAUSED` | 浏览器当前处于暂停状态 |
| `503` | `BROWSER_CHANGED` | 读取过程中浏览器状态发生变化（如暂停或修改了策略），可重新请求 |
| `504` | `PULL_TIMEOUT` | 浏览器在线但未在超时时间内返回 |

---

## GET /api/v1/status

查询当前密钥关联浏览器的连接与暂停状态，不会触发 Cookie 读取。

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/status \
  -H "Authorization: Bearer $COOKIETAP_KEY"
```

```json
{
  "online": true,
  "paused": false,
  "browser": {
    "id": "browser-id",
    "alias": "Chrome 147.0.1",
    "state": "online"
  },
  "policies": [
    { "id": "policy-id", "name": "示例会话", "type": "cookie", "enabled": true, "allowWrite": false }
  ]
}
```

- `policies` 列出该密钥绑定的策略，可用于选择 `policy` 参数；不包含匹配条件
- `online` 和 `paused` 相互独立：浏览器可以处于「在线但已暂停」
- `browser.state` 取值为 `online`、`reconnecting`、`offline` 或 `paused`（暂停时优先显示为 `paused`）
- 已知密钥离线时仍返回 `200`；服务端刚重启、扩展尚未重新注册前会返回 `401`

---

## POST /api/v1/set

往当前浏览器写入单个原始 Cookie。要求 `Content-Type: application/json`，且目标策略必须在 **高级** 页签中显式开启 **允许写入 Cookie**。

### 请求示例

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/set \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"policyId":"替换为策略ID","cookie":{"url":"https://app.example.com/","name":"session","value":"new-value","httpOnly":true}}'
```

完整字段示例：

```json
{
  "policy": "本地会话",
  "cookie": {
    "url": "https://app.example.com/",
    "name": "session",
    "value": "new-value",
    "path": "/",
    "httpOnly": true,
    "secure": true,
    "sameSite": "lax",
    "expirationDate": 2000000000
  }
}
```

### 请求字段

| 字段 | 类型 | 必填 / 默认值 |
| --- | --- | --- |
| `policyId` / `policy` | string | **二选一**。`policyId` 填策略 ID；`policy` 可填 ID 或唯一名称（重名时请用 ID） |
| `cookie` | object | 必填 |
| `cookie.url` | string | 必填，HTTP(S) 地址，不能带账号密码、Query 参数或 `#` 片段 |
| `cookie.name` | string | 必填，合法 Cookie 名称，最多 256 字节 |
| `cookie.value` | string | 必填，原始字符串（允许空串），不会自动编码或序列化 |
| `cookie.domain` | string | 可选。省略时写入 host-only Cookie；显式填写时写入 Domain Cookie |
| `cookie.path` | string | 默认 `/`，必须以 `/` 开头 |
| `cookie.secure` | boolean | 默认跟随 URL 是否为 HTTPS |
| `cookie.httpOnly` | boolean | 默认 `false` |
| `cookie.sameSite` | string | 默认 `lax`，可选 `lax` / `strict` / `no_restriction` / `unspecified` |
| `cookie.expirationDate` | number | 可选，未来的 Unix 秒时间戳；省略时写入会话 Cookie |

### 校验与边界

- **严格校验**：请求体上限 64 KiB，Cookie 名称与值合计最多 4096 字节；不允许未知字段、额外 Query 参数、非字符串值和非法控制字符
- **全条件匹配**：待写入的 Cookie 必须满足策略的域名、路径、名称、原值、JSONPath 条件以及已授予的网站权限
- **域名权限收紧**：显式指定 `domain` 时，网站授权必须覆盖整个目标域（单个子域的精确授权不能用来写父域 Cookie）；`sameSite: "no_restriction"` 需要 HTTPS 和 `secure: true`
- **功能边界**：只按原值写入单个默认 Cookie，不支持反向编辑 JSON 中的某个字段，也不支持删除或批量写入

成功时返回 `{"browser": {...}, "cookie": {...}}`，其中的 `cookie` 为浏览器实际写入后的完整属性。

> [!WARNING]
> **写入不会合并，也不会自动重试。**
> 如果请求发出后遇到超时、断线或状态变更，接口会返回 `SET_STATUS_UNKNOWN`（HTTP `504` / `502` / `409`）。这种情况下 Cookie **可能已经写入成功**，请先调用 `/api/v1/pull` 确认，不要直接重试。

其他写入相关错误码：

- `400 INVALID_COOKIE`：Cookie 参数格式或范围不合法
- `403 POLICY_DENIED` / `HOST_PERMISSION_REQUIRED`：策略未开启写入、不在密钥范围内，或缺少网站授权
- `408 REQUEST_CANCELLED`：分发到浏览器前请求已被取消（尚未写入）
- `409 BROWSER_CHANGED`：浏览器执行写入前检测到状态变化（尚未写入）
- `502 SET_FAILED`：浏览器写入失败
- `404 NOT_FOUND` / `405 METHOD_NOT_ALLOWED`：路径不存在或 HTTP 方法错误

---

## 匹配规则与限制

规则直接比对 Cookie 自身的域名、路径、名称和原值，所有非空条件按「且（AND）」依次检查。域名不区分大小写，其余字段默认区分大小写，可单独关闭。

| 模式 | 含义 |
| --- | --- |
| `exact`（精确） | 完整字符串一致 |
| `prefix`（前缀） | 以指定内容开头 |
| `suffix`（后缀） | 以指定内容结尾 |
| `contains`（包含） | 包含指定内容 |
| `list`（指定名称） | 等于列表中的任意一个，用逗号或空格分隔；仅用于 Cookie 名称 |
| `site`（网站及子域名） | 忽略前导点，匹配该域名及其所有子域名；仅用于域名 |
| `host`（仅这个域名） | 忽略前导点，只匹配该域名；仅用于域名 |
| `regex`（正则） | 安全线性正则查找（需要整串匹配请加 `^` / `$`，不支持回溯引用等高风险语法） |

### JSONPath 语法

支持常用的安全子集，不执行任何 JavaScript 或脚本表达式：

```text
$.data.access_token
$['data']['access.token']
$.tokens[0]
$.tokens[-1]
$.tokens[0,2]
$.tokens[*].value
$.tokens[0:10:2]
$.tokens[::-1]
$..access_token
$.items[?(@.enabled == true && @.score >= 10)].token
$.items[?@.token].token
```

- 筛选条件支持 `== != < <= > >=`、`&& || !`、括号和字段存在性判断，不做隐式类型转换（缺失字段不等于 `null`）
- 默认先做 URL 解码再解析 JSON，可选不解码、Base64 / Base64url、URL 后 Base64
- 解码失败、非合法 JSON 或未命中节点会跳过该 Cookie；超出遍历或结果上限时整次报错，不会截断返回半份数据
- 对提取出的对象或数组做二次匹配时，会按紧凑 JSON 字符串匹配

### 系统上限

- **单浏览器配置**：最多 128 条策略、256 个密钥、每个密钥最多绑 64 条策略、每条策略最多 32 条网站范围
- **表达式限制**：单条匹配规则最长 1024 字符；JSONPath 最长 512 字符、最多 64 步、最多遍历 10000 个节点
- **单次响应**：最多返回 1000 条结果，结果 JSON 上限 1 MB
- **服务端规模**：最多同时记录 128 个浏览器、4096 条密钥元数据、单浏览器最多 64 个并发读取
- **超时默认值**：断线重连宽限期 3 秒，读写超时 5 秒（可通过环境变量或启动参数调整）

---

## 审计与连接机制说明

- 每条审计记录只保存时间、密钥名称快照、操作类型（读取 / 写入）、涉及的 Cookie 名称、匹配策略名称、调用方 IP、状态和耗时，**绝不记录任何 Cookie 值或密钥明文**
- 密钥改名或删除后，历史记录里的名称快照依然保留
- 服务端不保存日志：记录生成后推送给该密钥所属的浏览器扩展，由扩展本地保存，每个浏览器只能看到经过自己的调用
- 扩展连接服务端时如果 `TAP_TOKEN` 错误，会停止重试并提示检查配置；遇到普通网络抖动则会按退避间隔自动重连
- 只要发生连接替换、修改策略、暂停浏览器或撤销密钥，仍在处理中的旧请求结果都会被安全丢弃
