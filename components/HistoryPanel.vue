<template>
	<view class="history-panel">
		<view class="history-head">
			<view>
				<text class="history-title">留下过的菜单</text>
			</view>
			<text class="history-count">{{ items.length }}</text>
		</view>

		<text v-if="loading" class="history-state">正在读取历史记录…</text>

		<text v-else-if="!items.length" class="history-state">
			还没有留下记录，完成一次推荐后会自动保存在这里。
		</text>

		<view v-else>
			<view class="history-list">
				<view v-for="item in visibleItems" :key="item.id || item.createdAt" class="history-item">
					<view class="history-meta">
						<text class="history-time">{{ formatTime(item.createdAt) }}</text>
						<text v-if="modeLabel(item.mode)" class="history-mode">{{ modeLabel(item.mode) }}</text>
					</view>
					<text class="history-cond">{{ preferenceSummary(item) }}</text>
					<text class="history-result">{{ resultNames(item) }}</text>
					<view class="history-replay" @tap="$emit('replay', item)">
						<text>用这组条件</text>
					</view>
				</view>
			</view>

			<view v-if="canExpand" class="history-toggle" @tap="expanded = !expanded">
				<text>{{ expanded ? '收起 ↑' : `展开全部 ${items.length} 条 ↓` }}</text>
			</view>
		</view>
	</view>
</template>

<script setup>
/**
 * 历史记录面板
 * 默认只展示最近 3 条，可展开查看全部；点击「用这组条件」回填表单并重新推荐。
 */
import { computed, ref } from 'vue'
import { formatTime, modeLabel } from '../utils/format.js'

const props = defineProps({
	/** 历史条目数组 */
	items: { type: Array, default: () => [] },
	loading: { type: Boolean, default: false }
})

defineEmits(['replay'])

/** 折叠状态下展示的条数 */
const COLLAPSED_COUNT = 3
const expanded = ref(false)

const visibleItems = computed(() =>
	expanded.value ? props.items : props.items.slice(0, COLLAPSED_COUNT)
)

/** 是否值得显示展开按钮 */
const canExpand = computed(() => props.items.length > COLLAPSED_COUNT)

/** 「2 人 · 30 分钟 · 清淡 · 忌 花生」 */
function preferenceSummary(item) {
	const parts = [`${item.servings} 人`, `${item.maxMinutes} 分钟`, item.preference]
	if (item.allergy) parts.push(`忌 ${item.allergy}`)
	return parts.join(' · ')
}

/** 「番茄鸡胸肉意面、香菇青菜豆腐汤」 */
function resultNames(item) {
	const names = (item.recommendations || []).map((r) => r.name)
	return names.length ? names.join('、') : '（当次无匹配结果）'
}
</script>

<style scoped>
.history-panel { margin-top: 28px; padding: 20px 0; border-top: 1px solid var(--archive-line); }
.history-head, .history-meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.history-title { color: var(--archive-ink); font-size: 21px; font-weight: 700; }
.history-count { color: var(--archive-soft); font-size: 14px; }
.history-state { display: block; margin-top: 14px; color: var(--archive-soft); font-size: 14px; line-height: 1.8; }
.history-list { margin-top: 12px; }
.history-item { padding: 18px 0; border-bottom: 1px solid var(--archive-line); }
.history-time { color: var(--archive-ink); font-size: 14px; font-weight: 600; }
.history-mode { color: var(--archive-soft); font-size: 12px; }
.history-cond, .history-result { display: block; margin-top: 8px; color: var(--archive-soft); font-size: 14px; line-height: 1.75; }
.history-cond { color: var(--archive-olive); }
.history-replay, .history-toggle { display: flex; align-items: center; justify-content: center; min-height: 48px; margin-top: 12px; padding: 0 16px; border: 1px solid var(--archive-line); border-radius: 10px; color: var(--archive-olive); background: #fffefa; font-size: 14px; }
</style>
