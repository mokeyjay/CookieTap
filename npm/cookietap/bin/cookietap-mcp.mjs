#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const target = `${process.platform}-${process.arch}`
const executable = fileURLToPath(
  new URL(
    `../native/${target}/cookietap-mcp${process.platform === 'win32' ? '.exe' : ''}`,
    import.meta.url,
  ),
)
if (!existsSync(executable)) {
  console.error(`此 CookieTap 包不包含 ${target} 的程序，请安装完整发行包。`)
  process.exit(1)
}
// 使用随包提供的程序，不在安装或运行时下载二进制；stdout 完全交给 MCP。
const child = spawn(executable, process.argv.slice(2), { stdio: 'inherit', windowsHide: true })
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
child.on('error', () => {
  console.error('无法启动 CookieTap MCP，请检查安装目录和程序执行权限。')
  process.exitCode = 1
})
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 143)
})
