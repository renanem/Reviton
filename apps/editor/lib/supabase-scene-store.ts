import { createHash } from 'node:crypto'
import type { SceneGraph } from '@pascal-app/core/clone-scene-graph'
import { generateSlug, isValidSlug, sanitizeSlug } from '@pascal-app/mcp/storage'
import {
  type ProjectCreateOptions,
  type ProjectStatus,
  type SceneEvent,
  type SceneEventAppendOptions,
  type SceneEventListOptions,
  SceneInvalidError,
  type SceneListOptions,
  type SceneMeta,
  type SceneMutateOptions,
  SceneNotFoundError,
  type SceneSaveOptions,
  type SceneStore,
  SceneTooLargeError,
  SceneVersionConflictError,
  type SceneWithGraph,
} from '@pascal-app/mcp/storage/types'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const DEFAULT_MAX_SCENE_BYTES = 10 * 1024 * 1024
const DEFAULT_LIST_LIMIT = 100

type SceneRow = {
  id: string
  name: string
  project_id: string | null
  owner_id: string | null
  thumbnail_url: string | null
  version: number
  created_at: string
  updated_at: string
  size_bytes: number
  node_count: number
  graph_json: SceneGraph
}

type SceneEventRow = {
  event_id: number
  scene_id: string
  version: number
  kind: string
  created_at: string
  graph_json: SceneGraph
}

type ProjectRow = {
  id: string
  name: string
  owner_id: string | null
  thumbnail_url: string | null
  created_at: string
  updated_at: string
}

export class SupabaseSceneStore implements SceneStore {
  readonly backend = 'supabase' as const

