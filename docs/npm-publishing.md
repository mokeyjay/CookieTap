# npm 发布指南

简体中文 | [English](en/npm-publishing.md) · [文档目录](README.md)

CookieTap 的 npm 包名为 `cookie-tap`，安装后提供 `cookie-tap` 命令。发布对象是包含六个平台原生程序的 `dist/cookie-tap-<版本>.tgz`。当前 CI 构建、测试并创建 GitHub Release 草稿；上传 npm 由维护者手动执行。

## 账号与包名

在 [npm 官网](https://www.npmjs.com/)注册并验证邮箱，启用双因素认证。在终端登录并核对账号和包名：

```sh
npm login --registry=https://registry.npmjs.org/
npm whoami --registry=https://registry.npmjs.org/
npm view cookie-tap name version maintainers --json --registry=https://registry.npmjs.org/
```

首次发布前，查询返回 `E404` 表示未查到该包，不保证名字一定可注册。已有包时，确认当前账号是维护者；后续发布也使用同一包名。手动发布按提示完成双因素验证，见 [npm 认证要求](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/)。

## 版本与构建

以下命令在仓库根目录执行，需要[开发环境](development.md)。本地构建以根目录 `version.json` 为唯一版本来源，例如：

```json
{
  "version": "0.1.0"
}
```

正式版使用三段版本号；预发布版可用 `0.2.0-beta.1`。不要只在 npm 模板中运行 `npm version`，构建会用 `version.json` 覆盖它。CI 由 `v` 开头的标签同步版本，例如 `v0.1.0`。

```sh
npm --prefix extension ci
make test
make mcp-smoke
```

`make mcp-smoke` 会完整构建服务端、扩展和 MCP，生成 `dist/SHA256SUMS`，再检查同一份 npm 包的校验值、安装、stdio、共享中继和退出。六个平台程序均打入包；本机冒烟只验证当前平台。发布前确认对应版本的 CI 三平台原生检查与完整联调通过。

也可从通过检查的 CI 构建产物或 GitHub Release 取得 `.tgz` 和 `SHA256SUMS`，核对校验值后发布该文件。此时版本以下载的产物为准，不使用当前开发目录的版本推断文件名。

## 检查发布内容

以下以本地构建为例，同一终端内设置待发布文件：

```sh
release_version=$(node -p "require('./version.json').version")
release_tarball="./dist/cookie-tap-${release_version}.tgz"
npm publish "$release_tarball" --dry-run --access public --registry=https://registry.npmjs.org/
```

如果使用下载的 CI 产物，手动将 `release_version` 和 `release_tarball` 设置为该产物的版本与路径。预演中核对包名 `cookie-tap`、版本、`bin` 启动器、`native` 下的六个平台程序、README、LICENSE 和第三方许可。`private` 不得为 `true`；`publishConfig.registry` 应为 npm 官方源。

源码目录 `npm/cookietap` 是模板，不包含完整原生程序。发布时使用经过检查的 `.tgz`，避免从模板目录直接上传。预演不会上传，也不能代替正式发布时的账号权限与双因素校验。文档与 README 必须使用正式安装说明，构建最终产物前不要保留“首次发布后可用”一类临时提示。

## 正式版与预发布版

正式版发布到 `latest`：

```sh
npm publish "$release_tarball" --tag latest --access public --registry=https://registry.npmjs.org/
```

带 `-alpha.1`、`-beta.1`、`-rc.1` 等后缀的版本使用 `next`，不要执行上面的 `latest` 命令：

```sh
npm publish "$release_tarball" --tag next --access public --registry=https://registry.npmjs.org/
```

测试用户通过 `npm install -g cookie-tap@next` 安装预发布版。npm 标签与 GitHub Release 的 Pre-release 标记分别设置；GitHub 的标记不会替 npm 选择 `next`。同一包名和版本不能覆盖或重复使用，修复后必须递增版本并重新构建，见 [npm publish](https://docs.npmjs.com/cli/v11/commands/npm-publish/)。

## 发布后验证

```sh
npm view "cookie-tap@${release_version}" name version dist.tarball --json --registry=https://registry.npmjs.org/
npm dist-tag ls cookie-tap --registry=https://registry.npmjs.org/
npm install -g "cookie-tap@${release_version}" --registry=https://registry.npmjs.org/
cookie-tap --version
```

核对版本与标签后，将 MCP 配置交给 Agent，确认扩展连接和工具调用正常。npm 包只安装 MCP 程序，扩展 ZIP 单独分发。正式版用户后续运行 `npm update -g cookie-tap`，更新前关闭 MCP 并等待中继退出，更新后重启 Agent，详见 [MCP 安装与更新](mcp.md)。

若发布过程因网络中断而没有明确结果，先查询该版本是否已存在，再决定是否重试；不要通过覆盖旧版本解决。发布完成后保持 npm、GitHub Release 和安装文档中的版本一致。

## 常见问题

| 问题 | 处理 |
| --- | --- |
| `EPRIVATE` | 检查模板和最终包的 `private` 字段，修正后重新构建 |
| `E403` 或权限不足 | 核对账号、包名归属和双因素认证；同名版本已存在时改用新版本 |
| 找不到 `cookie-tap` | 检查 npm 全局命令目录是否在 PATH 中，GUI 宿主可使用命令绝对路径 |
| 从旧包 `cookietap` 迁移 | 先卸载旧名全局包，再安装 `cookie-tap`；旧 MCP 配置的 `command` 改为 `cookie-tap` |
| 代理或 TLS 连接失败 | 检查终端代理和 npm 网络配置，先用 `npm ping --registry=https://registry.npmjs.org/` 验证连接 |

## 后续自动发布

当前工作流没有 npm 上传步骤。接入自动发布时，可采用 [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)：在 npm 包设置中绑定 GitHub 仓库与 workflow 文件，授予发布任务 `id-token: write`，使用 Node.js 22.14+ 与 npm 11.5.1+。发布任务应在现有检查之后上传已验证的同一份 `.tgz`，并按版本区分 `latest` 与 `next`。
