/**
 * 会话状态：支撑「换一道」。
 *
 * 只存最小必要信息：上次的输入、抽出的需求、已经给过的菜。
 * 不存候选列表——候选由检索现场重算，避免状态与菜谱库不同步。
 * 一次会话一个文件，放在 output/lab7/sessions/，与运行日志同目录层级。
 */
import fs from 'node:fs'
import path from 'node:path'
import { OUT_DIR } from './config.mjs'

const DIR = path.join(OUT_DIR, 'sessions')

function ensure() {
	fs.mkdirSync(DIR, { recursive: true })
}

export function saveSession(session) {
	ensure()
	const file = path.join(DIR, session.id + '.json')
	fs.writeFileSync(file, JSON.stringify(session, null, 1))
	return file
}

export function loadSession(id) {
	const file = path.join(DIR, id + '.json')
	if (!fs.existsSync(file)) return null
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'))
	} catch {
		return null
	}
}

/** 会话 id：短、可手打，便于在终端里接着上一条继续 */
export function newSessionId() {
	return 'S' + Date.now().toString(36).slice(-6)
}
