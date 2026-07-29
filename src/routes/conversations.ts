import { Elysia } from 'elysia'
import { db } from '../db'
import { conversations, paragraphs, settings as settingsSchema } from '../db/schema'
import { eq, desc } from 'drizzle-orm'
import { chatCompletion, completeChat, getSystemPrompt, SCRIPT_TOOLS, type ChatMessage } from '../services/ai'

export const conversationsRoutes = new Elysia()

conversationsRoutes.get('/api/projects/:id/conversations', ({ params: { id } }) => {
  const rows = db.select().from(conversations)
    .where(eq(conversations.projectId, Number(id)))
    .orderBy(desc(conversations.updatedAt))
    .all()
  return rows.map(r => ({
    ...r,
    messages: JSON.parse(r.messages),
    appliedActions: JSON.parse(r.appliedActions),
  }))
})

conversationsRoutes.post('/api/projects/:id/conversations', ({ params: { id }, body }: any) => {
  const conv = db.insert(conversations).values({
    projectId: Number(id),
    title: body.title || 'Nouvelle conversation',
  }).returning().get()
  return conv
})

conversationsRoutes.get('/api/conversations/:id', ({ params: { id } }) => {
  const conv = db.select().from(conversations).where(eq(conversations.id, Number(id))).get()
  if (!conv) return { error: 'Conversation introuvable' }
  return { ...conv, messages: JSON.parse(conv.messages), appliedActions: JSON.parse(conv.appliedActions) }
})

conversationsRoutes.put('/api/conversations/:id', ({ params: { id }, body }: any) => {
  const updates: any = { updatedAt: new Date().toISOString() }
  if (body.title !== undefined) updates.title = body.title
  if (body.provider !== undefined) updates.provider = body.provider
  if (body.model !== undefined) updates.model = body.model
  db.update(conversations).set(updates).where(eq(conversations.id, Number(id))).run()
  return { success: true }
})

conversationsRoutes.delete('/api/conversations/:id', ({ params: { id } }) => {
  db.delete(conversations).where(eq(conversations.id, Number(id))).run()
  return { success: true }
})

conversationsRoutes.put('/api/conversations/:id/messages', ({ params: { id }, body }: any) => {
  const conv = db.select().from(conversations).where(eq(conversations.id, Number(id))).get()
  if (!conv) return { error: 'Conversation introuvable' }

  const truncateAtIndex = body.truncateAtIndex as number
  if (truncateAtIndex === undefined) return { error: 'truncateAtIndex requis' }

  const messages: ChatMessage[] = JSON.parse(conv.messages)
  const appliedActions: any[] = JSON.parse(conv.appliedActions)

  const truncatedMessages = messages.slice(0, truncateAtIndex)

  const reverted: any[] = []
  const remainingActions: any[] = []

  for (const action of appliedActions) {
    if (action.messageIndex >= truncateAtIndex) {
      try {
        updateParagraph(action.paragraphId, action.originalContent, action.originalTags)
        reverted.push(action)
      } catch { /* paragraph may have been deleted */ }
    } else {
      remainingActions.push(action)
    }
  }

  db.update(conversations).set({
    messages: JSON.stringify(truncatedMessages),
    appliedActions: JSON.stringify(remainingActions),
    updatedAt: new Date().toISOString(),
  }).where(eq(conversations.id, Number(id))).run()

  return { success: true, reverted }
})

function updateParagraph(paragraphId: number, content: string, tags: string[]) {
  db.update(paragraphs).set({
    content,
    tags: JSON.stringify(tags),
    updatedAt: new Date().toISOString(),
  }).where(eq(paragraphs.id, paragraphId)).run()
}

conversationsRoutes.post('/api/conversations/:id/apply-action', ({ params: { id }, body }: any) => {
  const conv = db.select().from(conversations).where(eq(conversations.id, Number(id))).get()
  if (!conv) return { error: 'Conversation introuvable' }

  const appliedActions: any[] = JSON.parse(conv.appliedActions)
  appliedActions.push({
    messageIndex: body.messageIndex,
    paragraphId: body.paragraphId,
    originalContent: body.originalContent,
    originalTags: body.originalTags,
    action: body.action,
  })

  db.update(conversations).set({
    appliedActions: JSON.stringify(appliedActions),
    updatedAt: new Date().toISOString(),
  }).where(eq(conversations.id, Number(id))).run()

  return { success: true }
})

