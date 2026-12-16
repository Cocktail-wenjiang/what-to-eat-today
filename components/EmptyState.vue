<template>
	<view class="empty-state">
		<text class="empty-title">{{ title }}</text>
		<text class="empty-desc">{{ desc }}</text>

		<view v-if="variant === 'empty' && suggestions.length" class="suggest-list">
			<button role="button" tabindex="0"
				v-for="item in suggestions"
				:key="item.label"
				class="suggest-item"
				@tap="$emit('apply', item.patch)"
			>
				<text class="suggest-label">{{ item.label }}</text>
				<text class="suggest-count">{{ item.count }} 条 →</text>
			</button>
		</view>

		<button role="button" tabindex="0" v-if="variant === 'error'" class="empty-action" @tap="$emit('retry')">
			<text>重新试试</text>
		</button>

		<button role="button" tabindex="0"
			v-else-if="variant === 'empty' && !suggestions.length"
			class="empty-action"
			@tap="$emit('retry')"
		>
			<text>放宽条件重新推荐</text>
		</button>
	</view>
</template>

<script setup>
/**
 * 空状态
 * - idle ：首次进入，引导填写需求
 * - empty：已搜索但无命中，给出可操作的放宽建议，并显示放宽后能命中多少条
 * - error：请求失败，展示面向用户的失败说明与重试入口
 *
 * 只接收已经过产品化处理的文案，不接收接口原始报错。
 */
import { computed } from 'vue'

const props = defineProps({
	/** idle | empty | error */
	variant: { type: String, default: 'idle' },
	/** 面向用户的失败说明（仅 error 形态使用） */
	message: { type: String, default: '' },
	/** 放宽建议列表 [{ label, count, patch }]，patch 为要合并进表单的字段 */
	suggestions: { type: Array, default: () => [] }
})

defineEmits(['retry', 'apply'])

const title = computed(() => {
	if (props.variant === 'error') return '出了点小状况'
	return props.variant === 'empty' ? '换个条件，再试一次' : '下一顿，从这里开始'
})

const desc = computed(() => {
	if (props.variant === 'error') return props.message || '这会儿没能连上，请稍后重试。'
	if (props.variant === 'empty') {
		return '没有同时满足用时、口味和忌口要求的菜谱。下面是放宽某个条件后能命中的数量，点一下即可直接重试。'
	}
	return '填写上面的需求，我们会从菜谱库里挑选刚刚好的搭配。'
})
</script>

<style scoped>
.empty-state { display: flex; flex-direction: column; align-items: flex-start; padding: 28px; border: 1px dashed #aab99e; border-radius: 0; background: var(--archive-olive-soft); box-shadow: 5px 5px 0 #252c2510; }
.empty-title { color: var(--archive-ink); font-family: 'Songti SC', serif; font-size: 23px; font-weight: 600; line-height: 1.5; }
.empty-desc { display: block; margin-top: 8px; color: #4c6353; font-size: 14px; line-height: 1.8; }
.suggest-list { display: flex; flex-direction: column; gap: 8px; width: 100%; margin-top: 16px; }
.suggest-item { display: flex; align-items: center; width: 100%; min-height: 48px; gap: 10px; margin: 0; padding: 10px 12px; border: 1px solid var(--archive-line); border-radius: 0; background: var(--archive-card); text-align: left; }
.suggest-label { flex: 1; font-size: 14px; color: var(--archive-ink); }
.suggest-count { color: var(--archive-olive); font-size: 13px; }
.empty-action { display: flex; align-items: center; justify-content: center; min-height: 48px; margin: 16px 0 0; padding: 10px 18px; border: 1px solid var(--archive-ink); border-radius: 0; color: #fff; background: var(--archive-olive); font-size: 14px; box-shadow: 3px 3px 0 var(--archive-ink); }
</style>
