'use client'

import type { User } from '@supabase/supabase-js'
import { create } from 'zustand'
import { getSupabaseClient } from '@/lib/supabase'
import type { UserProfile } from '@/lib/supabase-types'
import { usePermissions } from './use-permissions'

const MOCK_AUTH_ENABLED = process.env.NEXT_PUBLIC_AUTH_MODE === 'mock'
const MOCK_AUTH_COOKIE = 'pascal_mock_user'

type MockRole = UserProfile['role']

const MOCK_USERS: Record<string, { password: string; profile: UserProfile }> = {
  admin: {
    password: 'admin',
    profile: mockProfile('mock-admin', 'Admin Local', 'admin'),
  },
  editor: {
    password: 'editor',
    profile: mockProfile('mock-editor', 'Editor Local', 'editor'),
  },
  viewer: {
    password: 'viewer',
    profile: mockProfile('mock-viewer', 'Viewer Local', 'viewer'),
  },
}

interface AuthState {
  user: User | null
  profile: UserProfile | null
  loading: boolean
  /** Call once from a client boundary (e.g. ClientBootstrap). */
  init: () => Promise<void>
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  isAdmin: () => boolean
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  profile: null,
  loading: true,

  init: async () => {
    if (MOCK_AUTH_ENABLED) {
      const profile = getMockProfileFromCookie()
      set({
        user: profile ? mockUser(profile) : null,
        profile,
        loading: false,
      })
      return
    }

    const sb = getSupabaseClient()

    // Restore existing session
    const {
      data: { session },
    } = await sb.auth.getSession()
    if (session?.user) {
      const profile = await fetchProfile(session.user.id)
      set({ user: session.user, profile, loading: false })
    } else {
      set({ loading: false })
    }

    // Listen for auth state changes
    sb.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const profile = await fetchProfile(session.user.id)
        set({ user: session.user, profile })
      } else {
        set({ user: null, profile: null })
      }
    })
  },

  signIn: async (email, password) => {
    if (MOCK_AUTH_ENABLED) {
      const key = email.trim().toLowerCase()
      const mock = MOCK_USERS[key]
      if (!mock || mock.password !== password) {
        return {
          error: 'Invalid mock credentials. Use admin/admin, editor/editor, or viewer/viewer.',
        }
      }
      document.cookie = `${MOCK_AUTH_COOKIE}=${key}; path=/; max-age=604800; SameSite=Lax`
      set({ user: mockUser(mock.profile), profile: mock.profile, loading: false })
      await usePermissions.getState().loadForGroups([mock.profile.role])
      return { error: null }
    }

    const sb = getSupabaseClient()
    const { error } = await sb.auth.signInWithPassword({ email, password })
    return { error: error?.message ?? null }
  },

  signOut: async () => {
    if (MOCK_AUTH_ENABLED) {
      document.cookie = `${MOCK_AUTH_COOKIE}=; path=/; max-age=0; SameSite=Lax`
      set({ user: null, profile: null })
      usePermissions.getState().clear()
      return
    }

    const sb = getSupabaseClient()
    await sb.auth.signOut()
    set({ user: null, profile: null })
  },

  isAdmin: () => get().profile?.role === 'admin',
}))

async function fetchProfile(userId: string): Promise<UserProfile | null> {
  const sb = getSupabaseClient()
  const { data } = await sb.from('user_profiles').select('*').eq('id', userId).single()
  return data ?? null
}

function mockProfile(id: string, displayName: string, role: MockRole): UserProfile {
  const now = new Date().toISOString()
  return {
    id,
    display_name: displayName,
    role,
    is_active: true,
    created_at: now,
    updated_at: now,
  }
}

function mockUser(profile: UserProfile): User {
  return {
    id: profile.id,
    app_metadata: {},
    user_metadata: {
      display_name: profile.display_name,
      role: profile.role,
    },
    aud: 'authenticated',
    created_at: profile.created_at,
    email: `${profile.role}@local.dev`,
  } as User
}

function getMockProfileFromCookie(): UserProfile | null {
  if (typeof document === 'undefined') return null
  const value = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${MOCK_AUTH_COOKIE}=`))
    ?.split('=')[1]
  return value ? (MOCK_USERS[decodeURIComponent(value)]?.profile ?? null) : null
}
