const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434'
const OPENAI_COMPATIBLE_HOST = process.env.OPENAI_COMPATIBLE_HOST || 'http://localhost:1234/v1'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AiProviderConfig {
  provider: string
  model: string
  thinkingEnabled?: boolean
  thinkingBudget?: number
}

export interface StreamCallbacks {
  onToken: (token: string) => void
  onDone: (fullContent: string) => void
  onError: (error: Error) => void
  onThinking?: (token: string) => void
}

const SYSTEM_PROMPTS: Record<string, string> = {
  rewrite: `Tu es un assistant d'écriture pour script vidéo.
Réécris le texte suivant pour le rendre plus conversationnel et engageant pour une narration vidéo.
Garde le même sens mais améliore le rythme et le ton parlé.
Réponds uniquement avec le texte réécrit, sans commentaires ni guillemets.`,
  suggestBroll: `Analyse le texte suivant d'un script vidéo et suggère des tags de type B-Roll ou visuels qui pourraient illustrer chaque partie.
Tags disponibles: #WideShot, #B-Roll, #CloseUp, #Voiceover, #SFX, #Music, #Interview, #Montage.
Réponds uniquement avec les tags les plus pertinents séparés par des espaces, sans commentaires.`,
}

export function getSystemPrompt(action: string, custom?: string): string {
  if (custom) return custom
  return SYSTEM_PROMPTS[action] || ''
}

