# CookieTap

[简体中文](README.md) | English

A real-time Cookie gateway for developers and AI agents. A local MCP package starts the relay automatically, while the extension enforces Cookie policies. Each Agent supplies an access key in its MCP configuration, scoped to one browser and its bound policies. Supports Chrome / Edge, Chinese and English, with HTTP and remote deployment retained.

## Quick start

Install Go 1.27.4+, Node.js 22.12+, npm and Python 3, then run:

```sh
make build mcp
npm install -g ./dist/cookietap-0.1.0.tgz
```

1. Enable developer mode at `chrome://extensions` or `edge://extensions` and load `dist/extension`.
2. Keep the default **Local MCP** connection mode. Create a policy, grant site access and create a key bound to it. Switch the UI to English under 设置 → 语言 if desired.
3. Choose **Copy MCP configuration** from the key menu and add it to your Agent, or set `command: cookietap-mcp` with the `COOKIETAP_KEY` environment variable manually.
4. The Agent host starts MCP, and the extension automatically authenticates with the matching key. No manual server startup or `TAP_TOKEN` is needed.

The npm package includes six native platforms. Installed packages need Node.js 22+ and no Go toolchain. Distribution is currently a local `.tgz`; nothing has been published to the npm registry. The local port defaults to 17877. For HTTP, Docker or remote use, run `./start.sh` and select **HTTP / remote service** in the extension. See the guides below.

## Documentation

- [User guide](docs/en/user-guide.md): installation, policies, keys, logs, language, About and troubleshooting.
- [MCP guide](docs/en/mcp.md): local installation, Agent configuration, tools, automatic connection and the shared relay.
- [API reference](docs/en/api.md): pull, set, status, authentication, fields and errors.
- [Deployment](docs/en/deployment.md): binary, Docker, ports, environment and token rotation.
- [Development](docs/en/development.md): builds, tests, versioning, icons and localization.
- [Privacy](docs/en/privacy.md) · [All documentation](docs/en/README.md)

Licensed under [MIT](LICENSE), Copyright (c) 2026 mokeyjay. Use, modification, commercial use and redistribution are permitted while retaining the copyright and permission notice. Third-party components retain their own licenses.
