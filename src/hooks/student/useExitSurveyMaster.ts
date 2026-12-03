import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addExitSurveyQuestion,
  copyPreviousExitSurvey,
  deleteExitSurveyQuestion,
  getCurrentExitSurvey,
  saveExitSurvey,
  updateExitSurveyQuestion,
  ExitSurvey,
  ExitSurveyQuestionInput,
  SaveExitSurveyInput,
} from '@/lib/api/student/exitSurveyMaster'

export const EXIT_SURVEY_KEY = ['exit-survey-master'] as const

// staleTime 0 — hasStudentAnswers changes as students submit from the portal.
export function useCurrentExitSurvey() {
  return useQuery({
    queryKey: EXIT_SURVEY_KEY,
    queryFn: getCurrentExitSurvey,
    staleTime: 0,
  })
}

export function useSaveExitSurvey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SaveExitSurveyInput) => saveExitSurvey(input),
    onSuccess: saved => {
      queryClient.setQueryData<ExitSurvey | null>(EXIT_SURVEY_KEY, prev => {
        if (!saved) return prev ?? null
        const keepPrev = Boolean(prev?.questions?.length) && (!saved.questions || saved.questions.length === 0)
        const questions = keepPrev ? prev!.questions : (saved.questions ?? [])
        return {
          ...saved,
          hasQuestions: saved.hasQuestions || questions.length > 0,
          questions,
        }
      })
      queryClient.invalidateQueries({ queryKey: EXIT_SURVEY_KEY })
    },
  })
}

export function useCopyPreviousExitSurvey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (exitSurveyGuid: string) => copyPreviousExitSurvey(exitSurveyGuid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: EXIT_SURVEY_KEY }),
  })
}

export function useAddExitSurveyQuestion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ exitSurveyGuid, input }: { exitSurveyGuid: string; input: ExitSurveyQuestionInput }) =>
      addExitSurveyQuestion(exitSurveyGuid, input),
    onSuccess: created => {
      queryClient.setQueryData<ExitSurvey | null>(EXIT_SURVEY_KEY, prev => {
        if (!prev) return prev
        const questions = [...prev.questions, created].sort((a, b) => a.questionType - b.questionType)
        return { ...prev, hasQuestions: true, questions }
      })
      queryClient.invalidateQueries({ queryKey: EXIT_SURVEY_KEY })
    },
  })
}

export function useUpdateExitSurveyQuestion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ questionGuid, input }: { questionGuid: string; input: ExitSurveyQuestionInput }) =>
      updateExitSurveyQuestion(questionGuid, input),
    onSuccess: updated => {
      queryClient.setQueryData<ExitSurvey | null>(EXIT_SURVEY_KEY, prev => {
        if (!prev) return prev
        const questions = prev.questions
          .map(q => (q.questionGuid === updated.questionGuid ? updated : q))
          .sort((a, b) => a.questionType - b.questionType)
        return { ...prev, questions }
      })
      queryClient.invalidateQueries({ queryKey: EXIT_SURVEY_KEY })
    },
  })
}

export function useDeleteExitSurveyQuestion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (questionGuid: string) => deleteExitSurveyQuestion(questionGuid),
    onSuccess: (_res, questionGuid) => {
      queryClient.setQueryData<ExitSurvey | null>(EXIT_SURVEY_KEY, prev => {
        if (!prev) return prev
        const questions = prev.questions.filter(q => q.questionGuid !== questionGuid)
        return { ...prev, hasQuestions: questions.length > 0, questions }
      })
      queryClient.invalidateQueries({ queryKey: EXIT_SURVEY_KEY })
    },
  })
}

export {
  EXIT_SURVEY_QUESTION_TYPES,
  formatQuestionTypeCode,
  getQuestionTypeMeta,
  getSectionTitle,
} from '@/lib/api/student/exitSurveyMaster'
export type {
  ExitSurvey,
  ExitSurveyQuestion,
  ExitSurveyQuestionInput,
  ExitSurveyQuestionTypeOption,
  SaveExitSurveyInput,
} from '@/lib/api/student/exitSurveyMaster'
