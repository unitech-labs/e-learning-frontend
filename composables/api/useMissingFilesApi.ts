import type { CourseMissingFiles, MissingFilesSummary } from '~/types/missing-files.type'
import { useApiClient } from '~/api/apiClient'

export function useMissingFilesApi() {
  const apiClient = useApiClient()

  return {
    /** Số file cần upload lại của từng khoá người dùng quản lý. */
    getMissingFilesSummary: () =>
      apiClient.get<MissingFilesSummary>('/courses/missing-files/'),

    /** Chi tiết file cần upload lại của một khoá. */
    getCourseMissingFiles: (courseId: string) =>
      apiClient.get<CourseMissingFiles>(`/courses/${courseId}/missing-files/`),
  }
}
