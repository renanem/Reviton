'use client'

import { type AnyNode, type AnyNodeId, useScene } from '@pascal-app/core'
import { SliderControl } from '@pascal-app/editor'
import { useMemo } from 'react'

type PathRunNode = {
  id: AnyNodeId
  parentId: string | null
  metadata?: unknown
  path?: Array<[number, number, number]>
}

type PositionedNode = {
  id: AnyNodeId
  parentId: string | null
  metadata?: unknown
  position?: [number, number, number]
}

type MepMetadata = {
  levelId?: string
  elevation?: number
  hosting?: string
  hostMode?: string
}

type MetadataRecord = Record<string, unknown> & {
  mep?: MepMetadata
}

type CustomFieldProps<N> = {
  node: N
  onUpdate: (patch: any) => void
}

function metadataFor(node: { metadata?: unknown }): MetadataRecord {
  const metadata = node.metadata
  return metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? (metadata as MetadataRecord)
    : {}
}

function mepPatch(node: { metadata?: unknown }, patch: MepMetadata): Partial<AnyNode> {
  const metadata = metadataFor(node)
  return {
    metadata: {
      ...metadata,
      mep: {
        ...(metadata.mep ?? {}),
        ...patch,
      },
    },
  } as Partial<AnyNode>
}

function currentLevelId(node: { parentId: string | null }): string {
  const nodes = useScene.getState().nodes
  let current: { parentId: string | null } | undefined = node
  while (current?.parentId) {
    const parent: AnyNode | undefined = nodes[current.parentId as AnyNodeId]
    if (parent?.type === 'level') return parent.id
    current = parent
  }
  return ''
}

function SelectRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly { label: string; value: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className="flex h-8 items-center gap-2 rounded-lg px-3 text-xs hover:bg-white/5">
      <span className="min-w-16 text-muted-foreground">{label}</span>
      <select
        className="min-w-0 flex-1 rounded-md border border-border/60 bg-background px-2 py-1 text-foreground outline-none"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function MepRunLevelField({
  node,
  onUpdate,
}: {
  node: PathRunNode | PositionedNode
  onUpdate: (patch: any) => void
}) {
  const nodes = useScene((s) => s.nodes)
  const levels = useMemo(
    () =>
      Object.values(nodes)
        .filter((n): n is Extract<AnyNode, { type: 'level' }> => n.type === 'level')
        .sort((a, b) => (a.level ?? 0) - (b.level ?? 0)),
    [nodes],
  )
  const mep = metadataFor(node).mep ?? {}
  const value = mep.levelId ?? currentLevelId(node)
  if (levels.length === 0) return null
  return (
    <SelectRow
      label="Level"
      onChange={(levelId) => {
        onUpdate({
          ...mepPatch(node, { levelId }),
          parentId: levelId,
        })
      }}
      options={levels.map((level) => ({
        label: level.name ?? `Level ${level.level ?? ''}`,
        value: level.id,
      }))}
      value={value}
    />
  )
}

export function MepRunHostingField({ node, onUpdate }: CustomFieldProps<{ metadata?: unknown }>) {
  const mep = metadataFor(node).mep ?? {}
  const value = mep.hosting ?? mep.hostMode ?? 'free'
  return (
    <SelectRow
      label="Hosting"
      onChange={(hosting) => onUpdate(mepPatch(node, { hosting, hostMode: hosting }))}
      options={[
        { label: 'Free', value: 'free' },
        { label: 'Host on Face', value: 'face' },
        { label: 'Wall', value: 'wall' },
        { label: 'Ceiling', value: 'ceiling' },
        { label: 'Floor', value: 'floor' },
      ]}
      value={value}
    />
  )
}

export function MepPathElevationField({
  node,
  onUpdate,
}: {
  node: PathRunNode
  onUpdate: (patch: any) => void
}) {
  if (!(Array.isArray(node.path) && node.path.length > 0)) return null
  const firstY = node.path[0]?.[1] ?? 0
  const mep = metadataFor(node).mep ?? {}
  const value = Math.round((mep.elevation ?? firstY) * 100) / 100
  return (
    <SliderControl
      label="Elevation"
      max={Math.max(value + 3, 6)}
      min={Math.min(value - 3, -3)}
      onChange={(next) => {
        const delta = next - firstY
        const path = node.path?.map(
          (point) => [point[0], point[1] + delta, point[2]] as [number, number, number],
        )
        onUpdate({
          ...mepPatch(node, { elevation: next }),
          path,
        })
      }}
      precision={2}
      step={0.01}
      unit="m"
      value={value}
    />
  )
}

export function MepPositionElevationField({
  node,
  onUpdate,
}: {
  node: PositionedNode
  onUpdate: (patch: any) => void
}) {
  if (!node.position) return null
  const mep = metadataFor(node).mep ?? {}
  const value = Math.round((mep.elevation ?? node.position[1]) * 100) / 100
  return (
    <SliderControl
      label="Elevation"
      max={Math.max(value + 3, 6)}
      min={Math.min(value - 3, -3)}
      onChange={(next) =>
        onUpdate({
          ...mepPatch(node, { elevation: next }),
          position: [node.position![0], next, node.position![2]],
        })
      }
      precision={2}
      step={0.01}
      unit="m"
      value={value}
    />
  )
}
