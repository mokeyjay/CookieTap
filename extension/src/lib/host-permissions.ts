// 浏览器实际授权可能覆盖全部主机；策略输入仍由 validateOrigin 限制为具体域名。
export function parseHostPermission(origin: string): { scheme: string; host: string } | undefined {
  if (origin === '<all_urls>') return { scheme: '*', host: '*' }
  const match =
    /^(https?|\*):\/\/(\*|(?:\*\.)?(?:localhost|(?:[a-z0-9-]+\.)*[a-z0-9-]+|\[::1\]))\/\*$/i.exec(
      origin,
    )
  if (!match) return undefined
  return { scheme: match[1].toLowerCase(), host: match[2].toLowerCase() }
}
