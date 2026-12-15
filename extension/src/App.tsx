import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Info,
  KeyRound,
  Menu,
  Plus,
  Settings2,
  SlidersHorizontal,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarFooter,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from '@/components/ui/sidebar'
import { AuditPanel } from '@/components/audit-panel'
import { AboutPanel } from '@/components/about-panel'
import { BrandLogo } from '@/components/brand-logo'
import { KeyDialog } from '@/components/key-dialog'
import { KeyTable } from '@/components/key-table'
import { PolicyDialog } from '@/components/policy-dialog'
import { PolicyTable } from '@/components/policy-table'
import { ReadingButton } from '@/components/reading-button'
import { SettingsPanel } from '@/components/settings-panel'
import { EmptyState, ErrorAlert } from '@/components/panel-helpers'
import { connectionError, errorText, rpc, statusLabels } from '@/lib/client'
import { httpAddress, newSecret } from '@/lib/storage'
import { connectionAddress, mcpConfig } from '@/lib/local-mcp'
import { APP_VERSION } from '@/lib/version'
import { t, useLanguage } from '@/lib/i18n'
import type { AccessKey, AppState, Policy } from '@/lib/types'

type Section = 'policies' | 'keys' | 'audit' | 'settings' | 'about'
const sections = {
  policies: { title: '策略', icon: SlidersHorizontal },
  keys: { title: '密钥', icon: KeyRound },
  audit: { title: '日志', icon: Activity },
  settings: { title: '设置', icon: Settings2 },
  about: { title: '关于', icon: Info },
}

