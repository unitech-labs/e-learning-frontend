<script setup lang="ts">
import type { MissingFile } from '~/types/missing-files.type'
import { missingFileMeta, missingFileName } from '~/utils/missingFiles'

// Một dòng file đã mất: loại + tên file gốc (nếu còn) + định dạng / dung lượng / thời lượng.
const props = defineProps<{
  file: MissingFile
  extra?: string
}>()

const { t } = useI18n()

const ICONS: Record<MissingFile['kind'], string> = {
  course_thumbnail: 'solar:gallery-bold-duotone',
  course_preview_video: 'solar:play-circle-bold-duotone',
  lesson_video: 'solar:play-circle-bold-duotone',
  lesson_thumbnail: 'solar:gallery-bold-duotone',
  lesson_material: 'solar:document-text-bold-duotone',
  course_asset: 'solar:folder-with-files-bold-duotone',
  session_video: 'solar:play-circle-bold-duotone',
}

const name = computed(() => missingFileName(props.file))
const meta = computed(() => missingFileMeta(props.file))
</script>

<template>
  <div class="flex items-start gap-2 text-sm" data-testid="missing-file-line">
    <Icon :name="ICONS[file.kind]" size="18" class="text-red-500 mt-0.5 flex-shrink-0" />
    <div class="min-w-0">
      <span class="text-gray-700">{{ t(`admin.missingFiles.kinds.${file.kind}`) }}</span>
      <span v-if="extra" class="text-gray-500"> · {{ extra }}</span>
      <span v-if="name" class="font-semibold text-gray-900 break-all">: {{ name }}</span>
      <span v-else class="text-gray-400 italic"> ({{ t('admin.missingFiles.noName') }})</span>
      <span v-if="meta.length" class="ml-2 text-xs text-gray-500 whitespace-nowrap">{{ meta.join(' · ') }}</span>
    </div>
  </div>
</template>
