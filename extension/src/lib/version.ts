import release from '../../../version.json' with { type: 'json' }
import { parseVersion } from '../../../scripts/release-version.mjs'

// 界面、后台注册和扩展清单使用同一个版本来源。
const version = parseVersion(release.version)
export const APP_VERSION = version.version
export const EXTENSION_VERSION = version.extensionVersion
