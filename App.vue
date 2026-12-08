<script>
import { describeCloudTarget } from './utils/cloudHealth.js'

/**
 * 当前云服务空间（换空间时必须同步改这里）
 *
 * 2026-10-24 由「阿里云 · mp-67cd4ac5-…」迁到「支付宝云 · env-00jy6yjbtwt」。
 * 迁移时踩到的坑值得记下来：**只改控制台不够**，以下四处必须一致，
 * 否则客户端仍会连着旧空间（表现为旧空间已超额、新空间用量为 0，却还在报
 * `FC invoke failed, resource exhausted`）：
 *
 *   1. 云函数目录名        uniCloud-alipay/          ← 服务商决定目录前缀
 *   2. .hbuilderx/launch.json  provider              ← 编译期注入用这个
 *   3. 本文件的 provider / spaceId                    ← 小程序、App 端手动 init 用这个
 *   4. HBuilderX 里「关联云服务空间」所选的空间
 *
 * 另外：旧空间云存储的图片 URL 也要一并换掉，否则换空间后图片全部失效
 * （本次有 106 条菜谱受影响，已改为本地 /static/images/recipes/ 路径）。
 */
const CLOUD_SPACE = {
	provider: 'alipay',
	spaceId: 'env-00jy6yjbtwt'
}

export default {
	onLaunch: function () {
		// uniCloud 初始化
		// - H5 端：由 uni-app 编译器自动注入当前关联的云空间，无需 init
		// - 小程序 / App 端：需要显式 init 并指定 spaceId
		// #ifndef H5
		if (typeof uniCloud !== 'undefined' && uniCloud) {
			uniCloud.init({
				provider: CLOUD_SPACE.provider,
				spaceId: CLOUD_SPACE.spaceId,
				// 支付宝云的 clientSecret 用于客户端直连数据库（历史记录读写）。
				// 留空时云函数调用不受影响，只有历史面板会走空数据兜底。
				// 需要历史记录时，在 uniCloud 控制台「空间详情 → 客户端密钥」取值填入，
				// 但**不要提交到版本库**（CI 有密钥扫描），建议走环境变量注入。
				clientSecret: ''
			})
		}
		// #endif

		// H5 的 spaceId 由 HBuilderX 注入，源码里查不到，只有运行时才看得到。
		// 打这一行是为了让「请求到底打到哪个空间」变成可观测事实——
		// 换空间后若这里显示的仍是旧空间，那就是 HBuilderX 侧的关联没改，
		// 与代码无关（典型症状：新空间用量 0.00 GBs，却一直报旧空间额度耗尽）。
		// #ifdef H5
		logCloudTarget()
		installButtonKeyboardSupport()
		// #endif
	}
}

/** 启动时打印一次运行时云空间，并在与源码常量不一致时告警 */
function logCloudTarget() {
	const target = describeCloudTarget()
	if (!target.spaceId) {
		console.warn('[cloud] 取不到运行时云空间标识，无法校验请求目标：', target)
		return
	}
	console.info(`[cloud] 运行时云空间：${target.provider || '未知服务商'} / ${target.spaceId}`)
	if (target.spaceId === CLOUD_SPACE.spaceId) return
	console.warn(
		`[cloud] ⚠️ 与源码不一致：源码写的是 ${CLOUD_SPACE.provider} / ${CLOUD_SPACE.spaceId}，` +
			`运行时用的是 ${target.provider} / ${target.spaceId}。` +
			'请求会打到运行时那个空间——到 HBuilderX 里右键 uniCloud-alipay 目录 →「关联云服务空间」重新选择。'
	)
}
// #ifdef H5
function installButtonKeyboardSupport() {
 if (window.__eatWellButtonKeys) document.removeEventListener('keydown', window.__eatWellButtonKeys)
 const handler = event => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const target = event.target
  if (target?.tagName !== 'UNI-BUTTON' || target.hasAttribute('disabled') || target.getAttribute('aria-disabled') === 'true') return
  event.preventDefault()
  target.click()
 }
 window.__eatWellButtonKeys = handler
 document.addEventListener('keydown', handler)
 if (!window.__eatWellInputLabels) {
  const syncLabels = () => document.querySelectorAll('uni-input[aria-label], uni-textarea[aria-label]').forEach(wrapper => {
   const input = wrapper.querySelector('input,textarea')
   if (input) input.setAttribute('aria-label', wrapper.getAttribute('aria-label'))
  })
  const observer = new MutationObserver(syncLabels)
  observer.observe(document.getElementById('app'), { childList: true, subtree: true })
  window.__eatWellInputLabels = observer
  syncLabels()
 }
}
// #endif
</script>

