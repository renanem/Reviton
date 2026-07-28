import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { type NextRequest, NextResponse } from 'next/server'

const FAMILY_ROOT = process.env.LOCAL_MEP_FAMILY_DIR ?? 'C:\\Users\\Meyer\\Desktop\\saida\\glb'

const SUPPORTED_EXTENSIONS = new Set(['.glb', '.rvt'])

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

export async function GET(request: NextRequest) {
  const fileToken = request.nextUrl.searchParams.get('file')
  if (fileToken) return serveFamilyFile(decodeFileToken(fileToken))

  try {
    const families = await listFamilies(FAMILY_ROOT)
    return NextResponse.json({ root: FAMILY_ROOT, families })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not read local family folder' },
      { status: 500 },
    )
  }
}

async function listFamilies(root: string): Promise<LocalFamily[]> {
  const files = await walk(root)
  return files
    .map((absolutePath) => {
      const extension = path.extname(absolutePath).slice(1).toLowerCase()
      const relativePath = path.relative(root, absolutePath)
      const fileName = path.basename(absolutePath)
      return {
        absolutePath,
        extension,
        fileName,
        relativePath,
      }
    })
    .filter((file) => file.extension === 'glb' || file.extension === 'rvt')
    .sort((a, b) => a.fileName.localeCompare(b.fileName, 'pt-BR'))
    .map(async (file) => {
      const info = await stat(file.absolutePath)
      return {
        id: `local-mep:${file.relativePath.replaceAll(path.sep, '/')}`,
        name: cleanFamilyName(path.basename(file.fileName, path.extname(file.fileName))),
        fileName: file.fileName,
        relativePath: file.relativePath.replaceAll(path.sep, '/'),
        fileToken: encodeFileToken(file.relativePath.replaceAll(path.sep, '/')),
        extension: file.extension as 'glb' | 'rvt',
        sizeBytes: info.size,
        canPlace: file.extension === 'glb',
      }
    })
    .reduce<Promise<LocalFamily[]>>(async (accPromise, familyPromise) => {
      const acc = await accPromise
      acc.push(await familyPromise)
      return acc
    }, Promise.resolve([]))
}

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const absolutePath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await walk(absolutePath)))
      continue
    }
    if (entry.isFile() && SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      files.push(absolutePath)
    }
  }
  return files
}

async function serveFamilyFile(relativePath: string) {
  const root = path.resolve(FAMILY_ROOT)
  const absolutePath = path.resolve(root, relativePath)
  if (!(absolutePath === root || absolutePath.startsWith(`${root}${path.sep}`))) {
    return NextResponse.json({ error: 'Invalid family path' }, { status: 400 })
  }

  const extension = path.extname(absolutePath).toLowerCase()
  if (!SUPPORTED_EXTENSIONS.has(extension)) {
    return NextResponse.json({ error: 'Unsupported family file type' }, { status: 400 })
  }

  try {
    const data = await readFile(absolutePath)
    return new NextResponse(data, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': extension === '.glb' ? 'model/gltf-binary' : 'application/octet-stream',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Family file not found' }, { status: 404 })
  }
}

function cleanFamilyName(name: string): string {
  return name.replaceAll('_', ' ').replace(/\s+/g, ' ').trim()
}

function encodeFileToken(relativePath: string): string {
  return Buffer.from(relativePath, 'utf8').toString('base64url')
}

function decodeFileToken(token: string): string {
  try {
    return Buffer.from(token, 'base64url').toString('utf8')
  } catch {
    return token
  }
}
