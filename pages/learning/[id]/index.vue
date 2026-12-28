<script setup lang="ts">
import type { AssetFolder, CourseAsset } from '~/composables/api/useAssetApi'
import type { Classmate } from '~/types/course.type'
import { VideoPlayer } from '@videojs-player/vue'
import { notification } from 'ant-design-vue'
import CommentList from '~/components/learning/CommentList.vue'
import CourseChapterItem from '~/components/learning/CourseChapterItem.vue'
import { useAssetApi } from '~/composables/api/useAssetApi'
import { useCourseApi } from '~/composables/api/useCourseApi'
import { useLearnStore } from '~/stores/learn.store'
import { getFileExtension } from '~/utils/fileExtension'
import 'video.js/dist/video-js.css'
// Nuxt auto-imports `ref`, `computed`, lifecycle hooks

// Page meta
definePageMeta({
  layout: 'default',
})

// Get route params and query
const route = useRoute()
const router = useRouter()
const courseId = route.params.id as string
const { t } = useI18n()

// Use learn store
const learnStore = useLearnStore()

// Use course API
const courseApi = useCourseApi()
const assetApi = useAssetApi()
const auth = useAuth()

// Computed properties from store
const course = computed(() => learnStore.course)
const courseChapters = computed(() => learnStore.courseChapters)
const activeLesson = computed(() => learnStore.activeLesson)
const isLoading = computed(() => learnStore.isLoading)
const error = computed(() => learnStore.error)

// Tab management with query persistence
const activeTab = computed({
  get: () => {
    // Get from query first, then fallback to store
    const queryTab = route.query.tab as string
    return queryTab || learnStore.activeTab || 'details'
  },
  set: (value: string) => {
    learnStore.setActiveTab(value)
    // Update query params
    router.replace({
      query: { ...route.query, tab: value },
    })
  },
})

// Classmates data (GET /courses/{id}/classmates/)
const classmates = ref<Classmate[]>([])
const classmatesTotal = ref(0)
const classmatesPage = ref(1)
const classmatesLoading = ref(false)
const classmatesLoadingMore = ref(false)
const classmatesError = ref<string | null>(null)
const CLASSMATES_PAGE_SIZE = 12

// Comment data
const commentCount = ref(0)

// Resources data
const resources = ref<CourseAsset[]>([])
const resourceSubfolders = ref<AssetFolder[]>([])
const isLoadingResources = ref(false)

// Resource folder browsing state
const resourceBreadcrumbs = ref<{ id: string | null, name: string }[]>([
  { id: null, name: t('classroomDetail.resources.root') },
])
const currentResourceFolderId = computed(() => resourceBreadcrumbs.value[resourceBreadcrumbs.value.length - 1].id)

// Lesson materials data
const lessonMaterials = ref<any[]>([])
const isLoadingLessonMaterials = ref(false)

// Audio accordion state
const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac', 'wma']
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']
function isAudioFile(item: any): boolean {
  return AUDIO_EXTENSIONS.includes(getFileExtension(item))
}
function isImageFile(item: any): boolean {
  return IMAGE_EXTENSIONS.includes(getFileExtension(item))
}
const expandedAudioMaterialId = ref<string | null>(null)
const expandedAudioResourceId = ref<string | null>(null)

// Image preview state
const imagePreviewOpen = ref(false)
const imagePreviewUrl = ref('')
const imagePreviewTitle = ref('')

// Session videos data
const sessionVideos = ref<any[]>([])
const isLoadingSessionVideos = ref(false)

// Video progress tracking
const videoProgress = ref(0)
const hasCompletedLesson = ref(false)
const isCompletingLesson = ref(false)

// Enrollment status & expired dialog
const enrollmentStatus = ref<{
  course_type: 'course' | 'resource'
  is_expired: boolean
} | null>(null)
const showExpiredDialog = ref(false)

// Video player protection
const playerInstance = ref<any>(null)
const drmContainer = ref<HTMLElement | null>(null)
const videoPlayerOptions = {
  controls: true,
  preload: 'auto',
  autoplay: false,
  responsive: true,
  fluid: true,
  controlBar: {
    pictureInPictureToggle: false,
    remainingTimeDisplay: false,
    playToggle: true,
    progressControl: true,
    fullscreenToggle: true,
    currentTimeDisplay: true,
    volumePanel: {
      inline: false,
    },
  },
  html5: {
    nativeTextTracks: false,
    nativeAudioTracks: false,
    nativeVideoTracks: false,
  },
}

// Chất lượng video: "Bình thường" = bản nén (mặc định, ít giật), "Cao" = video gốc.
// Bài chưa có bản nén chỉ có một bản nên không hiện nút chọn.
type VideoQuality = 'normal' | 'high'
const videoQuality = ref<VideoQuality>('normal')
const hasQualityChoice = computed(() => {
  const lesson = activeLesson.value
  return !!(lesson?.video_url && lesson.compressed_video_url && lesson.compressed_video_url !== lesson.video_url)
})
const activeVideoSrc = computed(() => {
  const lesson = activeLesson.value
  if (!lesson?.video_url)
    return ''
  return videoQuality.value === 'normal' && lesson.compressed_video_url ? lesson.compressed_video_url : lesson.video_url
})

// Đổi chất lượng giữa chừng thì xem tiếp đúng chỗ đang xem (và tiếp tục phát nếu đang phát).
let resumeAfterQualitySwitch: { time: number, playing: boolean } | null = null

function selectVideoQuality(quality: VideoQuality) {
  if (quality === videoQuality.value)
    return
  const player = playerInstance.value?.player
  if (player)
    resumeAfterQualitySwitch = { time: player.currentTime() || 0, playing: !player.paused() }
  videoQuality.value = quality
}

function handleVideoLoadedMetadata() {
  const player = playerInstance.value?.player
  const resume = resumeAfterQualitySwitch
  resumeAfterQualitySwitch = null
  if (!player || !resume)
    return
  if (resume.time > 0)
    player.currentTime(resume.time)
  if (resume.playing)
    player.play()?.catch?.(() => {})
}

function preventContextMenu(event: MouseEvent) {
  if (!drmContainer.value) {
    return
  }
  const target = event.target as HTMLElement | null
  if (target && drmContainer.value.contains(target)) {
    event.preventDefault()
  }
}

