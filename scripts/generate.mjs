// OpenAPI 3.1 accepts JSON syntax in a YAML document. This deliberately small
// generator covers the project's schema vocabulary without a build-time CLI.
import { readFileSync, writeFileSync } from 'node:fs'

const file = (name) => new URL('../' + name, import.meta.url)
const read = (name) => JSON.parse(readFileSync(file('contracts/' + name), 'utf8'))
const api = read('openapi.yaml')
const events = read('events.schema.json')
const schemas = { ...api.components.schemas, ...events.$defs }
const quote = (s) => JSON.stringify(s)
const fieldName = (s) =>
  (s[0].toUpperCase() + s.slice(1))
    .replace(/Id$/, 'ID')
    .replace(/Url$/, 'URL')
    .replace(/Ms$/, 'MS')
    .replace(/^Csrf$/, 'CSRF')

function refType(schema) {
  const name = schema.$ref.split('/').at(-1)
  if (!Object.hasOwn(schemas, name)) throw Error('Unknown schema ' + name)
  return name
}

function type(schema, lang) {
  const ts = lang === 'ts'
  if (schema.$ref) return refType(schema)
  if (Object.hasOwn(schema, 'const')) {
    if (ts) return quote(schema.const)
    return typeof schema.const === 'number' ? 'int64' : 'string'
  }
  if (schema.enum && ts) return schema.enum.map(quote).join(' | ')
  if (schema.oneOf) return ts ? schema.oneOf.map((s) => type(s, lang)).join(' | ') : 'any'
  if (schema.format === 'binary') return ts ? 'Blob' : '[]byte'
  switch (schema.type) {
    case 'array': {
      const element = type(schema.items, lang)
      return ts ? 'Array<' + element + '>' : '[]' + element
    }
    case 'object': {
      if (schema.properties) {
        const body = fields(schema, lang)
        return ts ? '{\n' + body + '\n}' : 'struct {\n' + body + '\n}'
      }
      const value = type(schema.additionalProperties === true ? {} : schema.additionalProperties, lang)
      return ts ? 'Record<string, ' + value + '>' : 'map[string]' + value
    }
    case 'number':
      return ts ? 'number' : 'float64'
    case 'integer':
      return ts ? 'number' : 'int64'
    case 'string':
      return 'string'
    case 'boolean':
      return ts ? 'boolean' : 'bool'
    case 'null':
      return ts ? 'null' : 'any'
    case undefined:
      return ts ? 'unknown' : 'any'
    default:
      throw Error('Unsupported schema type ' + schema.type)
  }
}

function fields(schema, lang) {
  const values = Object.entries(schema.properties).map(([name, spec]) => {
    const optional = !schema.required?.includes(name)
    const target = type(spec, lang)
    if (lang === 'ts') return '  ' + name + (optional ? '?' : '') + ': ' + target
    const pointer = optional && !target.startsWith('[]') && !target.startsWith('map[') && target !== 'any'
    return [
      fieldName(name),
      (pointer ? '*' : '') + target,
      '`json:"' + name + (optional ? ',omitempty' : '') + '"`',
    ]
  })
  if (lang === 'ts') return values.join('\n')
  const widths = [0, 1].map((i) => Math.max(...values.map((row) => row[i].length)))
  return values
    .map(([key, t, tag]) => '\t' + key.padEnd(widths[0]) + ' ' + t.padEnd(widths[1]) + ' ' + tag)
    .join('\n')
}

function declarations(lang) {
  return Object.entries(schemas)
    .map(([name, spec]) => {
      const target = type(spec, lang)
      if (lang === 'ts') return 'export type ' + name + ' = ' + target
      return 'type ' + name + ' ' + target
    })
    .join('\n\n')
}

