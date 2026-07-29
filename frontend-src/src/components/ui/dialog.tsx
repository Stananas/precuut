import { useEffect, useRef } from 'react'
import { cn } from '../../lib/utils'

export function Dialog({
  open,
  onClose,
  children,
  title,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  title?: string
}) {
  const overlayRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 dark:bg-black/60"
      onClick={e => { if (e.target === overlayRef.current) onClose() }}
    >
      <div
        className={cn(
          'relative w-full max-w-md rounded-xl border p-6 shadow-xl',
          'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700',
        )}
      >
        {title && <h3 className="text-lg font-semibold mb-4" style={{ color: 'var(--color-text)' }}>{title}</h3>}
        {children}
      </div>
    </div>
  )
}
