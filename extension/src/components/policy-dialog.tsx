import { t } from '@/lib/i18n'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FlaskConical } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { errorText, rpc } from '@/lib/client'
import { inferOrigins, validatePolicy } from '@/lib/engine'
import type { MatchRule, Policy, PullResult } from '@/lib/types'
import { Choice, ErrorAlert } from './panel-helpers'
import { blankRule, RuleEditor } from './rule-editor'

export function PolicyDialog({
  initial,
  onClose,
  onSaved,
}: {
  initial: Policy | 'new'
  onClose: () => void
  onSaved: (message: string) => Promise<void>
}) {
  const editing = initial !== 'new'
  const [name, setName] = useState(editing ? initial.name : '')
  const [domain, setDomain] = useState<MatchRule>(
    editing ? initial.domain : { mode: 'suffix', pattern: '', caseSensitive: false },
  )
  const [path, setPath] = useState(editing ? (initial.path ?? blankRule()) : blankRule())
  const [cookieName, setCookieName] = useState(
    editing ? (initial.cookieName ?? blankRule()) : blankRule(),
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
  const [preview, setPreview] = useState<PullResult[]>()
  const previewRequest = useRef(0)

  // 修改条件后清掉旧预览，避免把上一次命中误认为当前条件的结果。
  useEffect(() => {
    previewRequest.current++
    setPreview(undefined)
    setError('')
    setTesting(false)
  }, [name, domain, path, cookieName, cookieValue, origins, extract, jsonPath, decode, match])
  useEffect(
    () => () => {
      previewRequest.current++
    },
    [],
  )
  function build(): Policy {
    const now = Date.now()
    return {
      id: editing ? initial.id : crypto.randomUUID(),
      name: name.trim(),
      enabled: editing ? initial.enabled : true,
      allowWrite,
      domain,
      allowedOrigins: origins
        .split(/[\n,]+/)
        .map((origin) => origin.trim())
        .filter(Boolean),
      path: path.pattern ? path : undefined,
      cookieName: cookieName.pattern ? cookieName : undefined,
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
      const policy = build()
      validatePolicy(policy)
      // 权限请求必须直接来自本次点击；未授权时后台无法读取对应网站的 Cookie。
      const accepted = await chrome.permissions.request({ origins: policy.allowedOrigins })
      if (!accepted) throw new Error(t('网站尚未授权，无法测试'))
      const results = await rpc<PullResult[]>('preview', { policy })
      if (request === previewRequest.current) setPreview(results)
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
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle>{editing ? t('编辑策略') : t('新建策略')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="space-y-5">
          <Field>
            <FieldLabel htmlFor="policy-name">{t('策略名称')}</FieldLabel>
            <Input
              id="policy-name"
              aria-label={t('策略名称')}
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={128}
              required
            />
          </Field>
          <Tabs defaultValue="basic">
            <TabsList className="w-full">
              <TabsTrigger value="basic">{t('基础')}</TabsTrigger>
              <TabsTrigger value="advanced">{t('高级')}</TabsTrigger>
            </TabsList>
            <TabsContent value="basic" className="space-y-5 pt-4">
              <RuleEditor
                label={t('域名')}
                domain
                rule={domain}
                placeholder=".example.com"
                onChange={setDomain}
              />
              <RuleEditor label={t('Cookie 名称')} rule={cookieName} onChange={setCookieName} />
              <Field>
                <div className="flex items-center justify-between gap-2">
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
              </Field>
            </TabsContent>
            <TabsContent value="advanced" className="space-y-5 pt-4">
              <RuleEditor label={t('路径')} rule={path} onChange={setPath} />
              <RuleEditor label={t('Cookie 值')} rule={cookieValue} onChange={setCookieValue} />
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
                  <Field>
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
                  <Field>
                    <FieldLabel htmlFor="extract-path">JSONPath</FieldLabel>
                    <Input
                      id="extract-path"
                      aria-label="JSONPath"
                      className="font-mono"
                      value={jsonPath}
                      onChange={(event) => setJsonPath(event.target.value)}
                      maxLength={512}
                      placeholder="$.data.access_token"
                    />
                  </Field>
                  <RuleEditor label={t('提取值二次匹配')} rule={match} onChange={setMatch} />
                </>
              )}
              <Field orientation="horizontal">
                <FieldLabel htmlFor="allow-write" className="flex-1">
                  {t('允许写入 Cookie')}
                </FieldLabel>
                <Switch id="allow-write" checked={allowWrite} onCheckedChange={setAllowWrite} />
              </Field>
            </TabsContent>
          </Tabs>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={testing || pending}
                onClick={() => void test()}
              >
                <FlaskConical />
                {testing ? t('测试中…') : t('测试')}
              </Button>
              {preview && (
                <Badge variant="secondary">{t('命中 {count} 项', { count: preview.length })}</Badge>
              )}
            </div>
            {preview &&
              (preview.length ? (
                <ScrollArea className="max-h-48 rounded-md border [&_[data-slot=scroll-area-viewport]]:max-h-48">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('名称')}</TableHead>
                        <TableHead>{t('域名')}</TableHead>
                        <TableHead>{t('预览')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.map((item, index) => (
                        <TableRow key={index}>
                          <TableCell className="font-mono">{item.name}</TableCell>
                          <TableCell>
                            {item.domain}
                            {item.path}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{String(item.value)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollArea>
              ) : (
                <p className="text-sm text-muted-foreground">{t('未命中')}</p>
              ))}
          </div>
          <ErrorAlert error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t('取消')}
            </Button>
            <Button type="submit" disabled={pending || testing}>
              {pending ? t('保存中…') : editing ? t('保存修改') : t('保存并授权')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
