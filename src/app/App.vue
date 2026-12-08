<script setup lang="ts">
import type { Annotation, AnnotationTarget } from '../shared/types.ts'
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
let poll: ReturnType<typeof setInterval> | undefined

const connectionLabel = computed(() => {
  if (error.value)
    return error.value
  if (!api.value)
    return 'connecting'
  return api.value.status() === 'connected' ? '' : api.value.status()
})

const openCount = computed(() => annotations.value.filter(item => item.status !== 'resolved').length)

/** Pins belong to the page they were picked on. Another route's pins would float. */
const visible = computed(() => annotations.value.filter(item => item.route === route.value))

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

async function togglePicking(): Promise<void> {
  if (!panel.value)
    return
  const next = !picking.value
  // Flip first. The channel call waits for the page script's handshake, and a
  // button that does nothing for a second reads as broken.
  picking.value = next
  try {
    if (next)
      await panel.value.startPick()
    else
      await panel.value.stopPick()
  }
  catch (cause) {
    picking.value = !next
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
}

async function resolve(id: string): Promise<void> {
  await api.value?.update(id, { status: 'resolved' })
}

async function remove(id: string): Promise<void> {
  await api.value?.remove(id)
}

async function reveal(annotation: Annotation): Promise<void> {
  await panel.value?.highlight(annotation.target.selector)
}

onMounted(async () => {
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

  try {
    api.value = await connectApi()
    annotations.value = api.value.current()
    route.value = await panel.value.location().then(where => where.pathname).catch(() => window.location.pathname)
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
  if (poll)
    clearInterval(poll)
})

watchEffect(() => {
  const pins = visible.value
    .filter(item => item.status !== 'resolved')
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
      <span class="truncate op-fade text-xs select-none">{{ openCount }} open</span>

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
        <ActionButton
          :variant="picking ? 'primary' : 'action'"
          size="sm"
          icon="i-ph:crosshair-duotone"
          @click="togglePicking"
        >
          {{ picking ? 'Stop' : 'Pick' }}
        </ActionButton>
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

    <ul v-if="annotations.length > 0" class="m-0 p-0 list-none overflow-auto">
      <li
        v-for="(item, index) in annotations"
        :key="item.id"
        class="px-3 py-2 border-b border-base flex items-start gap-2"
        :class="{ 'op50': item.status === 'resolved' || item.route !== route }"
      >
        <button class="flex-1 min-w-0 flex items-start gap-2 text-left bg-transparent border-0 p-0 color-base cursor-pointer" @click="reveal(item)">
          <span class="font-mono text-xs tabular-nums color-active shrink-0 w-4 text-right">
            {{ item.status === 'resolved' ? '✓' : index + 1 }}
          </span>
          <span class="flex flex-col gap-0.5 min-w-0">
            <span class="truncate">{{ item.comment }}</span>
            <span class="flex items-center gap-1.5 min-w-0">
              <code class="font-mono text-xs op-fade truncate">{{ item.target.description }}</code>
              <code v-if="item.route !== route" class="font-mono text-xs op-mute truncate">{{ item.route }}</code>
            </span>
          </span>
        </button>
        <DisplayBadge
          v-if="item.delivery?.some(result => !result.ok)"
          text="sink failed"
          color="amber"
          class="shrink-0"
        />
        <span v-if="item.targetSession" class="text-xs op-fade shrink-0">{{ item.targetSession }}</span>
        <ActionButton v-if="item.status !== 'resolved'" variant="text" size="sm" @click="resolve(item.id)">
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
      title="Nothing pinned yet"
    >
      <template #hint>
        Press Pick, then click an element in the app.
      </template>
    </FeedbackEmptyState>
  </main>
</template>
