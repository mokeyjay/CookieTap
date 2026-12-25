import { t } from '@/lib/i18n'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { FlaskConical, ListChecks, TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { errorText, rpc } from '@/lib/client'
import { describeExtras, describeSite } from '@/lib/describe'
import { inferOrigins, listNames, normalizeHost, parentSite, validatePolicy } from '@/lib/engine'
import type { AccessKey, MatchRule, Policy, PolicyOutcome, PullResult } from '@/lib/types'
import { Choice, ErrorAlert, HelpTip, StatusPill } from './panel-helpers'
import { CookieNames } from './policy-table'
import { blankNames, blankRule, RuleEditor } from './rule-editor'

interface CookieChoice {
  name: string
  domains: string[]
}
const emptyReasons: Partial<Record<PolicyOutcome, string>> = {
  extract_failed: '找到了 Cookie，但未能解码或提取字段',
  not_authorized: '网站尚未授权',
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs text-muted-foreground">{t(label)}</dt>
      <dd className="flex flex-wrap items-center gap-1.5 text-sm break-all">{children}</dd>
    </div>
  )
}
function Section({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="space-y-4 border-t pt-5 first:border-t-0 first:pt-0">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">{t(title)}</h3>
        <p className="text-xs text-muted-foreground">{t(description)}</p>
      </div>
      {children}
    </section>
  )
}

