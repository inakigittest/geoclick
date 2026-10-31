/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `mock` (default) or `api`: see src/services/index.ts. */
  readonly VITE_DATOS?: 'mock' | 'api'
  readonly VITE_SUPABASE_URL?: string
  /** The publishable (anon) key: public by design; RLS protects the data. */
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
