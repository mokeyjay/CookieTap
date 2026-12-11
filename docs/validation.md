# 验证记录

简体中文 | [English](en/validation.md) · [文档目录](README.md)

## 阶段 1：需求与项目初始化

- 已确认从只有 prd.md 的目录开始，本地初始化 Git main 分支。
- 技术栈按用户最终要求固定为 Go，以及 TypeScript + Vite + React + shadcn/ui。
- 实现与小问题决策记录于 implementation-decisions.md；不创建远程仓库或推送。

后续阶段会补充实际测试、构建、浏览器联调及其限制。

## 阶段 2：Go 网关与审计

- go test -race ./...：通过，覆盖单浏览器路由、数组与空值、暂停/撤销在途请求、闪断重连、旧连接替换、超时、Origin 限制、Token 鉴权、跨浏览器注册/日志隔离及 Singleflight。
- SQLite 重新打开后的历史持久化与查询过滤、内存 2000 条环形缓冲：通过。
- go vet ./... 与 go build -o dist/cookietap ./cmd/cookietap：通过。

## 阶段 3：扩展引擎与管理界面

- TypeScript + Vite + React 项目已建立，使用官方 shadcn CLI 生成的 Radix UI 组件。
- npm test：30 项通过，覆盖五种匹配、授权范围、安全正则、JSONPath 选择/筛选/切片、脚本拒绝、数组不展平、有效空值、解码、密钥生成和远程地址强制加密。
- TypeScript 严格类型检查与 Vite 生产构建：通过。
- 测试发现并修复了递归遍历时 reverse 修改原数组的问题，保留原值与顺序的回归验证已通过。
- 本阶段尚不把界面构建成功视为真实浏览器验收；下一阶段单独执行。

## 阶段 4：真实浏览器与容器联调

- 使用 Playwright 自带 Chromium、全新临时配置与虚构站点 Cookie 验证，无个人浏览器参与。
- 实际经过浏览器 HTTP Set-Cookie（包含 HttpOnly）→ chrome.cookies → 本地策略 → WS → Go HTTP，确认返回固定 JSON 结构与 no-store。
- 单个 JSONPath 数组节点保持为一个 value；多个节点形成多个外层 results 条目。预览结果在后台先脱敏。
- Options 策略/密钥创建编辑、Popup 暂停恢复、保存设置不解除暂停、密钥重置/删除、已删除密钥历史查询：通过。
- 两个独立浏览器配置保存不同 Cookie，密钥与审计各自路由/筛选：通过。另用生产 manifest、完全无 host 授权的第三个配置验证静默空结果：通过。
- TAP_TOKEN 替换并重启后所有旧连接与路由失效；两边使用新 Token 重新注册后原密钥恢复；SQLite 历史保留：通过。
- 各浏览器额外连续重连两次；等待超过 30 秒验证 MV3 心跳；关闭浏览器后 status 离线、Pull 返回 503；同一配置重启后身份沿用并重新注册：通过。
- 读取审计数据库验证未出现虚构 Cookie 值、访问密钥明文或 TAP_TOKEN：通过。
- 桌面与 390px 窄屏已截图检查；未发生页面 JavaScript 错误或横向溢出。截图在 dist/screenshots。
- AST 检查生产 JS，不存在全局 eval / Function 动态执行或远程 import；生产 manifest 无固定 host_permissions：通过。
- Docker 镜像实际构建并运行，验证 scratch 单文件、非 root UID 65532、只读根文件系统、真实 WS/HTTP 拉取、健康检查与 SQLite 卷重启保留：通过。
- Docker 测试发现本机随机宿主端口会在 restart 后变化，夹具改为重新读取端口映射；产品 Compose 使用固定端口。

## 验证边界

