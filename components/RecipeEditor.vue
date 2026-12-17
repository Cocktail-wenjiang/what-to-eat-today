<template>
	<view v-if="visible" class="editor-overlay" @tap="$emit('close')">
		<view ref="editorPanel" class="editor-panel" role="dialog" aria-modal="true" aria-label="写下你的拿手菜" tabindex="-1" @tap.stop>
			<view class="editor-head">
				<view>
					<text class="editor-kicker">MY OWN RECIPE / 私房配方</text>
					<text class="editor-title">写下你的拿手菜</text>
				</view>
				<button role="button" tabindex="0" class="editor-close" aria-label="关闭菜谱编辑" @tap="$emit('close')"><image src="/static/icons/x.svg" mode="aspectFit" /></button>
			</view>

			<view class="editor-spread">
			<view class="editor-photo-column">
			<view class="editor-photo-field">
				<text class="field-label">成品照片（可选）</text>
				<button role="button" tabindex="0" class="photo-picker" :class="{ 'has-photo': draft.image }" @tap="chooseRecipePhoto">
					<image v-if="draft.image" class="photo-preview" :src="draft.image" mode="aspectFill" />
					<view v-else class="photo-placeholder"><text class="photo-plus">＋</text><text>添加一道菜的照片</text></view>
				</button>
				<button v-if="draft.image" role="button" tabindex="0" class="photo-remove" @tap="removeRecipePhoto">移除照片</button>
				<text v-if="photoError" class="field-error">{{ photoError }}</text>
			</view>
			<text class="editor-photo-caption">把熟悉的味道，留在这一页。</text>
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
			</view>
			<view class="editor-recipe-column">
			<view class="editor-field">
				<text class="field-label">食材与用量（含调味料）</text>
				<textarea aria-label="食材与用量，一行一种" v-model="draft.ingredientsText" class="field-textarea" maxlength="500" placeholder="一行一种，例如鸡蛋 2 个、生抽 15 毫升、盐 2 克" />
				<text v-if="errors.ingredientsText" class="field-error">{{ errors.ingredientsText }}</text>
			</view>
			<view class="editor-field">
				<text class="field-label">做法步骤</text>
				<textarea aria-label="做法步骤，一行一步" v-model="draft.stepsText" class="field-textarea steps-input" maxlength="1000" placeholder="一行一步，写清切配大小、调料用量、火候和时间，以及做到什么状态再进行下一步" />
				<text v-if="errors.stepsText" class="field-error">{{ errors.stepsText }}</text>
			</view>
			<view class="editor-field">
				<text class="field-label">标签（可选）</text>
				<input aria-label="标签，可选" v-model="draft.tagsText" class="field-input" maxlength="80" placeholder="家常，快捷" />
			</view>
			</view>
			</view>

			<view class="editor-footer">
				<text class="editor-hint">保存后会出现在菜谱库和「我的手帐 · 我的拿手菜」里，只保存在当前设备</text>
				<button role="button" tabindex="0" class="editor-submit" @tap="submit">保存这道菜</button>
			</view>
		</view>
	</view>
</template>

<script setup>
import { reactive, ref, watch, nextTick, onBeforeUnmount } from 'vue'
import { validateRecipeDraft } from '../utils/recipeDraft.js'
import { choosePhoto, toImageDataUrl } from '../utils/image.js'

const props = defineProps({ visible: { type: Boolean, default: false } })
const emit = defineEmits(['close', 'save'])
const draft = reactive({ name: '', minutes: '', ingredientsText: '', stepsText: '', tagsText: '', image: '' })
const errors = ref({})
const photoError = ref('')

watch(() => props.visible, (visible) => {
	if (visible) {
		draft.name = ''
		draft.minutes = ''
		draft.ingredientsText = ''
		draft.stepsText = ''
		draft.tagsText = ''
		draft.image = ''
		errors.value = {}
		photoError.value = ''
	}
})

async function chooseRecipePhoto() {
	photoError.value = ''
	const filePath = await choosePhoto()
	if (!filePath) return
	try {
		const { dataUrl } = await toImageDataUrl(filePath)
		draft.image = dataUrl
	} catch (error) {
		photoError.value = error?.message || '图片读取失败，请换一张试试'
	}
}

