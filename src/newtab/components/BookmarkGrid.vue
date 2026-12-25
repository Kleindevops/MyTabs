<template>
  <div class="w-full max-w-5xl mx-auto px-4 py-2 select-none relative group/grid" @wheel="handleWheel">
    <!-- Floating Left Navigation Arrow (shown when on page > 1, or can step back to previous category) -->
    <button
      v-if="totalPages > 1 && currentPage > 1"
      @click="prevPage"
      @dragover.prevent="handleDragOverArrow('prev')"
      @dragleave="handleDragLeaveArrow"
      title="上一页 (可滑动鼠标滚轮 / 按键盘 ← 键)"
      class="absolute -left-2 sm:-left-6 md:-left-10 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900/75 hover:bg-slate-800 text-white/70 hover:text-white border border-white/15 hover:border-white/30 backdrop-blur-md shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95"
    >
      <ChevronLeft class="w-5 h-5" />
    </button>

    <!-- Floating Left "Previous Category" Arrow (shown on first page when a previous category exists) -->
    <button
      v-else-if="hasPrevCategory"
      @click="emit('switch-category', 'prev')"
      title="上一个分类"
      class="absolute -left-2 sm:-left-6 md:-left-10 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900/60 hover:bg-slate-800 text-white/45 hover:text-white border border-white/10 hover:border-white/25 backdrop-blur-md shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95"
    >
      <ChevronsLeft class="w-5 h-5" />
    </button>

    <!-- Floating Right Navigation Arrow (shown when not on last page) -->
    <button
      v-if="totalPages > 1 && currentPage < totalPages"
      @click="nextPage"
      @dragover.prevent="handleDragOverArrow('next')"
      @dragleave="handleDragLeaveArrow"
      title="下一页 (可滑动鼠标滚轮 / 按键盘 → 键)"
      class="absolute -right-2 sm:-right-6 md:-right-10 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900/75 hover:bg-slate-800 text-white/70 hover:text-white border border-white/15 hover:border-white/30 backdrop-blur-md shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95"
    >
      <ChevronRight class="w-5 h-5" />
    </button>

    <!-- Floating Right "Next Category" Arrow (shown when current category has no further page) -->
    <button
      v-else-if="hasNextCategory"
      @click="emit('switch-category', 'next')"
      title="下一个分类"
      class="absolute -right-2 sm:-right-6 md:-right-10 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900/60 hover:bg-slate-800 text-white/45 hover:text-white border border-white/10 hover:border-white/25 backdrop-blur-md shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95"
    >
      <ChevronsRight class="w-5 h-5" />
    </button>

    <!-- Grid Container with minimum height to avoid vertical layout jumping -->
    <div class="min-h-[290px] md:min-h-[310px] flex flex-col justify-start">
      <!-- Grid: 8 columns on md/lg to guarantee 3 rows x 8 icons = 24 items per page -->
      <div class="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-y-5 gap-x-2 sm:gap-x-3 md:gap-x-4 justify-items-center">
        <!-- Bookmark Cards -->
        <div
          v-for="(bm, index) in pagedBookmarks"
          :key="bm.id"
          :id="'grid-bookmark-' + bm.id"
          :draggable="true"
          @dragstart="handleDragStart($event, bm, index)"
          @dragend="handleDragEnd"
          @dragover.prevent="handleDragOver($event, bm)"
          @dragleave="handleDragLeave($event, bm)"
          @drop="handleDrop($event, bm)"
          class="group relative flex flex-col items-center cursor-pointer cursor-grab active:cursor-grabbing w-20 transition-all duration-300 hover:scale-105 active:scale-95"
          :class="[
            draggingBmId === bm.id ? 'opacity-30 scale-90' : '',
            dragOverBmId === bm.id && draggingBmId !== bm.id ? 'scale-110 ring-2 ring-blue-400/80 rounded-2xl bg-blue-500/15 shadow-xl' : '',
            highlightedBmId === bm.id ? 'scale-110 z-30' : ''
          ]"
          @click="openBookmark(bm)"
          @contextmenu.prevent="$emit('contextmenu', $event, bm)"
        >
          <!-- Floating "📍 在这里" Pointer Pill when highlighted -->
          <div
            v-if="highlightedBmId === bm.id"
            class="absolute -top-7 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-[10px] font-bold shadow-xl border border-white/30 animate-bounce flex items-center space-x-1 whitespace-nowrap z-40"
          >
            <MapPin class="w-3 h-3 text-amber-300" />
            <span>在这里</span>
          </div>

          <!-- Icon Container (Squircle) -->
          <div
            class="w-14 h-14 md:w-16 md:h-16 rounded-2xl md:rounded-3xl flex items-center justify-center transition-all duration-300 relative overflow-hidden pointer-events-none select-none"
            :class="[
              highlightedBmId === bm.id
                ? 'ring-4 ring-blue-400 ring-offset-2 ring-offset-slate-900 shadow-[0_0_35px_rgba(59,130,246,0.95)]'
                : (!bm.bgColor || bm.bgColor === 'transparent'
                    ? (isSmallIcon(bm)
                        ? 'bg-white/15 hover:bg-white/25 border border-white/20 shadow-md'
                        : (bm.icon && !failedIconMap[bm.id] ? 'bg-transparent border border-transparent hover:bg-white/10 hover:border-white/20' : 'bg-white/10 hover:bg-white/20 border border-white/20 shadow-lg')
                      )
                    : 'border border-white/20 shadow-lg group-hover:shadow-2xl'
                  )
            ]"
            :style="bm.bgColor && bm.bgColor !== 'transparent' ? { backgroundColor: bm.bgColor } : {}"
          >
            <!-- Ping Ripple Effect when highlighted -->
            <div
              v-if="highlightedBmId === bm.id"
              class="absolute -inset-2 rounded-2xl md:rounded-3xl bg-blue-400/40 border-2 border-blue-400 animate-ping pointer-events-none"
            ></div>

            <!-- Favicon or Initial Character -->
            <img
              v-if="bm.icon && !failedIconMap[bm.id]"
              :src="bm.icon"
              :alt="bm.title"
              draggable="false"
              :class="[
                'object-contain transition-transform group-hover:scale-110 pointer-events-none select-none',
                isSmallIcon(bm)
                  ? 'w-7 h-7 sm:w-8 sm:h-8 max-w-[32px] max-h-[32px] drop-shadow-sm'
                  : 'w-10 h-10 md:w-12 md:h-12 rounded-xl'
              ]"
              @load="handleIconLoaded(bm.id, $event)"
              @error="failedIconMap[bm.id] = bm.icon || ''"
            />
            <span v-else class="text-xl md:text-2xl font-bold text-white tracking-wider drop-shadow-md pointer-events-none select-none">
              {{ bm.title ? bm.title.slice(0, 1).toUpperCase() : 'W' }}
            </span>

            <!-- Local App / Protocol shortcut badge -->
            <span
              v-if="isLocalAppShortcut(bm)"
              title="本机软件 / 协议快捷启动"
              class="absolute bottom-1 left-1 px-1 py-0.2 bg-sky-900/90 border border-sky-400/40 rounded text-[8px] text-sky-200 font-mono shadow-sm pointer-events-none select-none"
            >
              本地
            </span>

            <!-- Incognito tag if private -->
            <span
              v-if="isPrivateBookmark(bm)"
              title="以无痕模式打开 (底层物理零记录，关闭即焚)"
              class="absolute bottom-1 right-1 px-1 py-0.2 bg-purple-900/90 border border-purple-400/40 rounded text-[8px] text-purple-200 font-mono shadow-sm pointer-events-none select-none"
            >
              无痕
            </span>
          </div>

          <!-- Title Underneath (e.g. github) -->
          <span class="mt-2 text-xs font-medium text-white/90 group-hover:text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)] text-center truncate w-full px-1 pointer-events-none select-none">
            {{ bm.title }}
          </span>
        </div>

        <!-- Add Bookmark Button (Only placed on the last page) -->
        <div
          v-if="isAddOnThisPage"
          @click="$emit('add-bookmark')"
          class="group flex flex-col items-center cursor-pointer w-20 transition-transform duration-200 hover:scale-105 active:scale-95"
          title="添加网站"
        >
          <div class="w-14 h-14 md:w-16 md:h-16 rounded-2xl md:rounded-3xl bg-white/10 hover:bg-white/20 flex items-center justify-center border border-white/20 transition-all duration-300 shadow-md">
            <Plus class="w-6 h-6 text-white/70 group-hover:text-white transition-colors" />
          </div>
          <span class="mt-2 text-xs font-medium text-white/70 group-hover:text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)] text-center">
            添加
          </span>
        </div>
      </div>
    </div>

    <!-- Bottom Pagination Dots & Arrows Pill (Only visible when totalPages > 1) -->
    <div v-if="totalPages > 1" class="flex items-center justify-center space-x-2 mt-2 z-20">
      <div class="flex items-center space-x-1.5 px-3 py-1 rounded-full glass-panel-light border border-white/15 backdrop-blur-md shadow-md">
        <!-- Prev Button (page 1 → step into previous category) -->
        <button
          @click="currentPage <= 1 ? emit('switch-category', 'prev') : prevPage()"
          :disabled="currentPage > 1 ? false : !hasPrevCategory"
          :title="currentPage > 1 ? '上一页' : '上一个分类'"
          class="p-1 rounded-full text-white/60 hover:text-white disabled:opacity-20 disabled:hover:text-white/60 transition-colors"
        >
          <ChevronLeft class="w-3.5 h-3.5" />
        </button>

        <!-- Page Indicator Dots -->
        <div class="flex items-center space-x-1.5 px-1">
          <button
            v-for="p in totalPages"
            :key="p"
            @click="goToPage(p)"
            @dragover.prevent="handleDragOverPage(p)"
            @dragleave="handleDragLeavePage"
            :title="`第 ${p} 页 (可拖拽图标至此处翻页)`"
            :class="[
              'h-2 rounded-full transition-all duration-300 cursor-pointer',
              currentPage === p
                ? 'w-6 bg-blue-500 shadow-sm shadow-blue-500/50'
                : 'w-2 bg-white/30 hover:bg-white/60'
            ]"
          />
        </div>

        <!-- Next Button (last page → step into next category) -->
        <button
          @click="currentPage >= totalPages ? emit('switch-category', 'next') : nextPage()"
          :disabled="currentPage < totalPages ? false : !hasNextCategory"
          :title="currentPage < totalPages ? '下一页' : '下一个分类'"
          class="p-1 rounded-full text-white/60 hover:text-white disabled:opacity-20 disabled:hover:text-white/60 transition-colors"
        >
          <ChevronRight class="w-3.5 h-3.5" />
        </button>

        <!-- Page Text for larger page counts -->
        <span v-if="totalPages > 5" class="text-[10px] font-mono text-white/50 pl-1">
          {{ currentPage }}/{{ totalPages }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { Plus, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MapPin } from 'lucide-vue-next'
import type { BookmarkItem, CategoryItem } from '../../shared/types'
import { isSmallFavicon, isCustomProtocolUrl, launchExternalProtocol } from '../../shared/favicon'
import { showConfirm } from '../utils/dialog'

const props = defineProps<{
  bookmarks: BookmarkItem[]
  categories?: CategoryItem[]
  activeCategoryId?: string
  isInVault?: boolean
}>()

const emit = defineEmits<{
  (e: 'add-bookmark'): void
  (e: 'contextmenu', ev: MouseEvent, bm: BookmarkItem): void
  (e: 'drag-start', bm: BookmarkItem): void
  (e: 'drag-end'): void
  (e: 'reorder', payload: { fromId: string; toId: string }): void
  (e: 'switch-category', dir: 'prev' | 'next'): void
}>()

// 3 rows x 8 icons = 24 items per page
const PAGE_SIZE = 24
const currentPage = ref(1)

const draggingBmId = ref<string | null>(null)
const dragOverBmId = ref<string | null>(null)
const highlightedBmId = ref<string | null>(null)
let highlightTimer: any = null
const smallIconMap = ref<Record<string, boolean>>({})
const failedIconMap = ref<Record<string, string>>({})

// 图标地址变化（用户重新选择/抓取）后清除旧的失败标记，避免新图标被永久判死只显示首字
watch(
  () => (props.bookmarks || []).map(b => `${b.id}|${b.icon || ''}`).join('\n'),
  () => {
    const valid = new Set((props.bookmarks || []).map(b => `${b.id}|${b.icon || ''}`))
    for (const key of Object.keys(failedIconMap.value)) {
      if (!valid.has(`${key}|${failedIconMap.value[key]}`)) {
        delete failedIconMap.value[key]
      }
    }
  }
)

const privateCategoryIdSet = computed(() => {
  return new Set(
    (props.categories || [])
      .filter(c => c.isPrivate || c.id === 'cat-vault')
      .map(c => c.id)
  )
})

// Total pages needed: total slots = bookmarks + 1 ("添加" button)
const totalPages = computed(() => {
  const totalItems = (props.bookmarks || []).length + 1
  return Math.max(1, Math.ceil(totalItems / PAGE_SIZE))
})

// Current page bookmarks
const pagedBookmarks = computed(() => {
  const list = props.bookmarks || []
  const start = (currentPage.value - 1) * PAGE_SIZE
  return list.slice(start, start + PAGE_SIZE)
})

// Visible category sequence (already isolated by App: regular vs personal space only)
const categoryOrder = computed(() => (props.categories || []).map(c => c.id))

const activeIndex = computed(() => categoryOrder.value.indexOf(props.activeCategoryId || ''))

// Whether the browsing can step out of this category: when the current category has no
// further page (bookmarks do not fill the next page), move into the neighbouring category.
const hasNextCategory = computed(() => activeIndex.value !== -1 && activeIndex.value < categoryOrder.value.length - 1)
const hasPrevCategory = computed(() => activeIndex.value > 0)

// Unified "advance one step" / "go back one step": page first, then category.
function stepForward() {
  if (currentPage.value < totalPages.value) {
    nextPage()
    return
  }
  if (hasNextCategory.value) {
    emit('switch-category', 'next')
  }
}

function stepBackward() {
  if (currentPage.value > 1) {
    prevPage()
    return
  }
  if (hasPrevCategory.value) {
    emit('switch-category', 'prev')
  }
}

// The "添加" button is always placed at the end of the items list on the last page
const isAddOnThisPage = computed(() => {
  return currentPage.value === totalPages.value
})

// Reset to page 1 whenever category changes
watch(() => props.activeCategoryId, () => {
  currentPage.value = 1
})

// Clamp currentPage if bookmarks are deleted
watch(totalPages, (newTotal) => {
  if (currentPage.value > newTotal) {
    currentPage.value = Math.max(1, newTotal)
  }
})

function prevPage() {
  if (currentPage.value > 1) {
    currentPage.value--
  }
}

function nextPage() {
  if (currentPage.value < totalPages.value) {
    currentPage.value++
  }
}

function goToPage(page: number) {
  if (page >= 1 && page <= totalPages.value) {
    currentPage.value = page
  }
}

// Mouse wheel page flipping with debounce (continues into the next category on the last page)
let lastWheelTime = 0
function handleWheel(e: WheelEvent) {
  const canGoForward = currentPage.value < totalPages.value || hasNextCategory.value
  const canGoBack = currentPage.value > 1 || hasPrevCategory.value
  if (!canGoForward && !canGoBack) return
  const now = Date.now()
  if (now - lastWheelTime < 240) return

  const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
  if (delta > 25) {
    if (canGoForward) {
      stepForward()
      lastWheelTime = now
    }
  } else if (delta < -25) {
    if (canGoBack) {
      stepBackward()
      lastWheelTime = now
    }
  }
}

// Keyboard arrow key navigation (page first, then neighbouring category)
function handleKeydown(e: KeyboardEvent) {
  const activeEl = document.activeElement
  const tag = (activeEl?.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea' || (activeEl as HTMLElement)?.isContentEditable) {
    return
  }

  if (e.key === 'ArrowLeft') {
    stepBackward()
  } else if (e.key === 'ArrowRight') {
    stepForward()
  }
}

// Drag over pagination controls to flip pages
let dragPageHoverTimer: any = null
function handleDragOverPage(p: number) {
  if (dragPageHoverTimer) clearTimeout(dragPageHoverTimer)
  dragPageHoverTimer = setTimeout(() => {
    goToPage(p)
  }, 350)
}

function handleDragLeavePage() {
  if (dragPageHoverTimer) {
    clearTimeout(dragPageHoverTimer)
    dragPageHoverTimer = null
  }
}

function handleDragOverArrow(dir: 'prev' | 'next') {
  if (dragPageHoverTimer) clearTimeout(dragPageHoverTimer)
  dragPageHoverTimer = setTimeout(() => {
    if (dir === 'prev') prevPage()
    else nextPage()
  }, 350)
}

function handleDragLeaveArrow() {
  if (dragPageHoverTimer) {
    clearTimeout(dragPageHoverTimer)
    dragPageHoverTimer = null
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (dragPageHoverTimer) clearTimeout(dragPageHoverTimer)
  if (highlightTimer) clearTimeout(highlightTimer)
})

function handleIconLoaded(id: string, ev: Event) {
  const img = ev.target as HTMLImageElement
  if (img && img.naturalWidth > 0 && img.naturalWidth <= 48) {
    smallIconMap.value[id] = true
  }
}

function isSmallIcon(bm: BookmarkItem): boolean {
  if (smallIconMap.value[bm.id]) return true
  return isSmallFavicon(bm.icon)
}

function handleDragStart(e: DragEvent, bm: BookmarkItem, indexOnPage: number) {
  draggingBmId.value = bm.id
  const globalIndex = (currentPage.value - 1) * PAGE_SIZE + indexOnPage
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'copyMove'
    e.dataTransfer.setData('application/json', JSON.stringify({
      bookmarkId: bm.id,
      sourceCategoryId: bm.categoryId,
      index: globalIndex
    }))
    e.dataTransfer.setData('text/plain', bm.id)
  }
  emit('drag-start', bm)
}