function Navigation({
  section,
  onSelect,
}: {
  section: Section
  onSelect: (section: Section) => void
}) {
  const { isMobile, setOpenMobile, state, toggleSidebar } = useSidebar()
  const collapsed = state === 'collapsed'
  const toggleLabel = collapsed ? t('展开侧栏') : t('收起侧栏')
  const ToggleIcon = collapsed ? ChevronRight : ChevronLeft
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-16 justify-center">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="h-10 group-data-[collapsible=icon]:p-1!"
              onClick={() => {
                onSelect('policies')
                if (isMobile) setOpenMobile(false)
              }}
              aria-label="CookieTap"
              tooltip="CookieTap"
            >
              <BrandLogo />
              <span className="text-base font-semibold group-data-[collapsible=icon]:hidden">
                CookieTap
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {Object.entries(sections).map(([key, item]) => {
              const Icon = item.icon
              return (
                <SidebarMenuItem key={key}>
                  <SidebarMenuButton
                    aria-label={t(item.title)}
                    aria-current={key === section ? 'page' : undefined}
                    isActive={key === section}
                    tooltip={t(item.title)}
                    onClick={() => {
                      onSelect(key as Section)
                      if (isMobile) setOpenMobile(false)
                    }}
                  >
                    <Icon />
                    <span className="group-data-[collapsible=icon]:hidden">{t(item.title)}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t">
        <div className="flex items-center justify-between gap-2 group-data-[collapsible=icon]:flex-col-reverse">
          <span
            className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:text-[10px]"
            title={'CookieTap ' + APP_VERSION}
          >
            v{APP_VERSION}
          </span>
          {!isMobile && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-full"
                  aria-label={toggleLabel}
                  onClick={toggleSidebar}
                >
                  <ToggleIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">{toggleLabel}</TooltipContent>
            </Tooltip>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

function MobileNavigationTrigger() {
  const { toggleSidebar } = useSidebar()
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="md:hidden"
      aria-label={t('打开导航')}
      onClick={toggleSidebar}
    >
      <Menu />
    </Button>
  )
}

export function App() {
  useLanguage()
  const [data, setData] = useState<AppState>()
  const [error, setError] = useState('')
  const [section, setSection] = useState<Section>('policies')
  const [busy, setBusy] = useState(false)
  const [policyEditor, setPolicyEditor] = useState<Policy | 'new'>()
  const [keyEditor, setKeyEditor] = useState<AccessKey | 'new'>()
  const [granted, setGranted] = useState<Record<string, boolean>>({})
  const [confirm, setConfirm] = useState<{
    title: string
    text: string
    action: () => Promise<unknown>
    button: string
  }>()
  const sequence = useRef(0)
  const reload = useCallback(async () => {
    const request = ++sequence.current
    try {
      const current = await rpc<AppState>('state')
      const permissions = await Promise.all(
        current.policies.map(
          async (policy) =>
            [
              policy.id,
              await chrome.permissions.contains({ origins: policy.allowedOrigins }),
            ] as const,
        ),
      )
      if (request !== sequence.current) return
      setData(current)
      setGranted(Object.fromEntries(permissions))
      setError('')
    } catch (error) {
      if (request === sequence.current) setError(errorText(error))
    }
  }, [])
  useEffect(() => {
    void reload()
    const changed = () => {
      void reload()
    }
    chrome.storage.onChanged.addListener(changed)
    chrome.permissions.onAdded.addListener(changed)
    chrome.permissions.onRemoved.addListener(changed)
    return () => {
      sequence.current++
      chrome.storage.onChanged.removeListener(changed)
      chrome.permissions.onAdded.removeListener(changed)
      chrome.permissions.onRemoved.removeListener(changed)
    }
  }, [reload])
  async function run(action: () => Promise<unknown>, message = t('已保存')) {
    setBusy(true)
    try {
      await action()
      await reload()
      toast.success(t(message))
    } catch (error) {
      toast.error(t(errorText(error)))
    } finally {
      setBusy(false)
    }
  }
  function copy(value: string) {
    void navigator.clipboard
      .writeText(value)
      .then(() => toast.success(t('已复制')))
      .catch(() => toast.error(t('复制失败')))
  }
  function curl(key: AccessKey) {
    try {
      if (!data) return
      const quote = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'"
      copy(
        'curl --fail-with-body ' +
          quote(httpAddress(connectionAddress(data.settings)) + '/api/v1/pull') +
          ' -H ' +
          quote('Authorization: Bearer ' + key.secret),
      )
    } catch (error) {
      toast.error(t(errorText(error)))
    }
  }
  if (!data)
    return (
      <div className="min-h-svh space-y-6 bg-background p-6">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-64 max-w-3xl" />
        <ErrorAlert error={error} />
        {error && <Button onClick={() => void reload()}>{t('重新加载')}</Button>}
      </div>
    )
  const connected = data.status.state === 'online'
  return (
    <SidebarProvider>
      <Navigation section={section} onSelect={setSection} />
      <SidebarInset className="min-w-0">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4 sm:px-6">
          <MobileNavigationTrigger />
          <span
            className="min-w-0 truncate text-sm font-medium sm:max-w-60"
            title={data.settings.alias}
          >
            {data.settings.alias || t('当前浏览器')}
          </span>
          <Badge
            variant={
              data.status.state === 'auth_error' || data.status.state === 'error'
                ? 'destructive'
                : 'secondary'
            }
          >
            {t(statusLabels[data.status.state])}
          </Badge>
          {connected && (
            <ReadingButton
              paused={data.settings.paused}
              disabled={busy}
              compactOnMobile
              className="ml-auto"
              onChange={(paused) =>
                void run(() => rpc('pause', { paused }), paused ? t('已暂停') : t('已恢复'))
              }
            />
          )}
        </header>
        <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{t(sections[section].title)}</h1>
            {section === 'policies' && (
              <Button onClick={() => setPolicyEditor('new')}>
                <Plus />
                {t('新建策略')}
              </Button>
            )}
            {section === 'keys' && (
              <Button disabled={!data.policies.length} onClick={() => setKeyEditor('new')}>
                <Plus />
                {t('创建密钥')}
              </Button>
            )}
          </div>
          <ErrorAlert error={error || connectionError(data.status)} />
          {section === 'policies' &&
            (data.policies.length ? (
              <PolicyTable
                policies={data.policies}
                granted={granted}
                busy={busy}
                onEdit={setPolicyEditor}
                onDelete={(policy) =>
                  setConfirm({
                    title: '删除策略',
                    text: '删除后，该策略会从所有关联密钥中移除；仅绑定此策略的密钥会被自动禁用，历史日志不受影响。',
                    button: '确认删除',
                    action: () => rpc('policy.delete', { id: policy.id }),
                  })
                }
                onToggle={(policy, enabled) =>
                  void run(async () => {
                    if (enabled)
                      await chrome.permissions.request({ origins: policy.allowedOrigins })
                    await rpc('policy.save', {
                      policy: { ...policy, enabled, updatedAt: Date.now() },
                    })
                  })
                }
                onGrant={(policy) =>
                  void run(
                    () => chrome.permissions.request({ origins: policy.allowedOrigins }),
                    t('授权已更新'),
                  )
                }
              />
            ) : (
              <Card className="shadow-none">
                <EmptyState title={t('暂无策略')} />
              </Card>
            ))}
          {section === 'keys' &&
            (data.keys.length ? (
              <KeyTable
                keys={data.keys}
                policies={data.policies}
                busy={busy}
                onCopy={copy}
                onEdit={setKeyEditor}
                onToggle={(key, enabled) =>
                  void run(() =>
                    rpc('key.save', { key: { ...key, enabled, updatedAt: Date.now() } }),
                  )
                }
                onCurl={curl}
                onMcp={(key) => copy(mcpConfig(key.secret, data.settings.localPort))}
                onReset={(key) =>
                  setConfirm({
                    title: '重新生成密钥',
                    text: '生成新密钥后，旧密钥会立即失效，请记得同步更新 Agent 或脚本中的配置。',
                    button: '确认重新生成',
                    action: () =>
                      rpc('key.save', {
                        key: { ...key, secret: newSecret(), updatedAt: Date.now() },
                      }),
                  })
                }
                onDelete={(key) =>
                  setConfirm({
                    title: '删除密钥',
                    text: '删除后，该密钥会立即失效且无法恢复，历史调用日志仍会保留。',
                    button: '确认删除',
                    action: () => rpc('key.delete', { id: key.id }),
                  })
                }
              />
            ) : (
              <Card className="shadow-none">
                <EmptyState
                  title={t('暂无密钥')}
                  action={
                    !data.policies.length ? (
                      <Button
                        onClick={() => {
                          setSection('policies')
                          setPolicyEditor('new')
                        }}
                      >
                        <Plus />
                        {t('新建策略')}
                      </Button>
                    ) : undefined
                  }
                />
              </Card>
            ))}
          {section === 'audit' && <AuditPanel online={connected} />}
          {section === 'settings' && <SettingsPanel data={data} onSaved={reload} />}
          {section === 'about' && <AboutPanel data={data} granted={granted} />}
        </div>
      </SidebarInset>
      {policyEditor && (
        <PolicyDialog
          initial={policyEditor}
          onClose={() => setPolicyEditor(undefined)}
          onSaved={async (message) => {
            setPolicyEditor(undefined)
            await reload()
            toast.success(message)
          }}
        />
      )}
      {keyEditor && (
        <KeyDialog
          initial={keyEditor}
          policies={data.policies}
          onClose={() => setKeyEditor(undefined)}
          onSaved={async () => {
            setKeyEditor(undefined)
            await reload()
            toast.success(t('密钥已保存'))
          }}
        />
      )}
      <AlertDialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(confirm?.title ?? '')}</AlertDialogTitle>
            <AlertDialogDescription>{t(confirm?.text ?? '')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t('取消')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault()
                void run(async () => {
                  await confirm?.action()
                  setConfirm(undefined)
                }, t('操作已完成'))
              }}
            >
              {busy ? t('处理中…') : t(confirm?.button ?? '')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Toaster theme="light" position="bottom-right" closeButton />
    </SidebarProvider>
  )
}
