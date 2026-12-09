# 安全策略 · Security Policy

简体中文 | English

## 报告漏洞 / Reporting a vulnerability

请通过 GitHub 私密漏洞上报提交：本仓库 **Security** 标签页 → **Report a vulnerability**。请勿在公开 Issue、讨论区或社交平台披露尚未修复的安全问题。

Report vulnerabilities through GitHub private vulnerability reporting: the repository **Security** tab → **Report a vulnerability**. Do not disclose unfixed security issues in public issues, discussions or social media.

上报时请尽量附上：

- 受影响组件与版本（扩展 / `cookie-tap` npm 包 / MCP 中继 / HTTP 网关）
- 复现步骤或最小 PoC
- 影响面评估（例如越权读取、策略绕过、认证或写入竞态）

Please include the affected component and version, reproduction steps or a minimal PoC, and your impact assessment.

## 处理流程 / Process

确认与复现 → 评估影响与修复 → 在修复版本中发布并注明。响应按可用时间尽力而为，不承诺固定时限；修复发布前请保密细节。

We triage, fix and credit in the release notes on a best-effort basis with no fixed SLA. Keep details private until a fix is released.

## 支持范围 / Scope

- 浏览器扩展、npm 包、MCP 中继、HTTP / 远程网关、构建与发布脚本
- 最新发布版本获得安全修复；旧版本请先升级
- 已知设计边界不在漏洞范围：本机同一用户信任模型、Agent 宿主与模型提供方的数据保留、策略配置本身允许的访问范围。见[隐私说明](docs/privacy.md)与[实现决策](docs/implementation-decisions.md)

In scope: the browser extension, npm package, MCP relay, HTTP/remote gateway, and build/release scripts. The latest release receives security fixes. Known design boundaries (same-user local trust model, Agent host and model provider data retention, access explicitly granted by user policy) are not vulnerabilities; see [Privacy](docs/en/privacy.md) and [implementation decisions](docs/en/implementation-decisions.md).
