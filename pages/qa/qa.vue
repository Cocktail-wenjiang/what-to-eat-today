<template>
 <view class="qa-shell">
  <view class="qa-topbar"><view class="qa-brand"><view class="qa-brand-icon"><image src="/static/icons/message-circle-more.svg" mode="aspectFit" /></view><view><text class="brand-name">厨房小助手</text><text class="brand-sub">关于吃饭的事，慢慢聊。</text></view></view><button role="button" tabindex="0" v-if="messages.length" class="qa-clear" :disabled="asking" @tap="clearChat"><image src="/static/icons/plus.svg" mode="aspectFit" /><text>新对话</text></button><view v-else class="qa-head-note"><view /><text>随时问我</text></view></view>
  <scroll-view class="qa-stream" scroll-y :scroll-top="scrollTop" :scroll-with-animation="true" :show-scrollbar="false">
   <view v-if="!messages.length" class="qa-empty"><view class="qa-welcome-symbol"><image src="/static/icons/sparkles-selected.svg" mode="aspectFit" /></view><text class="qa-empty-title">厨房里的事，<text class="qa-title-second">一起想办法。</text></text><text class="qa-empty-hint">火候总是拿不准？食材不知道怎么搭？
做饭时的小疑问，在这里找到答案。</text><view class="qa-samples"><button role="button" tabindex="0" v-for="(sample,index) in SAMPLES" :key="sample" class="qa-sample" @tap="useSample(sample)"><image class="qa-sample-mark" :src="index === 1 ? '/static/icons/heart.svg' : '/static/icons/book-open-muted.svg'" mode="aspectFit" /><text class="qa-sample-text">{{ sample }}</text><image class="qa-sample-arrow" src="/static/icons/chevron-right.svg" mode="aspectFit" /></button></view><text class="qa-empty-note">回答会结合菜谱资料，附上可查阅的依据。</text></view>
   <view v-for="item in messages" :key="item.id" class="qa-row" :class="item.role === 'user' ? 'qa-row-user' : 'qa-row-ai'"><view v-if="item.role !== 'user'" class="qa-message-avatar"><image src="/static/icons/sparkles-selected.svg" mode="aspectFit" /></view><view class="qa-bubble" :class="[item.role === 'user' ? 'qa-bubble-user' : 'qa-bubble-ai', item.error ? 'qa-bubble-error' : '']"><view v-if="item.pending" class="qa-typing"><text class="qa-typing-text">正在翻看菜谱</text><view class="qa-dot" /><view class="qa-dot" /><view class="qa-dot" /></view><text v-else class="qa-bubble-text">{{ item.text }}</text><view v-if="!item.pending && item.titles && item.titles.length" class="qa-refs"><image src="/static/icons/book-open-muted.svg" mode="aspectFit" /><text class="qa-refs-text">参考 {{ formatRefs(item.titles) }}</text></view></view></view>
   <view class="qa-stream-end" />
  </scroll-view>
  <view class="qa-compose-area"><view class="qa-composer"><view class="qa-composer-field"><input v-model="draft" class="qa-composer-input" :disabled="asking" aria-label="输入做饭问题" placeholder="今天，有什么想问的？" placeholder-style="color: #716c61" :maxlength="MAX_LEN" confirm-type="send" @confirm="sendText" /></view><button role="button" tabindex="0" class="qa-send" :disabled="!canSend" aria-label="发送问题" @tap="sendText"><image src="/static/icons/arrow-up-light.svg" mode="aspectFit" /></button></view><text class="qa-compose-note">从一道家常菜开始，把日子过得有滋有味。</text></view>
  <BottomTabbar active="qa" />
 </view>
</template>
<script setup>
/**
 * 知识问答页
 *
 * 形态：整屏对话页 —— 顶部品牌栏 + 中部对话流 + 底部输入条。
 *
 * 与首页 AI 助手（改条件）的分工：
 *   - AI 助手负责把一句话翻译成推荐条件，落到表单上；
 *   - 本页负责「问知识」——某道菜怎么做、食材怎么搭，回答带来源标题。
 *
 * 边界：
 *   - 只呈现产品信息：气泡里只有答案与「依据：《菜名》」，不暴露任何技术字段；
 *   - 任何失败都收敛成一句「暂时查不到，稍后再试」，原始错误不上屏；
 *   - 请求加本地超时：云端迟迟不回时用户不会一直卡在「正在查找…」。
 */
