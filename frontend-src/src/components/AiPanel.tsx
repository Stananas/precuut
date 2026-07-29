import { useState, useEffect, useCallback, useRef } from 'react'
import { Bot, Plus, Trash2, Sparkles, Send, ArrowLeft, Loader2, StopCircle, RefreshCw, Pencil, Check, X, Brain } from 'lucide-react'
import type { Conversation, Message } from '../types'
import { api } from '../api'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { cn } from '../lib/utils'
import Markdown from './Markdown'

interface AiPanelProps {
  projectId: number
  activeConversationId: number | null
  onActiveConversationChange: (id: number | null) => void
  onApplyRewrite?: (paragraphId: number, content: string) => void
  onApplyTags?: (paragraphId: number, tags: string[]) => void
  pendingAction?: {
    paragraphId: number
    action: string
    originalContent: string
    originalTags: string[]
  } | null
  onPendingActionDone?: () => void
  onRecordAppliedAction?: (conversationId: number, action: {
    messageIndex: number
    paragraphId: number
    originalContent: string
    originalTags: string[]
    action: string
  }) => void
}

function ConversationList({
  conversations,
  activeId,
  onSelect,
  onCreate,
  onDelete,
}: {
  conversations: Conversation[]
  activeId: number | null
  onSelect: (id: number) => void
  onCreate: () => void
  onDelete: (id: number) => void
}) {
  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b shrink-0" style={{ borderColor: 'var(--color-border)' }}>
        <h3 className="font-semibold text-sm flex items-center gap-2" style={{ color: 'var(--color-text)' }}>
          <Bot size={16} className="text-purple-600" />
          Assistant IA
        </h3>
        <Button size="sm" onClick={onCreate}>
          <Plus size={14} />
          Nouvelle
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {conversations.length === 0 && (
          <div className="text-center py-12">
            <Sparkles size={28} className="mx-auto mb-2" style={{ color: 'var(--color-text-muted)' }} />
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>Aucune conversation</p>
          </div>
        )}
        {conversations.map(c => (
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={cn(
              'w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors group flex items-center justify-between',
              activeId === c.id
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300'
                : 'hover:bg-gray-100 dark:hover:bg-gray-700/50',
            )}
            style={{ color: activeId === c.id ? undefined : 'var(--color-text)' }}
          >
            <div className="min-w-0 flex-1">
              <p className={cn('truncate font-medium text-xs', !Array.isArray(c.messages) || c.messages.filter(m => m.role === 'user').length === 0 ? 'italic opacity-70' : '')}>{c.title}</p>
            </div>
            <button
              onClick={e => { e.stopPropagation(); onDelete(c.id) }}
              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-gray-400 hover:text-red-500 shrink-0"
            >
              <Trash2 size={12} />
            </button>
          </button>
        ))}
      </div>
    </div>
  )
}

