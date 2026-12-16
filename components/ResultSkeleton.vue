<template><view class="loading-feed" role="status" aria-label="正在寻找合适的菜谱"><view v-for="i in 2" :key="i" class="loading-column"><view class="loading-photo" :class="{ short: i === 2 }" /><view class="loading-title" /><view class="loading-line" /></view></view></template>
<style scoped>
.loading-feed { display: flex; gap: 14px; }
.loading-column { flex: 1; min-width: 0; padding: 10px 10px 20px; border: 1px solid var(--archive-line); background: var(--archive-card); box-shadow: 4px 5px 0 #252c2510; transform: rotate(-1deg); }
.loading-column:nth-child(2) { transform: rotate(1deg); }
.loading-photo { height: 220px; background: #dce4d6; }
.loading-photo.short { height: 180px; background: #e9dab4; }
.loading-title { width: 65%; height: 15px; margin-top: 13px; background: #e1dbc9; }
.loading-line { width: 85%; height: 10px; margin-top: 10px; background: #eeeade; }
@media (prefers-reduced-motion: no-preference) { .loading-feed { animation: loading-breathe 1.3s ease-in-out infinite alternate; } @keyframes loading-breathe { from { opacity: .5; } to { opacity: 1; } } }
</style>
