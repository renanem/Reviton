'use client'

import type { AssetInput } from '@pascal-app/core'
import { triggerSFX, useEditor, useViewer } from '@pascal-app/editor'
import { Box, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { cn } from '@/lib/utils'

type LocalFamily = {
  id: string
  name: string
  fileName: string
  relativePath: string
  fileToken: string
  extension: 'glb' | 'rvt'
  sizeBytes: number
  canPlace: boolean
}

type FamiliesResponse = {
  root: string
  families: LocalFamily[]
  error?: string
}

export function MepFamiliesPanel() {
  const selectedItem = useEditor((state) => state.selectedItem)
  const [families, setFamilies] = useState<LocalFamily[]>([])
  const [root, setRoot] = useState('')
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function loadFamilies() {
      setLoading(true)
      setError(null)
      try {
        const response = await fetch('/api/local-mep-families', { cache: 'no-store' })
        const payload = (await response.json()) as FamiliesResponse
        if (cancelled) return
        if (!response.ok) {
          setError(payload.error ?? `Could not load families (${response.status})`)
          setFamilies([])
          return
        }
        setRoot(payload.root)
        setFamilies(payload.families)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load families')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void loadFamilies()
    return () => {
      cancelled = true
    }
  }, [])

  const filteredFamilies = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return families
    return families.filter((family) => family.name.toLowerCase().includes(normalized))
  }, [families, query])

  const placeFamily = (family: LocalFamily) => {
    if (!family.canPlace) return
    triggerSFX('sfx:menu-click')
    const asset: AssetInput = {
      id: family.id,
      category: 'bathroom',
      name: family.name,
      thumbnail: '/icons/dwv-pipes.webp',
      src: `/api/local-mep-families?file=${encodeURIComponent(family.fileToken)}`,
      dimensions: [0.5, 0.5, 0.5],
      offset: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      source: 'mine',
      tags: ['mep', 'hydraulic', 'plumbing', 'local-family'],
      functionTags: ['mep', 'plumbing'],
    }

    useViewer.getState().setSelection({ selectedIds: [], zoneId: null })
    useEditor.setState({
      phase: 'structure',
      structureLayer: 'elements',
      mode: 'build',
      tool: 'item',
      catalogCategory: 'bathroom',
      toolDefaults: {
        ...useEditor.getState().toolDefaults,
        item: {
          metadata: {
            isLocalMepFamily: true,
            mep: {
              system: 'Sanitary',
              hosting: 'free',
              hostMode: 'free',
              sourceFile: family.fileName,
            },
          },
        },
      },
      selectedItem: asset,
    })
  }

  return (
    <div className="flex flex-col gap-2 border-border/60 border-t pt-2">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <div className="font-medium text-muted-foreground text-xs">MEP Families</div>
          <div className="max-w-full truncate text-[10px] text-muted-foreground/70" title={root}>
            {root || 'Local folder'}
          </div>
        </div>
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
          {families.length}
        </span>
      </div>

      <label className="flex items-center gap-1.5 rounded-lg bg-muted px-2 py-1.5 text-xs">
        <Search className="size-3.5 text-muted-foreground" />
        <input
          className="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search GLB/RVT families"
          type="search"
          value={query}
        />
      </label>

      {loading ? (
        <div className="py-4 text-center text-muted-foreground text-xs">Loading families...</div>
      ) : error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-destructive text-xs">
          {error}
        </div>
      ) : filteredFamilies.length === 0 ? (
        <div className="py-4 text-center text-muted-foreground text-xs">No families found.</div>
      ) : (
        <div className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
          {filteredFamilies.map((family) => {
            const isSelected = selectedItem?.id === family.id
            return (
              <button
                className={cn(
                  'flex min-h-24 flex-col justify-between rounded-lg border border-border/60 bg-muted/35 p-2 text-left transition-colors',
                  family.canPlace ? 'hover:bg-muted' : 'cursor-not-allowed opacity-55',
                  isSelected && 'border-primary/70 bg-primary/10',
                )}
                disabled={!family.canPlace}
                key={family.id}
                onClick={() => placeFamily(family)}
                onMouseEnter={() => family.canPlace && triggerSFX('sfx:menu-hover')}
                title={family.fileName}
                type="button"
              >
                <div className="flex items-start gap-1.5">
                  <Box className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <span className="line-clamp-3 font-medium text-[11px] leading-tight">
                    {family.name}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                  <span
                    className={cn(
                      'rounded px-1 py-0.5 uppercase',
                      family.canPlace
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300',
                    )}
                  >
                    {family.extension}
                  </span>
                  <span className="text-muted-foreground/75">
                    {(family.sizeBytes / 1024).toFixed(1)} KB
                  </span>
                </div>
                {!family.canPlace && (
                  <span className="mt-1 text-[10px] text-muted-foreground/80">
                    RVT needs conversion
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
