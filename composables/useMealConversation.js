import { effectScope, ref, watch } from 'vue'
import { requestMealPlan } from '../api/mealPlan.js'

const SWAP = /^(换一道|换一批|换一个|换道菜|再换一道)[吧呀啊！!。？?]*$/
const FAILURES = new Set(['MODEL_FAILED', 'SCHEMA_INVALID', 'VERIFY_FAILED', 'INVALID_INPUT', 'SESSION_EXPIRED'])

/** 未完成任务标记：只记「有没有任务在跑」，不缓存任何输入或结果 */
const PENDING_KEY = 'what-to-eat:meal-pending'
const CHAT_KEY = 'what-to-eat:meal-chat-v1'
const CONTEXT_TTL_MS = 2 * 60 * 60 * 1000
const MAX_STORED_MESSAGES = 40

function readSavedChat() {
	if (typeof uni === 'undefined') return null
	try {
		const raw = uni.getStorageSync(CHAT_KEY)
		if (!raw) return null
		const value = typeof raw === 'string' ? JSON.parse(raw) : raw
		return value && typeof value === 'object' ? value : null
	} catch {
		return null
	}
}

function writeSavedChat(value) {
	if (typeof uni === 'undefined') return
	try {
		if (!value) uni.removeStorageSync(CHAT_KEY)
		else uni.setStorageSync(CHAT_KEY, JSON.stringify(value))
	} catch {
		/* 本机存储不可用时只保留当前会话 */
	}
}

function readPending() {
	if (typeof uni === 'undefined') return null
	try {
		const raw = uni.getStorageSync(PENDING_KEY)
		if (!raw) return null
		const value = typeof raw === 'string' ? JSON.parse(raw) : raw
		return value && typeof value === 'object' ? value : null
	} catch {
		return null
	}
}

function writePending(value) {
	if (typeof uni === 'undefined') return
	try {
		if (value) uni.setStorageSync(PENDING_KEY, value)
		else uni.removeStorageSync(PENDING_KEY)
	} catch {
		/* 存储不可用时不影响本次会话内的任务状态 */
	}
}

/** 任务编号：MP-日期-时分秒-随机后缀，用于把请求、等待气泡和最终结果对上 */
function makeTaskId(now = new Date()) {
	const pad = (n) => String(n).padStart(2, '0')
	const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
	return `MP-${stamp}-${Math.random().toString(36).slice(2, 6)}`
}

export function useMealConversation(request = requestMealPlan) {
	const messages = ref([])
	const parsing = ref(false)
	const canSwap = ref(false)
	const message = ref('')
	const error = ref(false)
	const degraded = ref(false)
	/** 当前任务编号（无任务时为空） */
	const taskId = ref('')
	const context = ref('')
	let sequence = 0
	let generation = 0

	const saved = readSavedChat()
	if (saved && Array.isArray(saved.messages)) {
		const restored = saved.messages
			.filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.text === 'string')
			.slice(-MAX_STORED_MESSAGES)
			.map((item, index) => ({
				id: index + 1,
				role: item.role,
				text: item.text,
				error: Boolean(item.error),
				degraded: Boolean(item.degraded),
				image: '',
				dishes: Array.isArray(item.dishes) ? item.dishes : [],
				suggestions: Array.isArray(item.suggestions) ? item.suggestions : []
			}))
		messages.value = restored
		sequence = restored.length
	}
	if (saved) {
		const fresh = !saved.savedAt || Date.now() - Number(saved.savedAt) < CONTEXT_TTL_MS
		if (fresh && typeof saved.context === 'string') context.value = saved.context
		canSwap.value = Boolean(saved.canSwap && context.value)
		if (typeof saved.message === 'string') message.value = saved.message
		error.value = Boolean(saved.error)
		degraded.value = Boolean(saved.degraded)
	}

	function persist() {
		const storedMessages = messages.value
			.filter((item) => !item.pending && (item.text || item.dishes?.length || item.suggestions?.length))
			.slice(-MAX_STORED_MESSAGES)
			.map((item) => ({
				role: item.role,
				text: item.text || '',
				error: Boolean(item.error),
				degraded: Boolean(item.degraded),
				dishes: item.dishes || [],
				suggestions: item.suggestions || []
			}))
		if (!storedMessages.length && !context.value) {
			writeSavedChat(null)
			return
		}
		writeSavedChat({
			messages: storedMessages,
			context: context.value,
			canSwap: canSwap.value,
			message: message.value,
			error: error.value,
			degraded: degraded.value,
			savedAt: Date.now()
		})
	}

	effectScope(true).run(() => {
		watch([messages, context, canSwap, message, error, degraded], persist, { deep: true })
	})

	/** 刷新后的一次性提示：上一次任务没跑完，明确告知不会恢复 */
	const restoreNotice = ref('')
	const unfinished = readPending()
	if (unfinished) {
		restoreNotice.value = '上一次选菜还没完成，刷新后不会接着出结果，麻烦重新说一次手头的食材。'
		writePending(null)
	}

	function markPending() {
		writePending({ taskId: taskId.value, at: Date.now() })
	}

	async function send(payload = {}) {
		if (parsing.value) return null
		const text = String(payload.text || '').trim()
		const swap = payload.action === 'swap' || SWAP.test(text)
		if (!text && !swap) return null
		const current = generation
		// 每次提交一个新任务编号：并发交错时按编号判定结果属于谁
		taskId.value = makeTaskId()
		const currentTask = taskId.value
		markPending()
		const userBubble = { id: ++sequence, role: 'user', text: swap ? '换一道' : text, taskId: currentTask }
		messages.value.push(userBubble)
		const bubble = { id: ++sequence, role: 'assistant', text: '', pending: true, taskId: currentTask }
		messages.value.push(bubble)
		parsing.value = true
		try {
			const result = await request({ text, action: swap ? 'swap' : 'ask', context: context.value, taskId: currentTask })
			if (generation !== current) return null
			// 服务端会回传任务编号；编号对不上说明是另一个任务的结果，直接丢弃
			if (result?.taskId && result.taskId !== currentTask) return null
			if (taskId.value !== currentTask) return null
			context.value = result.context || ''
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
			if (generation === current) {
				parsing.value = false
				taskId.value = ''
				writePending(null)
			}
		}
	}

	/**
	 * 放弃等待：只停止界面等待，不中断已经发出的模型调用。
	 * generation 自增后，迟到的结果会被丢弃，不会重新写回气泡。
	 */
	function cancel() {
		if (!parsing.value) return false
		generation++
		parsing.value = false
		taskId.value = ''
		writePending(null)
		const last = messages.value[messages.value.length - 1]
		if (last && last.pending) {
			Object.assign(last, {
				pending: false, canceled: true, error: false,
				text: '这次先不等了，结果不会再显示。需要的话，重新说一次食材就好。'
			})
		}
		message.value = last?.text || '这次先不等了。'
		return true
	}

	function reset() {
		generation++
		context.value = ''
		messages.value = []
		parsing.value = false
		canSwap.value = false
		message.value = ''
		error.value = false
		degraded.value = false
		taskId.value = ''
		writePending(null)
	}

	return {
		messages, parsing, canSwap, message, error, degraded, taskId, restoreNotice,
		send, cancel, reset
	}
}
