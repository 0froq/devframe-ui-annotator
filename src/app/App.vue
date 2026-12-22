<script setup lang="ts">
import type { Annotation, AnnotationTarget } from '../shared/types.ts'
import { PAGE_NOTES_KEY } from '../shared/base-path.ts'
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
import DisplayBadge from '@antfu/design/components/Display/DisplayBadge.vue'
import FeedbackEmptyState from '@antfu/design/components/Feedback/FeedbackEmptyState.vue'
import FormTextarea from '@antfu/design/components/Form/FormTextarea.vue'
import LayoutToolbar from '@antfu/design/components/Layout/LayoutToolbar.vue'
import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { connectApi, type PanelApi, type WaiterInfo } from './api.ts'
import { connectPanel, type PanelChannelApi } from './channel.ts'

const api = ref<PanelApi>()
const panel = ref<PanelChannelApi>()
const annotations = ref<Annotation[]>([])
const pendingTarget = ref<AnnotationTarget>()
const comment = ref('')
const picking = ref(false)
const error = ref<string>()
const busy = ref(false)
const route = ref('')
const waiters = ref<WaiterInfo[]>([])
const recipient = ref<string>('')
interface PageNote { id: string, comment: string, number: number, selector?: string, description?: string }
interface ListedNote { id: string, comment: string, description: string, selector?: string, status?: string, failed?: boolean }
const pageNotes = ref<PageNote[]>([])
let poll: ReturnType<typeof setInterval> | undefined

const connectionLabel = computed(() => {
  // A host that only serves the page script has no store. The notes on the page
  // are still listed, so a connection error there is noise.
  if (pageNotes.value.length > 0)
    return ''
  if (error.value)
    return error.value
  if (!api.value)
    return 'connecting'
  return api.value.status() === 'connected' ? '' : api.value.status()
})

/**
 * Every note, in the order it was made. There is no route filter: the panel is
 * its own document, so it cannot read the app page's path, and filtering by its
 * own path hid every note.
 */
const visible = computed(() => annotations.value.filter(item => item.status !== 'resolved'))

/** What the page kept, then what an agent already received. */
const listed = computed<ListedNote[]>(() => {
  if (pageNotes.value.length > 0) {
    return pageNotes.value
      .filter((note): note is PageNote => !!note)
      .map(note => ({ id: note.id, comment: note.comment, description: note.description ?? '', selector: note.selector }))
  }
  return visible.value
    .filter(item => !!item)
    .map(item => ({
      id: item.id,
      comment: item.comment,
      description: item.target?.description ?? '',
      selector: item.target?.selector,
      status: item.status,
      failed: item.delivery?.some(result => !result.ok),
    }))
})

function readPageNotes(): void {
  try {
    const raw = window.localStorage.getItem(PAGE_NOTES_KEY)
    pageNotes.value = raw ? JSON.parse(raw) as PageNote[] : []
  }
  catch {
    pageNotes.value = []
  }
}

const recipientOptions = computed(() => {
  const labels = waiters.value
    .map(waiter => waiter.session)
    .filter((label): label is string => !!label)
  return [...new Set(labels)]
})

async function refreshWaiters(): Promise<void> {
  try {
    waiters.value = await api.value?.waiters() ?? []
  }
  catch {
    waiters.value = []
  }
}

async function attach(): Promise<void> {
  const target = pendingTarget.value
  const text = comment.value.trim()
  if (!target || !text || !api.value || !panel.value)
    return
  busy.value = true
  // The panel is an iframe. Its own `window.location` is the mount path, not the
  // app page the annotation belongs to.
  const where = await panel.value.location().catch(() => ({ pathname: window.location.pathname, href: window.location.href }))
  api.value.add({
    comment: text,
    target,
    route: where.pathname,
    url: where.href,
    ...recipient.value ? { targetSession: recipient.value } : {},
  }).then(() => {
    pendingTarget.value = undefined
    comment.value = ''
    void refreshWaiters()
  }).catch((cause: unknown) => {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }).finally(() => {
    busy.value = false
  })
}

function cancelComment(): void {
  pendingTarget.value = undefined
  comment.value = ''
}

async function resolve(id: string): Promise<void> {
  await api.value?.update(id, { status: 'resolved' })
}

async function remove(id: string): Promise<void> {
  await api.value?.remove(id)
}

async function reveal(note: ListedNote): Promise<void> {
  if (note.selector)
    await panel.value?.highlight(note.selector)
}

