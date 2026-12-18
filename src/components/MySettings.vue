<script setup lang="ts">
import { useConfig } from "../main";

const cfg = useConfig()
</script>

<template>
  <div class="q-px-lg plugin-base">
    <div>
      <label>
        <input type="checkbox" v-model="cfg.homeWallpaper" /> Home Wallpaper
      </label>
      <p class="text-caption q-ml-md q-mt-none">
        Sync the active Omarchy wallpaper to Cider's Home Wallpaper when no custom background is set. Turning this off removes the Omarchy-synced background.
      </p>
    </div>
  </div>
</template>

<style scoped></style>
