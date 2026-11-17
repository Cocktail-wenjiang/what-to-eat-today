import { ref } from 'vue'
import { requestMealPlan } from '../api/mealPlan.js'

const SWAP = /^(换一道|换一批|换一个|换道菜|再换一道)[吧呀啊！!。？?]*$/
const FAILURES = new Set(['MODEL_FAILED', 'SCHEMA_INVALID', 'VERIFY_FAILED', 'INVALID_INPUT', 'SESSION_EXPIRED'])

export function useMealConversation(request = requestMealPlan) {
	const messages = ref([])
	const parsing = ref(false)
	const canSwap = ref(false)
	const message = ref('')
	const error = ref(false)
	const degraded = ref(false)
	let context = ''
	let sequence = 0
	let generation = 0

	async function send(payload = {}) {
		if (parsing.value) return null
		const text = String(payload.text || '').trim()
		const swap = payload.action === 'swap' || SWAP.test(text)
		if (!text && !swap) return null
		const current = generation
		messages.value.push({ id: ++sequence, role: 'user', text: swap ? '换一道' : text })
		messages.value.push({ id: ++sequence, role: 'assistant', text: '', pending: true })
		const bubble = messages.value[messages.value.length - 1]
		parsing.value = true
		try {
			const result = await request({ text, action: swap ? 'swap' : 'ask', context })
			if (generation !== current) return null
			context = result.context || ''
			canSwap.value = Boolean(result.canSwap)
			message.value = result.message
			error.value = FAILURES.has(result.status)
			degraded.value = Boolean(result.degraded)
			Object.assign(bubble, {
				pending: false, text: result.message, error: error.value, status: result.status,
				degraded: Boolean(result.degraded),
				dishes: result.dishes || [], suggestions: result.suggestions || []
			})
			return result
		} catch (err) {
			if (generation !== current) return null
			message.value = err?.message || '这次没有选好菜，请再试一次'
			error.value = true
			Object.assign(bubble, { pending: false, error: true, text: message.value })
			return null
		} finally {
			if (generation === current) parsing.value = false
		}
	}
	function reset() {
		generation++
		context = ''
		messages.value = []
		parsing.value = false
		canSwap.value = false
		message.value = ''
		error.value = false
		degraded.value = false
	}
	return { messages, parsing, canSwap, message, error, degraded, send, reset }
}
