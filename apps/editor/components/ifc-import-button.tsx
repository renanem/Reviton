'use client'

import { applySceneGraphToEditor, type SceneGraph } from '@pascal-app/editor'
import { convertIfcToPascal } from '@pascal-app/ifc-converter'
import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/store/use-auth'
import { Tooltip, TooltipContent, TooltipTrigger } from './toolbar-tooltip'

const TOOLBAR_BTN =
  'flex w-8 items-center justify-center text-muted-foreground/80 transition-colors hover:bg-white/8 hover:text-foreground/90'

type ImportStatus =
  | { kind: 'idle' }
  | { kind: 'working'; message: string; progress: number }
  | { kind: 'error'; message: string }

export function IfcImportButton() {
  const isAdmin = useAuth((state) => state.isAdmin())
  const inputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<ImportStatus>({ kind: 'idle' })

  const isWorking = status.kind === 'working'
  const disabled = !isAdmin || isWorking

  const importIfc = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.ifc')) {
      setStatus({ kind: 'error', message: 'Choose an .ifc file.' })
      return
    }

    const confirmed = window.confirm(
      `Import "${file.name}" and replace the current scene with the IFC levels and elements?`,
    )
    if (!confirmed) return

    setStatus({ kind: 'working', message: 'Reading IFC...', progress: 0 })

    try {
      const data = new Uint8Array(await file.arrayBuffer())
      const graph = await convertIfcToPascal(data, (message, progress) => {
        setStatus({ kind: 'working', message, progress })
      })
      applySceneGraphToEditor(graph as SceneGraph)
      setStatus({ kind: 'idle' })
    } catch (error) {
      setStatus({
        kind: 'error',
        message: error instanceof Error ? error.message : 'IFC import failed.',
      })
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const label = !isAdmin
    ? 'Admin only: import IFC'
    : isWorking
      ? `${status.message} ${status.progress}%`
      : 'Import IFC'

  return (
    <div className="relative">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            aria-label={label}
            className={cn(
              TOOLBAR_BTN,
              isWorking && 'bg-white/10 text-foreground/90',
              disabled && !isWorking && 'cursor-not-allowed opacity-45 hover:bg-transparent',
            )}
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            type="button"
          >
            <Upload className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
      <input
        accept=".ifc"
        className="hidden"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void importIfc(file)
        }}
        ref={inputRef}
        type="file"
      />
      {status.kind === 'error' && (
        <div className="absolute top-10 right-0 z-50 w-72 rounded-lg border border-destructive/50 bg-background p-3 text-destructive text-xs shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <span>{status.message}</span>
            <button
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setStatus({ kind: 'idle' })}
              type="button"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
