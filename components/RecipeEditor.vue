<template>
	<view v-if="visible" class="editor-overlay" @tap="$emit('close')">
		<view ref="editorPanel" class="editor-panel" role="dialog" aria-modal="true" aria-label="写下你的拿手菜" tabindex="-1" @tap.stop>
			<view class="editor-head">
				<view>

					<text class="editor-title">写下你的拿手菜</text>
				</view>
				<button role="button" tabindex="0" class="editor-close" aria-label="关闭菜谱编辑" @tap="$emit('close')"><image src="/static/icons/x.svg" mode="aspectFit" /></button>
			</view>

			<view class="editor-field">
				<text class="field-label">菜名</text>
				<input aria-label="菜名" v-model="draft.name" class="field-input" maxlength="30" placeholder="例如：番茄鸡蛋面" />
				<text v-if="errors.name" class="field-error">{{ errors.name }}</text>
			</view>
			<view class="editor-field">
				<text class="field-label">用时（分钟）</text>
				<input aria-label="用时，单位分钟" v-model="draft.minutes" class="field-input" type="number" maxlength="3" placeholder="20" />
				<text v-if="errors.minutes" class="field-error">{{ errors.minutes }}</text>
			</view>
			<view class="editor-field">
				<text class="field-label">食材</text>
				<textarea aria-label="食材，一行一种" v-model="draft.ingredientsText" class="field-textarea" maxlength="500" placeholder="一行一种，也可以用逗号分隔" />
				<text v-if="errors.ingredientsText" class="field-error">{{ errors.ingredientsText }}</text>
			</view>
			<view class="editor-field">
				<text class="field-label">做法步骤</text>
				<textarea aria-label="做法步骤，一行一步" v-model="draft.stepsText" class="field-textarea steps-input" maxlength="1000" placeholder="一行一步，写下你的做法" />
				<text v-if="errors.stepsText" class="field-error">{{ errors.stepsText }}</text>
			</view>
			<view class="editor-field">
				<text class="field-label">标签（可选）</text>
				<input aria-label="标签，可选" v-model="draft.tagsText" class="field-input" maxlength="80" placeholder="家常，快捷" />
			</view>

			<view class="editor-footer">
				<text class="editor-hint">保存后会出现在菜谱库和我的收藏页</text>
				<button role="button" tabindex="0" class="editor-submit" @tap="submit">保存这道菜</button>
			</view>
		</view>
	</view>
</template>

<script setup>
import { reactive, ref, watch, nextTick, onBeforeUnmount } from 'vue'
import { validateRecipeDraft } from '../utils/recipeDraft.js'

const props = defineProps({ visible: { type: Boolean, default: false } })
const emit = defineEmits(['close', 'save'])
const draft = reactive({ name: '', minutes: '', ingredientsText: '', stepsText: '', tagsText: '' })
const errors = ref({})

watch(() => props.visible, (visible) => {
	if (visible) {
		draft.name = ''
		draft.minutes = ''
		draft.ingredientsText = ''
		draft.stepsText = ''
		draft.tagsText = ''
		errors.value = {}
	}
})

function submit() {
	const result = validateRecipeDraft(draft)
	errors.value = result.errors
	if (!result.valid) return
	emit('save', { ...draft })
}

const editorPanel = ref(null)
// #ifdef H5
let editorPreviousFocus = null
let editorPreviousOverflow = ''
let editorLocked = false
function editorKeys(event) {
 if (document.querySelector('uni-modal')?.getClientRects().length) return
 const node=editorPanel.value?.$el || editorPanel.value
 if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); emit('close'); return }
 if (event.key !== 'Tab' || !node) return
 const items=[...node.querySelectorAll('uni-button,input,textarea')].filter(n=>n.getClientRects().length && !n.hasAttribute('disabled'))
 const first=items[0],last=items[items.length-1]
 if(event.shiftKey && (document.activeElement===first || document.activeElement===node)) { event.preventDefault(); last?.focus() }
 else if(!event.shiftKey && (document.activeElement===last || document.activeElement===node)) { event.preventDefault(); first?.focus() }
}
function unlockEditor() {
 if (!editorLocked) return
 document.removeEventListener('keydown',editorKeys,true)
 document.body.style.overflow=editorPreviousOverflow
 editorLocked=false
 editorPreviousFocus?.focus?.({preventScroll:true})
}
watch(() => props.visible, async visible => {
 if(!visible) return unlockEditor()
 editorPreviousFocus=document.activeElement; editorPreviousOverflow=document.body.style.overflow
 document.body.style.overflow='hidden'; editorLocked=true
 document.addEventListener('keydown',editorKeys,true)
 await nextTick()
 const node=editorPanel.value?.$el || editorPanel.value
 node?.focus?.({preventScroll:true})
})
onBeforeUnmount(unlockEditor)
// #endif

