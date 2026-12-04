# 接口文档

简体中文 | [English](en/api.md) · [文档目录](README.md)

默认 Base URL 为 `http://127.0.0.1:8787`；远程调用使用部署地址的 HTTPS。接口供终端脚本、服务或 Agent 使用，不用于普通网页直接 fetch。所有时间单位以各字段定义为准：Cookie 过期是 Unix 秒，审计和密钥过期是 Unix 毫秒。

| 方法 | 路径 | 认证 | 用途 |
| --- | --- | --- | --- |
| GET | /healthz | 无 | 服务就绪与协议检查 |
| GET | /api/v1/status | 访问密钥 | 浏览器连接和暂停状态 |
| GET | /api/v1/pull | 访问密钥 | 按绑定策略读取 Cookie |
| POST | /api/v1/set | 访问密钥 | 按明确允许写入的策略设置一个 Cookie |

## 凭证与访问

浏览器 WS 使用 TAP_TOKEN 首帧认证，Agent HTTP 使用扩展生成的访问密钥。HTTP 密钥只能放入 `Authorization: Bearer <密钥>`，不接受 Query 凭证。所有 API 响应禁止缓存，错误体不回显凭证或 Cookie。HTTP API 拒绝网页 Origin；正常的服务端脚本不发送此 Header。

以下示例中的 `COOKIETAP_KEY` 代表完整 `ct_…` 密钥，不是 TAP_TOKEN。请求/响应采用 JSON；界面语言不改变协议字段、错误码和服务端错误消息，调用方应判断 `error.code`。

`GET /healthz` 为无凭证就绪探测，返回 `{"ok":true,"service":"CookieTap","protocol":1}`，不泄露浏览器、密钥或 Cookie。仅此接口允许扩展 Origin 跨域检查；Cookie 与状态接口继续拒绝所有 Origin。

## GET /api/v1/pull

不传 `policy` 时执行当前密钥绑定的所有已启用策略，合并各策略的命中条目；禁用策略及未授权网站范围跳过。可选 `policy` 按绑定策略的 ID 或名称筛选。同名策略按名称筛选时均会命中，精确选择请使用策略 ID。不提供浏览器选择和格式选择。

| Query | 类型 | 规则 |
| --- | --- | --- |
| policy | string，可选 | 单个策略 ID 或名称，最长 128 字符；空值等同不筛选 |

重复 `policy` 或其他 Query 参数返回 `400 INVALID_PARAM`。省略筛选：

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY"
```

按名称或 ID 筛选时使用 URL 编码：

```sh
curl --fail-with-body --get http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  --data-urlencode 'policy=替换为策略ID'
```

成功响应固定为 `browser` 对象与 `results` 数组，条目包含 `policyId`、`policyName`、`type`、`name`、`domain`、`path`、`value`。

```json
{
  "browser": { "id": "browser-id", "alias": "Chrome 147.0.1" },
  "results": [{
    "policyId": "policy-id", "policyName": "示例会话", "type": "cookie",
    "name": "session", "domain": "app.example.com", "path": "/", "value": "example-value",
    "expirationDate": null, "size": 20, "httpOnly": true, "secure": true,
    "session": true, "hostOnly": true, "sameSite": "lax", "storeId": "0"
  }]
}
```

每个条目还包含原始 Cookie 的属性：

| 字段 | 含义 |
| --- | --- |
| expirationDate | Unix 秒时间戳；会话 Cookie 为 null |
| size | 原始名称与值的 UTF-8 字节数，不含属性或 HTTP 头；JSONPath 提取后仍为原 Cookie 大小 |
| httpOnly / secure | HttpOnly 与 Secure 标志 |
| session / hostOnly | 是否为会话 Cookie、是否仅限当前主机 |
| sameSite | lax / strict / no_restriction（None）/ unspecified |
| storeId | 浏览器 Cookie store 标识 |

path、domain 为 Cookie 自身属性。属性与时间单位沿用 [Chrome Cookie API](https://developer.chrome.com/docs/extensions/reference/api/cookies)；当前仍只操作默认、非分区的 Cookie store。

- `type=cookie`：`value` 是 Cookie 的原始字符串，不隐式解析 JSON。
- `type=json_extract`：`value` 是单个 JSONPath 节点，保留原 JSON 类型。
- 命中数组节点：只产生一个条目，数组保存在 `value`，包括空数组。
- 命中多个节点或多个 Cookie：多个独立条目，不将 Cookie 名称作为唯一键，不覆盖同名项。
- 未命中：HTTP 200，`results: []`。
- 同一 Cookie 命中多个策略时保留各自条目，通过 policyId、domain、path 识别来源。
- 数字 0、false、空字符串、null、空对象和空数组都是有效提取值，不等于未命中。

错误体固定为 `{"error":{"code":"...","message":"..."}}`。

| HTTP | code | 含义 |
| --- | --- | --- |
| 400 | INVALID_PARAM | 非法参数或已移除的格式选择等参数 |
| 401 | INVALID_KEY | 未提供、未知、撤销或过期密钥；服务端重启后尚未重新登记也属于未知 |
| 403 | POLICY_DENIED | 策略不在当前密钥范围 |
| 403 | ORIGIN_DENIED | 网页直接访问 HTTP API |
| 429 | BUSY | 浏览器在途读取达到上限 |
| 500 | AUDIT_ERROR | 审计写入失败；不交付未成功审计的 Cookie 结果 |
| 502 | EXTENSION_ERROR / INVALID_RESPONSE / RESULT_LIMIT | 扩展读取失败、响应不合法或结果超过上限 |
| 503 | BROWSER_OFFLINE | 浏览器离线，闪断窗口结束 |
| 503 | BROWSER_PAUSED | 当前浏览器暂停，不等待闪断窗口 |
| 503 | BROWSER_CHANGED | 在途读取期间状态代次改变，丢弃旧结果，调用方可重新发起请求 |
| 504 | PULL_TIMEOUT | 浏览器在线但未及时返回 |

同一个密钥、相同筛选条件、同一连接和状态代次的在途请求使用 Singleflight 合并；完成即释放，不缓存 Cookie。每个 HTTP 调用分别审计。

## GET /api/v1/status

携带同一访问密钥，返回 `online`、`paused` 和 `browser: {id, alias, state}`。`online` 表示已完成认证和注册的连接，`paused` 独立表示隐私暂停；浏览器可以在线但暂停。已知密钥离线返回 200，服务端重启后尚未注册返回 401。

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/status \
  -H "Authorization: Bearer $COOKIETAP_KEY"
```