conversationsRoutes.post('/api/conversations/:id/chat', async ({ params: { id }, body, request }: any) => {
  const conv = db.select().from(conversations).where(eq(conversations.id, Number(id))).get()
  if (!conv) return { error: 'Conversation introuvable' }

  const globalSettings = db.select().from(settingsSchema).where(eq(settingsSchema.id, 1)).get()

  const userContent: string = (body.content || '').trim()
  if (!userContent) return { error: 'Message vide' }

  const action = body.action as string | undefined
  const systemPrompt = action
    ? getSystemPrompt(action, body.systemPrompt)
    : `Tu es un assistant expert en écriture de scripts vidéo.
Tu aides les créateurs à améliorer leurs textes, suggérer des idées visuelles, et structurer leurs narrations.
Réponds en français, de manière concise et utile.
L'utilisateur travaille sur un projet de vidéo et utilise un éditeur de script par blocs avec des tags comme #WideShot, #B-Roll, #CloseUp, #Voiceover, #SFX, #Music, #Interview, #Montage.

Tu as accès à un outil get_script_blocks qui te permet de lire tous les blocs de script du projet. Utilise-le quand l'utilisateur te pose des questions sur son script, te demande de l'analyser, ou mentionne son projet en cours.

Tu peux faire référence aux blocs de script en utilisant des hyperliens internes. Par exemple, pour référencer le bloc #42, écris [Bloc 42](#block-42) ou [voir le bloc 42](#block-42). L'éditeur fera défiler la vue vers ce bloc automatiquement.`

  const existingMessages: ChatMessage[] = JSON.parse(conv.messages)

  const fullMessages: ChatMessage[] = [
    ...existingMessages,
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userContent },
  ]

  const config = {
    provider: globalSettings?.provider || 'ollama',
    model: globalSettings?.model || '',
    thinkingEnabled: !!globalSettings?.thinkingEnabled,
    thinkingBudget: globalSettings?.thinkingBudget || 4096,
  }

  // Pre-check: l'AI peut appeler des outils (lire les blocs) avant la réponse finale
  try {
    const preCheck = await completeChat(fullMessages, config, SCRIPT_TOOLS, request?.signal)
    if (preCheck.toolCalls.length > 0) {
      const toolResults: string[] = []
      for (const tc of preCheck.toolCalls) {
        const result = await executeToolCall(tc.name, tc.arguments, conv.projectId)
        toolResults.push(result)
      }
      const contextBlock = [
        { role: 'assistant' as const, content: preCheck.content || '(lecture des données...)' },
        { role: 'user' as const, content: `Résultat de l'appel outil:\n\n${toolResults.join('\n\n')}\n\nUtilise ces informations pour répondre à la question de l'utilisateur.` },
      ]
      fullMessages.push(...contextBlock)
    }
  } catch {
    // provider ne supporte pas les outils → on continue sans
  }

  const signal = request?.signal

  const encoder = new TextEncoder()
  let saved = false
  let fullResponse = ''

  const stream = new ReadableStream({
    async start(controller) {
      const onAbort = () => {
        if (!saved) {
          controller.close()
        }
      }
      signal?.addEventListener('abort', onAbort, { once: true })

      try {
        await chatCompletion(
          fullMessages,
          config,
          {
            onToken(token: string) {
              fullResponse += token
              const data = JSON.stringify({ token })
              try { controller.enqueue(encoder.encode(`data: ${data}\n\n`)) } catch { /* stream closed */ }
            },
            onThinking(thinking: string) {
              const data = JSON.stringify({ thinking })
              try { controller.enqueue(encoder.encode(`data: ${data}\n\n`)) } catch { /* stream closed */ }
            },
            onDone() {
              const updatedMessages = [
                ...existingMessages,
                { role: 'user' as const, content: userContent },
                { role: 'assistant' as const, content: fullResponse },
              ]
              db.update(conversations).set({
                messages: JSON.stringify(updatedMessages),
                updatedAt: new Date().toISOString(),
              }).where(eq(conversations.id, Number(id))).run()
              saved = true

              const data = JSON.stringify({ done: true, content: fullResponse })
              try { controller.enqueue(encoder.encode(`data: ${data}\n\n`)) } catch { /* stream closed */ }
              try { controller.close() } catch { /* already closed */ }
            },
            onError(error: Error) {
              const data = JSON.stringify({ error: error.message })
              try { controller.enqueue(encoder.encode(`data: ${data}\n\n`)) } catch { /* stream closed */ }
              try { controller.close() } catch { /* already closed */ }
            },
          },
          signal,
        )
      } catch (err: any) {
        if (err.name === 'AbortError') {
          try { controller.close() } catch { /* already closed */ }
          return
        }
        const data = JSON.stringify({ error: err.message || 'Erreur inconnue' })
        try { controller.enqueue(encoder.encode(`data: ${data}\n\n`)) } catch { /* stream closed */ }
        try { controller.close() } catch { /* already closed */ }
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
})

async function executeToolCall(name: string, args: Record<string, any>, projectId: number): Promise<string> {
  switch (name) {
    case 'get_script_blocks': {
      const blocks = db.select().from(paragraphs)
        .where(eq(paragraphs.projectId, projectId))
        .orderBy(paragraphs.order)
        .all()
      if (blocks.length === 0) return 'Aucun bloc de script dans ce projet.'
      return blocks.map(b => {
        const tags: string[] = JSON.parse(b.tags || '[]')
        return `[Bloc #${b.order + 1}]\nContenu: ${b.content}\nTags: ${tags.join(', ') || 'aucun'}`
      }).join('\n\n')
    }
    default:
      return `Outil inconnu: ${name}`
  }
}
