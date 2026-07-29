import { spawnSync } from 'child_process'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)

const ffprobePath = (): string => {
  try {
    return require('@ffprobe-installer/ffprobe').path
  } catch {
    return 'ffprobe'
  }
}

export function getMediaDuration(filePath: string): number | null {
  try {
    const result = spawnSync(ffprobePath(), [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      filePath,
    ], { timeout: 10000 })

    if (result.status !== 0) return null

    const data = JSON.parse(result.stdout.toString())
    return data.format?.duration ? Number(data.format.duration) : null
  } catch {
    return null
  }
}