function handleDragEnd() {
  draggingBmId.value = null
  dragOverBmId.value = null
  emit('drag-end')
}

function handleDragOver(e: DragEvent, bm: BookmarkItem) {
  if (draggingBmId.value && draggingBmId.value !== bm.id) {
    dragOverBmId.value = bm.id
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move'
    }
  }
}

function handleDragLeave(e: DragEvent, bm: BookmarkItem) {
  if (dragOverBmId.value === bm.id) {
    dragOverBmId.value = null
  }
}

function handleDrop(e: DragEvent, targetBm: BookmarkItem) {
  const sourceId = draggingBmId.value
  dragOverBmId.value = null
  draggingBmId.value = null

  if (sourceId && sourceId !== targetBm.id) {
    emit('reorder', { fromId: sourceId, toId: targetBm.id })
  }
}

function isLocalAppShortcut(bm: BookmarkItem): boolean {
  return bm.itemType === 'app' || isCustomProtocolUrl(bm.url)
}

function isPrivateBookmark(bm: BookmarkItem): boolean {
  if (bm.openInIncognito) return true
  if (bm.categoryId === 'cat-vault') return true
  if (privateCategoryIdSet.value.has(bm.categoryId)) return true
  return false
}

function openBookmark(bm: BookmarkItem) {
  if (!bm?.url) return
  if (isCustomProtocolUrl(bm.url)) {
    launchExternalProtocol(bm.url)
    return
  }
  if (isPrivateBookmark(bm)) {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: 'OPEN_INCOGNITO', url: bm.url }, async (res) => {
        if (res && res.isAllowed === false && !sessionStorage.getItem('mytabs_incognito_guide_shown')) {
          sessionStorage.setItem('mytabs_incognito_guide_shown', '1')
          const go = await showConfirm({
            title: '个人空间多标签页合并提示',
            message: '为了让个人空间的所有网址能够【共用同一个隐藏/无痕浏览器窗口】（并在该窗口中打开多个标签页），需要您在 Chrome 扩展管理中开启一次「在无痕模式下启用」开关。\n\n开启后即可实现多标签自动合并共用窗口！是否立即前往扩展管理页面开启？',
            confirmText: '前往开启',
            cancelText: '暂不开启',
            variant: 'info'
          })
          if (go && chrome.tabs?.create) {
            chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id })
          }
        }
      })
      return
    }
  }
  window.open(bm.url, '_blank')
}

function locateBookmark(bmId: string) {
  const list = props.bookmarks || []
  const index = list.findIndex(b => b.id === bmId)
  if (index !== -1) {
    const targetPage = Math.floor(index / PAGE_SIZE) + 1
    currentPage.value = targetPage
    highlightedBmId.value = bmId

    if (highlightTimer) clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => {
      highlightedBmId.value = null
    }, 3500)

    nextTick(() => {
      const el = document.getElementById(`grid-bookmark-${bmId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
    })
  }
}

defineExpose({
  locateBookmark,
  goToPage,
  currentPage
})
</script>
