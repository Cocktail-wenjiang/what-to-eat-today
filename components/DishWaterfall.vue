<template>
	<view class="dish-waterfall">
		<view v-for="(column, columnIndex) in columns" :key="columnIndex" class="dish-column">
			<view v-for="item in column" :key="item.recipe.recipeId" class="dish-card">
				<button role="button" tabindex="0" class="dish-open"
					:aria-label="selectionMode ? '选择' + item.recipe.name : '查看' + item.recipe.name + '的做法'"
					:disabled="selectionMode && disabledRecipeIds.includes(item.recipe.recipeId)"
					@tap="$emit(selectionMode ? 'toggle-select' : 'detail', item.recipe)">
					<view class="dish-media" :style="{ paddingTop: (100 / item.ratio) + '%' }">
						<image v-if="item.recipe.image && !broken[item.recipe.recipeId]" class="dish-photo"
							:src="item.recipe.image" mode="aspectFill" :alt="item.recipe.name" lazy-load
							@error="broken[item.recipe.recipeId] = true" />
						<view v-else class="dish-placeholder"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /></view>
						<view class="dish-duration"><image src="/static/icons/clock.svg" mode="aspectFit" /><text>{{ item.recipe.minutes }} 分钟</text></view>
					</view>
					<view class="dish-copy">
      <view class="dish-fileline"><text>家常菜档案</text><text>{{ item.recipe.minutes }} MIN</text></view>
						<text class="dish-name">{{ item.recipe.name }}</text>
						<text class="dish-ingredients">{{ (item.recipe.ingredients || []).slice(0, 3).join(' · ') }}</text>
						<text v-if="item.recipe.reason" class="dish-reason">{{ item.recipe.reason }}</text>
						<view class="dish-tags"><text v-for="tag in (item.recipe.tags || []).slice(0, 2)" :key="tag">{{ tag }}</text></view>
					</view>
				</button>
				<button v-if="selectionMode" role="button" tabindex="0" class="dish-save wheel-pick"
					:class="{ selected: selectedRecipeIds.includes(item.recipe.recipeId), included: disabledRecipeIds.includes(item.recipe.recipeId) }"
					:data-dish-name="item.recipe.name"
					:disabled="disabledRecipeIds.includes(item.recipe.recipeId)"
					:aria-label="(disabledRecipeIds.includes(item.recipe.recipeId) ? '转盘已有' : selectedRecipeIds.includes(item.recipe.recipeId) ? '取消选择' : '选择') + item.recipe.name"
					:aria-pressed="selectedRecipeIds.includes(item.recipe.recipeId)"
					@tap.stop="$emit('toggle-select', item.recipe)">
					<image :src="selectedRecipeIds.includes(item.recipe.recipeId) || disabledRecipeIds.includes(item.recipe.recipeId) ? '/static/icons/check.svg' : '/static/icons/plus.svg'" mode="aspectFit" />
				</button>
				<button v-else role="button" tabindex="0" class="dish-save" :class="{ saved: has(item.recipe.recipeId) }"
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

const props = defineProps({
	recipes: { type: Array, default: () => [] },
	selectionMode: { type: Boolean, default: false },
	selectedRecipeIds: { type: Array, default: () => [] },
	disabledRecipeIds: { type: Array, default: () => [] }
})
defineEmits(['detail', 'toggle-select'])
const { has, toggle } = useFavorites()
const broken = ref({})
const width = ref(390)
const ratios = [1.18, 1.05, 1.2, 1.12, 1.05, 1.2]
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
		buckets[column].push({ recipe, ratio: ratios[index % ratios.length] })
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
.dish-waterfall { display: flex; align-items: flex-start; gap: 22px; padding: 5px 3px; }
.dish-column { flex: 1; min-width: 0; }
.dish-column:nth-child(even) { padding-top: 24px; }
.dish-card { position: relative; margin-bottom: 25px; padding: 9px 9px 17px; background: #fffcf2; box-shadow: 3px 4px 0 #252c2514; transform: rotate(-1deg); transition: transform .25s, box-shadow .25s; }
.dish-column:nth-child(even) .dish-card { transform: rotate(1.2deg); }
.dish-card:nth-child(3n) { background: #f5e5cf; }
.dish-open { display: block; width: 100%; padding: 0; margin: 0; border-radius: 0; background: transparent; text-align: left; }
.dish-media { position: relative; height: 0; overflow: hidden; background: #e1dbc9; }
.dish-photo { position: absolute; top: 0; right: 0; bottom: 0; left: 0; display: block; width: 100%; height: 100%; transition: transform .6s; }
.dish-placeholder { position: absolute; top: 0; right: 0; bottom: 0; left: 0; display: flex; justify-content: center; align-items: center; height: 100%; background: #e1dbc9; }
.dish-placeholder image { width: 40px; height: 40px; opacity: .4; }
.dish-duration { position: absolute; left: 8px; bottom: 10px; display: flex; align-items: center; gap: 5px; padding: 5px 8px; background: #fffaf0e8; color: #354832; font-size: 10px; transform: rotate(-3deg); }
.dish-duration image { width: 12px; height: 12px; }
.dish-copy { padding: 13px 7px 0; }
.dish-fileline { display: flex; align-items: center; justify-content: space-between; gap: 5px; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid #d2d3c4; color: #838571; font-family: 'Courier New', monospace; font-size: 8px; letter-spacing: .04em; }
.dish-name { display: block; color: var(--archive-ink); font-family: 'Songti SC', 'SimSun', serif; font-weight: 700; font-size: 21px; line-height: 1.4; overflow-wrap: anywhere; }
.dish-ingredients { display: block; overflow: hidden; margin-top: 8px; color: var(--archive-soft); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.dish-reason { display: block; margin-top: 9px; color: var(--archive-soft); font-size: 12px; line-height: 1.7; }
.dish-tags { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 11px; }
.dish-tags text { padding: 2px 6px; background: #e4e7d8; color: #5c6c51; font-size: 9px; }
.dish-save { position: absolute; right: 15px; top: 15px; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 8px; margin: 0; border-radius: 0; background: #fff9e9ee; box-shadow: 2px 2px 0 #252c2524; transform: rotate(5deg); }
.dish-save image { width: 21px; height: 21px; }
.dish-save.saved { background: #f7d7c5; }
.wheel-pick.selected { background: var(--archive-olive); }
.wheel-pick.selected image { filter: brightness(0) invert(1); }
.wheel-pick.included { background: #dce4d6; opacity: .65; }
@media (hover: hover) { .dish-card:hover, .dish-column:nth-child(even) .dish-card:hover { transform: translateY(-5px) rotate(0); box-shadow: 5px 9px 0 #252c2517; } .dish-open:hover .dish-photo { transform: scale(1.04); } }
@media (max-width: 760px) { .dish-waterfall { gap: 13px; } .dish-card { padding: 6px 6px 12px; margin-bottom: 20px; } .dish-name { font-size: 17px; } .dish-copy { padding: 10px 3px 0; } .dish-fileline { font-size: 6px; margin-bottom: 7px; } .dish-ingredients { font-size: 9px; margin-top: 6px; } .dish-tags { gap: 5px; margin-top: 8px; } .dish-tags text { font-size: 8px; padding: 2px 4px; } .dish-save { width: 32px; height: 32px; top: 10px; right: 10px; padding: 7px; } .dish-save image { width: 18px; height: 18px; } .dish-duration { left: 5px; bottom: 7px; font-size: 8px; gap: 3px; padding: 4px 6px; } .dish-duration image { width: 10px; height: 10px; } }
</style>