async function ollamaChat(
  messages: ChatMessage[],
  model: string,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
  thinkingEnabled?: boolean,
): Promise<void> {
  const url = `${OLLAMA_HOST}/api/chat`
  const body = JSON.stringify({ model, messages, stream: true })

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Ollama error ${res.status}: ${text}`)
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('No response body')

  const decoder = new TextDecoder()
  let full = ''
  let buffer = ''
  let inThinking = false
  let thinkingFull = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const parsed = JSON.parse(line)
        let token = parsed.message?.content || ''
        if (token && thinkingEnabled) {
          while (token) {
            const ti = token.indexOf('')
            if (inThinking) {
              const ci = token.indexOf('')
              if (ci !== -1) {
                const think = token.slice(0, ci)
                if (think) {
                  thinkingFull += think
                  callbacks.onThinking?.(think)
                }
                token = token.slice(ci + 7)
                inThinking = false
              } else {
                thinkingFull += token
                callbacks.onThinking?.(token)
                token = ''
              }
            } else if (ti !== -1) {
              const before = token.slice(0, ti)
              if (before) {
                full += before
                callbacks.onToken(before)
              }
              token = token.slice(ti + 7)
              inThinking = true
            } else {
              full += token
              callbacks.onToken(token)
              token = ''
            }
          }
        } else if (token) {
          full += token
          callbacks.onToken(token)
        }
      } catch {
        // skip malformed lines
      }
    }
  }

  if (buffer.trim()) {
    try {
      const parsed = JSON.parse(buffer)
      let token = parsed.message?.content || ''
      if (token && thinkingEnabled) {
        while (token) {
          const ti = token.indexOf('')
          if (inThinking) {
            const ci = token.indexOf('')
            if (ci !== -1) {
              const think = token.slice(0, ci)
              if (think) {
                thinkingFull += think
                callbacks.onThinking?.(think)
              }
              token = token.slice(ci + 7)
              inThinking = false
            } else {
              thinkingFull += token
              callbacks.onThinking?.(token)
              token = ''
            }
          } else if (ti !== -1) {
            const before = token.slice(0, ti)
            if (before) {
              full += before
              callbacks.onToken(before)
            }
            token = token.slice(ti + 7)
            inThinking = true
          } else {
            full += token
            callbacks.onToken(token)
            token = ''
          }
        }
      } else if (token) {
        full += token
        callbacks.onToken(token)
      }
    } catch { /* skip */ }
  }

  callbacks.onDone(full)
}

async function openaiChat(
  messages: ChatMessage[],
  model: string,
  callbacks: StreamCallbacks,
  baseUrl: string = 'https://api.openai.com/v1',
  requireKey: boolean = true,
  signal?: AbortSignal,
  thinkingEnabled?: boolean,
  thinkingBudget?: number,
): Promise<void> {
  const apiKey = process.env.OPENAI_API_KEY
  if (requireKey && !apiKey) throw new Error('OPENAI_API_KEY not set')

  const url = `${baseUrl}/chat/completions`
  const reqBody: any = { model, messages, stream: true }
  if (thinkingEnabled) {
    reqBody.reasoning_effort = thinkingBudget && thinkingBudget > 6000 ? 'high' : thinkingBudget && thinkingBudget > 2000 ? 'medium' : 'low'
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(reqBody),
    signal,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`OpenAI error ${res.status}: ${text}`)
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('No response body')

  const decoder = new TextDecoder()
  let full = ''
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('data: ')) continue
      const data = trimmed.slice(6)
      if (data === '[DONE]') continue
      try {
        const parsed = JSON.parse(data)
        const delta = parsed.choices?.[0]?.delta
        const token = delta?.content || ''
        const reasoning = delta?.reasoning_content || ''
        if (reasoning) {
          callbacks.onThinking?.(reasoning)
        }
        if (token) {
          full += token
          callbacks.onToken(token)
        }
      } catch { /* skip */ }
    }
  }

  if (buffer.trim()) {
    const trimmed = buffer.trim()
    if (trimmed.startsWith('data: ')) {
      const data = trimmed.slice(6)
      if (data !== '[DONE]') {
        try {
          const parsed = JSON.parse(data)
          const delta = parsed.choices?.[0]?.delta
          const token = delta?.content || ''
          const reasoning = delta?.reasoning_content || ''
          if (reasoning) callbacks.onThinking?.(reasoning)
          if (token) {
            full += token
            callbacks.onToken(token)
          }
        } catch { /* skip */ }
      }
    }
  }

  callbacks.onDone(full)
}

export interface ToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, any>
  }
}

export interface ToolCall {
  id: string
  name: string
  arguments: Record<string, any>
}

export const SCRIPT_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_script_blocks',
      description: 'Récupère tous les blocs de script du projet courant avec leur contenu, tags et médias liés',
      parameters: { type: 'object', properties: {} },
    },
  },
]

async function ollamaComplete(
  messages: ChatMessage[],
  model: string,
  tools?: ToolDefinition[],
  signal?: AbortSignal,
): Promise<{ content: string; toolCalls: ToolCall[] }> {
  const url = `${OLLAMA_HOST}/api/chat`
  const body: any = { model, messages, stream: false }
  if (tools) body.tools = tools

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Ollama error ${res.status}: ${text}`)
  }

  const data = await res.json()
  const content = data.message?.content || ''
  const rawToolCalls = data.message?.tool_calls

  const toolCalls: ToolCall[] = (rawToolCalls || []).map((tc: any, i: number) => ({
    id: tc.id || `call_${i}`,
    name: tc.function?.name || '',
    arguments: typeof tc.function?.arguments === 'object'
      ? tc.function.arguments
      : JSON.parse(tc.function?.arguments || '{}'),
  }))

  return { content, toolCalls }
}

async function openaiComplete(
  messages: ChatMessage[],
  model: string,
  tools?: ToolDefinition[],
  baseUrl: string = 'https://api.openai.com/v1',
  requireKey: boolean = true,
  signal?: AbortSignal,
): Promise<{ content: string; toolCalls: ToolCall[] }> {
  const apiKey = process.env.OPENAI_API_KEY
  if (requireKey && !apiKey) throw new Error('OPENAI_API_KEY not set')

  const url = `${baseUrl}/chat/completions`
  const body: any = { model, messages, stream: false }
  if (tools) body.tools = tools

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`OpenAI error ${res.status}: ${text}`)
  }

  const data = await res.json()
  const choice = data.choices?.[0]
  const content = choice?.message?.content || ''
  const rawToolCalls = choice?.message?.tool_calls

  const toolCalls: ToolCall[] = (rawToolCalls || []).map((tc: any) => ({
    id: tc.id,
    name: tc.function?.name || '',
    arguments: JSON.parse(tc.function?.arguments || '{}'),
  }))

  return { content, toolCalls }
}

