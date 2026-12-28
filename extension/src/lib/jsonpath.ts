import type { JsonValue } from './types'

type Selector =
  | { kind: 'key'; value: string }
  | { kind: 'index'; value: number }
  | { kind: 'wildcard' }
  | { kind: 'slice'; start?: number; end?: number; step: number }
  | { kind: 'filter'; test: Predicate }
type Step = { recursive: boolean; selectors: Selector[] }
type Predicate = (node: JsonValue, root: JsonValue) => boolean
/** 单个 Cookie 的遍历或命中数超过上限，只影响所属策略。 */
export class JSONPathLimitError extends Error {}
const missing = Symbol('missing')
type Term = (node: JsonValue, root: JsonValue) => JsonValue | typeof missing
const children = (v: JsonValue): JsonValue[] =>
  Array.isArray(v) ? v : v !== null && typeof v === 'object' ? Object.values(v) : []

function quoted(text: string): string {
  if (text.length < 2 || text.at(-1) !== text[0]) throw new Error('JSONPath 字符串未闭合')
  if (text[0] === '"') return JSON.parse(text)
  let value = ''
  for (let i = 1; i < text.length - 1; i++) {
    const c = text[i]
    if (c !== '\\') {
      value += c
      continue
    }
    const next = text[++i]
    if (next === 'u') {
      const hex = text.slice(i + 1, i + 5)
      if (!/^[0-9a-f]{4}$/i.test(hex)) throw new Error('JSONPath 转义无效')
      value += String.fromCharCode(parseInt(hex, 16))
      i += 4
    } else {
      const escapes: Record<string, string> = {
        n: '\n',
        r: '\r',
        t: '\t',
        b: '\b',
        f: '\f',
        "'": "'",
        '"': '"',
        '\\': '\\',
        '/': '/',
      }
      if (!(next in escapes)) throw new Error('JSONPath 转义无效')
      value += escapes[next]
    }
  }
  return value
}
function split(text: string, separator: string): string[] {
  const parts: string[] = []
  let quote = ''
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
      continue
    }
    if (c === "'" || c === '"') quote = c
    else if (c === '[' || c === '(') depth++
    else if (c === ']' || c === ')') {
      if (--depth < 0) throw new Error('JSONPath 括号顺序无效')
    } else if (depth === 0 && text.startsWith(separator, i)) {
      parts.push(text.slice(start, i))
      i += separator.length - 1
      start = i + 1
    }
  }
  if (quote || depth !== 0) throw new Error('JSONPath 括号或引号不完整')
  parts.push(text.slice(start))
  return parts
}
function term(text: string): Term {
  text = text.trim()
  if (text.startsWith('@') || text.startsWith('$')) {
    const root = text[0] === '$'
    const path = compileJSONPath('$' + text.slice(1))
    return (node, document) => {
      const values = path(root ? document : node)
      return values.length === 1 ? values[0] : missing
    }
  }
  let value: JsonValue
  try {
    value = text[0] === "'" ? quoted(text) : JSON.parse(text)
  } catch {
    throw new Error('JSONPath 筛选仅支持路径、JSON 常量及比较运算')
  }
  if (typeof value === 'object' && value !== null)
    throw new Error('JSONPath 筛选常量不支持对象或数组')
  return () => value
}
function predicate(source: string): Predicate {
  let text = source.trim()
  // 只拆语法顶层，不执行输入中的任何 JavaScript。
  if (text.startsWith('(') && text.endsWith(')')) {
    try {
      split(text.slice(1, -1), '||')
      text = text.slice(1, -1).trim()
    } catch {
      /* 括号可能分别属于两个子表达式 */
    }
  }
  const alternatives = split(text, '||')
  if (alternatives.length > 1) {
    const tests = alternatives.map(predicate)
    return (n, r) => tests.some((test) => test(n, r))
  }
  const conditions = split(text, '&&')
  if (conditions.length > 1) {
    const tests = conditions.map(predicate)
    return (n, r) => tests.every((test) => test(n, r))
  }
  if (text.startsWith('!') && !text.startsWith('!=')) {
    const test = predicate(text.slice(1))
    return (n, r) => !test(n, r)
  }
  for (const op of ['==', '!=', '<=', '>=', '<', '>']) {
    const sides = split(text, op)
    if (sides.length === 2) {
      const left = term(sides[0])
      const right = term(sides[1])
      return (n, r) => {
        const a = left(n, r)
        const b = right(n, r)
        if (op === '==') return a === b
        if (op === '!=') return a !== b
        if (
          a === missing ||
          b === missing ||
          typeof a !== typeof b ||
          (typeof a !== 'number' && typeof a !== 'string')
        )
          return false
        const x = a as never
        const y = b as never
        return op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y
      }
    }
    if (sides.length > 2) throw new Error('JSONPath 比较表达式无效')
  }
  if (!text.startsWith('@') && !text.startsWith('$'))
    throw new Error('不支持的 JSONPath 筛选表达式')
  const root = text[0] === '$'
  const query = compileJSONPath('$' + text.slice(1))
  return (n, r) => query(root ? r : n).length > 0
}
function selector(source: string): Selector {
  const text = source.trim()
  if (text === '*') return { kind: 'wildcard' }
  if (text.startsWith('?')) return { kind: 'filter', test: predicate(text.slice(1)) }
  if (text[0] === '"' || text[0] === "'") return { kind: 'key', value: quoted(text) }
  if (/^-?\d+$/.test(text)) return { kind: 'index', value: Number(text) }
  if (
    text.includes(':') &&
    text.split(':').length <= 3 &&
    text.split(':').every((part) => part === '' || /^-?\d+$/.test(part))
  ) {
    const [a, b, c] = text.split(':')
    const step = c === undefined || c === '' ? 1 : Number(c)
    if (step === 0) throw new Error('JSONPath 切片步长不能为 0')
    return {
      kind: 'slice',
      start: a === '' ? undefined : Number(a),
      end: b === '' ? undefined : Number(b),
      step,
    }
  }
  throw new Error('不支持的 JSONPath 选择器')
}
export function compileJSONPath(source: string): (root: JsonValue) => JsonValue[] {
  if (source.length > 512 || source[0] !== '$')
    throw new Error('JSONPath 必须以 $ 开头且不超过 512 字符')
  const steps: Step[] = []
  let i = 1
  while (i < source.length) {
    let recursive = false
    if (source.startsWith('..', i)) {
      recursive = true
      i += 2
    } else if (source[i] === '.') i++
    else if (source[i] !== '[') throw new Error('JSONPath 路径格式无效')
    let selectors: Selector[]
    if (source[i] === '[') {
      const start = ++i
      let depth = 1
      let quote = ''
      for (; i < source.length; i++) {
        const c = source[i]
        if (quote) {
          if (c === '\\') i++
          else if (c === quote) quote = ''
          continue
        }
        if (c === "'" || c === '"') quote = c
        else if (c === '[') depth++
        else if (c === ']' && --depth === 0) break
      }
      if (depth !== 0) throw new Error('JSONPath 方括号未闭合')
      const content = source.slice(start, i++)
      selectors = content.trim().startsWith('?')
        ? [selector(content)]
        : split(content, ',').map(selector)
    } else if (source[i] === '*') {
      selectors = [{ kind: 'wildcard' }]
      i++
    } else {
      const match = /^[\p{L}_][\p{L}\p{N}_-]*/u.exec(source.slice(i))
      if (!match) throw new Error('JSONPath 属性名无效，请用方括号包裹特殊名称')
      selectors = [{ kind: 'key', value: match[0] }]
      i += match[0].length
    }
    steps.push({ recursive, selectors })
    if (steps.length > 64) throw new Error('JSONPath 层数超过上限')
  }
  return (root) => {
    let visited = 0
    let values: JsonValue[] = [root]
    const budget = () => {
      if (++visited > 10000) throw new JSONPathLimitError('JSONPath 遍历超过 10000 节点上限')
    }
    for (const step of steps) {
      const output: JsonValue[] = []
      const apply = (node: JsonValue) => {
        budget()
        for (const s of step.selectors) {
          if (
            s.kind === 'key' &&
            node !== null &&
            !Array.isArray(node) &&
            typeof node === 'object' &&
            Object.hasOwn(node, s.value)
          )
            output.push(node[s.value])
          if (s.kind === 'index' && Array.isArray(node)) {
            const index = s.value < 0 ? node.length + s.value : s.value
            if (index >= 0 && index < node.length) output.push(node[index])
          }
          if (s.kind === 'wildcard') output.push(...children(node))
          if (s.kind === 'filter')
            for (const child of children(node)) {
              budget()
              if (s.test(child, root)) output.push(child)
            }
          if (s.kind === 'slice' && Array.isArray(node)) {
            const n = node.length
            const bound = (x: number, negative: boolean) =>
              Math.max(negative ? -1 : 0, Math.min(negative ? n - 1 : n, x < 0 ? n + x : x))
            const start =
              s.start === undefined ? (s.step > 0 ? 0 : n - 1) : bound(s.start, s.step < 0)
            const end = s.end === undefined ? (s.step > 0 ? n : -1) : bound(s.end, s.step < 0)
            for (let at = start; s.step > 0 ? at < end : at > end; at += s.step) {
              budget()
              output.push(node[at])
            }
          }
        }
      }
      for (const value of values) {
        if (!step.recursive) apply(value)
        else {
          const queue = [value]
          while (queue.length) {
            const node = queue.pop()!
            apply(node)
            queue.push(...children(node).slice().reverse())
          }
        }
      }
      if (output.length > 1000) throw new JSONPathLimitError('JSONPath 命中超过 1000 项上限')
      values = output
    }
    return values
  }
}
