<template>
	<view class="shot-shell">
  <SiteHeader active="shot" />
  <view class="shot-workspace scrap-container">
   <view class="shot-introduction"><button role="button" tabindex="0" class="scrap-link shot-back" aria-label="返回上一页" @tap="goBack">← 返回上一页</button><text class="scrap-eyebrow">A SNAPSHOT OF INSPIRATION</text><text class="shot-cover-title">灵感，<text>就在镜头里。</text></text><text class="scrap-description">把手边的食材拍下来，<text>看看今天能拼出怎样的一餐。</text></text><view class="shot-instructions"><view><text class="instruction-mark">☀</text><view><text>找一点好光线</text><text>明亮、清晰，更容易认出食材。</text></view></view><view><text class="instruction-mark">⊞</text><view><text>把食材放在一起</text><text>让每一样都完整出现在画面里。</text></view></view><view><text class="instruction-mark">↗</text><view><text>剩下的，交给灵感</text><text>查看食材，再翻翻能做的菜。</text></view></view></view></view>
   <view class="shot-main">
		<!-- ===== 选图 / 预览 ===== -->
		<view class="shot-stage">
			<button role="button" tabindex="0" v-if="!photoPath" class="shot-drop" @tap="pick">
				<view class="viewfinder-corner corner-tl" /><view class="viewfinder-corner corner-tr" /><view class="viewfinder-corner corner-bl" /><view class="viewfinder-corner corner-br" /><view class="shot-camera"><image src="/static/icons/camera.svg" mode="aspectFit" /></view>
				<text class="shot-drop-title">拍一张或从相册选</text>
				<text class="shot-drop-hint">把食材放在一起，拍清楚就好</text>
			</button>

			<view v-else class="shot-preview">
				<image class="shot-photo" :src="photoPath" mode="aspectFill" />
				<view v-if="working" class="shot-photo-veil">
					<view class="shot-dots"><view class="shot-dot" /><view class="shot-dot" /><view class="shot-dot" /></view>
					<text class="shot-veil-text">{{ stepText }}</text>
				</view>
			</view>
		</view>

		<!-- ===== 识别到的食材（只显示食材，别的一概不展示） ===== -->
		<view v-if="ingredients.length" class="shot-block">
			<view class="shot-block-head">
				<text class="shot-block-title">认出的食材</text>
				<text class="shot-block-meta">{{ ingredients.length }} 样</text>
			</view>
			<view class="shot-chips">
				<view v-for="item in ingredients" :key="item.name" class="shot-chip">
					<text class="shot-chip-name">{{ item.name }}</text>
					<text v-if="item.amount" class="shot-chip-amount">{{ item.amount }}</text>
				</view>
			</view>
			<text v-if="sourceNote" class="shot-source-note">{{ sourceNote }}</text>
		</view>

		<!-- ===== 结果 ===== -->
		<view v-if="dishes.length" class="shot-block">
			<view class="shot-block-head">
				<text class="shot-block-title">能做的菜</text>
				<text class="shot-block-meta">{{ dishes.length }} 道</text>
			</view>

			<view v-for="(dish, index) in dishes" :key="dish.name" class="shot-card">
				<view class="shot-card-head">
					<text class="shot-card-index">{{ index + 1 }}</text>
					<view class="shot-card-title-wrap">
						<text class="shot-card-title">{{ dish.name }}</text>
						<view class="shot-card-meta">
							<text v-if="dish.minutes">{{ dish.minutes }} 分钟</text>
							<text v-if="dish.minutes" class="shot-sep">·</text>
							<text>{{ dish.difficulty }}</text>
						</view>
					</view>
				</view>

				<view v-if="dish.uses.length" class="shot-uses">
					<text class="shot-uses-label">用到</text>
					<text class="shot-uses-text">{{ dish.uses.join('、') }}</text>
				</view>

				<view class="shot-steps">
					<view v-for="(step, stepIndex) in dish.steps" :key="stepIndex" class="shot-step">
						<text class="shot-step-index">{{ stepIndex + 1 }}</text>
						<text class="shot-step-text">{{ step }}</text>
					</view>
				</view>

				<text v-if="dish.tips" class="shot-tips">{{ dish.tips }}</text>

				<view class="shot-source" @tap="openSource(dish.source)">
					<text class="shot-source-label">来源</text>
					<text class="shot-source-title">{{ dish.source.title }}</text>
					<text v-if="dish.source.url" class="shot-source-arrow">↗</text>
				</view>
			</view>
		</view>

		<!-- ===== 状态 / 失败 ===== -->
		<view v-if="message && !dishes.length" class="shot-message" :class="{ 'shot-message-error': failed }">
			<text class="shot-message-text">{{ message }}</text>
		</view>

		<!-- ===== 操作 ===== -->
		<view class="shot-actions">
			<button role="button" tabindex="0" class="shot-action shot-action-primary" :class="{ disabled: working }" @tap="pick">
				<text>{{ photoPath ? '换一张' : '拍一张' }}</text>
			</button>
			<button role="button" tabindex="0" v-if="photoPath && !working" class="shot-action" @tap="retry">
				<text>再搜一次</text>
			</button>
		</view>

		<text class="shot-footnote">光线明亮、食材清晰，识别会更准确。结果供做饭时参考。</text>
   </view>
  </view>
  <BottomTabbar active="shot" />
	</view>
