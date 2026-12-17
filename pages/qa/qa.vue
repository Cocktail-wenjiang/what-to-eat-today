<template>
 <view class="qa-shell">
  <SiteHeader active="qa" />
  <view class="qa-workspace">
  <view class="qa-letter-cover"><text class="scrap-eyebrow">LETTERS FROM THE KITCHEN</text><text class="qa-cover-title">厨房里的问号，<text>聊聊就好了。</text></text><CollageArtwork variant="letter" /><view class="qa-letter-caption"><text>给你一个，热乎的答案。</text><text>做法 · 火候 · 食材搭配</text></view></view>
  <view class="qa-chat-window">
  <view class="qa-topbar">
   <view class="qa-brand">
    <view class="qa-brand-icon"><image src="/static/icons/message-circle-more.svg" mode="aspectFit" /></view>
    <view><text class="brand-name">厨房来信</text><text class="brand-sub">{{ asking ? '正在整理回答…' : '关于吃饭的事，慢慢聊。' }}</text></view>
   </view>
   <button role="button" tabindex="0" class="qa-clear" aria-label="清空对话" :disabled="asking || !messages.length" @tap="clearChat">
    <image src="/static/icons/refresh.svg" mode="aspectFit" /><text>清空对话</text>
   </button>
  </view>
  <!-- 直接定位避免减少动画设置取消 transitionend 后，滚动容器一直停留在 overflow:hidden。 -->
  <scroll-view class="qa-stream" scroll-y :scroll-top="scrollTop" :scroll-with-animation="false" :show-scrollbar="false">
<view v-if="!messages.length" class="qa-empty"><text class="qa-greeting">嗨，今天在厨房遇见什么啦？</text><text class="qa-empty-hint">写下你的问题，或者从下面挑一个开始聊。</text><view class="qa-samples"><text class="qa-samples-label">从这些问题开始</text><button role="button" tabindex="0" v-for="(sample,index) in SAMPLES" :key="sample" class="qa-sample" @tap="useSample(sample)"><text class="qa-sample-seal">{{ index === 0 ? '火候' : index === 1 ? '食材' : '做法' }}</text><text class="qa-sample-text">{{ sample }}</text><text class="qa-sample-arrow">↗</text></button></view><text class="qa-signature">火候 · 食材 · 做法</text></view>
   <view v-for="item in messages" :key="item.id" class="qa-row" :class="item.role === 'user' ? 'qa-row-user' : 'qa-row-ai'">
    <view v-if="item.role !== 'user'" class="qa-message-avatar"><image src="/static/icons/message-circle-more.svg" mode="aspectFit" /></view>
    <view class="qa-bubble" :class="[item.role === 'user' ? 'qa-bubble-user' : 'qa-bubble-ai', item.error ? 'qa-bubble-error' : '']">
     <view v-if="item.pending" class="qa-typing" role="status"><text class="qa-typing-text">请稍等片刻</text><view class="qa-dot" /><view class="qa-dot" /><view class="qa-dot" /></view>
     <template v-else><image v-if="item.image" class="qa-bubble-image" :src="item.image" mode="widthFix" /><text class="qa-bubble-text">{{ item.text }}</text></template>
    </view>
   </view>
   <view class="qa-stream-end" />
  </scroll-view>
  <view class="qa-compose-area">
   <view v-if="voiceStatus" class="qa-voice-status" :class="{ 'qa-voice-error': voiceError }" role="status" aria-live="polite"><text>{{ voiceStatus }}</text></view>
   <view class="qa-composer">
    <button role="button" tabindex="0" class="qa-image-button" :disabled="asking || voiceActive" aria-label="添加图片识别" @tap="selectImage"><image src="/static/icons/camera.svg" mode="aspectFit" /><text>图片</text></button>
    <view class="qa-composer-field">
     <!-- 待发送的图片：缩在输入框内，右上角圆形 × 可移除 -->
     <view v-if="photoPath" class="qa-attachment">
      <view class="qa-attachment-thumb-wrap">
       <image class="qa-attachment-image" :src="photoPath" mode="aspectFill" />
       <button role="button" tabindex="0" class="qa-attachment-remove" :disabled="asking" aria-label="移除图片" @tap="removePhoto"><text class="qa-attachment-remove-icon">×</text></button>
      </view>
     </view>
     <input :key="inputVersion" v-model="draft" class="qa-composer-input" :disabled="asking || voiceActive" aria-label="输入做饭问题" placeholder="写下你的厨房小问题…" :maxlength="MAX_LEN" confirm-type="send" @confirm="sendText" />
    </view>
    <button role="button" tabindex="0" class="qa-voice-button" :class="{ 'qa-voice-active': voiceActive }" :disabled="asking || voiceState === 'processing'" :aria-label="voiceState === 'processing' ? '正在识别语音' : voiceActive ? '结束语音输入' : '语音输入'" :aria-pressed="voiceActive" :title="voiceActive ? '结束语音输入' : '语音输入'" @tap="toggleVoice"><image class="qa-voice-icon" src="/static/icons/voice-wave.svg" mode="aspectFit" aria-hidden="true" /></button>
    <button role="button" tabindex="0" class="qa-send" :disabled="!canSend" aria-label="发送问题" @tap="sendText"><image src="/static/icons/arrow-up-light.svg" mode="aspectFit" /></button>
   </view>
  </view>
  </view>
  </view>
  <BottomTabbar active="qa" />
 </view>