  private readonly client: SupabaseClient
  private readonly maxSceneBytes: number

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const url = env.NEXT_PUBLIC_SUPABASE_URL
    const key = env.SUPABASE_SERVICE_ROLE_KEY ?? env.PASCAL_SUPABASE_SERVICE_ROLE_KEY
    if (!url) throw new SceneInvalidError('NEXT_PUBLIC_SUPABASE_URL is required')
    if (!key) {
      throw new SceneInvalidError(
        'SUPABASE_SERVICE_ROLE_KEY is required when PASCAL_SCENE_STORE=supabase',
      )
    }
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const rawMax = env.PASCAL_MAX_SCENE_BYTES
    this.maxSceneBytes = rawMax ? Number.parseInt(rawMax, 10) : DEFAULT_MAX_SCENE_BYTES
  }

  async createProject(opts: ProjectCreateOptions): Promise<ProjectStatus> {
    assertValidName(opts.name)
    const id = opts.id ? sanitizeSlug(opts.id) : await this.generateUniqueId('projects')
    if (!isValidSlug(id)) throw new SceneInvalidError(`Invalid project id: "${id}"`)
    const { data, error } = await this.client
      .from('projects')
      .insert({
        id,
        name: opts.name,
        owner_id: opts.ownerId ?? null,
        is_private: opts.isPrivate ?? false,
      })
      .select('*')
      .single()
    if (error) throw new SceneInvalidError(error.message)
    return projectRowToStatus(data as ProjectRow)
  }

  async getProjectStatus(id: string): Promise<ProjectStatus | null> {
    const safeId = sanitizeSlug(id)
    const scene = await this.load(safeId)
    if (scene) return sceneToProjectStatus(scene)
    const { data, error } = await this.client
      .from('projects')
      .select('*')
      .eq('id', safeId)
      .maybeSingle()
    if (error) throw new SceneInvalidError(error.message)
    return data ? projectRowToStatus(data as ProjectRow) : null
  }

  async save(opts: SceneSaveOptions): Promise<SceneMeta> {
    assertValidName(opts.name)
    if (!opts.graph || typeof opts.graph !== 'object') {
      throw new SceneInvalidError('graph is required')
    }

    const id = opts.id ? sanitizeSlug(opts.id) : await this.generateUniqueId('scenes')
    if (!isValidSlug(id)) throw new SceneInvalidError(`Invalid scene id: "${id}"`)

    const existing = await this.getSceneRow(id)
    if (existing && opts.id !== undefined && opts.expectedVersion === undefined) {
      throw new SceneInvalidError(
        `Scene with id "${id}" already exists. Provide expectedVersion to overwrite.`,
      )
    }
    if (opts.expectedVersion !== undefined) {
      const currentVersion = existing?.version ?? 0
      if (currentVersion !== opts.expectedVersion) {
        throw new SceneVersionConflictError(
          `Scene "${id}" version mismatch: expected ${opts.expectedVersion}, got ${currentVersion}`,
        )
      }
    }

    const graphJson = JSON.stringify(opts.graph)
    const sizeBytes = Buffer.byteLength(graphJson, 'utf8')
    if (sizeBytes > this.maxSceneBytes) {
      throw new SceneTooLargeError(
        `Scene "${id}" is ${sizeBytes} bytes, exceeds cap of ${this.maxSceneBytes} bytes`,
      )
    }

    const version = (existing?.version ?? 0) + 1
    const nodeCount = Object.keys(opts.graph.nodes ?? {}).length
    const projectId = opts.projectId ?? existing?.project_id ?? null
    const ownerId = opts.ownerId ?? existing?.owner_id ?? null
    const thumbnailUrl =
      opts.thumbnailUrl === undefined ? (existing?.thumbnail_url ?? null) : opts.thumbnailUrl

    const payload = {
      id,
      name: opts.name,
      project_id: projectId,
      owner_id: ownerId,
      thumbnail_url: thumbnailUrl,
      version,
      size_bytes: sizeBytes,
      node_count: nodeCount,
      graph_json: opts.graph,
    }

    const { data, error } = await this.client
      .from('scenes')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single()
    if (error) throw new SceneInvalidError(error.message)

    const revision = await this.client.from('scene_revisions').insert({
      scene_id: id,
      version,
      graph_json: opts.graph,
      author_kind: 'user',
      author_id: ownerId,
    })
    if (revision.error) throw new SceneInvalidError(revision.error.message)

    const row = data as SceneRow
    await this.appendSceneEvent({ sceneId: id, version, kind: 'save', graph: opts.graph })
    return rowToMeta(row)
  }

  async load(id: string): Promise<SceneWithGraph | null> {
    const row = await this.getSceneRow(sanitizeSlug(id))
    if (!row) return null
    return { ...rowToMeta(row), graph: row.graph_json }
  }

  async list(opts: SceneListOptions = {}): Promise<SceneMeta[]> {
    let query = this.client.from('scenes').select('*').order('updated_at', { ascending: false })
    if (opts.projectId !== undefined) query = query.eq('project_id', opts.projectId)
    if (opts.ownerId !== undefined) query = query.eq('owner_id', opts.ownerId)
    query = query.limit(opts.limit ?? DEFAULT_LIST_LIMIT)
    const { data, error } = await query
    if (error) throw new SceneInvalidError(error.message)
    return ((data ?? []) as SceneRow[]).map(rowToMeta)
  }

  async delete(id: string, opts: SceneMutateOptions = {}): Promise<boolean> {
    const safeId = sanitizeSlug(id)
    const existing = await this.getSceneRow(safeId)
    if (!existing) return false
    if (opts.expectedVersion !== undefined && existing.version !== opts.expectedVersion) {
      throw new SceneVersionConflictError(
        `Scene "${safeId}" version mismatch: expected ${opts.expectedVersion}, got ${existing.version}`,
      )
    }
    const { error } = await this.client.from('scenes').delete().eq('id', safeId)
    if (error) throw new SceneInvalidError(error.message)
    return true
  }

  async rename(id: string, newName: string, opts: SceneMutateOptions = {}): Promise<SceneMeta> {
    assertValidName(newName)
    const safeId = sanitizeSlug(id)
    const existing = await this.getSceneRow(safeId)
    if (!existing) throw new SceneNotFoundError(`Scene "${safeId}" not found`)
    if (opts.expectedVersion !== undefined && existing.version !== opts.expectedVersion) {
      throw new SceneVersionConflictError(
        `Scene "${safeId}" version mismatch: expected ${opts.expectedVersion}, got ${existing.version}`,
      )
    }
    const nextVersion = existing.version + 1
    const { data, error } = await this.client
      .from('scenes')
      .update({ name: newName, version: nextVersion })
      .eq('id', safeId)
      .select('*')
      .single()
    if (error) throw new SceneInvalidError(error.message)
    await this.client.from('scene_revisions').insert({
      scene_id: safeId,
      version: nextVersion,
      graph_json: existing.graph_json,
      author_kind: 'user',
      author_id: existing.owner_id,
    })
    return rowToMeta(data as SceneRow)
  }

  async appendSceneEvent(opts: SceneEventAppendOptions): Promise<SceneEvent> {
    const { data, error } = await this.client
      .from('scene_events')
      .insert({
        scene_id: sanitizeSlug(opts.sceneId),
        version: opts.version,
        kind: opts.kind,
        graph_json: opts.graph,
      })
      .select('*')
      .single()
    if (error) throw new SceneInvalidError(error.message)
    return rowToSceneEvent(data as SceneEventRow)
  }

  async listSceneEvents(sceneId: string, opts: SceneEventListOptions = {}): Promise<SceneEvent[]> {
    const { data, error } = await this.client
      .from('scene_events')
      .select('*')
      .eq('scene_id', sanitizeSlug(sceneId))
      .gt('event_id', opts.afterEventId ?? 0)
      .order('event_id', { ascending: true })
      .limit(opts.limit ?? 100)
    if (error) throw new SceneInvalidError(error.message)
    return ((data ?? []) as SceneEventRow[]).map(rowToSceneEvent)
  }

  private async getSceneRow(id: string): Promise<SceneRow | null> {
    const { data, error } = await this.client.from('scenes').select('*').eq('id', id).maybeSingle()
    if (error) throw new SceneInvalidError(error.message)
    return data ? (data as SceneRow) : null
  }

  private async generateUniqueId(table: 'projects' | 'scenes'): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const id = generateSlug()
      const { data, error } = await this.client.from(table).select('id').eq('id', id).maybeSingle()
      if (error) throw new SceneInvalidError(error.message)
      if (!data) return id
    }
    throw new SceneInvalidError('Failed to generate a unique scene id')
  }
}

