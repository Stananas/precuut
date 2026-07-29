import type { Project, Paragraph, ParagraphWithMedia, MediaClip, MediaLink } from './types'

const BASE = '/api'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) throw new Error(`API error: ${res.status}`)
  return res.json()
}

export const api = {
  // Projects
  listProjects: () => request<Project[]>('/projects'),
  getProject: (id: number) => request<Project>(`/projects/${id}`),
  createProject: (name: string) =>
    request<Project>('/projects', { method: 'POST', body: JSON.stringify({ name }) }),
  updateProject: (id: number, name: string) =>
    request<{ success: boolean }>(`/projects/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  deleteProject: (id: number) =>
    request<{ success: boolean }>(`/projects/${id}`, { method: 'DELETE' }),

  // Paragraphs
  listParagraphs: (projectId: number) =>
    request<Paragraph[]>(`/projects/${projectId}/paragraphs`),
  listParagraphsWithMedia: (projectId: number) =>
    request<ParagraphWithMedia[]>(`/projects/${projectId}/paragraphs/with-media`),
  createParagraph: (projectId: number, content?: string, tags?: string[]) =>
    request<Paragraph>(`/projects/${projectId}/paragraphs`, {
      method: 'POST',
      body: JSON.stringify({ content, tags }),
    }),
  updateParagraph: (id: number, data: Partial<Paragraph>) =>
    request<{ success: boolean }>(`/paragraphs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteParagraph: (id: number) =>
    request<{ success: boolean }>(`/paragraphs/${id}`, { method: 'DELETE' }),

  // Media
  listMedia: (projectId: number) =>
    request<MediaClip[]>(`/projects/${projectId}/media`),
  ingestMedia: (projectId: number, path: string) =>
    request<MediaClip[]>(`/projects/${projectId}/media/ingest`, {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  deleteMedia: (projectId: number, id: number) =>
    request<{ success: boolean }>(`/projects/${projectId}/media/${id}`, { method: 'DELETE' }),

  // Paragraph-Media links
  createLink: (paragraphId: number, mediaClipId: number, inPoint?: number, outPoint?: number) =>
    request<MediaLink>('/paragraph-media', {
      method: 'POST',
      body: JSON.stringify({ paragraphId, mediaClipId, inPoint, outPoint }),
    }),
  updateLink: (id: number, data: { inPoint?: number; outPoint?: number }) =>
    request<{ success: boolean }>(`/paragraph-media/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteLink: (id: number) =>
    request<{ success: boolean }>(`/paragraph-media/${id}`, { method: 'DELETE' }),
}
