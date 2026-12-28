import { createRequire } from 'node:module'
import { mkdtemp, cp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { parseVersion } from '../scripts/release-version.mjs'

const require = createRequire(new URL('../extension/package.json', import.meta.url))
const { chromium, expect } = require('@playwright/test')
const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const release = JSON.parse(await readFile(join(root, 'version.json'), 'utf8'))
expect(execFileSync(join(root, 'dist/cookietap'), ['version'], { encoding: 'utf8' }).trim()).toBe(
  release.version,
)
const temp = await mkdtemp(join(tmpdir(), 'cookietap-e2e-'))
const screenshots = join(root, 'dist/screenshots')
const contexts = []
const errors = []
let server
let token = 'tap_' + randomBytes(32).toString('base64url')
const fixture = createServer((req, res) => {
  if (!['/a', '/b'].includes(req.url)) {
    res.writeHead(204)
    res.end()
    return
  }
  const value = req.url === '/b' ? 'ct-live-cookie-browser-b' : 'ct-live-cookie-browser-a'
  res.setHeader('Set-Cookie', [
    `session=${value}; Path=/; HttpOnly; SameSite=Lax`,
    `json_session=${encodeURIComponent(
      JSON.stringify({
        tokens: [
          { key: 'access_token', value: 'fixture-AAA' },
          { key: 'refresh_token', value: 'fixture-BBB' },
        ],
      }),
    )}; Path=/; SameSite=Lax`,
  ])
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(
    '<!doctype html><html lang="zh-CN"><title>CookieTap 验证页</title><h1>独立浏览器 Cookie 验证</h1><p>此页面只生成虚构测试 Cookie。</p></html>',
  )
})
await new Promise((resolve) => fixture.listen(0, '127.0.0.1', resolve))
const fixturePort = fixture.address().port
const free = createServer()
await new Promise((resolve) => free.listen(0, '127.0.0.1', resolve))
const port = free.address().port
await new Promise((resolve) => free.close(resolve))
const base = `http://127.0.0.1:${port}`

async function start() {
  server = spawn(join(root, 'dist/cookietap'), [], {
    env: {
      ...process.env,
      TAP_TOKEN: token,
      TAP_LISTEN: `127.0.0.1:${port}`,
      TAP_GRACE_WINDOW: '200ms',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  server.stderr.on('data', () => {})
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(base + '/healthz')).status
        } catch {
          return 0
        }
      },
      { timeout: 10000 },
    )
    .toBe(200)
}
async function stop() {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM')
    await once(server, 'exit')
  }
}
const snapshot = async (page) =>
  (await page.evaluate(() => chrome.runtime.sendMessage({ type: 'state' }))).data
