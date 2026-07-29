import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'

export const projects = sqliteTable('projects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().default('Nouveau projet'),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
})

export const paragraphs = sqliteTable('paragraphs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  projectId: integer('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  content: text('content').notNull().default(''),
  order: integer('order').notNull().default(0),
  tags: text('tags').notNull().default('[]'),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
})

export const mediaClips = sqliteTable('media_clips', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  projectId: integer('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull(),
  filePath: text('file_path').notNull(),
  duration: real('duration').default(0),
  type: text('type').notNull().default('video'),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
})

export const paragraphMedia = sqliteTable('paragraph_media', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  paragraphId: integer('paragraph_id').notNull().references(() => paragraphs.id, { onDelete: 'cascade' }),
  mediaClipId: integer('media_clip_id').notNull().references(() => mediaClips.id, { onDelete: 'cascade' }),
  inPoint: real('in_point').default(0),
  outPoint: real('out_point').default(0),
})

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  provider: text('provider').notNull().default('ollama'),
  model: text('model').notNull().default(''),
  thinkingEnabled: integer('thinking_enabled').notNull().default(0),
  thinkingBudget: integer('thinking_budget').notNull().default(4096),
})

export const conversations = sqliteTable('conversations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  projectId: integer('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default('Nouvelle conversation'),
  messages: text('messages').notNull().default('[]'),
  provider: text('provider').notNull().default('ollama'),
  model: text('model').notNull().default(''),
  appliedActions: text('applied_actions').notNull().default('[]'),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
})