import { useSyncExternalStore } from 'react'

export type Language = 'zh-CN' | 'en'
const english: Record<string, string> = {
  连接方式: 'Connection mode',
  '本地 MCP': 'Local MCP',
  'HTTP / 远程服务': 'HTTP / remote service',
  本机中继端口: 'Local relay port',
  '复制 MCP 配置': 'Copy MCP configuration',
  '把本浏览器的密钥填入 Agent 的 MCP 配置即可自动连接':
    'Add a key from this browser to your Agent’s MCP config to connect automatically',
  '等待 Agent 启动 CookieTap MCP': 'Waiting for Agent to start CookieTap MCP',
  'MCP 密钥未匹配，请确认 Agent 配置了本浏览器中已启用的密钥':
    'MCP key mismatch — configure your Agent with an enabled key from this browser',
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
  编辑策略: 'Edit policy',
  创建密钥: 'New key',
  删除策略: 'Delete policy',
  '删除后，该策略会从所有关联密钥中移除；仅绑定此策略的密钥会被自动禁用，历史日志不受影响。':
    'This removes the policy from all bound keys. Any key bound only to this policy will be disabled. Existing logs are kept.',
  确认删除: 'Delete',
  授权已更新: 'Permissions updated',
  暂无策略: 'No policies',
  重新生成密钥: 'Regenerate key',
  '生成新密钥后，旧密钥会立即失效，请记得同步更新 Agent 或脚本中的配置。':
    'The current key stops working immediately. Update your Agent or scripts with the new key.',
  确认重新生成: 'Regenerate',
  删除密钥: 'Delete key',
  '删除后，该密钥会立即失效且无法恢复，历史调用日志仍会保留。':
    'This key stops working immediately and cannot be restored. Past logs remain available.',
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
  尚未连接: 'Not connected',
  打开控制台: 'Open dashboard',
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
  策略名称: 'Policy name',
  基础: 'Basic',
  高级: 'Advanced',
  授权网站范围: 'Allowed origins',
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
  '策略已保存，网站尚未授权': 'Policy saved, site access not granted yet',
  '网站尚未授权，无法测试': 'Site access not granted, cannot test',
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
  来源: 'Source',
  远程服务: 'Remote service',
  最大日志数量: 'Maximum log entries',
  达到上限后从最早的记录开始删除: 'Oldest entries are deleted first once the limit is reached',
  连接: 'Connection',
  'Agent 通过本地 MCP 或远程服务访问本浏览器的 Cookie':
    'Agents access this browser’s Cookies through Local MCP or a remote service',
  调用日志: 'Call logs',
  '日志保存在本浏览器，切换连接方式或中继未运行时也能查看':
    'Stored in this browser, so they stay viewable after switching modes or when no relay is running',
  界面: 'Interface',
  本浏览器: 'This browser',
  管理页与弹窗的显示偏好: 'Display preferences for the dashboard and popup',
  '切换后立即生效，不会断开连接': 'Applies immediately without reconnecting',
  '最大日志数量须为 {min}–{max} 的整数':
    'Maximum log entries must be an integer from {min} to {max}',
  最大日志数量无效: 'Invalid maximum log entries',
  日志设置已保存: 'Log settings saved',
  保存: 'Save',
  耗时: 'Latency',
  写入: 'Write',
  读取: 'Read',
  '共 {count} 条': 'Total: {count}',
  上一页: 'Previous page',
  下一页: 'Next page',
  '请填写 TAP_TOKEN': 'Enter TAP_TOKEN',
  服务端地址: 'Server URL',
  连接地址: 'Endpoint',
  '隐藏 TAP_TOKEN': 'Hide TAP_TOKEN',
  '显示 TAP_TOKEN': 'Show TAP_TOKEN',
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
  访问状态: 'Cookie access',
  可用: 'Available',
  不可用: 'Unavailable',
  未配置: 'Not configured',
  已启用策略: 'Enabled policies',
  已授权策略: 'Authorized policies',
  已注册密钥: 'Registered keys',
  最近连接: 'Last connected',
  从未连接: 'Never',
  连接中: 'Connecting',
  已连接: 'Connected',
  已离线: 'Offline',
  'TAP_TOKEN 错误': 'Invalid TAP_TOKEN',
  连接异常: 'Connection error',
  包含: 'Contains',
  前缀: 'Starts with',
  后缀: 'Ends with',
  精确: 'Exact',
  正则: 'Regex',
  '扩展后台暂不可用，请刷新重试': 'Extension background unavailable — reload and try again',
  '操作失败，请重试': 'Operation failed — please try again',
  操作失败: 'Operation failed',
  请先配置服务端连接: 'Configure your CookieTap server first',
  '服务端地址无效，请使用 http(s):// 或 ws(s)://':
    'Invalid server URL — use http(s):// or ws(s)://',
  '请填写服务端根地址，不要包含账号、参数或额外路径':
    'Enter the server root URL without credentials, query params, or extra paths',
  '远程服务端必须使用 HTTPS 或 WSS': 'Remote servers require HTTPS or WSS',
  '最多保存 128 条策略': 'Up to 128 policies allowed',
  '请填写密钥名称，并绑定 1–64 条现有策略': 'Enter a key name and bind 1–64 existing policies',
  过期时间必须晚于当前时间: 'Expiry time must be in the future',
  '最多保存 256 个密钥': 'Up to 256 keys allowed',
  '匹配内容不能为空，且不超过 1024 个字符': 'Pattern must be 1–1024 characters',
  '策略名称须为 1–128 个字符': 'Policy name must be 1–128 characters',
  '请填写有效的授权网站范围，例如 https://example.com/*':
    'Enter valid allowed origins, such as https://example.com/*',
  '命中结果超过 1000 条，请缩小策略范围': 'More than 1000 matches — narrow the policy scope',
  'JSONPath 字符串未闭合': 'Unterminated JSONPath string',
  'JSONPath 转义无效': 'Invalid JSONPath escape',
  'JSONPath 括号顺序无效': 'Invalid JSONPath bracket order',
  'JSONPath 括号或引号不完整': 'Incomplete JSONPath brackets or quotes',
  'JSONPath 筛选仅支持路径、JSON 常量及比较运算':
    'JSONPath filters only support paths, JSON literals, and comparisons',
  'JSONPath 筛选常量不支持对象或数组': 'JSONPath filter literals cannot be objects or arrays',
  'JSONPath 比较表达式无效': 'Invalid JSONPath comparison',
  '不支持的 JSONPath 筛选表达式': 'Unsupported JSONPath filter',
  'JSONPath 切片步长不能为 0': 'JSONPath slice step cannot be zero',
  '不支持的 JSONPath 选择器': 'Unsupported JSONPath selector',
  'JSONPath 必须以 $ 开头且不超过 512 字符': 'JSONPath must start with $ (max 512 chars)',
  'JSONPath 路径格式无效': 'Invalid JSONPath syntax',
  'JSONPath 方括号未闭合': 'Unterminated JSONPath brackets',
  'JSONPath 属性名无效，请用方括号包裹特殊名称':
    'Invalid JSONPath property — wrap special names in brackets',
  'JSONPath 层数超过上限': 'JSONPath exceeds depth limit',
  'JSONPath 遍历超过 10000 节点上限': 'JSONPath exceeds 10000 visited nodes',
  'JSONPath 命中超过 1000 项上限': 'JSONPath exceeds 1000 results',
  尚未连接服务端: 'Not connected to server',
  连接已中断: 'Connection interrupted',
  '连接异常，请检查设置或服务状态': 'Connection error — check settings or server status',
  '正在检查服务…': 'Checking server…',
  '正在连接…': 'Connecting…',
  '目标地址不是兼容的 CookieTap 服务，请检查地址、端口和版本，正在重试…':
    'Not a compatible CookieTap server — check URL, port, and version, retrying…',
  '无法连接服务端，请检查地址、端口和服务是否已启动，正在重试…':
    'Cannot reach server — check URL, port, and service status, retrying…',
  'TAP_TOKEN 错误或已失效，请检查后重连':
    'TAP_TOKEN is incorrect or expired — check it and reconnect',
  '认证超时，请检查服务端地址和版本，正在重试…':
    'Authentication timed out — check server URL and version, retrying…',
  '连接已断开，正在重试…': 'Disconnected, retrying…',
  '密钥注册失败，请检查策略绑定或重复密钥':
    'Key registration failed — check policy bindings or duplicate keys',
  '已连接，等待调用': 'Connected, ready for requests',
  日志查询失败: 'Failed to load logs',
  无法打开日志库: 'Unable to open the log database',
  日志写入失败: 'Failed to write logs',
  日志写入已中止: 'Log write aborted',
  '命中结果超过 1MB，请缩小策略范围': 'Results exceed 1 MiB — narrow the policy scope',
  日志查询超时: 'Log query timed out',
  连接配置无效: 'Invalid connection settings',
  '请先恢复当前浏览器，再测试策略': 'Resume this browser before testing a policy',
  未知操作: 'Unknown action',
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
