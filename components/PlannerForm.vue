<template>
	<view class="planner">
		<view class="section-heading"><text class="planner-note-tag">这一餐的小计划</text>
			<view>
				<text class="section-title">按你的节奏，安排一餐</text>
			</view>
		</view>

		<view class="field-grid">
			<view class="field">
					<text class="field-label">几个人吃</text>
				<view class="input-wrap" :class="{ invalid: errors.servings }">
					<input
						class="field-input" placeholder-style="color: #666d65"
						type="number"
						v-model="form.servings"
						aria-label="用餐人数"
						:placeholder="`${LIMITS.servings.min}-${LIMITS.servings.max}`"
						@blur="$emit('validate', 'servings')"
					/>
					<text class="input-unit">人</text>
				</view>
				<text v-if="errors.servings" class="field-error">{{ errors.servings }}</text>
				<text v-else class="field-tip">可安排 {{ LIMITS.servings.min }}–{{ LIMITS.servings.max }} 人用餐</text>
			</view>

			<view class="field">
					<text class="field-label">最多用时</text>
				<view class="input-wrap" :class="{ invalid: errors.max_minutes }">
					<input
						class="field-input" placeholder-style="color: #666d65"
						type="number"
						v-model="form.max_minutes"
						aria-label="最长做饭时间，单位分钟"
						:placeholder="`${LIMITS.max_minutes.min}-${LIMITS.max_minutes.max}`"
						@blur="$emit('validate', 'max_minutes')"
					/>
					<text class="input-unit">分钟</text>
				</view>
				<text v-if="errors.max_minutes" class="field-error">{{ errors.max_minutes }}</text>
				<text v-else class="field-tip">
					范围 {{ LIMITS.max_minutes.min }}-{{ LIMITS.max_minutes.max }} 分钟
				</text>
			</view>

			<view class="field field-allergy">
					<text class="field-label">需要避开的食材</text>
				<view class="input-wrap" :class="{ invalid: errors.allergy }">
					<input
						class="field-input" placeholder-style="color: #666d65"
						type="text"
						v-model="form.allergy"
						aria-label="需要避开的食材，可留空"
						placeholder="例如：花生（可留空）"
						:maxlength="LIMITS.allergy.maxLen"
						@blur="$emit('validate', 'allergy')"
					/>
				</view>
				<text v-if="errors.allergy" class="field-error">{{ errors.allergy }}</text>
				<text v-else class="field-tip">
					可留空；{{ (form.allergy || '').length }}/{{ LIMITS.allergy.maxLen }}
				</text>
			</view>
		</view>

		<view class="preference-row">
			<text class="field-label">今天想吃</text>
			<view class="preference-list">
				<button role="button" tabindex="0"
					v-for="item in PREFERENCE_OPTIONS"
					:key="item"
					class="preference-chip"
					:class="{ active: form.preference === item }"
					@tap="$emit('choose-preference', item)"
				 :aria-pressed="form.preference === item">
					<text>{{ item }}</text>
				</button>
			</view>
		</view>
		<text v-if="errors.preference" class="field-error preference-error">
			{{ errors.preference }}
		</text>

		<view class="planner-footer">
			<view class="status" :class="statusClass">

				<text class="status-text">{{ statusText }}</text>
			</view>
			<view class="planner-actions">
				<button role="button" tabindex="0" class="ghost-button" :disabled="loading" @tap="$emit('reset')">重置</button>
				<button role="button" tabindex="0" class="primary-button" :disabled="loading || hasErrors" @tap="$emit('submit')">
					<text>{{ loading ? '正在翻菜谱···' : '推荐这顿饭' }}</text>
				</button>
			</view>
		</view>
	</view>
</template>

<script setup>
/**
 * 需求输入表单
 * - 三个数值/文本字段 + 口味快捷标签
 * - 字段失焦即时校验，提交前整体校验
 *
 * 注：一句话 / 拍照识图的输入入口已迁到首页的 AI 助手悬浮窗（components/AiAssistant.vue），
 * 本表单不再承载 AI 交互，只接收解析结果回填后的值。
 */
import { computed } from 'vue'
import { PREFERENCE_OPTIONS, LIMITS } from '../utils/validators.js'

const props = defineProps({
	form: { type: Object, required: true },
	errors: { type: Object, default: () => ({}) },
	loading: { type: Boolean, default: false },
	statusText: { type: String, default: '' },
	status: { type: String, default: 'idle' }
})

const emit = defineEmits(['submit', 'reset', 'validate', 'choose-preference'])

const hasErrors = computed(() => Object.keys(props.errors).length > 0)