function ChatView({
  conversation,
  onBack,
  pendingAction,
  onApplyRewrite,
  onApplyTags,
  onPendingActionDone,
  onRecordAppliedAction,
}: {
  conversation: Conversation
  onBack: () => void
  pendingAction?: AiPanelProps['pendingAction']
  onApplyRewrite?: (paragraphId: number, content: string) => void
  onApplyTags?: (paragraphId: number, tags: string[]) => void
  onPendingActionDone?: () => void
  onRecordAppliedAction?: AiPanelProps['onRecordAppliedAction']
}) {
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamContent, setStreamContent] = useState('')
  const [thinkingContent, setThinkingContent] = useState('')
  const [thinkingExpanded, setThinkingExpanded] = useState(false)
  const [error, setError] = useState('')
  const [localMessages, setLocalMessages] = useState<Message[]>(conversation.messages || [])
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const retryContentRef = useRef<string>('')

  useEffect(() => {
    setLocalMessages(conversation.messages || [])
  }, [conversation.id, conversation.messages])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [localMessages, streamContent, streaming])

  useEffect(() => {
    if (pendingAction && !streaming) {
      handleSend(
        pendingAction.action === 'suggestBroll'
          ? 'Suggère des tags B-Roll pour ce bloc de script.'
          : 'Réécris ce bloc pour un ton plus conversationnel.',
        pendingAction.action,
      )
    }
  }, [pendingAction])

  const handleStop = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
  }, [])

  const handleSend = async (content?: string, action?: string) => {
    const text = content || input
    if (!text.trim() || streaming) return

    setError('')
    setStreamContent('')
    setThinkingContent('')
    setThinkingExpanded(true)
    if (!content) setInput('')

    retryContentRef.current = text

    const userMsg: Message = { role: 'user', content: text }
    setLocalMessages(prev => [...prev, userMsg])

    const abort = new AbortController()
    abortRef.current = abort

    setStreaming(true)

    try {
      const res = await api.sendMessage(conversation.id, text, action, abort.signal)
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Erreur réseau' }))
        throw new Error(err.error || `Erreur ${res.status}`)
      }

      const reader = res.body?.getReader()
      if (!reader) throw new Error('Pas de réponse du serveur')

      const decoder = new TextDecoder()
      let buffer = ''
      let fullContent = ''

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
          try {
            const parsed = JSON.parse(data)
            if (parsed.error) {
              setError(parsed.error)
              setStreaming(false)
              return
            }
            if (parsed.thinking) {
              setThinkingContent(prev => prev + parsed.thinking)
            }
            if (parsed.token) {
              fullContent += parsed.token
              setStreamContent(fullContent)
            }
            if (parsed.done) {
              fullContent = parsed.content || fullContent
              setStreamContent(fullContent)
              setLocalMessages(prev => [...prev, { role: 'assistant', content: fullContent }])
              setStreamContent('')
              setThinkingContent('')
              setThinkingExpanded(false)
              setStreaming(false)
            }
          } catch { /* skip */ }
        }
      }

      if (!streaming) return
      setStreaming(false)
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setStreaming(false)
        setError('Requête annulée')
        return
      }
      setError(err.message || 'Erreur de communication')
      setStreaming(false)
    }
  }

  const handleRetry = useCallback(async () => {
    const text = retryContentRef.current
    if (!text) return

    const lastAssistantIndex = localMessages.length - 1
    if (lastAssistantIndex >= 0 && localMessages[lastAssistantIndex].role === 'assistant') {
      setLocalMessages(prev => prev.slice(0, -1))
    }

    setError('')
    setStreamContent('')
    setThinkingContent('')
    setThinkingExpanded(true)

    const abort = new AbortController()
    abortRef.current = abort
    setStreaming(true)

    try {
      const res = await api.sendMessage(conversation.id, text, undefined, abort.signal)
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Erreur réseau' }))
        throw new Error(err.error || `Erreur ${res.status}`)
      }

      const reader = res.body?.getReader()
      if (!reader) throw new Error('Pas de réponse du serveur')

      const decoder = new TextDecoder()
      let buffer = ''
      let fullContent = ''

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
          try {
            const parsed = JSON.parse(data)
            if (parsed.error) {
              setError(parsed.error)
              setStreaming(false)
              return
            }
            if (parsed.thinking) {
              setThinkingContent(prev => prev + parsed.thinking)
            }
            if (parsed.token) {
              fullContent += parsed.token
              setStreamContent(fullContent)
            }
            if (parsed.done) {
              fullContent = parsed.content || fullContent
              setStreamContent(fullContent)
              setLocalMessages(prev => [...prev, { role: 'assistant', content: fullContent }])
              setStreamContent('')
              setThinkingContent('')
              setThinkingExpanded(false)
              setStreaming(false)
            }
          } catch { /* skip */ }
        }
      }

      if (!streaming) return
      setStreaming(false)
    } catch (err: any) {
      if (err.name === 'AbortError') {
        setStreaming(false)
        setError('Requête annulée')
        return
      }
      setError(err.message || 'Erreur de communication')
      setStreaming(false)
    }
  }, [localMessages, conversation.id, streaming])

  const startEdit = (index: number, content: string) => {
    setEditingIndex(index)
    setEditText(content)
  }

  const cancelEdit = () => {
    setEditingIndex(null)
    setEditText('')
  }

  const confirmEdit = async () => {
    if (editingIndex === null || !editText.trim()) return

    try {
      await api.truncateMessages(conversation.id, editingIndex)
      setLocalMessages(prev => prev.slice(0, editingIndex))
      setEditingIndex(null)
      handleSend(editText.trim())
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la modification')
    }
  }

  const visibleMessages = localMessages.filter(m => m.role !== 'system')

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-3 py-2.5 border-b shrink-0" style={{ borderColor: 'var(--color-border)' }}>
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="ghost" size="icon" onClick={onBack}>
            <ArrowLeft size={14} />
          </Button>
          <div className="min-w-0">
            <p className="text-sm font-medium truncate" style={{ color: 'var(--color-text)' }}>{conversation.title}</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {visibleMessages.length === 0 && !streamContent && !streaming && (
          <div className="text-center py-12">
            <Sparkles size={24} className="mx-auto mb-2" style={{ color: 'var(--color-text-muted)' }} />
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>Envoyez un message pour commencer</p>
          </div>
        )}

        {visibleMessages.map((m, i) => {
          if (m.role === 'user') {
            const isEditing = editingIndex === i
            return (
              <div key={i} className="flex justify-end group">
                <div className="max-w-[85%]">
                  {isEditing ? (
                    <div className="space-y-2">
                      <textarea
                        value={editText}
                        onChange={e => setEditText(e.target.value)}
                        className="w-full rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border bg-white dark:bg-gray-800 dark:text-gray-100 resize-none"
                        style={{ borderColor: 'var(--color-border)', minHeight: '60px' }}
                        autoFocus
                      />
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={cancelEdit}>
                          <X size={12} className="mr-1" /> Annuler
                        </Button>
                        <Button size="sm" onClick={confirmEdit}>
                          <Check size={12} className="mr-1" /> Envoyer
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative group">
                      <div className="rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap bg-purple-600 text-white">
                        {m.content}
                      </div>
                      <button
                        onClick={() => startEdit(i, m.content)}
                        className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-white dark:bg-gray-700 border shadow-sm opacity-0 group-hover:opacity-100 transition-opacity hover:bg-gray-100 dark:hover:bg-gray-600"
                        style={{ borderColor: 'var(--color-border)' }}
                        title="Modifier"
                      >
                        <Pencil size={10} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          }

          const isLastAssistant = i === visibleMessages.length - 1 && m.role === 'assistant'

          return (
            <div key={i} className="flex justify-start">
              <div className="max-w-[85%]">
                <div className="rounded-xl px-3.5 py-2.5 bg-gray-100 dark:bg-gray-700/50" style={{ color: 'var(--color-text)' }}>
                  <Markdown content={m.content} />
                </div>
                {isLastAssistant && !streaming && !error && (
                  <button
                    onClick={handleRetry}
                    className="mt-1 text-[10px] flex items-center gap-1 px-2 py-0.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors"
                    style={{ color: 'var(--color-text-muted)' }}
                    title="Réessayer"
                  >
                    <RefreshCw size={10} /> Réessayer
                  </button>
                )}
              </div>
            </div>
          )
        })}

        {thinkingContent && (
          <div className="flex justify-start">
            <div className="max-w-[85%]">
              <button
                onClick={() => setThinkingExpanded(!thinkingExpanded)}
                className="flex items-center gap-1.5 text-[11px] px-3 py-1 rounded-lg bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/40 transition-colors mb-1"
              >
                <Brain size={12} />
                {thinkingExpanded ? 'Masquer' : 'Afficher'} la réflexion
                <span className="text-[10px] opacity-60 ml-1">({(thinkingContent.length / 4).toFixed(0)} tokens)</span>
              </button>
              {thinkingExpanded && (
                <div className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap bg-purple-50/50 dark:bg-purple-900/10 italic opacity-70 font-mono" style={{ color: 'var(--color-text)' }}>
                  {thinkingContent}
                  {streaming && !streamContent && <span className="inline-block w-1.5 h-3 ml-0.5 bg-purple-400 animate-pulse" />}
                </div>
              )}
            </div>
          </div>
        )}

        {streaming && !streamContent && !thinkingContent && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-xl px-4 py-3 bg-gray-100 dark:bg-gray-700/50 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-purple-500" />
              <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>Réflexion en cours…</span>
            </div>
          </div>
        )}

        {streamContent && (
          <div className="flex flex-col items-start gap-2">
            <div className="flex">
              <div className="max-w-[85%] rounded-xl px-3.5 py-2.5 bg-gray-100 dark:bg-gray-700/50" style={{ color: 'var(--color-text)' }}>
                <Markdown content={streamContent} />
                {streaming && <span className="inline-block w-1.5 h-4 ml-0.5 bg-purple-500 animate-pulse" />}
              </div>
              {streaming && (
                <button
                  onClick={handleStop}
                  className="ml-2 self-start p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 text-red-500 transition-colors"
                  title="Arrêter"
                >
                  <StopCircle size={16} />
                </button>
              )}
            </div>
            {!streaming && pendingAction && (
              <Button
                size="sm"
                className="ml-1"
                onClick={() => {
                  const msgIndex = conversation.messages.length + 1
                  if (pendingAction.action === 'rewrite' && onApplyRewrite) {
                    onApplyRewrite(pendingAction.paragraphId, streamContent)
                    onRecordAppliedAction?.(conversation.id, {
                      messageIndex: msgIndex,
                      paragraphId: pendingAction.paragraphId,
                      originalContent: pendingAction.originalContent,
                      originalTags: pendingAction.originalTags,
                      action: 'rewrite',
                    })
                  } else if (pendingAction.action === 'suggestBroll' && onApplyTags) {
                    const tags = streamContent
                      .split(/\s+/)
                      .filter(t => t.startsWith('#'))
                    onApplyTags(pendingAction.paragraphId, tags)
                    onRecordAppliedAction?.(conversation.id, {
                      messageIndex: msgIndex,
                      paragraphId: pendingAction.paragraphId,
                      originalContent: pendingAction.originalContent,
                      originalTags: pendingAction.originalTags,
                      action: 'suggestBroll',
                    })
                  }
                  onPendingActionDone?.()
                  setStreamContent('')
                }}
              >
                Appliquer au bloc
              </Button>
            )}
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs text-red-500 bg-red-50 dark:bg-red-900/30 rounded-lg px-3 py-1.5">
              {error}
            </span>
            {retryContentRef.current && (
              <Button size="sm" variant="ghost" onClick={handleRetry}>
                <RefreshCw size={12} className="mr-1" /> Réessayer
              </Button>
            )}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="border-t p-3 shrink-0" style={{ borderColor: 'var(--color-border)' }}>
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
            placeholder="Écrivez un message…"
            disabled={streaming}
            className="text-sm"
          />
          {streaming ? (
            <Button onClick={handleStop} size="icon" variant="secondary" className="text-red-500 border-red-300 dark:border-red-700">
              <StopCircle size={14} />
            </Button>
          ) : (
            <Button onClick={() => handleSend()} disabled={!input.trim()} size="icon">
              <Send size={14} />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

export default function AiPanel(props: AiPanelProps) {
  const { projectId, activeConversationId, onActiveConversationChange, pendingAction } = props
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [conv, setConv] = useState<Conversation | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.listConversations(projectId)
      setConversations(data)
      if (activeConversationId) {
        const found = data.find(c => c.id === activeConversationId)
        if (found) {
          const full = await api.getConversation(found.id)
          setConv(full)
        } else {
          setConv(null)
          onActiveConversationChange(null)
        }
      }
    } catch { /* ignore */ }
    setLoading(false)
  }, [projectId, activeConversationId])

  useEffect(() => { load() }, [load])

  const handleSelect = async (id: number) => {
    onActiveConversationChange(id)
    const full = await api.getConversation(id)
    setConv(full)
  }

  const handleCreate = async () => {
    props.onPendingActionDone?.()
    const c = await api.createConversation(projectId)
    setConversations(prev => [c, ...prev])
    handleSelect(c.id)
  }

  const handleDelete = async (id: number) => {
    await api.deleteConversation(id)
    setConversations(prev => prev.filter(c => c.id !== id))
    if (activeConversationId === id) {
      onActiveConversationChange(null)
      setConv(null)
    }
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-pulse text-xs" style={{ color: 'var(--color-text-secondary)' }}>Chargement…</div>
      </div>
    )
  }

  if (activeConversationId && conv) {
    return (
      <ChatView
        key={conv.id}
        conversation={conv}
        onBack={() => { onActiveConversationChange(null); setConv(null) }}
        pendingAction={pendingAction}
        onApplyRewrite={props.onApplyRewrite}
        onApplyTags={props.onApplyTags}
        onPendingActionDone={props.onPendingActionDone}
        onRecordAppliedAction={props.onRecordAppliedAction}
      />
    )
  }

  return (
    <ConversationList
      conversations={conversations}
      activeId={activeConversationId}
      onSelect={handleSelect}
      onCreate={handleCreate}
      onDelete={handleDelete}
    />
  )
}
