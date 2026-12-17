/**
 * 从剪贴板粘贴图片时的识别工具（H5）。
 *
 * 浏览器剪贴板里的“图片”有多种形态，不能只认 item.type === 'image/*'：
 *  - 截图 / 网页“复制图片”：item.type 是 image/png 等位图；
 *  - 从资源管理器 / 部分桌面软件复制的图片文件：item.kind === 'file'，但 type、file.type 都是空串，
 *    只能靠文件名后缀、或后续读出的 base64 内容头判断；
 *  - 只带 HTML 的复制（部分浏览器 / 文档软件）：没有文件，只有 <img src="...">，
 *    src 可能是 data URL，也可能是网页链接（可尝试 fetch，跨域失败则提示用户截图）。
 */
import { normalizeImageMime, getImageMimeFromName } from './image.js'

/** 是否为可接受的图片文件：优先看 MIME，缺失时看文件名后缀 */
export function isImageFile(file) {
	if (!file) return false
	if (normalizeImageMime(file.type)) return true
	return Boolean(getImageMimeFromName(file.name))
}

/** 图片文件对应的 MIME；文件没有 type 时按文件名后缀推断，推不出返回空串 */
export function getImageFileMime(file) {
	if (!file) return ''
	return normalizeImageMime(file.type) || getImageMimeFromName(file.name)
}

/**
 * 从剪贴板数据里找出第一张图片文件。
 * 注意：Windows 上从资源管理器复制的图片文件 file.type 往往是空串，
 * 所以 kind === 'file' 的项要结合文件名后缀判断，不能只筛 MIME。
 */
export function findClipboardImageFile(clipboard) {
	if (!clipboard) return null
	for (const item of Array.from(clipboard.items || [])) {
		if (!item || item.kind !== 'file' || typeof item.getAsFile !== 'function') continue
		const file = item.getAsFile()
		if (isImageFile(file)) return file
	}
	for (const file of Array.from(clipboard.files || [])) {
		if (isImageFile(file)) return file
	}
	return null
}

/** 从剪贴板 HTML 片段里取第一张 <img> 的地址 */
export function extractHtmlImageSource(html) {
	const match = String(html || '').match(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
	const source = ((match && (match[1] || match[2] || match[3])) || '').trim()
	return source.replace(/&amp;/gi, '&')
}

/** 判断图片地址类型：'data' 内联 data URL / 'blob' 本地 blob / 'link' 可尝试 fetch 的链接 / '' 不可用 */
export function classifyImageSource(source) {
	const value = String(source || '').trim()
	if (/^data:image\/[a-z0-9.+-]+[;,]/i.test(value)) return 'data'
	if (/^blob:/i.test(value)) return 'blob'
	if (/^https?:\/\//i.test(value) || /^\/\//.test(value) || /^(\/|\.\/|\.\.\/)/.test(value)) return 'link'
	return ''
}

/** 取 data URL 的 MIME */
export function getDataUrlMime(dataUrl) {
	const match = String(dataUrl || '').match(/^data:(image\/[a-z0-9.+-]+)[;,]/i)
	if (!match) return ''
	return normalizeImageMime(match[1])
}

/**
 * 剪贴板里只有图片链接时（HTML <img> 或纯文本链接），尝试把图片拉下来。
 * 跨域图片通常会被浏览器拦下，调用方捕获后提示用户“截图后再粘贴”。
 */
export async function fetchClipboardImageBlob(source) {
	if (classifyImageSource(source) !== 'link') throw new Error('不支持的图片地址')
	const raw = String(source).trim()
	const url = raw.startsWith('//') ? `${window.location.protocol}${raw}` : new URL(raw, window.location.href).href
	const response = await fetch(url)
	if (!response.ok) throw new Error(`图片读取失败（${response.status}）`)
	const blob = await response.blob()
	const mime = normalizeImageMime(blob.type) || getImageMimeFromName(url.split(/[?#]/)[0])
	if (!mime) throw new Error('该链接不是图片')
	return blob
}

/**
 * 综合解析一次粘贴事件里的图片。
 * 返回 null 表示剪贴板里没有图片（按普通文本粘贴处理，不拦截事件）。
 * 返回 { file } 或 { source, kind }（kind 为 'data' / 'blob' / 'link'）。
 */
export function resolvePastedImage(clipboard) {
	if (!clipboard) return null
	const file = findClipboardImageFile(clipboard)
	if (file) return { file }
	if (typeof clipboard.getData !== 'function') return null
	const html = clipboard.getData('text/html') || ''
	const source = extractHtmlImageSource(html)
	const kind = classifyImageSource(source)
	if (kind !== 'data' && kind !== 'link' && kind !== 'blob') return null
	// 复制的是「图文混排」的一段内容时，纯文本不是空的，此时应保留普通粘贴，不抢成图片
	const plainText = String(clipboard.getData('text/plain') || '').trim()
	if (plainText && plainText !== source && classifyImageSource(plainText) === '') return null
	return { source, kind }
}

/**
 * 把 resolvePastedImage 的结果变成可直接预览的图片地址与 MIME。
 * 返回的 objectUrl 非空时由调用方在用完后 revokeObjectURL。
 */
export async function acquirePastedImage(pasted) {
	if (pasted.file) {
		const objectUrl = URL.createObjectURL(pasted.file)
		return { path: objectUrl, mime: getImageFileMime(pasted.file), objectUrl }
	}
	if (pasted.kind === 'data') {
		return { path: pasted.source, mime: getDataUrlMime(pasted.source), objectUrl: '' }
	}
	if (pasted.kind === 'blob') {
		return { path: pasted.source, mime: '', objectUrl: '' }
	}
	const blob = await fetchClipboardImageBlob(pasted.source)
	const objectUrl = URL.createObjectURL(blob)
	return {
		path: objectUrl,
		mime: getImageFileMime({ name: pasted.source.split(/[?#]/)[0], type: blob.type }),
		objectUrl
	}
}

/** 粘贴图片失败时的提示文案 */
export function pastedImageErrorTitle(pasted, error) {
	const fromLink = !pasted?.file && pasted?.kind === 'link'
	return fromLink ? '这张网页图片读不到，截图后再粘贴试试' : (error?.message || '图片读取失败，请重新粘贴')
}