export function PolicyDialog({
  initial,
  site = '',
  keys,
  onClose,
  onSaved,
}: {
  initial: Policy | 'new'
  /** 新建时预填的网站。 */
  site?: string
  keys: AccessKey[]
  onClose: () => void
  onSaved: (message: string) => Promise<void>
}) {
  const editing = initial !== 'new'
  const [name, setName] = useState(editing ? initial.name : '')
  const [domain, setDomain] = useState<MatchRule>(
    editing ? initial.domain : { mode: 'site', pattern: site, caseSensitive: false },
  )
  const [path, setPath] = useState(editing ? (initial.path ?? blankRule()) : blankRule())
  const [cookieName, setCookieName] = useState(
    editing ? (initial.cookieName ?? blankNames()) : blankNames(),
  )
  const [excludeName, setExcludeName] = useState(
    editing ? (initial.excludeName ?? blankNames()) : blankNames(),
  )
  const [cookieValue, setCookieValue] = useState(
    editing ? (initial.cookieValue ?? blankRule()) : blankRule(),
  )
  const [allowWrite, setAllowWrite] = useState(editing ? !!initial.allowWrite : false)
  const [customOrigins, setCustomOrigins] = useState(
    editing ? initial.allowedOrigins.join('\n') : '',
  )
  const [manualOrigins, setManualOrigins] = useState(
    editing && initial.allowedOrigins.join('\n') !== inferOrigins(initial.domain).join('\n'),
  )
  const origins = manualOrigins ? customOrigins : inferOrigins(domain).join('\n')
  const [extract, setExtract] = useState(editing && !!initial.jsonExtract)
  const [jsonPath, setJsonPath] = useState(
    editing ? (initial.jsonExtract?.jsonPath ?? '$.data.access_token') : '$.data.access_token',
  )
  const [decode, setDecode] = useState<NonNullable<Policy['jsonExtract']>['decode']>(
    editing ? (initial.jsonExtract?.decode ?? 'url') : 'url',
  )
  const [match, setMatch] = useState(
    editing ? (initial.jsonExtract?.valueMatch ?? blankRule()) : blankRule(),
  )
  const [pending, setPending] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{ results: PullResult[]; status: PolicyOutcome }>()
  const [choices, setChoices] = useState<CookieChoice[]>()
  const [listing, setListing] = useState(false)
  const listRequest = useRef(0)
  const previewRequest = useRef(0)

  // 修改条件后清掉旧预览，避免把上一次命中误认为当前条件的结果。
  useEffect(() => {
    previewRequest.current++
    setPreview(undefined)
    setError('')
    setTesting(false)
  }, [
    name,
    domain,
    path,
    cookieName,
    excludeName,
    cookieValue,
    origins,
    extract,
    jsonPath,
    decode,
    match,
  ])
  // 网站范围变化后，原先列出的 Cookie 不再对应当前网站。
  useEffect(() => {
    listRequest.current++
    setChoices(undefined)
    setListing(false)
  }, [domain, origins])
  useEffect(
    () => () => {
      previewRequest.current++
      listRequest.current++
    },
    [],
  )
  const allowedOrigins = () =>
    origins
      .split(/[\n,]+/)
      .map((origin) => origin.trim())
      .filter(Boolean)
  const domainRule = (): MatchRule =>
    domain.mode === 'site' || domain.mode === 'host'
      ? { ...domain, pattern: normalizeHost(domain.pattern) || domain.pattern }
      : domain
  const boundKeys = editing ? keys.filter((key) => key.policyIds.includes(initial.id)) : []
  const grantsWrite = allowWrite && !(editing && initial.allowWrite)
  const parent = domain.mode === 'site' ? parentSite(domain.pattern) : ''
  const picked = cookieName.mode === 'list' ? listNames(cookieName.pattern) : []
  const extras = describeExtras({
    excludeName,
    path,
    cookieValue,
    jsonExtract: extract ? { decode, jsonPath, valueMatch: match } : undefined,
  })
  function pick(target: string, checked: boolean) {
    // 原来是单个精确名称时保留它，其余匹配方式无法转换为名称列表。
    const current = cookieName.mode === 'exact' ? listNames(cookieName.pattern) : picked
    const names = current.filter((item) => item !== target)
    if (checked) names.push(target)
    setCookieName({ mode: 'list', pattern: names.join(', '), caseSensitive: true })
  }
  async function listCookies() {
    const request = ++listRequest.current
    setListing(true)
    setError('')
    try {
      const policy: Policy = {
        id: 'list',
        name: 'list',
        enabled: true,
        domain: domainRule(),
        allowedOrigins: allowedOrigins(),
        createdAt: 0,
        updatedAt: 0,
      }
      validatePolicy(policy)
      // 权限请求必须直接来自本次点击。
      const accepted = await chrome.permissions.request({ origins: policy.allowedOrigins })
      if (!accepted) throw new Error('网站尚未授权，无法读取 Cookie')
      const result = await rpc<CookieChoice[]>('cookies.list', { policy })
      if (request === listRequest.current) setChoices(result)
    } catch (error) {
      if (request === listRequest.current) setError(errorText(error))
    } finally {
      if (request === listRequest.current) setListing(false)
    }
  }
  function build(): Policy {
    const now = Date.now()
    return {
      id: editing ? initial.id : crypto.randomUUID(),
      name: name.trim(),
      enabled: editing ? initial.enabled : true,
      allowWrite,
      domain: domainRule(),
      allowedOrigins: allowedOrigins(),
      path: path.pattern ? path : undefined,
      cookieName: cookieName.pattern.trim() ? cookieName : undefined,
      excludeName: excludeName.pattern.trim() ? excludeName : undefined,
      cookieValue: cookieValue.pattern ? cookieValue : undefined,
      jsonExtract: extract
        ? { decode, jsonPath, valueMatch: match.pattern ? match : undefined }
        : undefined,
      createdAt: editing ? initial.createdAt : now,
      updatedAt: now,
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      const policy = build()
      validatePolicy(policy)
      if (policy.allowWrite && !policy.cookieName)
        throw new Error('允许写入时，必须限定 Cookie 名称')
      // 权限请求必须直接来自本次点击，不放到异步 RPC 之后。
      const permission = chrome.permissions.request({ origins: policy.allowedOrigins })
      setPending(true)
      const accepted = await permission
      await rpc('policy.save', { policy })
      await onSaved(accepted ? t('策略已保存') : t('策略已保存，网站尚未授权'))
    } catch (error) {
      setError(errorText(error))
    } finally {
      setPending(false)
    }
  }
  async function test() {
    const request = ++previewRequest.current
    setTesting(true)
    setError('')
    try {
      // 测试只看匹配条件，名称可以稍后再填。
      const policy = { ...build(), name: name.trim() || 'preview' }
      validatePolicy(policy)
      // 权限请求必须直接来自本次点击；未授权时后台无法读取对应网站的 Cookie。
      const accepted = await chrome.permissions.request({ origins: policy.allowedOrigins })
      if (!accepted) throw new Error(t('网站尚未授权，无法测试'))
      const result = await rpc<NonNullable<typeof preview>>('preview', { policy })
      if (request === previewRequest.current) setPreview(result)
    } catch (error) {
      if (request === previewRequest.current) setError(errorText(error))
    } finally {
      if (request === previewRequest.current) setTesting(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden bg-card p-0 sm:max-w-4xl"
        showCloseButton={!pending}
      >
        <DialogHeader className="border-b px-6 py-4">
          <div className="flex items-center gap-1.5 max-sm:justify-center">
            <DialogTitle>{editing ? t('编辑策略') : t('新建策略')}</DialogTitle>
            <HelpTip label="策略说明">
              <p className="font-semibold">{t('策略规定 Agent 能读取哪些 Cookie')}</p>
              <p>
                {t('填好网站、选好 Cookie 名称就能用。设置了多个条件时，必须全部符合才会返回。')}
              </p>
              <p>
                {t(
                  '保存后，到「密钥」页把策略绑定到密钥。Agent 使用该密钥时，只能读到已绑定策略选中的 Cookie。',
                )}
              </p>
            </HelpTip>
          </div>
        </DialogHeader>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <div className="relative grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="min-w-0 space-y-5 p-6">
              <Field className="gap-2">
                <FieldLabel htmlFor="policy-name">{t('策略名称')}</FieldLabel>
                <Input
                  id="policy-name"
                  aria-label={t('策略名称')}
                  aria-describedby="policy-name-hint"
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={128}
                  required
                />
                <FieldDescription id="policy-name-hint" className="text-xs">
                  {t('方便自己辨认，Agent 也会看到，例如「GitHub 登录」')}
                </FieldDescription>
              </Field>
              <Tabs defaultValue="basic">
                <TabsList className="w-full">
                  <TabsTrigger value="basic">{t('基础')}</TabsTrigger>
                  <TabsTrigger value="advanced">{t('高级')}</TabsTrigger>
                </TabsList>
                <TabsContent value="basic" className="space-y-6 pt-4">
                  <div className="space-y-1.5">
                    <RuleEditor
                      label="域名"
                      field="domain"
                      rule={domain}
                      placeholder="example.com"
                      onChange={setDomain}
                    />
                    {parent && (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        className="h-auto px-0"
                        onClick={() => setDomain({ ...domain, pattern: parent })}
                      >
                        {t('扩大到上级域名 {site}', { site: parent })}
                      </Button>
                    )}
                  </div>
                  <div className="space-y-2">
                    <RuleEditor
                      label="Cookie 名称"
                      field="name"
                      rule={cookieName}
                      description="不填则返回该网站的全部 Cookie。不确定填什么，可以从浏览器选择"
                      onChange={setCookieName}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={listing || pending || !origins}
                      aria-expanded={!!choices}
                      onClick={() => (choices ? setChoices(undefined) : void listCookies())}
                    >
                      <ListChecks />
                      {listing ? t('读取中…') : choices ? t('收起列表') : t('从浏览器选择')}
                    </Button>
                    {choices &&
                      (choices.length ? (
                        <ScrollArea className="max-h-48 rounded-md border [&_[data-slot=scroll-area-viewport]]:max-h-48">
                          <div className="divide-y">
                            {choices.map((choice) => (
                              <label
                                key={choice.name}
                                className="flex cursor-pointer items-center gap-3 px-3 py-2 text-xs hover:bg-muted/60"
                              >
                                <Checkbox
                                  aria-label={choice.name}
                                  checked={
                                    picked.includes(choice.name) ||
                                    (cookieName.mode === 'exact' &&
                                      cookieName.pattern === choice.name)
                                  }
                                  // 含空格或逗号的名称无法放进名称列表，需改用“精确”手动填写。
                                  disabled={/[\s,]/.test(choice.name)}
                                  onCheckedChange={(checked) => pick(choice.name, checked === true)}
                                />
                                <code className="min-w-0 flex-1 truncate" title={choice.name}>
                                  {choice.name}
                                </code>
                                <span className="max-w-1/2 truncate text-muted-foreground">
                                  {choice.domains.join(', ')}
                                </span>
                              </label>
                            ))}
                          </div>
                        </ScrollArea>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {t('该网站范围内没有 Cookie')}
                        </p>
                      ))}
                  </div>
                  <Field className="gap-2">
                    <div className="flex min-h-6 items-center justify-between gap-2">
                      <FieldLabel htmlFor="policy-origins">{t('授权网站范围')}</FieldLabel>
                      {manualOrigins && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setManualOrigins(false)}
                        >
                          {t('自动生成')}
                        </Button>
                      )}
                    </div>
                    <Textarea
                      id="policy-origins"
                      aria-label={t('授权网站范围')}
                      aria-describedby="policy-origins-hint"
                      value={origins}
                      onChange={(event) => {
                        setManualOrigins(true)
                        setCustomOrigins(event.target.value)
                      }}
                      placeholder={'https://example.com/*\nhttps://*.example.com/*'}
                      rows={2}
                      className="font-mono"
                      required
                    />
                    <FieldDescription id="policy-origins-hint" className="text-xs">
                      {t('浏览器会按这个范围询问你是否允许读取。根据域名自动生成，一般不用改')}
                    </FieldDescription>
                  </Field>
                </TabsContent>
                <TabsContent value="advanced" className="space-y-5 pt-4">
                  <Section title="进一步筛选" description="都可以留空，填写后只会让范围变小">
                    <RuleEditor
                      label="排除 Cookie 名称"
                      field="name"
                      rule={excludeName}
                      placeholder="不排除"
                      onChange={setExcludeName}
                    />
                    <RuleEditor label="路径" rule={path} onChange={setPath} />
                    <RuleEditor label="Cookie 值" rule={cookieValue} onChange={setCookieValue} />
                  </Section>
                  <Section
                    title="提取字段"
                    description="Cookie 的值是 JSON 时，可以只返回其中一个字段，不把整个 Cookie 交给 Agent"
                  >
                    <Field orientation="horizontal">
                      <FieldLabel htmlFor="extract-enabled" className="flex-1">
                        {t('启用 JSONPath 提取')}
                      </FieldLabel>
                      <Switch
                        id="extract-enabled"
                        aria-label={t('启用 JSONPath 提取')}
                        checked={extract}
                        onCheckedChange={setExtract}
                      />
                    </Field>
                    {extract && (
                      <>
                        <Field className="gap-2">
                          <FieldLabel htmlFor="extract-decode">{t('解码方式')}</FieldLabel>
                          <Choice
                            id="extract-decode"
                            label={t('解码方式')}
                            value={decode ?? 'url'}
                            onChange={(value) => setDecode(value as typeof decode)}
                            className="w-full"
                            options={{
                              url: 'URL 解码',
                              none: '不解码',
                              base64: 'Base64 / Base64url',
                              'url+base64': 'URL → Base64',
                            }}
                          />
                        </Field>
                        <Field className="gap-2">
                          <FieldLabel htmlFor="extract-path">JSONPath</FieldLabel>
                          <Input
                            id="extract-path"
                            aria-label="JSONPath"
                            aria-describedby="extract-path-hint"
                            className="font-mono"
                            value={jsonPath}
                            onChange={(event) => setJsonPath(event.target.value)}
                            maxLength={512}
                            placeholder="$.data.access_token"
                          />
                          <FieldDescription id="extract-path-hint" className="text-xs">
                            {t('字段在 JSON 中的位置，$ 代表最外层')}
                          </FieldDescription>
                        </Field>
                        <RuleEditor label="提取值二次匹配" rule={match} onChange={setMatch} />
                      </>
                    )}
                  </Section>
                  <Section
                    title="写入权限"
                    description="默认只读。只有需要 Agent 修改登录状态时才打开"
                  >
                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldLabel htmlFor="allow-write">{t('允许写入 Cookie')}</FieldLabel>
                        <FieldDescription className="text-xs">
                          {t('必须同时限定 Cookie 名称')}
                        </FieldDescription>
                      </FieldContent>
                      <Switch
                        id="allow-write"
                        checked={allowWrite}
                        onCheckedChange={setAllowWrite}
                      />
                    </Field>
                  </Section>
                </TabsContent>
              </Tabs>
            </div>
            <aside className="min-w-0 border-t bg-muted/60 p-6 md:border-t-0 md:border-l">
              <div className="space-y-5 md:sticky md:top-6">
                <h3 className="text-sm font-semibold">{t('保存后，Agent 可以')}</h3>
                <dl className="space-y-4">
                  <SummaryRow label="访问网站">
                    {describeSite(domain) || (
                      <span className="text-muted-foreground">{t('还没有填写域名')}</span>
                    )}
                  </SummaryRow>
                  <SummaryRow label={allowWrite ? '读取和写入' : '读取'}>
                    <CookieNames policy={{ cookieName }} />
                  </SummaryRow>
                  {extras.map((extra) => (
                    <SummaryRow key={extra.label} label={extra.label}>
                      {extra.text}
                    </SummaryRow>
                  ))}
                </dl>
                {!cookieName.pattern.trim() && (
                  <p className="text-xs leading-relaxed text-warning-foreground">
                    {t('全部 Cookie 里通常包含登录凭证，建议只选 Agent 用得到的')}
                  </p>
                )}
                <div className="space-y-3 border-t pt-5">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={testing || pending}
                    onClick={() => void test()}
                  >
                    <FlaskConical />
                    {testing ? t('测试中…') : t('测试')}
                  </Button>
                  {!preview && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {t('保存前先看看能读到什么，Cookie 的值会打码显示')}
                    </p>
                  )}
                  {preview && (
                    <StatusPill tone={preview.results.length ? 'ok' : 'warn'}>
                      {t('命中 {count} 项', { count: preview.results.length })}
                    </StatusPill>
                  )}
                  {preview &&
                    (preview.results.length ? (
                      <ul
                        aria-label={t('预览')}
                        className="max-h-72 divide-y overflow-y-auto rounded-md border bg-card"
                      >
                        {preview.results.map((item, index) => (
                          <li key={index} className="space-y-0.5 px-3 py-2 text-xs break-all">
                            <code className="block font-semibold">{item.name}</code>
                            <code className="block">{String(item.value)}</code>
                            <span className="block text-muted-foreground">
                              {item.domain}
                              {item.path}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t(emptyReasons[preview.status] ?? '没有符合条件的 Cookie')}
                      </p>
                    ))}
                </div>
              </div>
            </aside>
          </div>
          <div className="space-y-3 border-t px-6 py-4">
            {boundKeys.length > 0 && (
              <Alert variant={grantsWrite ? 'destructive' : 'default'}>
                {grantsWrite && <TriangleAlert />}
                <AlertDescription>
                  {t(
                    grantsWrite
                      ? '保存后，这些密钥将获得写入权限：{names}'
                      : '修改会影响已绑定的密钥：{names}',
                    { names: boundKeys.map((key) => key.name).join(', ') },
                  )}
                </AlertDescription>
              </Alert>
            )}
            <ErrorAlert error={error} />
            <DialogFooter className="flex-row justify-end">
              <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
                {t('取消')}
              </Button>
              <Button type="submit" disabled={pending || testing}>
                {pending ? t('保存中…') : editing ? t('保存修改') : t('保存并授权')}
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
