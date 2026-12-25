import { t, saveLanguage, useLanguage, type Language } from '@/lib/i18n'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Copy, Eye, EyeOff, Laptop, RefreshCw, Server } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { errorText, rpc } from '@/lib/client'
import { serverAddress } from '@/lib/storage'
import {
  DEFAULT_AUDIT_LIMIT,
  MAX_AUDIT_LIMIT,
  MIN_AUDIT_LIMIT,
  validAuditLimit,
} from '@/lib/audit-log'
import { connectionMode, DEFAULT_RELAY_PORT } from '@/lib/local-mcp'
import type { AppState, Settings } from '@/lib/types'
import { Choice, ErrorAlert } from './panel-helpers'

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="grid gap-4 py-8 first:pt-0 last:pb-0 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <div className="space-y-1.5">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <Card className="shadow-xs">{children}</Card>
    </section>
  )
}

const connectionModes = [
  {
    value: 'local',
    title: '本地 MCP',
    text: 'Agent 和浏览器在同一台电脑上时使用，无需部署服务',
    icon: Laptop,
  },
  {
    value: 'server',
    title: 'HTTP / 远程服务',
    text: '连接你部署的 CookieTap 服务，脚本和其他设备也能调用',
    icon: Server,
  },
] as const

export function SettingsPanel({ data, onSaved }: { data: AppState; onSaved: () => Promise<void> }) {
  const language = useLanguage()
  const [changingLanguage, setChangingLanguage] = useState(false)
  const [config, setConfig] = useState<Settings>(data.settings)
  const [pending, setPending] = useState(false)
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [limit, setLimit] = useState(String(DEFAULT_AUDIT_LIMIT))
  const [savedLimit, setSavedLimit] = useState(DEFAULT_AUDIT_LIMIT)
  const [savingLimit, setSavingLimit] = useState(false)
  useEffect(() => {
    void rpc<number>('audit.limit.get')
      .then((value) => {
        setLimit(String(value))
        setSavedLimit(value)
      })
      .catch(() => undefined)
  }, [])
  async function saveLimit(event: FormEvent) {
    event.preventDefault()
    const value = Number(limit)
    if (!validAuditLimit(value)) {
      toast.error(
        t('最大日志数量须为 {min}–{max} 的整数', { min: MIN_AUDIT_LIMIT, max: MAX_AUDIT_LIMIT }),
      )
      return
    }
    setSavingLimit(true)
    try {
      await rpc('audit.limit.set', { limit: value })
      setSavedLimit(value)
      toast.success(t('日志设置已保存'))
    } catch (error) {
      toast.error(t(errorText(error)))
    } finally {
      setSavingLimit(false)
    }
  }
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
  const local = connectionMode(config) === 'local'
  const connecting = data.status.state === 'connecting'
  return (
    <div className="divide-y">
      <SettingsSection
        title={t('连接')}
        description={t('Agent 通过本地 MCP 或远程服务访问本浏览器的 Cookie')}
      >
        <form onSubmit={submit} className="flex flex-col gap-6">
          <CardContent>
            <FieldGroup className="gap-5">
              <fieldset className="space-y-3">
                <legend className="mb-3 text-sm font-medium">{t('连接方式')}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {connectionModes.map((mode) => {
                    const checked = connectionMode(config) === mode.value
                    return (
                      <label
                        key={mode.value}
                        className="flex cursor-pointer gap-3 rounded-lg border p-4 transition-colors hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
                      >
                        <mode.icon
                          className={cn(
                            'mt-0.5 size-4 shrink-0 text-muted-foreground',
                            checked && 'text-primary',
                          )}
                        />
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="block text-sm font-medium">{t(mode.title)}</span>
                          <span className="block text-xs leading-relaxed text-muted-foreground">
                            {t(mode.text)}
                          </span>
                        </span>
                        <input
                          type="radio"
                          name="connection-mode"
                          aria-label={t(mode.title)}
                          className="mt-0.5 size-4 shrink-0 accent-primary outline-none"
                          checked={checked}
                          onChange={() => setConfig({ ...config, connectionMode: mode.value })}
                        />
                      </label>
                    )
                  })}
                </div>
                {local && (
                  <p className="text-sm text-muted-foreground">
                    {t('把本浏览器的密钥填入 Agent 的 MCP 配置即可自动连接')}
                  </p>
                )}
              </fieldset>
              {local ? (
                <Field>
                  <FieldLabel htmlFor="local-port">{t('本机中继端口')}</FieldLabel>
                  <Input
                    id="local-port"
                    aria-label={t('本机中继端口')}
                    type="number"
                    min={1}
                    max={65535}
                    required
                    className="max-w-40"
                    value={config.localPort ?? DEFAULT_RELAY_PORT}
                    onChange={(event) =>
                      setConfig({ ...config, localPort: Number(event.target.value) })
                    }
                  />
                  <FieldDescription>
                    {t('需与 Agent 的 MCP 配置一致，端口没有冲突时不用改')}
                  </FieldDescription>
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
                          aria-label={show ? t('隐藏 TAP_TOKEN') : t('显示 TAP_TOKEN')}
                          onClick={() => setShow(!show)}
                        >
                          {show ? <EyeOff /> : <Eye />}
                        </InputGroupButton>
                      </InputGroupAddon>
                    </InputGroup>
                  </Field>
                </>
              )}
              <div className="space-y-4 border-t pt-5">
                <p className="text-sm font-medium text-muted-foreground">{t('本浏览器')}</p>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="browser-alias">{t('浏览器别名')}</FieldLabel>
                    <Input
                      id="browser-alias"
                      aria-label={t('浏览器别名')}
                      value={config.alias}
                      maxLength={128}
                      onChange={(event) => setConfig({ ...config, alias: event.target.value })}
                    />
                    <FieldDescription>{t('有多个浏览器时用来区分')}</FieldDescription>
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
                </div>
              </div>
              <ErrorAlert error={error} />
            </FieldGroup>
          </CardContent>
          <CardFooter className="flex-wrap gap-2 border-t">
            <Button type="submit" disabled={pending || connecting}>
              {pending ? t('保存中…') : connecting ? t('连接中…') : t('保存并连接')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending || connecting}
              onClick={() => {
                void rpc('reconnect').catch((error) => toast.error(t(errorText(error))))
              }}
            >
              <RefreshCw />
              {t('重新连接')}
            </Button>
          </CardFooter>
        </form>
      </SettingsSection>

      <SettingsSection
        title={t('调用日志')}
        description={t('日志保存在本浏览器，切换连接方式或中继未运行时也能查看')}
      >
        <CardContent>
          <form onSubmit={saveLimit}>
            <Field
              orientation="horizontal"
              className="flex-col items-start gap-3 sm:flex-row sm:items-center"
            >
              <FieldContent>
                <FieldLabel htmlFor="audit-limit">{t('最大日志数量')}</FieldLabel>
                <FieldDescription>{t('达到上限后从最早的记录开始删除')}</FieldDescription>
              </FieldContent>
              <div className="flex shrink-0 gap-2">
                <Input
                  id="audit-limit"
                  aria-label={t('最大日志数量')}
                  type="number"
                  min={MIN_AUDIT_LIMIT}
                  max={MAX_AUDIT_LIMIT}
                  step={1}
                  required
                  value={limit}
                  onChange={(event) => setLimit(event.target.value)}
                  className="w-32"
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={savingLimit || Number(limit) === savedLimit}
                >
                  {savingLimit ? t('保存中…') : t('保存')}
                </Button>
              </div>
            </Field>
          </form>
        </CardContent>
      </SettingsSection>

      <SettingsSection title={t('界面')} description={t('管理页与弹窗的显示偏好')}>
        <CardContent>
          <Field
            orientation="horizontal"
            className="flex-col items-start gap-3 sm:flex-row sm:items-center"
          >
            <FieldContent>
              <FieldLabel htmlFor="language">{t('语言')}</FieldLabel>
              <FieldDescription>{t('切换后立即生效，不会断开连接')}</FieldDescription>
            </FieldContent>
            <Choice
              id="language"
              label={t('语言')}
              value={language}
              disabled={changingLanguage}
              options={{ 'zh-CN': '简体中文', en: 'English' }}
              className="w-full sm:w-44"
              onChange={(value) => {
                setChangingLanguage(true)
                void saveLanguage(value as Language)
                  .catch((error) => toast.error(t(errorText(error))))
                  .finally(() => setChangingLanguage(false))
              }}
            />
          </Field>
        </CardContent>
      </SettingsSection>
    </div>
  )
}
