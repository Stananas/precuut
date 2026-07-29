import { useState, useEffect, useCallback, useRef } from 'react'
import { BrowserRouter, Routes, Route, Link, useNavigate, useParams } from 'react-router'
import { DndContext, DragOverlay, type DragStartEvent, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import { FileVideo, ArrowLeft, Plus, Folder, Moon, Sun, Download, Bot, Film, PanelRightClose, PanelRightOpen, Settings2 } from 'lucide-react'
import type { MediaClip } from './types'
import { api } from './api'
import Editor from './components/Editor'
import MediaPanel from './components/MediaPanel'
import AiPanel from './components/AiPanel'
import SettingsDialog from './components/SettingsDialog'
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

const SIDEBAR_MIN = 240
const SIDEBAR_MAX = 600
const SIDEBAR_DEFAULT = (() => {
  const saved = localStorage.getItem('precuuter:sidebarWidth')
  if (saved) {
    const n = Number(saved)
    if (!isNaN(n) && n >= SIDEBAR_MIN && n <= SIDEBAR_MAX) return n
  }
  return 320
})()

function ResizeHandle({ onResize }: { onResize: (delta: number) => void }) {
  const dragging = useRef(false)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragging.current = true
    let lastX = e.clientX

    const handleMouseMove = (ev: MouseEvent) => {
      if (!dragging.current) return
      const delta = ev.clientX - lastX
      lastX = ev.clientX
      onResize(delta)
    }

    const handleMouseUp = () => {
      dragging.current = false
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [onResize])

  return (
    <div
      onMouseDown={handleMouseDown}
      className="w-1 shrink-0 cursor-col-resize hover:bg-blue-400 dark:hover:bg-blue-500 transition-colors relative z-10"
      style={{ backgroundColor: 'transparent' }}
    >
      <div className="absolute inset-y-0 -left-1 -right-1" />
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
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT)
  const [activeSidebarTab, setActiveSidebarTab] = useState<'media' | 'ai'>(() => {
    const saved = localStorage.getItem('precuuter:activeTab')
    return saved === 'media' || saved === 'ai' ? saved : 'media'
  })
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null)
  const [pendingAction, setPendingAction] = useState<{
    paragraphId: number
    action: string
    originalContent: string
    originalTags: string[]
  } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const loaded = useRef(false)
  const paragraphOrderRef = useRef<number[]>([])

  useEffect(() => {
    localStorage.setItem('precuuter:activeTab', activeSidebarTab)
  }, [activeSidebarTab])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        e.preventDefault()
        setSidebarOpen(o => !o)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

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
    if (!over) return

    // réordonnancement des blocs
    if (active.data.current?.type === 'sortable') {
      const ids = paragraphOrderRef.current
      const oldIndex = ids.indexOf(Number(active.id))
      const newIndex = ids.indexOf(Number(over.id))
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        const newOrder = arrayMove(ids, oldIndex, newIndex)
        api.reorderParagraphs(projectId, newOrder).then(() => setRefreshKey(k => k + 1))
      }
      return
    }

    // drop de média sur un bloc
    if (!active.data.current) return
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

  const handleAiAction = useCallback((paragraphId: number, action: string, originalContent: string, originalTags: string[]) => {
    if (!activeConversationId) {
      api.createConversation(projectId).then(c => {
        setActiveConversationId(c.id)
        setActiveSidebarTab('ai')
        setPendingAction({ paragraphId, action, originalContent, originalTags })
      })
      return
    }
    setActiveSidebarTab('ai')
    setPendingAction({ paragraphId, action, originalContent, originalTags })
  }, [activeConversationId, projectId])

  const handleApplyRewrite = useCallback(async (paragraphId: number, content: string) => {
    await api.updateParagraph(paragraphId, { content })
    setRefreshKey(k => k + 1)
  }, [])

  const handleApplyTags = useCallback(async (paragraphId: number, tags: string[]) => {
    await api.updateParagraph(paragraphId, { tags })
    setRefreshKey(k => k + 1)
  }, [])

  const handleRecordAppliedAction = useCallback(async (conversationId: number, action: {
    messageIndex: number
    paragraphId: number
    originalContent: string
    originalTags: string[]
    action: string
  }) => {
    await api.recordAppliedAction(conversationId, action)
  }, [])

  const handlePendingActionDone = useCallback(() => {
    setPendingAction(null)
  }, [])

  const handleResize = useCallback((delta: number) => {
    setSidebarWidth(w => {
      const next = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w - delta))
      localStorage.setItem('precuuter:sidebarWidth', String(next))
      return next
    })
  }, [])

  const sidebarTabs = [
    { id: 'media' as const, icon: Film, label: 'Médias' },
    { id: 'ai' as const, icon: Bot, label: 'IA' },
  ]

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
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSettingsOpen(true)}
              title="Configuration IA"
            >
              <Settings2 size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen(o => !o)}
              title={`${sidebarOpen ? 'Masquer' : 'Afficher'} le panneau (Ctrl+B)`}
            >
              {sidebarOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </Button>
          </div>
        </header>
        <div className="flex flex-1 overflow-hidden">
          <main className="flex-1 overflow-y-auto p-6">
            {projectId && (
              <Editor
                projectId={projectId}
                revision={refreshKey}
                activeConversationId={activeConversationId}
                onAiAction={handleAiAction}
                onParagraphOrderChange={ids => { paragraphOrderRef.current = ids }}
              />
            )}
          </main>
          {sidebarOpen && (
            <>
              <ResizeHandle onResize={handleResize} />
              <div className="flex border-l" style={{ borderColor: 'var(--color-border)' }}>
                <div
                  className="flex flex-col gap-1 p-1.5 border-r shrink-0"
                  style={{ backgroundColor: 'var(--color-bg-card)', borderColor: 'var(--color-border)' }}
                >
                  {sidebarTabs.map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveSidebarTab(tab.id)}
                      className={cn(
                        'p-2 rounded-lg transition-colors',
                        activeSidebarTab === tab.id
                          ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400'
                          : 'text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/50',
                      )}
                      title={tab.label}
                    >
                      <tab.icon size={18} />
                    </button>
                  ))}
                </div>
                <aside
                  className="overflow-y-auto shrink-0"
                  style={{ backgroundColor: 'var(--color-bg-card)', width: sidebarWidth }}
                >
                  {projectId && activeSidebarTab === 'media' && <MediaPanel projectId={projectId} />}
                  {projectId && activeSidebarTab === 'ai' && (
                <AiPanel
                  projectId={projectId}
                  activeConversationId={activeConversationId}
                  onActiveConversationChange={setActiveConversationId}
                  onApplyRewrite={handleApplyRewrite}
                  onApplyTags={handleApplyTags}
                  pendingAction={pendingAction}
                  onPendingActionDone={handlePendingActionDone}
                  onRecordAppliedAction={handleRecordAppliedAction}
                />
                  )}
                </aside>
              </div>
            </>
          )}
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
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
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
