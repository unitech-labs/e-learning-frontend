<script setup lang="ts">
import type { CourseMissingFiles, MissingFile, MissingFilesLesson } from '~/types/missing-files.type'
import MissingFileLine from '~/components/admin/course/MissingFileLine.vue'

const props = defineProps<{
  courseId: string
  report: CourseMissingFiles | null
}>()

const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()

/** Bài học nhóm theo chương, giữ thứ tự server trả về (đã sắp theo chương rồi bài). */
const chapters = computed(() => {
  const groups: { chapterId: string, chapterTitle: string, lessons: MissingFilesLesson[] }[] = []
  for (const lesson of props.report?.lessons ?? []) {
    let group = groups.find(g => g.chapterId === lesson.chapter_id)
    if (!group) {
      group = { chapterId: lesson.chapter_id, chapterTitle: lesson.chapter_title, lessons: [] }
      groups.push(group)
    }
    group.lessons.push(lesson)
  }
  return groups
})

/** Video buổi học nhóm theo lớp (mỗi lớp một nút "Đi tới"). */
const classrooms = computed(() => {
  const groups: { classroomId: string, classroomTitle: string, files: MissingFile[] }[] = []
  for (const file of props.report?.session_videos ?? []) {
    let group = groups.find(g => g.classroomId === file.classroom_id)
    if (!group) {
      group = { classroomId: file.classroom_id || '', classroomTitle: file.classroom_title || '', files: [] }
      groups.push(group)
    }
    group.files.push(file)
  }
  return groups
})

function go(path: string) {
  open.value = false
  navigateTo(`/admin/courses/${props.courseId}/${path}`)
}
</script>

<template>
  <a-modal
    v-model:open="open"
    width="90vw"
    :style="{ maxWidth: '760px' }"
    :title="t('admin.missingFiles.dialogTitle', { count: report?.total ?? 0 })"
    wrap-class-name="missing-files-dialog"
  >
    <div v-if="report" class="flex flex-col gap-5 max-h-[65vh] overflow-y-auto pr-1" data-testid="missing-files-dialog">
      <a-alert type="warning" show-icon :message="t('admin.missingFiles.dialogIntro')" />

      <!-- Ảnh bìa / video giới thiệu khoá -->
      <section v-if="report.course_files.length" class="rounded-lg border border-red-100 bg-red-50/40 p-3">
        <div class="flex items-center justify-between gap-3">
          <h4 class="text-sm font-semibold text-gray-800 m-0">
            {{ t('admin.missingFiles.sections.course') }}
          </h4>
          <a-button size="small" type="primary" ghost @click="go('course-detail')">
            {{ t('admin.missingFiles.goTo') }}
          </a-button>
        </div>
        <ul class="mt-2 flex flex-col gap-1.5 pl-1 list-none m-0">
          <li v-for="(file, i) in report.course_files" :key="i">
            <MissingFileLine :file="file" />
          </li>
        </ul>
      </section>

      <!-- Bài học -->
      <section v-if="report.lessons.length">
        <h4 class="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">
          {{ t('admin.missingFiles.sections.lessons') }} ({{ report.lessons.length }})
        </h4>
        <div class="flex flex-col gap-4">
          <div v-for="chapter in chapters" :key="chapter.chapterId">
            <p class="text-sm font-semibold text-gray-800 mb-2">
              {{ chapter.chapterTitle }}
            </p>
            <div class="flex flex-col gap-2">
              <div
                v-for="lesson in chapter.lessons"
                :key="lesson.lesson_id"
                class="rounded-lg border border-red-100 bg-red-50/40 p-3"
                data-testid="missing-files-lesson"
              >
                <div class="flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <p class="font-medium text-gray-900 truncate">
                      {{ lesson.lesson_title }}
                    </p>
                    <p class="text-xs text-gray-500">
                      {{ t('admin.missingFiles.fileCount', { count: lesson.files.length }) }}
                      <a-tag v-if="!lesson.is_published" class="!ml-2" size="small">
                        {{ t('admin.missingFiles.unpublished') }}
                      </a-tag>
                    </p>
                  </div>
                  <a-button
                    size="small"
                    type="primary"
                    ghost
                    data-testid="missing-files-go-lesson"
                    @click="go(`chapters/${lesson.chapter_id}/lessons-${lesson.lesson_id}`)"
                  >
                    {{ t('admin.missingFiles.goTo') }}
                  </a-button>
                </div>
                <ul class="mt-2 flex flex-col gap-1.5 pl-1 list-none m-0">
                  <li v-for="(file, i) in lesson.files" :key="i">
                    <MissingFileLine :file="file" />
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Tài nguyên khoá học -->
      <section v-if="report.assets.length" class="rounded-lg border border-red-100 bg-red-50/40 p-3">
        <div class="flex items-center justify-between gap-3">
          <h4 class="text-sm font-semibold text-gray-800 m-0">
            {{ t('admin.missingFiles.sections.assets') }} ({{ report.assets.length }})
          </h4>
          <a-button size="small" type="primary" ghost @click="go('resources')">
            {{ t('admin.missingFiles.goTo') }}
          </a-button>
        </div>
        <ul class="mt-2 flex flex-col gap-1.5 pl-1 list-none m-0">
          <li v-for="file in report.assets" :key="file.object_id || ''">
            <MissingFileLine :file="file" />
          </li>
        </ul>
      </section>

      <!-- Video buổi học -->
      <section v-for="room in classrooms" :key="room.classroomId" class="rounded-lg border border-red-100 bg-red-50/40 p-3">
        <div class="flex items-center justify-between gap-3">
          <h4 class="text-sm font-semibold text-gray-800 m-0">
            {{ t('admin.missingFiles.sections.sessionVideos') }} · {{ room.classroomTitle }}
          </h4>
          <a-button size="small" type="primary" ghost @click="go(`classrooms/${room.classroomId}`)">
            {{ t('admin.missingFiles.goTo') }}
          </a-button>
        </div>
        <ul class="mt-2 flex flex-col gap-1.5 pl-1 list-none m-0">
          <li v-for="file in room.files" :key="file.object_id || ''">
            <MissingFileLine :file="file" :extra="file.session_topic" />
          </li>
        </ul>
      </section>
    </div>

    <template #footer>
      <a-button type="primary" @click="open = false">
        {{ t('admin.missingFiles.close') }}
      </a-button>
    </template>
  </a-modal>
</template>
