import { useState, useEffect, useCallback, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Plus, Hash, Video, Music, Image, Trash2, Type, FileVideo, SquarePen, Sparkles, GripVertical } from 'lucide-react'
import type { ParagraphWithMedia, MediaLink } from '../types'
import { api } from '../api'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { cn } from '../lib/utils'

const TAG_OPTIONS = ['#WideShot', '#B-Roll', '#CloseUp', '#Voiceover', '#SFX', '#Music', '#Interview', '#Montage']

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

function paragraphDuration(p: ParagraphWithMedia): number {
  // durée réelle depuis les médias liés
  let max = 0
  for (const m of p.media) {
    const dur = (m.outPoint ?? 0) - (m.inPoint ?? 0)
    if (dur > max) max = dur
  }
  if (max > 0) return max

  // estimation vocale : ~150 mots/min → 2.5 mots/sec
  const words = p.content.trim() ? p.content.trim().split(/\s+/).length : 0
  return Math.max(words / 2.5, 2)
}

function buildTimeline(paragraphs: ParagraphWithMedia[]): { start: number; end: number; dur: number }[] {
  let cursor = 0
  return paragraphs.map(p => {
    const dur = paragraphDuration(p)
    const start = cursor
    cursor += dur
    return { start, end: cursor, dur }
  })
}

function TimelineRuler({ start, end, isLast }: { start: number; end: number; isLast: boolean }) {
  const height = Math.max((end - start) * 4, 40)
  return (
    <div className="flex flex-col items-center w-10 shrink-0 relative">
      <span className="text-[10px] font-mono leading-none" style={{ color: 'var(--color-text-muted)' }}>
        {formatTime(start)}
      </span>
      <div className="flex-1 flex flex-col items-center py-0.5">
        <div className="w-px flex-1" style={{ backgroundColor: 'var(--color-border)' }} />
        <span className="text-[9px] font-mono px-1 rounded bg-gray-100 dark:bg-gray-800 whitespace-nowrap" style={{ color: 'var(--color-text-muted)' }}>
          {formatTime(end)}
        </span>
        {!isLast && <div className="w-px flex-1" style={{ backgroundColor: 'var(--color-border)' }} />}
      </div>
    </div>
  )
}

function tagColor(tag: string): string {
  if (tag.includes('WideShot') || tag.includes('CloseUp') || tag.includes('Interview') || tag.includes('Montage')) return 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'
  if (tag.includes('B-Roll')) return 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
  if (tag.includes('Voiceover')) return 'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300'
  if (tag.includes('SFX')) return 'bg-pink-100 dark:bg-pink-900/40 text-pink-700 dark:text-pink-300'
  if (tag.includes('Music')) return 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300'
  return 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
}