async function waitState(page, state) {
  await expect
    .poll(async () => (await snapshot(page))?.status.state, { timeout: 12000 })
    .toBe(state)
}
async function browser(label, route, grantLocal = true) {
  const extensionPath = join(temp, 'extension-' + label)
  await cp(join(root, 'dist/extension'), extensionPath, { recursive: true })
  const manifest = JSON.parse(await readFile(join(extensionPath, 'manifest.json'), 'utf8'))
  expect(manifest.version).toBe(parseVersion(release.version).extensionVersion)
  expect(manifest.version_name).toBe(release.version)
  // 仅测试副本预授予回环域权限；生产 manifest 仍为 optional_host_permissions。
  if (grantLocal) manifest.host_permissions = ['*://127.0.0.1/*']
  await writeFile(join(extensionPath, 'manifest.json'), JSON.stringify(manifest))
  const context = await chromium.launchPersistentContext(join(temp, 'profile-' + label), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 1000 },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  })
  contexts.push(context)
  const manager = await context.newPage()
  await manager.goto('chrome://extensions/')
  const developerMode = await manager.evaluate(async () => {
    chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })
    return await new Promise((resolve) => chrome.developerPrivate.getProfileConfiguration(resolve))
  })
  expect(developerMode.inDeveloperMode).toBe(true)
  await manager.close()
  let worker = context.serviceWorkers()[0]
  if (!worker) worker = await context.waitForEvent('serviceworker')
  const id = new URL(worker.url()).host
  const site = await context.newPage()
  await site.goto(`http://127.0.0.1:${fixturePort}/${route}`)
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`chrome-extension://${id}/options.html`)
  await expect(page).toHaveTitle('CookieTap')
  await expect(page.getByRole('heading', { name: '策略', exact: true })).toBeVisible()
  expect((await snapshot(page)).settings.alias).toMatch(/^(Chrome|Chromium|Edge) \d+(?:\.\d+)+$/)
  await expect(page.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await configure(page, token, label)
  for (let i = 0; i < 2; i++) {
    const before = (await snapshot(page)).status.lastConnected
    await page.evaluate(() => chrome.runtime.sendMessage({ type: 'reconnect' }))
    await expect
      .poll(async () => (await snapshot(page)).status.lastConnected, { timeout: 12000 })
      .toBeGreaterThan(before)
  }
  return { context, page, id, worker, profile: join(temp, 'profile-' + label), extensionPath }
}
async function extensionDiagnostics(context, id) {
  const manager = await context.newPage()
  await manager.goto('chrome://extensions/')
  const diagnostics = await manager.evaluate(async (id) => {
    const profile = await new Promise((resolve) =>
      chrome.developerPrivate.getProfileConfiguration(resolve),
    )
    const items = await new Promise((resolve) =>
      chrome.developerPrivate.getExtensionsInfo(
        { includeDisabled: true, includeTerminated: true },
        resolve,
      ),
    )
    const item = items.find((item) => item.id === id)
    return { profile, runtimeErrors: item.runtimeErrors, manifestErrors: item.manifestErrors }
  }, id)
  await manager.close()
  expect(diagnostics.profile.inDeveloperMode).toBe(true)
  expect(diagnostics.runtimeErrors).toEqual([])
  expect(diagnostics.manifestErrors).toEqual([])
}
async function navigate(page, name) {
  const item = page.getByRole('button', { name, exact: true })
  if (!(await item.isVisible()))
    await page.getByRole('button', { name: /^(打开导航|Open navigation)$/ }).click()
  await item.click()
  await expect(page.getByRole('dialog', { name: /^(导航|Navigation)$/ })).not.toBeVisible()
}
async function choose(page, label, text) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: text, exact: true }).click()
}
async function keyMenu(page, name, action) {
  await page.getByRole('button', { name: '密钥操作：' + name, exact: true }).click()
  await expect(page.getByRole('menuitem', { name: '复制哈希', exact: true })).toHaveCount(0)
  await page.getByRole('menuitem', { name: action, exact: true }).click()
}
async function configure(page, tokenValue, alias) {
  await navigate(page, '设置')
  await page.getByRole('radio', { name: 'HTTP / 远程服务', exact: true }).check()
  await page.getByRole('textbox', { name: '服务端地址', exact: true }).fill(base)
  await page.getByLabel('TAP_TOKEN', { exact: true }).fill(tokenValue)
  await page.getByRole('textbox', { name: '浏览器别名', exact: true }).fill(alias)
  await page.getByRole('button', { name: '保存并连接', exact: true }).click()
  await waitState(page, 'online')
}
async function createPolicy(page, name, cookieName, jsonPath) {
  await navigate(page, '策略')
  await page.getByRole('button', { name: '新建策略', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '策略名称', exact: true }).fill(name)
  const domainMode = dialog.getByRole('combobox', { name: '域名匹配方式', exact: true })
  await domainMode.focus()
  await domainMode.press('Space')
  await expect(page.getByRole('listbox')).toBeVisible()
  await expect(page.getByRole('option', { name: '网站及子域名', exact: true })).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.getByRole('option', { name: '正则', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('option', { name: '精确', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(domainMode).toContainText('精确')
  await dialog.getByRole('textbox', { name: '域名', exact: true }).fill('127.0.0.1')
  await expect(dialog.getByRole('textbox', { name: '授权网站范围', exact: true })).toHaveValue(
    '*://127.0.0.1/*',
  )
  await choose(page, 'Cookie 名称匹配方式', '精确')
  await dialog.getByRole('textbox', { name: 'Cookie 名称', exact: true }).fill(cookieName)
  if (jsonPath) {
    await dialog.getByRole('tab', { name: '高级', exact: true }).click()
    await dialog.getByRole('switch', { name: '启用 JSONPath 提取', exact: true }).click()
    await dialog.getByRole('textbox', { name: 'JSONPath', exact: true }).fill(jsonPath)
  }
  await dialog.getByRole('button', { name: '保存并授权', exact: true }).click()
  await expect(dialog).not.toBeVisible()
}
async function createKey(page, name, policyNames) {
  await navigate(page, '密钥')
  await page.getByRole('button', { name: '创建密钥', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '密钥名称', exact: true }).fill(name)
  for (const policyName of policyNames) await dialog.getByText(policyName, { exact: true }).click()
  await dialog.getByRole('button', { name: '生成密钥', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect
    .poll(
      async () => {
        const state = await snapshot(page)
        return state.status.registered === state.keys.filter((k) => k.enabled).length
      },
      { timeout: 5000 },
    )
    .toBe(true)
  return (await snapshot(page)).keys.find((k) => k.name === name)
}
async function pull(secret, query = '') {
  const response = await fetch(base + '/api/v1/pull' + query, {
    headers: { Authorization: 'Bearer ' + secret },
  })
  return { status: response.status, body: await response.json(), headers: response.headers }
}
async function setCookie(secret, policyId, cookie) {
  const response = await fetch(base + '/api/v1/set', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ policyId, cookie }),
  })
  return { status: response.status, body: await response.json() }
}

try {
  await mkdir(screenshots, { recursive: true })
  await start()
  const a = await browser('工作 Chrome', 'a')
  await navigate(a.page, '设置')
  await a.page.getByLabel('TAP_TOKEN', { exact: true }).fill('tap_incorrect_test_token')
  await a.page.getByRole('button', { name: '保存并连接', exact: true }).click()
  await waitState(a.page, 'auth_error')
  await expect(a.page.getByText('TAP_TOKEN 错误', { exact: true })).toBeVisible()
  await expect(a.page.getByRole('alert')).toContainText('TAP_TOKEN 错误或已失效')
  await expect(a.page.getByLabel('TAP_TOKEN', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  )
  const diagnosticPopup = await a.context.newPage()
  await diagnosticPopup.setViewportSize({ width: 380, height: 620 })
  await diagnosticPopup.goto(`chrome-extension://${a.id}/popup.html`)
  await expect(diagnosticPopup.getByRole('alert')).toContainText('TAP_TOKEN 错误或已失效')
  await expect(diagnosticPopup.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await a.page.screenshot({
    path: join(screenshots, 'auth-error.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await configure(a.page, token, '工作 Chrome')
  await expect(a.page.getByRole('alert')).toHaveCount(0)
  await expect(diagnosticPopup.getByRole('alert')).toHaveCount(0)
  await a.page
    .getByRole('textbox', { name: '服务端地址', exact: true })
    .fill(`http://127.0.0.1:${fixturePort}`)
  await a.page.getByRole('button', { name: '保存并连接', exact: true }).click()
  await waitState(a.page, 'error')
  await expect(a.page.getByRole('alert')).toContainText('目标地址不是兼容的 CookieTap 服务')
  await expect(diagnosticPopup.getByRole('alert')).toContainText(
    '目标地址不是兼容的 CookieTap 服务',
  )
  await configure(a.page, token, '工作 Chrome')
  await expect(a.page.getByRole('alert')).toHaveCount(0)
  await diagnosticPopup.close()
  console.log(
    '通过：错误接入密码明确提示、输入框标错、Popup 同步显示、错误服务端连接提示及修正后恢复',
  )
  const sidebar = a.page.locator('[data-slot=sidebar][data-state]')
  const version = await a.page.evaluate(() => chrome.runtime.getManifest().version_name)
  expect(version).toBe(release.version)
  await expect(sidebar.locator('[data-slot=sidebar-footer]')).toContainText('v' + version)
  await a.page.getByRole('button', { name: '收起侧栏', exact: true }).click()
  await expect(sidebar).toHaveAttribute('data-state', 'collapsed')
  await expect(
    sidebar.getByRole('button', { name: 'CookieTap', exact: true }).locator('span'),
  ).not.toBeVisible()
  await expect(sidebar.locator('[data-slot=sidebar-footer]').getByText('v' + version)).toBeVisible()
  await navigate(a.page, '关于')
  await expect(a.page.getByRole('heading', { name: '关于', exact: true })).toBeVisible()
  await expect(a.page.getByRole('button', { name: '关于', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(
    a.page.locator('[data-slot=card]').getByText('v' + release.version, { exact: true }),
  ).toBeVisible()
  await a.page.screenshot({
    path: join(screenshots, 'collapsed.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await a.page.getByRole('button', { name: '展开侧栏', exact: true }).click()
  await expect(sidebar).toHaveAttribute('data-state', 'expanded')
  await expect(
    sidebar.getByRole('button', { name: 'CookieTap', exact: true }).locator('span'),
  ).toBeVisible()
  await a.page.screenshot({
    path: join(screenshots, 'about.png'),
    fullPage: true,
    animations: 'disabled',
  })
  const licenseLink = a.page.getByRole('link', { name: '第三方许可', exact: true })
  const [licensePage] = await Promise.all([a.context.waitForEvent('page'), licenseLink.click()])
  await licensePage.waitForLoadState()
  expect(await licensePage.locator('body').innerText()).toContain(
    'CookieTap extension third-party notices',
  )
  await licensePage.close()
  console.log('通过：收起侧栏可打开关于页、第三方许可可访问，界面、清单与 Go 版本一致')
  const lastConnection = (await snapshot(a.page)).status.lastConnected
  const mirror = await a.context.newPage()
  await mirror.goto(`chrome-extension://${a.id}/options.html`)
  const languagePopup = await a.context.newPage()
  await languagePopup.goto(`chrome-extension://${a.id}/popup.html`)
  await expect(languagePopup).toHaveTitle('CookieTap')
  await navigate(a.page, '设置')
  await a.page.getByRole('textbox', { name: '浏览器别名', exact: true }).fill('未保存的别名')
  await choose(a.page, '语言', 'English')
  await expect(a.page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  await expect(a.page.getByRole('textbox', { name: 'Browser alias', exact: true })).toHaveValue(
    '未保存的别名',
  )
  await expect(mirror.getByRole('heading', { name: 'Policies', exact: true })).toBeVisible()
  await expect(languagePopup.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  expect(await a.page.evaluate(() => document.documentElement.lang)).toBe('en')
  expect((await snapshot(a.page)).settings.alias).toBe('工作 Chrome')
  expect((await snapshot(a.page)).status.lastConnected).toBe(lastConnection)
  await a.page.getByRole('textbox', { name: 'Server URL', exact: true }).fill('invalid-url')
  await a.page.getByRole('button', { name: 'Save and connect', exact: true }).click()
  await expect(a.page.getByRole('alert')).toContainText('Invalid server URL')
  await navigate(a.page, 'About')
  await expect(
    a.page
      .getByRole('row')
      .filter({ has: a.page.getByRole('cell', { name: 'Connection', exact: true }) }),
  ).toContainText('Connected')
  await expect(a.page.getByRole('row').filter({ hasText: 'Cookie access' })).toContainText(
    'Available',
  )
  await expect(a.page.getByRole('row').filter({ hasText: 'Enabled policies' })).toContainText(
    '0 / 0',
  )
  await expect(a.page.getByRole('row').filter({ hasText: 'Registered keys' })).toContainText('0')
  expect(await a.page.locator('[data-slot=card]').innerText()).not.toContain(token)
  await a.page.screenshot({
    path: join(screenshots, 'about-en.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await navigate(a.page, 'Policies')
  await a.page.getByRole('button', { name: 'New policy', exact: true }).click()
  const englishDialog = a.page.getByRole('dialog', { name: 'New policy', exact: true })
  await englishDialog
    .getByRole('textbox', { name: 'Policy name', exact: true })
    .fill('English draft')
  await englishDialog.getByRole('textbox', { name: 'Domain', exact: true }).fill('example.com')
  await englishDialog.getByRole('tab', { name: 'Advanced', exact: true }).click()
  await expect(englishDialog.getByRole('textbox', { name: 'Path', exact: true })).toHaveAttribute(
    'placeholder',
    'Any',
  )
  await expect(
    englishDialog.getByRole('switch', { name: 'Allow Cookie writes', exact: true }),
  ).toBeVisible()
  await englishDialog
    .getByRole('switch', { name: 'Enable JSONPath extraction', exact: true })
    .click()
  await englishDialog.getByRole('textbox', { name: 'JSONPath', exact: true }).fill('invalid')
  await englishDialog.getByRole('button', { name: 'Test', exact: true }).click()
  await expect(englishDialog.getByRole('alert')).toContainText('JSONPath must start with $')
  await a.page.screenshot({
    path: join(screenshots, 'policy-en.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await englishDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await navigate(a.page, 'Keys')
  await expect(a.page.getByText('No keys', { exact: true })).toBeVisible()
  await navigate(a.page, 'Logs')
  await expect(a.page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
  await mirror.reload()
  await expect(mirror.getByRole('heading', { name: 'Policies', exact: true })).toBeVisible()
  await a.page.setViewportSize({ width: 390, height: 850 })
  await navigate(a.page, 'About')
  expect(await a.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await a.page.screenshot({
    path: join(screenshots, 'mobile-about-en.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await navigate(a.page, 'Settings')
  await expect(a.page.getByRole('combobox', { name: 'Language', exact: true })).toBeVisible()
  await a.page.screenshot({
    path: join(screenshots, 'settings-en.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await choose(a.page, 'Language', '简体中文')
  await expect(mirror.getByRole('heading', { name: '策略', exact: true })).toBeVisible()
  await expect(languagePopup.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await expect(a.page).toHaveTitle('CookieTap')
  await a.page.setViewportSize({ width: 1440, height: 1000 })
  await mirror.close()
  await languagePopup.close()
  console.log(
    '通过：双语导航与表单、错误翻译、语言持久化及跨页面同步，切换不重连且保留未保存表单，关于状态准确',
  )
  await navigate(a.page, '策略')
  await a.page.getByRole('button', { name: '新建策略', exact: true }).click()
  const autoDialog = a.page.getByRole('dialog')
  const domainInput = autoDialog.getByRole('textbox', { name: '域名', exact: true })
  const originInput = autoDialog.getByRole('textbox', { name: '授权网站范围', exact: true })
  await domainInput.fill('example.com')
  await expect(originInput).toHaveValue('*://*.example.com/*')
  // 策略说明默认收起，点按 ? 图标才显示。
  const help = a.page.getByRole('tooltip').getByText('策略规定 Agent 能读取哪些 Cookie')
  await expect(help).toHaveCount(0)
  await autoDialog.getByRole('button', { name: '策略说明', exact: true }).click()
  await expect(help).toHaveCount(1)
  await a.page.screenshot({ path: join(screenshots, 'policy-help.png'), animations: 'disabled' })
  // 提示允许鼠标移入阅读，需连续移动才会判定为离开。
  await a.page.mouse.move(700, 800, { steps: 5 })
  await expect(help).toHaveCount(0)
  await choose(a.page, '域名匹配方式', '仅这个域名')
  await expect(originInput).toHaveValue('*://example.com/*')
  await originInput.fill('https://custom.example.com/*')
  await domainInput.fill('other.example.com')
  await expect(originInput).toHaveValue('https://custom.example.com/*')
  await autoDialog.getByRole('button', { name: '自动生成', exact: true }).click()
  await expect(originInput).toHaveValue('*://other.example.com/*')
  await choose(a.page, '域名匹配方式', '包含')
  await domainInput.fill('example')
  await expect(originInput).toHaveValue('')
  await expect(autoDialog.getByRole('textbox', { name: '路径', exact: true })).toHaveCount(0)
  await expect(autoDialog.getByRole('textbox', { name: 'Cookie 值', exact: true })).toHaveCount(0)
  await expect(
    autoDialog.getByRole('switch', { name: '允许写入 Cookie', exact: true }),
  ).toHaveCount(0)
  await expect(
    autoDialog.getByRole('switch', { name: '启用 JSONPath 提取', exact: true }),
  ).toHaveCount(0)
  await expect(autoDialog.getByRole('tab', { name: '基础', exact: true })).toHaveAttribute(
    'data-state',
    'active',
  )
  await autoDialog.getByRole('tab', { name: '高级', exact: true }).click()
  await expect(autoDialog.getByRole('textbox', { name: '路径', exact: true })).toBeVisible()
  await expect(autoDialog.getByRole('textbox', { name: 'Cookie 值', exact: true })).toBeVisible()
  await expect(autoDialog.getByRole('checkbox', { name: '区分大小写', exact: true })).toHaveCount(3)
  for (const checkbox of await autoDialog.getByRole('checkbox').all())
    await expect(checkbox).toBeChecked()
  await autoDialog.getByRole('textbox', { name: '路径', exact: true }).fill('/kept')
  await autoDialog.getByRole('textbox', { name: 'Cookie 值', exact: true }).fill('kept-value')
  await autoDialog.getByRole('switch', { name: '启用 JSONPath 提取', exact: true }).click()
  await autoDialog.getByRole('textbox', { name: 'JSONPath', exact: true }).fill('$.kept')
  await autoDialog.getByRole('switch', { name: '允许写入 Cookie', exact: true }).click()
  await autoDialog.getByRole('tab', { name: '基础', exact: true }).click()
  await expect(autoDialog.getByRole('textbox', { name: 'Cookie 名称', exact: true })).toBeVisible()
  await autoDialog.getByRole('tab', { name: '高级', exact: true }).click()
  await expect(autoDialog.getByRole('textbox', { name: '路径', exact: true })).toHaveValue('/kept')
  await expect(autoDialog.getByRole('textbox', { name: 'Cookie 值', exact: true })).toHaveValue(
    'kept-value',
  )
  await expect(autoDialog.getByRole('textbox', { name: 'JSONPath', exact: true })).toHaveValue(
    '$.kept',
  )
  await expect(
    autoDialog.getByRole('switch', { name: '允许写入 Cookie', exact: true }),
  ).toBeChecked()
  await autoDialog.getByRole('button', { name: '取消', exact: true }).click()
  await expect(autoDialog).not.toBeVisible()
  console.log('通过：默认浏览器名称版本、收起侧栏隐藏文案与版本号、授权域名自动生成和手动覆盖')
  await createPolicy(a.page, '本地会话', 'session')
  const key = await createKey(a.page, '测试 Agent', ['本地会话'])
  let response = await pull(key.secret)
  expect(response.status).toBe(200)
  expect(response.body.results).toHaveLength(1)
  expect(response.body.results[0].value).toBe('ct-live-cookie-browser-a')
  expect(response.body.results[0]).toMatchObject({
    path: '/',
    httpOnly: true,
    secure: false,
    session: true,
    hostOnly: true,
    expirationDate: null,
    sameSite: 'lax',
    size: Buffer.byteLength('sessionct-live-cookie-browser-a'),
  })
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(response.body.header).toBeUndefined()
  console.log('通过：真实 HttpOnly Cookie → 扩展策略 → WS → Go HTTP，固定 JSON 响应')
  const localPolicy = (await snapshot(a.page)).policies.find((policy) => policy.name === '本地会话')
  const writeInput = {
    url: `http://127.0.0.1:${fixturePort}/`,
    name: 'session',
    value: 'ct-written-test',
    path: '/',
    httpOnly: true,
    secure: false,
    sameSite: 'strict',
    expirationDate: Math.floor(Date.now() / 1000) + 3600,
  }
  expect((await setCookie(key.secret, localPolicy.id, writeInput)).body.error.code).toBe(
    'POLICY_DENIED',
  )
  await navigate(a.page, '策略')
  const registeredBefore = (await snapshot(a.page)).status.lastConnected
  await a.page.getByRole('button', { name: '编辑策略：本地会话', exact: true }).click()
  await a.page.getByRole('tab', { name: '高级', exact: true }).click()
  await choose(a.page, '路径匹配方式', '精确')
  await a.page.getByRole('textbox', { name: '路径', exact: true }).fill('/')
  await a.page.getByRole('switch', { name: '允许写入 Cookie', exact: true }).click()
  await a.page.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(a.page.getByRole('dialog')).not.toBeVisible()
  await expect
    .poll(async () => (await snapshot(a.page)).status.lastConnected)
    .toBeGreaterThan(registeredBefore)
  const written = await setCookie(key.secret, localPolicy.id, writeInput)
  expect(written.status).toBe(200)
  expect(written.body.cookie).toMatchObject({
    name: 'session',
    value: 'ct-written-test',
    path: '/',
    httpOnly: true,
    session: false,
    sameSite: 'strict',
    expirationDate: writeInput.expirationDate,
  })
  expect(
    (await a.context.cookies(writeInput.url)).find((cookie) => cookie.name === 'session').value,
  ).toBe('ct-written-test')
  expect((await pull(key.secret)).body.results[0].value).toBe('ct-written-test')
  expect(
    (await setCookie(key.secret, localPolicy.id, { ...writeInput, name: 'outside' })).status,
  ).toBe(403)
  expect(
    (await setCookie(key.secret, localPolicy.id, { ...writeInput, path: '/outside' })).status,
  ).toBe(403)
  expect((await setCookie(key.secret, 'unbound-policy', writeInput)).status).toBe(403)
  expect(
    (
      await setCookie(key.secret, localPolicy.id, {
        ...writeInput,
        value: 'ct-live-cookie-browser-a',
        sameSite: 'lax',
        expirationDate: undefined,
      })
    ).status,
  ).toBe(200)
  console.log('通过：Cookie 完整属性、默认只读、显式写授权、真实 Cookie 设置与读取、策略越界拒绝')
  await navigate(a.page, '策略')
  await a.page.getByRole('button', { name: '编辑策略：本地会话', exact: true }).click()
  await a.page.getByRole('button', { name: '测试', exact: true }).click()
  await expect(a.page.getByText('命中 1 项', { exact: true })).toBeVisible()
  await expect(a.page.getByText('ct-li*****ser-a', { exact: true })).toBeVisible()
  expect(await a.page.getByRole('dialog').innerText()).not.toContain('ct-live-cookie-browser-a')
  const previewMessage = await a.page.evaluate(async (id) => {
    const state = (await chrome.runtime.sendMessage({ type: 'state' })).data
    return await chrome.runtime.sendMessage({
      type: 'preview',
      policy: state.policies.find((policy) => policy.id === id),
    })
  }, localPolicy.id)
  expect(previewMessage.data.results[0].value).toBe('ct-li*****ser-a')
  await a.page.screenshot({
    path: join(screenshots, 'policy-basic-preview.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await a.page.getByRole('textbox', { name: '策略名称', exact: true }).fill('临时预览')
  await expect(a.page.getByText('命中 1 项', { exact: true })).not.toBeVisible()
  await a.page.getByRole('button', { name: '取消', exact: true }).click()
  // 编辑已绑定密钥的策略：提示影响范围，写入前必须限定名称。
  await a.page.getByRole('button', { name: '编辑策略：本地会话', exact: true }).click()
  await expect(
    a.page.getByText('修改会影响已绑定的密钥：测试 Agent', { exact: true }),
  ).toBeVisible()
  await a.page.getByRole('textbox', { name: 'Cookie 名称', exact: true }).fill('')
  await a.page.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(a.page.getByText('允许写入时，必须限定 Cookie 名称', { exact: true })).toBeVisible()
  await a.page.getByRole('button', { name: '取消', exact: true }).click()
  // 弹窗入口：预填网站，从浏览器勾选多个 Cookie，再排除其中一个。
  // 测试中弹窗以标签页打开，替换活动标签页查询来模拟用户正在浏览的网站。
  const launcher = await a.context.newPage()
  await launcher.addInitScript(() => {
    chrome.tabs.query = async () => [{ url: 'http://127.0.0.1:1234/login?next=secret' }]
  })
  await launcher.goto(`chrome-extension://${a.id}/popup.html`)
  const opened = a.context.waitForEvent('page')
  await launcher.getByRole('button', { name: '为 127.0.0.1 新建策略', exact: true }).click()
  const quick = await opened
  quick.on('pageerror', (e) => errors.push(e.message))
  const quickDialog = quick.getByRole('dialog', { name: '新建策略', exact: true })
  await expect(quickDialog.getByRole('textbox', { name: '域名', exact: true })).toHaveValue(
    '127.0.0.1',
  )
  expect(new URL(quick.url()).hash).toBe('')
  await quickDialog.getByRole('button', { name: '从浏览器选择', exact: true }).click()
  for (const cookieName of ['json_session', 'session'])
    await quickDialog.getByRole('checkbox', { name: cookieName, exact: true }).click()
  await expect(quickDialog.getByRole('textbox', { name: 'Cookie 名称', exact: true })).toHaveValue(
    'json_session, session',
  )
  expect(await quickDialog.innerText()).not.toContain('ct-live-cookie-browser-a')
  await quickDialog.getByRole('button', { name: '测试', exact: true }).click()
  await expect(quickDialog.getByText('命中 2 项', { exact: true })).toBeVisible()
  await quick.screenshot({ path: join(screenshots, 'policy-pick.png'), animations: 'disabled' })
  // 未填策略名称也能测试；再次点击收起列表，已选名称保留。
  const pickedItem = quickDialog.getByRole('checkbox', { name: 'json_session', exact: true })
  await quickDialog.getByRole('button', { name: '收起列表', exact: true }).click()
  await expect(pickedItem).toHaveCount(0)
  await quickDialog.getByRole('button', { name: '从浏览器选择', exact: true }).click()
  await expect(pickedItem).toBeChecked()
  await quickDialog.getByRole('textbox', { name: '策略名称', exact: true }).fill('勾选创建')
  await quickDialog.getByRole('tab', { name: '高级', exact: true }).click()
  await quickDialog
    .getByRole('textbox', { name: '排除 Cookie 名称', exact: true })
    .fill('json_session')
  await quickDialog.getByRole('button', { name: '测试', exact: true }).click()
  await expect(quickDialog.getByText('命中 1 项', { exact: true })).toBeVisible()
  await quickDialog.getByRole('button', { name: '保存并授权', exact: true }).click()
  await expect(quickDialog).not.toBeVisible()
  const quickPolicy = (await snapshot(quick)).policies.find((item) => item.name === '勾选创建')
  expect(quickPolicy).toMatchObject({
    domain: { mode: 'site', pattern: '127.0.0.1' },
    cookieName: { mode: 'list', pattern: 'json_session, session' },
    allowedOrigins: ['*://127.0.0.1/*'],
  })
  await quick.screenshot({ path: join(screenshots, 'policy-list.png'), animations: 'disabled' })
  await quick.evaluate(
    (id) => chrome.runtime.sendMessage({ type: 'policy.delete', id }),
    quickPolicy.id,
  )
  await quick.close()
  console.log('通过：预填网站、勾选 Cookie、排除名称、写入约束与受影响密钥提示')
  // 策略很多时：已绑定的在最前，可搜索、批量勾选和只看已选；回车不会误提交。
  const bulk = Array.from({ length: 30 }, (_, index) => 'bulk-' + index)
  await a.page.evaluate(async (ids) => {
    for (const id of ids)
      await chrome.runtime.sendMessage({
        type: 'policy.save',
        policy: {
          id,
          name: '批量策略 ' + id,
          enabled: true,
          domain: { mode: 'site', pattern: id + '.example.com' },
          allowedOrigins: ['*://*.' + id + '.example.com/*'],
          createdAt: 1,
          updatedAt: 1,
        },
      })
  }, bulk)
  await navigate(a.page, '密钥')
  await a.page.getByRole('button', { name: '编辑密钥：测试 Agent', exact: true }).click()
  const keyDialog = a.page.getByRole('dialog')
  const bindings = keyDialog.getByRole('checkbox')
  await expect(keyDialog.getByText('已选 1 / 31', { exact: true })).toBeVisible()
  await expect(bindings.first()).toHaveAccessibleName('本地会话')
  const search = keyDialog.getByRole('searchbox', { name: '搜索策略', exact: true })
  await search.fill('bulk-7.example')
  await expect(bindings).toHaveCount(1)
  await search.press('Enter')
  await bindings.first().click()
  await search.fill('bulk-2')
  await keyDialog.getByRole('button', { name: '全部勾选', exact: true }).click()
  await expect(keyDialog.getByText('已选 13 / 31', { exact: true })).toBeVisible()
  await a.page.screenshot({ path: join(screenshots, 'key-search.png'), animations: 'disabled' })
  await search.fill('不存在')
  await expect(keyDialog.getByText('没有找到匹配的策略', { exact: true })).toBeVisible()
  await search.fill('')
  await a.page.screenshot({ path: join(screenshots, 'key-dialog.png'), animations: 'disabled' })
  await keyDialog.getByRole('switch', { name: '只看已选', exact: true }).click()
  await expect(bindings).toHaveCount(13)
  await a.page.setViewportSize({ width: 390, height: 850 })
  expect(await a.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  // 窄屏下底部按钮始终可见，不随策略列表滚走。
  await expect(keyDialog.getByRole('button', { name: '保存修改', exact: true })).toBeInViewport({
    ratio: 1,
  })
  await a.page.waitForTimeout(300)
  await a.page.screenshot({ path: join(screenshots, 'mobile-key.png'), animations: 'disabled' })
  await a.page.setViewportSize({ width: 1440, height: 1000 })
  // 过期时间使用中文日历组件，不使用浏览器原生控件。
  await keyDialog.getByRole('button', { name: '过期时间', exact: true }).click()
  const calendar = a.page.getByRole('dialog', { name: '过期时间', exact: true })
  const nextMonth = await a.page.evaluate(() => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 15)
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
  })
  await expect(calendar).toContainText(/\d+月/)
  await expect(calendar.getByText('一', { exact: true })).toBeVisible()
  await calendar.locator('[class*=nav] button, nav button').last().click()
  await calendar.locator('td:not([data-outside]) button').getByText('15', { exact: true }).click()
  await choose(a.page, '小时', '08')
  await a.page.screenshot({ path: join(screenshots, 'date-picker.png'), animations: 'disabled' })
  // 隐藏的表单控件不能撑大对话框，否则内容会被顶出可视区域。
  expect(
    await a.page
      .getByRole('dialog', { name: '编辑密钥', exact: true })
      .evaluate((node) => [node.scrollTop, node.scrollHeight - node.clientHeight]),
  ).toEqual([0, 0])
  await calendar.getByRole('button', { name: '完成', exact: true }).click()
  await expect(calendar).toHaveCount(0)
  const expiryButton = keyDialog.getByRole('button', { name: /^过期时间/ })
  await expect(expiryButton).toHaveText(nextMonth + '-15 08:59')
  await expiryButton.click()
  await calendar.getByRole('button', { name: '清除', exact: true }).click()
  await expect(expiryButton).toHaveText('永不过期')
  expect(await a.page.locator('input[type^=date], input[type=time]').count()).toBe(0)
  await keyDialog.getByRole('button', { name: '取消', exact: true }).click()
  await a.page.evaluate(async (ids) => {
    for (const id of ids) await chrome.runtime.sendMessage({ type: 'policy.delete', id })
  }, bulk)
  console.log('通过：大量策略下的密钥绑定搜索、批量勾选与只看已选')
  await createPolicy(a.page, 'JSON 数组', 'json_session', '$.tokens')
  const jsonKey = await createKey(a.page, 'JSON Agent', ['JSON 数组'])
  response = await pull(jsonKey.secret)
  expect(response.status).toBe(200)
  expect(response.body.results).toHaveLength(1)
  expect(response.body.results[0].value).toHaveLength(2)
  await navigate(a.page, '策略')
  await a.page.getByRole('button', { name: '编辑策略：JSON 数组', exact: true }).click()
  await a.page.getByRole('tab', { name: '高级', exact: true }).click()
  await a.page.getByRole('textbox', { name: 'JSONPath', exact: true }).fill('$.tokens[*]')
  await a.page.getByRole('button', { name: '保存修改', exact: true }).click()
  await expect(a.page.getByRole('dialog')).not.toBeVisible()
  await expect
    .poll(async () => (await pull(jsonKey.secret)).body.results?.length, { timeout: 5000 })
    .toBe(2)
  console.log('通过：JSONPath 数组节点与多个命中明确区分，预览值在后台脱敏')
  const mergedKey = await createKey(a.page, '多策略测试', ['本地会话', 'JSON 数组'])
  expect((await pull(mergedKey.secret)).body.results).toHaveLength(3)
  const selected = await pull(mergedKey.secret, '?policy=' + encodeURIComponent(localPolicy.id))
  expect(selected.body.results).toHaveLength(1)
  expect(selected.body.results[0].policyId).toBe(localPolicy.id)
  expect(
    (await pull(mergedKey.secret, '?policy=' + encodeURIComponent('JSON 数组'))).body.results,
  ).toHaveLength(2)
  await navigate(a.page, '策略')
  await a.page.getByRole('switch', { name: '启用策略：JSON 数组', exact: true }).click()
  await expect.poll(async () => (await pull(mergedKey.secret)).body.results?.length).toBe(1)
  expect((await pull(mergedKey.secret)).body.policies.map((item) => item.status).sort()).toEqual([
    'disabled',
    'ok',
  ])
  await a.page.getByRole('switch', { name: '启用策略：JSON 数组', exact: true }).click()
  await expect.poll(async () => (await pull(mergedKey.secret)).body.results?.length).toBe(3)
  await a.page.getByRole('button', { name: '编辑策略：JSON 数组', exact: true }).click()
  await a.page.getByRole('tab', { name: '高级', exact: true }).click()
  await a.page.getByRole('button', { name: '测试', exact: true }).click()
  await expect(a.page.getByText('命中 2 项', { exact: true })).toBeVisible()
  expect(await a.page.getByRole('dialog').innerText()).not.toContain('fixture-AAA')
  await a.page.screenshot({
    path: join(screenshots, 'policy-advanced-preview.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await a.page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(a.page.getByRole('dialog')).not.toBeVisible()
  console.log(
    '通过：基础/高级保留表单状态、后台首尾脱敏；Pull 默认执行所有启用策略，筛选仅执行指定策略',
  )
  await a.page.emulateMedia({ colorScheme: 'dark' })
  expect(await a.page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    'light',
  )
  await a.page.screenshot({
    path: join(screenshots, 'policies.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await navigate(a.page, '设置')
  const popup = await a.context.newPage()
  await popup.setViewportSize({ width: 380, height: 620 })
  await popup.goto(`chrome-extension://${a.id}/popup.html`)
  await expect(popup.getByRole('button', { name: '暂停', exact: true })).toBeEnabled()
  await popup.emulateMedia({ colorScheme: 'dark' })
  expect(await popup.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    'light',
  )
  await popup.getByRole('button', { name: '暂停', exact: true }).click()
  await expect.poll(async () => (await pull(key.secret)).body.error?.code).toBe('BROWSER_PAUSED')
  expect((await setCookie(key.secret, localPolicy.id, writeInput)).body.error.code).toBe(
    'BROWSER_PAUSED',
  )
  await expect(popup.getByRole('button', { name: '继续', exact: true })).toBeVisible()
  expect(
    (await popup.getByRole('button', { name: '继续', exact: true }).boundingBox()).height,
  ).toBeGreaterThanOrEqual(44)
  await expect(a.page.getByRole('button', { name: '继续', exact: true })).toBeVisible()
  await navigate(a.page, '关于')
  await expect(a.page.getByRole('row').filter({ hasText: '访问状态' })).toContainText('已暂停')
  await expect(a.page.getByRole('row').filter({ hasText: '连接状态' })).toContainText('已连接')
  await navigate(a.page, '设置')
  await popup.screenshot({
    path: join(screenshots, 'popup.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await a.page.getByRole('button', { name: '保存并连接', exact: true }).click()
  await waitState(a.page, 'online')
  expect((await pull(key.secret)).body.error?.code).toBe('BROWSER_PAUSED')
  await popup.getByRole('button', { name: '继续', exact: true }).click()
  await expect.poll(async () => (await pull(key.secret)).status).toBe(200)
  await navigate(a.page, '密钥')
  await expect(a.page.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  const secretInput = a.page.getByLabel('密钥：测试 Agent', { exact: true })
  await expect(secretInput).toHaveAttribute('type', 'password')
  await a.page.getByRole('button', { name: '显示密钥：测试 Agent', exact: true }).click()
  await expect(secretInput).toHaveAttribute('type', 'text')
  await a.page.getByRole('button', { name: '隐藏密钥：测试 Agent', exact: true }).click()
  await expect(secretInput).toHaveAttribute('type', 'password')
  await a.page.screenshot({
    path: join(screenshots, 'keys.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await keyMenu(a.page, '测试 Agent', '重新生成')
  await a.page.getByRole('alertdialog').getByRole('button', { name: '取消', exact: true }).click()
  await expect(a.page.getByRole('alertdialog')).not.toBeVisible()
  expect((await pull(key.secret)).status).toBe(200)
  await keyMenu(a.page, '测试 Agent', '重新生成')
  await a.page.getByRole('button', { name: '确认重新生成', exact: true }).click()
  await expect(a.page.getByRole('alertdialog')).not.toBeVisible()
  await expect.poll(async () => (await pull(key.secret)).status).toBe(401)
  const reset = (await snapshot(a.page)).keys.find((k) => k.id === key.id)
  expect((await pull(reset.secret)).status).toBe(200)
  await keyMenu(a.page, '测试 Agent', '删除')
  await a.page.getByRole('button', { name: '确认删除', exact: true }).click()
  await expect(a.page.getByRole('alertdialog')).not.toBeVisible()
  await expect.poll(async () => (await pull(reset.secret)).status).toBe(401)
  const history = await a.page.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'audit', params: { limit: 200 } }),
  )
  expect(history.data.total).toBeGreaterThan(0)
  expect(history.data.logs.some((log) => log.keyName === '测试 Agent')).toBe(true)
  expect(JSON.stringify(history.data)).not.toContain('ct-live-cookie-browser-a')
  expect(JSON.stringify(history.data)).not.toContain(key.secret)
  await navigate(a.page, '日志')
  await expect(a.page.locator('tbody tr').first()).toBeVisible()
  await expect(a.page.getByRole('columnheader', { name: '密钥', exact: true })).toBeVisible()
  await a.page.getByRole('textbox', { name: '密钥名称筛选', exact: true }).fill('测试 Agent')
  await a.page.getByRole('button', { name: '查询', exact: true }).click()
  await expect
    .poll(async () => {
      const names = await a.page.locator('tbody tr td:nth-child(2)').allTextContents()
      return names.length > 0 && names.every((name) => name === '测试 Agent')
    })
    .toBe(true)
  await a.page.screenshot({
    path: join(screenshots, 'audit.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await a.page.setViewportSize({ width: 390, height: 850 })
  await navigate(a.page, '关于')
  await expect(a.page.getByRole('heading', { name: '关于', exact: true })).toBeVisible()
  await expect(
    a.page.locator('[data-slot=card]').getByText('v' + release.version, { exact: true }),
  ).toBeVisible()
  expect(await a.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await a.page.screenshot({
    path: join(screenshots, 'mobile-about.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await navigate(a.page, '策略')
  expect(await a.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await a.page.screenshot({
    path: join(screenshots, 'mobile.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await a.page.getByRole('button', { name: '新建策略', exact: true }).click()
  const mobileDialog = a.page.getByRole('dialog', { name: '新建策略', exact: true })
  await expect(mobileDialog).toBeVisible()
  expect(await mobileDialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await a.page.screenshot({
    path: join(screenshots, 'mobile-policy-dialog.png'),
    fullPage: true,
    animations: 'disabled',
  })
  await mobileDialog.getByRole('button', { name: '取消', exact: true }).click()
  await expect(mobileDialog).not.toBeVisible()
  await a.page.setViewportSize({ width: 1440, height: 1000 })
  console.log('通过：Popup 暂停/恢复、Key 重置/删除、历史审计与窄屏布局')
  const b = await browser('个人 Edge 配置', 'b')
  await createPolicy(b.page, '本地会话', 'session')
  const otherKey = await createKey(b.page, '第二浏览器 Agent', ['本地会话'])
  response = await pull(otherKey.secret)
  expect(response.body.results[0].value).toBe('ct-live-cookie-browser-b')
  expect((await pull(jsonKey.secret)).body.browser.id).not.toBe(response.body.browser.id)
  const attempted = await a.page.evaluate(
    async (browserId) =>
      chrome.runtime.sendMessage({
        type: 'audit',
        params: { browserId, keyName: '第二浏览器 Agent', limit: 200 },
      }),
    response.body.browser.id,
  )
  expect(attempted.data.total).toBe(0)
  const otherHistory = await b.page.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'audit', params: { limit: 200 } }),
  )
  // 日志保存在各自扩展本地，B 只能看到经过自己的调用。
  expect(otherHistory.data.logs.every((log) => log.keyName === '第二浏览器 Agent')).toBe(true)
  console.log('通过：两个独立浏览器配置分别路由，Cookie 与审计不串用')
  const ungranted = await browser('未授权浏览器', 'a', false)
  const deniedSecret = 'ct_' + randomBytes(32).toString('base64url')
  await ungranted.page.evaluate(async (secret) => {
    const now = Date.now()
    const policy = {
      id: 'no-grant-policy',
      name: '未授权策略',
      enabled: true,
      allowWrite: true,
      domain: { mode: 'exact', pattern: '127.0.0.1' },
      allowedOrigins: ['http://127.0.0.1/*'],
      createdAt: now,
      updatedAt: now,
    }
    const saved = await chrome.runtime.sendMessage({ type: 'policy.save', policy })
    if (!saved.ok) throw new Error(saved.error)
    const added = await chrome.runtime.sendMessage({
      type: 'key.save',
      key: {
        id: 'no-grant-key',
        name: '未授权测试',
        secret,
        policyIds: [policy.id],
        enabled: true,
        createdAt: now,
        updatedAt: now,
      },
    })
    if (!added.ok) throw new Error(added.error)
  }, deniedSecret)
  await expect.poll(async () => (await snapshot(ungranted.page)).status.registered).toBe(1)
  const denied = await pull(deniedSecret)
  expect(denied.status).toBe(200)
  expect(denied.body.results).toEqual([])
  expect(denied.body.policies).toEqual([
    { policyId: 'no-grant-policy', policyName: '未授权策略', status: 'not_authorized' },
  ])
  expect(
    (await setCookie(deniedSecret, 'no-grant-policy', { ...writeInput, name: 'blocked_write' }))
      .body.error.code,
  ).toBe('HOST_PERMISSION_REQUIRED')
  console.log('通过：生产 manifest 未授予 host 权限时返回空结果和未授权原因，不读取或弹窗')
  await stop()
  await waitState(a.page, 'offline')
  // 首次断线提示会变为“无法连接”，此后的自动重试不应再改写状态，否则页面会反复闪动。
  await expect
    .poll(async () => (await snapshot(a.page)).status.message, { timeout: 5000 })
    .toContain('无法连接服务端')
  const statusWrites = await a.page.evaluate(
    () =>
      new Promise((done) => {
        let writes = 0
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area === 'session' && changes.status) writes++
        })
        setTimeout(() => done(writes), 7000)
      }),
  )
  expect(statusWrites).toBe(0)
  // 离线原因并入顶栏状态，不再占用每个页面。
  await expect(a.page.getByRole('alert')).toHaveCount(0)
  await a.page.locator('header').getByRole('button', { name: '已离线', exact: true }).click()
  await expect(a.page.getByRole('tooltip')).toContainText('无法连接服务端')
  await navigate(a.page, '关于')
  await expect(a.page.getByRole('row').filter({ hasText: '访问状态' })).toContainText('不可用')
  await expect(a.page.getByRole('row').filter({ hasText: '已注册密钥' })).toContainText('—')
  await extensionDiagnostics(a.context, a.id)
  await ungranted.context.close()
  contexts.splice(contexts.indexOf(ungranted.context), 1)
  const offlineBoot = await chromium.launchPersistentContext(ungranted.profile, {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${ungranted.extensionPath}`,
      `--load-extension=${ungranted.extensionPath}`,
    ],
  })
  contexts.push(offlineBoot)
  const offlinePage = await offlineBoot.newPage()
  await offlinePage.goto(`chrome-extension://${ungranted.id}/options.html`)
  await waitState(offlinePage, 'offline')
  await extensionDiagnostics(offlineBoot, ungranted.id)
  await offlineBoot.close()
  contexts.splice(contexts.indexOf(offlineBoot), 1)
  console.log('通过：开发者模式下，服务停止后的扩展管理页无运行错误或 manifest 错误')
  token = 'tap_' + randomBytes(32).toString('base64url')
  await start()
  await waitState(a.page, 'auth_error')
  await waitState(b.page, 'auth_error')
  await expect(a.page.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await expect(popup.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  expect((await pull(jsonKey.secret)).status).toBe(401)
  expect((await pull(otherKey.secret)).status).toBe(401)
  await configure(a.page, token, '工作 Chrome')
  expect((await pull(jsonKey.secret)).status).toBe(200)
  expect((await pull(otherKey.secret)).status).toBe(401)
  const preserved = await a.page.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'audit', params: { limit: 200 } }),
  )
  expect(preserved.data.total).toBeGreaterThan(5)
  await configure(b.page, token, '个人 Edge 配置')
  expect((await pull(otherKey.secret)).status).toBe(200)
  await a.page.screenshot({
    path: join(screenshots, 'settings.png'),
    fullPage: true,
    animations: 'disabled',
  })
  console.log('通过：TAP_TOKEN 轮换使全部旧连接失效，更新配置后原 Key 恢复，本地日志保留')
  // 等待超过 MV3 的 30 秒空闲窗口，验证真实 WS 心跳保活。
  await new Promise((resolve) => setTimeout(resolve, 35000))
  expect((await pull(jsonKey.secret)).status).toBe(200)
  const beforeClose = await snapshot(a.page)
  await a.context.close()
  contexts.splice(contexts.indexOf(a.context), 1)
  await expect
    .poll(async () => {
      const res = await fetch(base + '/api/v1/status', {
        headers: { Authorization: 'Bearer ' + jsonKey.secret },
      })
      return (await res.json()).online
    })
    .toBe(false)
  expect((await pull(jsonKey.secret)).status).toBe(503)
  const recontext = await chromium.launchPersistentContext(join(temp, 'profile-工作 Chrome'), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1200, height: 900 },
    args: [
      `--disable-extensions-except=${join(temp, 'extension-工作 Chrome')}`,
      `--load-extension=${join(temp, 'extension-工作 Chrome')}`,
    ],
  })
  contexts.push(recontext)
  const reopened = await recontext.newPage()
  await reopened.goto(`chrome-extension://${a.id}/options.html`)
  await waitState(reopened, 'online')
  expect((await snapshot(reopened)).settings.browserId).toBe(beforeClose.settings.browserId)
  expect((await pull(jsonKey.secret)).status).toBe(200)
  console.log('通过：超过 30 秒心跳保活、关闭浏览器立即离线、同一配置重启重新注册')
  expect(errors).toEqual([])
  await stop()
  console.log('全部浏览器验收通过')
} catch (error) {
  for (let i = 0; i < contexts.length; i++) {
    const page = contexts[i].pages().find((p) => p.url().includes('/options.html'))
    if (page)
      await page
        .screenshot({
          path: join(screenshots, `failure-${i}.png`),
          fullPage: true,
          animations: 'disabled',
        })
        .catch(() => {})
  }
  throw error
} finally {
  for (const context of contexts) await context.close().catch(() => {})
  await stop()
  await new Promise((resolve) => fixture.close(resolve))
  await rm(temp, { recursive: true, force: true })
}
