<template>
	<view class="dish-waterfall">
		<view v-for="(column, columnIndex) in columns" :key="columnIndex" class="dish-column">
			<view v-for="item in column" :key="item.recipe.recipeId" class="dish-card">
				<button role="button" tabindex="0" class="dish-open" :aria-label="'查看' + item.recipe.name + '的做法'" @tap="$emit('detail', item.recipe)">
					<view class="dish-media" :style="{ height: item.height + 'px' }">
						<image v-if="item.recipe.image && !broken[item.recipe.recipeId]" class="dish-photo"
							:src="item.recipe.image" mode="aspectFill" :alt="item.recipe.name" lazy-load
							@error="broken[item.recipe.recipeId] = true" />
						<view v-else class="dish-placeholder"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /></view>
						<view class="dish-duration"><image src="/static/icons/clock.svg" mode="aspectFit" /><text>{{ item.recipe.minutes }} 分钟</text></view>
					</view>
					<view class="dish-copy">
						<text class="dish-name">{{ item.recipe.name }}</text>
						<text class="dish-ingredients">{{ (item.recipe.ingredients || []).slice(0, 3).join(' · ') }}</text>
						<text v-if="item.recipe.reason" class="dish-reason">{{ item.recipe.reason }}</text>
						<view class="dish-tags"><text v-for="tag in (item.recipe.tags || []).slice(0, 2)" :key="tag">{{ tag }}</text></view>
					</view>
				</button>
				<button role="button" tabindex="0" class="dish-save" :class="{ saved: has(item.recipe.recipeId) }"
					:aria-label="(has(item.recipe.recipeId) ? '取消收藏' : '收藏') + item.recipe.name"
					:aria-pressed="has(item.recipe.recipeId)" @tap.stop="save(item.recipe)">
					<image :src="has(item.recipe.recipeId) ? '/static/icons/heart-filled.svg' : '/static/icons/heart.svg'" mode="aspectFit" />
				</button>
			</view>
		</view>
	</view>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useFavorites } from '../composables/useFavorites.js'

const props = defineProps({ recipes: { type: Array, default: () => [] } })
defineEmits(['detail'])
const { has, toggle } = useFavorites()
const broken = ref({})
const width = ref(390)
const ratios = [0.88, 1.17, 1.06, 0.83, 1.2, 0.96]
function resize(event) {
	width.value = event?.size?.windowWidth || uni.getSystemInfoSync().windowWidth || 390
}
onMounted(() => { resize(); uni.onWindowResize?.(resize) })
onBeforeUnmount(() => uni.offWindowResize?.(resize))
const columns = computed(() => {
	const count = width.value >= 1100 ? 4 : width.value >= 700 ? 3 : 2
	const cardWidth = (Math.min(width.value - 40, 1120) - (count - 1) * 14) / count
	const buckets = Array.from({ length: count }, () => [])
	const heights = Array(count).fill(0)
	props.recipes.forEach((recipe, index) => {
		const column = heights.indexOf(Math.min(...heights))
		const height = Math.round(cardWidth / ratios[index % ratios.length])
		buckets[column].push({ recipe, height })
		heights[column] += height + 108 + (recipe.reason ? 44 : 0)
	})
	return buckets
})
function save(recipe) {
	toggle(recipe.recipeId)
	uni.showToast({ title: has(recipe.recipeId) ? '已收进我的厨房' : '已取消收藏', icon: 'none', duration: 1400 })
}
</script>

<style scoped>
.dish-waterfall { display: flex; align-items: flex-start; gap: 14px; }
.dish-column { flex: 1; min-width: 0; }
.dish-card { position: relative; margin-bottom: 26px; }
.dish-open { display: block; width: 100%; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; text-align: left; line-height: 1.5; }
.dish-media { position: relative; overflow: hidden; border-radius: 16px; background: var(--archive-paper-deep); box-shadow: 0 9px 22px rgba(47, 42, 31, .08); }
.dish-photo { display: block; width: 100%; height: 100%; transition: transform .65s cubic-bezier(.2,.7,.2,1), filter .65s cubic-bezier(.2,.7,.2,1); }
.dish-placeholder { display: flex; align-items: center; justify-content: center; height: 100%; background: #eee8df; }
.dish-placeholder image, .dish-placeholder uni-image { width: 32px; height: 32px; opacity: .5; }
.dish-duration { position: absolute; left: 10px; bottom: 10px; display: flex; align-items: center; gap: 4px; padding: 6px 9px; border-radius: 7px; color: #38362e; background: rgba(255,253,247,.93); font-size: 10px; font-weight: 500; box-shadow: 0 3px 9px rgba(36, 31, 23, .1); }
.dish-duration image, .dish-duration uni-image { width: 11px; height: 11px; }
.dish-copy { padding: 11px 2px 0; }
.dish-name { display: block; color: var(--archive-ink); font-size: 16px; font-weight: 650; line-height: 1.5; overflow-wrap: anywhere; }
.dish-ingredients { display: block; overflow: hidden; margin-top: 4px; color: var(--archive-soft); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.dish-reason { display: block; margin-top: 7px; color: var(--archive-soft); font-size: 12px; line-height: 1.65; }
.dish-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; color: var(--archive-soft); font-size: 10px; }
.dish-tags text + text::before, .dish-tags uni-text + uni-text::before { content: '·'; margin-right: 8px; }
.dish-save { position: absolute; top: 7px; right: 7px; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; margin: 0; padding: 8px; border-radius: 50%; background: rgba(255,253,247,.9); box-shadow: 0 5px 12px rgba(36, 31, 23, .12); }
.dish-save image, .dish-save uni-image { display: block; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; transition: transform .2s; }
.dish-save.saved image, .dish-save.saved uni-image { transform: scale(1.08); }
@media (hover: hover) { .dish-open:hover .dish-photo { transform: scale(1.045); filter: saturate(1.04); } .dish-save:hover image, .dish-save:hover uni-image { transform: scale(1.12); } }
@media (min-width: 700px) { .dish-name { font-size: 17px; } .dish-ingredients { font-size: 13px; } .dish-tags { font-size: 12px; } }
@media (prefers-reduced-motion: reduce) { .dish-photo, .dish-save image, .dish-save uni-image { transition: none; } }
</style>
