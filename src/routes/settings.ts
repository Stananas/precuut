import { Elysia } from 'elysia'
import { db } from '../db'
import { settings } from '../db/schema'
import { eq } from 'drizzle-orm'

export const settingsRoutes = new Elysia()
  .get('/api/settings', () => {
    const s = db.select().from(settings).where(eq(settings.id, 1)).get()
    return s || { provider: 'ollama', model: '' }
  })
  .put('/api/settings', ({ body }: any) => {
    const updates: any = {}
    if (body.provider !== undefined) updates.provider = body.provider
    if (body.model !== undefined) updates.model = body.model
    if (body.thinkingEnabled !== undefined) updates.thinkingEnabled = body.thinkingEnabled ? 1 : 0
    if (body.thinkingBudget !== undefined) updates.thinkingBudget = body.thinkingBudget
    db.update(settings).set(updates).where(eq(settings.id, 1)).run()
    const s = db.select().from(settings).where(eq(settings.id, 1)).get()
    return s
  })