</template>
<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { onUnload, onHide } from '@dcloudio/uni-app'
import BottomTabbar from '../../components/BottomTabbar.vue'
import SiteHeader from '../../components/SiteHeader.vue'
import CollageArtwork from '../../components/CollageArtwork.vue'
import { requestQa } from '../../api/qa.js'
import { findLocalAnswer } from '../../utils/localAnswer.js'
import { choosePhoto, toImageDataUrl, getImageMimeFromName } from '../../utils/image.js'
import { resolvePastedImage, acquirePastedImage, pastedImageErrorTitle } from '../../utils/clipboardImage.js'
import { useVoiceInput } from '../../composables/useVoiceInput.js'
import { useQaMessages } from '../../composables/useQaMessages.js'

const MAX_LEN = 200
// 先搜索再生成，服务端总预算 58 秒，函数上限 65 秒。
const TIMEOUT = 70000
const SAMPLES = [
  '微波蒸蛋要蒸几分钟？',
  '番茄炒蛋怎么做才不出水？',
  '我有土豆和鸡腿，能做点什么？'
]
const { messages, asking, nextQaId, replaceQaMessage } = useQaMessages()
const draft = ref('')
const photoPath = ref('')
const photoMime = ref('')
const inputVersion = ref(0)
const scrollTop = ref(0)
const {
	state: voiceState,
	error: voiceError,
	active: voiceActive,
	status: voiceStatus,
	toggle: toggleVoice,
	cancel: cancelVoice
} = useVoiceInput({
	maxLength: MAX_LEN,
	listeningHint: '正在听，请说普通话，点击语音按钮完成输入',
	canStart: () => !asking.value,
	getDraft: () => draft.value,
	setDraft: (value) => { draft.value = value }
})
const canSend = computed(() => !asking.value && !voiceActive.value && (!!draft.value.trim() || !!photoPath.value))
let disposed = false

onHide(cancelVoice)
onUnmounted(cancelVoice)
onMounted(() => {
  nextTick(() => { scrollTop.value += 100000 })
  // #ifdef H5
  // uni-app H5 的 <input> 不转发 paste 事件，模板上的 @paste 不会触发，改为文档级监听
  document.addEventListener('paste', handleDocumentPaste, true)
  // #endif
})
onUnload(() => {
  disposed = true
  cancelVoice()
  // #ifdef H5
  document.removeEventListener('paste', handleDocumentPaste, true)
  // #endif
  releasePhotoUrl(photoPath.value)
})

watch(() => [messages.value.length, asking.value], () => {
  nextTick(() => { if (!disposed) scrollTop.value += 100000 })
})

function replaceMessage(id, fields) {
  replaceQaMessage(id, fields)
}

async function replyFromLocal(question, id) {
  try {
    const local = await findLocalAnswer(question)
    if (!local) return false
    replaceMessage(id, {
      text: `这会儿没能细说，先把《${local.title}》的做法给你：${local.text}`,
      error: false
    })
    return true
  } catch {
    return false
  }
}

