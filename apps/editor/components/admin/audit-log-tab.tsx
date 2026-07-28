'use client'

import { useEffect, useState } from 'react'
import { getSupabaseClient } from '@/lib/supabase'
import type { AuditLogEntry } from '@/lib/supabase-types'

const PAGE_SIZE = 50

function formatValue(v: AuditLogEntry['old_value']): string {
  if (v === null || v === undefined || v === '') return 'vazio'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const sec = Math.round(diffMs / 1000)
  if (sec < 10) return 'agora mesmo'
  if (sec < 60) return `há ${sec}s`
  const min = Math.round(sec / 60)
  if (min < 60) return `há ${min}min`
  const hr = Math.round(min / 60)
  if (hr < 24) return `há ${hr}h`
  const day = Math.round(hr / 24)
  if (day < 7) return `há ${day}d`
  return new Date(iso).toLocaleDateString()
}

function humanizeKey(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function describe(e: AuditLogEntry): string {
  const who = e.user_name || 'Alguém'
  const what = e.node_label || `${e.node_kind} ${e.node_id.slice(0, 8)}`
  const field = e.field_label || (e.field_key ? humanizeKey(e.field_key) : null)

  if (e.action === 'create') return `${who} criou ${what}`
  if (e.action === 'delete') return `${who} excluiu ${what}`
  if (field) return `${who} alterou ${field} de ${what}`
  return `${who} atualizou ${what}`
}

const actionDot: Record<AuditLogEntry['action'], string> = {
  create: 'bg-green-400',
  update: 'bg-blue-400',
  delete: 'bg-red-400',
}

export function AuditLogTab() {
  const [entries, setEntries] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState({ sceneId: '', userId: '', action: '' })
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)

  const load = async (reset = true) => {
    setLoading(true)
    const sb = getSupabaseClient()
    let q = sb
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .range(reset ? 0 : page * PAGE_SIZE, (reset ? 0 : page) * PAGE_SIZE + PAGE_SIZE - 1)

    if (filter.sceneId) q = q.eq('scene_id', filter.sceneId)
    if (filter.userId) q = q.eq('user_id', filter.userId)
    if (filter.action) q = q.eq('action', filter.action as AuditLogEntry['action'])

    const { data } = await q
    const rows = data ?? []
    if (reset) {
      setEntries(rows)
      setPage(0)
    } else {
      setEntries((prev) => [...prev, ...rows])
    }
    setHasMore(rows.length === PAGE_SIZE)
    setLoading(false)
  }

  useEffect(() => { load(true) }, [filter])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <input
          className="rounded-lg border border-border/50 bg-accent/20 px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-foreground/20"
          onChange={(e) => setFilter((prev) => ({ ...prev, sceneId: e.target.value }))}
          placeholder="Scene ID"
          value={filter.sceneId}
        />
        <input
          className="rounded-lg border border-border/50 bg-accent/20 px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-foreground/20"
          onChange={(e) => setFilter((prev) => ({ ...prev, userId: e.target.value }))}
          placeholder="User ID"
          value={filter.userId}
        />
        <select
          className="rounded-lg border border-border/50 bg-accent/20 px-3 py-1.5 text-sm"
          onChange={(e) => setFilter((prev) => ({ ...prev, action: e.target.value }))}
          value={filter.action}
        >
          <option value="">Todas as ações</option>
          <option value="create">Criação</option>
          <option value="update">Alteração</option>
          <option value="delete">Exclusão</option>
        </select>
      </div>

      {loading && entries.length === 0 ? (
        <div className="py-8 text-center text-muted-foreground text-sm">Carregando…</div>
      ) : entries.length === 0 ? (
        <div className="py-8 text-center text-muted-foreground text-sm">Nenhum registro encontrado.</div>
      ) : (
        <ul className="flex flex-col">
          {entries.map((e) => (
            <li
              className="group flex items-start gap-3 border-border/40 border-b py-3 last:border-0"
              key={e.id}
            >
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${actionDot[e.action]}`} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="text-sm leading-snug">
                  {describe(e)}
                  {e.action === 'update' && (
                    <span className="text-muted-foreground">
                      {' '}
                      ({formatValue(e.old_value)} → {formatValue(e.new_value)})
                    </span>
                  )}
                </p>
                <p className="text-muted-foreground text-xs">{relativeTime(e.created_at)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {hasMore && (
        <button
          className="rounded-lg border border-border/60 px-4 py-2 text-sm text-muted-foreground hover:border-border hover:text-foreground"
          onClick={() => {
            setPage((p) => p + 1)
            load(false)
          }}
          type="button"
        >
          Carregar mais
        </button>
      )}
    </div>
  )
}
