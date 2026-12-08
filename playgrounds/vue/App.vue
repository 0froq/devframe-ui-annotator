<script setup lang="ts">
import { ref } from 'vue'

const clicks = ref(0)
</script>

<template>
  <div id="root">
    <h1>Vue fixture</h1>
    <button id="cta" data-testid="cta" @click="clicks++">
      Clicks: {{ clicks }}
    </button>
  </div>
</template>