async function ask(question, imagePath = '', imageMime = '') {
  const text = String(question || '').trim().slice(0, MAX_LEN)
  if ((!text && !imagePath) || asking.value) return
  cancelVoice()
  asking.value = true
  let image = ''
  if (imagePath) {
    try {
      image = (await toImageDataUrl(imagePath, imageMime)).dataUrl
    } catch (error) {
      asking.value = false
      uni.showToast({ title: error?.message || '图片读取失败，请重新选择', icon: 'none' })
      return
    }
  }
  if (imagePath && photoPath.value === imagePath) {
    photoPath.value = ''
    photoMime.value = ''
    draft.value = ''
    inputVersion.value++
    releasePhotoUrl(imagePath)
  }
  const prompt = text || '请识别图片内容，并回答我的问题。'
  const history = messages.value
    .filter((item) => !item.pending && !item.error && item.text)
    .map((item) => ({ role: item.role, content: item.text }))
    .slice(-6)
  messages.value.push({ id: nextQaId(), role: 'user', text: prompt, image })
  const id = nextQaId()
  messages.value.push({ id, role: 'assistant', pending: true })
  try {
    const result = await requestQa({ question: prompt, history, ...(image ? { image } : {}) }, TIMEOUT)
    if (result.ok && result.answer) {
      replaceMessage(id, {
        text: String(result.answer), error: false
      })
    } else if (image || !(await replyFromLocal(text, id))) {
      replaceMessage(id, {
        text: '这次没有整理出回答，请稍后再问一次。', error: true
      })
    }
  } catch {
    if (image || !(await replyFromLocal(text, id))) {
      replaceMessage(id, { text: '网络好像开小差了，检查一下再问我一次吧。', error: true })
    }
  } finally {
    asking.value = false
  }
}

function sendText() {
  if (!canSend.value) return
  cancelVoice()
  const text = draft.value.trim()
  if (!photoPath.value) {
    draft.value = ''
    inputVersion.value++
  }
  ask(text, photoPath.value, photoMime.value)
}

function useSample(sample) {
  if (!asking.value) ask(sample)
}

async function selectImage() {
  if (asking.value || voiceActive.value) return
  const path = await choosePhoto()
  if (!path) return
  setPhoto(path, getImageMimeFromName(path))
}

function setPhoto(path, mime = '') {
  if (asking.value || !path) return
  if (photoPath.value !== path) releasePhotoUrl(photoPath.value)
  photoPath.value = path
  photoMime.value = mime
}

function releasePhotoUrl(path) {
  // #ifdef H5
  if (path.startsWith('blob:') && typeof URL !== 'undefined') URL.revokeObjectURL(path)
  // #endif
}

function removePhoto() {
  if (asking.value) return
  releasePhotoUrl(photoPath.value)
  photoPath.value = ''
  photoMime.value = ''
}

function isQaPageActive() {
  // uni-app H5 切页后旧页面可能仍留在 DOM 里（display:none），以是否有布局尺寸判断当前页可见
  const shell = document.querySelector('.qa-shell')
  return Boolean(shell && shell.getClientRects().length)
}

async function handleDocumentPaste(event) {
  // #ifdef H5
  if (asking.value || disposed || !isQaPageActive()) return
  const pasted = resolvePastedImage(event.clipboardData)
  if (!pasted) return
  event.preventDefault()
  cancelVoice()
  try {
    const asset = await acquirePastedImage(pasted)
    if (asking.value || disposed) {
      if (asset.objectUrl) URL.revokeObjectURL(asset.objectUrl)
      return
    }
    setPhoto(asset.path, asset.mime)
    if (photoPath.value !== asset.path && asset.objectUrl) URL.revokeObjectURL(asset.objectUrl)
  } catch (error) {
    if (!disposed) {
      uni.showToast({ title: pastedImageErrorTitle(pasted, error), icon: 'none' })
    }
  }
  // #endif
}

