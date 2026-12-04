// 使用三段 SemVer；Chrome 数字版本省略预发布后缀，展示版本保留完整内容。
export function parseVersion(version) {
  const match =
    typeof version === 'string' &&
    version.match(
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/,
    )
  if (!match) throw new Error('版本号须为三段数字，可附加 -alpha.1 等预发布后缀')
  const parts = match.slice(1, 4)
  if (parts.some((part) => Number(part) > 65535) || parts.every((part) => Number(part) === 0)) {
    throw new Error('数字版本每段须为 0–65535，且不能全部为 0')
  }
  const suffix = match[4]
  if (suffix?.split('.').some((part) => /^0\d+$/.test(part))) {
    throw new Error('预发布后缀中的纯数字段不能包含前导零')
  }
  if (version.length > 256) throw new Error('版本号过长')
  return {
    version,
    tag: `v${version}`,
    extensionVersion: parts.join('.'),
    prerelease: suffix !== undefined,
  }
}
