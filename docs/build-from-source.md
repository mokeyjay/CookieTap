# 从源码构建

简体中文 | [English](en/build-from-source.md) · [文档目录](README.md)

日常使用推荐直接通过 `npm` 安装 MCP、在 [Chrome 应用商店](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn) 安装扩展，或从 [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases) 下载预编译程序。如果你需要自行编译、修改代码或在本地调试，可以按这份说明从源码构建。

## 环境要求

- Go 1.27.5+
- Node.js 22.12+ 与 npm
- Python 3（打包扩展 ZIP 时使用）
- Chrome / Edge 116+

> 如果只编译扩展，不需要 Go；只编译服务端二进制，不需要 Node.js。

## 构建并安装本地 MCP 与扩展

在 macOS / Linux 下执行：

```sh
git clone https://github.com/mokeyjay/CookieTap.git
cd CookieTap
npm --prefix extension ci
make build mcp
mcp_version=$(node -p "require('./version.json').version")
npm install -g "./dist/cookie-tap-${mcp_version}.tgz"
```

构建完成后：

1. MCP 命令 `cookie-tap` 已安装到全局
2. 扩展产物位于 `dist/extension`：打开 `chrome://extensions` 或 `edge://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」选中该目录即可

> [!NOTE]
> 每次重新构建扩展后，记得在浏览器扩展管理页点「重新加载」。从本地 `.tgz` 安装的 MCP 不会自动更新，后续可重新打包安装或改用 `npm install -g cookie-tap`。

## 单独构建扩展

```sh
npm --prefix extension ci
npm --prefix extension run build
```

产物输出在 `dist/extension`，按上面的开发者模式步骤加载即可。

## 单独编译服务端二进制

```sh
CGO_ENABLED=0 go build -o ./dist/cookietap ./cmd/cookietap
```

启动方式与环境变量见 [部署指南](deployment.md)。

## 用脚本快速拉起本地 HTTP 服务

开发联调时，可以直接用仓库根目录的启动脚本自动编译并运行服务端（默认监听 `127.0.0.1:8787`）：

```sh
./start.sh
./start.sh --port 8788   # 也支持 ./start.sh 8788 或 -p 8788
```

脚本首次运行会自动生成 `TAP_TOKEN` 并持久化，之后重启自动复用。默认文件都保存在 `.local/`（可用 `COOKIETAP_DATA_DIR` 更换目录）：

| 文件 | 作用 |
| --- | --- |
| `.local/tap-token` | 服务端接入密码（权限 `600`） |
| `.local/cookietap` | 自动编译的服务端程序 |
| `.local/audit.db` | SQLite 审计日志库 |

- 按 `Ctrl+C` 停止服务；如果设置了环境变量 `TAP_TOKEN`，会优先于 `.local/tap-token`
- 端口被占用时会直接提示报错，可用 `lsof -nP -iTCP:8787 -sTCP:LISTEN` 查看占用进程
- 轮换脚本密码：先停止服务，再执行 `.local/cookietap token > .local/tap-token && chmod 600 .local/tap-token && ./start.sh`
