export interface Project {
  id: number
  name: string
  createdAt: string
  updatedAt: string
}

export interface Paragraph {
  id: number
  projectId: number
  content: string
  order: number
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface ParagraphWithMedia extends Paragraph {
  media: MediaLink[]
}

export interface MediaClip {
  id: number
  projectId: number
  fileName: string
  filePath: string
  duration: number | null
  type: string
  createdAt: string
}

export interface MediaLink {
  id: number
  mediaClipId: number
  paragraphId: number
  inPoint: number | null
  outPoint: number | null
  fileName?: string
  type?: string
  duration?: number | null
}

export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface Conversation {
  id: number
  projectId: number
  title: string
  messages: Message[]
  appliedActions: AppliedAction[]
  createdAt: string
  updatedAt: string
}

export interface AppliedAction {
  messageIndex: number
  paragraphId: number
  originalContent: string
  originalTags: string[]
  action: string
}

export interface AppSettings {
  id: number
  provider: string
  model: string
  thinkingEnabled: boolean
  thinkingBudget: number
}
