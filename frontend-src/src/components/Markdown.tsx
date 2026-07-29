import type { ReactNode } from 'react'
import { cn } from '../lib/utils'

function handleBlockLink(e: React.MouseEvent, href: string) {
  if (!href.startsWith('#block-')) return
  e.preventDefault()
  const id = href.slice(1)
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.style.outline = '2px solid #a855f7'
    el.style.outlineOffset = '2px'
    setTimeout(() => {
      el.style.outline = ''
      el.style.outlineOffset = ''
    }, 3000)
  }
}

function parseInline(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < text.length) {
    // inline code
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1)
      if (end !== -1) {
        parts.push(<code key={key++} className="px-1 rounded text-[0.9em] bg-gray-100 dark:bg-gray-700/50">{text.slice(i + 1, end)}</code>)
        i = end + 1
        continue
      }
    }

    // bold **text**
    if (text[i] === '*' && text[i + 1] === '*') {
      const end = text.indexOf('**', i + 2)
      if (end !== -1) {
        const inner = parseInline(text.slice(i + 2, end))
        parts.push(<strong key={key++}>{inner}</strong>)
        i = end + 2
        continue
      }
    }

    // italic *text*
    if (text[i] === '*' && text[i + 1] !== '*') {
      const end = text.indexOf('*', i + 1)
      if (end !== -1) {
        parts.push(<em key={key++}>{text.slice(i + 1, end)}</em>)
        i = end + 1
        continue
      }
    }

    // link [text](url)
    if (text[i] === '[') {
      const close = text.indexOf(']', i + 1)
      if (close !== -1 && text[close + 1] === '(') {
        const urlEnd = text.indexOf(')', close + 2)
        if (urlEnd !== -1) {
          const linkText = text.slice(i + 1, close)
          const url = text.slice(close + 2, urlEnd)
          parts.push(
            <a
              key={key++}
              href={url}
              onClick={e => handleBlockLink(e, url)}
              className="text-blue-600 dark:text-blue-400 underline underline-offset-2 decoration-1 hover:decoration-2"
              target={url.startsWith('#') ? undefined : '_blank'}
              rel={url.startsWith('#') ? undefined : 'noopener noreferrer'}
            >
              {linkText}
            </a>,
          )
          i = urlEnd + 1
          continue
        }
      }
    }

    parts.push(text[i])
    i++
  }

  return parts
}

function isOnlyInline(text: string): boolean {
  return !text.startsWith('#') && !text.startsWith('-') && !text.startsWith('*') && !text.startsWith('```')
}

function isListItem(line: string): boolean {
  return /^(\s*[-*]\s|\s*\d+\.\s)/.test(line)
}

function parseListLines(lines: string[], startIdx: number): { items: string[][]; endIdx: number } {
  const items: string[][] = []
  let i = startIdx
  while (i < lines.length) {
    const trimmed = lines[i].trim()
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      items.push([trimmed.slice(2)])
      i++
    } else if (/^\d+\.\s/.test(trimmed)) {
      items.push([trimmed.replace(/^\d+\.\s/, '')])
      i++
    } else if (trimmed === '' && i + 1 < lines.length) {
      // blank line within list = end of list
      break
    } else if (items.length > 0 && trimmed !== '' && !trimmed.startsWith('-') && !trimmed.startsWith('*') && !/^\d+\.\s/.test(trimmed)) {
      // continuation of previous list item
      items[items.length - 1].push(trimmed)
      i++
    } else {
      break
    }
  }
  return { items: items.map(item => [item.join(' ')]), endIdx: i }
}

export default function Markdown({ content, className }: { content: string; className?: string }) {
  const lines = content.split('\n')
  const elements: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // blank line
    if (trimmed === '') {
      i++
      continue
    }

    // code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      i++ // skip closing ```
      elements.push(
        <pre key={key++} className="rounded-lg px-4 py-3 text-sm overflow-x-auto bg-gray-100 dark:bg-gray-700/50 mb-3 last:mb-0">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      )
      continue
    }

    // heading ####
    if (/^#{1,4}\s/.test(trimmed)) {
      const level = trimmed.match(/^#+/)![0].length as 1 | 2 | 3 | 4
      const text = trimmed.replace(/^#+\s*/, '')
      const Tag = level === 1 ? 'h2' : level === 2 ? 'h3' : level === 3 ? 'h4' : 'h5'
      const sizes: Record<number, string> = { 1: '1.1rem', 2: '1rem', 3: '0.95rem', 4: '0.9rem' }
      elements.push(
        <Tag key={key++} className="font-semibold mt-4 mb-2 first:mt-0" style={{ fontSize: sizes[level], color: 'var(--color-text)' }}>
          {parseInline(text)}
        </Tag>,
      )
      i++
      continue
    }

    // list
    if (isListItem(trimmed)) {
      const { items, endIdx } = parseListLines(lines, i)
      elements.push(
        <ul key={key++} className="list-disc pl-5 mb-3 last:mb-0 space-y-1">
          {items.map((item, idx) => (
            <li key={idx} className="text-sm leading-relaxed" style={{ color: 'var(--color-text)' }}>
              {parseInline(item[0])}
            </li>
          ))}
        </ul>,
      )
      i = endIdx
      continue
    }

    // regular paragraph
    const paraLines: string[] = [trimmed]
    i++
    while (i < lines.length) {
      const nextTrimmed = lines[i].trim()
      if (nextTrimmed === '' || nextTrimmed.startsWith('#') || isListItem(nextTrimmed) || nextTrimmed.startsWith('```')) break
      paraLines.push(nextTrimmed)
      i++
    }
    elements.push(
      <p key={key++} className="text-sm leading-relaxed mb-3 last:mb-0" style={{ color: 'var(--color-text)' }}>
        {parseInline(paraLines.join('\n'))}
      </p>,
    )
  }

  return <div className={cn('space-y-0', className)}>{elements}</div>
}
