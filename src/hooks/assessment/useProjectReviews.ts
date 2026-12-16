import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getProjectReviewUnits,
  getProjectReviewStudents,
  getProjectReviews,
  GetProjectReviewsParams,
  getProjectReviewByGuid,
  createProjectReview,
  updateProjectReview,
  deleteProjectReview
} from '@/lib/api/assessment/projectReviews'

export function useProjectReviewUnits() {
  return useQuery({
    queryKey: ['assessment', 'project-reviews', 'units'],
    queryFn: getProjectReviewUnits,
    retry: false,
  })
}

export function useProjectReviewStudents(unitGuid: string) {
  return useQuery({
    queryKey: ['assessment', 'project-reviews', 'students', unitGuid],
    queryFn: () => getProjectReviewStudents(unitGuid),
    enabled: !!unitGuid,
    retry: false,
  })
}

export function useProjectReviews(proposalGuid: string | null, params?: GetProjectReviewsParams) {
  const page = Math.max(1, params?.page ?? 1)
  const pageSize = Math.max(1, params?.pageSize ?? 10)
  const search = params?.search?.trim() ?? ''

  return useQuery({
    queryKey: ['assessment', 'project-reviews', 'history', proposalGuid, page, pageSize, search],
    queryFn: () => getProjectReviews(proposalGuid!, { page, pageSize, search }),
    enabled: !!proposalGuid,
    placeholderData: (prev) => (prev && prev.proposalGuid === proposalGuid ? prev : undefined),
    retry: false,
  })
}

export function useProjectReviewByGuid(reviewGuid: string | null) {
  return useQuery({
    queryKey: ['assessment', 'project-reviews', reviewGuid],
    queryFn: () => getProjectReviewByGuid(reviewGuid!),
    enabled: !!reviewGuid,
    retry: false,
  })
}

export function useCreateProjectReview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ proposalGuid, req }: { proposalGuid: string, req: any }) => createProjectReview(proposalGuid, req),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['assessment', 'project-reviews', 'history', variables.proposalGuid] })
    }
  })
}

export function useUpdateProjectReview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ reviewGuid, req }: { reviewGuid: string, req: any }) => updateProjectReview(reviewGuid, req),
    onSuccess: (data, variables) => {
      // Invalidate the specific review and the proposal's history
      queryClient.invalidateQueries({ queryKey: ['assessment', 'project-reviews', variables.reviewGuid] })
      queryClient.invalidateQueries({ queryKey: ['assessment', 'project-reviews', 'history'] })
    }
  })
}

export function useDeleteProjectReview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteProjectReview,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessment', 'project-reviews', 'history'] })
    }
  })
}
