type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface LlmClient {
  complete(system: string, user: string): Promise<string>
}

export interface LlmConfig {
  baseUrl: string
  apiKey: string
  model: string
  // Sent as reasoning_effort when set. Reasoning models (glm-5.3-flash on NVIDIA) can spend the
  // whole token budget thinking and return no answer; "low" keeps them to a short answer.
  reasoningEffort?: 'low' | 'medium' | 'high'
}

// Errors that retrying cannot fix (bad key, unknown model). The classify run stops on these
// instead of marking every remaining article as failed.
export class LlmFatalError extends Error {}

/** 계속 429 — API 사용 한도가 찬 것. 실행을 멈추고, 글은 실패로 세지 않는다 */
export class LlmRateLimitedError extends LlmFatalError {}

export function llmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  const apiKey = env.LLM_API_KEY?.trim()
  const model = env.LLM_MODEL?.trim()
  if (!apiKey) throw new Error('LLM_API_KEY is required for classification')
  if (!model) throw new Error('LLM_MODEL is required for classification')
  return {
    baseUrl: (env.LLM_BASE_URL?.trim() || 'https://integrate.api.nvidia.com/v1').replace(
      /\/+$/,
      ''
    ),
    apiKey,
    model,
    ...reasoningEffortFromEnv(env.LLM_REASONING_EFFORT),
  }
}

function reasoningEffortFromEnv(value: string | undefined): Pick<LlmConfig, 'reasoningEffort'> {
  const effort = value?.trim().toLowerCase()
  if (!effort) return {}
  if (effort === 'low' || effort === 'medium' || effort === 'high') return { reasoningEffort: effort }
  throw new Error('LLM_REASONING_EFFORT must be low, medium or high')
}

interface ChatCompletion {
  choices?: {
    finish_reason?: string | null
    message?: { content?: string | null; reasoning_content?: string | null }
  }[]
}

const REQUEST_TIMEOUT_MS = 180_000
// Reasoning models spend completion tokens on their thinking before the answer.
const MAX_TOKENS = 4000

// Plain OpenAI-compatible chat completions client (NVIDIA build, DeepSeek, OpenAI, ...).
// response_format=json_object is deliberately not used: on NVIDIA's deepseek model it moves the
// answer into reasoning_content and leaves content null, so the prompt asks for JSON instead and
// the caller validates it.
export class OpenAiCompatibleClient implements LlmClient {
  constructor(
    private readonly config: LlmConfig,
    private readonly fetchFn: FetchLike = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
    private readonly maxAttempts = 4
  ) {}

  async complete(system: string, user: string): Promise<string> {
    let lastError = 'unknown error'
    let rateLimited = false
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      let response: Response
      try {
        response = await this.fetchFn(`${this.config.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: this.config.model,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            temperature: 0,
            max_tokens: MAX_TOKENS,
            ...(this.config.reasoningEffort ? { reasoning_effort: this.config.reasoningEffort } : {}),
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error)
        await this.backoff(attempt)
        continue
      }

      if (response.status === 401 || response.status === 403) {
        throw new LlmFatalError(`LLM authentication failed (${response.status}): check LLM_API_KEY`)
      }
      if (response.status === 404) {
        throw new LlmFatalError(`LLM endpoint or model not found (404): ${this.config.model}`)
      }
      if (response.status === 429 || response.status >= 500) {
        lastError = `LLM request failed: ${response.status}`
        rateLimited = response.status === 429
        await this.backoff(attempt, response.headers.get('retry-after'))
        continue
      }
      rateLimited = false
      if (!response.ok) {
        throw new Error(`LLM request failed: ${response.status} ${response.statusText}`)
      }

      const payload = (await response.json()) as ChatCompletion
      const choice = payload.choices?.[0]
      const message = choice?.message
      // A reasoning model that hits max_tokens while still thinking has no answer: its
      // reasoning_content is half-written thoughts, not the reply. Same input fails the same way.
      if (!message?.content?.trim() && choice?.finish_reason === 'length') {
        throw new Error(
          `LLM ran out of tokens (${MAX_TOKENS}) before answering: set LLM_REASONING_EFFORT=low or use a non-reasoning model`
        )
      }
      const text = message?.content?.trim() || message?.reasoning_content?.trim()
      if (!text) {
        lastError = 'LLM returned an empty response'
        await this.backoff(attempt)
        continue
      }
      return text
    }
    // Still rate-limited after every retry: the quota is used up, not this article. Stop the run
    // (fatal) instead of recording a failure, so the article keeps its attempts for the next run.
    if (rateLimited) {
      throw new LlmRateLimitedError(
        `LLM rate limit (429) after ${this.maxAttempts} attempts: the API quota is used up — stopping this run`
      )
    }
    throw new Error(`LLM request failed after ${this.maxAttempts} attempts: ${lastError}`)
  }

  private async backoff(attempt: number, retryAfter?: string | null): Promise<void> {
    if (attempt >= this.maxAttempts) return
    const seconds = retryAfter ? Number(retryAfter) : NaN
    const waitMs = Number.isFinite(seconds) ? seconds * 1000 : 2000 * 2 ** (attempt - 1)
    await this.sleep(Math.min(waitMs, 30_000))
  }
}