/** 状态条样式类：错误 / 成功 / 加载 / 空闲 */
const statusClass = computed(() => ({
	'status-error': props.status === 'error',
	'status-success': props.status === 'success',
	'status-loading': props.status === 'loading'
}))
</script>
<style scoped>
.planner { margin-top: 18px; padding: 20px 16px; border: 1px solid var(--archive-line); border-radius: 16px; background: #fff; scroll-margin-top: 16px; }
.section-heading { display: flex; align-items: center; }
.section-title { display: block; color: var(--archive-ink); font-size: 21px; font-weight: 700; }
.field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 12px; margin-top: 20px; }
.field { min-width: 0; }
.field-allergy { grid-column: 1 / -1; }
.field-label { display: block; margin-bottom: 8px; font-size: 14px; font-weight: 600; color: var(--archive-ink); }
.input-wrap { display: flex; align-items: center; min-height: 48px; border: 1px solid #cbd2c7; border-radius: 10px; background: var(--archive-paper); }
.input-wrap:focus-within { border-color: var(--archive-olive); }
.input-wrap.invalid { border-color: var(--archive-tomato); background: var(--archive-tomato-soft); }
.field-input { flex: 1; min-width: 0; height: 48px; padding: 0 12px; color: var(--archive-ink); font-size: 16px; }
.input-unit { flex-shrink: 0; padding-right: 12px; color: var(--archive-soft); font-size: 13px; }
.field-tip, .field-error { display: block; margin-top: 5px; font-size: 12px; line-height: 1.5; color: var(--archive-soft); }
.field-error { color: var(--archive-tomato); }
.preference-row { margin-top: 18px; }
.preference-list { display: flex; flex-wrap: wrap; gap: 8px; }
.preference-chip { display: flex; align-items: center; justify-content: center; min-height: 48px; margin: 0; padding: 0 14px; border: 1px solid var(--archive-line); border-radius: 24px; color: var(--archive-soft); background: #fff; font-size: 14px; }
.preference-chip.active { border-color: var(--archive-olive); color: #fff; background: var(--archive-olive); }
.preference-error { margin-top: 8px; }
.planner-footer { margin-top: 18px; }
.status { color: var(--archive-soft); font-size: 12px; line-height: 1.6; }
.status-error { color: var(--archive-tomato); }
.planner-actions { display: flex; gap: 10px; margin-top: 12px; }
.ghost-button, .primary-button { display: flex; align-items: center; justify-content: center; min-height: 50px; margin: 0; padding: 0 14px; border-radius: 10px; font-size: 15px; }
.ghost-button { border: 1px solid var(--archive-line); background: #fff; color: var(--archive-soft); }
.primary-button { flex: 1; min-width: 0; background: var(--archive-tomato); color: #fff; font-weight: 600; }


.planner { margin-top: 0; padding: 10px 0 20px; border: 0; border-radius: 0; background: transparent; }
.section-title { font-size: 16px; font-weight: 600; }
.field-grid { margin-top: 18px; }
.field-label { font-size: 12px; font-weight: 500; }
.input-wrap { min-height: 46px; border-color: #ddd6c8; border-radius: 9px; background: #fffdf8; }
.field-input { height: 46px; font-size: 15px; }
.field-tip { font-size: 10px; }
.preference-chip { min-height: 40px; padding: 0 13px; border-radius: 8px; font-size: 12px; background: transparent; }
.preference-chip.active { background: var(--archive-olive); }
.primary-button { background: var(--archive-olive); font-size: 14px; }
.ghost-button { font-size: 13px; background: transparent; }
.status { font-size: 11px; }

.planner { display: grid; grid-template-columns: 1.2fr 1fr; gap: 20px 40px; padding: 25px 0 28px; margin: 0; border: 0; border-radius: 0; background: transparent; }
.section-heading { grid-column: 1 / -1; display: flex; align-items: center; gap: 20px; }
.planner-note-tag { padding: 6px 12px; color: #7a6540; background: #e6d49c; font-family: 'KaiTi', serif; font-size: 14px; transform: rotate(-3deg); }
.section-title { font-family: 'Songti SC', serif; font-size: 21px; }
.field-grid { margin: 0; gap: 16px; grid-row: span 2; }
.input-wrap { border: 1px solid #acb79a; border-radius: 0; background: #fffcf2; }
.field-label { font-size: 12px; }
.field-tip { font-size: 10px; }
.field-input { font-size: 14px; }
.preference-row { margin: 0; }
.preference-list { gap: 7px; }
.preference-chip { min-height: 38px; border-radius: 0; border: 1px solid #b4bea4; background: #f5f2e6; font-size: 11px; }
.preference-chip.active { color: #fff9e9; background: var(--archive-olive); transform: rotate(-2deg); }
.planner-footer { margin: 0; align-self: end; }
.planner-actions { gap: 13px; }
.primary-button { border: 1px solid #252c25; border-radius: 0; background: var(--archive-olive); box-shadow: 3px 3px 0 #252c25; font-size: 13px; }
.ghost-button { border: 1px solid #acb79a; border-radius: 0; background: transparent; font-size: 12px; }
@media (max-width: 760px) { .planner { grid-template-columns: 1fr; gap: 20px; } .section-heading { flex-wrap: wrap; gap: 10px 16px; } .section-title { font-size: 18px; } .planner-note-tag { font-size: 12px; } .field-grid { grid-row: auto; } }
</style>
