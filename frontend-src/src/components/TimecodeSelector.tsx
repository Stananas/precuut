import { useState } from 'react'
import { Clock, ArrowRight } from 'lucide-react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Dialog } from './ui/dialog'

function parseTimecode(str: string): number {
  const parts = str.split(':')
  if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1])
  if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2])
  return Number(str) || 0
}

export default function TimecodeSelector({
  onConfirm,
  onCancel,
}: {
  onConfirm: (inPoint: number, outPoint: number) => void
  onCancel: () => void
}) {
  const [inStr, setInStr] = useState('00:00')
  const [outStr, setOutStr] = useState('00:10')
  const [error, setError] = useState('')

  const handleConfirm = () => {
    const inPt = parseTimecode(inStr)
    const outPt = parseTimecode(outStr)
    if (outPt <= inPt) {
      setError('Le timecode de sortie doit être supérieur au timecode d\'entrée.')
      return
    }
    setError('')
    onConfirm(inPt, outPt)
  }

  return (
    <Dialog open onClose={onCancel} title="Lier le média au bloc">
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>Timecode In</label>
            <Input
              value={inStr}
              onChange={e => setInStr(e.target.value)}
              placeholder="00:00"
            />
          </div>
          <ArrowRight size={16} className="mt-6" style={{ color: 'var(--color-text-muted)' }} />
          <div className="flex-1">
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>Timecode Out</label>
            <Input
              value={outStr}
              onChange={e => setOutStr(e.target.value)}
              placeholder="00:10"
            />
          </div>
        </div>
        {error && (
          <div className="flex items-center gap-1.5 text-red-500 text-xs bg-red-50 dark:bg-red-900/30 rounded-lg px-3 py-2">
            <Clock size={12} />
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onCancel}>Annuler</Button>
          <Button onClick={handleConfirm}>Lier</Button>
        </div>
      </div>
    </Dialog>
  )
}