```json
{"online":true,"paused":false,"browser":{"id":"browser-id","alias":"Chrome 147.0.1","state":"online"}}
```

`browser.state` 为 `online`、`reconnecting`、`offline` 或 `paused`。暂停优先显示为 paused；online 布尔值仍独立反映连接。状态查询不读取 Cookie。

## POST /api/v1/set

使用相同 Bearer 密钥，Content-Type 为 application/json，一次设置一个 Cookie：

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/set \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"policyId":"替换为策略ID","cookie":{"url":"https://app.example.com/","name":"session","value":"new-value","httpOnly":true}}'
```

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

| JSON 字段 | 类型 | 必填 / 默认值 |
| --- | --- | --- |
| policyId / policy | string | 二选一；policyId 为 ID，policy 可为 ID 或唯一名称 |
| cookie | object | 必填 |
| cookie.url | string | 必填，HTTP(S) URL，不含账号、Query 或 fragment |
| cookie.name | string | 必填，Cookie token 名称，最多 256 字节 |
| cookie.value | string | 必填，允许空串；原始字符串，不隐式序列化或编码 |
| cookie.domain | string | 可选，省略为 host-only；显式指定为 Domain Cookie |
| cookie.path | string | 默认 /，必须以 / 开头 |
| cookie.secure | boolean | 默认随 URL 是否 HTTPS |
| cookie.httpOnly | boolean | 默认 false |
| cookie.sameSite | string | 默认 lax；支持 lax / strict / no_restriction / unspecified |
| cookie.expirationDate | number | 可选，将来的 Unix 秒；省略为会话 Cookie |

拒绝未知 JSON 字段、Query 参数、多份 JSON，以及 null / 非字符串的 cookie.value；不支持的 Cookie 控制字符或分号也被拒绝。

- policy 支持当前密钥绑定的策略名称或 ID；也可用 policyId 明确指定 ID，两者只填一个。同名策略须改用 ID。
- 先在策略「高级」页中开启「允许写入 Cookie」，默认关闭。目标同时满足域名、路径、名称、原值、JSONPath/二次匹配及已授予网站权限；暂停、禁用、过期或撤销密钥时拒绝写入。
- url、name、value 必填，值为原始字符串。路径默认 `/`；Secure 默认取决于 HTTPS；HttpOnly 默认 false；SameSite 默认 lax。省略 expirationDate 为会话 Cookie，指定时为将来的 Unix 秒时间戳。接口不逆向修改 JSONPath 节点，不提供删除操作。
- 省略 domain 创建 host-only Cookie；指定 domain 时需覆盖整个 Cookie 域范围的授权，不能用单个子域精确授权写父域。SameSite=None 需要 HTTPS 与 Secure。
- 请求上限 64 KiB，名称和值合计最多 4096 个 UTF-8 字节；不支持任意 storeId 或 partitionKey。浏览器可能限制过期时间，响应返回实际属性。

成功响应为 `{"browser":{...},"cookie":{"name":"session","value":"new-value","domain":"app.example.com","path":"/",...}}`，cookie 包含实际写入值及上述属性。

额外错误码：400 INVALID_COOKIE、403 POLICY_DENIED / HOST_PERMISSION_REQUIRED、502 SET_FAILED。写入不合并、不自动重发。分发后超时、断线或连接状态变化返回 SET_STATUS_UNKNOWN（504 / 502 / 409），此时 Cookie 可能已写入，应先 Pull 确认；500 AUDIT_ERROR 同样需要确认实际状态。审计记录操作类型和 Cookie 名称，不记录请求值或响应值。

写入分发前取消可返回 `408 REQUEST_CANCELLED`；扩展在写入前检测到状态变化可返回 `409 BROWSER_CHANGED`。这些与已分发后结果不确定的 `SET_STATUS_UNKNOWN` 不同。无论读取或写入，错误方法为 `405 METHOD_NOT_ALLOWED`，未知路径为 `404 NOT_FOUND`。

## 策略规则

字段直接匹配 Cookie 元数据：域名、路径、名称和原始值。所有非空字段为 AND，依次短路；JSONPath 在基础匹配后执行，提取值可再用同一套原语筛选。域名忽略大小写，其他字段默认区分大小写，也可按字段关闭。

| 模式 | 含义 |
| --- | --- |
| exact | 完整字符串相同 |
| prefix | 以指定字符串开始 |
| suffix | 以指定字符串结束 |
| contains | 包含指定关键字 |
| regex | RE2 正则查找；需要完整匹配时添加 `^` / `$` |

正则是 RE2JS 的安全语法，不支持回溯引用和未启用的断言扩展。Cookie 域名可能含前导点；例如后缀 `.example.com` 不会匹配没有前导点的 `example.com`，这是字段字面匹配，不是 URL 适用范围推导。

### JSONPath 安全子集

支持的例子：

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

支持 `== != < <= > >=`、`&& || !`、括号与路径存在性筛选；不进行隐式类型转换。不存在的字段不会被当成 JSON null。禁止 JS 函数、脚本算术、eval 与远程代码，不支持 JSONPath 函数扩展，也不宣称实现完整 RFC 9535。

默认先 URL 解码再解析 JSON，可选不解码、Base64/Base64url、URL 后 Base64。解码或 JSON 解析失败、路径未命中均跳过该 Cookie；有效文档超过遍历/结果上限则整次失败，不截断或泄露半份结果。对象或数组做提取值二次匹配时使用紧凑 JSON 字符串。

### 限制

- 最多 128 条本地策略、256 个密钥/浏览器、64 条策略/密钥、32 个授权 origin/策略。
- 匹配 pattern 最长 1024 字符，JSONPath 最长 512 字符、64 步、10000 次节点访问。
- 单次最多 1000 个结果，扩展发送的结果 JSON 最多 1MB；服务端 WS 帧上限 2MB。
- 服务端保留最多 128 个浏览器、4096 个密钥元数据；每浏览器最多 64 个不同的在途 Pull。
- 闪断窗口默认自断线起 3 秒，Pull 超时默认 5 秒，可用环境变量或 CLI 调整。

## 审计协议

通过已认证 WS 发送 `audit.query`，支持 `keyName` 名称关键字、状态、时间 `[from,to)`、offset 和 limit（最多 200 条）；内部协议保留完整 `keyHashes` 筛选。服务端始终从认证连接取 browserId，忽略请求中指定的其他浏览器身份。

记录中的 `keyName` 为调用时的密钥名称快照，密钥删除或改名后仍保留。界面只显示名称，不显示哈希或提供复制哈希入口；旧记录没有名称时显示「历史密钥」。

operation 为 pull（读取）或 set（写入），界面据此区分操作。旧记录没有该字段时按读取展示。

认证失败使用 `auth.err` 与 `INVALID_TAP_TOKEN`，并以 WS 1008 / INVALID_TAP_TOKEN 关闭；扩展停止自动尝试，等待用户填写新密码。网络闪断使用指数退避重连，连接替换、策略修改、暂停和密钥撤销都会阻止旧结果交付。