function clearChat() {
  if (asking.value) return
  cancelVoice()
  messages.value = []
  draft.value = ''
  removePhoto()
  inputVersion.value++
  scrollTop.value = 0
  uni.showToast({ title: '对话已清空', icon: 'none' })
}
</script>
<style scoped>
.qa-shell { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; min-width: 0; height: 100vh; height: 100dvh; padding: calc(var(--status-bar-height, 0px) + 12px) 12px calc(86px + env(safe-area-inset-bottom)); color: var(--archive-ink); background: var(--archive-paper); }
.qa-chat-window { display: flex; flex: 1; flex-direction: column; min-height: 0; width: 100%; max-width: 900px; margin: 0 auto; overflow: hidden; border: 1px solid var(--archive-line); border-radius: 20px; background: #f3f1e9; box-shadow: 0 8px 30px rgba(48, 47, 41, .05); }
.qa-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-shrink: 0; width: 100%; padding: 16px; border-bottom: 1px solid var(--archive-line); background: #fffdf8; }
.qa-brand { display: flex; align-items: center; gap: 10px; }
.qa-brand-icon { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 12px; background: var(--archive-olive-soft); }
.qa-brand-icon image, .qa-brand-icon uni-image { width: 21px; height: 21px; }
.brand-name { display: block; font-size: 17px; font-weight: 650; }
.brand-sub { display: block; margin-top: 4px; color: var(--archive-soft); font-size: 10px; }
.qa-clear { display: flex; flex-shrink: 0; align-items: center; justify-content: center; gap: 6px; min-height: 40px; margin: 0; padding: 9px 11px; border: 1px solid var(--archive-line); border-radius: 10px; color: var(--archive-olive); background: #f6f7f1; font-size: 11px; }
.qa-clear[disabled] { opacity: .42; }
.qa-clear image, .qa-clear uni-image { width: 15px; height: 15px; }
.qa-stream { flex: 1; height: 0; min-height: 0; width: 100%; padding: 0 16px; }
.qa-empty { padding: 30px 8px 20px; }
.qa-welcome-symbol { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin-bottom: 21px; border-radius: 15px; background: #ece8dc; }
.qa-welcome-symbol image, .qa-welcome-symbol uni-image { width: 27px; height: 27px; }
.qa-empty-title { display: block; color: var(--archive-ink); font-family: 'Songti SC','SimSun',serif; font-size: 28px; font-weight: 700; line-height: 1.55; }
.qa-title-second { display: block; color: var(--archive-tomato); }
.qa-empty-hint { display: block; margin-top: 13px; color: var(--archive-soft); font-size: 12px; line-height: 1.9; white-space: pre-line; }
.qa-samples { display: flex; flex-direction: column; gap: 0; margin-top: 26px; border-top: 1px solid var(--archive-line); }
.qa-sample { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 58px; margin: 0; padding: 12px 0; border-bottom: 1px solid var(--archive-line); border-radius: 0; background: transparent; text-align: left; }
.qa-sample-mark { width: 17px; height: 17px; flex-shrink: 0; }
.qa-sample-text { flex: 1; color: var(--archive-ink); font-size: 12px; line-height: 1.7; }
.qa-sample-arrow { width: 15px; height: 15px; }
.qa-row { display: flex; align-items: flex-start; gap: 8px; width: 100%; max-width: 720px; margin: 23px auto 0; }
.qa-row-user { justify-content: flex-end; }
.qa-message-avatar { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: 0 0 28px; margin-top: 3px; border-radius: 9px; background: var(--archive-olive-soft); }
.qa-message-avatar image, .qa-message-avatar uni-image { width: 16px; height: 16px; }
.qa-bubble { min-width: 0; max-width: 88%; padding: 13px 15px; }
.qa-bubble-ai { position: relative; max-width: calc(100% - 36px); border: 1px solid #e8e3d8; border-radius: 4px 16px 16px 16px; background: #fffdf8; box-shadow: 0 2px 5px rgba(48, 47, 41, .025); }
.qa-bubble-user { border-radius: 16px 4px 16px 16px; background: var(--archive-olive); box-shadow: 0 2px 5px rgba(48, 47, 41, .05); }
.qa-bubble-text { color: var(--archive-ink); font-size: 14px; line-height: 1.95; white-space: pre-wrap; overflow-wrap: anywhere; }
.qa-bubble-image { display: block; width: 100%; max-width: 260px; max-height: 320px; margin: 0 0 9px; border-radius: 10px; }
.qa-bubble-user .qa-bubble-text { color: #fffdf5; }
.qa-bubble-error { background: var(--archive-tomato-soft); }
.qa-bubble-error .qa-bubble-text { color: var(--archive-tomato); }
.qa-typing { display: flex; align-items: center; gap: 4px; min-height: 24px; }
.qa-typing-text { margin-right: 5px; color: var(--archive-soft); font-size: 12px; }
.qa-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--archive-olive); animation: qa-pulse 1.2s ease-in-out infinite; }
.qa-dot:nth-last-child(2) { animation-delay: .16s; }
.qa-dot:last-child { animation-delay: .32s; }
@keyframes qa-pulse { 0%,70%,100% { opacity: .3; } 35% { opacity: 1; } }
.qa-stream-end { height: 25px; }
.qa-compose-area { flex-shrink: 0; width: 100%; padding: 13px; border-top: 1px solid var(--archive-line); background: #fffdf8; }
.qa-voice-status { margin: 0 0 8px; padding: 0 4px; color: var(--archive-olive); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
.qa-voice-error { color: var(--archive-tomato); }
.qa-attachment { display: flex; align-items: center; padding: 5px 9px 0; }
.qa-attachment-thumb-wrap { position: relative; width: 52px; height: 52px; flex: 0 0 52px; }
.qa-attachment-image { display: block; width: 52px; height: 52px; border-radius: 11px; background: #ece8df; }
.qa-attachment-remove { position: absolute; top: -7px; right: -7px; display: flex; align-items: center; justify-content: center; width: 21px; height: 21px; margin: 0; padding: 0; border: 1px solid #d5cfbf; border-radius: 50%; color: var(--archive-ink); background: #fffdf8; box-shadow: 0 1px 2px rgba(37, 44, 37, .16); font-size: 15px; line-height: 1; }
.qa-attachment-remove[disabled] { opacity: .5; }
.qa-attachment-remove-icon { font-size: 15px; font-weight: 600; line-height: 1; }
.qa-composer { display: flex; align-items: flex-end; gap: 8px; padding: 5px; border: 1px solid #ded7ca; border-radius: 13px; background: #faf8f2; }
.qa-composer:focus-within { border-color: #8b9a81; box-shadow: 0 0 0 2px rgba(82, 99, 75, .08); }
.qa-image-button { display: flex; flex: 0 0 auto; align-items: center; justify-content: center; gap: 4px; min-width: 66px; height: 43px; margin: 0; padding: 0 8px; border-radius: 9px; color: var(--archive-olive); background: var(--archive-olive-soft); font-size: 12px; }
.qa-image-button image, .qa-image-button uni-image { width: 17px; height: 17px; }
.qa-image-button[disabled] { opacity: .45; }
.qa-voice-button { display: flex; flex: 0 0 43px; align-items: center; justify-content: center; box-sizing: border-box; width: 43px; height: 43px; margin: 0; padding: 0; border: 1px solid #9aab8b; border-radius: 50%; background: #e6ecdc; }
.qa-voice-button[disabled] { opacity: .45; }
.qa-voice-button:focus-visible { outline: 2px solid var(--archive-olive); outline-offset: 2px; }
.qa-voice-icon { width: 23px; height: 23px; }
.qa-voice-active { background: var(--archive-tomato); border-color: var(--archive-tomato); box-shadow: 0 0 0 4px rgba(191, 75, 52, .16); }
.qa-voice-active .qa-voice-icon { filter: brightness(0) invert(1); }
.qa-composer-field { display: flex; flex-direction: column; align-items: stretch; flex: 1; min-width: 0; }
.qa-composer-input { width: 100%; height: 43px; padding: 0 9px; color: var(--archive-ink); font-size: 13px; }
.qa-send { display: flex; align-items: center; justify-content: center; width: 43px; height: 43px; flex: 0 0 43px; margin: 0; padding: 11px; border-radius: 9px; color: #fff; background: var(--archive-olive); }
.qa-send image, .qa-send uni-image { width: 20px; height: 20px; }
.qa-send[disabled] { background: #e8e4db; opacity: 1; }
.qa-send[disabled] image, .qa-send[disabled] uni-image { opacity: .6; filter: brightness(.5); }
@media (min-width: 700px) {
 .qa-shell { padding: clamp(12px, 2.5vh, 24px) clamp(16px, 3vw, 36px) calc(86px + env(safe-area-inset-bottom)); }
 .qa-topbar { padding: 17px clamp(20px, 3vw, 32px); }
 .qa-stream { padding: 0 clamp(20px, 3vw, 32px); }
 .qa-empty { max-width: 600px; margin: 0 auto; padding-top: 40px; }
 .qa-empty-title { font-size: 34px; }
 .qa-empty-hint, .qa-sample-text { font-size: 14px; }
 .qa-bubble-user { max-width: 75%; }
 .qa-compose-area { padding: 16px clamp(20px, 3vw, 32px); }
 .qa-composer { max-width: 720px; margin: 0 auto; }
}
@media (max-height: 600px) and (min-width: 700px) {
 .qa-shell { padding-top: 8px; }
 .qa-topbar { padding-top: 9px; padding-bottom: 9px; }
 .qa-empty { padding-top: 20px; }
 .qa-compose-area { padding-top: 8px; padding-bottom: 8px; }
}
@media (prefers-reduced-motion: reduce) { .qa-dot { animation: none; opacity: .7; } }

/* Letter-writing workspace. */
.qa-shell { padding: 0 0 25px; background: transparent; }
.qa-workspace { display: grid; grid-template-columns: .7fr 1.3fr; flex: 1; min-height: 0; gap: 42px; max-width: 1280px; width: 100%; padding: 32px 40px 0; margin: auto; }
.qa-letter-cover { position: relative; padding-top: 28px; min-width: 0; }
.qa-cover-title { display: block; margin: 23px 0 20px; font-size: clamp(32px, 3.4vw, 46px); font-weight: 800; line-height: 1.4; letter-spacing: -.05em; }
.qa-cover-title text { display: block; color: var(--archive-olive); }
.qa-letter-cover :deep(.collage-artwork) { height: 230px; margin: 0 -10px 0 -24px; }
.qa-letter-caption { display: flex; flex-direction: column; gap: 9px; margin-top: 25px; border-top: 1px dashed #b1b99f; padding-top: 18px; }
.qa-letter-caption > text:first-child { font-family: 'KaiTi', serif; font-size: 20px; color: var(--archive-olive); }
.qa-letter-caption > text:last-child { color: var(--archive-soft); font-size: 10px; }
.qa-chat-window { position: relative; border: 1px solid #b7bfaa; border-radius: 0; background: #f8f5e9; box-shadow: 5px 6px 0 #252c2514; }
.qa-topbar { background: #e0e5d7; padding: 18px 22px; border-color: #c4cbb7; }
.qa-brand-icon { background: #f8f5e9; border-radius: 0; transform: rotate(-6deg); }
.brand-name { font-family: 'Songti SC', serif; font-size: 22px; }
.brand-sub { font-size: 10px; }
.qa-clear { border-radius: 0; background: transparent; border-color: #aeb99e; font-size: 10px; }
.qa-stream { padding: 0 24px; }
.qa-empty { padding: 32px 0 20px; max-width: 100%; }
.qa-greeting { display: block; font-family: 'Songti SC', serif; font-size: 26px; font-weight: 700; line-height: 1.6; }
.qa-empty-hint { font-size: 11px; margin-top: 13px; }
.qa-samples { gap: 13px; margin-top: 27px; border: 0; }
.qa-sample { gap: 13px; padding: 17px 14px; min-height: 74px; border: 1px solid #d9d7c3; background: #fffcf2; box-shadow: 3px 3px 0 #252c250c; transform: rotate(-1deg); }
.qa-sample:nth-child(even) { background: #eee0b3; transform: rotate(1deg); }
.qa-sample-seal { display: flex; align-items: center; justify-content: center; width: 31px; height: 34px; flex-shrink: 0; border: 1px dashed #a0926d; color: #81714c; font-family: 'Songti SC', serif; font-size: 11px; transform: rotate(-6deg); }
.qa-sample-text { font-size: 12px; }
.qa-sample-arrow { width: auto; height: auto; font-size: 21px; color: var(--archive-tomato); }
.qa-signature { display: block; margin-top: 27px; font-size: 11px; color: #7e846e; font-family: 'KaiTi', serif; text-align: right; }
.qa-compose-area { background: #f8f5e9; border-top: 1px dashed #c4cbb7; padding: 17px; }
.qa-composer { border: 1px solid #aeb99e; background: #fffcf2; border-radius: 0; padding: 5px; }
.qa-image-button, .qa-send { border-radius: 0; }
.qa-image-button { background: #e1e6d7; }
.qa-send { background: var(--archive-tomato); }
.qa-message-avatar { border-radius: 0; transform: rotate(-4deg); }
.qa-bubble-ai { border-radius: 0; border-color: #d1d5bf; box-shadow: 3px 3px 0 #252c250b; background: #fffcf2; }
.qa-bubble-user { border-radius: 0; background: var(--archive-olive); box-shadow: 3px 3px 0 #252c2514; }
@media (max-width: 1000px) { .qa-workspace { grid-template-columns: .62fr 1.38fr; gap: 25px; padding-right: 26px; padding-left: 26px; } .qa-cover-title { font-size: 32px; } .qa-letter-cover :deep(.collage-artwork) { min-height: 180px; height: 180px; } .qa-greeting { font-size: 23px; } }
@media (max-width: 760px) { .qa-shell { padding: 0 0 calc(87px + env(safe-area-inset-bottom)); } .qa-workspace { display: flex; padding: 15px 15px 0; gap: 0; } .qa-letter-cover { display: none; } .qa-chat-window { width: 100%; } .qa-topbar { padding: 14px; } .brand-name { font-size: 20px; } .brand-sub { font-size: 9px; } .qa-clear { padding: 8px; font-size: 9px; } .qa-stream { padding: 0 16px; } .qa-empty { padding: 27px 2px 20px; } .qa-greeting { font-size: 24px; } .qa-empty-hint { font-size: 11px; } .qa-sample { padding: 13px 10px; min-height: 66px; gap: 9px; } .qa-sample-text { font-size: 11px; } .qa-compose-area { padding: 12px; } .qa-composer-input { font-size: 12px; padding: 0 3px; } .qa-image-button { min-width: 43px; padding: 0 9px; } .qa-image-button > text { display: none; } .qa-bubble-text { font-size: 13px; } }
@media (max-height: 650px) and (min-width: 761px) { .qa-workspace { padding-top: 15px; } .qa-letter-cover :deep(.collage-artwork) { height: 140px; min-height: 140px; } .qa-cover-title { margin: 15px 0; font-size: 32px; } .qa-letter-caption { margin-top: 15px; } .qa-empty { padding-top: 18px; } .qa-samples { gap: 8px; margin-top: 15px; } .qa-sample { min-height: 60px; padding-top: 10px; padding-bottom: 10px; } }

/* A calmer, roomier reading surface for the kitchen letter exchange. */
@media (min-width: 761px) and (max-width: 1100px) {
 .qa-shell { padding: 0 0 25px; }
 .qa-workspace { display: flex; justify-content: center; max-width: 1040px; padding: 22px clamp(20px, 4vw, 42px) 0; }
 .qa-letter-cover { display: none; }
 .qa-chat-window { max-width: 960px; border-color: #d1d1be; border-radius: 14px; background: #faf8ef; box-shadow: 0 9px 30px rgba(37, 44, 37, .075); }
}

.qa-chat-window { border-color: #d3d1c1; border-radius: 14px; background: #faf8ef; box-shadow: 0 8px 28px rgba(37, 44, 37, .075); }
.qa-topbar { padding: 17px 22px; border-color: #d5d8ca; background: #e8ecdf; }
.qa-brand { gap: 13px; }
.qa-brand-icon { width: 43px; height: 43px; border-radius: 12px; transform: rotate(-4deg); }
.brand-name { font-size: 20px; letter-spacing: -.025em; }
.brand-sub { margin-top: 3px; font-size: 11px; }
.qa-clear { min-height: 38px; border-color: #ced2c4; border-radius: 9px; background: rgba(255, 253, 247, .55); transition: background-color .2s ease, border-color .2s ease, transform .2s ease; }
.qa-clear:not([disabled]):hover { transform: translateY(-1px); border-color: #a9b29c; background: #fffdf7; }
.qa-stream { padding-right: clamp(18px, 3.5vw, 34px); padding-left: clamp(18px, 3.5vw, 34px); }
.qa-empty { max-width: 760px; padding: clamp(30px, 5vh, 48px) 0 28px; margin-right: auto; margin-left: auto; }
.qa-greeting { font-size: clamp(25px, 3vw, 32px); letter-spacing: -.035em; }
.qa-empty-hint { margin-top: 8px; font-size: 13px; line-height: 1.8; }
.qa-samples { gap: 9px; margin-top: 27px; }
.qa-samples-label { margin: 0 0 2px 2px; color: var(--archive-soft); font-size: 11px; letter-spacing: .07em; }
.qa-sample { position: relative; min-height: 66px; gap: 15px; padding: 13px 17px; border-color: #e5e2d4; border-radius: 10px; background: #fffdf7; box-shadow: 0 2px 5px rgba(37, 44, 37, .035); transform: none; transition: background-color .18s ease, border-color .18s ease, box-shadow .18s ease, transform .18s ease; }
.qa-sample:nth-child(even) { border-color: #e2ddc6; background: #f1e9ca; transform: none; }
.qa-sample:hover { z-index: 1; border-color: #aeb99e; background: #fffdf7; box-shadow: 0 5px 14px rgba(37, 44, 37, .075); transform: translateY(-2px); }
.qa-sample-seal { width: 39px; height: 39px; border: 1px solid #dfdbc9; border-radius: 10px; background: #f4f0e3; font-size: 10px; transform: rotate(-3deg); }
.qa-sample-text { font-size: 13px; }
.qa-sample-arrow { color: var(--archive-tomato); transition: transform .18s ease; }
.qa-sample:hover .qa-sample-arrow { transform: translate(2px, -2px); }
.qa-signature { margin-top: 22px; color: #787c6c; font-size: 10px; letter-spacing: .08em; }
.qa-row { gap: 10px; margin-top: 20px; }
.qa-message-avatar { gap: 0; width: 34px; height: 34px; flex: 0 0 34px; margin-top: 3px; border-radius: 0; background: transparent; transform: none; }
.qa-message-avatar image, .qa-message-avatar uni-image { width: 28px; height: 28px; flex: 0 0 28px; padding: 5px; border: 1px solid #e1e3d6; border-radius: 9px; background: #e8ecdf; }
.qa-bubble { padding: 13px 17px; }
.qa-bubble-ai { border-color: #e6e2d5; border-radius: 3px 15px 15px 15px; background: #fffdf8; box-shadow: 0 2px 8px rgba(37, 44, 37, .04); }
.qa-bubble-user { border-radius: 15px 3px 15px 15px; box-shadow: 0 2px 8px rgba(37, 44, 37, .09); }
.qa-bubble-text { font-size: 14px; line-height: 1.85; }
.qa-bubble-image { border-radius: 10px; }
.qa-typing { min-height: 25px; }
.qa-dot { width: 5px; height: 5px; }
.qa-compose-area { padding: 13px clamp(16px, 2.4vw, 25px); border-top-color: #e1dece; background: #faf8ef; }
.qa-composer { gap: 9px; max-width: 820px; min-height: 57px; margin: 0 auto; padding: 6px; border-color: #dedbce; border-radius: 12px; background: #fffdf7; transition: border-color .2s ease, box-shadow .2s ease; }
.qa-composer:focus-within { border-color: #98a58b; box-shadow: 0 0 0 3px rgba(82, 99, 75, .09); }
.qa-image-button { height: 43px; border-radius: 8px; }
.qa-voice-button { transition: background-color .18s ease, box-shadow .18s ease, transform .18s ease; }
.qa-send { width: 45px; height: 45px; flex-basis: 45px; border-radius: 9px; background: var(--archive-tomato); transition: background-color .18s ease, box-shadow .18s ease, transform .18s ease; }
.qa-send:not([disabled]):hover { box-shadow: 0 3px 9px rgba(217, 75, 53, .2); transform: translateY(-1px); }
.qa-send[disabled] { background: #e8e5dc; }

@media (max-width: 760px) {
 .qa-shell { padding: 0 0 calc(87px + env(safe-area-inset-bottom)); }
 .qa-workspace { padding: 12px 13px 0; }
 .qa-chat-window { border-radius: 13px; box-shadow: 0 4px 14px rgba(37, 44, 37, .055); }
 .qa-topbar { padding: 13px 14px; }
 .qa-brand { gap: 10px; }
 .qa-brand-icon { width: 39px; height: 39px; }
 .brand-name { font-size: 18px; }
 .brand-sub { font-size: 10px; }
 .qa-clear { min-height: 36px; padding: 7px 9px; }
 .qa-stream { padding-right: 14px; padding-left: 14px; }
 .qa-empty { padding: 26px 1px 20px; }
 .qa-greeting { font-size: clamp(22px, 6vw, 26px); }
 .qa-empty-hint { margin-top: 6px; font-size: 11px; }
 .qa-samples { gap: 8px; margin-top: 21px; }
 .qa-sample { min-height: 60px; gap: 10px; padding: 10px; }
 .qa-sample-seal { width: 34px; height: 34px; }
 .qa-sample-text { font-size: 12px; }
 .qa-sample-arrow { font-size: 19px; }
 .qa-signature { margin-top: 18px; }
 .qa-row { gap: 7px; margin-top: 17px; }
 .qa-message-avatar { width: 30px; flex-basis: 30px; }
 .qa-message-avatar image, .qa-message-avatar uni-image { width: 26px; height: 26px; flex-basis: 26px; }
 .qa-bubble { padding: 11px 13px; }
 .qa-bubble-text { font-size: 13px; line-height: 1.8; }
 .qa-compose-area { padding: 9px 9px; }
 .qa-composer { gap: 6px; min-height: 52px; padding: 5px; }
 .qa-image-button { min-width: 43px; height: 41px; padding: 0 9px; border-radius: 8px; }
 .qa-composer-input { height: 41px; font-size: 13px; }
 .qa-voice-button { width: 39px; height: 39px; flex-basis: 39px; }
 .qa-voice-icon { width: 21px; height: 21px; }
 .qa-send { width: 40px; height: 40px; flex-basis: 40px; padding: 10px; }
}

@media (max-height: 600px) and (min-width: 761px) {
 .qa-workspace { padding-top: 11px; }
 .qa-empty { padding-top: 17px; padding-bottom: 12px; }
 .qa-samples { gap: 6px; margin-top: 15px; }
 .qa-sample { min-height: 55px; padding-top: 9px; padding-bottom: 9px; }
 .qa-compose-area { padding-top: 8px; padding-bottom: 8px; }
}

@media (prefers-reduced-motion: reduce) {
 .qa-sample, .qa-sample-arrow, .qa-composer, .qa-send, .qa-voice-button, .qa-clear { transition: none; }
}
</style>
