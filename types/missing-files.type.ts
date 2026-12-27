/**
 * File đã mất (kho lưu trữ cũ bị xoá) và cần giáo viên upload lại.
 * API: GET /courses/missing-files/ (tổng theo khoá) và GET /courses/{id}/missing-files/ (chi tiết).
 */
export type MissingFileKind
  = | 'course_thumbnail'
    | 'course_preview_video'
    | 'lesson_video'
    | 'lesson_thumbnail'
    | 'lesson_material'
    | 'course_asset'
    | 'session_video'

export interface MissingFile {
  kind: MissingFileKind
  /** id của tài liệu / tài nguyên / video buổi học; null với video, ảnh của bài và khoá. */
  object_id: string | null
  /** Tên file gốc khi còn biết (tài liệu, tài nguyên, video buổi học); '' nếu không. */
  name: string
  /** Đuôi file, chữ thường, không dấu chấm (vd. "docx"). */
  format: string
  size: number | null
  /** Giây, với video. */
  duration: number | null
  file_type?: string
  asset_type?: string
  folder?: string
  classroom_id?: string
  classroom_title?: string
  session_topic?: string
  session_start?: string
}

export interface MissingFilesLesson {
  lesson_id: string
  lesson_title: string
  lesson_order: number
  chapter_id: string
  chapter_title: string
  chapter_order: number
  is_published: boolean
  files: MissingFile[]
}

export interface CourseMissingFiles {
  course_id: string
  total: number
  course_files: MissingFile[]
  lessons: MissingFilesLesson[]
  assets: MissingFile[]
  session_videos: MissingFile[]
}

export interface MissingFilesSummary {
  total: number
  /** course_id → số file đã mất; khoá không mất file nào thì không có mặt. */
  courses: Record<string, number>
}