- 本次真实浏览器验收使用 Chromium 的独立配置，并非在用户日常 Chrome / Edge 中安装。
- 正向读取测试副本仅预授予回环域权限；生产 manifest 的未授权拒绝路径另行验证。原生新增网站权限弹窗的允许与拒绝已在阶段 8 使用独立浏览器验证；商店安装/发布未执行。
- macOS 与 Docker/Linux 已运行；Windows 仅做交叉编译，未在 Windows 主机运行。
- MCP、网页存储与导入导出为 PRD 后续范围；安全 JSONPath 子集与 RE2 正则限制见 implementation-decisions.md、api.md。

## 阶段 5：交付构建

- 最终 make test 与 make build：通过。源码统一格式化后，Go race/vet、30 项扩展测试、严格 TypeScript 检查及生产构建全部通过。
- 生成 macOS ARM64、Linux AMD64/ARM64、Windows AMD64 单文件；file 检查架构正确，两个 Linux 产物为静态 ELF。macOS 原生产物可执行 version 命令。
- 扩展 ZIP 完整性校验通过，内容与最终 dist/extension 逐文件一致，生产 manifest 无固定网站权限，包含第三方许可。
- dist/SHA256SUMS 提供全部二进制和扩展 ZIP 的校验值。第三方许可随扩展、服务端产物和 Docker 镜像提供。
- 提供 make 构建入口、README、API 说明、隐私说明和完整实现决策记录。

## 阶段 6：浅色界面与 shadcn/ui 调整（2026-11-29）

- make test、make build：通过。Go race/vet、30 项扩展测试、严格 TypeScript 检查与生产构建均通过。
- 真实独立 Chromium 验证：侧栏折叠/展开、移动端导航自动关闭、Select 键盘选择、策略/密钥创建编辑、预览清除、密钥显示/遮挡、重新生成确认框取消及确认、删除、Popup 暂停恢复均通过。
- 同时回归真实 HttpOnly Cookie 读取、JSONPath 数组边界、两个浏览器隔离、无授权空结果、TAP_TOKEN 轮换、MV3 心跳和浏览器重启，全部通过；无页面 JavaScript 错误。
- 模拟系统深色设置，管理页与 Popup 仍为浅色；390px 页面与策略弹窗无横向溢出。桌面、Popup、窄屏及策略弹窗截图保存在 dist/screenshots。
- 生产扩展 AST 与权限检查通过。ZIP 完整性与逐文件一致性验证通过，新增依赖许可已随包整理，dist/SHA256SUMS 已更新。
- 本轮修改仅涉及扩展界面、浏览器验收与文档；Docker 运行结果沿用阶段 4 记录。

## 阶段 7：侧栏、读取按钮与默认配置（2026-11-29）

- make test、make build：通过。扩展测试增至 40 项，新增浏览器 UA 识别、完整版本优先、Client Hints 拒绝回退、默认别名与自定义别名处理、并发身份初始化及授权范围推导边界覆盖。
- 独立 Chromium 验收通过：首次默认别名包含浏览器名称与版本；侧栏收起后品牌文字隐藏，展开后恢复；展开与收起状态下 manifest 版本均可见；导航抽屉和 390px 窄屏布局正常。
- Popup 与管理页使用同一暂停／继续按钮，点击后读取状态一致；按钮高度至少 44px；设置保存不解除暂停。
- 新建策略的授权范围随域名及匹配模式更新；手动覆盖后修改域名保持自定义值，点击「自动生成」恢复；不完整关键字不会推导为全网站授权。路径与 Cookie 名称仍默认区分大小写。
- 完整浏览器回归（真实 Cookie、JSONPath、密钥生命周期、浏览器隔离、无授权空结果、Token 轮换、MV3 心跳和重启）通过，无页面 JavaScript 错误。
- 已检查 collapsed.png、policies.png、popup.png、mobile.png；扩展包内容与最终构建一致，校验值更新。未另行重复 Docker 运行测试。

## 阶段 8：自动范围保存授权错误修复（2026-11-29）

