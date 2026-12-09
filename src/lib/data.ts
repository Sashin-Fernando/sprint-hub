import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Organisation, RecordMark } from './types'

/** Small cached loader for reference tables that rarely change. */
const cache = new Map<string, unknown>()

function useCached<T>(key: string, load: () => Promise<T>): { data: T | null; reload: () => Promise<void> } {
  const [data, setData] = useState<T | null>((cache.get(key) as T) ?? null)
  const reload = useCallback(async () => {
    const v = await load()
    cache.set(key, v)
    setData(v)
  }, [key, load])
  useEffect(() => {
    if (!cache.has(key)) void reload()
  }, [key, reload])
  return { data, reload }
}

const loadOrgs = async () => {
  const { data } = await supabase.from('organisations').select('*').order('name')
  return (data ?? []) as Organisation[]
}
const loadRecords = async () => {
  const { data } = await supabase.from('records').select('*')
  return (data ?? []) as RecordMark[]
}

export function useOrganisations() {
  const { data, reload } = useCached('orgs', loadOrgs)
  const orgs = data ?? []
  const byId = new Map(orgs.map((o) => [o.id, o]))
  return { orgs, byId, reload }
}

export function useRecords() {
  const { data, reload } = useCached('records', loadRecords)
  return { records: data ?? [], reload }
}

export function clearCache() {
  cache.clear()
}