export async function completeChat(
  messages: ChatMessage[],
  config: AiProviderConfig,
  tools?: ToolDefinition[],
  signal?: AbortSignal,
): Promise<{ content: string; toolCalls: ToolCall[] }> {
  const { provider, model } = config

  switch (provider) {
    case 'ollama':
      return ollamaComplete(messages, model || 'llama3.2', tools, signal)
    case 'openai':
      return openaiComplete(messages, model || 'gpt-4o-mini', tools, 'https://api.openai.com/v1', true, signal)
    case 'openai-compatible':
      return openaiComplete(messages, model || '', tools, OPENAI_COMPATIBLE_HOST, false, signal)
    case 'anthropic':
      return { content: '', toolCalls: [] }
    default:
      throw new Error(`Unknown provider: ${provider}`)
  }
}

export async function chatCompletion(
  messages: ChatMessage[],
  config: AiProviderConfig,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const { provider, model } = config

  const think = config.thinkingEnabled
  switch (provider) {
    case 'ollama':
      return ollamaChat(messages, model || 'llama3.2', callbacks, signal, think)
    case 'openai':
      return openaiChat(messages, model || 'gpt-4o-mini', callbacks, 'https://api.openai.com/v1', true, signal, think, config.thinkingBudget)
    case 'openai-compatible':
      return openaiChat(messages, model || '', callbacks, OPENAI_COMPATIBLE_HOST, false, signal, think, config.thinkingBudget)
    case 'anthropic': {
      const apiKey = process.env.ANTHROPIC_API_KEY
      if (!apiKey) throw new Error('ANTHROPIC_API_KEY not set')

      const url = 'https://api.anthropic.com/v1/messages'
      const anthropicModel = model || 'claude-3-haiku-20240307'
      const reqBody: any = {
        model: anthropicModel,
        messages: messages.filter(m => m.role !== 'system'),
        system: messages.find(m => m.role === 'system')?.content,
        stream: true,
        max_tokens: 8192,
      }
      if (think) {
        reqBody.thinking = { type: 'enabled', budget_tokens: config.thinkingBudget || 4096 }
        reqBody.max_tokens = (config.thinkingBudget || 4096) + 4096
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(reqBody),
        signal,
      })

      if (!res.ok) {
        const text = await res.text().catch(() => '')
        throw new Error(`Anthropic error ${res.status}: ${text}`)
      }

      const reader = res.body?.getReader()
      if (!reader) throw new Error('No response body')

      const decoder = new TextDecoder()
      let full = ''
      let buffer = ''
      let thinkingBlock = false

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue
          if (trimmed.startsWith('event: ')) {
            const event = trimmed.slice(7)
            if (think && event === 'content_block_start') {
              thinkingBlock = true
            } else if (think && event === 'content_block_stop') {
              thinkingBlock = false
            }
            continue
          }
          if (!trimmed.startsWith('data: ')) continue
          const data = trimmed.slice(6)
          try {
            const parsed = JSON.parse(data)
            if (think && thinkingBlock && parsed.type === 'content_block_start' && parsed.content_block?.type === 'thinking') {
              if (parsed.content_block.thinking) {
                callbacks.onThinking?.(parsed.content_block.thinking)
              }
              continue
            }
            if (think && thinkingBlock && parsed.type === 'content_block_delta' && parsed.delta?.type === 'thinking_delta' && parsed.delta.thinking) {
              callbacks.onThinking?.(parsed.delta.thinking)
              continue
            }
            if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
              const token = parsed.delta.text
              full += token
              callbacks.onToken(token)
            }
          } catch { /* skip */ }
        }
      }

      callbacks.onDone(full)
      return
    }
    default:
      throw new Error(`Unknown provider: ${provider}`)
  }
}