import { ref, computed, watch, nextTick } from 'vue'
import BottomTabbar from '../../components/BottomTabbar.vue'
import { isCloudHealthy, isQuotaExhausted, noteSuccess, noteFailure, describeCloudState, cloudTargetLine } from '../../utils/cloudHealth.js'
import { cloudCallsEnabled } from '../../utils/cloudHealth.js'
import { findLocalAnswer } from '../../utils/localAnswer.js'

/** 输入长度上限，与云函数的 maxQuestion 保持一致 */
const MAX_LEN = 200
/**
 * 本地超时：超过这个时间就当作失败，让界面给出可重试的提示。
 * 必须**大于** ragQuery 云函数的超时（package.json 的 cloudfunction-config.timeout = 30 s），
 * 让云端先自己收尾——云函数按「内存 × 执行时长」计费，客户端提前放弃不会停止计费。
 *
 * 2026-10-24 从 28 s 放宽到 34 s：放宽取材后「库外问题」也要能答，而库外回答
 * 没有资料可依，模型推理更长（实测最慢 16.0 s，1008 个 token 里 839 个是推理）。
 * 云端单次请求上限已提到 22 s、函数超时提到 30 s，客户端必须同步留出余量。
 */
const TIMEOUT = 34000

/**
 * 云端失败码 → 给**控制台**看的下一步动作。
 *
 * 界面上仍然只显示一句人话（项目约定：不暴露链路名、配额、原始报错），
 * 但排查时「not-configured」和「model-unavailable」如果都只打一行枚举，
 * 看日志的人还得去翻云函数源码才知道该动哪里。这里直接把动作写出来。
 */
const QA_ERROR_HINT = {
	'not-configured':
		'云函数没读到模型密钥。到 uniCloud 控制台 → 该空间 → ragQuery → 环境变量，配置 DASHSCOPE_API_KEY（或 AI_API_KEY），或确认 config.local.js 已随函数上传',
	'model-unavailable':
		'密钥读到了，但模型调用失败。检查 AI_API_URL 网关地址是否可达、密钥是否有效、网关余额/额度，再看云函数日志里的 [ragQuery] 生成失败',
	'empty-question': '问题为空，未发起调用'
}

/** 示例问题：覆盖做法、火候、现有食材三类常见问法，点一下即发出 */
const SAMPLES = [
	'微波蒸蛋要蒸几分钟？',
	'番茄炒蛋怎么做才不出水？',
	'我有土豆和鸡腿，能做点什么？'
]

/** 对话消息流：[{ id, role, text, titles, error, pending }] */
const messages = ref([])
/** 输入框草稿 */
const draft = ref('')
/** 正在等待回答 */
const asking = ref(false)

let seq = 0
function nextId() {
	seq += 1
	return 'm' + seq
}

/**
 * 触发「滚到底」的哨兵值。
 * scroll-view 的 scroll-top 只在值变化时才应用，故每次自增一个远大于任何真实高度的值，
 * 浏览器会把超出的部分夹到最大值，效果就是稳定滚到底。
 */
const scrollTop = ref(0)
const SCROLL_SENTINEL = 100000

watch(
	() => [messages.value.length, asking.value],
	() => {
		nextTick(() => {
			scrollTop.value += SCROLL_SENTINEL
		})
	}
)

const canSend = computed(() => !asking.value && !!draft.value.trim())

/** 把来源标题拼成一行；去重后最多展示 3 个，避免引用行过长 */
function formatRefs(titles) {
	const unique = []
	titles.forEach((t) => {
		if (t && unique.indexOf(t) === -1) unique.push(t)
	})
	return unique
		.slice(0, 3)
		.map((t) => '《' + t + '》')
		.join('')
}

/** 给 Promise 套一层超时，避免界面无限等待 */
function withTimeout(promise, ms) {
	let timer = null
	const timeout = new Promise((_resolve, reject) => {
		timer = setTimeout(() => reject(new Error('timeout')), ms)
	})
	return Promise.race([promise, timeout]).finally(() => {
		if (timer) clearTimeout(timer)
	})
}