function preventKeydown(event: KeyboardEvent) {
  const blockedByModifier = (event.ctrlKey || event.metaKey)
  if (blockedByModifier && ['s', 'S', 'p', 'P', 'u', 'U'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
  }

  if (blockedByModifier && event.shiftKey && ['I', 'i', 'C', 'c', 'J', 'j'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
  }

  if (event.key === 'F12') {
    event.preventDefault()
    event.stopPropagation()
  }
}

function applyDrmAttributes(player: any) {
  if (!player) {
    return
  }
  const videoEl = player?.el?.()?.querySelector?.('video') as HTMLVideoElement | null
  if (videoEl) {
    videoEl.setAttribute('controlsList', 'nodownload noremoteplayback')
    videoEl.setAttribute('disablePictureInPicture', 'true')
    videoEl.setAttribute('playsinline', 'true')
    videoEl.setAttribute('webkit-playsinline', 'true')
    videoEl.oncontextmenu = (event) => {
      event.preventDefault()
    }
  }
}

function handlePlayerReady(player: any) {
  playerInstance.value = player
  applyDrmAttributes(player)
}

function handleVideoProgress() {
  if (!playerInstance.value || !activeLesson.value)
    return

  const currentTime = playerInstance.value.state.currentTime
  const duration = playerInstance.value.state.duration

  if (duration > 0) {
    const progress = (currentTime / duration) * 100
    videoProgress.value = progress

    // Check if user has watched more than 80% and lesson is not completed
    if (course.value?.course_type === 'course' && progress >= 80 && !activeLesson.value.is_completed && !hasCompletedLesson.value && !isCompletingLesson.value) {
      completeLessonAutomatically()
    }
  }
}

function handleVideoEnded() {
  if (!activeLesson.value || activeLesson.value.is_completed || hasCompletedLesson.value)
    return

  // If video ended and not completed, complete it automatically
  if (!isCompletingLesson.value) {
    completeLessonAutomatically()
  }
}

async function completeLessonAutomatically() {
  if (!activeLesson.value || isCompletingLesson.value)
    return

  try {
    isCompletingLesson.value = true
    hasCompletedLesson.value = true

    // Call the store method to complete the lesson
    await learnStore.completeLesson(activeLesson.value.id)

    // Show success notification
    notification.success({
      message: t('learning.lessonCompleted'),
      description: t('learning.lessonCompletedDesc', {
        title: activeLesson.value.title,
      }),
      duration: 4,
    })
  }
  catch (error: any) {
    console.error('Error completing lesson:', error)
    hasCompletedLesson.value = false

    // Show error notification
    notification.error({
      message: t('learning.lessonCompletionFailed'),
      description: error.message || t('learning.lessonCompletionFailedDesc'),
      duration: 4,
    })
  }
  finally {
    isCompletingLesson.value = false
  }
}

// Get classroom ID for resources (user's enrolled classroom)
const classroomId = computed(() => {
  // Try to get from classmates (all in same classroom)
  if (classmates.value.length > 0 && classmates.value[0].classroom?.id) {
    return classmates.value[0].classroom.id
  }
  // Fallback to course classrooms if available
  if (course.value?.classrooms && course.value.classrooms.length > 0) {
    return course.value.classrooms[0].id
  }
  return null
})

// Load course classmates (append = load more)
async function loadClassmates(append = false) {
  if (course.value?.course_type !== 'course') {
    classmates.value = []
    return
  }

  try {
    if (append) {
      classmatesLoadingMore.value = true
    }
    else {
      classmatesLoading.value = true
      classmatesPage.value = 1
    }
    classmatesError.value = null

    const pageToLoad = append ? classmatesPage.value : 1
    const response = await courseApi.getCourseClassmates(courseId, {
      page: pageToLoad,
      page_size: CLASSMATES_PAGE_SIZE,
    })

    if (append) {
      classmates.value = [...classmates.value, ...response.results]
    }
    else {
      classmates.value = response.results
    }
    classmatesTotal.value = response.count
    classmatesPage.value = pageToLoad + 1
  }
  catch (err: any) {
    console.error('Error loading classmates:', err)
    classmatesError.value = err.message || t('learning.classmates.loadError')
  }
  finally {
    classmatesLoading.value = false
    classmatesLoadingMore.value = false
  }
}

const hasMoreClassmates = computed(() => classmates.value.length < classmatesTotal.value)

// Load resources via folder browsing
async function loadResources() {
  try {
    isLoadingResources.value = true
    const response = await assetApi.browseFolder(courseId, currentResourceFolderId.value)
    resourceSubfolders.value = response.subfolders || []
    resources.value = response.assets || []
  }
  catch (error: any) {
    console.error('Error loading resources:', error)
    notification.error({
      message: t('classroomDetail.resources.loadMoreFailed'),
      description: error?.data?.message || t('classroomDetail.resources.loadMoreFailedDescription'),
    })
  }
  finally {
    isLoadingResources.value = false
  }
}

function navigateResourceFolder(folder: AssetFolder) {
  resourceBreadcrumbs.value.push({ id: folder.id, name: folder.name })
  loadResources()
}

function navigateResourceBreadcrumb(index: number) {
  resourceBreadcrumbs.value = resourceBreadcrumbs.value.slice(0, index + 1)
  loadResources()
}

const hasResourceContent = computed(() => resourceSubfolders.value.length > 0 || resources.value.length > 0)

// Load lesson materials
async function loadLessonMaterials() {
  if (!activeLesson.value || !learnStore.currentChapterId) {
    lessonMaterials.value = []
    return
  }

  try {
    isLoadingLessonMaterials.value = true
    const response = await courseApi.getLesson(
      courseId,
      learnStore.currentChapterId,
      activeLesson.value.id,
    )

    // Materials are included in lesson response
    lessonMaterials.value = (response as any).materials || []
  }
  catch (error: any) {
    console.error('Error loading lesson materials:', error)
    notification.error({
      message: t('learning.lessonMaterials.loadFailed'),
      description: error?.data?.message || t('learning.lessonMaterials.loadFailedDescription'),
    })
    lessonMaterials.value = []
  }
  finally {
    isLoadingLessonMaterials.value = false
  }
}

// Watch for classroomId changes to load resources
watch([classroomId, activeTab], ([,newTab]) => {
  if (newTab === 'resources') {
    loadResources()
  }
}, { immediate: true })

// Format file size helper
function formatFileSize(bytes: number): string {
  if (bytes === 0)
    return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`
}

// Format video duration helper (seconds to MM:SS or HH:MM:SS)
function formatVideoDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds === 0) {
    return '0:00'
  }

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`
}

// Get icon for material based on file extension
function getMaterialIcon(material: any): string {
  const extension = getFileExtension(material)
  const extLower = extension.toLowerCase()

  // PDF
  if (extLower === 'pdf') {
    return 'bi:filetype-pdf'
  }

  // Word Documents (DOCX, DOC)
  if (extLower === 'docx' || extLower === 'doc') {
    return 'bi:filetype-docx'
  }

  // PowerPoint (PPTX, PPT)
  if (extLower === 'pptx' || extLower === 'ppt') {
    return 'bi:filetype-pptx'
  }

  // Excel (XLSX, XLS)
  if (extLower === 'xlsx' || extLower === 'xls') {
    return 'solar:file-excel-bold-duotone'
  }

  // ZIP / Archive
  if (extLower === 'zip' || extLower === 'rar' || extLower === '7z' || extLower === 'tar' || extLower === 'gz') {
    return 'solar:file-zip-bold-duotone'
  }

  // Images
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(extLower)) {
    return 'solar:smartphone-bold-duotone'
  }

  // Audio
  if (['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac', 'wma'].includes(extLower)) {
    return 'solar:music-note-bold'
  }

  // Video
  if (['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mkv', 'm4v'].includes(extLower)) {
    return 'solar:file-video-bold-duotone'
  }

  // Text files
  if (['txt', 'md', 'rtf', 'csv'].includes(extLower)) {
    return 'solar:file-text-bold-duotone'
  }

  // Default document icon
  return 'solar:document-text-bold-duotone'
}

// Get icon color based on file extension
function getMaterialIconColor(material: any): string {
  const extension = getFileExtension(material)
  const extLower = extension.toLowerCase()

  // PDF - Red
  if (extLower === 'pdf') {
    return 'text-red-600'
  }

  // Word - Blue
  if (extLower === 'docx' || extLower === 'doc') {
    return 'text-blue-600'
  }

  // PowerPoint - Orange
  if (extLower === 'pptx' || extLower === 'ppt') {
    return 'text-orange-600'
  }

  // Excel - Green
  if (extLower === 'xlsx' || extLower === 'xls') {
    return 'text-green-600'
  }

  // ZIP - Purple
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(extLower)) {
    return 'text-purple-600'
  }

  // Images - Pink
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(extLower)) {
    return 'text-pink-600'
  }

  // Audio - Indigo
  if (['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac', 'wma'].includes(extLower)) {
    return 'text-indigo-600'
  }

  // Video - Red
  if (['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm', 'mkv', 'm4v'].includes(extLower)) {
    return 'text-red-500'
  }

  // Default - Blue
  return 'text-blue-600'
}

