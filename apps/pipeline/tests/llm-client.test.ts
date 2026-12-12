import { describe, expect, it, vi } from 'vitest'

import {
  LlmFatalError,
  OpenAiCompatibleClient,
  llmConfigFromEnv,
} from '../src/classify/llm-client.js'

const config = { baseUrl: 'https://llm.test/v1', apiKey: 'k', model: 'm' }

function reply(content: string | null, extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content, ...extra } }] }), {
    status: 200,
  })
}

function client(responses: (Response | Error)[]) {
  const fetchFn = vi.fn(async () => {
    const next = responses.shift()
    if (!next) throw new Error('no more responses')
    if (next instanceof Error) throw next
    return next
  })
  const sleep = vi.fn(async (_ms: number) => undefined)
  return { llm: new OpenAiCompatibleClient(config, fetchFn, sleep, 3), fetchFn, sleep }
}

describe('OpenAiCompatibleClient', () => {
  it('posts a chat completion with the key and returns the content', async () => {
    const { llm, fetchFn } = client([reply(' {"ok":true} ')])

    expect(await llm.complete('sys', 'user')).toBe('{"ok":true}')

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://llm.test/v1/chat/completions')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer k')
    const body = JSON.parse(String(init.body))
    expect(body).toMatchObject({ model: 'm', temperature: 0 })
    expect(body.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'user' },
    ])
    expect(body.response_format).toBeUndefined()
    expect(body.reasoning_effort).toBeUndefined()
  })

  it('asks for the configured reasoning effort', async () => {
    const fetchFn = vi.fn(async () => reply('{}'))
    const llm = new OpenAiCompatibleClient(
      { baseUrl: 'https://llm.test/v1', apiKey: 'k', model: 'm', reasoningEffort: 'low' },
      fetchFn as unknown as typeof fetch
    )
    await llm.complete('sys', 'user')
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body)).reasoning_effort).toBe('low')
  })

  it('falls back to reasoning_content when content is null', async () => {
    const { llm } = client([reply(null, { reasoning_content: '{"a":1}' })])

    expect(await llm.complete('s', 'u')).toBe('{"a":1}')
  })

  it('does not take half-finished reasoning as the answer when the token limit was hit', async () => {
    const cut = new Response(
      JSON.stringify({
        choices: [
          { finish_reason: 'length', message: { content: null, reasoning_content: 'I think {"category": "NO' } },
        ],
      }),
      { status: 200 }
    )
    const { llm, fetchFn } = client([cut])

    await expect(llm.complete('s', 'u')).rejects.toThrow(/ran out of tokens/)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('sends reasoning_effort only when it is configured', async () => {
    const bodyOf = (fetchFn: ReturnType<typeof vi.fn>) =>
      JSON.parse(String((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    const { llm: plain, fetchFn: plainFetch } = client([reply('{}')])
    await plain.complete('s', 'u')
    expect(bodyOf(plainFetch).reasoning_effort).toBeUndefined()

    const fetchFn = vi.fn(async () => reply('{}'))
    const low = new OpenAiCompatibleClient({ ...config, reasoningEffort: 'low' }, fetchFn, async () => undefined, 1)
    await low.complete('s', 'u')
    expect(bodyOf(fetchFn).reasoning_effort).toBe('low')

    const env = { LLM_API_KEY: 'k', LLM_MODEL: 'm' }
    expect(llmConfigFromEnv({ ...env, LLM_REASONING_EFFORT: ' low ' }).reasoningEffort).toBe('low')
    expect(llmConfigFromEnv(env).reasoningEffort).toBeUndefined()
  })

  it('retries 429 honouring Retry-After, then succeeds', async () => {
    const limited = new Response('', { status: 429, headers: { 'retry-after': '7' } })
    const { llm, sleep } = client([limited, reply('ok')])

    expect(await llm.complete('s', 'u')).toBe('ok')
    expect(sleep).toHaveBeenCalledWith(7000)
  })

  it('retries server errors and network failures with growing waits', async () => {
    const { llm, sleep } = client([
      new Response('', { status: 503 }),
      new Error('socket hang up'),
      reply('ok'),
    ])

    expect(await llm.complete('s', 'u')).toBe('ok')
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000, 4000])
  })

  it('gives up after the attempt limit and reports the last problem', async () => {
    const { llm, fetchFn } = client([
      new Response('', { status: 500 }),
      new Response('', { status: 500 }),
      new Response('', { status: 500 }),
    ])

    await expect(llm.complete('s', 'u')).rejects.toThrow(
      'failed after 3 attempts: LLM request failed: 500'
    )
    expect(fetchFn).toHaveBeenCalledTimes(3)
  })

  it('stops the run when still rate-limited after every attempt (quota used up, not this article)', async () => {
    const { llm } = client([
      new Response('', { status: 429 }),
      new Response('', { status: 429 }),
      new Response('', { status: 429 }),
    ])
    const error = await llm.complete('s', 'u').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LlmFatalError)
    expect(String(error)).toMatch(/rate limit \(429\)/)
  })

  it('treats a bad key or unknown model as fatal without retrying', async () => {
    const auth = client([new Response('', { status: 401 })])
    await expect(auth.llm.complete('s', 'u')).rejects.toBeInstanceOf(LlmFatalError)
    expect(auth.fetchFn).toHaveBeenCalledTimes(1)

    const missing = client([new Response('', { status: 404 })])
    await expect(missing.llm.complete('s', 'u')).rejects.toThrow('not found (404)')
  })

  it('retries an empty reply', async () => {
    const { llm } = client([reply(''), reply('{"a":1}')])

    expect(await llm.complete('s', 'u')).toBe('{"a":1}')
  })
})

describe('llmConfigFromEnv', () => {
  it('requires key and model and defaults to the NVIDIA endpoint', () => {
    expect(() => llmConfigFromEnv({})).toThrow('LLM_API_KEY')
    expect(() => llmConfigFromEnv({ LLM_API_KEY: 'k' })).toThrow('LLM_MODEL')
    expect(llmConfigFromEnv({ LLM_API_KEY: 'k', LLM_MODEL: 'm' }).baseUrl).toBe(
      'https://integrate.api.nvidia.com/v1'
    )
    expect(
      llmConfigFromEnv({ LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: 'https://x/v1/' }).baseUrl
    ).toBe('https://x/v1')
  })

  it('reads LLM_REASONING_EFFORT and refuses unknown values', () => {
    const base = { LLM_API_KEY: 'k', LLM_MODEL: 'm' }
    expect(llmConfigFromEnv(base).reasoningEffort).toBeUndefined()
    expect(llmConfigFromEnv({ ...base, LLM_REASONING_EFFORT: ' Low ' }).reasoningEffort).toBe('low')
    expect(() => llmConfigFromEnv({ ...base, LLM_REASONING_EFFORT: 'none' })).toThrow('LLM_REASONING_EFFORT')
  })
})