function TagSelector({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <div className="flex flex-wrap gap-1 items-center">
        {tags.map(tag => (
          <Badge key={tag} className={cn(tagColor(tag), 'cursor-default')}>
            <Hash size={10} className="mr-0.5" />
            {tag.slice(1)}
            <button onClick={() => onChange(tags.filter(t => t !== tag))} className="ml-1 hover:text-red-600 dark:hover:text-red-400">
              &times;
            </button>
          </Badge>
        ))}
        <button
          onClick={() => setOpen(!open)}
          className="text-xs hover:bg-gray-100 dark:hover:bg-gray-800 px-1.5 py-0.5 rounded"
          style={{ color: 'var(--color-text-muted)' }}
        >
          + tag
        </button>
      </div>
      {open && (
        <div className="absolute top-full left-0 mt-1 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-lg shadow-lg p-1.5 z-10 w-52">
          {TAG_OPTIONS.filter(t => !tags.includes(t)).map(tag => (
            <button
              key={tag}
              onClick={() => { onChange([...tags, tag]); setOpen(false) }}
              className="block w-full text-left px-2.5 py-1.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
              style={{ color: 'var(--color-text)' }}
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function MediaBadge({ m }: { m: MediaLink }) {
  const Icon = m.type === 'video' ? Video : m.type === 'image' ? Image : Music
  const color = m.type === 'video' ? 'text-blue-500' : m.type === 'image' ? 'text-amber-500' : 'text-green-500'
  return (
    <div className="flex items-center gap-1.5 text-xs bg-gray-50 dark:bg-gray-700/50 rounded-lg px-2.5 py-1.5 border dark:border-gray-600">
      <Icon size={12} className={color} />
      <span className="font-medium max-w-[120px] truncate" style={{ color: 'var(--color-text)' }}>{m.fileName}</span>
      <span className="font-mono text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
        {formatTime(m.inPoint ?? 0)}-{formatTime(m.outPoint ?? 0)}
      </span>
    </div>
  )
}

function AiActionMenu({
  paragraphId,
  content,
  tags,
  hasActiveConversation,
  onAction,
}: {
  paragraphId: number
  content: string
  tags: string[]
  hasActiveConversation: boolean
  onAction: (id: number, action: string, content: string, tags: string[]) => void
}) {
  const [open, setOpen] = useState(false)

  const actions = [
    { id: 'rewrite', label: 'Réécrire (ton conversationnel)' },
    { id: 'suggestBroll', label: 'Suggérer B-Roll' },
  ]

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="p-1.5 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/30 text-gray-400 hover:text-purple-600 dark:hover:text-purple-400 transition-colors"
        title="Actions IA"
      >
        <Sparkles size={14} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 top-full mt-1 z-20 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-lg shadow-lg py-1 w-52"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {!hasActiveConversation && (
              <p className="px-3 py-2 text-[10px] text-amber-600 dark:text-amber-400">
                Aucune conversation active. Une nouvelle sera créée.
              </p>
            )}
            {actions.map(a => (
              <button
                key={a.id}
                onClick={() => { onAction(paragraphId, a.id, content, tags); setOpen(false) }}
                className="block w-full text-left px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                style={{ color: 'var(--color-text)' }}
              >
                {a.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function ParagraphBlock({
  paragraph,
  timeline,
  isLast,
  onUpdate,
  onDelete,
  onDeleteLink: handleDeleteLink,
  onAiAction,
  hasActiveConversation,
}: {
  paragraph: ParagraphWithMedia
  timeline: { start: number; end: number }
  isLast: boolean
  onUpdate: (id: number, data: Partial<ParagraphWithMedia>) => void
  onDelete: (id: number) => void
  onDeleteLink: (linkId: number) => void
  onAiAction: (id: number, action: string, content: string, tags: string[]) => void
  hasActiveConversation: boolean
}) {
  const [isOver, setIsOver] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const { setNodeRef: droppableRef } = useDroppable({
    id: `paragraph-${paragraph.id}`,
    data: { paragraphId: paragraph.id },
  })

  const {
    attributes,
    listeners,
    setNodeRef: sortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: paragraph.id, data: { type: 'sortable', paragraphId: paragraph.id } })

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder: 'Écrivez votre script…' }),
    ],
    content: paragraph.content,
    editorProps: {
      attributes: { class: 'outline-none min-h-[2.5rem] px-0 py-1 text-sm leading-relaxed' },
    },
    onUpdate: ({ editor }) => {
      const content = editor.getText().trim()
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        onUpdate(paragraph.id, { content })
      }, 400)
    },
  })

  useEffect(() => {
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [])

  const handleTagsChange = (tags: string[]) => {
    onUpdate(paragraph.id, { tags })
  }

  return (
    <div
      ref={sortableRef}
      {...attributes}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="flex gap-2 group"
    >
      <button
        {...listeners}
        className="self-start mt-3 p-1 rounded cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity hover:bg-gray-100 dark:hover:bg-gray-700/50"
        style={{ color: 'var(--color-text-muted)' }}
        title="Réordonner"
      >
        <GripVertical size={14} />
      </button>
      <TimelineRuler start={timeline.start} end={timeline.end} isLast={isLast} />
      <div
        id={`block-${paragraph.id}`}
        ref={droppableRef}
        className={cn(
          'flex-1 rounded-xl border transition-all mb-2',
          isOver
            ? 'border-blue-500 border-2 -m-px bg-blue-50 dark:bg-blue-900/20 shadow-lg shadow-blue-200/50 dark:shadow-blue-900/30'
            : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600',
        )}
        onDragOver={e => { e.preventDefault(); setIsOver(true) }}
        onDragLeave={() => setIsOver(false)}
      >
        <div className="flex items-start gap-2 p-4">
          <div className="flex-1 min-w-0" style={{ color: 'var(--color-text)' }}>
            <EditorContent editor={editor} />
            <div className="mt-2">
              <TagSelector tags={paragraph.tags} onChange={handleTagsChange} />
              {paragraph.media.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {paragraph.media.map(m => (
                    <div key={m.id} className="flex items-center gap-1">
                      <MediaBadge m={m} />
                      <button onClick={() => handleDeleteLink(m.id)} style={{ color: 'var(--color-text-muted)' }}>
                        <Trash2 size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex flex-col gap-1 self-start mt-3">
        <AiActionMenu
          paragraphId={paragraph.id}
          content={paragraph.content}
          tags={paragraph.tags}
          hasActiveConversation={hasActiveConversation}
          onAction={onAiAction}
        />
        <button
          onClick={() => onDelete(paragraph.id)}
          className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/30"
          style={{ color: 'var(--color-text-muted)' }}
          title="Supprimer le bloc"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  )
}

const NEW_BLOCK_ID = 'new-block-cta'

function NewBlockCTA({ projectId, onAdd }: { projectId: number; onAdd: () => void }) {
  const [isOver, setIsOver] = useState(false)
  const { setNodeRef } = useDroppable({
    id: NEW_BLOCK_ID,
    data: { paragraphId: 'new', projectId },
  })

  return (
    <div className="flex gap-2 mt-1">
      <div className="w-10 shrink-0" />
      <button
        ref={setNodeRef}
        onClick={onAdd}
        onDragOver={e => { e.preventDefault(); setIsOver(true) }}
        onDragLeave={() => setIsOver(false)}
        className={cn(
          'flex-1 rounded-xl border-2 border-dashed transition-all py-4 flex items-center justify-center gap-2 text-sm',
          isOver
            ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400'
            : 'border-gray-300 dark:border-gray-600 text-gray-400 dark:text-gray-500 hover:border-gray-400 dark:hover:border-gray-500 hover:text-gray-500 dark:hover:text-gray-400',
        )}
      >
        <SquarePen size={14} />
        Nouveau bloc
      </button>
    </div>
  )
}

export default function Editor({ projectId, revision = 0, activeConversationId, onAiAction, onParagraphOrderChange }: {
  projectId: number
  revision?: number
  activeConversationId?: number | null
  onAiAction?: (paragraphId: number, action: string, originalContent: string, originalTags: string[]) => void
  onParagraphOrderChange?: (ids: number[]) => void
}) {
  const [paragraphs, setParagraphs] = useState<ParagraphWithMedia[]>([])
  const [loading, setLoading] = useState(true)
  const saveTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.listParagraphsWithMedia(projectId)
      setParagraphs(data)
    } catch (e) {
      console.error('Failed to load paragraphs:', e)
    }
    setLoading(false)
  }, [projectId])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (revision > 0) load() }, [revision])
  useEffect(() => { onParagraphOrderChange?.(paragraphs.map(p => p.id)) }, [paragraphs])

  const timeline = buildTimeline(paragraphs)

  const handleUpdate = (id: number, data: Partial<ParagraphWithMedia>) => {
    setParagraphs(prev =>
      prev.map(p => p.id === id ? { ...p, ...data } : p)
    )
    if (saveTimers.current.has(id)) {
      clearTimeout(saveTimers.current.get(id)!)
    }
    saveTimers.current.set(
      id,
      setTimeout(async () => {
        const p = paragraphs.find(p => p.id === id)
        if (!p) return
        await api.updateParagraph(id, {
          content: data.content !== undefined ? data.content : p.content,
          tags: data.tags !== undefined ? data.tags : p.tags,
        })
      }, 600)
    )
  }

  const handleDeleteParagraph = async (id: number) => {
    await api.deleteParagraph(id)
    await load()
  }

  const handleAdd = async () => {
    await api.createParagraph(projectId, '', [])
    await load()
  }

  const handleDeleteLink = async (linkId: number) => {
    await api.deleteLink(linkId)
    await load()
  }

  const totalDuration = timeline.length > 0 ? timeline[timeline.length - 1].end : 0

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="animate-pulse text-sm" style={{ color: 'var(--color-text-secondary)' }}>Chargement…</div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <Type size={18} className="text-blue-600" />
          <h2 className="text-lg font-semibold" style={{ color: 'var(--color-text)' }}>Script</h2>
          <Badge className="bg-gray-100 dark:bg-gray-800 ml-1" style={{ color: 'var(--color-text-secondary)' }}>
            {paragraphs.length} blocs
          </Badge>
          {totalDuration > 0 && (
            <Badge className="bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 ml-1">
              {formatTime(totalDuration)}
            </Badge>
          )}
        </div>
        <Button size="sm" onClick={handleAdd}>
          <Plus size={14} />
          Ajouter un bloc
        </Button>
      </div>
      <div>
        <SortableContext items={paragraphs.map(p => p.id)} strategy={verticalListSortingStrategy}>
          {paragraphs.map((p, i) => (
            <ParagraphBlock
              key={p.id}
              paragraph={p}
              timeline={timeline[i]}
              isLast={i === paragraphs.length - 1}
              onUpdate={handleUpdate}
              onDelete={handleDeleteParagraph}
              onDeleteLink={handleDeleteLink}
              onAiAction={onAiAction || (() => {})}
              hasActiveConversation={!!activeConversationId}
            />
          ))}
        </SortableContext>
        {paragraphs.length === 0 && (
          <div className="text-center py-16 border-2 border-dashed rounded-xl" style={{ borderColor: 'var(--color-border)' }}>
            <FileVideo size={32} className="mx-auto mb-3" style={{ color: 'var(--color-text-muted)' }} />
            <p className="text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>Aucun bloc de script</p>
            <Button onClick={handleAdd}>
              <Plus size={14} />
              Premier bloc
            </Button>
          </div>
        )}
        {paragraphs.length > 0 && <NewBlockCTA projectId={projectId} onAdd={handleAdd} />}
      </div>
    </div>
  )
}
