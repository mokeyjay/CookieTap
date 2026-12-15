import type { RuntimeStatus } from './types'
import { getLanguage } from './i18n'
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

export function connectionError(status: RuntimeStatus): string {
  return ['auth_error', 'offline', 'error'].includes(status.state) ? status.message : ''
}