<style>
/* 每个页面公共样式 */
page {
	background-color: #faf8f2;
	color: #302f29;
	font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif;
	line-height: 1.5;
	-webkit-font-smoothing: antialiased;
	--archive-paper: #faf8f2;
	--archive-paper-deep: #efebe2;
	--archive-card: #ffffff;
	--archive-ink: #302f29;
	--archive-soft: #716c61;
	--archive-muted: #716c61;
	--archive-olive: #52634b;
	--archive-olive-soft: #e9ede3;
	--archive-tomato: #a3523d;
	--archive-tomato-soft: #f9ede6;
	--archive-line: #e6e0d5;
	--archive-line-soft: rgba(48, 47, 41, .09);
	--archive-shadow: 0 12rpx 34rpx rgba(39, 43, 38, .07);
	--brand-primary: #a3523d;
	--brand-green: #52634b;
	--surface: #ffffff;
	--surface-soft: #f0ece4;
	--text-primary: #302f29;
	--text-secondary: #716c61;
	--text-muted: #716c61;
	--border-subtle: #e6e0d5;
	--radius-card: 16rpx;
	--radius-control: 12rpx;
	--radius-pill: 999rpx;
	/* Compatibility aliases used by older component styles. */
	--apple-bg: var(--archive-paper);
	--apple-surface: var(--archive-card);
	--apple-surface-soft: rgba(255, 250, 240, .78);
	--apple-ink: var(--archive-ink);
	--apple-ink-soft: var(--archive-soft);
	--apple-muted: var(--archive-muted);
	--apple-line: var(--archive-line);
	--apple-line-soft: var(--archive-line-soft);
	--apple-blue: var(--archive-olive);
	--apple-blue-soft: var(--archive-olive-soft);
	--apple-green: var(--archive-olive);
	--apple-orange: var(--archive-tomato);
	--apple-red: var(--archive-tomato);
	--apple-shadow: var(--archive-shadow);
	--space-bg: var(--archive-paper);
	--space-panel: var(--archive-card);
	--space-panel-strong: var(--archive-card);
	--space-line: var(--archive-line);
	--space-line-strong: var(--archive-line);
	--space-text: var(--archive-ink);
	--space-text-soft: var(--archive-soft);
	--space-muted: var(--archive-muted);
	--space-cyan: var(--archive-olive);
	--space-blue: var(--archive-olive);
	--space-orange: var(--archive-tomato);
	--space-danger: var(--archive-tomato);
}

/* uni-app 默认 button 有自带边框与内阴影，这里统一抹平，样式由各组件自行控制 */
button, uni-button {
	line-height: normal;
}

button::after, uni-button::after {
	border: 0 !important;
}


view, button, input, scroll-view, uni-view, uni-button, uni-input, uni-scroll-view { box-sizing: border-box; }
button, uni-button { font-family: inherit; }
button[disabled], uni-button[disabled] { opacity: .48; }
button, uni-button { transition: background-color .2s, color .2s, transform .2s; }
button:active, uni-button:active { opacity: .82; transform: translateY(1px); }
image, uni-image { vertical-align: middle; }
/* #ifdef H5 */
button, [role="button"], uni-button { cursor: pointer; }
html { background: #faf8f2; }
/* Framework confirmations must remain above recipe and assistant dialogs. */
uni-modal { z-index: 2000 !important; }
.uni-modal { border-radius: 14px; background: #faf8f2; }
.uni-modal__title { color: #302f29; font-size: 18px; font-weight: 600; }
.uni-modal__content { color: #716c61; font-size: 14px; line-height: 1.8; }
.uni-modal__btn_primary { color: #a3523d !important; }
/* #endif */
input, uni-input { caret-color: var(--archive-olive); }
::selection { color: #302f29; background: #e4e9da; }
/* #ifdef H5 */
:focus-visible { outline: 2px solid var(--archive-olive); outline-offset: 3px; }
::-webkit-scrollbar { width: 5px; height: 5px; }
::-webkit-scrollbar-thumb { border-radius: 5px; background: #cfc6b7; }
/* #endif */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
</style>
