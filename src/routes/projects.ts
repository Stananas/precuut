import { Elysia, t } from 'elysia'
import { db } from '../db'
import { projects } from '../db/schema'
import { eq } from 'drizzle-orm'

export const projectsRoutes = new Elysia({ prefix: '/api/projects' })
  .get('/', () => db.select().from(projects).all())
  .get('/:id', ({ params: { id } }) => {
    const p = db.select().from(projects).where(eq(projects.id, Number(id))).get()
    if (!p) return { error: 'Projet introuvable' }
    return p
  })
  .post('/', ({ body }: any) => {
    const p = db.insert(projects).values({ name: body.name }).returning().get()
    return p
  })
  .put('/:id', ({ params: { id }, body }: any) => {
    db.update(projects)
      .set({ name: body.name, updatedAt: new Date().toISOString() })
      .where(eq(projects.id, Number(id)))
      .run()
    return { success: true }
  })
  .delete('/:id', ({ params: { id } }) => {
    db.delete(projects).where(eq(projects.id, Number(id))).run()
    return { success: true }
  })