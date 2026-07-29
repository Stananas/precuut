import { useState, useEffect, useCallback, useRef } from 'react'
import { useDraggable } from '@dnd-kit/core'
import { Film, Music, Upload, Trash2, FileUp, FolderOpen } from 'lucide-react'
import type { MediaClip } from '../types'
import { api } from '../api'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader } from './ui/card'
import { Badge } from './ui/badge'
import { cn } from '../lib/utils'

function DraggableMedia({ clip, onDelete }: { clip: MediaClip; onDelete: (id: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `media-${clip.id}`,
    data: { media: clip },
  })

  const style = transform ? {
    transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
  } : undefined

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={style}
      className={cn(
        'flex items-center gap-3 px-3 py-2.5 rounded-lg border cursor-grab active:cursor-grabbing text-sm hover:border-blue-400 dark:hover:border-blue-500 transition-colors group',
        'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700',
        isDragging && 'opacity-50 shadow-lg',
      )}
    >
      <div className={cn(
        'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
        clip.type === 'video' ? 'bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400' : 'bg-green-100 dark:bg-green-900 text-green-600 dark:text-green-400',
      )}>
        {clip.type === 'video' ? <Film size={16} /> : <Music size={16} />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-xs leading-tight" style={{ color: 'var(--color-text)' }}>{clip.fileName}</p>
        <Badge className={cn(
          'mt-0.5',
          clip.type === 'video' ? 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300' : 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300',
        )}>
          {clip.type}
        </Badge>
      </div>
      <button
        onClick={e => { e.stopPropagation(); onDelete(clip.id) }}
        onPointerDown={e => e.stopPropagation()}
        className="text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 shrink-0 p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20"
      >
        <Trash2 size={14} />
      </button>
    </div>
  )
}

export default function MediaPanel({ projectId }: { projectId: number }) {
  const [media, setMedia] = useState<MediaClip[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [showIngest, setShowIngest] = useState(false)
  const [ingestPath, setIngestPath] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const data = await api.listMedia(projectId)
    setMedia(data)
  }, [projectId])

  useEffect(() => { load() }, [load])

  const uploadFiles = async (files: FileList | File[]) => {
    setUploading(true)
    for (const file of Array.from(files)) {
      const formData = new FormData()
      formData.append('file', file)
      await fetch(`/api/projects/${projectId}/media/upload`, {
        method: 'POST',
        body: formData,
      })
    }
    setUploading(false)
    load()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files.length > 0) {
      uploadFiles(e.dataTransfer.files)
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      uploadFiles(e.target.files)
    }
  }

  const handleIngest = async () => {
    if (!ingestPath.trim()) return
    await api.ingestMedia(projectId, ingestPath.trim())
    setIngestPath('')
    setShowIngest(false)
    load()
  }

  const handleDelete = async (id: number) => {
    await api.deleteMedia(projectId, id)
    load()
  }

  return (
    <Card className="border-0 rounded-none shadow-none h-full" style={{ backgroundColor: 'var(--color-bg-card)' }}>
      <CardHeader className="flex flex-row items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--color-border)' }}>
        <h3 className="font-semibold text-sm flex items-center gap-2" style={{ color: 'var(--color-text)' }}>
          <Film size={16} className="text-blue-600" />
          Médias
        </h3>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={() => inputRef.current?.click()} title="Upload fichiers">
            <Upload size={14} />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setShowIngest(!showIngest)} title="Ingérer dossier">
            <FolderOpen size={14} />
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="video/*,audio/*,image/*"
            className="hidden"
            onChange={handleFileSelect}
          />
        </div>
      </CardHeader>
      <CardContent className="p-3">
        {showIngest && (
          <div className="mb-3 flex gap-1">
            <input
              value={ingestPath}
              onChange={e => setIngestPath(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleIngest()}
              placeholder="Chemin dossier serveur..."
              className="flex-1 rounded-lg px-3 py-2 text-xs border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 dark:text-gray-100"
            />
            <Button size="sm" onClick={handleIngest}>OK</Button>
          </div>
        )}

        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={cn(
            'rounded-lg border-2 border-dashed transition-colors p-4 text-center',
            dragOver ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700',
          )}
        >
          {uploading ? (
            <div className="py-4 text-sm animate-pulse" style={{ color: 'var(--color-text-secondary)' }}>Upload en cours…</div>
          ) : media.length === 0 ? (
            <div className="py-4">
              <FileUp size={24} className="mx-auto mb-2" style={{ color: 'var(--color-text-muted)' }} />
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>Déposez des fichiers ici</p>
              <p className="text-xs mt-1" style={{ color: 'var(--color-text-muted)' }}>ou utilisez les boutons</p>
            </div>
          ) : (
            <div className="space-y-2">
              {media.map(clip => (
                <DraggableMedia key={clip.id} clip={clip} onDelete={handleDelete} />
              ))}
            </div>
          )}
        </div>

        {!uploading && media.length > 0 && (
          <p className="text-xs mt-3 text-center" style={{ color: 'var(--color-text-muted)' }}>
            Glissez un média sur un bloc pour le lier
          </p>
        )}
      </CardContent>
    </Card>
  )
}
