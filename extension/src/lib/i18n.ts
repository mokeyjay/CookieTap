import { useSyncExternalStore } from 'react'

export type Language = 'zh-CN' | 'en'
const english: Record<string, string> = {
  连接方式: 'Connection mode',
  '本地 MCP': 'Local MCP',
  'HTTP / 远程服务': 'HTTP / remote service',
  本机中继端口: 'Local relay port',
  '复制 MCP 配置': 'Copy MCP configuration',
  '在 Agent 的 MCP 配置中填写本浏览器的 key，即可自动连接。无需填写 TAP_TOKEN。':
    'Enter a key from this browser in your Agent’s MCP configuration to connect automatically. No TAP_TOKEN is needed.',
  '等待 Agent 启动 CookieTap MCP': 'Waiting for the Agent to start CookieTap MCP',
  'MCP 密钥未匹配，请确认 Agent 配置了本浏览器中启用的 key':
    'MCP key does not match. Configure the Agent with an enabled key from this browser.',
  策略: 'Policies',
  密钥: 'Keys',
  日志: 'Logs',
  设置: 'Settings',
  关于: 'About',
  展开侧栏: 'Expand sidebar',
  收起侧栏: 'Collapse sidebar',
  打开导航: 'Open navigation',
  导航: 'Navigation',
  选择页面: 'Choose a page',
  切换导航: 'Toggle navigation',
  关闭: 'Close',
  已保存: 'Saved',
  已复制: 'Copied',
  复制失败: 'Copy failed',
  重新加载: 'Reload',
  当前浏览器: 'Current browser',
  已暂停: 'Paused',
  已恢复: 'Resumed',
  暂停: 'Pause',
  继续: 'Resume',
  新建策略: 'New policy',
  创建密钥: 'New key',
  删除策略: 'Delete policy',
  '仅绑定此策略的密钥 将被禁用。': 'Keys bound only to this policy will be disabled.',
  确认删除: 'Delete',
  授权已更新: 'Permissions updated',
  暂无策略: 'No policies',
  重新生成密钥: 'Regenerate key',
  '旧 密钥将立即失效。': 'The previous key will stop working immediately.',
  确认重新生成: 'Regenerate',
  删除密钥: 'Delete key',
  '密钥将立即失效，历史记录保留。':
    'The key will stop working immediately. Existing logs will be kept.',
  暂无密钥: 'No keys',
  密钥已保存: 'Key saved',
  取消: 'Cancel',
  操作已完成: 'Done',
  '处理中…': 'Processing…',
  成功: 'Success',
  未命中: 'No matches',
  未授权: 'Not authorized',
  离线: 'Offline',
  '离线 / 暂停': 'Offline / paused',
  超时: 'Timeout',
  错误: 'Error',
  加载中: 'Loading',
  刷新最近记录: 'Refresh recent logs',
  状态: 'Status',
  时间: 'Time',
  历史密钥: 'Historical key',
  暂无记录: 'No logs',
  服务端未连接: 'Server disconnected',
  打开管理控制台: 'Open dashboard',
  编辑密钥: 'Edit key',
  创建访问密钥: 'Create access key',
  密钥名称: 'Key name',
  绑定策略: 'Bound policies',
  已禁用: 'Disabled',
  '过期时间（可选）': 'Expires at (optional)',
  过期时间: 'Expires at',
  '保存中…': 'Saving…',
  保存修改: 'Save changes',
  生成密钥: 'Generate key',
  域名: 'Domain',
  路径: 'Path',
  'Cookie 名称': 'Cookie name',
  授权: 'Authorize',
  启用: 'Enabled',
  操作: 'Action',
  已授权: 'Authorized',
  删除: 'Delete',
  '启用策略：{name}': 'Enable policy: {name}',
  '编辑策略：{name}': 'Edit policy: {name}',
  '策略操作：{name}': 'Policy actions: {name}',
  不限: 'Any',
  区分大小写: 'Case sensitive',
  '{field}匹配方式': '{field} match mode',
  编辑读取策略: 'Edit policy',
  新建读取策略: 'New policy',
  策略名称: 'Policy name',
  基础: 'Basic',
  高级: 'Advanced',
  允许读取的域名范围: 'Allowed origins',
  自动生成: 'Generate automatically',
  'Cookie 值': 'Cookie value',
  '启用 JSONPath 提取': 'Enable JSONPath extraction',
  解码方式: 'Decoding',
  'URL 解码': 'URL decoding',
  不解码: 'None',
  提取值二次匹配: 'Extracted value',
  '允许写入 Cookie': 'Allow Cookie writes',
  '测试中…': 'Testing…',
  测试: 'Test',
  '命中 {count} 项': 'Matches: {count}',
  名称: 'Name',
  预览: 'Preview',
  保存并授权: 'Save and authorize',
  策略已保存: 'Policy saved',
  '已保存，域名尚未授权': 'Saved; site permission has not been granted',
  '密钥：{name}': 'Key: {name}',
  '隐藏密钥：{name}': 'Hide key: {name}',
  '显示密钥：{name}': 'Show key: {name}',
  '复制密钥：{name}': 'Copy key: {name}',
  '启用密钥：{name}': 'Enable key: {name}',
  '编辑密钥：{name}': 'Edit key: {name}',
  '密钥操作：{name}': 'Key actions: {name}',
  已过期: 'Expired',
  已删除: 'Deleted',
  '复制 curl': 'Copy curl',
  重新生成: 'Regenerate',
  结束时间必须晚于开始时间: 'End time must be after start time',
  密钥名称筛选: 'Filter by key name',
  调用状态筛选: 'Filter by status',
  全部状态: 'All statuses',
  '查询中…': 'Searching…',
  查询: 'Search',
  开始时间: 'Start time',
  '结束时间（不包含）': 'End time (exclusive)',
  结束时间: 'End time',
  调用方: 'Caller',
  耗时: 'Latency',
  写入: 'Write',
  读取: 'Read',
  '共 {count} 条': 'Total: {count}',
  上一页: 'Previous page',
  下一页: 'Next page',
  '请填写 TAP_TOKEN': 'Enter TAP_TOKEN',
  服务端地址: 'Server URL',
  隐藏接入密码: 'Hide access token',
  显示接入密码: 'Show access token',
  浏览器别名: 'Browser alias',
  '浏览器 ID': 'Browser ID',
  '复制浏览器 ID': 'Copy browser ID',
  '连接中…': 'Connecting…',
  保存并连接: 'Save and connect',
  重新连接: 'Reconnect',
  语言: 'Language',
  第三方许可: 'Third-party notices',
  开源仓库: 'Source repository',
  连接状态: 'Connection',
  读取状态: 'Cookie access',
  可用: 'Available',
  不可用: 'Unavailable',
  未配置: 'Not configured',
  已启用策略: 'Enabled policies',
  已授权策略: 'Authorized policies',
  有效密钥: 'Active keys',
  已注册密钥: 'Registered keys',
  最近连接: 'Last connected',
  从未连接: 'Never',
  尚未配置: 'Not configured',
  连接中: 'Connecting',
  已连接: 'Connected',
  已离线: 'Offline',
  接入密码错误: 'Invalid access token',
  连接异常: 'Connection error',
  关键字包含: 'Contains',
  前缀匹配: 'Starts with',
  后缀匹配: 'Ends with',
  精确匹配: 'Exact match',
  正则匹配: 'Regex',
  '扩展后台暂不可用，请刷新后重试':
    'The extension background is unavailable. Reload and try again.',
  '操作失败，请重试': 'The operation failed. Try again.',
  操作失败: 'Operation failed',
  '请先连接你的 CookieTap 服务端': 'Connect to your CookieTap server first',
  '服务端地址无效，请使用 http(s):// 或 ws(s):// 地址':
    'Invalid server URL. Use http(s):// or ws(s)://.',
  '请填写服务端根地址，不要包含账号、参数或其他路径':
    'Enter the server root URL without credentials, query parameters or other paths.',
  '远程服务端必须使用 HTTPS / WSS 加密连接': 'Remote servers require HTTPS / WSS.',
  '最多保存 128 条策略': 'You can save up to 128 policies.',
  '密钥信息无效，请填写名称并绑定 1–64 条现有策略':
    'Enter a key name and bind 1–64 existing policies.',
  过期时间必须晚于当前时间: 'The expiry time must be in the future.',
  '最多保存 256 个密钥': 'You can save up to 256 keys.',
  '匹配内容不能为空且不能超过 1024 字符': 'The pattern must contain 1–1024 characters.',
  '策略名称须为 1–128 字符': 'The policy name must contain 1–128 characters.',
  '请填写有效的授权域名范围，例如 https://example.com/*':
    'Enter valid allowed origins, such as https://example.com/*.',
  '结果超过 1000 条，请缩小策略范围': 'More than 1000 results. Narrow the policy scope.',
  'JSONPath 字符串未闭合': 'Unterminated JSONPath string',
  'JSONPath 转义无效': 'Invalid JSONPath escape',
  'JSONPath 括号顺序无效': 'Invalid JSONPath bracket order',
  'JSONPath 括号或引号不完整': 'Incomplete JSONPath brackets or quotes',
  'JSONPath 筛选仅支持路径、JSON 常量及比较运算':
    'JSONPath filters only support paths, JSON literals and comparisons',
  'JSONPath 筛选常量不支持对象或数组': 'JSONPath filter literals cannot be objects or arrays',
  'JSONPath 比较表达式无效': 'Invalid JSONPath comparison',
  '不支持的 JSONPath 筛选表达式': 'Unsupported JSONPath filter',
  'JSONPath 切片步长不能为 0': 'JSONPath slice step cannot be zero',
  '不支持的 JSONPath 选择器': 'Unsupported JSONPath selector',
  'JSONPath 必须以 $ 开头且不超过 512 字符':
    'JSONPath must start with $ and be at most 512 characters.',
  'JSONPath 路径格式无效': 'Invalid JSONPath syntax',
  'JSONPath 方括号未闭合': 'Unterminated JSONPath brackets',
  'JSONPath 属性名无效，请用方括号包裹特殊名称':
    'Invalid JSONPath property. Use bracket notation for special names.',
  'JSONPath 层数超过上限': 'JSONPath exceeds the depth limit',
  'JSONPath 遍历超过 10000 节点上限': 'JSONPath exceeds 10000 visited nodes',
  'JSONPath 命中超过 1000 项上限': 'JSONPath exceeds 1000 results',
  浏览器尚未连接服务端: 'The browser is not connected to the server.',
  连接已中断: 'The connection was interrupted.',
  '连接配置或服务端通信异常，请检查设置':
    'Check your settings: the connection or server communication failed.',
  '正在检查服务端…': 'Checking server…',
  '正在连接服务端…': 'Connecting to server…',
  '目标地址不是兼容的 CookieTap 服务，请检查地址、端口和版本；正在重试…':
    'The URL is not a compatible CookieTap server. Check the URL, port and version. Retrying…',
  '无法连接服务端，请检查地址、端口和服务是否已启动；正在重试…':
    'Cannot reach the server. Check the URL, port and whether the server is running. Retrying…',
  'TAP_TOKEN 错误或已失效，请检查后重新连接':
    'TAP_TOKEN is incorrect or no longer valid. Check it and reconnect.',
  '服务端认证超时，请检查服务端地址和版本；正在重试…':
    'Server authentication timed out. Check the server URL and version. Retrying…',
  '服务端连接已断开，正在重试…': 'Disconnected from the server. Retrying…',
  '密钥注册失败，请检查绑定或重复密钥':
    'Key registration failed. Check bindings and duplicate keys.',
  '浏览器已连接，等待按需拉取': 'Browser connected; waiting for requests',
  审计日志查询失败: 'Log query failed',
  '命中结果超过 1MB，请缩小策略范围': 'Results exceed 1 MiB. Narrow the policy scope.',
  日志查询超时: 'Log query timed out',
  连接信息无效: 'Invalid connection settings',
  '请先恢复当前浏览器，再测试策略': 'Resume this browser before testing a policy.',
  未知操作: 'Unknown operation',
}

let language: Language = 'zh-CN'
const listeners = new Set<() => void>()
const normalize = (value: unknown): Language => (value === 'en' ? 'en' : 'zh-CN')
export const getLanguage = () => language
export function applyLanguage(value: unknown) {
  const next = normalize(value)
  if (typeof document !== 'undefined') document.documentElement.lang = next
  if (next === language) return
  language = next
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function useLanguage() {
  return useSyncExternalStore(subscribe, getLanguage)
}
export async function initializeLanguage() {
  let revision = 0
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.language) {
      revision++
      applyLanguage(changes.language.newValue)
    }
  })
  const before = revision
  const saved = await chrome.storage.local.get('language')
  // 读取初值期间发生的切换优先，避免旧结果覆盖新选择。
  if (before === revision) applyLanguage(saved.language)
}
export async function saveLanguage(value: Language) {
  await chrome.storage.local.set({ language: value })
  applyLanguage(value)
}
const format = (text: string, params: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (token, key) => String(params[key] ?? token))
export function t(message: string, params: Record<string, string | number> = {}): string {
  return format(language === 'en' ? (english[message] ?? message) : message, params)
}
