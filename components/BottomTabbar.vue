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
				:class="{ 'bottom-tab-icon-muted': active !== item.key }"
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
	{ key: 'recommend', label: '灵感', icon: '/static/icons/house-muted.svg', activeIcon: '/static/icons/house-selected.svg', url: '/pages/index/index' },
	{ key: 'library', label: '菜谱库', icon: '/static/icons/book-open-muted.svg', activeIcon: '/static/icons/book-open-selected.svg', url: '/pages/library/library' },
	{ key: 'wheel', label: '转盘', icon: '/static/icons/refresh.svg', activeIcon: '/static/icons/refresh.svg', url: '/pages/wheel/wheel' },
	{ key: 'qa', label: '问一问', icon: '/static/icons/message-circle-more.svg', activeIcon: '/static/icons/message-circle-more.svg', url: '/pages/qa/qa' },
	{ key: 'me', label: '手帐', icon: '/static/icons/user-round-muted.svg', activeIcon: '/static/icons/user-round-selected.svg', url: '/pages/me/me' }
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
.bottom-tabbar { position: fixed; z-index: 400; bottom: 0; right: 0; left: 0; display: flex; gap: 3px; height: calc(73px + env(safe-area-inset-bottom)); padding: 8px 12px calc(7px + env(safe-area-inset-bottom)); border-top: 1px solid #b9bfab; background: #f9f5e9f5; box-shadow: 0 -4px 0 #252c2509; }
.bottom-tab { position: relative; display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-width: 0; margin: 0; padding: 4px 0; border-radius: 0; background: transparent; color: var(--archive-soft); font-size: 9px; }
.bottom-tab.active { color: #fff9ea; background: var(--archive-olive); transform: rotate(-3deg); clip-path: polygon(2% 2%, 99% 0, 100% 97%, 0 100%); }
.bottom-tab-icon { width: 21px; height: 21px; }
.bottom-tab-icon-muted { filter: grayscale(1); opacity: .75; }
.bottom-tab.active .bottom-tab-icon { filter: brightness(0) invert(1); }
@media (min-width: 761px) { .bottom-tabbar { display: none; } }
</style>