- 修复前在独立 Chromium 中复现原始错误：保留自动生成的 `*://127.0.0.1/*`，点击「保存并授权」后显示 `Only permissions specified in the manifest may be requested.`，弹窗无法关闭。
- 使用生产 manifest、零预授权、全新临时浏览器配置测试首次授权，虚构域名范围为 `*://*.cookietap-allow.test/*` 与 `*://*.cookietap-deny.test/*`。实际操作原生弹窗「允许」后，策略保存且权限查询为 true；「拒绝」后，策略保存且权限查询为 false，列表提供授权入口。未访问个人浏览器或真实站点数据。
- 自动化浏览器回归不再把自动范围手动替换成 HTTP。该回归的测试副本只预授予回环域的通配协议权限，生产 manifest 的可选权限保持原样。
- make test、make build：通过。40 项扩展测试、Go race/vet、类型检查及生产扩展检查通过。完整 Cookie 链路与生命周期浏览器回归通过。
- 扩展 ZIP、生产 manifest 与 SHA256SUMS 已更新。现有加载项需要在扩展管理页点击「重新加载」，让新的 manifest 声明生效。

## 阶段 9：密钥名称、连接按钮与启动脚本（2026-11-29）

- Go race/vet 通过：密钥名称快照随调用入库，SQLite 重新打开后仍存在；内存与 SQLite 名称关键字筛选均按浏览器隔离。向 audit.query 伪造其他 browserId 不能切换查询范围，密钥删除后名称历史保留。
- `node tests/start.mjs` 通过：从项目外目录启动、路径包含空格、自动编译、生成并复用 600 权限的接入密码、显式环境变量覆盖、不覆盖旧密码、SQLite 文件创建、实际 WS 鉴权与 SIGTERM 正常退出。
- 独立 Chromium 全链路回归通过：密钥名称列与筛选、删除后历史、跨浏览器名称查询拒绝、复制哈希入口移除、未配置/认证失败时按钮隐藏、暂停/继续及「更多」展开；原有 Cookie、JSONPath、权限、Token 轮换、心跳和重启验收仍通过。
- make test 和 make build 通过：40 项扩展测试、类型检查、生产权限与 AST 检查、跨平台二进制和扩展 ZIP 构建完成。桌面调用记录与窄屏新建策略截图已检查，校验值已更新。此轮未重复 Docker 验收。

## 阶段 10：连接失败反馈与端口诊断（2026-11-29）

- 实机排查 8787：lsof 显示 PID 9161 监听回环地址，复核其工作目录为本项目、可执行程序为 go-build 临时开发服务；健康接口返回 404。SIGTERM 停止后端口释放，没有终止其他服务。
- 真实 Chromium 验证：错误 TAP_TOKEN 进入 auth_error，管理页及 Popup 明确显示错误原因，密码框 aria-invalid=true；暂停/继续按钮隐藏。修正密码后恢复在线并清除错误。
- 将服务地址改为仅提供 HTTP、没有 WS 协议的测试夹具，进入 offline 并提示检查地址、端口及服务启动情况；改回正确地址恢复正常。auth-error.png 已检查。
- 启动脚本实际占用端口回归通过：非零退出，提示「已被占用」及 TAP_LISTEN 更换端口方法，不出现「CookieTap 已启动」。正常启动、密码复用、WS 认证、SQLite 和正常停止继续通过。
- Go race/vet、40 项扩展测试、类型检查、完整 Cookie 与连接生命周期浏览器回归通过；生产包重新构建并更新校验值。此轮未重复 Docker 运行验收。

## 阶段 11：指定端口与 Cookie 属性（2026-11-29）

- start.sh 的 --port、--port= 和位置参数端口均实际启动成功，健康检查与 WS 认证通过，终端显示地址与真正监听端口一致；Go 非法端口及端口覆盖测试通过。
- Pull 使用真实浏览器 Cookie 验证 path、HttpOnly、Secure、Session、HostOnly、SameSite、expirationDate 和 size；单元测试验证 UTF-8 大小与 JSONPath 原始属性保留。

## 阶段 12：策略写入与扩展冷启动（2026-11-29）

