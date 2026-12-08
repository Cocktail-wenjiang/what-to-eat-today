<template><view class="loading-feed" role="status" aria-label="正在寻找合适的菜谱"><view v-for="i in 2" :key="i" class="loading-column"><view class="loading-photo" :class="{ short: i === 2 }" /><view class="loading-title" /><view class="loading-line" /></view></view></template>
<style scoped>
.loading-feed { display: flex; gap: 14px; }
.loading-column { flex: 1; min-width: 0; }
.loading-photo { height: 220px; border-radius: 13px; background: #eae5da; }
.loading-photo.short { height: 180px; }
.loading-title { width: 65%; height: 15px; margin-top: 13px; border-radius: 4px; background: #eae5da; }
.loading-line { width: 85%; height: 10px; margin-top: 10px; border-radius: 3px; background: #eeeae2; }
@media (prefers-reduced-motion: no-preference) { .loading-feed { animation: loading-breathe 1.3s ease-in-out infinite alternate; } @keyframes loading-breathe { from { opacity: .5; } to { opacity: 1; } } }
</style>
