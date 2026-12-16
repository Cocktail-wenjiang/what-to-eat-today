<script>
import { cloudCallsEnabled, describeCloudTarget } from './utils/cloudHealth.js'

// 非 H5 平台可通过环境变量指定自己的云空间。
const CLOUD_SPACE = {
	provider: 'alipay',
	spaceId: import.meta.env?.VITE_CLOUD_SPACE_ID || ''
}

export default {
	onLaunch: function () {
		// uniCloud 初始化
		// - H5 端：由 uni-app 编译器自动注入当前关联的云空间，无需 init
		// - 小程序 / App 端：需要显式 init 并指定 spaceId
		// #ifndef H5
		if (CLOUD_SPACE.spaceId && typeof uniCloud !== 'undefined' && uniCloud) {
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
		if (cloudCallsEnabled()) logCloudTarget()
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
	if (!CLOUD_SPACE.spaceId || target.spaceId === CLOUD_SPACE.spaceId) return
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
@import "./styles/collage.css";
</style>
