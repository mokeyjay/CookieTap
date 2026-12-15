# CookieTap 文档目录

简体中文 | [English](en/README.md) · [返回首页](../README.md)

按你的场景直接挑一篇看：

- **第一次用**：看 [使用手册](user-guide.md)
- **给 AI Agent 接 MCP**：看 [本地 MCP 指南](mcp.md)
- **用脚本调 HTTP / 跑独立服务端**：看 [接口文档](api.md) 和 [部署指南](deployment.md)

## 使用与运维

| 文档 | 内容一览 |
| --- | --- |
| [使用手册](user-guide.md) | 安装扩展、配策略、创密钥、测试预览、写入权限与排错 |
| [本地 MCP 指南](mcp.md) | 安装 `cookie-tap`、配置 Agent、MCP 工具列表、环境变量与升级 |
| [接口文档](api.md) | HTTP 接口参数、响应结构、匹配规则、JSONPath 语法和错误码 |
| [部署指南](deployment.md) | 预编译二进制、Docker Compose、反向代理远程访问与轮换 `TAP_TOKEN` |
| [隐私说明](privacy.md) | 数据存哪、什么时候读写 Cookie、扩展权限与第三方许可 |

## 开发与源码

| 文档 | 内容一览 |
| --- | --- |
| [开发指南](development.md) | 目录结构、测试、CI 流程、版本号与多语言维护 |
| [实现决策](implementation-decisions.md) | 关键设计取舍和演进记录 |
| [验证记录](validation.md) | 各阶段测试覆盖与验收记录 |
| [从源码构建](build-from-source.md) | 手动编译扩展、服务端、本地 MCP 以及脚本启动 |

> [!NOTE]
> 所有文档顶部都可以切换中英文。第三方开源许可保留英文原文，入口在 [隐私说明](privacy.md#第三方许可)。如果发现安全漏洞，请按 [安全策略](../SECURITY.md) 私密上报。
