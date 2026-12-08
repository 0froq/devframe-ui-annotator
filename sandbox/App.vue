<script setup lang="ts">
import { ref } from 'vue'

const email = ref('')
const clicks = ref(0)
const rows = ref([
  { id: 1, name: 'Ada Lovelace', status: 'active' },
  { id: 2, name: 'Grace Hopper', status: 'invited' },
  { id: 3, name: 'Alan Turing', status: 'inactive' },
])

function remove(id: number): void {
  rows.value = rows.value.filter(row => row.id !== id)
}
</script>

<template>
  <main class="page">
    <h1>Annotator sandbox</h1>
    <p class="lede">Every element here is a candidate. Start picking in the dock, then click one.</p>

    <section class="card">
      <h2>Primary action</h2>
      <button class="btn primary" data-testid="save" @click="clicks++">
        Save changes
      </button>
      <span class="counter">clicked {{ clicks }}×</span>
    </section>

    <section class="card">
      <h2>Form</h2>
      <label class="field">
        Email
        <input v-model="email" type="email" placeholder="you@example.com">
      </label>
      <button class="btn ghost" type="button" @click="email = ''">
        Clear
      </button>
    </section>

    <section class="card">
      <h2>Table</h2>
      <table>
        <thead>
          <tr><th>Name</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <td>{{ row.name }}</td>
            <td><span class="badge" :data-status="row.status">{{ row.status }}</span></td>
            <td><button class="link" @click="remove(row.id)">remove</button></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="card">
      <h2>Scroll container</h2>
      <div class="scroller">
        <p v-for="n in 20" :key="n">Line {{ n }} — pins should follow when this box scrolls.</p>
      </div>
    </section>
  </main>
</template>

<style>
body { margin: 0; font: 15px/1.6 system-ui, sans-serif; color: #1b1e25; background: #f6f7f9; }
.page { max-width: 720px; margin: 0 auto; padding: 32px 24px 120px; }
.lede { color: #5b6270; }
.card { background: #fff; border: 1px solid #e3e6ea; border-radius: 10px; padding: 16px 18px; margin: 16px 0; }
.card h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: #7b8291; margin: 0 0 12px; }
.btn { font: inherit; padding: 7px 14px; border-radius: 7px; border: 1px solid #cdd3db; background: #fff; cursor: pointer; }
.btn.primary { background: #4653d8; border-color: #4653d8; color: #fff; font-weight: 600; }
.btn.ghost { color: #4653d8; }
.counter { margin-left: 10px; color: #7b8291; font-size: 13px; }
.field { display: grid; gap: 6px; font-size: 13px; color: #5b6270; margin-bottom: 12px; }
.field input { font: inherit; padding: 7px 10px; border: 1px solid #cdd3db; border-radius: 7px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { text-align: left; font-size: 12px; color: #7b8291; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
td, th { padding: 8px 6px; border-bottom: 1px solid #eef0f3; }
.badge { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #eef0f3; }
.badge[data-status='active'] { background: #e2f6ec; color: #1a7f4b; }
.badge[data-status='invited'] { background: #fff3d6; color: #8a6100; }
.badge[data-status='inactive'] { background: #f3e6e6; color: #9c3b3b; }
.link { font: inherit; background: none; border: 0; color: #4653d8; cursor: pointer; padding: 0; }
.scroller { max-height: 140px; overflow: auto; border: 1px dashed #d7dbe1; border-radius: 8px; padding: 0 12px; }
.scroller p { margin: 6px 0; }
</style>
