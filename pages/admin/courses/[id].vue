<script lang="ts" setup>
import MissingFilesDialog from '~/components/admin/course/MissingFilesDialog.vue'

definePageMeta({
  layout: 'admin',
  middleware: 'admin',
})
const route = useRoute()
const { t } = useI18n()
const { fetchCourseDetail, currentCourse } = useCourse()

const listOptions = computed(() => {
  const baseTabs = [
    {
      path: 'quiz/all-quiz',
      name: t('admin.courses.tabs.quiz'),
    },
    {
      path: 'students',
      name: t('admin.courses.tabs.students'),
    },
    {
      path: 'chapters/all-chapters',
      name: t('admin.courses.tabs.chapters'),
    },
    {
      path: 'resources',
      name: t('admin.courses.tabs.resources'),
    },
  ]

  // Add pricing tab only for resource courses
  if (currentCourse.value?.course_type === 'resource') {
    baseTabs.push({
      path: 'price-plans',
      name: t('admin.courses.tabs.pricing'),
    })
  }

  if (currentCourse.value?.course_type === 'course') {
    baseTabs.push({
      path: 'classrooms/all-classrooms',
      name: t('admin.courses.tabs.classroom'),
    })
    baseTabs.push({
      path: 'homeworks',
      name: t('admin.courses.tabs.homework'),
    })
  }

  baseTabs.push({
    path: 'course-detail',
    name: t('admin.courses.tabs.detail'),
  })

  return baseTabs
})

const courseId = computed(() => route.params.id as string)
// Chỉ coi là đã tải khi dữ liệu đúng là của khoá đang mở (tránh hiện tên/tab của khoá trước).
const courseLoaded = computed(() => !!currentCourse.value && String(currentCourse.value.id) === courseId.value)

const activeTab = ref(listOptions.value.find(tab => route.path.includes(tab.path))?.path || '')

function handleChangeTab(key: string) {
  // const query = { ...route.query, tab: key }
  navigateTo(`/admin/courses/${courseId.value}/${key}`)
}

// File đã mất (kho lưu trữ cũ bị xoá): mỗi lần mở / F5 trang khoá học thì hiện hộp thoại liệt kê
// các bài cần upload lại. Trang chỉnh bài học đã tự cảnh báo nên không bật hộp thoại đè lên.
const { report: missingFiles, load: loadMissingFiles } = useCourseMissingFiles()
const showMissingFiles = ref(false)
const missingTotal = computed(() =>
  missingFiles.value?.course_id === courseId.value ? missingFiles.value.total : 0,
)

onMounted(async () => {
  loadMissingFiles(courseId.value, { force: true }).then(() => {
    if (missingTotal.value > 0 && !route.params.lessonId)
      showMissingFiles.value = true
  })
  await fetchCourseDetail(courseId.value)
})
</script>

<template>
  <div class="px-4">
    <div class="flex mb-6 items-center gap-2 text-sm text-[#00000066]">
      <span>{{ t('admin.courses.breadcrumb.course') }}</span>
      <span>/</span>
      <span v-if="courseLoaded" class="text-black">{{ currentCourse?.title }}</span>
      <a-skeleton-input v-else active size="small" class="!w-48" data-testid="course-title-loading" />
      <a-button
        v-if="missingTotal > 0"
        size="small"
        danger
        class="!ml-auto !flex !items-center gap-1"
        data-testid="missing-files-open"
        @click="showMissingFiles = true"
      >
        <Icon name="solar:danger-triangle-bold-duotone" size="16" />
        {{ t('admin.missingFiles.badge', { count: missingTotal }) }}
      </a-button>
    </div>
    <!-- <DetailAttendance v-if="attendanceId && !attendanceManageId" />
    <DetailLessonManage v-else-if="lessonId" :course-id="courseId" :chapter-id="chapterId" :lesson-id="lessonId" />
    <DetailClassroom v-else-if="classroomId" />
    <AttendanceManagement v-else-if="attendanceManageId" /> -->
    <div v-if="!courseLoaded" class="flex gap-6 h-[46px] items-center border-b border-gray-100 mb-4" data-testid="course-tabs-loading">
      <a-skeleton-button v-for="n in 6" :key="n" active size="small" class="!w-20" />
    </div>
    <div v-else class="">
      <a-tabs v-model:active-key="activeTab" @change="handleChangeTab">
        <a-tab-pane v-for="tab in listOptions" :key="tab.path" :tab="tab.name">
          <!-- <component :is="tab.component" :type="tab.key" :course-id="courseId" /> -->
        </a-tab-pane>
      </a-tabs>
    </div>
    <NuxtPage />
    <MissingFilesDialog
      v-model:open="showMissingFiles"
      :course-id="courseId"
      :report="missingFiles?.course_id === courseId ? missingFiles : null"
    />
  </div>
</template>
