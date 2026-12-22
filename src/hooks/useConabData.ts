import { useEffect, useState } from 'preact/hooks'
import {
  fetchAllConabData,
  fetchAvailableStates,
  fetchAvailableYears,
  fetchDataByState,
  fetchFilteredData,
  loadConabSnapshot,
} from '@/api/snapshot'
import type { ConabFilters, ConabRecord, ConabSnapshot } from '@/types'

interface QueryState<T> { data: T | undefined; isLoading: boolean; isError: boolean; error: Error | null }

// Cache simples em memória: o snapshot é estático e compartilhado entre páginas.
const cache = new Map<string, Promise<unknown>>()
function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let promise = cache.get(key) as Promise<T> | undefined
  if (!promise) {
    promise = fn().catch(error => { cache.delete(key); throw error })
    cache.set(key, promise)
  }
  return promise
}
export function invalidateConabCache() { cache.clear() }

function useAsync<T>(key: string, fn: () => Promise<T>, enabled = true): QueryState<T> {
  const [state, setState] = useState<QueryState<T>>({ data: undefined, isLoading: enabled, isError: false, error: null })
  useEffect(() => {
    if (!enabled) { setState({ data: undefined, isLoading: false, isError: false, error: null }); return }
    let alive = true
    setState(prev => ({ ...prev, isLoading: true }))
    cached(key, fn).then(
      data => { if (alive) setState({ data, isLoading: false, isError: false, error: null }) },
      (error: Error) => { if (alive) setState({ data: undefined, isLoading: false, isError: true, error }) },
    )
    return () => { alive = false }
  }, [key, enabled])
  return state
}

export const useConabSnapshot = () => useAsync<ConabSnapshot>('snapshot', loadConabSnapshot)
export const useAllConabData = () => useAsync<ConabRecord[]>('all', fetchAllConabData)
export const useFilteredConabData = (filters: ConabFilters) =>
  useAsync<ConabRecord[]>(`filtered:${JSON.stringify(filters)}`, () => fetchFilteredData(filters))
export const useStateConabData = (state: string) =>
  useAsync<ConabRecord[]>(`state:${state}`, () => fetchDataByState(state), !!state)
export const useAvailableYears = () => useAsync<number[]>('years', fetchAvailableYears)
export const useAvailableStates = () => useAsync<string[]>('states', fetchAvailableStates)