// Handle material click - encode file_url and push to query
function handleMaterialClick(material: any) {
  if (!material.id) {
    return
  }

  // Get file URL (can be file_url or file_path)
  const fileUrl = material.file_url || material.file_path
  if (!fileUrl) {
    return
  }

  // Audio files: toggle inline accordion instead of navigating
  if (isAudioFile(material)) {
    expandedAudioMaterialId.value = expandedAudioMaterialId.value === material.id ? null : material.id
    return
  }

  // Image files: show preview dialog
  if (isImageFile(material)) {
    imagePreviewUrl.value = fileUrl
    imagePreviewTitle.value = material.title
    imagePreviewOpen.value = true
    return
  }

  // Encode file_url for URL
  const encodedFileUrl = encodeURIComponent(fileUrl)

  // Determine file type from extension and route to appropriate preview page
  const extension = getFileExtension(material)
  const extLower = extension.toLowerCase()

  const isPdf = extLower === 'pdf'
  const isDocx = extLower === 'docx' || extLower === 'doc'
  const isPptx = extLower === 'pptx' || extLower === 'ppt'

  // Determine route path based on file type
  let path = `/learning/${courseId}/documents-pdf` // Default to PDF
  if (isPdf) {
    path = `/learning/${courseId}/documents-pdf`
  }
  else if (isDocx) {
    path = `/learning/${courseId}/documents-docx`
  }
  else if (isPptx) {
    path = `/learning/${courseId}/documents-pptx`
  }
  else {
    // For other file types, default to PDF route (will show "Open in New Tab" option)
    path = `/learning/${courseId}/documents-pdf`
  }

  // Navigate to document preview page with encoded file_url in query
  // Build full URL with query params to ensure old params are not preserved
  const queryParams = new URLSearchParams({
    file_url: encodedFileUrl,
    title: material.title,
    description: material.description || '',
    file_size: material.file_size?.toString() || '',
    file_type: material.file_type || '',
  })

  // Use router.push with full URL string to ensure clean navigation (allows back button)
  router.push(`${path}?${queryParams.toString()}`)
}

// Handle resource click - encode file_url and push to query
function handleResourceClick(resource: CourseAsset) {
  if (!resource.id || !resource.file_url) {
    return
  }

  // Audio files: toggle inline accordion instead of navigating
  if (isAudioFile(resource)) {
    expandedAudioResourceId.value = expandedAudioResourceId.value === resource.id ? null : resource.id
    return
  }

  // Image files: show preview dialog
  if (isImageFile(resource)) {
    imagePreviewUrl.value = resource.file_url
    imagePreviewTitle.value = resource.title
    imagePreviewOpen.value = true
    return
  }

  // Encode file_url for URL
  const encodedFileUrl = encodeURIComponent(resource.file_url)

  // Determine file type from extension and route to appropriate preview page
  const extension = getFileExtension(resource)
  const extLower = extension.toLowerCase()

  const isPdf = extLower === 'pdf'
  const isDocx = extLower === 'docx' || extLower === 'doc'
  const isPptx = extLower === 'pptx' || extLower === 'ppt'

  // Determine route path based on file type
  let path = `/learning/${courseId}/documents-pdf` // Default to PDF
  if (isPdf) {
    path = `/learning/${courseId}/documents-pdf`
  }
  else if (isDocx) {
    path = `/learning/${courseId}/documents-docx`
  }
  else if (isPptx) {
    path = `/learning/${courseId}/documents-pptx`
  }
  else {
    // For other file types, default to PDF route (will show "Open in New Tab" option)
    path = `/learning/${courseId}/documents-pdf`
  }

  // Navigate to document preview page with encoded file_url in query
  // Build full URL with query params to ensure old params are not preserved
  const queryParams = new URLSearchParams({
    file_url: encodedFileUrl,
    title: resource.title,
    description: resource.description || '',
    file_size: resource.file_size?.toString() || '',
    asset_type: resource.asset_type || '',
  })

  // Use router.push with full URL string to ensure clean navigation (allows back button)
  router.push(`${path}?${queryParams.toString()}`)
}

