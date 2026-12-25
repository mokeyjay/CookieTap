import type { RuntimeStatus } from './types'
import { getLanguage } from './i18n'
import { KEY_MISMATCH, WAITING_FOR_AGENT } from './local-mcp'
export async function rpc<T = unknown>(
  type: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  const result = await chrome.runtime.sendMessage({ type, ...data })
  if (!result?.ok) throw new Error(result?.error ?? '扩展后台暂不可用，请刷新重试')
  return result.data as T
}
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : '操作失败，请重试'
export const dateText = (time: number) =>
  new Date(time).toLocaleString(getLanguage() === 'en' ? 'en-US' : 'zh-CN', { hour12: false })

export const statusLabels: Record<RuntimeStatus['state'], string> = {
  unconfigured: '未配置',
  connecting: '连接中',
  online: '已连接',
  offline: '已离线',
  auth_error: 'TAP_TOKEN 错误',
  error: '连接异常',
}

/** 需要用户处理的连接错误；离线会自动重连，只体现在连接状态标签里。 */
export function connectionError(status: RuntimeStatus): string {
  return ['auth_error', 'error'].includes(status.state) ? status.message : ''
}

/** 状态标签的文字与说明。本地 MCP 离线通常只是 Agent 还没启动，不算异常。 */
export function connectionStatus(status: RuntimeStatus): { label: string; detail: string } {
  if (status.state === 'offline' && status.message === WAITING_FOR_AGENT)
    return {
      label: '等待 Agent 启动',
      detail: '启动已配置 CookieTap MCP 的 Agent 后会自动连接，无需其他操作',
    }
  if (status.state === 'offline' && status.message === KEY_MISMATCH)
    return { label: '密钥未匹配', detail: status.message }
  return { label: statusLabels[status.state], detail: status.message }
}

export const auditTones: Record<string, 'ok' | 'warn' | 'bad' | 'idle'> = {
  ok: 'ok',
  empty: 'idle',
  unauthorized: 'warn',
  offline: 'idle',
  timeout: 'bad',
  error: 'bad',
}
