<script setup lang="ts">
import { withBase } from "vitepress";

const src = withBase("/session-hub-promo-zh.mp4");
</script>

<template>
  <video
    controls
    playsinline
    preload="metadata"
    style="width: 100%; border-radius: 12px"
    :src="src"
  />
</template>