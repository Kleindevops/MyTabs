<template>
  <div
    v-if="dialogState"
    data-no-selection-translate="true"
    class="fixed inset-0 z-[100] bg-slate-950/75 flex items-center justify-center p-4"
    @click.self="closeDialog(false)"
    @keydown.esc.stop.prevent="closeDialog(false)"
  >
    <div class="w-full max-w-md rounded-2xl modal-surface border border-white/15 shadow-2xl overflow-hidden">
      <!-- Header -->
      <div class="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div class="flex items-center gap-2.5">
          <div
            :class="[
              'w-8 h-8 rounded-xl border flex items-center justify-center shrink-0',
              iconBoxClass
            ]"
          >
            <component :is="iconComponent" :class="['w-4 h-4', iconColorClass]" />
          </div>
          <h3 class="text-sm font-semibold text-white">{{ dialogState.title }}</h3>
        </div>
        <button
          @click="closeDialog(false)"
          class="p-1 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Body -->
      <div class="p-5 space-y-3 text-xs">
        <p
          v-if="dialogState.message"
          class="text-slate-200 leading-relaxed whitespace-pre-line"
        >
          {{ dialogState.message }}
        </p>

        <input
          v-if="dialogState.mode === 'prompt'"
          ref="inputRef"
          v-model="dialogState.inputValue"
          type="text"
          :placeholder="dialogState.placeholder"
          @keydown.enter.prevent="closeDialog(true)"
          class="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
        />
      </div>

      <!-- Footer -->
      <div class="px-5 py-3.5 bg-slate-950/40 border-t border-white/10 flex items-center justify-end gap-2.5">
        <button
          @click="closeDialog(false)"
          class="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
        >
          {{ dialogState.cancelText }}
        </button>
        <button
          ref="confirmBtnRef"
          @click="closeDialog(true)"
          :class="[
            'px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-lg transition-colors',
            confirmBtnClass
          ]"
        >
          {{ dialogState.confirmText }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { AlertTriangle, FolderPlus, Info, Trash2, X } from 'lucide-vue-next'
import { closeDialog, dialogState } from '../utils/dialog'

const inputRef = ref<HTMLInputElement | null>(null)
const confirmBtnRef = ref<HTMLButtonElement | null>(null)

watch(
  () => dialogState.value,
  async (val) => {
    if (!val) return
    await nextTick()
    if (val.mode === 'prompt') {
      inputRef.value?.focus()
      inputRef.value?.select()
    } else {
      confirmBtnRef.value?.focus()
    }
  }
)

const iconComponent = computed(() => {
  if (!dialogState.value) return Info
  if (dialogState.value.mode === 'prompt') return FolderPlus
  if (dialogState.value.variant === 'danger') return Trash2
  if (dialogState.value.variant === 'warning') return AlertTriangle
  return Info
})

const iconBoxClass = computed(() => {
  const v = dialogState.value?.variant
  if (v === 'danger') return 'bg-red-500/15 border-red-400/30'
  if (v === 'warning') return 'bg-amber-500/15 border-amber-400/30'
  return 'bg-blue-500/15 border-blue-400/30'
})

const iconColorClass = computed(() => {
  const v = dialogState.value?.variant
  if (v === 'danger') return 'text-red-400'
  if (v === 'warning') return 'text-amber-300'
  return 'text-blue-400'
})

const confirmBtnClass = computed(() => {
  const v = dialogState.value?.variant
  if (v === 'danger') return 'bg-red-600 hover:bg-red-500 shadow-red-600/25'
  if (v === 'warning') return 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/25'
  return 'bg-blue-600 hover:bg-blue-500 shadow-blue-600/25'
})
</script>