// Drawer state for mobile lesson list
const drawerVisible = ref(false)

function openDrawer() {
  drawerVisible.value = true
}

function closeDrawer() {
  drawerVisible.value = false
}

// Watch for activeLesson changes to load materials
watch(activeLesson, (newLesson) => {
  if (newLesson) {
    loadLessonMaterials()
    // Close drawer on mobile when lesson is selected
    if (drawerVisible.value) {
      closeDrawer()
    }
  }
  else {
    lessonMaterials.value = []
  }
}, { immediate: true })

// Load session videos
async function loadSessionVideos() {
  if (course.value?.course_type !== 'course') {
    sessionVideos.value = []
    return
  }

  try {
    isLoadingSessionVideos.value = true
    const response = await courseApi.getSessionVideosForLearning(courseId, {
      page_size: 100,
    })
    sessionVideos.value = response.results || []
  }
  catch (error: any) {
    console.error('Error loading session videos:', error)
    sessionVideos.value = []
  }
  finally {
    isLoadingSessionVideos.value = false
  }
}

// Handle session video click
function handleSessionVideoClick(video: any) {
  if (!video || !video.file_url) {
    return
  }

  // Set as active lesson-like item
  // We'll create a temporary lesson object for the video player
  const tempLesson = {
    id: video.id,
    title: video.title,
    video_url: video.file_url,
    video_duration: video.duration,
    video_duration_formatted: video.duration_formatted,
    is_completed: false,
    comment_count: 0,
    quiz_count: 0,
  }

  learnStore.setActiveLesson(tempLesson as any)
}

// Watch for course changes to load classmates and session videos when course_type is 'course'
watch(course, (newCourse) => {
  if (newCourse?.course_type === 'course' && !auth.isTeacher) {
    loadClassmates()
    loadSessionVideos()
  }
  else {
    classmates.value = []
    sessionVideos.value = []
  }
}, { immediate: true })

// Check enrollment status (is_expired) and show dialog if expired
async function checkEnrollmentStatus() {
  try {
    const status = await courseApi.getEnrollmentStatus(courseId)
    if (status?.is_expired) {
      enrollmentStatus.value = {
        course_type: status.course_type,
        is_expired: true,
      }
      showExpiredDialog.value = true
    }
  }
  catch {
    // Ignore: user may not have access or API may not return status
  }
}

function handleExpiredDialogBack() {
  showExpiredDialog.value = false
  enrollmentStatus.value = null
  router.push('/learning')
}

onMounted(async () => {
  // Kiểm tra hạn truy cập chạy song song với việc tải khoá học (không phụ thuộc nhau).
  const enrollmentCheck = checkEnrollmentStatus()
  await learnStore.loadCourse(courseId)

  // Load classmates & session videos when course_type is 'course' (only for students)
  if (learnStore.course?.course_type === 'course' && !auth.isTeacher.value) {
    loadClassmates()
    loadSessionVideos()
  }

  // Check enrollment status for expired access
  await enrollmentCheck

  drmContainer.value = document.querySelector('.drm-protected')
  document.addEventListener('contextmenu', preventContextMenu)
  document.addEventListener('keydown', preventKeydown)

  // Sync tab state from query to store
  const queryTab = route.query.tab as string
  if (queryTab && queryTab !== learnStore.activeTab) {
    learnStore.setActiveTab(queryTab)
  }

  // Save courseId and lessonId to localStorage for navigation back from quiz results
  const lessonId = route.query.lessonId as string
  if (courseId) {
    localStorage.setItem('learning_course_id', courseId)
  }
  if (lessonId) {
    localStorage.setItem('learning_lesson_id', lessonId)
  }
})

