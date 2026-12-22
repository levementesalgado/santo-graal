import { useQuery } from '@tanstack/react-query'
import {
  fetchAllConabData,
  fetchAvailableStates,
  fetchAvailableYears,
  fetchDataByState,
  fetchFilteredData,
  loadConabSnapshot,
} from '@/api/snapshot'
import type { ConabFilters, ConabRecord, ConabSnapshot } from '@/types'

export const QUERY_KEYS = {
  snapshot: ['conab', 'snapshot'] as const,
  allData: ['conab', 'all'] as const,
  filtered: (filters: ConabFilters) => ['conab', 'filtered', filters] as const,
  byState: (state: string) => ['conab', 'state', state] as const,
  years: ['conab', 'years'] as const,
  states: ['conab', 'states'] as const,
}

export const useConabSnapshot = () =>
  useQuery<ConabSnapshot>({
    queryKey: QUERY_KEYS.snapshot,
    queryFn: loadConabSnapshot,
    staleTime: 1000 * 60 * 30,
  })

export const useAllConabData = () =>
  useQuery<ConabRecord[]>({
    queryKey: QUERY_KEYS.allData,
    queryFn: fetchAllConabData,
    staleTime: 1000 * 60 * 30,
  })

export const useFilteredConabData = (filters: ConabFilters) =>
  useQuery<ConabRecord[]>({
    queryKey: QUERY_KEYS.filtered(filters),
    queryFn: () => fetchFilteredData(filters),
    staleTime: 1000 * 60 * 30,
  })

export const useStateConabData = (state: string) =>
  useQuery<ConabRecord[]>({
    queryKey: QUERY_KEYS.byState(state),
    queryFn: () => fetchDataByState(state),
    enabled: !!state,
    staleTime: 1000 * 60 * 30,
  })

export const useAvailableYears = () =>
  useQuery<number[]>({
    queryKey: QUERY_KEYS.years,
    queryFn: fetchAvailableYears,
    staleTime: 1000 * 60 * 30,
  })

export const useAvailableStates = () =>
  useQuery<string[]>({
    queryKey: QUERY_KEYS.states,
    queryFn: fetchAvailableStates,
    staleTime: 1000 * 60 * 30,
  })
