<!-- 通用加载圈：内联 SVG 圆环旋转，品牌墨绿，支持尺寸/反白 -->
<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: number
    /** 深色底上使用反白圈 */
    light?: boolean
    label?: string
  }>(),
  { size: 18, light: false, label: '加载中' },
)
</script>

<template>
  <span class="spin-wrap" :style="{ width: size + 'px', height: size + 'px' }">
    <svg
      :width="size"
      :height="size"
      viewBox="0 0 24 24"
      fill="none"
      class="spin"
      :class="{ light }"
      role="status"
      :aria-label="label"
    >
      <circle cx="12" cy="12" r="9" stroke-width="3" class="track" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke-width="3" stroke-linecap="round" class="arc" />
    </svg>
  </span>
</template>

<style scoped>
.spin-wrap { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.spin { animation: spin 0.8s linear infinite; }
.spin .track { stroke: rgba(20, 102, 91, 0.15); }
.spin .arc { stroke: #14665b; }
.spin.light .track { stroke: rgba(255, 255, 255, 0.25); }
.spin.light .arc { stroke: #fff; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .spin { animation-duration: 1.4s; }
}
</style>