/** 已完成的问答对，作为多轮上下文发给云端（帮助理解「它呢」「再详细点」这类指代） */
function buildHistory() {
	return messages.value
		.filter((m) => !m.pending && !m.error && m.text)
		.map((m) => ({ role: m.role, content: m.text }))
		.slice(-6)
}

/**
 * 云端不可用时的本地兜底回答。
 *
 * 只覆盖「问的正好是菜谱库里已有的菜」这一类——这类问题本来就不需要模型，
 * 菜谱原文就在 `static/data/recipes.json` 里，断网也能读。
 * 命中就上屏并返回 true；没命中返回 false，由调用方给失败提示。
 *
 * 措辞上刻意说明「先把做法给你」，不假装是模型现场组织的回答。
 */
async function replyFromLocal(text, pending) {
	let local = null
	try {
		local = await findLocalAnswer(text)
	} catch (error) {
		return false
	}
	if (!local) return false

	const index = messages.value.indexOf(pending)
	if (index === -1) return false
	messages.value[index] = {
		id: pending.id,
		role: 'assistant',
		text: `这会儿 AI 有点忙，先把《${local.title}》的做法给你：${local.text}`,
		titles: [local.title],
		error: false,
		pending: false
	}
	return true
}

async function ask(question) {
	const text = String(question || '').trim()
	if (!text || asking.value) return

	messages.value.push({ id: nextId(), role: 'user', text, titles: [], error: false, pending: false })
	const pending = { id: nextId(), role: 'assistant', text: '', titles: [], error: false, pending: true }
	messages.value.push(pending)
	asking.value = true

	// 多轮上下文：取本轮之前的问答对。
	// buildHistory 会带上刚插入的本轮问题，故去掉最后一条。
	const context = buildHistory().slice(0, -1)

	try {
		if (!cloudCallsEnabled() || typeof uniCloud === 'undefined' || !uniCloud || typeof uniCloud.callFunction !== 'function') {
			throw new Error('unavailable')
		}
		/**
		 * 云端已知不可用（额度耗尽 / 连续失败）时**不发请求**，直接给可重试的提示。
		 *
		 * 为什么在问答页尤其重要：一次问答要等 5~18 s，按 128 MB 规格折合
		 * 0.6~2.3 GBs。明知配额已耗尽还去撞一次，用户白等一个超时、
		 * 额度白烧一次、控制台白刷一条错误，三头不讨好。
		 */
		if (!isCloudHealthy()) {
			// 熔断期间照样能答「菜谱库里已有的菜」：本地数据不依赖云端，
			// 这类问题本来就不需要模型参与。
			if (await replyFromLocal(text, pending)) {
				console.info('[qa] 云端熔断中，已用本地菜谱作答：', describeCloudState())
				return
			}
			const index = messages.value.indexOf(pending)
			if (index !== -1) {
				messages.value[index] = {
					id: pending.id,
					role: 'assistant',
					text: isQuotaExhausted()
						? '这会儿问答有点忙不过来，过一会儿再问我哈～'
						: '哎，这会儿没查出来，稍等一下再问我？',
					titles: [],
					error: true,
					pending: false
				}
			}
			console.warn('[qa] 云端熔断中，未发起请求：', describeCloudState())
			return
		}
		const res = await withTimeout(
			uniCloud.callFunction({ name: 'ragQuery', data: { question: text, history: context } }),
			TIMEOUT
		)
		noteSuccess()
		// 服务端结果取 res.result；错误时只有稳定的 error 枚举，没有原始报错
		const result = res && res.result
		const index = messages.value.indexOf(pending)
		if (result && result.ok && result.answer) {
			messages.value[index] = {
				id: pending.id,
				role: 'assistant',
				text: String(result.answer),
				titles: (result.citations || []).map((c) => c && c.title).filter(Boolean),
				error: false,
				pending: false
			}
		} else {
			// 诊断走控制台，界面只给人话：ok:false 时服务端只回稳定枚举（not-configured / model-unavailable）
			const code = (result && result.error) || 'unknown'
			console.warn(
				'[qa] 云端未返回可用答案：',
				code,
				QA_ERROR_HINT[code] ? '→ ' + QA_ERROR_HINT[code] : '',
				result || ''
			)
			messages.value[index] = {
				id: pending.id,
				role: 'assistant',
				text: '哎，这会儿没查出来，稍等一下再问我？',
				titles: [],
				error: true,
				pending: false
			}
		}
	} catch (error) {
		// 交给熔断模块判定：配额耗尽进长冷却，超时/网络进短冷却
		const kind = noteFailure(error, '[qa]')
		// 带上运行时云空间：`resource exhausted` 这类错误必须能一眼看出
		// 是「哪个空间」在报，否则换空间后无法判断请求有没有真的换过去。
		console.warn('[qa] 调用失败', (error && (error.errMsg || error.message)) || error, '｜', cloudTargetLine())
		// 云端挂了不代表答不了：用户问的若是库里已有的菜，本地就能给出做法
		if (await replyFromLocal(text, pending)) return
		const index = messages.value.indexOf(pending)
		if (index !== -1) {
			messages.value[index] = {
				id: pending.id,
				role: 'assistant',
				text: kind === 'quota' ? '这会儿问答有点忙不过来，过一会儿再问我哈～' : '哎，这会儿没查出来，稍等一下再问我？',
				titles: [],
				error: true,
				pending: false
			}
		}
	} finally {
		asking.value = false
	}
}

