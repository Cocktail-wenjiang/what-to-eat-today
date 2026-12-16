/**
 * 运行日志：一次运行一个 JSONL 文件，一行一个事件。
 * 2.4 要求「保存关键中间结果和错误信息，使一次运行失败后能判断问题出在哪个步骤」，
 * 所以每一步都落盘，而不是只在最后打印一句话。
 */
import fs from 'node:fs'
import path from 'node:path'
import { RUN_DIR } from './config.mjs'
import privacy from '../aiPrivacy.cjs'

const SENSITIVE_FIELDS = new Set([
	'input', 'text', 'raw', 'question', 'ingredients', 'avoid', 'nopantry', 'quantities', 'message', 'content'
])

function sanitizeLogData(value, key = '') {
	if (process.env.LAB7_REDACT_LOGS !== 'false' && SENSITIVE_FIELDS.has(key.toLowerCase())) {
		return '[已脱敏]'
	}
	if (Array.isArray(value)) return value.map((item) => sanitizeLogData(item))
	if (typeof value === 'string') return privacy.redactPrivateText(value)
	if (!value || typeof value !== 'object') return value
	return Object.fromEntries(
		Object.entries(value).map(([childKey, childValue]) => [
			childKey,
			sanitizeLogData(childValue, childKey)
		])
	)
}

export function newTaskId(prefix = 'IN') {
	const d = new Date()
	const p = (n, w = 2) => String(n).padStart(w, '0')
	const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
	const rand = Math.random().toString(36).slice(2, 6)
	return `${prefix}-${stamp}-${rand}`
}

export function openLog(taskId) {
	fs.mkdirSync(RUN_DIR, { recursive: true })
	const file = path.join(RUN_DIR, taskId + '.jsonl')
	fs.writeFileSync(file, '')
	return {
		file,
		write(event, data = {}) {
			const row = { ts: new Date().toISOString(), event, ...sanitizeLogData(data) }
			fs.appendFileSync(file, JSON.stringify(row) + '\n')
			return row
		}
	}
}

export function readLog(taskId) {
	const file = path.join(RUN_DIR, taskId + '.jsonl')
	if (!fs.existsSync(file)) return null
	return fs
		.readFileSync(file, 'utf8')
		.trim()
		.split('\n')
		.filter(Boolean)
		.map((l) => JSON.parse(l))
}
