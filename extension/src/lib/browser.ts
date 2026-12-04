type BrandVersion = { brand: string; version: string }
type BrowserNavigator = {
  userAgent: string
  userAgentData?: {
    getHighEntropyValues?: (hints: string[]) => Promise<{ fullVersionList?: BrandVersion[] }>
  }
}

const browsers = [
  { name: 'Edge', brand: 'Microsoft Edge', pattern: /(?:Edg|EdgA|EdgiOS)\/([\d.]+)/ },
  { name: 'Opera', brand: 'Opera', pattern: /(?:OPR|Opera)\/([\d.]+)/ },
  { name: 'Vivaldi', brand: 'Vivaldi', pattern: /Vivaldi\/([\d.]+)/ },
  { name: 'Firefox', brand: 'Firefox', pattern: /(?:Firefox|FxiOS)\/([\d.]+)/ },
  { name: 'Chrome', brand: 'Google Chrome', pattern: /(?:Chrome|HeadlessChrome|CriOS)\/([\d.]+)/ },
  { name: 'Chromium', brand: 'Chromium', pattern: /Chromium\/([\d.]+)/ },
  { name: 'Safari', brand: 'Safari', pattern: /Version\/([\d.]+).*Safari\// },
]

export function browserAlias(userAgent: string, versions: BrandVersion[] = []): string {
  const browser = browsers.find((item) => item.pattern.test(userAgent))
  if (browser) {
    const full = versions.find((item) => item.brand === browser.brand)
    const version = full?.version || browser.pattern.exec(userAgent)![1]
    return `${browser.name} ${version}`
  }
  const known = browsers.find((item) => versions.some((version) => version.brand === item.brand))
  if (known) return `${known.name} ${versions.find((item) => item.brand === known.brand)!.version}`
  return '浏览器'
}

export async function defaultBrowserAlias(source: BrowserNavigator = navigator): Promise<string> {
  try {
    // 现代 UA 可能把次版本归零，优先读取浏览器提供的完整版本。
    const values = await source.userAgentData?.getHighEntropyValues?.(['fullVersionList'])
    return browserAlias(source.userAgent, values?.fullVersionList)
  } catch {
    // 浏览器拒绝 Client Hints 时仍可使用 UA 中的名称与版本。
    return browserAlias(source.userAgent)
  }
}
