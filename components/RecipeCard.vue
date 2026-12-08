<template>
	<view class="recipe-card" :class="'accent-' + ((index % 3) + 1)">
		<!-- 菜品图：旧历史记录可能缺 image，此时不渲染，保持原有排版不变 -->
		<image v-if="recipe.image" class="recipe-cover" :src="recipe.image" mode="aspectFill" />

		<view class="recipe-topline">
			<view class="recipe-topline-right">
				<button v-if="recipe.recipeId" class="recipe-fav"
					:aria-label="isFavorite(recipe.recipeId) ? '取消收藏' : '收藏菜谱'" :class="{ on: isFavorite(recipe.recipeId) }" @tap.stop="toggleRecipeFavorite">
					<image class="ui-icon" :src="isFavorite(recipe.recipeId) ? '/static/icons/heart-filled.svg' : '/static/icons/heart.svg'" mode="aspectFit" />
				</button>
			</view>
		</view>

		<view class="recipe-main">
			<view class="recipe-info">
				<text class="recipe-name">{{ recipe.name }}</text>
				<text class="ingredients">
					{{ visibleIngredients.join(' · ') }}
					<text v-if="hiddenCount">等 {{ recipe.ingredients.length }} 种</text>
				</text>
				<view class="tag-list">
					<text v-for="tag in recipe.tags" :key="tag" class="tag">{{ tag }}</text>
				</view>
			</view>
			<view class="recipe-score">
				<text class="score-num">{{ recipe.minutes }}</text>
				<text class="score-unit">分钟上桌</text>
			</view>
		</view>

		<!-- ===== 为什么推荐这道菜 ===== -->
		<view v-if="reasonText" class="recipe-reason">
			<text class="reason-text">{{ reasonText }}</text>
		</view>
		<view v-if="fitTags.length" class="fit-list">
			<text v-for="tag in fitTags" :key="tag" class="fit-tag">{{ tag }}</text>
		</view>

		<view class="steps">
			<text v-for="(step, i) in previewSteps" :key="i" class="step-item">
				{{ i + 1 }}. {{ step }}
			</text>
		</view>

		<button class="recipe-detail-btn" @tap="$emit('detail', recipe)">
			<text>
				查看完整做法<text v-if="(recipe.steps || []).length"> · {{ recipe.steps.length }} 步</text>
			</text>
			<image class="ui-icon" src="/static/icons/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
		</button>
	</view>
</template>

<script setup>
/**
 * 菜谱卡片 —— 展示单条推荐结果
 * 卡片内展示概要，点击「查看完整做法」由父组件打开详情弹窗。
 */
import { computed } from 'vue'
import { useFavorites } from '../composables/useFavorites.js'

const props = defineProps({
	recipe: { type: Object, required: true },
	index: { type: Number, default: 0 }
})

defineEmits(['detail'])
const { has: isFavorite, toggle: toggleFavorite } = useFavorites()

function toggleRecipeFavorite() {
	toggleFavorite(props.recipe.recipeId)
}

/** 食材过多时折叠显示，避免卡片高度失控 */
const visibleIngredients = computed(() => (props.recipe.ingredients || []).slice(0, 6))
const hiddenCount = computed(() => Math.max((props.recipe.ingredients || []).length - 6, 0))
/** 卡片上只预览前两步，完整步骤进详情 */
const previewSteps = computed(() => (props.recipe.steps || []).slice(0, 2))

/**
 * 本次命中的短标签。
 * 云函数与本地规则都会生成；旧的历史记录可能没有，此时不展示即可。
 */
const fitTags = computed(() => (Array.isArray(props.recipe.fitTags) ? props.recipe.fitTags : []))

/**
 * 推荐理由。
 * 优先用数据源给出的 reason；旧历史记录缺失时，退化为一句中性的客观描述，
 * 而不是伪造「符合你的口味」这类无法验证的说法。
 */
const reasonText = computed(() => {
	const recipe = props.recipe
	if (recipe.reason) return recipe.reason
	const parts = []
	const minutes = Number(recipe.minutes)
	if (Number.isFinite(minutes)) parts.push(`${minutes} 分钟可上桌`)
	const steps = (recipe.steps || []).length
	if (steps) parts.push(`共 ${steps} 步`)
	return parts.length ? `这道菜${parts.join('，')}。` : ''
})
</script>

<style scoped>
.recipe-card { position: relative; overflow: hidden; padding: 0 18px 18px; border: 1px solid var(--archive-line); border-radius: 16px; background: #fff; }
.recipe-cover { display: block; width: calc(100% + 36px); height: 170px; margin: 0 -18px 16px; background: var(--archive-paper-deep); }
.recipe-topline { display: flex; justify-content: flex-end; height: 0; }
.recipe-fav { position: absolute; top: 10px; right: 10px; display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin: 0; padding: 0; border-radius: 24px; background: #fffefa; }
.ui-icon { width: 22px; height: 22px; }
.recipe-main { display: flex; align-items: flex-start; gap: 12px; }
.recipe-info { flex: 1; min-width: 0; }
.recipe-name { display: block; color: var(--archive-ink); font-size: 21px; font-weight: 700; line-height: 1.5; }
.ingredients { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 14px; line-height: 1.7; }
.tag-list, .fit-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.tag, .fit-tag { padding: 4px 9px; border-radius: 6px; background: var(--archive-olive-soft); color: var(--archive-olive); font-size: 12px; line-height: 1.5; }
.recipe-score { display: flex; flex-direction: column; align-items: flex-end; padding-top: 4px; }
.score-num { color: var(--archive-olive); font-size: 25px; font-weight: 600; line-height: 1.3; }
.score-unit { margin-top: 3px; color: var(--archive-soft); font-size: 12px; }
.recipe-reason { margin-top: 16px; }
.reason-text { color: var(--archive-soft); font-size: 14px; line-height: 1.75; }
.steps { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--archive-line); }
.step-item { display: block; margin-top: 6px; color: var(--archive-soft); font-size: 14px; line-height: 1.7; }
.recipe-detail-btn { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 48px; margin: 16px 0 0; padding: 0 14px; border-radius: 10px; background: var(--archive-olive-soft); color: var(--archive-olive); font-size: 15px; text-align: left; }
</style>
