<script setup lang="ts">
import type { Annotation, AnnotationTarget } from '../shared/types.ts'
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
const route = ref(window.location.pathname)
const waiters = ref<WaiterInfo[]>([])
const recipient = ref<string>('')
let poll: ReturnType<typeof setInterval> | undefined

const connectionLabel = computed(() => {
  if (error.value)
    return error.value
  if (!api.value)
    return 'connecting…'
  return api.value.status() === 'connected' ? 'connected' : api.value.status()
})

const openCount = computed(() => annotations.value.filter(item => item.status !== 'resolved').length)

/** Pins belong to the page they were picked on; another route's pins would float. */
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
  // The panel is an iframe: its own `window.location` is the mount path, not the
  // app page the annotation belongs to.
  const where = await panel.value.location().catch(() => ({ pathname: window.location.pathname, href: window.location.href }))
  api.value.add({
    comment: text,
    target,
    route: where.pathname,
    url: where.href,
    ...recipient.value ? { targetSession: recipient.value } : {},
  }).then(() => {
    void refreshWaiters()
    pendingTarget.value = undefined
    comment.value = ''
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
  // Flip first: the channel call waits for the page script's handshake, and a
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
  <main class="panel">
    <header class="bar">
      <button class="pick" :class="{ on: picking }" @click="togglePicking">
        {{ picking ? 'Stop picking' : 'Start picking' }}
      </button>
      <span class="count">{{ openCount }} open</span>
      <span class="waiters" :title="waiters.length > 0 ? 'A waiting agent will receive the next annotation' : 'No agent is waiting right now'">
        {{ waiters.length > 0 ? `${waiters.length} waiting` : 'nobody waiting' }}
      </span>
      <span class="status" :class="{ bad: !!error }">{{ connectionLabel }}</span>
    </header>

    <form v-if="pendingTarget" class="compose" @submit.prevent="attach">
      <p class="where">{{ pendingTarget.description }}</p>
      <textarea v-model="comment" rows="3" placeholder="What is wrong with this element?" />
      <label v-if="recipientOptions.length > 1" class="who">
        Send to
        <select v-model="recipient">
          <option value="">first waiting agent</option>
          <option v-for="option in recipientOptions" :key="option" :value="option">{{ option }}</option>
        </select>
      </label>
      <div class="row">
        <button type="button" class="ghost" @click="cancelComment">Cancel</button>
        <button type="submit" :disabled="busy || !comment.trim()">Attach</button>
      </div>
    </form>

    <ul class="list">
      <li v-for="item in annotations" :key="item.id" :class="[item.status, { other: item.route !== route }]">
        <button class="reveal" @click="reveal(item)">
          <span class="num">{{ item.status === 'resolved' ? '✓' : annotations.indexOf(item) + 1 }}</span>
          <span class="text">{{ item.comment }}</span>
          <code class="target">{{ item.target.description }}</code>
        </button>
        <code v-if="item.route !== route" class="route">{{ item.route }}</code>
        <span v-if="item.targetSession" class="who-label">→ {{ item.targetSession }}</span>
        <span v-if="item.delivery?.some(result => !result.ok)" class="warn">sink failed</span>
        <button v-if="item.status !== 'resolved'" class="ghost" @click="resolve(item.id)">Resolve</button>
        <button class="ghost" @click="remove(item.id)">Delete</button>
      </li>
    </ul>

    <p v-if="annotations.length === 0" class="empty">No annotations yet. Start picking, then click an element in the app.</p>
  </main>
</template>

<style scoped>
.panel { font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; color: #e8e8ea; background: #15171c; min-height: 100vh; display: flex; flex-direction: column; }
.bar { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-bottom: 1px solid #262a33; position: sticky; top: 0; background: inherit; }
.pick { font: inherit; font-weight: 600; padding: 5px 10px; border-radius: 6px; border: 1px solid #3a3f4b; background: #22262e; color: inherit; cursor: pointer; }
.pick.on { background: #7c6bff; border-color: #7c6bff; color: #0b0e13; }
.count { color: #9aa0ad; }
.status { margin-left: auto; color: #6f7684; font-size: 12px; }
.status.bad { color: #ff7b72; }
.compose { padding: 12px; border-bottom: 1px solid #262a33; display: grid; gap: 8px; }
.where { margin: 0; font: 600 12px/1.4 ui-monospace, monospace; color: #4dd4ac; }
textarea { width: 100%; box-sizing: border-box; font: inherit; padding: 8px; border-radius: 6px; border: 1px solid #333845; background: #1b1e25; color: inherit; resize: vertical; }
.row { display: flex; gap: 8px; justify-content: flex-end; }
button { font: inherit; cursor: pointer; }
.row > button[type='submit'] { padding: 5px 12px; border-radius: 6px; border: 1px solid #7c6bff; background: #7c6bff; color: #0b0e13; font-weight: 600; }
.row > button[type='submit']:disabled { opacity: .45; cursor: default; }
.ghost { padding: 3px 8px; border-radius: 6px; border: 1px solid #333845; background: transparent; color: #b9bfca; }
.list { list-style: none; margin: 0; padding: 0; overflow: auto; }
.list li { display: flex; gap: 8px; align-items: center; padding: 8px 12px; border-bottom: 1px solid #1e222a; }
.list li.resolved { opacity: .55; }
.reveal { flex: 1; display: flex; gap: 8px; align-items: baseline; text-align: left; background: transparent; border: 0; color: inherit; padding: 0; }
.num { width: 18px; height: 18px; border-radius: 50%; background: #7c6bff; color: #0b0e13; font: 700 10px/18px ui-monospace, monospace; text-align: center; flex: none; }
.list li.resolved .num { background: #3a3f4b; color: #b9bfca; }
.text { flex: 1; }
.target { color: #6f7684; font-size: 11px; }
.warn { color: #ffb020; font-size: 11px; }
.waiters { color: #4dd4ac; font-size: 11px; }
.who { display: flex; gap: 6px; align-items: center; color: #9aa0ad; font-size: 12px; }
.who select { font: inherit; background: #1b1e25; color: inherit; border: 1px solid #333845; border-radius: 6px; padding: 2px 6px; }
.list li.other { opacity: .5; }
.route, .who-label { color: #6f7684; font-size: 11px; }
.empty { padding: 20px 12px; color: #6f7684; }
</style>
