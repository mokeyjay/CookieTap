export interface ReleaseVersion {
  version: string
  tag: string
  extensionVersion: string
  prerelease: boolean
}

export function parseVersion(version: string): ReleaseVersion
