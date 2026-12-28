import { useQuery, type Query } from '@tanstack/react-query'
import {
  getStructureBatch,
  getStructureBatches,
  getStructureCourseUnit,
  getStructureCourseUnits,
  getStructureLecturer,
  getStructureLecturers,
  getStructureProgram,
  getStructurePrograms,
} from '@/lib/api/academic/structureExplorer'

const KEY = ['structure-explorer']

// Lists only run for the lens on screen (enabled); the page passes an
// already-debounced search. A new search or term starts from "Loading…", so the
// last one's matches are never shown as the new one's; only paging within one
// search keeps the current rows on screen.
function keepWhilePaging<T>(search: string) {
  return (prev: T | undefined, prevQuery: Query<T, Error, T> | undefined) =>
    prevQuery?.queryKey.at(-1) === search ? prev : undefined
}

export function useStructurePrograms(search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'programs', search],
    queryFn: () => getStructurePrograms(search),
    enabled,
  })
}

export function useStructureCourseUnits(page: number, pageSize: number, search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'course-units', page, pageSize, search],
    queryFn: () => getStructureCourseUnits(page, pageSize, search),
    enabled,
    placeholderData: keepWhilePaging(search),
  })
}

export function useStructureBatches(page: number, pageSize: number, search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'batches', page, pageSize, search],
    queryFn: () => getStructureBatches(page, pageSize, search),
    enabled,
    placeholderData: keepWhilePaging(search),
  })
}

export function useStructureLecturers(term: number, search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'lecturers', term, search],
    queryFn: () => getStructureLecturers(term, search),
    enabled,
  })
}

export function useStructureProgram(guid: string | null) {
  return useQuery({
    queryKey: [...KEY, 'program', guid],
    queryFn: () => getStructureProgram(guid as string),
    enabled: !!guid,
  })
}

export function useStructureCourseUnit(guid: string | null) {
  return useQuery({
    queryKey: [...KEY, 'course-unit', guid],
    queryFn: () => getStructureCourseUnit(guid as string),
    enabled: !!guid,
  })
}

export function useStructureBatch(guid: string | null) {
  return useQuery({
    queryKey: [...KEY, 'batch', guid],
    queryFn: () => getStructureBatch(guid as string),
    enabled: !!guid,
  })
}

export function useStructureLecturer(guid: string | null, term: number) {
  return useQuery({
    queryKey: [...KEY, 'lecturer', guid, term],
    queryFn: () => getStructureLecturer(guid as string, term),
    enabled: !!guid,
  })
}
