import { computed, ref } from 'vue'
import { createSpeechInput } from '../utils/speechInput.js'

/**
 * 语音输入状态封装：统一管理识别状态、实时预览、错误提示与草稿回填。
 * 页面只负责传入长度上限、草稿读写与可选的启动条件。
 */
export function useVoiceInput({ maxLength, listeningHint, canStart, getDraft, setDraft }) {
	const state = ref('idle')
	const preview = ref('')
	const error = ref('')
	const active = computed(() => state.value !== 'idle')
	const status = computed(() => {
		if (error.value) return error.value
		if (state.value === 'starting') return '正在打开麦克风，请允许使用麦克风'
		if (state.value === 'processing') return '正在整理识别文字…'
		if (state.value === 'listening') return preview.value || listeningHint
		return ''
	})
	let prefix = ''
	const input = createSpeechInput({
		onText(text) {
			setDraft((prefix + text).slice(0, maxLength))
			if (prefix.length + text.length >= maxLength) {
				input.stop()
				error.value = `已达到${maxLength}字上限，请确认后发送`
			}
		},
		onState(value) { state.value = value },
		onPreview(value) { preview.value = value },
		onError(message) { error.value = message }
	})

	function toggle() {
		if (canStart && !canStart()) return
		if (active.value) {
			input.stop()
			return
		}
		error.value = ''
		prefix = getDraft()
		if (prefix.length >= maxLength) {
			error.value = `输入已达到${maxLength}字上限，请删减后再使用语音`
			return
		}
		input.start()
	}

	function cancel() {
		input.cancel()
		error.value = ''
	}

	return { state, error, active, status, toggle, cancel }
}