function sendText() {
	if (!canSend.value) return
	const text = draft.value.trim()
	draft.value = ''
	ask(text)
}

/** 示例问题：直接作为一条消息发出，不落进输入框再让用户按一次发送 */
function useSample(sample) {
	if (asking.value) return
	ask(sample)
}

function clearChat() {
	if (asking.value) return
	messages.value = []
	scrollTop.value = 0
}

/** 返回上一页；直接从外部打开本页时退回首页 */
function goBack() {
	uni.navigateBack({
		fail: () => uni.reLaunch({ url: '/pages/index/index' })
	})
}
</script>
<style scoped>
.qa-shell { display: flex; flex-direction: column; height: 100vh; height: 100dvh; padding-bottom: calc(74px + env(safe-area-inset-bottom)); color: var(--archive-ink); background: var(--archive-paper); }
.qa-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-shrink: 0; width: 100%; max-width: 780px; margin: 0 auto; padding: calc(var(--status-bar-height, 0px) + 20px) 20px 17px; border-bottom: 1px solid var(--archive-line); }
.qa-brand { display: flex; align-items: center; gap: 10px; }
.qa-brand-icon { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 12px; background: var(--archive-olive-soft); }
.qa-brand-icon image, .qa-brand-icon uni-image { width: 21px; height: 21px; }
.brand-name { display: block; font-size: 17px; font-weight: 650; }
.brand-sub { display: block; margin-top: 4px; color: var(--archive-soft); font-size: 10px; }
.qa-head-note { display: flex; align-items: center; gap: 5px; color: var(--archive-soft); font-size: 10px; }
.qa-head-note > view, .qa-head-note > uni-view { width: 5px; height: 5px; border-radius: 50%; background: var(--archive-olive); }
.qa-clear { display: flex; align-items: center; gap: 5px; min-height: 44px; margin: 0; padding: 8px 0 8px 8px; color: var(--archive-soft); background: transparent; font-size: 11px; }
.qa-clear image, .qa-clear uni-image { width: 15px; height: 15px; }
.qa-stream { flex: 1; height: 0; min-height: 0; width: 100%; max-width: 780px; margin: 0 auto; padding: 0 20px; }
.qa-empty { padding: 38px 0 20px; }
.qa-welcome-symbol { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin-bottom: 21px; border-radius: 15px; background: #ece8dc; }
.qa-welcome-symbol image, .qa-welcome-symbol uni-image { width: 27px; height: 27px; }
.qa-empty-title { display: block; color: var(--archive-ink); font-family: 'Songti SC','SimSun',serif; font-size: 31px; font-weight: 700; line-height: 1.55; }
.qa-title-second { display: block; color: var(--archive-tomato); }
.qa-empty-hint { display: block; margin-top: 13px; color: var(--archive-soft); font-size: 12px; line-height: 1.9; white-space: pre-line; }
.qa-samples { display: flex; flex-direction: column; gap: 0; margin-top: 26px; border-top: 1px solid var(--archive-line); }
.qa-sample { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 58px; margin: 0; padding: 12px 0; border-bottom: 1px solid var(--archive-line); border-radius: 0; background: transparent; text-align: left; }
.qa-sample-mark { width: 17px; height: 17px; flex-shrink: 0; }
.qa-sample-text { flex: 1; color: var(--archive-ink); font-size: 12px; line-height: 1.7; }
.qa-sample-arrow { width: 15px; height: 15px; }
.qa-empty-note { display: block; margin-top: 18px; color: var(--archive-soft); font-size: 10px; }
.qa-row { display: flex; align-items: flex-start; gap: 8px; margin-top: 23px; }
.qa-row-user { justify-content: flex-end; }
.qa-message-avatar { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: 0 0 28px; margin-top: 3px; border-radius: 9px; background: var(--archive-olive-soft); }
.qa-message-avatar image, .qa-message-avatar uni-image { width: 16px; height: 16px; }
.qa-bubble { max-width: 88%; padding: 13px 15px; }
.qa-bubble-ai { max-width: calc(100% - 36px); border-radius: 3px 13px 13px 13px; background: #f0ece3; }
.qa-bubble-user { border-radius: 13px 3px 13px 13px; background: var(--archive-olive); }
.qa-bubble-text { color: var(--archive-ink); font-size: 14px; line-height: 1.95; white-space: pre-wrap; overflow-wrap: anywhere; }
.qa-bubble-user .qa-bubble-text { color: #fffdf5; }
.qa-bubble-error { background: var(--archive-tomato-soft); }
.qa-bubble-error .qa-bubble-text { color: var(--archive-tomato); }
.qa-refs { display: flex; align-items: flex-start; gap: 5px; margin-top: 12px; padding-top: 11px; border-top: 1px solid var(--archive-line); }
.qa-refs image, .qa-refs uni-image { width: 13px; height: 13px; flex-shrink: 0; margin-top: 2px; }
.qa-refs-text { color: var(--archive-soft); font-size: 10px; line-height: 1.7; overflow-wrap: anywhere; }
.qa-typing { display: flex; align-items: center; gap: 4px; min-height: 24px; }
.qa-typing-text { margin-right: 5px; color: var(--archive-soft); font-size: 12px; }
.qa-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--archive-olive); animation: qa-pulse 1.2s ease-in-out infinite; }
.qa-dot:nth-last-child(2) { animation-delay: .16s; }
.qa-dot:last-child { animation-delay: .32s; }
@keyframes qa-pulse { 0%,70%,100% { opacity: .3; } 35% { opacity: 1; } }
.qa-stream-end { height: 25px; }
.qa-compose-area { flex-shrink: 0; width: 100%; max-width: 780px; margin: 0 auto; padding: 10px 16px 8px; }
.qa-composer { display: flex; align-items: center; gap: 8px; padding: 5px; border: 1px solid #ded7ca; border-radius: 13px; background: #fffdf8; }
.qa-composer-field { flex: 1; min-width: 0; }
.qa-composer-input { width: 100%; height: 43px; padding: 0 9px; color: var(--archive-ink); font-size: 13px; }
.qa-send { display: flex; align-items: center; justify-content: center; width: 43px; height: 43px; flex: 0 0 43px; margin: 0; padding: 11px; border-radius: 9px; color: #fff; background: var(--archive-olive); }
.qa-send image, .qa-send uni-image { width: 20px; height: 20px; }
.qa-send[disabled] { background: #e8e4db; opacity: 1; }
.qa-send[disabled] image, .qa-send[disabled] uni-image { opacity: .6; filter: brightness(.5); }
.qa-compose-note { display: block; margin-top: 8px; color: var(--archive-soft); font-size: 9px; text-align: center; }
@media (min-width: 700px) { .qa-empty { padding-top: 55px; } .qa-empty-title { font-size: 39px; } .qa-empty-hint { font-size: 14px; } .qa-sample-text { font-size: 14px; } }
@media (prefers-reduced-motion: reduce) { .qa-dot { animation: none; opacity: .7; } }
</style>
