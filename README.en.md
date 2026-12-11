# CookieTap

<p><img src="docs/assets/logo.png" width="96" height="96" alt="CookieTap Logo" /></p>

[简体中文](README.md) | English

A real-time Cookie gateway for developers and AI agents. A local MCP package starts the relay automatically, while the extension enforces Cookie policies. Each Agent supplies an access key in its MCP configuration, scoped to one browser and its bound policies. Supports Chrome / Edge, Chinese and English, with HTTP and remote deployment retained.

## Quick start

The npm package and command are both `cookie-tap`. Install Node.js 22+ and npm, then run:

```sh
npm install -g cookie-tap
cookie-tap --version
```

1. Download and extract the extension ZIP from a GitHub Release. Enable developer mode at `chrome://extensions` or `edge://extensions` and load the extracted directory. The npm package provides MCP; install the browser extension separately.
2. Keep the default **Local MCP** connection mode. Create a policy, grant site access and create a key bound to it. Switch the UI to English under 设置 → 语言 if desired.
3. Choose **Copy MCP configuration** from the key menu and add it to your Agent, or set `command: cookie-tap` with the `COOKIETAP_KEY` environment variable manually.
4. The Agent host starts MCP, and the extension automatically authenticates with the matching key. No manual server startup or `TAP_TOKEN` is needed.

The package includes macOS, Linux and Windows executables for x64 and arm64, with no Go requirement. You can also follow the [MCP guide](docs/en/mcp.md) to build and install a local `.tgz` from source. Update with `npm update -g cookie-tap`, then close old MCP processes, wait for the relay to exit and restart the Agent. The local port defaults to 17877. For HTTP, Docker or remote use, run `./start.sh` and select **HTTP / remote service** in the extension.

## Documentation

- [User guide](docs/en/user-guide.md): installation, policies, keys, logs, language, About and troubleshooting.
- [MCP guide](docs/en/mcp.md): local installation, Agent configuration, tools, automatic connection and the shared relay.
- [API reference](docs/en/api.md): pull, set, status, authentication, fields and errors.
- [Deployment](docs/en/deployment.md): binary, Docker, ports, environment and token rotation.
- [Development](docs/en/development.md): builds, tests, versioning, icons and localization.
- [npm publishing](docs/en/npm-publishing.md): first release, versions, prereleases and verification.
- [Privacy](docs/en/privacy.md) · [All documentation](docs/en/README.md)

Licensed under [MIT](LICENSE), Copyright (c) 2026 mokeyjay. Use, modification, commercial use and redistribution are permitted while retaining the copyright and permission notice. Third-party components retain their own licenses.
