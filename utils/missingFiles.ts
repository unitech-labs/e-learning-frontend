import type { MissingFile } from '~/types/missing-files.type'

/** 10835 → "10.6 KB" */
export function formatBytes(bytes?: number | null): string {
  if (!bytes)
    return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let size = bytes
  let i = 0
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024
    i++
  }
  return `${i === 0 ? size : size.toFixed(1)} ${units[i]}`
}

/** 754 → "12:34", 3725 → "1:02:05" */
export function formatDuration(seconds?: number | null): string {
  if (!seconds)
    return ''
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** Tên file giáo viên cần tìm lại, kèm đuôi: "Ngữ pháp, unità 1.docx". '' khi không còn tên gốc. */
export function missingFileName(file: MissingFile): string {
  if (!file.name)
    return ''
  const ext = file.format ? `.${file.format}` : ''
  return ext && file.name.toLowerCase().endsWith(ext) ? file.name : `${file.name}${ext}`
}

/** Phần chi tiết hiển thị sau tên: ["DOCX", "10.6 KB", "12:34"]. */
export function missingFileMeta(file: MissingFile): string[] {
  return [
    file.format ? file.format.toUpperCase() : '',
    formatBytes(file.size),
    formatDuration(file.duration),
  ].filter(Boolean)
}
