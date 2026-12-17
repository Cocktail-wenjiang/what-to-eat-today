import { effectScope, ref, watch } from 'vue'

const STORAGE_KEY = 'what-to-eat:qa-chat-v1'
const MAX_STORED_MESSAGES = 40

const messages = ref([])
const asking = ref(false)
let seq = 0
let hydrated = false

function readSaved() {
	if (typeof uni === 'undefined') return null
	try {
		const raw = uni.getStorageSync(STORAGE_KEY)
		if (!raw) return null
		const value = typeof raw === 'string' ? JSON.parse(raw) : raw
		return value && typeof value === 'object' ? value : null
	} catch {
		return null
	}
}

function persist() {
	if (typeof uni === 'undefined') return
	const stored = messages.value
		.filter((item) => !item.pending && (item.text || item.image))
		.slice(-MAX_STORED_MESSAGES)
		.map((item) => ({
			id: item.id,
			role: item.role,
			text: item.text || '',
			error: Boolean(item.error)
		}))
	try {
		if (!stored.length) uni.removeStorageSync(STORAGE_KEY)
		else uni.setStorageSync(STORAGE_KEY, JSON.stringify({ messages: stored }))
	} catch {
		/* 本机存储不可用时只保留当前会话 */
	}
}

function hydrate() {
	if (hydrated) return
	hydrated = true
	const saved = readSaved()
	if (saved && Array.isArray(saved.messages)) {
		const restored = saved.messages
			.filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.text === 'string')
			.slice(-MAX_STORED_MESSAGES)
			.map((item, index) => ({
				id: Number(item.id) || index + 1,
				role: item.role,
				text: item.text,
				image: '',
				error: Boolean(item.error),
				pending: false
			}))
		messages.value = restored
		seq = restored.reduce((max, item) => Math.max(max, item.id), 0)
	}
	effectScope(true).run(() => {
		watch(messages, persist, { deep: true })
	})
}

export function useQaMessages() {
	hydrate()
	return {
		messages,
		asking,
		nextQaId: () => ++seq,
		replaceQaMessage(id, fields) {
			const index = messages.value.findIndex((item) => item.id === id)
			if (index !== -1) messages.value[index] = { id, role: 'assistant', pending: false, ...fields }
		}
	}
}