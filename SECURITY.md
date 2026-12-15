# 安全策略 · Security Policy

## 报告安全漏洞 / Reporting a Vulnerability

如果你发现了 CookieTap 的安全问题，请通过 GitHub 私密渠道提交：**本仓库 Security 标签页 → Report a vulnerability**。请勿在公开 Issue、讨论区或社交平台披露尚未修复的漏洞。

Please report vulnerabilities privately through GitHub: **Security tab → Report a vulnerability**. Do not disclose unfixed security issues in public issues, discussions, or social media.

上报时建议附上：

- 受影响的组件与版本（浏览器扩展 / `cookie-tap` npm 包 / MCP 中继 / HTTP 网关）
- 复现步骤或最小复现案例
- 你评估的影响范围（例如越权读取、策略绕过、认证缺陷等）

Please include the affected component and version, reproduction steps or a minimal PoC, and your impact assessment.

## 响应方式 / Response Process

确认复现 → 评估并修复 → 在新版本中发布并致谢（如需匿名请提前说明）。本项目由维护者利用业余时间响应，不承诺固定 SLA；在修复版本发布前请协助保密。

We triage, fix, and credit reporters in release notes on a best-effort basis with no fixed SLA. Please keep details confidential until a fix is released.

## 支持范围 / Scope

- **在范围内**：浏览器扩展、`cookie-tap` npm 包、本机 MCP 中继、HTTP / 远程网关以及构建发布脚本（仅最新版接收安全修复，旧版请先升级）
- **已知设计边界**：同机同用户的本地信任模型、Agent 宿主与模型平台对返回数据的留存、用户策略自身明确放行的访问范围。详情见 [隐私说明](docs/privacy.md) 与 [实现决策](docs/implementation-decisions.md)

**In scope:** the browser extension, `cookie-tap` npm package, local MCP relay, HTTP / remote gateway, and build/release scripts (security fixes target the latest release). **Out of scope (known design boundaries):** same-user local trust model, data retained by Agent hosts or model providers, and access explicitly allowed by your own policies. See [Privacy](docs/en/privacy.md) and [Implementation decisions](docs/en/implementation-decisions.md).
