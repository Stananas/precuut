import { Elysia } from 'elysia'
import { db } from '../db'
import { paragraphs, paragraphMedia, mediaClips } from '../db/schema'
import { eq, asc } from 'drizzle-orm'

export const paragraphsRoutes = new Elysia({ prefix: '/api/projects/:id/paragraphs' })
  .put('/reorder', ({ params: { id }, body }: any) => {
    const orderIds: number[] = body.order
    if (!Array.isArray(orderIds)) return { error: 'order doit être un tableau' }
    db.transaction(() => {
      orderIds.forEach((paragraphId, index) => {
        db.update(paragraphs).set({ order: index }).where(eq(paragraphs.id, paragraphId)).run()
      })
    })
    return { success: true }
  })
  .get('/', ({ params: { id } }) =>
    db.select().from(paragraphs).where(eq(paragraphs.projectId, Number(id))).orderBy(asc(paragraphs.order)).all()
  )
  .get('/with-media', ({ params: { id } }) => {
    const items = db.select().from(paragraphs)
      .where(eq(paragraphs.projectId, Number(id)))
      .orderBy(asc(paragraphs.order)).all()
    return items.map(p => {
      const media = db.select({
        id: paragraphMedia.id,
        mediaClipId: paragraphMedia.mediaClipId,
        inPoint: paragraphMedia.inPoint,
        outPoint: paragraphMedia.outPoint,
        fileName: mediaClips.fileName,
        type: mediaClips.type,
        duration: mediaClips.duration,
      })
        .from(paragraphMedia)
        .leftJoin(mediaClips, eq(paragraphMedia.mediaClipId, mediaClips.id))
        .where(eq(paragraphMedia.paragraphId, p.id)).all()
      return { ...p, tags: JSON.parse(p.tags), media }
    })
  })
  .post('/', ({ params: { id }, body }: any) => {
    const max = db.select({ max: paragraphs.order }).from(paragraphs).where(eq(paragraphs.projectId, Number(id))).get()
    const p = db.insert(paragraphs).values({
      projectId: Number(id),
      content: body.content || '',
      order: (max?.max ?? -1) + 1,
      tags: JSON.stringify(body.tags || []),
    }).returning().get()
    return p
  })

export const paragraphRoutes = new Elysia({ prefix: '/api/paragraphs' })
  .get('/:id', ({ params: { id } }) => {
    const p = db.select().from(paragraphs).where(eq(paragraphs.id, Number(id))).get()
    if (!p) return { error: 'Paragraphe introuvable' }
    return p
  })
  .put('/:id', ({ params: { id }, body }: any) => {
    const updates: any = {}
    if (body.content !== undefined) updates.content = body.content
    if (body.tags !== undefined) updates.tags = JSON.stringify(body.tags)
    if (body.order !== undefined) updates.order = body.order
    updates.updatedAt = new Date().toISOString()
    db.update(paragraphs).set(updates).where(eq(paragraphs.id, Number(id))).run()
    return { success: true }
  })
  .delete('/:id', ({ params: { id } }) => {
    db.delete(paragraphs).where(eq(paragraphs.id, Number(id))).run()
    return { success: true }
  })