- make test：Go race/vet、54 项扩展测试和 TypeScript 检查通过。Go 测试覆盖按名称/ID 选择、重名拒绝、默认只读、不同写请求不合并、取消不分发、超时状态不确定、暂停与审计不保存值。
- 独立 Chromium 实际开启策略写权限，经 HTTP → WS → chrome.cookies.set 写入值、HttpOnly、SameSite 和过期时间；读取 Cookie 与 Pull 均确认生效。默认只读、名称/路径越界、未绑定策略、暂停及未授予网站权限均拒绝。
- 真正开启 Chrome 开发者模式，服务停止后检查扩展管理页 runtimeErrors / manifestErrors 均为空；保留配置并在服务仍关闭时重新启动浏览器，再检查仍为空。服务恢复后自动连接、认证错误反馈、Token 轮换和超过 30 秒保活继续通过。
- 生产 manifest 零网站预授权的配置仍可经 CORS 完成健康检查，但不能因此读写目标网站 Cookie；Go 同时验证健康接口仅允许扩展 Origin，Cookie HTTP 接口继续拒绝 Origin。
- 完整浏览器链路、审计值泄露检查及生产构建通过，跨平台产物和 ZIP 已更新。此轮未重复 Docker 运行测试，未在个人日常浏览器安装或读写 Cookie。

## 阶段 13：策略基础与高级页面、预览脱敏（2026-11-29）

- 扩展 64 项单元测试、TypeScript 检查通过；新增预览测试覆盖长短值、Unicode、数组及对象序列化后的遮挡。
- 独立 Chromium 验证基础与高级字段分组，路径、Cookie 值、JSONPath 与允许写入的状态在切页后完整保留；「测试」按钮可在两个页面使用。
- 真实 Cookie 预览显示首尾各 5 个字符，中间屏蔽；直接检查后台 preview 响应同样已经脱敏。JSONPath 多节点预览不包含完整原值。基础、高级及窄屏截图已检查。
- 完整浏览器回归通过：真实 Cookie 读写、默认只读与越界拒绝、密钥生命周期、浏览器隔离、权限、认证错误反馈、Token 轮换、服务停机及冷启动错误检查、超过 30 秒保活和浏览器重启；审计数据库没有 Cookie 值或明文凭证。
- make test、make build 通过：Go race/vet、扩展单元测试、类型检查、生产权限与 AST 检查均通过；跨平台二进制与 ZIP 已更新，ZIP 和构建目录逐文件一致，SHA256SUMS 已重新生成。此轮未重复 Docker 运行验收。

### Pull 多策略执行核对

- 一个密钥同时绑定普通 Cookie 策略与 JSONPath 策略，不传 policy 返回 3 条命中（1 条原值、2 个提取节点）。按普通策略 ID 筛选返回 1 条，按 JSONPath 策略名称筛选返回 2 条。
- 禁用 JSONPath 策略后默认 Pull 只返回 1 条，重新启用后恢复 3 条。确认默认执行全部绑定且启用的策略，筛选限定在当前密钥范围内。

## 阶段 14：图标、关于页与统一版本（2026-11-29）

### 组件库图标

- 删除手绘生成器，使用 Lucide Cookie 组件生成 16、32、48、128 四种透明 PNG；工具栏、清单和两个页面的 favicon 统一引用。图标生成脚本实际执行成功，128 像素图标已检查。
- 全量扫描界面源码，没有自行绘制的 SVG 图形，动作和导航继续统一使用 lucide-react。

### 关于页

- 独立 Chromium 验证折叠侧栏下可进入「关于」、导航选中状态正确；第三方许可链接在新标签页打开且内容可读。
- 390 像素窄屏验证导航抽屉自动关闭、关于页版本可见且无横向溢出；桌面与窄屏截图已检查。

### 统一版本

- Go race/vet、64 项扩展测试和类型检查通过。扩展构建清单与根目录版本文件一致，实际 Go version 命令、关于页与侧栏均显示同一版本；私有 npm 包锁文件兼容性通过离线 ci dry-run 检查。
- Docker 镜像重新构建成功，容器 version 命令与统一版本一致；scratch、非 root、只读根目录、真实 WS/HTTP、健康检查和 SQLite 卷重启保留回归通过。
- 完整扩展浏览器回归通过，包括真实 Cookie 读写、策略边界、密钥生命周期、双浏览器隔离、无权限空结果、认证与冷启动错误、Token 轮换、心跳和重启；审计不含值或明文凭证。
- 最终生产构建通过，ZIP 与构建目录逐文件一致，四种图标尺寸与源文件一致；跨平台产物及 SHA256SUMS 已更新。