</template>

<script setup>
/**
 * 拍照识材页
 *
 * 这一页只做三件事：选图、展示「认出了什么食材」、展示「能做哪些菜」。
 *
 * 三条产品约束决定了它的形态：
 *   1. **只识别食材**：画面里除食材以外的任何信息（人、文字、证件、场景）都不进界面，
 *      也不在文案里提及。界面只渲染 ingredients / dishes 两个字段，没有「画面描述」这种区域；
 *   2. **失败要说明白**：不是食物、搜不到、网络超时是三种不同处境，各有各的文案，
 *      不合并成一句「出错了」；
 *   3. **联网段可能不可用**：搜索页被限流时用本地菜谱库兜底，卡片上的来源会写明「本地菜谱库」，
 *      不冒充联网结果。
 */
import { ref, computed, onUnmounted } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import SiteHeader from '../../components/SiteHeader.vue'
import BottomTabbar from '../../components/BottomTabbar.vue'
import { choosePhoto } from '../../utils/image.js'
import { requestDishFromPhoto, fallbackDishesFromLocal } from '../../api/visionRecipe.js'

const photoPath = ref('')
const ingredients = ref([])
const dishes = ref([])
const message = ref('')
const failed = ref(false)
const working = ref(false)
/** 兜底来源说明：非空表示这次的结果来自本机菜谱 */
const sourceNote = ref('')

/**
 * 阶段文案。
 *
 * 云端是一次请求走完三段（识图 → 检索 → 归纳），客户端拿不到中间进度，
 * 所以按耗时估算切换文案：识图通常 8~15 s，之后是检索与归纳。
 * 这不是假进度条，只是告诉用户「现在大概在干什么」，避免长时间静止。
 */
const stage = ref(0)
const STEPS = ['正在认食材…', '正在网上找做法…', '正在整理步骤…']
const stepText = computed(() => STEPS[Math.min(stage.value, STEPS.length - 1)])
let stageTimer = null

function startStages() {
	stage.value = 0
	clearInterval(stageTimer)
	stageTimer = setInterval(() => {
		if (stage.value < STEPS.length - 1) stage.value += 1
	}, 9000)
}

function stopStages() {
	clearInterval(stageTimer)
	stageTimer = null
}

onUnmounted(stopStages)

onLoad((options) => {
	const selectedPhoto = typeof options?.photo === 'string' ? options.photo : ''
	if (!selectedPhoto) return
	photoPath.value = selectedPhoto
	run()
})

function goBack() {
	uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/index/index' }) })
}

async function pick() {
	if (working.value) return
	const path = await choosePhoto()
	if (!path) return
	photoPath.value = path
	reset()
	await run()
}

function retry() {
	if (!photoPath.value || working.value) return
	reset()
	run()
}

function reset() {
	ingredients.value = []
	dishes.value = []
	message.value = ''
	sourceNote.value = ''
	failed.value = false
}