onMounted(async () => {
  // First, before anything that can throw. A host without the devframe (Nuxt)
  // has no channel and no store, and the notes on the page still have to list.
  readPageNotes()
  window.addEventListener('storage', readPageNotes)
  const notesTimer = setInterval(readPageNotes, 1000)
  onUnmounted(() => clearInterval(notesTimer))

  try {
    panel.value = connectPanel()
    panel.value.onPicked((target) => {
      pendingTarget.value = target
      picking.value = false
      comment.value = ''
    })
    panel.value.onPickCancelled(() => {
      picking.value = false
    })
    panel.value.onRouteChanged((next) => {
      route.value = next
    })
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }

  try {
    api.value = await connectApi()
    annotations.value = api.value.current()
    route.value = await panel.value?.location().then(where => where.pathname).catch(() => window.location.pathname) ?? route.value
    api.value.subscribe(() => {
      annotations.value = api.value?.current() ?? []
    })
    await refreshWaiters()
    poll = setInterval(() => {
      void refreshWaiters()
    }, 3000)
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
})

onUnmounted(() => {
  window.removeEventListener('storage', readPageNotes)
  if (poll)
    clearInterval(poll)
  if (picking.value)
    void panel.value?.stopPick()
})

watchEffect(() => {
  const pins = visible.value
    .filter(item => item.target?.selector)
    .map((item, index) => ({ id: item.id, selector: item.target.selector, number: index + 1 }))
  void panel.value?.setPins(pins)
})
</script>

<template>
  <main class="bg-base color-base h-screen flex flex-col font-sans text-sm">
    <LayoutToolbar :glass="false" class="h-nav">
      <span class="flex items-center gap-1.5 shrink-0 font-semibold select-none">
        <span class="i-ph-crosshair-duotone text-base color-active" />
        <span>Annotator</span>
      </span>
      <span class="truncate op-fade text-xs select-none">{{ listed.length }} open</span>
      <span class="truncate op-fade text-xs select-none" title="notes kept on the page · annotations the store has">
        page {{ pageNotes.length }} · store {{ visible.length }}
      </span>

      <template #end>
        <span
          class="text-xs op-fade select-none"
          :title="waiters.length > 0 ? 'A waiting agent receives the next annotation' : 'No agent is waiting'"
        >
          {{ waiters.length > 0 ? `${waiters.length} waiting` : 'no agent' }}
        </span>
        <span v-if="connectionLabel" class="text-xs text-error truncate max-w-32" :title="connectionLabel">
          {{ connectionLabel }}
        </span>
      </template>
    </LayoutToolbar>

    <form v-if="pendingTarget" class="px-3 py-2 border-b border-base flex flex-col gap-2" @submit.prevent="attach">
      <div class="flex items-center gap-2 min-w-0">
        <span class="i-ph-cursor-click-duotone color-active shrink-0" />
        <code class="font-mono text-xs truncate">{{ pendingTarget.description }}</code>
        <DisplayBadge v-if="pendingTarget.component?.name" :text="pendingTarget.component.name" class="shrink-0" />
      </div>
      <FormTextarea v-model="comment" :rows="3" :resize="false" placeholder="What should change?" />
      <label v-if="recipientOptions.length > 1" class="flex items-center gap-2 text-xs color-muted">
        Send to
        <select v-model="recipient" class="bg-raised border border-base rounded px-1.5 py-0.5 color-base">
          <option value="">first waiting agent</option>
          <option v-for="option in recipientOptions" :key="option" :value="option">{{ option }}</option>
        </select>
      </label>
      <div class="flex gap-2 justify-end">
        <ActionButton variant="text" size="sm" @click="cancelComment">
          Cancel
        </ActionButton>
        <ActionButton type="submit" variant="primary" size="sm" :disabled="busy || !comment.trim()" :loading="busy">
          Attach
        </ActionButton>
      </div>
    </form>

    <ul v-if="listed.length > 0" class="m-0 p-0 list-none overflow-auto">
      <li
        v-for="(item, index) in listed"
        :key="item.id"
        class="px-3 py-2 border-b border-base flex items-start gap-2"
      >
        <button class="flex-1 min-w-0 flex items-start gap-2 text-left bg-transparent border-0 p-0 color-base cursor-pointer" @click="reveal(item)">
          <span class="font-mono text-xs tabular-nums color-active shrink-0 w-4 text-right">
            {{ item.status === 'resolved' ? '✓' : index + 1 }}
          </span>
          <span class="flex flex-col gap-0.5 min-w-0">
            <span class="truncate">{{ item.comment }}</span>
            <span class="flex items-center gap-1.5 min-w-0">
              <code class="font-mono text-xs op-fade truncate">{{ item.description }}</code>
            </span>
          </span>
        </button>
        <DisplayBadge
          v-if="item.failed"
          text="sink failed"
          color="amber"
          class="shrink-0"
        />
        <span v-if="item.targetSession" class="text-xs op-fade shrink-0">{{ item.targetSession }}</span>
        <ActionButton variant="text" size="sm" @click="resolve(item.id)">
          Resolve
        </ActionButton>
        <ActionButton variant="text" size="sm" @click="remove(item.id)">
          Delete
        </ActionButton>
      </li>
    </ul>

    <FeedbackEmptyState
      v-else
      class="flex-1"
      icon="i-ph:crosshair-duotone"
      title="No notes sent yet"
    >
      <template #hint>
        Notes you keep stay on the page, numbered. Attach one here to hand it to an agent.
      </template>
    </FeedbackEmptyState>
  </main>
</template>
