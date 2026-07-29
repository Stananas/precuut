import { Elysia } from 'elysia'
import { db } from '../db'
import { projects, paragraphs, paragraphMedia, mediaClips } from '../db/schema'
import { eq, asc } from 'drizzle-orm'
import { spawnSync } from 'child_process'
import { copyFileSync, existsSync, mkdirSync } from 'fs'
import { join, basename, extname } from 'path'

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function toFcpxTime(seconds: number): string {
  return `${Math.round(seconds * 1000)}/1000s`
}

function paragraphDuration(media: { inPoint: number | null; outPoint: number | null }[]): number {
  let max = 0
  for (const m of media) {
    const dur = (m.outPoint ?? 0) - (m.inPoint ?? 0)
    if (dur > max) max = dur
  }
  return max
}

const UNSUPPORTED_IMG_EXTS = ['.webp', '.bmp', '.svg']

function ensureImageFormat(filePath: string, exportDir: string): string {
  const ext = extname(filePath).toLowerCase()
  if (!UNSUPPORTED_IMG_EXTS.includes(ext)) return filePath

  const name = basename(filePath, ext)
  const outPath = join(exportDir, `${name}.png`)

  if (existsSync(outPath)) return outPath

  const conv = spawnSync('convert', [filePath, outPath], { timeout: 15000 })
  if (conv.status === 0) return outPath

  const ffmpeg = spawnSync('ffmpeg', ['-i', filePath, outPath], { timeout: 15000 })
  if (ffmpeg.status === 0) return outPath

  copyFileSync(filePath, outPath)
  return outPath
}

export const exportRoutes = new Elysia()
  .get('/api/projects/:id/export/fcpxml', ({ params: { id } }) => {
    const projectId = Number(id)

    const project = db.select().from(projects).where(eq(projects.id, projectId)).get()
    if (!project) return { error: 'Projet introuvable' }

    const exportDir = join(import.meta.dir, `../../data/export-cache/${projectId}`)
    mkdirSync(exportDir, { recursive: true })

    const items = db.select().from(paragraphs)
      .where(eq(paragraphs.projectId, projectId))
      .orderBy(asc(paragraphs.order)).all()

    const paraWithMedia = items.map(p => {
      const media = db.select({
        id: paragraphMedia.id,
        mediaClipId: paragraphMedia.mediaClipId,
        inPoint: paragraphMedia.inPoint,
        outPoint: paragraphMedia.outPoint,
        fileName: mediaClips.fileName,
        type: mediaClips.type,
        duration: mediaClips.duration,
        filePath: mediaClips.filePath,
      })
        .from(paragraphMedia)
        .leftJoin(mediaClips, eq(paragraphMedia.mediaClipId, mediaClips.id))
        .where(eq(paragraphMedia.paragraphId, p.id)).all()
      return { ...p, tags: JSON.parse(p.tags), media }
    })

    const formatId = 'r1'

    const format = `<format id="${formatId}" name="FFVideoFormat1080p2997" frameDuration="1001/30000s" width="1920" height="1080"/>`

    const assetMap = new Map<number, string>()
    let assetCounter = 1
    const assetParts: string[] = []
    const spineParts: string[] = []

    for (const p of paraWithMedia) {
      for (const m of p.media) {
        if (!assetMap.has(m.mediaClipId)) {
          const assetId = `r${++assetCounter}`
          assetMap.set(m.mediaClipId, assetId)
          const isImage = m.type === 'image'
          const hasVideo = isImage || m.type === 'video' ? '1' : '0'
          const hasAudio = m.type === 'audio' ? '1' : '0'
          const dur = m.duration && m.duration > 0 ? m.duration : 10
          const mediaKind = isImage ? 'still-image' : 'original-media'

          let mediaPath = m.filePath || ''
          if (isImage) mediaPath = ensureImageFormat(mediaPath, exportDir)

          const src = `file://${mediaPath.replace(/\\/g, '/')}`
          const assetDur = isImage ? '' : ` duration="${toFcpxTime(dur)}"`
          assetParts.push(`    <asset id="${assetId}" name="${escapeXml(m.fileName || '')}" start="0s"${assetDur} hasVideo="${hasVideo}" hasAudio="${hasAudio}" format="${formatId}">
      <media-rep kind="${mediaKind}" src="${escapeXml(src)}"/>
    </asset>`)
        }
      }
    }

    let cursor = 0
    for (const p of paraWithMedia) {
      const pDur = paragraphDuration(p.media)
      const effectiveDur = pDur > 0 ? pDur : 10

      if (p.media.length > 0) {
        const link = p.media[0]
        const assetId = assetMap.get(link.mediaClipId) || formatId
        const clipStart = link.inPoint ?? 0
        const clipDur = (link.outPoint ?? clipStart + 10) - clipStart
        const name = (p.content || '').slice(0, 80)
        const keywords = (p.tags || []).map((t: string) => `      <keyword value="${escapeXml(t)}"/>`).join('\n')
        const startAttr = clipStart > 0 ? ` start="${toFcpxTime(clipStart)}"` : ''

        spineParts.push(`    <asset-clip name="${escapeXml(name)}" ref="${assetId}"${startAttr} duration="${toFcpxTime(clipDur)}" format="${formatId}">
      <note>${escapeXml(p.content || '')}</note>
${keywords}
    </asset-clip>`)
      } else {
        const name = (p.content || '').slice(0, 80)
        spineParts.push(`    <gap name="${escapeXml(name)}" duration="${toFcpxTime(effectiveDur)}">
      <note>${escapeXml(p.content || '')}</note>
    </gap>`)
      }

      cursor += effectiveDur
    }

    const resources = `  <resources>
    ${format}
${assetParts.join('\n')}
  </resources>`

    const library = `  <library>
    <event name="${escapeXml(project.name)}">
      <project name="${escapeXml(project.name)}">
        <sequence format="${formatId}" duration="${toFcpxTime(cursor)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
${spineParts.join('\n')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>`

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.8">
${resources}
${library}
</fcpxml>`

    return new Response(xml, {
      headers: { 'Content-Type': 'application/xml' },
    })
  })
