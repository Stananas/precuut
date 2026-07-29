import { useState, useEffect } from 'react'
import { Settings2, Sparkles, Brain } from 'lucide-react'
import type { AppSettings } from '../types'
import { api } from '../api'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Dialog } from './ui/dialog'

const PROVIDERS = [
  { value: 'ollama', label: 'Ollama' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'openai-compatible', label: 'LM Studio / OpenAI-compatible' },
]

const DEFAULT_MODELS: Record<string, string> = {
  ollama: 'llama3.2',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-haiku-20240307',
  'openai-compatible': '',
}

export default function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [provider, setProvider] = useState('ollama')
  const [model, setModel] = useState('')
  const [thinkingEnabled, setThinkingEnabled] = useState(false)
  const [thinkingBudget, setThinkingBudget] = useState(4096)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      api.getSettings().then(s => {
        setSettings(s)
        setProvider(s.provider)
        setModel(s.model)
        setThinkingEnabled(!!s.thinkingEnabled)
        setThinkingBudget(s.thinkingBudget ?? 4096)
      })
    }
  }, [open])

  const handleSave = async () => {
    setSaving(true)
    try {
      const updated = await api.updateSettings({ provider, model, thinkingEnabled, thinkingBudget })
      setSettings(updated)
      onClose()
    } catch { /* ignore */ }
    setSaving(false)
  }

  return (
    <Dialog open={open} onClose={onClose} title="Configuration IA">
      <div className="space-y-4">
        <div className="flex items-center gap-3 p-3 rounded-lg bg-purple-50 dark:bg-purple-900/20">
          <Sparkles size={20} className="text-purple-600 shrink-0" />
          <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            Ces réglages s'appliquent à toutes les conversations du projet.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>Provider</label>
          <select
            value={provider}
            onChange={e => { setProvider(e.target.value); setModel(model || DEFAULT_MODELS[e.target.value] || '') }}
            className="w-full rounded-lg px-3 py-2 text-sm border bg-white dark:bg-gray-900 dark:text-gray-100"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {PROVIDERS.map(p => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>Modèle</label>
          <Input
            value={model}
            onChange={e => setModel(e.target.value)}
            placeholder={DEFAULT_MODELS[provider] || 'nom du modèle (ex: llama3.2, gpt-4o-mini, gemma-3-12b)'}
            className="text-sm"
          />
        </div>

        <div className="border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
          <div className="flex items-center justify-between mb-3">
            <label className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--color-text-secondary)' }}>
              <Brain size={14} />
              Raisonnement visible (thinking)
            </label>
            <button
              onClick={() => setThinkingEnabled(!thinkingEnabled)}
              className={`relative w-9 h-5 rounded-full transition-colors ${thinkingEnabled ? 'bg-purple-600' : 'bg-gray-300 dark:bg-gray-600'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${thinkingEnabled ? 'translate-x-4' : ''}`} />
            </button>
          </div>
          {thinkingEnabled && (
            <div>
              <label className="block text-xs mb-1" style={{ color: 'var(--color-text-secondary)' }}>
                Budget de réflexion : {thinkingBudget} tokens
              </label>
              <input
                type="range"
                min={1024}
                max={32000}
                step={1024}
                value={thinkingBudget}
                onChange={e => setThinkingBudget(Number(e.target.value))}
                className="w-full accent-purple-600"
              />
              <div className="flex justify-between text-[10px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                <span>1K</span>
                <span>32K</span>
              </div>
            </div>
          )}
        </div>

        {provider === 'openai' && (
          <p className="text-[10px] text-amber-600 dark:text-amber-400">
            Définissez la variable d'environnement <code className="bg-amber-100 dark:bg-amber-900/40 px-1 rounded">OPENAI_API_KEY</code>.
          </p>
        )}
        {provider === 'anthropic' && (
          <p className="text-[10px] text-amber-600 dark:text-amber-400">
            Définissez la variable d'environnement <code className="bg-amber-100 dark:bg-amber-900/40 px-1 rounded">ANTHROPIC_API_KEY</code>.
          </p>
        )}
        {provider === 'openai-compatible' && (
          <p className="text-[10px] text-amber-600 dark:text-amber-400">
            Définissez la variable d'environnement <code className="bg-amber-100 dark:bg-amber-900/40 px-1 rounded">OPENAI_COMPATIBLE_HOST</code> (défaut: http://localhost:1234/v1).
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Sauvegarde…' : 'Sauvegarder'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