## 阶段 15：导航、关于状态和双语界面（2026-11-29）

- make test / make build 通过：Go race/vet、68 项扩展测试、类型与生产构建检查。语言测试覆盖默认中文、未知偏好回落、占位符保留用户内容、保存失败、初值读取与切换竞态。
- 独立 Chromium 验证中英文导航、Basic/Advanced、错误提示、许可链接、Popup 同步、重新打开沿用语言；切换不重连且保留未保存表单。Options 与 Popup 标题均固定 CookieTap。
- 关于页在在线、暂停、离线时显示正确状态，离线不显示旧注册数，不包含 Token。英文关于页、表单与 390px 设置截图已检查，无横向溢出。
- 完整真实 Cookie 读写、策略边界、密钥生命周期、双浏览器、权限、认证、冷启动、轮换、心跳和重启回归通过，审计未出现值或明文凭证。本轮服务端代码未改，Docker 结果沿用阶段 14。

## 阶段 16：双语接口文档与使用手册（2026-11-29）

- README 精简为简介、快速开始和文档入口。中文为默认，使用手册、接口、部署、开发、隐私、需求、实现与验证均提供英文对应及顶部互链；第三方许可保留原文。
- make docs 检查通过：10 对文档、91 个本地链接及锚点、16 个 JSON / curl 请求体示例。检查加入 make test，未对外部站点链接进行网络探测。
- 接口参数、默认值、字段、时间单位、选择器、多策略行为与错误码按 HTTP/WS 和扩展写入实现核对。文档明确 TAP_TOKEN / 访问密钥区别及 SET_STATUS_UNKNOWN 后先读再重试。

## 阶段 17：本地 MCP 包与共享中继（2026-12-03）

- make test / make build 通过：全量 Go race/vet、72 项扩展测试、TypeScript、生产权限与 AST 检查。Go 新增覆盖双向认证、随机挑战重放/反射拒绝、控制接口隔离、租约释放与退出竞争、每 key 注册证明和跨 key 请求签名。
- npm 安装包实际安装到临时目录，安装后版本命令、stdio MCP 初始化、工具发现、文本/structuredContent、真实浏览器 HttpOnly Cookie 读取与设置通过。配置 key 不作为工具参数暴露，错误 key、未绑定策略和默认只读写入均拒绝。
- 隔离 Chromium 验证假中继错误证明与抢跑 auth.ok 无法读取 Cookie；即使假中继持有只读 key，也不能签名另一个 key 的写入请求，真实 Cookie 值保持不变。
- 多个宿主共用一个中继，最先启动者正常退出后另一宿主继续读写；暂停、禁用、过期、恢复和网站授权范围变更沿用现有规则。强杀中继后存活 MCP 自动重新启动并恢复扩展连接，SQLite 历史仍可查询。
- 最后一个 MCP 的 stdin EOF 使其正常退出，测试配置的 2 秒空闲时间后中继自动回收。控制目录/文件 POSIX 权限为 700/600；全部状态文件、审计与 stderr 未出现测试 key 或 Cookie 值。
- 六个平台的 MCP 程序交叉编译通过：macOS / Linux / Windows 的 x64、arm64。npm 包内程序、执行权限和许可存在，扩展 ZIP 与构建目录 16 个文件逐一相同，SHA256SUMS 包含新增 tgz。
- 双语文档检查通过：11 对文档、117 个本地链接和 22 个 JSON 示例。MCP 设置截图已检查，无需 TAP_TOKEN；原 HTTP 模式的真实读写、双浏览器、语言、冷启动、轮换及心跳回归通过。
- 本轮未发布 npm registry、未修改个人 MCP 配置或安装到日常浏览器、未提交 Git。实际 MCP 与浏览器验证运行于 macOS 隔离环境；Linux / Windows 为交叉编译，未做真机交互。本轮未重复 Docker 运行验收。