const operations = []
const names = new Set()
for (const [path, verbs] of Object.entries(api.paths)) {
  for (const [verb, op] of Object.entries(verbs)) {
    const name = op.operationId
    if (!name || names.has(name)) throw Error('Duplicate or missing operation name ' + path)
    names.add(name)
    const method = verb.toUpperCase()
    const params = op.parameters || []
    const args = ['signal?: AbortSignal']
    const query = params.filter((p) => p.in === 'query')
    if (query.length)
      args.push(
        'query: { ' +
          query.map((p) => p.name + (p.required ? '' : '?') + ': ' + type(p.schema, 'ts')).join(', ') +
          ' }',
      )
    for (const p of params) {
      if (p.in === 'path') args.push(p.name + ': ' + type(p.schema, 'ts'))
      if (p.in !== 'header') continue
      const param = {
        'Idempotency-Key': 'idempotencyKey?: string',
        'X-CSRF-Token': 'csrf: string',
        'If-Match': 'revision: number',
      }[p.name]
      if (!param) throw Error('Unsupported header ' + p.name)
      args.push(param)
    }
    if (op.requestBody) {
      const body = Object.entries(op.requestBody.content).map(([mime, spec]) =>
        mime === 'multipart/form-data' ? 'FormData' : type(spec.schema, 'ts'),
      )
      args.push('body: ' + body.join(' | '))
    }
    const results = new Set()
    for (const [code, response] of Object.entries(op.responses)) {
      if (!code.startsWith('2')) continue
      const content = response.content
      results.add(
        !content
          ? 'void'
          : content['application/zip']
            ? 'Blob'
            : type(content['application/json'].schema, 'ts'),
      )
    }
    const signature =
      'input: { ' +
      args.join(', ') +
      ' }' +
      (args.every((arg) => arg.split(':')[0].endsWith('?')) ? ' = {}' : '')
    operations.push({
      name,
      method,
      path,
      signature,
      out: [...results].join(' | '),
      root: Boolean(op.servers),
      binary: results.has('Blob'),
      socket: Boolean(op['x-events']),
    })
  }
}

const header = '// Code generated by pnpm generate. DO NOT EDIT.\n'
const go = header + '\npackage contracts\n\n' + declarations('go') + '\n'
const table = operations.map(({ name, path }) => '  ' + name + ': ' + quote(path) + ',').join('\n')
const methods = operations
  .filter((op) => !op.socket)
  .map((op) => {
    const arg = (op.root ? '' : 'baseUrl + ') + 'paths.' + op.name
    return (
      '    ' +
      op.name +
      ': (' +
      op.signature +
      ') =>\n      request<' +
      op.out +
      '>(' +
      quote(op.method) +
      ', ' +
      arg +
      ', input' +
      (op.binary ? ', true' : '') +
      '),'
    )
  })
  .join('\n')

const ts =
  header +
  declarations('ts') +
  `

export const paths = {
${table}
} as const
export type Paths = typeof paths

export class APIError extends Error {
  constructor(readonly status: number, readonly detail: APIProblem) {
    super(detail.messageKey)
    this.name = 'APIError'
  }
}

type Input = {
  signal?: AbortSignal
  query?: Record<string, string | number | undefined>
  id?: string
  body?: unknown
  csrf?: string
  idempotencyKey?: string
  revision?: number
}

function key() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
}

export function createClient(fetcher: typeof fetch = fetch, baseUrl = '${api.servers[0].url}') {
  async function request<T>(method: string, path: string, input: Input, binary = false): Promise<T> {
    if (input.id !== undefined) path = path.replace('{id}', encodeURIComponent(input.id))
    if (input.query) {
      const params = new URLSearchParams()
      for (const [name, value] of Object.entries(input.query)) {
        if (value !== undefined) params.set(name, String(value))
      }
      path += '?' + params.toString()
    }
    const headers = new Headers()
    let body: BodyInit | undefined
    if (method !== 'GET') {
      headers.set('Idempotency-Key', input.idempotencyKey ?? key())
      if (input.csrf !== undefined) headers.set('X-CSRF-Token', input.csrf)
      if (input.revision !== undefined) headers.set('If-Match', String(input.revision))
      if (input.body instanceof FormData) body = input.body
      else {
        headers.set('Content-Type', 'application/json')
        body = JSON.stringify(input.body ?? {})
      }
    }
    const res = await fetcher(path, {
      method, headers, body, signal: input.signal, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    })
    if (!res.ok) {
      const fallback: APIProblem = { code: 'unavailable', messageKey: 'error.unavailable', requestId: '' }
      const detail = await res.json().catch(() => fallback)
      throw new APIError(res.status, detail?.messageKey ? detail : fallback)
    }
    if (res.status === 204) return undefined as T
    return (binary ? await res.blob() : await res.json()) as T
  }
  return {
${methods}
  }
}
`
writeFileSync(file('packages/contracts/src/generated.ts'), ts)
writeFileSync(file('server/internal/contracts/generated.go'), go)