watch(activeLesson, () => {
  // Bài mới phát từ đầu, không lấy vị trí của bài trước.
  resumeAfterQualitySwitch = null
  if (!playerInstance.value) {
    return
  }

  // Reset progress tracking when lesson changes
  videoProgress.value = 0
  hasCompletedLesson.value = false
  isCompletingLesson.value = false

  nextTick(() => {
    applyDrmAttributes(playerInstance.value)
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('contextmenu', preventContextMenu)
  document.removeEventListener('keydown', preventKeydown)

  if (playerInstance.value?.dispose) {
    playerInstance.value.dispose()
  }
})
</script>

<template>
  <div class="min-h-screen bg-gray-50">
    <div class="container mx-auto p-6">
      <!-- Loading State -->
      <div v-if="isLoading" class="flex items-center justify-center min-h-[400px]">
        <a-spin size="large">
          <div class="text-center">
            <p class="text-gray-600 mt-4">
              {{ t('course.loadingCourse') }}
            </p>
          </div>
        </a-spin>
      </div>

      <!-- Error State -->
      <div v-else-if="error" class="flex items-center justify-center min-h-[400px]">
        <div class="text-center">
          <Icon name="tabler:alert-circle" class="text-red-500 text-6xl mx-auto mb-4" />
          <h2 class="text-xl font-semibold text-gray-900 mb-2">
            {{ t('course.errorLoadingCourse') }}
          </h2>
          <p class="text-gray-600 mb-4">
            {{ error }}
          </p>
          <a-button type="primary" @click="() => navigateTo(route.fullPath, { replace: true })">
            {{ t('common.tryAgain') }}
          </a-button>
        </div>
      </div>

      <!-- Main Content -->
      <div v-else class="grid grid-cols-1 lg:grid-cols-3 gap-10">
        <!-- Main Content Area -->
        <div class="lg:col-span-2">
          <div class="flex items-center justify-between mb-6">
            <h1 class="text-2xl font-semibold text-gray-900">
              {{ course?.title || t('course.defaultTitle') }}
            </h1>
            <!-- Mobile List Button -->
            <div class="lg:hidden">
              <a-button
                class="flex items-center gap-2"
                type="default"
                @click="openDrawer"
              >
                <template #icon>
                  <Icon name="solar:list-bold" size="18" />
                </template>
                <span>{{ t('course.courseContent') }}</span>
              </a-button>
            </div>
          </div>
          <!-- Video Player Area -->
          <div ref="drmContainer" class="flex relative w-full rounded-2xl mb-6 bg-gray-900 aspect-video drm-protected" @contextmenu.prevent>
            <!-- <img
              v-if="course?.thumbnail"
              :src="course.thumbnail"
              :alt="course.title"
              class="w-full h-full object-cover"
            >
            <div v-else class="w-full h-full bg-gradient-to-br from-green-900 to-green-950 flex items-center justify-center">
              <Icon name="tabler:play-filled" class="text-white text-6xl" />
            </div> -->
            <img v-if="!activeLesson" :src="course?.thumbnail || undefined" class="w-full h-full object-cover">

            <!-- Video Player -->
            <VideoPlayer
              v-if="activeLesson && activeLesson.video_url"
              :poster="activeLesson?.thumbnail || course?.thumbnail || undefined"
              :options="videoPlayerOptions"
              :width="400"
              :height="225"
              class="rounded-2xl overflow-hidden"
              :src="activeVideoSrc"
              controls
              :loop="true"
              :volume="0.6"
              playsinline
              @mounted="handlePlayerReady"
              @loadedmetadata="handleVideoLoadedMetadata"
              @timeupdate="handleVideoProgress"
              @ended="handleVideoEnded"
            />

            <!-- No Video Message -->
            <div v-if="activeLesson && !activeLesson.video_url" class="w-full h-full flex items-center justify-center">
              <div class="text-center text-white">
                <Icon name="solar:video-frame-play-vertical-bold-duotone" size="64" class="mx-auto mb-4 text-gray-400" />
                <p class="text-lg font-medium text-gray-300">
                  {{ t('learning.noVideoMessage') }}
                </p>
              </div>
            </div>

            <!-- Video Progress Indicator -->
            <div v-if="activeLesson && activeLesson.video_url && videoProgress > 0" class="absolute top-4 right-4 bg-black bg-opacity-75 text-white px-3 py-1 rounded-full text-sm font-medium">
              {{ Math.round(videoProgress) }}%
            </div>
          </div>

          <!-- Chất lượng video -->
          <div v-if="hasQualityChoice" class="flex items-center justify-end gap-2 -mt-4 mb-6" data-testid="video-quality">
            <span class="text-sm text-gray-500">{{ t('learning.videoQuality.label') }}</span>
            <a-radio-group :value="videoQuality" size="small" button-style="solid" @update:value="selectVideoQuality">
              <a-radio-button value="normal" :title="t('learning.videoQuality.normalHint')">
                {{ t('learning.videoQuality.normal') }}
              </a-radio-button>
              <a-radio-button value="high" :title="t('learning.videoQuality.highHint')">
                {{ t('learning.videoQuality.high') }}
              </a-radio-button>
            </a-radio-group>
          </div>

          <!-- Lesson Materials Section -->
          <div v-if="activeLesson" class="mb-6">
            <div class="bg-white rounded-2xl p-6 border border-gray-200">
              <h2 class="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-3">
                <Icon name="solar:document-text-bold" size="24" class="text-blue-600" />
                {{ t('learning.lessonMaterials.titleWithLesson', { title: activeLesson.title }) }}
              </h2>

              <!-- Loading State -->
              <div v-if="isLoadingLessonMaterials" class="flex justify-center items-center py-12">
                <a-spin size="large" />
              </div>

              <!-- Materials List -->
              <div v-else-if="lessonMaterials.length > 0" class="space-y-3">
                <div
                  v-for="material in lessonMaterials"
                  :key="material.id"
                >
                  <div
                    class="flex items-center gap-4 p-4 border border-gray-200 hover:border-blue-300 hover:shadow-sm transition-all duration-200 group cursor-pointer"
                    :class="isAudioFile(material) && expandedAudioMaterialId === material.id ? 'rounded-t-lg border-b-0' : 'rounded-lg'"
                    @click="handleMaterialClick(material)"
                  >
                    <div class="flex-shrink-0">
                      <div class="p-3 rounded-lg bg-gray-50 group-hover:bg-blue-50 transition-colors">
                        <Icon :name="getMaterialIcon(material)" size="24" :class="getMaterialIconColor(material)" />
                      </div>
                    </div>
                    <div class="flex-1 min-w-0">
                      <h3 class="font-semibold text-gray-900 group-hover:text-blue-600 transition-colors line-clamp-1">
                        {{ material.title }}
                      </h3>
                      <p v-if="material.description" class="text-sm text-gray-500 line-clamp-1 mt-1">
                        {{ material.description }}
                      </p>
                      <div class="flex items-center gap-3 mt-2 text-xs text-gray-400">
                        <span>{{ formatFileSize(material.file_size) }}</span>
                        <span>•</span>
                        <span>{{ material.file_type }}</span>
                      </div>
                    </div>
                    <div class="flex-shrink-0">
                      <Icon
                        v-if="isAudioFile(material)"
                        :name="expandedAudioMaterialId === material.id ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'"
                        size="20"
                        class="text-indigo-400 group-hover:text-indigo-600 transition-colors"
                      />
                      <Icon v-else name="solar:external-link-bold" size="20" class="text-gray-400 group-hover:text-blue-600 transition-colors" />
                    </div>
                  </div>
                  <!-- Audio accordion player -->
                  <div
                    v-if="isAudioFile(material) && expandedAudioMaterialId === material.id"
                    class="border border-t-0 border-gray-200 rounded-b-lg bg-gray-50 px-4 pb-4 pt-3"
                  >
                    <audio
                      controls
                      controlslist="nodownload"
                      class="w-full"
                      :src="material.file_url || material.file_path"
                    />
                  </div>
                </div>
              </div>

              <!-- Empty State -->
              <div v-else-if="!isLoadingLessonMaterials && lessonMaterials.length === 0" class="text-center py-12">
                <Icon name="solar:document-text-bold-duotone" size="48" class="text-gray-300 mx-auto mb-4" />
                <p class="text-gray-500">
                  {{ t('learning.lessonMaterials.empty') }}
                </p>
              </div>
            </div>
          </div>

          <a-divider />
          <!-- Tabs Section -->
          <div class="mb-6">
            <a-tabs v-model:active-key="activeTab" class="course-tabs space-x-6">
              <a-tab-pane key="details" :tab="$t('course.details')">
                <div class="bg-white rounded-2xl p-6 border border-gray-200">
                  <!-- Course Overview -->
                  <div class="mb-6">
                    <h2 class="text-xl font-semibold text-gray-900 mb-2">
                      {{ t('course.overview') }}
                    </h2>
                    <p class="text-gray-700 leading-relaxed" v-html="course?.description" />
                  </div>

                  <!-- Key Learning Objectives -->
                  <!-- <div class="mb-6">
                    <h2 class="text-xl font-semibold text-gray-900 mb-2">
                      Key Learning Objectives
                    </h2>
                    <ul class="text-gray-700 leading-relaxed">
                      <li>Gain a clear understanding of what User Experience (UX) Design entails and its importance in today's digital world.</li>
                      <li>Explore the fundamental principles of user-centered design and how to apply them to create intuitive and user-friendly interfaces.</li>
                      <li>Learn about the various elements that contribute to a positive user experience, including information architecture, interaction design, and visual design.</li>
                    </ul>
                  </div> -->

                  <!-- Instructor Section -->
                  <div class="border-t border-gray-200 pt-6">
                    <h2 class="text-xl font-semibold text-gray-900 mb-4">
                      {{ t('course.instructor') }}
                    </h2>
                    <div class="flex items-start gap-4">
                      <div class="flex-shrink-0">
                        <a-avatar :size="120" :src="course?.teacher?.avatar || '/assets/images/teacher.webp'" />
                      </div>
                      <div class="flex-1">
                        <div class="mb-2">
                          <h3 class="text-xl font-semibold text-blue-600">
                            {{ course?.teacher?.first_name }} {{ course?.teacher?.last_name }}
                          </h3>
                          <!-- <p class="text-gray-700">
                            {{ t('course.instructorTitle') }}
                          </p> -->
                        </div>
                        <div class="flex flex-wrap gap-6 mb-4">
                          <!-- <div class="flex items-center gap-1">
                            <Icon name="tabler:award" class="text-gray-600" size="20" />
                            <span class="text-sm text-gray-900">{{ t('course.reviews', { count: '0' }) }}</span>
                          </div> -->
                          <div class="flex items-center gap-1">
                            <Icon name="tabler:school" class="text-gray-600" size="20" />
                            <span class="text-sm text-gray-900">{{ t('course.students', { count: course?.teacher?.total_students || '0' }) }}</span>
                          </div>
                          <div class="flex items-center gap-1">
                            <Icon name="tabler:play" class="text-gray-600" size="20" />
                            <span class="text-sm text-gray-900">{{ t('course.courses', { count: course?.teacher?.total_courses || '0' }) }}</span>
                          </div>
                        </div>
                        <!-- <p class="text-gray-700 leading-relaxed">
                          {{ t('course.instructorDescription') }}
                        </p> -->
                      </div>
                    </div>
                  </div>
                </div>
              </a-tab-pane>
              <!--
              <a-tab-pane key="quiz" :tab="`${t('course.quizTab')} (${activeLesson?.quiz_count || 0})`">
                <div class="bg-white rounded-2xl p-6 border border-gray-200">
                  <h2 class="text-xl font-semibold text-gray-900 mb-4">
                    {{ t('course.courseQuiz') }}
                  </h2>
                  <LearningQuizList
                    :course-id="courseId"
                    :lesson-id="activeLesson?.id || undefined"
                  />
                </div>
              </a-tab-pane> -->

              <a-tab-pane key="comments" :tab="`${t('course.comments')} (${activeLesson?.comment_count || 0})`">
                <div class="bg-white rounded-2xl p-6 border border-gray-200">
                  <h2 class="text-xl font-semibold text-gray-900 mb-4">
                    {{ t('course.comments') }}
                  </h2>
                  <CommentList
                    v-if="activeLesson"
                    :course-id="courseId"
                    :chapter-id="learnStore.currentChapterId || ''"
                    :lesson-id="activeLesson.id"
                    @comment-count-updated="commentCount = $event"
                  />
                  <div v-else class="text-center py-8">
                    <Icon name="tabler:video" class="text-gray-400 text-4xl mx-auto mb-3" />
                    <p class="text-gray-500">
                      {{ t('course.selectLessonToViewComments') }}
                    </p>
                  </div>
                </div>
              </a-tab-pane>

              <a-tab-pane key="resources" :tab="`${t('classroomDetail.resources.title')}`">
                <div class="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                  <!-- Breadcrumbs -->
                  <div class="flex items-center gap-1 px-5 py-3 border-b border-gray-100 text-sm">
                    <template v-for="(crumb, index) in resourceBreadcrumbs" :key="index">
                      <Icon v-if="index > 0" name="i-heroicons-chevron-right" size="14" class="text-gray-400 flex-shrink-0" />
                      <button
                        v-if="index < resourceBreadcrumbs.length - 1"
                        class="text-gray-500 hover:text-gray-900 hover:bg-gray-100 cursor-pointer rounded-md px-2 py-1 transition-colors truncate"
                        @click="navigateResourceBreadcrumb(index)"
                      >
                        {{ crumb.name }}
                      </button>
                      <span v-else class="text-gray-900 font-semibold px-2 py-1 truncate">{{ crumb.name }}</span>
                    </template>
                  </div>

                  <!-- Loading State -->
                  <div v-if="isLoadingResources" class="px-4 py-2">
                    <div v-for="n in 4" :key="n" class="py-3 border-b border-gray-50">
                      <a-skeleton active :paragraph="{ rows: 0 }" />
                    </div>
                  </div>

                  <template v-else>
                    <!-- Folders -->
                    <div
                      v-for="folder in resourceSubfolders"
                      :key="folder.id"
                      class="flex items-center gap-3 px-5 py-3 border-b border-gray-50 hover:bg-gray-50 cursor-pointer transition-colors"
                      @click="navigateResourceFolder(folder)"
                    >
                      <Icon name="solar:folder-bold" size="22" class="text-gray-400 flex-shrink-0" />
                      <span class="text-sm font-medium text-gray-800 truncate flex-1">{{ folder.name }}</span>
                      <span class="text-xs text-gray-400">{{ folder.asset_count }} {{ t('classroomDetail.resources.files') }}</span>
                      <Icon name="i-heroicons-chevron-right" size="16" class="text-gray-300 flex-shrink-0" />
                    </div>

                    <!-- Files -->
                    <div
                      v-for="resource in resources"
                      :key="resource.id"
                    >
                      <div
                        class="flex items-center gap-4 px-5 py-3 border-b border-gray-50 hover:bg-gray-50 cursor-pointer transition-colors group"
                        @click="handleResourceClick(resource)"
                      >
                        <div class="flex-shrink-0">
                          <div class="p-2 rounded-lg bg-gray-50 group-hover:bg-blue-50 transition-colors">
                            <Icon :name="getMaterialIcon(resource)" size="22" :class="getMaterialIconColor(resource)" />
                          </div>
                        </div>
                        <div class="flex-1 min-w-0">
                          <h3 class="text-sm font-medium text-gray-900 group-hover:text-blue-600 transition-colors line-clamp-1">
                            {{ resource.title }}
                          </h3>
                          <div class="flex items-center gap-3 mt-1 text-xs text-gray-400">
                            <span>{{ formatFileSize(resource.file_size) }}</span>
                            <span>•</span>
                            <span class="uppercase">{{ resource.asset_type }}</span>
                          </div>
                        </div>
                        <div class="flex-shrink-0">
                          <Icon
                            v-if="isAudioFile(resource)"
                            :name="expandedAudioResourceId === resource.id ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'"
                            size="18"
                            class="text-indigo-400 group-hover:text-indigo-600 transition-colors"
                          />
                          <Icon v-else name="solar:external-link-bold" size="18" class="text-gray-300 group-hover:text-blue-500 transition-colors" />
                        </div>
                      </div>
                      <!-- Audio accordion player -->
                      <div
                        v-if="isAudioFile(resource) && expandedAudioResourceId === resource.id"
                        class="border-b border-gray-50 bg-gray-50 px-5 pb-4 pt-3"
                      >
                        <audio
                          controls
                          controlslist="nodownload"
                          class="w-full"
                          :src="resource.file_url"
                        />
                      </div>
                    </div>

                    <!-- Empty State -->
                    <div v-if="!hasResourceContent" class="text-center py-16">
                      <Icon name="solar:folder-open-bold-duotone" size="56" class="text-gray-200 mx-auto mb-3" />
                      <p class="text-gray-400 text-sm">
                        {{ $t('classroomDetail.resources.empty') }}
                      </p>
                    </div>
                  </template>
                </div>
              </a-tab-pane>
            </a-tabs>
          </div>
        </div>

        <!-- Sidebar -->
        <div class="lg:col-span-1 space-y-9">
          <!-- Session Videos Section (only for course type) -->
          <div v-if="course?.course_type === 'course'" class="max-h-[calc(90vh-100px)] overflow-y-auto bg-white border border-gray-200 rounded-2xl course-completion-card">
            <h2 class="border-b pb-4 text-2xl px-4 mt-4 font-bold text-gray-900">
              {{ t('learning.sessionVideos.title') }}
            </h2>

            <!-- Loading State -->
            <div v-if="isLoadingSessionVideos" class="flex items-center justify-center py-8">
              <a-spin size="small" />
              <span class="ml-2 text-gray-600">{{ t('course.loading') }}</span>
            </div>

            <!-- Session Videos List -->
            <div v-else-if="sessionVideos.length > 0" class="space-y-0 p-2 max-h-[60vh] overflow-y-auto">
              <div
                v-for="(video, index) in sessionVideos"
                :key="video.id"
                class="flex items-center justify-between py-4 px-4 group rounded-lg lesson-item hover:bg-green-600 hover:text-white cursor-pointer transition-all duration-200"
                :class="{
                  '!bg-green-600 !text-white': activeLesson?.id === video.id,
                }"
                @click="handleSessionVideoClick(video)"
              >
                <div class="flex items-center gap-3">
                  <div class="flex items-center justify-center w-5 h-5">
                    <Icon name="tabler:video" size="16" class="text-gray-500 group-hover:text-white" :class="{ '!text-white': activeLesson?.id === video.id }" />
                  </div>
                  <span
                    class="text-sm font-medium lesson-text group-hover:text-white"
                    :class="{
                      '!text-white': activeLesson?.id === video.id,
                      'text-gray-900': activeLesson?.id !== video.id,
                    }"
                  >
                    {{ index + 1 }}. {{ video.title }}
                  </span>
                </div>
                <div
                  class="flex items-center gap-1.5 group-hover:text-white"
                  :class="{
                    '!text-white': activeLesson?.id === video.id,
                    'text-gray-500': activeLesson?.id !== video.id,
                  }"
                >
                  <span v-if="video.duration_formatted" class="text-sm">{{ video.duration_formatted }}</span>
                  <span v-else-if="video.duration" class="text-sm">{{ formatVideoDuration(video.duration) || '0:00' }}</span>
                </div>
              </div>
            </div>

            <!-- Empty State -->
            <div v-else class="text-center py-8">
              <Icon name="tabler:video" class="text-gray-400 text-2xl mx-auto mb-2" />
              <p class="text-sm text-gray-500">
                {{ t('learning.sessionVideos.empty') }}
              </p>
            </div>
          </div>

          <!-- Course Completion Card -->
          <div class="max-h-[calc(90vh-100px)] overflow-y-auto bg-white border border-gray-200 rounded-2xl course-completion-card">
            <h2 class="border-b pb-4 text-2xl px-4 mt-4 font-bold text-gray-900">
              {{ t('course.courseContent') }}
            </h2>

            <!-- Chapter Sections with Lessons -->
            <div class="space-y-0">
              <CourseChapterItem
                v-for="chapter in courseChapters"
                :key="chapter.id"
                :chapter="chapter"
              />
            </div>
          </div>

          <!-- Classmates Section (GET /courses/{id}/classmates/) -->
          <div v-if="course?.course_type === 'course'" class="rounded-2xl p-4 mt-9">
            <div class="mb-4">
              <div class="text-xl font-semibold text-gray-900 mb-2 px-2">
                {{ t('course.classmates', { count: classmatesTotal || classmates.length }) }}
              </div>
            </div>

            <!-- Loading State -->
            <div v-if="classmatesLoading" class="flex items-center justify-center py-8">
              <a-spin size="small" />
              <span class="ml-2 text-gray-600">{{ t('course.loadingClassmates') }}</span>
            </div>

            <!-- Error State -->
            <div v-else-if="classmatesError" class="text-center py-8">
              <Icon name="tabler:alert-circle" class="text-red-500 text-2xl mx-auto mb-2" />
              <p class="text-sm text-red-600 mb-2">
                {{ classmatesError }}
              </p>
              <a-button size="small" @click="loadClassmates">
                {{ t('common.tryAgain') }}
              </a-button>
            </div>

            <!-- Classmates List -->
            <div v-else-if="classmates.length > 0" class="space-y-1">
              <div
                v-for="classmate in classmates"
                :key="classmate.id"
                class="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <a-avatar :size="38" :alt="classmate.full_name" :src="classmate.avatar || '/assets/images/teacher.webp'">
                  {{ classmate.full_name?.charAt(0) || '?' }}
                </a-avatar>
                <div class="flex-1 min-w-0">
                  <div class="text-sm font-medium text-gray-900 truncate">
                    {{ classmate.full_name }}
                  </div>
                  <div class="text-xs text-gray-500 truncate">
                    {{ classmate.username }}
                  </div>
                  <div v-if="classmate.classroom" class="text-xs text-gray-400 truncate mt-0.5">
                    {{ classmate.classroom.title }}
                  </div>
                </div>
              </div>

              <!-- Load More -->
              <div v-if="hasMoreClassmates" class="pt-2 text-center">
                <a-button
                  size="small"
                  :loading="classmatesLoadingMore"
                  @click="loadClassmates(true)"
                >
                  {{ t('classroomDetail.resources.loadMore') }}
                </a-button>
              </div>
            </div>

            <!-- Empty State -->
            <div v-else class="text-center py-8">
              <Icon name="tabler:users" class="text-gray-400 text-2xl mx-auto mb-2" />
              <p class="text-sm text-gray-500">
                {{ t('course.noClassmatesYet') }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Mobile Drawer for Lesson List -->
    <a-drawer
      v-model:open="drawerVisible"
      :title="t('course.courseContent')"
      placement="right"
      :width="320"
      class="lg:hidden p-0"
      @close="closeDrawer"
    >
      <div class="h-full overflow-y-auto">
        <!-- Chapter Sections with Lessons -->
        <div class="space-y-0">
          <CourseChapterItem
            v-for="chapter in courseChapters"
            :key="chapter.id"
            :chapter="chapter"
          />
        </div>
      </div>
    </a-drawer>

    <!-- Expired enrollment dialog: cannot close, only Quay lại -->
    <a-modal
      v-model:open="showExpiredDialog"
      :title="$t('learning.expired.subscriptionExpired').replace('<strong>', '').replace('</strong>', '')"
      :closable="false"
      :mask-closable="false"
      centered
      :width="440"
      class="expired-dialog"
    >
      <div class="py-2 space-y-3 text-gray-700 leading-relaxed">
        <!-- Course type: enrollment via classroom (tài khoản được cấp) -->
        <template v-if="enrollmentStatus?.course_type === 'course'">
          <p v-html="$t('learning.expired.subscriptionExpired')" />
          <p v-html="$t('learning.expired.generatedAccountNote')" />
          <ul class="list-disc pl-5 space-y-1">
            <li v-html="$t('learning.expired.useOtherAccount')" />
            <li v-html="$t('learning.expired.contactTranslator')" />
          </ul>
        </template>
        <!-- Resource type: direct purchase -->
        <template v-else-if="enrollmentStatus?.course_type === 'resource'">
          <p v-html="$t('learning.expired.resourceExpired')" />
          <p v-html="$t('learning.expired.repurchaseNote')" />
        </template>
      </div>
      <template #footer>
        <div class="flex justify-end">
          <a-button type="primary" @click="handleExpiredDialogBack">
            {{ $t('common.back') }}
          </a-button>
        </div>
      </template>
    </a-modal>

    <!-- Image Preview Modal -->
    <a-modal
      v-model:open="imagePreviewOpen"
      :title="imagePreviewTitle"
      :footer="null"
      :width="900"
      :body-style="{ padding: 0 }"
      :destroy-on-close="true"
      centered
    >
      <div class="flex items-center justify-center bg-gray-100 p-4" style="max-height: 75vh; overflow: auto;">
        <img
          :src="imagePreviewUrl"
          :alt="imagePreviewTitle"
          class="max-w-full max-h-full object-contain"
        >
      </div>
    </a-modal>
  </div>
</template>

<style scoped>
:deep(.vjs-picture-in-picture-control),
:deep(.vjs-airplay-control),
:deep(.vjs-remaining-time) {
  display: none !important;
}

.drm-protected video::-webkit-media-controls-enclosure {
  overflow: hidden;
}

.drm-protected video::-webkit-media-controls-download-button,
.drm-protected video::-webkit-media-controls-remote-playback-button {
  display: none !important;
}

.drm-protected video {
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}

/* Custom tab styling */
.course-tabs :deep(.ant-tabs-nav) {
  margin-bottom: 1.5rem;
}

.course-tabs :deep(.ant-tabs-nav::before) {
  display: none;
}

.course-tabs :deep(.ant-tabs-tab) {
  padding: 1rem 1.25rem;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;
  /* margin: 0 12px; */
  background-color: white;
  margin-bottom: 0;
}

.course-tabs :deep(.ant-tabs-tab+.ant-tabs-tab) {
  margin-left: 24px;
}

.course-tabs :deep(.ant-tabs-tab.ant-tabs-tab-active .ant-tabs-tab-btn) {
  color: #0F172A;
}

.course-tabs :deep(.ant-tabs-tab-active) {
  background-color: #eff6ff;
  border-color: #bfdbfe;
  color: #2563eb;
}

.course-tabs :deep(.ant-tabs-tab):hover {
  border-color: #d1d5db;
}

.course-tabs :deep(.ant-tabs-tab-active):hover {
  border-color: #bfdbfe;
}

.course-tabs :deep(.ant-tabs-ink-bar) {
  display: none;
}

.course-tabs :deep(.ant-tabs-content-holder) {
  border: 0;
}

/* Course completion card styling */
.course-completion-card {
  box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06);
}
</style>
