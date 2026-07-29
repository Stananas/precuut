import { Elysia } from 'elysia'
import { db } from '../db'
import { mediaClips, paragraphMedia } from '../db/schema'
import { eq, and } from 'drizzle-orm'
import { readdirSync, statSync, mkdirSync, writeFileSync } from 'fs'
import { join, extname, dirname } from 'path'
import { fileURLToPath } from 'url'
import { getMediaDuration } from '../utils/media'

const VIDEO_EXTS = ['.mp4', '.mov', '.avi', '.mxf', '.mkv', '.webm']
const AUDIO_EXTS = ['.mp3', '.wav', '.aac', '.flac', '.ogg', '.wma']
const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg']

function detectMediaType(filePath: string): string {
  const ext = extname(filePath).toLowerCase()
  if (VIDEO_EXTS.includes(ext)) return 'video'
  if (IMAGE_EXTS.includes(ext)) return 'image'
  if (AUDIO_EXTS.includes(ext)) return 'audio'
  return 'other'
}

export const mediaRoutes = new Elysia({ prefix: '/api/projects/:id/media' })
  .get('/', ({ params: { id } }) =>
    db.select().from(mediaClips).where(eq(mediaClips.projectId, Number(id))).all()
  )
  .post('/ingest', ({ params: { id }, body }: any) => {
    const dirPath = body.path as string
    if (!dirPath) return { error: 'Chemin requis' }

    const entries: { fileName: string; fullPath: string }[] = []
    try {
      const files = readdirSync(dirPath)
      for (const file of files) {
        const fullPath = join(dirPath, file)
        const stat = statSync(fullPath)
        if (stat.isFile()) {
          const type = detectMediaType(fullPath)
          if (type !== 'other') {
            entries.push({ fileName: file, fullPath })
          }
        }
      }
    } catch {
      return { error: 'Impossible de lire le dossier' }
    }

    const inserted = []
    for (const { fileName, fullPath } of entries) {
      const duration = getMediaDuration(fullPath)
      const clip = db.insert(mediaClips).values({
        projectId: Number(id),
        fileName,
        filePath: fullPath,
        type: detectMediaType(fullPath),
        duration,
      }).returning().get()
      inserted.push(clip)
    }
    return inserted
  })
  .delete('/:clipId', ({ params: { id, clipId } }) => {
    db.delete(mediaClips)
      .where(and(eq(mediaClips.id, Number(clipId)), eq(mediaClips.projectId, Number(id))))
      .run()
    return { success: true }
  })
  .post('/upload', async ({ params: { id }, body }: any) => {
    const file = body.file?.data || body.file
    if (!file) return { error: 'Fichier requis' }

    const projectDir = join(import.meta.dir, `../../data/uploads/${id}`)
    mkdirSync(projectDir, { recursive: true })

    const fileName = file.name || `upload_${Date.now()}`
    const filePath = join(projectDir, fileName)
    writeFileSync(filePath, Buffer.from(await file.arrayBuffer()))

    const duration = getMediaDuration(filePath)
    const clip = db.insert(mediaClips).values({
      projectId: Number(id),
      fileName,
      filePath,
      type: detectMediaType(fileName),
      duration,
    }).returning().get()

    return clip
  })

export const paragraphMediaRoutes = new Elysia({ prefix: '/api/paragraph-media' })
  .get('/paragraph/:paragraphId', ({ params: { paragraphId } }: any) =>
    db.select().from(paragraphMedia).where(eq(paragraphMedia.paragraphId, Number(paragraphId))).all()
  )
  .post('/', ({ body }: any) => {
    let inPoint = body.inPoint ?? 0
    let outPoint = body.outPoint ?? 0
    if (!outPoint || outPoint <= inPoint) {
      const clip = db.select().from(mediaClips).where(eq(mediaClips.id, Number(body.mediaClipId))).get()
      if (clip?.duration && clip.duration > 0) {
        outPoint = clip.duration
      } else {
        outPoint = 10
      }
    }
    const link = db.insert(paragraphMedia).values({
      paragraphId: Number(body.paragraphId),
      mediaClipId: Number(body.mediaClipId),
      inPoint,
      outPoint,
    }).returning().get()
    return link
  })
  .put('/:id', ({ params: { id }, body }: any) => {
    const updates: any = {}
    if (body.inPoint !== undefined) updates.inPoint = body.inPoint
    if (body.outPoint !== undefined) updates.outPoint = body.outPoint
    db.update(paragraphMedia).set(updates).where(eq(paragraphMedia.id, Number(id))).run()
    return { success: true }
  })
  .delete('/:id', ({ params: { id } }) => {
    db.delete(paragraphMedia).where(eq(paragraphMedia.id, Number(id))).run()
    return { success: true }
  })
