import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseVersion } from '../scripts/release-version.mjs'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('正式版仅支持三段版本号', () => {
  assert.deepEqual(parseVersion('0.0.1'), {
    version: '0.0.1',
    tag: 'v0.0.1',
    extensionVersion: '0.0.1',
    prerelease: false,
  })
  assert.equal(parseVersion('1.2.3').version, '1.2.3')
  assert.throws(() => parseVersion('0.0.0.1'))
  assert.throws(() => parseVersion('1.2.3.4'))
})

test('带连字符的版本标记预发布，并适配 Chrome 和 npm 的版本限制', () => {
  const release = parseVersion('0.0.1-alpha.1')
  assert.equal(release.prerelease, true)
  assert.equal(release.extensionVersion, '0.0.1')
  assert.equal(release.version, '0.0.1-alpha.1')
  assert.equal(parseVersion('1.2.3-rc.1').version, '1.2.3-rc.1')
  assert.equal(parseVersion('1.2.3-alpha-beta.1').prerelease, true)
})

test('拒绝不支持的格式及不能作为 Chrome 或 npm 版本的输入', () => {
  for (const version of [
    '0.0.0',
    '0.0.0.0',
    '1.2.3.4',
    '1.2.3.4-alpha.1',
    'v1.2.3',
    '1.2',
    '1.2.3.4.5',
    '01.2.3',
    '1.2.65536',
    '1.2.3-',
    '1.2.3-alpha..1',
    '1.2.3-alpha.01',
    '1.2.3/other',
    '1.2.3\nother',
  ]) {
    assert.throws(() => parseVersion(version), undefined, version)
  }
})

test('CI 直接从标签同步完整版本，拒绝无效标签且不破坏原文件', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'cookietap-release-tag-'))
  try {
    await mkdir(join(temporary, 'scripts'))
    for (const file of ['prepare-release.mjs', 'release-version.mjs']) {
      await copyFile(
        new URL(`../scripts/${file}`, import.meta.url),
        join(temporary, 'scripts', file),
      )
    }
    const file = join(temporary, 'version.json')
    await writeFile(file, JSON.stringify({ version: '0.1.0', fixture: true }))
    const prepare = (tag) =>
      execFileSync(process.execPath, [join(temporary, 'scripts/prepare-release.mjs')], {
        env: { ...process.env, RELEASE_TAG: tag },
        stdio: 'pipe',
      })
    prepare('v0.0.1-alpha.1')
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), {
      version: '0.0.1-alpha.1',
      fixture: true,
    })
    prepare('v0.0.1')
    assert.equal(JSON.parse(await readFile(file, 'utf8')).version, '0.0.1')
    const previous = await readFile(file, 'utf8')
    assert.throws(() => prepare('v0.0.0'))
    assert.equal(await readFile(file, 'utf8'), previous)
    assert.throws(() => prepare('0.0.1'))
    assert.throws(() => prepare('v0.0.0.1'))
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
})
