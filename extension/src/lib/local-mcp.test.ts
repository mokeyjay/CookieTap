import { describe, expect, it } from 'vitest'
import {
  activeKeys,
  connectionAddress,
  connectionMode,
  KEY_MISMATCH,
  localProof,
  mcpConfig,
  needsAttention,
  WAITING_FOR_AGENT,
} from './local-mcp'
import type { AccessKey, RuntimeStatus, Settings } from './types'

describe('本地 MCP', () => {
  const original: Settings = { serverUrl: '', token: '', browserId: 'a', alias: 'a', paused: false }
  it('新配置默认本地连接，旧服务端配置保留原连接方式', () => {
    expect(connectionMode(original)).toBe('local')
    expect(connectionAddress(original)).toBe('http://127.0.0.1:17877')
    const remote = { ...original, serverUrl: 'https://example.com', token: 'tap-test' }
    expect(connectionMode(remote)).toBe('server')
    expect(connectionAddress(remote)).toBe(remote.serverUrl)
    expect(connectionAddress({ ...remote, connectionMode: 'local', localPort: 18888 })).toBe(
      'http://127.0.0.1:18888',
    )
  })
  it('图标红点只在需要用户处理时显示', () => {
    const check = (state: RuntimeStatus['state'], local: boolean, message = '') =>
      needsAttention({ state, message, registered: 0 }, local)
    expect(check('offline', true, WAITING_FOR_AGENT)).toBe(false)
    expect(check('offline', true, '连接已断开，正在重试…')).toBe(false)
    expect(check('offline', true, KEY_MISMATCH)).toBe(false)
    expect(check('offline', false)).toBe(true)
    for (const local of [true, false]) {
      expect(check('online', local)).toBe(false)
      expect(check('connecting', local)).toBe(false)
      expect(check('error', local)).toBe(true)
    }
    expect(check('auth_error', false)).toBe(true)
    expect(check('unconfigured', false)).toBe(true)
  })
  it('MCP 配置把 key 放入宿主环境，并保留自定义端口', () => {
    const config = JSON.parse(mcpConfig('ct-test', 18888)).mcpServers['cookie-tap']
    expect(config.env).toEqual({ COOKIETAP_KEY: 'ct-test', COOKIETAP_RELAY_PORT: '18888' })
    expect(config.command).toBe('cookie-tap')
    expect(config.args).toEqual([])
  })
  it('禁用、过期和未绑定策略的密钥不参与本地握手', () => {
    const key: AccessKey = {
      id: 'a',
      name: 'a',
      secret: 'ct-test',
      enabled: true,
      policyIds: ['p1'],
      createdAt: 1,
      updatedAt: 1,
    }
    expect(
      activeKeys([
        key,
        { ...key, enabled: false },
        { ...key, expiresAt: 1 },
        { ...key, policyIds: [] },
      ]),
    ).toEqual([key])
  })
  it('握手证明按角色、随机数和浏览器隔离，防止反射与重放', async () => {
    const proof = await localProof('ct-test', 'server', 'nonce', 'hash', 'browser-a')
    expect(proof).toMatch(/^[a-f0-9]{64}$/)
    expect(await localProof('ct-test', 'browser', 'nonce', 'hash', 'browser-a')).not.toBe(proof)
    expect(await localProof('ct-test', 'server', 'new-nonce', 'hash', 'browser-a')).not.toBe(proof)
    expect(await localProof('ct-test', 'server', 'nonce', 'hash', 'browser-b')).not.toBe(proof)
  })
})
