import { Elysia } from 'elysia'
import { staticPlugin } from '@elysiajs/static'
import { initDb } from './db'
import { projectsRoutes } from './routes/projects'
import { paragraphsRoutes, paragraphRoutes } from './routes/paragraphs'
import { mediaRoutes, paragraphMediaRoutes } from './routes/media'
import { exportRoutes } from './routes/export'
import { conversationsRoutes } from './routes/conversations'
import { settingsRoutes } from './routes/settings'

initDb()

const PORT = process.env.PORT ? Number(process.env.PORT) : 3001
const isDev = process.env.NODE_ENV !== 'production'

const app = new Elysia()
  .use(projectsRoutes)
  .use(paragraphsRoutes)
  .use(paragraphRoutes)
  .use(mediaRoutes)
  .use(paragraphMediaRoutes)
  .use(exportRoutes)
  .use(conversationsRoutes)
  .use(settingsRoutes)

if (!isDev) {
  app.use(staticPlugin({ assets: 'frontend/dist', prefix: '' }))
  app.get('*', () => Bun.file('frontend/dist/index.html'))
}

app.listen(PORT, () => {
  console.log(`precuuter running on http://localhost:${PORT}`)
})

export type App = typeof app
