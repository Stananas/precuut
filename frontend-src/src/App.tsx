import { useState, useEffect, useCallback, useRef } from 'react'
import { BrowserRouter, Routes, Route, Link, useNavigate, useParams } from 'react-router'
import { DndContext, DragOverlay, type DragStartEvent, type DragEndEvent } from '@dnd-kit/core'
import { FileVideo, ArrowLeft, Plus, Folder, Moon, Sun, Download } from 'lucide-react'
import type { MediaClip } from './types'
import { api } from './api'
import Editor from './components/Editor'
import MediaPanel from './components/MediaPanel'
import TimecodeSelector from './components/TimecodeSelector'
import { Button } from './components/ui/button'
import { Input } from './components/ui/input'
import { Card, CardContent } from './components/ui/card'
import { ThemeProvider, useTheme } from './theme'
import { cn } from './lib/utils'

function ThemeToggle() {
  const { theme, toggle } = useTheme()
  return (
    <Button variant="ghost" size="icon" onClick={toggle}>
      {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
    </Button>
  )
}

function ProjectList() {
  const [projects, setProjects] = useState<{ id: number; name: string }[]>([])
  const [newName, setNewName] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api.listProjects().then(setProjects)
  }, [])

  const handleCreate = async () => {
    if (!newName.trim()) return
    const p = await api.createProject(newName.trim())
    setProjects(prev => [...prev, p])
    setNewName('')
    navigate(`/project/${p.id}`)
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--color-bg)' }}>
      <div className="max-w-lg mx-auto pt-20 px-6">
        <div className="flex items-start justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
              <FileVideo size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold" style={{ color: 'var(--color-text)' }}>Precuuter</h1>
              <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>Éditeur de script par blocs</p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <Card className="mb-6">
          <CardContent className="p-4">
            <div className="flex gap-2">
              <Input
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCreate()}
                placeholder="Nom du nouveau projet…"
              />
              <Button onClick={handleCreate}>
                <Plus size={16} />
                Créer
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-2">
          {projects.map(p => (
            <Link key={p.id} to={`/project/${p.id}`}>
              <Card className="hover:border-blue-300 dark:hover:border-blue-600 hover:shadow-sm transition-all cursor-pointer">
                <CardContent className="p-4 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900 flex items-center justify-center shrink-0">
                    <Folder size={16} className="text-blue-600 dark:text-blue-400" />
                  </div>
                  <span className="font-medium text-sm" style={{ color: 'var(--color-text)' }}>{p.name}</span>
                </CardContent>
              </Card>
            </Link>
          ))}
          {projects.length === 0 && (
            <div className="text-center py-12">
              <Folder size={32} className="mx-auto mb-3" style={{ color: 'var(--color-text-muted)' }} />
              <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>Aucun projet</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ProjectEditor() {
  const { id } = useParams()
  const projectId = Number(id)
  const [projectName, setProjectName] = useState('')
  const [draggedMedia, setDraggedMedia] = useState<MediaClip | null>(null)
  const [dropTarget, setDropTarget] = useState<{ paragraphId: number; mediaClipId: number } | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const loaded = useRef(false)

  useEffect(() => {
    if (!projectId || loaded.current) return
    loaded.current = true
    api.getProject(projectId).then(p => setProjectName(p.name))
  }, [projectId])

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setDraggedMedia(event.active.data.current?.media as MediaClip)
  }, [])

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    setDraggedMedia(null)
    const { active, over } = event
    if (!over || !active.data.current) return
    const media = active.data.current.media as MediaClip
    const data = over.data.current
    if (!data || !media) return

    const createAndRefresh = async (paragraphId: number) => {
      try {
        if (media.type !== 'image') {
          await api.createLink(paragraphId, media.id)
        } else {
          setDropTarget({ paragraphId, mediaClipId: media.id })
          return
        }
      } catch (e) {
        console.error('Link creation failed:', e)
      }
      setRefreshKey(k => k + 1)
    }

    if (data.paragraphId === 'new') {
      api.createParagraph(projectId, '', []).then(p => createAndRefresh(p.id))
    } else {
      const paragraphId = data.paragraphId as number
      if (paragraphId) createAndRefresh(paragraphId)
    }
  }, [projectId])

  const handleTimecodeConfirm = useCallback(async (inPoint: number, outPoint: number) => {
    if (!dropTarget) return
    await api.createLink(dropTarget.paragraphId, dropTarget.mediaClipId, inPoint, outPoint)
    setDropTarget(null)
    setRefreshKey(k => k + 1)
  }, [dropTarget])

  const handleTimecodeCancel = useCallback(() => {
    setDropTarget(null)
    setRefreshKey(k => k + 1)
  }, [])

  return (
    <DndContext onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={() => setDraggedMedia(null)}>
      <div className="h-screen flex flex-col" style={{ backgroundColor: 'var(--color-bg)' }}>
        <header className="border-b px-4 py-2.5 flex items-center justify-between shrink-0" style={{ backgroundColor: 'var(--color-bg-card)', borderColor: 'var(--color-border)' }}>
          <div className="flex items-center gap-2">
            <Link to="/">
              <Button variant="ghost" size="icon">
                <ArrowLeft size={16} />
              </Button>
            </Link>
            <div className="flex items-center gap-2">
              <FileVideo size={18} className="text-blue-600" />
              <h1 className="font-semibold" style={{ color: 'var(--color-text)' }}>{projectName}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/api/projects/${projectId}/export/fcpxml`}
              download={`${projectName || 'project'}.fcpxml`}
            >
              <Button variant="ghost" size="icon" title="Exporter FCPXML">
                <Download size={16} />
              </Button>
            </a>
            <ThemeToggle />
          </div>
        </header>
        <div className="flex flex-1 overflow-hidden">
          <main className="flex-1 overflow-y-auto p-6">
            {projectId && <Editor projectId={projectId} revision={refreshKey} />}
          </main>
          <aside className="w-80 border-l overflow-y-auto shrink-0" style={{ backgroundColor: 'var(--color-bg-card)', borderColor: 'var(--color-border)' }}>
            {projectId && <MediaPanel projectId={projectId} />}
          </aside>
        </div>
      </div>
      <DragOverlay>
        {draggedMedia && (
          <div className="bg-white dark:bg-gray-800 border border-blue-400 rounded-lg px-3 py-2 shadow-lg text-sm flex items-center gap-2">
            <FileVideo size={14} className="text-blue-500" />
            <span style={{ color: 'var(--color-text)' }}>{draggedMedia.fileName}</span>
          </div>
        )}
      </DragOverlay>
      {dropTarget && (
        <TimecodeSelector
          onConfirm={handleTimecodeConfirm}
          onCancel={handleTimecodeCancel}
        />
      )}
    </DndContext>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<ProjectList />} />
          <Route path="/project/:id" element={<ProjectEditor />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  )
}
