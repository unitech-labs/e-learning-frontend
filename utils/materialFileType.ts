/**
 * Loại tài liệu bài học (giá trị lựa chọn của backend) suy từ MIME type / đuôi file.
 * Dùng khi upload tài liệu mới và khi thay file của tài liệu đã mất.
 */
export function getModelChoiceFromFile(file: File): string {
  const mimeType = file.type.toLowerCase()
  const fileExtension = file.name.split('.').pop()?.toLowerCase()

  // PDF
  if (mimeType === 'application/pdf' || fileExtension === 'pdf')
    return 'pdf'

  // Word Documents - check DOCX first (newer format)
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || fileExtension === 'docx')
    return 'docx'

  // Word Documents - DOC (older format)
  if (mimeType === 'application/msword' || fileExtension === 'doc')
    return 'doc'

  // PowerPoint - check PPTX first (newer format)
  if (mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' || fileExtension === 'pptx')
    return 'pptx'

  // PowerPoint - PPT (older format)
  if (mimeType === 'application/vnd.ms-powerpoint' || fileExtension === 'ppt')
    return 'ppt'

  // ZIP
  if (mimeType === 'application/zip' || mimeType === 'application/x-zip-compressed' || fileExtension === 'zip' || fileExtension === 'rar')
    return 'zip'

  // Images
  if (mimeType.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(fileExtension || ''))
    return 'image'

  // Videos
  if (mimeType.startsWith('video/') || ['mp4', 'avi', 'mov', 'wmv', 'flv'].includes(fileExtension || ''))
    return 'video'

  // Audio
  if (mimeType.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg', 'aac'].includes(fileExtension || ''))
    return 'audio'

  // Other
  return 'other'
}
