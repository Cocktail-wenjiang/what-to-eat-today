<template>
	<view class="bottom-tabbar">
		<button role="button" tabindex="0"
			v-for="item in tabs"
			:key="item.key"
			class="bottom-tab"
			:class="{ active: active === item.key }"
			:aria-label="item.label"
			:aria-current="active === item.key ? 'page' : undefined"
			@tap="open(item.key)"
		>
			<image
				class="bottom-tab-icon"
				:src="active === item.key ? item.activeIcon : item.icon"
				mode="aspectFit"
			/>
			<text>{{ item.label }}</text>
		</button>
	</view>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
	active: { type: String, default: 'recommend' }
})

const tabs = [
	{ key: 'recommend', label: '推荐', icon: '/static/icons/house-muted.svg', activeIcon: '/static/icons/house-selected.svg', url: '/pages/index/index' },
	{ key: 'library', label: '菜谱库', icon: '/static/icons/book-open-muted.svg', activeIcon: '/static/icons/book-open-selected.svg', url: '/pages/library/library' },
	{ key: 'qa', label: '问一问', icon: '/static/icons/sparkles-muted.svg', activeIcon: '/static/icons/sparkles-selected.svg', url: '/pages/qa/qa' },
	{ key: 'me', label: '我的', icon: '/static/icons/user-round-muted.svg', activeIcon: '/static/icons/user-round-selected.svg', url: '/pages/me/me' }
]

const navigating = ref(false)

function open(key) {
	const tab = tabs.find((item) => item.key === key)
	if (!tab || navigating.value) return
	const pages = getCurrentPages()
	const current = pages[pages.length - 1]
	const currentPath = current?.route ? '/' + current.route : ''
	if (currentPath === tab.url) return
	navigating.value = true
	uni.reLaunch({
		url: tab.url,
		complete: () => {
			navigating.value = false
		}
	})
}
</script>

<style scoped>
.bottom-tabbar { position: fixed; z-index: 400; right: 0; bottom: 0; left: 0; display: flex; align-items: stretch; height: calc(74px + env(safe-area-inset-bottom)); padding: 6px max(12px, calc((100vw - 640px) / 2)) calc(6px + env(safe-area-inset-bottom)); border-top: 1px solid rgba(113,108,97,.12); background: rgba(250,248,242,.96); backdrop-filter: blur(18px); }
.bottom-tab { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-width: 0; min-height: 56px; margin: 0; padding: 3px 0; border-radius: 0; color: var(--archive-soft); background: transparent; font-size: 10px; line-height: 1.4; }
.bottom-tab.active { color: var(--archive-olive); font-weight: 650; }
.bottom-tab-icon { width: 22px; height: 22px; padding: 5px 12px; box-sizing: content-box; border-radius: 11px; }
.bottom-tab.active .bottom-tab-icon { background: #e9ede3; }
</style>
