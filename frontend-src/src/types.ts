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
