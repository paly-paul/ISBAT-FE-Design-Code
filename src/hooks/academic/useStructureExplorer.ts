import { keepPreviousData, useQuery } from '@tanstack/react-query'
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
// already-debounced search.

export function useStructurePrograms(search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'programs', search],
    queryFn: () => getStructurePrograms(search),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export function useStructureCourseUnits(page: number, pageSize: number, search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'course-units', page, pageSize, search],
    queryFn: () => getStructureCourseUnits(page, pageSize, search),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export function useStructureBatches(page: number, pageSize: number, search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'batches', page, pageSize, search],
    queryFn: () => getStructureBatches(page, pageSize, search),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export function useStructureLecturers(term: number, search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'lecturers', term, search],
    queryFn: () => getStructureLecturers(term, search),
    enabled,
    placeholderData: keepPreviousData,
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
