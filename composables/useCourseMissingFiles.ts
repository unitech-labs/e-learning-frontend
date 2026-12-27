import type { CourseMissingFiles, MissingFile, MissingFilesLesson } from '~/types/missing-files.type'
import { useMissingFilesApi } from '~/composables/api/useMissingFilesApi'

/**
 * Danh sách file cần upload lại của khoá đang mở trong trang admin, dùng chung giữa khung
 * trang khoá học (hộp thoại) và các trang con (bài học, tài nguyên, thông tin khoá).
 * Gọi refresh() sau khi upload lại để số liệu cập nhật.
 */
export function useCourseMissingFiles() {
  const report = useState<CourseMissingFiles | null>('admin.missingFiles.report', () => null)
  const loading = useState<boolean>('admin.missingFiles.loading', () => false)
  const { getCourseMissingFiles } = useMissingFilesApi()

  async function load(courseId: string, { force = false } = {}) {
    if (!courseId)
      return null
    if (!force && report.value?.course_id === courseId)
      return report.value
    loading.value = true
    try {
      report.value = await getCourseMissingFiles(courseId)
    }
    catch (error) {
      // Không chặn trang admin nếu API lỗi: chỉ không hiện cảnh báo.
      console.warn('Không tải được danh sách file cần upload lại', error)
      if (report.value?.course_id !== courseId)
        report.value = null
    }
    finally {
      loading.value = false
    }
    return report.value
  }

  function refresh() {
    return report.value ? load(report.value.course_id, { force: true }) : Promise.resolve(null)
  }

  function lessonEntry(lessonId: string): MissingFilesLesson | undefined {
    return report.value?.lessons.find(l => l.lesson_id === lessonId)
  }

  function courseFile(kind: MissingFile['kind']): MissingFile | undefined {
    return report.value?.course_files.find(f => f.kind === kind)
  }

  const missingAssetIds = computed(() => new Set((report.value?.assets ?? []).map(a => a.object_id)))

  return { report, loading, load, refresh, lessonEntry, courseFile, missingAssetIds }
}
