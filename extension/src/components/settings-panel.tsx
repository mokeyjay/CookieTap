import { t, saveLanguage, useLanguage, type Language } from '@/lib/i18n'
import { useState, type FormEvent } from 'react'
import { Copy, Eye, EyeOff, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { errorText, rpc } from '@/lib/client'
import { serverAddress } from '@/lib/storage'
import { connectionMode, DEFAULT_RELAY_PORT } from '@/lib/local-mcp'
import type { AppState, Settings } from '@/lib/types'
import { Choice, ErrorAlert } from './panel-helpers'

export function SettingsPanel({ data, onSaved }: { data: AppState; onSaved: () => Promise<void> }) {
  const language = useLanguage()
  const [changingLanguage, setChangingLanguage] = useState(false)
  const [config, setConfig] = useState<Settings>(data.settings)
  const [pending, setPending] = useState(false)
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      if (connectionMode(config) === 'server') {
        serverAddress(config.serverUrl)
        if (!config.token.trim()) throw new Error('请填写 TAP_TOKEN')
      }
      await rpc('settings.save', { settings: config })
      await onSaved()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setPending(false)
    }
  }
  return (
    <Card className="max-w-2xl shadow-none">
      <CardContent>
        <Field className="mb-5">
          <FieldLabel htmlFor="language">{t('语言')}</FieldLabel>
          <Choice
            id="language"
            label={t('语言')}
            value={language}
            disabled={changingLanguage}
            options={{ 'zh-CN': '简体中文', en: 'English' }}
            className="w-full"
            onChange={(value) => {
              setChangingLanguage(true)
              void saveLanguage(value as Language)
                .catch((error) => toast.error(t(errorText(error))))
                .finally(() => setChangingLanguage(false))
            }}
          />
        </Field>
        <form className="space-y-5" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="connection-mode">{t('连接方式')}</FieldLabel>
            <Choice
              id="connection-mode"
              label={t('连接方式')}
              value={connectionMode(config)}
              options={{ local: t('本地 MCP'), server: t('HTTP / 远程服务') }}
              className="w-full"
              onChange={(value) =>
                setConfig({ ...config, connectionMode: value as 'local' | 'server' })
              }
            />
          </Field>
          {connectionMode(config) === 'local' ? (
            <Field>
              <p className="text-sm text-muted-foreground">
                {t('在 Agent 的 MCP 配置中填写本浏览器的 key，即可自动连接。无需填写 TAP_TOKEN。')}
              </p>
              <FieldLabel htmlFor="local-port">{t('本机中继端口')}</FieldLabel>
              <Input
                id="local-port"
                aria-label={t('本机中继端口')}
                type="number"
                min={1}
                max={65535}
                required
                value={config.localPort ?? DEFAULT_RELAY_PORT}
                onChange={(event) =>
                  setConfig({ ...config, localPort: Number(event.target.value) })
                }
              />
            </Field>
          ) : (
            <>
              <Field>
                <FieldLabel htmlFor="server-url">{t('服务端地址')}</FieldLabel>
                <Input
                  id="server-url"
                  aria-label={t('服务端地址')}
                  value={config.serverUrl}
                  onChange={(event) => setConfig({ ...config, serverUrl: event.target.value })}
                  placeholder="http://127.0.0.1:8787"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="tap-token">TAP_TOKEN</FieldLabel>
                <InputGroup>
                  <InputGroupInput
                    id="tap-token"
                    aria-label="TAP_TOKEN"
                    aria-invalid={
                      data.status.state === 'auth_error' &&
                      config.token.trim() === data.settings.token
                    }
                    type={show ? 'text' : 'password'}
                    value={config.token}
                    autoComplete="off"
                    onChange={(event) => setConfig({ ...config, token: event.target.value })}
                    required
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      type="button"
                      size="icon-sm"
                      aria-label={show ? t('隐藏接入密码') : t('显示接入密码')}
                      onClick={() => setShow(!show)}
                    >
                      {show ? <EyeOff /> : <Eye />}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              </Field>
            </>
          )}
          <Field>
            <FieldLabel htmlFor="browser-alias">{t('浏览器别名')}</FieldLabel>
            <Input
              id="browser-alias"
              aria-label={t('浏览器别名')}
              value={config.alias}
              maxLength={128}
              onChange={(event) => setConfig({ ...config, alias: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="browser-id">{t('浏览器 ID')}</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id="browser-id"
                aria-label={t('浏览器 ID')}
                className="font-mono text-xs"
                value={data.settings.browserId}
                readOnly
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="button"
                  size="icon-sm"
                  aria-label={t('复制浏览器 ID')}
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(data.settings.browserId)
                      .then(() => toast.success(t('已复制')))
                      .catch(() => toast.error(t('复制失败')))
                  }}
                >
                  <Copy />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </Field>
          <ErrorAlert error={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || data.status.state === 'connecting'}>
              {pending
                ? t('保存中…')
                : data.status.state === 'connecting'
                  ? t('连接中…')
                  : t('保存并连接')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending || data.status.state === 'connecting'}
              onClick={() => {
                void rpc('reconnect').catch((error) => toast.error(t(errorText(error))))
              }}
            >
              <RefreshCw />
              {t('重新连接')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
