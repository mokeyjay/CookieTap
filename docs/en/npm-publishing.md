# npm publishing

[简体中文](../npm-publishing.md) | English · [Documentation](README.md)

CookieTap's npm package is `cookie-tap`, which installs the `cookie-tap` command. Publish `dist/cookie-tap-<version>.tgz`, containing native executables for all six platforms. CI currently builds, tests and creates a draft GitHub Release; maintainers upload to npm manually.

## Account and package name

Register at [npm](https://www.npmjs.com/), verify your email and enable two-factor authentication. Log in and check the account and package name:

```sh
npm login --registry=https://registry.npmjs.org/
npm whoami --registry=https://registry.npmjs.org/
npm view cookie-tap name version maintainers --json --registry=https://registry.npmjs.org/
```

Before the first release, `E404` means no package was found; it does not guarantee that the name can be registered. If a package exists, confirm that your account is a maintainer. Keep the same package name for subsequent releases. Complete the two-factor challenge when publishing manually; see [npm authentication requirements](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/).

## Version and build

Run the following commands from the repository root with the [development environment](development.md). Local builds use root `version.json` as their single version source, for example:

```json
{
  "version": "0.1.0"
}
```

Stable versions have three numeric parts; prereleases may use `0.2.0-beta.1`. Do not only run `npm version` in the npm template: the build overwrites that version from `version.json`. CI synchronizes versions from v-prefixed tags such as `v0.1.0`.

```sh
npm --prefix extension ci
make test
make mcp-smoke
```

`make mcp-smoke` builds the server, extension and MCP, generates `dist/SHA256SUMS`, then checks the same tarball's checksum, installation, stdio, shared relay and shutdown. All six native platforms are packaged; local smoke tests exercise the current platform only. Before publishing, confirm that the matching CI version passed its three-platform native checks and full integration tests.

Alternatively, download the `.tgz` and `SHA256SUMS` from a successful CI artifact or GitHub Release, verify the checksum, and publish that file. Use the downloaded artifact's version rather than inferring its filename from your current development checkout.

## Inspect the package

For a local build, set the release file in the same terminal:

```sh
release_version=$(node -p "require('./version.json').version")
release_tarball="./dist/cookie-tap-${release_version}.tgz"
npm publish "$release_tarball" --dry-run --access public --registry=https://registry.npmjs.org/
```

For downloaded CI artifacts, manually set `release_version` and `release_tarball` to their version and path. Inspect the preview for package name `cookie-tap`, version, launcher under `bin`, all six native platforms, README, LICENSE and third-party notices. `private` must not be `true`; `publishConfig.registry` should point to the public npm registry.

The source directory `npm/cookietap` is a template without the complete native payload. Publish the verified `.tgz` instead of uploading directly from the template. A dry run does not upload or validate the permissions and two-factor challenge required by an actual publish. Documentation and READMEs must use normal installation instructions; before building final artifacts, remove temporary notices such as “available after the first release”.

## Stable releases and prereleases

Publish stable versions to `latest`:

```sh
npm publish "$release_tarball" --tag latest --access public --registry=https://registry.npmjs.org/
```

Use `next` for versions with suffixes such as `-alpha.1`, `-beta.1` or `-rc.1`; do not run the `latest` command above for them:

```sh
npm publish "$release_tarball" --tag next --access public --registry=https://registry.npmjs.org/
```

Test users install prereleases with `npm install -g cookie-tap@next`. npm tags and GitHub's Pre-release flag are configured separately; GitHub does not select the npm `next` tag. A package name and version combination cannot be overwritten or reused. Increment the version and rebuild for fixes; see [npm publish](https://docs.npmjs.com/cli/v11/commands/npm-publish/).

## Verify the release

```sh
npm view "cookie-tap@${release_version}" name version dist.tarball --json --registry=https://registry.npmjs.org/
npm dist-tag ls cookie-tap --registry=https://registry.npmjs.org/
npm install -g "cookie-tap@${release_version}" --registry=https://registry.npmjs.org/
cookie-tap --version
```

After checking the version and tags, configure the Agent and confirm the extension connection and tool calls. The npm package installs MCP only; distribute the extension ZIP separately. Stable users update with `npm update -g cookie-tap`. Close MCP and wait for the relay to exit before updating, then restart the Agent; see [MCP installation and updates](mcp.md).

If a network interruption leaves publication uncertain, check whether that version already exists before retrying. Do not attempt to overwrite a published version. Keep npm, GitHub Release and installation documentation versions consistent after release.

## Common problems

| Problem | Action |
| --- | --- |
| `EPRIVATE` | Check `private` in the template and final package, fix it and rebuild |
| `E403` or permission denied | Check account, package ownership and two-factor authentication; use a new version if it already exists |
| `cookie-tap` not found | Check that npm's global command directory is on PATH; GUI hosts may use the absolute command path |
| Migration from old `cookietap` package | Uninstall the old global package before installing `cookie-tap`; set `command` to `cookie-tap` in old MCP configuration |
| Proxy or TLS failures | Check terminal proxy and npm network configuration; test with `npm ping --registry=https://registry.npmjs.org/` |

## Future automated publishing

The current workflow has no npm upload step. For automation, use [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/): bind the GitHub repository and workflow filename in the npm package settings, grant the publishing job `id-token: write`, and use Node.js 22.14+ with npm 11.5.1+. Upload the same verified `.tgz` after existing checks, selecting `latest` or `next` according to the version.