function removeRecipePhoto() {
	draft.image = ''
	photoError.value = ''
}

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
.editor-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 700; display: flex; align-items: center; justify-content: center; padding: 28px; background: rgba(32,52,42,.7); backdrop-filter: blur(5px); }
.editor-panel { outline: none; width: 100%; max-width: 890px; max-height: 90vh; overflow-y: auto; padding: 30px; border: 1px solid var(--archive-ink); background: var(--archive-card); box-shadow: 8px 8px 0 #d2bd83; }
.editor-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; padding-bottom: 23px; border-bottom: 1px dashed var(--archive-line); }
.editor-kicker { display: block; color: var(--archive-olive); font-family: 'Courier New', monospace; font-size: 10px; letter-spacing: .1em; }
.editor-title { display: block; margin-top: 12px; color: var(--archive-ink); font-family: 'Songti SC', serif; font-size: 33px; font-weight: 700; }
.editor-close { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 40px; height: 40px; margin: 0; padding: 10px; border: 1px solid var(--archive-ink); border-radius: 0; background: transparent; box-shadow: 2px 2px 0 var(--archive-ink); }
.editor-close image { width: 19px; height: 19px; }
.editor-spread { display: grid; grid-template-columns: .85fr 1.15fr; gap: 28px; margin-top: 28px; }
.editor-photo-column { padding-right: 28px; border-right: 1px solid var(--archive-line); }
.editor-field { margin-top: 20px; }
.editor-recipe-column > .editor-field:first-child { margin-top: 0; }
.editor-photo-field { position: relative; }
.editor-photo-field::before { content: ''; position: absolute; z-index: 1; top: 22px; left: 37%; width: 70px; height: 20px; background: #d4b16780; transform: rotate(-6deg); pointer-events: none; }
.photo-picker { display: flex; align-items: center; justify-content: center; width: 100%; height: 196px; margin: 12px 0 0; padding: 9px; overflow: hidden; border: 1px solid var(--archive-line); border-radius: 0; background: var(--archive-olive-soft); color: var(--archive-olive); box-shadow: 3px 4px 0 #252c2515; transform: rotate(-1deg); }
.photo-picker.has-photo { border-style: solid; background: var(--archive-paper); }
.photo-preview { display: block; width: 100%; height: 100%; }
.photo-placeholder { display: flex; align-items: center; flex-direction: column; gap: 8px; font-size: 12px; }
.photo-plus { font-size: 28px; line-height: 1; }
.photo-remove { min-height: 38px; margin: 5px 0 0 auto; padding: 0 4px; color: var(--archive-tomato); background: transparent; font-size: 12px; }
.editor-photo-caption { display: block; margin-top: 13px; text-align: center; color: var(--archive-olive); font-family: 'KaiTi', serif; font-size: 13px; }
.field-label { display: block; margin-bottom: 8px; color: var(--archive-soft); font-size: 12px; }
.field-input, .field-textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--archive-line); border-radius: 0; background: #f7f4e9; color: var(--archive-ink); font-size: 14px; }
.field-input { height: 46px; padding: 0 12px; font-size: 14px; }
.field-textarea { min-height: 105px; padding: 12px; line-height: 1.8; }
.steps-input { min-height: 157px; }
.field-error { display: block; margin-top: 7px; color: var(--archive-tomato); font-size: 11px; }
.editor-footer { display: flex; align-items: center; gap: 25px; margin-top: 28px; padding-top: 22px; border-top: 1px dashed var(--archive-line); }
.editor-hint { flex: 1; display: block; color: var(--archive-muted); font-size: 11px; line-height: 1.8; }
.editor-submit { display: flex; align-items: center; justify-content: center; min-height: 49px; margin: 0; padding: 12px 28px; border: 1px solid var(--archive-ink); border-radius: 0; color: #fffdf5; background: var(--archive-olive); font-size: 14px; box-shadow: 3px 3px 0 var(--archive-ink); }
@media (max-width: 760px) {
 .editor-overlay { align-items: flex-end; padding: 18px 12px 0; }
 .editor-panel { max-height: 92vh; padding: 24px 21px calc(25px + env(safe-area-inset-bottom)); box-shadow: 5px -5px 0 #d2bd83; }
 .editor-title { font-size: 27px; }
 .editor-kicker { font-size: 9px; }
 .editor-spread { grid-template-columns: 1fr; gap: 23px; margin-top: 23px; }
 .editor-photo-column { padding-right: 0; border-right: 0; }
 .photo-picker { height: 160px; }
 .editor-footer { flex-direction: column; align-items: stretch; gap: 14px; }
}
</style>