## 阶段 18：开源许可、依赖更新与 CI（2026-12-04）

- Go 基线、Docker 与开发文档统一为 1.27.4；更新项目实际使用的 Go 依赖和测试依赖，go.mod / go.sum 校验及 tidy 差异检查通过。Go 漏洞扫描为 0，原标准库告警已消除。
- 前端依赖更新到 npm 官方源当前稳定版本，重新解析并安装锁文件；203 条下载地址全部使用 registry.npmjs.org，npm outdated 无待更新项、npm audit 为 0。
- 项目采用 MIT，Copyright (c) 2026 mokeyjay。扩展 ZIP、npm 包、独立发行目录与 Docker 镜像保留 LICENSE；npm author/license 元数据与包内许可证已检查。
- make test 通过：Go race/vet、72 项前端测试、TypeScript 与 11 对双语文档检查。完整 HTTP / MCP 隔离浏览器、启动脚本和 Docker 验收通过，不访问个人浏览器。
- make release 通过：四种服务端交叉编译、六种 MCP 交叉编译及扩展 ZIP；六种 MCP 均确认使用 Go 1.27.4。自动生成的 SHA256SUMS 共 9 项全部匹配，扩展 ZIP 与构建目录一致。
- 新增 MCP 原生冒烟脚本，macOS ARM64 实测包校验、真实 npm 安装、署名许可、stdio、工具发现、共享中继和自动退出通过。
- GitHub Actions 配置包含单测/审计、完整联调、三平台原生冒烟与版本标签草稿 Release；固定外部 Actions 的提交 SHA，actionlint 检查通过。尚未创建远程仓库或实际运行托管 runner，Linux / Windows 的原生冒烟结果待首次 CI 确认；未发布或提交 Git。

## 阶段 19：开源审查问题修复（2026-12-11）

- Go 基线、Docker 构建镜像与中英文环境要求统一为 1.27.5；本机使用 Go 1.27.5，govulncheck 为 0 项漏洞，go mod verify 与 tidy 差异检查通过。
- 浏览器实际授权支持 `*://*/*`、`https://*/*`、`http://*/*` 和 `<all_urls>`，读写复用授权模式解析。策略白名单仍限制为具体域名，HTTP 授权仍不能读取 Secure Cookie，精确主机策略仍不能写入影响父域的 Domain Cookie。
- 回归测试先在旧实现上复现全站授权读写失败和并发 MCP 遗留僵尸进程，再验证修复。make test 通过 Go race/vet、85 项扩展测试、TypeScript 和双语文档检查。
- MCP 后台中继改为异步 Wait 回收子进程，不阻塞宿主或中断其他宿主共用的中继。原生冒烟新增 12 个客户端并发冷启动和强杀后的并发恢复；macOS ARM64 实测父 MCP 存活时只保留一个正常中继，无僵尸子进程，最终自动退出通过。现有三平台 CI 会执行该冒烟；本轮未运行更新后的 Linux / Windows 原生回归。
- 隔离 Chromium 的 MCP 测试副本实际预授予全站权限，验证策略内 Cookie 实时读取和写入、策略外读取为空及写入拒绝；错误证明、跨 key 伪造、权限查询期间 key 过期、共享中继、暂停/撤销及崩溃恢复均通过。生产 manifest 仍仅声明按需权限。
- 完整 HTTP 浏览器回归、启动脚本及 Go 1.27.5 Docker 构建与容器验收通过；审计无 Cookie 原值或明文凭证，不访问个人浏览器。
- make release 重新生成扩展 ZIP、npm 包与校验清单；11 个服务端/MCP 原生程序均确认使用 Go 1.27.5，9 项 SHA256 与扩展 ZIP 逐文件检查通过，第三方许可同步重新生成。未提交 Git、未发布 npm 或镜像。
