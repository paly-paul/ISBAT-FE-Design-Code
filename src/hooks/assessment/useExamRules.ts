import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  SaveExamRuleRequest,
  createExamRule,
  deleteExamRule,
  getExamRuleById,
  getExamRules,
  getExamRulesDropdown,
  updateExamRule
} from '@/lib/api/assessment/examRule'

export const EXAM_RULES_KEY = ['exam-rules']
export const EXAM_RULES_DROPDOWN_KEY = ['exam-rules', 'dropdown']

export function useExamRules(
  page: number,
  pageSize: number,
  search: string = '',
  enabled: boolean = true,
  sectionType?: number,
  status?: number,
) {
  return useQuery({
    queryKey: [...EXAM_RULES_KEY, page, pageSize, search, sectionType, status],
    queryFn: () => getExamRules(page, pageSize, search, sectionType, status),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useExamRulesDropdown(enabled: boolean = true) {
  return useQuery({
    queryKey: EXAM_RULES_DROPDOWN_KEY,
    queryFn: getExamRulesDropdown,
    enabled,
  })
}

export function useExamRule(guid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...EXAM_RULES_KEY, guid],
    queryFn: () => getExamRuleById(guid as string),
    enabled: enabled && !!guid,
  })
}

export function useCreateExamRule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SaveExamRuleRequest) => createExamRule(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: EXAM_RULES_KEY })
      queryClient.invalidateQueries({ queryKey: EXAM_RULES_DROPDOWN_KEY })
    },
  })
}

export function useUpdateExamRule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: SaveExamRuleRequest }) => updateExamRule(guid, input),
    onSuccess: (_data, { guid }) => {
      queryClient.invalidateQueries({ queryKey: EXAM_RULES_KEY })
      queryClient.invalidateQueries({ queryKey: EXAM_RULES_DROPDOWN_KEY })
      queryClient.invalidateQueries({ queryKey: [...EXAM_RULES_KEY, guid] })
    },
  })
}

export function useDeleteExamRule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (guid: string) => deleteExamRule(guid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: EXAM_RULES_KEY })
      queryClient.invalidateQueries({ queryKey: EXAM_RULES_DROPDOWN_KEY })
    },
  })
}