function assertValidName(name: string): void {
  if (typeof name !== 'string' || name.trim().length < 1 || name.length > 200) {
    throw new SceneInvalidError('Scene name must be 1-200 characters')
  }
}

function rowToMeta(row: SceneRow): SceneMeta {
  const editorUrl = `/editor/${row.id}`
  return {
    id: row.id,
    name: row.name,
    projectId: row.project_id,
    ownerId: row.owner_id,
    thumbnailUrl: row.thumbnail_url,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sizeBytes: row.size_bytes,
    nodeCount: row.node_count,
    editorUrl,
    url: editorUrl,
    published: true,
    graphHash: hashGraph(row.graph_json),
  }
}

function rowToSceneEvent(row: SceneEventRow): SceneEvent {
  return {
    eventId: Number(row.event_id),
    sceneId: row.scene_id,
    version: Number(row.version),
    kind: row.kind,
    createdAt: row.created_at,
    graph: row.graph_json,
  }
}

function sceneToProjectStatus(scene: SceneWithGraph): ProjectStatus {
  return {
    id: scene.id,
    projectId: scene.projectId ?? scene.id,
    name: scene.name,
    editorUrl: scene.editorUrl ?? `/editor/${scene.id}`,
    url: scene.url ?? scene.editorUrl ?? `/editor/${scene.id}`,
    ownerId: scene.ownerId,
    thumbnailUrl: scene.thumbnailUrl,
    publishedVersion: scene.version,
    latestVersion: scene.version,
    draftVersion: null,
    browserVisibleVersion: scene.version,
    version: scene.version,
    isEmpty: scene.nodeCount === 0,
    sizeBytes: scene.sizeBytes,
    nodeCount: scene.nodeCount,
    graphHash: scene.graphHash ?? hashGraph(scene.graph),
    createdAt: scene.createdAt,
    updatedAt: scene.updatedAt,
  }
}

function projectRowToStatus(row: ProjectRow): ProjectStatus {
  const editorUrl = `/editor/${row.id}`
  return {
    id: row.id,
    projectId: row.id,
    name: row.name,
    editorUrl,
    url: editorUrl,
    ownerId: row.owner_id,
    thumbnailUrl: row.thumbnail_url,
    publishedVersion: null,
    latestVersion: null,
    draftVersion: null,
    browserVisibleVersion: null,
    version: 0,
    isEmpty: true,
    sizeBytes: 0,
    nodeCount: 0,
    graphHash: null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function hashGraph(graph: SceneGraph): string {
  return createHash('sha256').update(JSON.stringify(graph)).digest('hex')
}
