const ERROR_MESSAGES = {
	'not-allowed': '麦克风权限被拒绝，请在浏览器设置中允许麦克风后重试',
	'service-not-allowed': '语音识别服务不可用，请检查浏览器的语音权限设置',
	'audio-capture': '未找到可用的麦克风，请检查设备连接',
	'no-speech': '没有听清，请再说一次',
	network: '语音识别连接失败，请检查网络后重试',
	'language-not-supported': '当前语音服务暂不支持普通话'
}

export function createSpeechInput({ onText, onState, onPreview, onError }) {
	let recognition = null
	let recordingTimer = null
	let finishTimer = null

	function release() {
		clearTimeout(recordingTimer)
		clearTimeout(finishTimer)
		const current = recognition
		recognition = null
		if (current) {
			current.onstart = null
			current.onresult = null
			current.onerror = null
			current.onend = null
		}
		onPreview('')
		onState('idle')
		return current
	}

	function cancel() {
		const current = release()
		try {
			current?.abort()
		} catch {
			// 浏览器已结束识别时仍完成本地清理。
		}
	}

	function stop() {
		if (!recognition || finishTimer) return
		onState('processing')
		clearTimeout(recordingTimer)
		finishTimer = setTimeout(() => {
			cancel()
			onError('语音识别等待超时，请重试')
		}, 8000)
		try {
			recognition.stop()
		} catch {
			cancel()
			onError('语音识别已中断，请重试')
		}
	}

	function start() {
		if (recognition) return
		const browser = typeof window === 'undefined' ? null : window
		const Recognition = browser?.SpeechRecognition || browser?.webkitSpeechRecognition
		if (!Recognition) {
			onError('当前环境不支持语音输入，请使用支持语音识别的 Chrome、Edge 或 Safari 浏览器')
			return
		}
		if (browser.isSecureContext === false) {
			onError('语音输入需要 HTTPS 或本机 localhost 地址')
			return
		}

		let receivedText = false
		let current
		try {
			current = new Recognition()
			current.lang = 'zh-CN'
			current.continuous = true
			current.interimResults = true
			recognition = current
			onState('starting')

			current.onstart = () => {
				if (recognition === current && !finishTimer) onState('listening')
			}
			current.onresult = (event) => {
				if (recognition !== current) return
				let confirmed = ''
				let preview = ''
				for (let index = 0; index < event.results.length; index++) {
					const result = event.results[index]
					const text = result[0]?.transcript || ''
					if (result.isFinal) confirmed += text
					else preview += text
				}
				if (confirmed) {
					receivedText = true
					onText(confirmed)
				}
				onPreview(preview)
			}
			current.onerror = (event) => {
				if (recognition !== current) return
				cancel()
				onError(ERROR_MESSAGES[event.error] || '语音识别失败，请稍后重试')
			}
			current.onend = () => {
				if (recognition !== current) return
				release()
				if (!receivedText) onError(ERROR_MESSAGES['no-speech'])
			}
			recordingTimer = setTimeout(stop, 60000)
			current.start()
		} catch {
			cancel()
			onError('语音输入启动失败，请检查麦克风权限后重试')
		}
	}

	return { start, stop, cancel }
}