async function run() {
	working.value = true
	startStages()
	try {
		const payload = await requestDishFromPhoto(photoPath.value)
		ingredients.value = Array.isArray(payload.ingredients) ? payload.ingredients : []
		dishes.value = Array.isArray(payload.dishes) ? payload.dishes : []
		message.value = payload.message || ''

		if (payload.ok) {
			failed.value = false
			sourceNote.value = ''
			return
		}

		// 不是食物：不描述画面内容，只给下一步建议
		if (payload.status === 'NOT_FOOD' || payload.status === 'IMAGE_INVALID') {
			failed.value = true
			return
		}

		// 联网段没拿到结果：用本地菜谱库兜底（离线也能给出可做的菜）
		const local = await fallbackDishesFromLocal(ingredients.value)
		if (local.length) {
			dishes.value = local
			failed.value = false
			sourceNote.value = '这次没在网上翻到合适的菜谱，下面几道来自本机菜谱。'
			message.value = ''
		} else {
			failed.value = true
		}
	} catch (error) {
		failed.value = true
		message.value = error?.message || '这次没识别出来，换张图再试试'
	} finally {
		working.value = false
		stopStages()
	}
}

/** 打开来源：H5 直接新窗口；小程序/App 没有外链能力，复制到剪贴板并提示 */
function openSource(source) {
	if (!source || !source.url) {
		uni.showToast({ title: '这道来自本机菜谱', icon: 'none' })
		return
	}
	// #ifdef H5
	window.open(source.url, '_blank')
	return
	// #endif
	uni.setClipboardData({
		data: source.url,
		success: () => uni.showToast({ title: '链接已复制', icon: 'none' })
	})
}
</script>
<style scoped>
.shot-shell { min-height: 100vh; max-width: 780px; margin: 0 auto; padding-bottom: calc(35px + env(safe-area-inset-bottom)); color: var(--archive-ink); background: var(--archive-paper); }
.shot-topbar { display: flex; align-items: center; gap: 9px; padding: calc(var(--status-bar-height, 0px) + 14px) 15px 18px; }
.shot-back { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; background: transparent; }
.shot-back-icon { width: 22px; height: 22px; }
.brand-mark { display: none; }
.brand-name { display: block; font-size: 17px; font-weight: 650; }
.brand-sub { display: block; margin-top: 4px; color: var(--archive-soft); font-size: 10px; }
.shot-head { padding: 20px 23px 25px; }
.shot-title { display: block; max-width: 340px; font-family: 'Songti SC','SimSun',serif; font-size: 29px; font-weight: 700; line-height: 1.5; }
.shot-hint { display: block; margin-top: 11px; color: var(--archive-soft); font-size: 12px; line-height: 1.9; }
.shot-stage { margin: 0 22px; }
.shot-drop { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; height: 330px; width: 100%; margin: 0; padding: 0; overflow: hidden; border-radius: 15px; background: #eee5d5; cursor: pointer; }
.shot-drop-photo { position: absolute; top: 0; right: 0; bottom: 0; left: 0; width: 100%; height: 100%; }
.shot-drop-shade { position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: rgba(250,246,236,.83); }
.shot-camera { position: relative; display: flex; align-items: center; justify-content: center; width: 66px; height: 66px; margin-bottom: 6px; border: 1px solid #b8b2a2; border-radius: 18px; background: rgba(250,248,242,.8); }
.shot-camera image, .shot-camera uni-image { width: 30px; height: 30px; }
.shot-drop-title { position: relative; color: var(--archive-ink); font-size: 17px; font-weight: 600; }
.shot-drop-hint { position: relative; color: #625b4f; font-size: 11px; }
.shot-preview { position: relative; height: 330px; overflow: hidden; border-radius: 15px; }
.shot-photo { width: 100%; height: 100%; }
.shot-photo-veil { position: absolute; top: 0; right: 0; bottom: 0; left: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: #fff; background: rgba(35,30,23,.45); }
.shot-dots { display: flex; gap: 6px; }
.shot-dot { width: 6px; height: 6px; border-radius: 50%; background: #fff; animation: shot-pulse 1s ease-in-out infinite; }
.shot-dot:nth-child(2) { animation-delay: .15s; }
.shot-dot:nth-child(3) { animation-delay: .3s; }
@keyframes shot-pulse { 0%,100% { opacity: .3; } 50% { opacity: 1; } }
.shot-veil-text { font-size: 13px; }
.shot-block { margin: 28px 22px 0; }
.shot-block-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
.shot-block-title { font-size: 21px; font-weight: 650; }
.shot-block-meta { color: var(--archive-soft); font-size: 12px; }
.shot-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.shot-chip { display: flex; align-items: center; gap: 8px; padding: 10px 15px; border-radius: 9px; background: var(--archive-olive-soft); }
.shot-chip-name { color: var(--archive-olive); font-size: 14px; }
.shot-chip-amount { color: var(--archive-soft); font-size: 11px; }
.shot-source-note { display: block; margin-top: 12px; color: var(--archive-soft); font-size: 11px; line-height: 1.8; }
.shot-card { padding: 22px 0; border-bottom: 1px solid var(--archive-line); }
.shot-card-head { display: flex; gap: 13px; }
.shot-card-index { color: #a9957c; font-family: Georgia,serif; font-size: 29px; }
.shot-card-title { display: block; font-size: 20px; font-weight: 600; }
.shot-card-meta { display: flex; gap: 7px; margin-top: 5px; color: var(--archive-soft); font-size: 11px; }
.shot-uses { display: flex; gap: 10px; margin-top: 17px; padding: 13px; border-radius: 9px; background: #f0ece4; }
.shot-uses-label, .shot-source-label { color: var(--archive-soft); font-size: 11px; flex-shrink: 0; }
.shot-uses-text { font-size: 12px; line-height: 1.8; }
.shot-steps { margin-top: 13px; }
.shot-step { display: flex; gap: 13px; margin-top: 14px; }
.shot-step-index { color: #a9957c; font-family: Georgia,serif; font-size: 17px; }
.shot-step-text { flex: 1; min-width: 0; font-size: 14px; line-height: 1.9; overflow-wrap: anywhere; }
.shot-tips { display: block; margin-top: 14px; padding: 13px; border-radius: 8px; background: #eee8da; color: var(--archive-soft); font-size: 12px; line-height: 1.8; }
.shot-source { display: flex; align-items: center; gap: 9px; min-height: 44px; margin-top: 10px; }
.shot-source-title { flex: 1; color: var(--archive-olive); font-size: 11px; }
.shot-source-arrow { font-size: 14px; }
.shot-message { margin: 20px 22px 0; padding: 14px; border-radius: 10px; color: var(--archive-soft); background: #f0ece4; font-size: 13px; line-height: 1.8; }
.shot-message-error { color: var(--archive-tomato); background: var(--archive-tomato-soft); }
.shot-actions { display: flex; gap: 10px; margin: 23px 22px 0; }
.shot-action { display: flex; align-items: center; justify-content: center; min-height: 50px; flex: 1; padding: 10px; border: 1px solid var(--archive-line); border-radius: 10px; color: var(--archive-soft); background: transparent; font-size: 14px; cursor: pointer; }
.shot-action-primary { border: 0; color: #fffdf5; background: var(--archive-olive); }
.disabled { opacity: .45; }
.shot-footnote { display: block; margin: 17px 28px 0; color: var(--archive-soft); font-size: 10px; line-height: 1.8; text-align: center; }
@media (min-width: 700px) { .shot-stage { max-width: 570px; } .shot-drop, .shot-preview { height: 390px; } .shot-actions { max-width: 570px; } }
@media (prefers-reduced-motion: reduce) { .shot-dot { animation: none; } }

.shot-shell { max-width: none; padding-bottom: 45px; background: transparent; }
.shot-workspace { display: grid; grid-template-columns: .85fr 1.15fr; gap: 65px; padding-top: 30px; align-items: start; }
.shot-introduction { position: sticky; top: 22px; }
.shot-back { display: inline-flex; width: auto; padding: 0; margin: 0 0 24px; font-size: 11px; }
.shot-cover-title { display: block; margin: 25px 0 24px; font-size: clamp(44px,5vw,66px); font-weight: 850; letter-spacing: -.06em; line-height: 1.3; }
.shot-cover-title text { display: table; margin-top: 3px; padding: 0 10px 5px; background: var(--archive-olive); color: #fff6dc; transform: rotate(-3deg); }
.shot-introduction .scrap-description text { display: block; }
.shot-instructions { display: flex; flex-direction: column; gap: 25px; margin-top: 38px; padding-top: 24px; border-top: 1px dashed #b1baa0; }
.shot-instructions > view { display: flex; align-items: center; gap: 17px; }
.instruction-mark { width: 35px; color: var(--archive-tomato); font-size: 31px; text-align: center; }
.shot-instructions > view > view > text { display: block; font-size: 14px; font-family: 'Songti SC', serif; font-weight: 700; }
.shot-instructions > view > view > text + text { margin-top: 3px; font-size: 10px; color: var(--archive-soft); font-family: inherit; font-weight: 400; }
.shot-main { padding-top: 35px; min-width: 0; }
.shot-stage { position: relative; margin: 0; padding: 14px 14px 32px; background: #fffcf2; box-shadow: 5px 6px 0 #252c251c; transform: rotate(1.5deg); }
.shot-stage::before { content: ''; position: absolute; z-index: 1; top: -11px; left: 38%; width: 92px; height: 26px; background: #bdc6a28c; transform: rotate(-7deg); }
.shot-stage::after { content: '把今天的食材，装进这一格。'; position: absolute; bottom: 7px; right: 20px; font-family: 'KaiTi', serif; font-size: 12px; color: #7d826f; }
.shot-drop { height: 375px; border-radius: 0; background: #dce4d7; border: 1px solid #bdc9b3; }
.viewfinder-corner { position: absolute; width: 34px; height: 34px; border-color: #7b9073; border-style: solid; }
.corner-tl { top: 22px; left: 22px; border-width: 2px 0 0 2px; } .corner-tr { top: 22px; right: 22px; border-width: 2px 2px 0 0; } .corner-bl { bottom: 22px; left: 22px; border-width: 0 0 2px 2px; } .corner-br { bottom: 22px; right: 22px; border-width: 0 2px 2px 0; }
.shot-camera { width: 83px; height: 83px; border-radius: 0; border: 1px solid var(--archive-olive); background: #fff9e9; box-shadow: 4px 4px 0 #647e58; transform: rotate(-7deg); }
.shot-camera image { width: 38px; height: 38px; }
.shot-drop-title { font-family: 'Songti SC', serif; font-size: 23px; font-weight: 700; margin-top: 10px; }
.shot-drop-hint { color: #6c7863; font-size: 11px; }
.shot-preview { height: 375px; border-radius: 0; }
.shot-actions { margin: 26px 0 0; }
.shot-action { border: 1px solid var(--archive-olive); border-radius: 0; color: var(--archive-olive); }
.shot-action-primary { background: var(--archive-olive); color: #fff8e8; box-shadow: 3px 3px 0 #252c25; }
.shot-footnote { margin-right: 0; margin-left: 0; }
.shot-block { margin: 30px 0 0; }
.shot-block-title { font-family: 'Songti SC', serif; font-size: 25px; }
.shot-chip { border-radius: 0; background: #e0e6d4; border: 1px solid #c0caaa; }
.shot-card { border: 1px solid #d0d1bf; margin-top: 16px; padding: 24px; background: #fffcf2; box-shadow: 4px 4px 0 #252c250c; }
.shot-card-index { color: var(--archive-tomato); }
.shot-uses, .shot-tips, .shot-message { border-radius: 0; }
.shot-message { margin: 25px 0 0; border-left: 3px solid var(--archive-tomato); }
@media (max-width: 760px) { .shot-shell { padding-bottom: calc(100px + env(safe-area-inset-bottom)); } .shot-workspace { grid-template-columns: 1fr; gap: 12px; padding-top: 18px; } .shot-introduction { position: relative; top: auto; } .shot-back { margin-bottom: 17px; } .shot-cover-title { font-size: 45px; margin: 18px 0 20px; } .shot-instructions { flex-direction: row; gap: 10px; margin-top: 25px; padding-top: 17px; } .shot-instructions > view { flex: 1; flex-direction: column; align-items: flex-start; gap: 5px; } .instruction-mark { font-size: 24px; width: auto; } .shot-instructions > view > view > text { font-size: 11px; } .shot-instructions > view > view > text + text { display: none; } .shot-main { padding-top: 22px; } .shot-stage { padding: 10px 10px 30px; } .shot-drop, .shot-preview { height: 290px; } .shot-camera { width: 68px; height: 68px; } .shot-camera image { width: 30px; height: 30px; } .shot-drop-title { font-size: 21px; } .shot-drop-hint { font-size: 10px; } .shot-card { padding: 20px 16px; } }
</style>