</script>

<style scoped>
.editor-overlay { position: fixed; inset: 0; z-index: 700; display: flex; align-items: flex-end; justify-content: center; background: rgba(52,45,36,.5); }
.editor-panel { width: 100%; max-height: 92vh; overflow-y: auto; box-sizing: border-box; padding: 38rpx 30rpx calc(34rpx + env(safe-area-inset-bottom)); border: 1px solid var(--archive-line-soft); border-bottom: 0; background: var(--archive-card); box-shadow: 0 -20rpx 70rpx rgba(52,45,36,.16); }
.editor-head { display: flex; align-items: flex-start; justify-content: space-between; }
.editor-kicker { display: block; color: var(--archive-tomato); font-family: Georgia, serif; font-size: 19rpx; letter-spacing: .12em; }
.editor-title { display: block; margin-top: 8rpx; color: var(--archive-ink); font-family: 'Songti SC', serif; font-size: 38rpx; font-weight: 700; }
.editor-close { display: flex; align-items: center; justify-content: center; width: 64rpx; height: 64rpx; border: 1px solid var(--archive-line); color: var(--archive-ink); font-size: 23rpx; }
.editor-field { margin-top: 24rpx; }
.field-label { display: block; margin-bottom: 10rpx; color: var(--archive-soft); font-size: 21rpx; }
.field-input, .field-textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--archive-line); background: var(--archive-paper); color: var(--archive-ink); font-size: 24rpx; }
.field-input { height: 76rpx; padding: 0 18rpx; }
.field-textarea { min-height: 150rpx; padding: 16rpx 18rpx; line-height: 1.6; }
.steps-input { min-height: 190rpx; }
.field-error { display: block; margin-top: 8rpx; color: var(--archive-tomato); font-size: 20rpx; }
.editor-footer { margin-top: 30rpx; }
.editor-hint { display: block; color: var(--archive-muted); font-size: 19rpx; line-height: 1.6; }
.editor-submit { display: flex; align-items: center; justify-content: center; min-height: 82rpx; margin-top: 16rpx; background: var(--archive-tomato); color: #fffaf0; font-size: 25rpx; }
@media (min-width: 700px) { .editor-panel { max-width: 620px; border-radius: 16px 16px 0 0; } }

.editor-panel { outline: none; max-width: 620px; padding: 25px 22px calc(25px + env(safe-area-inset-bottom)); border: 0; border-radius: 16px 16px 0 0; background: var(--archive-paper); }
.editor-title { margin-top: 4px; font-size: 25px; }
.editor-close { width: 44px; height: 44px; margin: 0; padding: 12px; border: 0; border-radius: 50%; background: #eee8dd; }
.editor-close image, .editor-close uni-image { width: 20px; height: 20px; }
.editor-field { margin-top: 20px; }
.field-label { margin-bottom: 8px; font-size: 12px; }
.field-input { height: 46px; padding: 0 12px; font-size: 14px; }
.field-textarea { min-height: 90px; padding: 12px; font-size: 14px; }
.field-input, .field-textarea { border-radius: 9px; background: #fffdf8; }
.steps-input { min-height: 125px; }
.field-error { font-size: 11px; }
.editor-hint { font-size: 11px; }
.editor-submit { min-height: 49px; margin: 13px 0 0; border-radius: 10px; color: #fffdf5; background: var(--archive-olive); font-size: 14px; }
</style>
