#!/usr/bin/env node
/**
 * uni-app CLI 启动器
 *
 * 为什么需要这一层：
 *  1) 本工程是 HBuilderX 目录结构（manifest.json / pages.json 在根目录），
 *     而 uni-app CLI 默认按 `src/` 结构找源码，必须显式指定 UNI_INPUT_DIR。
 *  2) 本机存在一个环境问题：npm 分发的 esbuild 原生二进制在部分进程环境下启动即崩
 *     （`fatal error: winmm.dll not found`，Go 运行时在加载系统 DLL 时失败），
 *     但 HBuilderX 自带的同版本 esbuild 可以正常运行。
 *     因此这里先探测本地二进制，不可用时回退到 HBuilderX 自带的那一份。
 *
 *     注意：回退要求「版本号完全一致」，因为 esbuild 的 JS 层会校验二进制版本。
 *     package.json 里的 overrides 把 esbuild 锁在 0.20.1，正是为了与 HBuilderX 5.24
 *     内置的版本对齐；升级 HBuilderX 后若版本变了，这里的回退会自动失效（探测不到就报错），
 *     届时同步调整 overrides 即可。
 *
 * 用法：
 *   node scripts/uni-cli.mjs            # 等价于 uni（开发服务器，H5）
 *   node scripts/uni-cli.mjs build      # 等价于 uni build（生产构建）
 *   node scripts/uni-cli.mjs -p mp-weixin   # 其他平台照常透传
 *
 * 任何参数都会原样转交给 uni CLI，本脚本只负责补齐环境变量。
 */
import { spawnSync, execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const IS_WIN = process.platform === 'win32'
const PLATFORM_PKG = `${process.platform}-${process.arch}`

/**
 * 同步写日志。
 * 不能用 console.log：父进程 stdout 是管道时写入是异步缓冲的，
 * 而子进程用 stdio:'inherit' 直接写同一个 fd，会插到我们前面；
 * 再叠加 process.exit，提示就彻底丢了。这里统一走同步写。
 */
function log(line, stream = 1) {
	writeSync(stream, line + '\n')
}

/** 本地 esbuild 可执行文件路径（非 Windows 平台结构不同，这里只处理 Windows 的探测） */
function localEsbuildPath() {
	const dir = path.join(ROOT, 'node_modules', '@esbuild', PLATFORM_PKG)
	if (!IS_WIN) return path.join(dir, 'bin', 'esbuild')
	return path.join(dir, 'esbuild.exe')
}

/** esbuild 的 JS 包声明的版本；二进制版本必须与之一致，否则 esbuild 会直接报错 */
function declaredEsbuildVersion() {
	try {
		const pkg = JSON.parse(readFileSync(path.join(ROOT, 'node_modules', 'esbuild', 'package.json'), 'utf8'))
		return pkg.version || ''
	} catch {
		return ''
	}
}

/** 跑一次 `--version`，能正常返回才算可用 */
function probeBinary(bin) {
	if (!existsSync(bin)) return ''
	try {
		const out = execFileSync(bin, ['--version'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			timeout: 15000
		})
		return String(out || '').trim()
	} catch {
		return ''
	}
}

/** 在若干候选根目录下寻找 HBuilderX 自带的 esbuild */
function findInHBuilderX(version) {
	const roots = [
		process.env.HBUILDERX_HOME,
		process.env.HX_HOME,
		'E:/HBuilderX',
		'D:/HBuilderX',
		'C:/HBuilderX',
		process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'HBuilderX') : '',
		process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'HBuilderX') : ''
	].filter(Boolean)

	// 兼容两种布局：根目录直接是插件目录，或根目录下有 HBuilderX.<版本>/HBuilderX/
	const pluginPaths = []
	for (const root of roots) {
		if (!existsSync(root)) continue
		pluginPaths.push(path.join(root, 'plugins', 'uniapp-cli-vite'))
		try {
			for (const entry of readdirSync(root, { withFileTypes: true })) {
				if (!entry.isDirectory()) continue
				pluginPaths.push(path.join(root, entry.name, 'HBuilderX', 'plugins', 'uniapp-cli-vite'))
				pluginPaths.push(path.join(root, entry.name, 'plugins', 'uniapp-cli-vite'))
			}
		} catch {
			// 目录不可读就跳过，不影响其他候选
		}
	}

	for (const plugin of pluginPaths) {
		const bin = path.join(plugin, 'node_modules', '@esbuild', PLATFORM_PKG, IS_WIN ? 'esbuild.exe' : 'bin/esbuild')
		const actual = probeBinary(bin)
		if (actual && actual === version) return bin
	}
	return ''
}

/** 解析出可用的 esbuild 二进制；返回空串表示沿用默认行为 */
function resolveEsbuild() {
	if (process.env.ESBUILD_BINARY_PATH) return process.env.ESBUILD_BINARY_PATH

	const version = declaredEsbuildVersion()
	const local = localEsbuildPath()
	const probed = probeBinary(local)
	if (process.env.UNI_CLI_DEBUG) log(`[uni-cli][debug] local=${local} probed=${probed || '(fail)'} declared=${version}`)
	if (probed === version) return ''

	const fallback = findInHBuilderX(version)
	if (fallback) {
		log(`[uni-cli] 本地 esbuild 无法启动，改用 HBuilderX 自带二进制（${version}）`)
		log(`[uni-cli] ${fallback}`)
		return fallback
	}

	// 找不到替代品就把问题说清楚，而不是让用户去看一行 Go 崩溃栈
	log(
		'[uni-cli] 找不到可用的 esbuild 二进制。\n' +
			'  npm 分发的版本在本机启动失败，且未在 HBuilderX 目录中找到同版本替代。\n' +
			'  可通过环境变量 ESBUILD_BINARY_PATH 手动指定一个可运行的 esbuild。',
		2
	)
	process.exit(1)
}

const env = { ...process.env }
const args = process.argv.slice(2)
const platformIndex = args.indexOf('-p')
const platform = platformIndex === -1 ? 'h5' : args[platformIndex + 1]
if (platform === 'h5' && env.VITE_LOCAL_MODE === undefined) env.VITE_LOCAL_MODE = 'true'

// 1) 源码根目录：HBuilderX 工程结构，源码就在工程根
if (!env.UNI_INPUT_DIR) env.UNI_INPUT_DIR = ROOT

// 2) esbuild 二进制
const esbuildPath = resolveEsbuild()
if (esbuildPath) env.ESBUILD_BINARY_PATH = esbuildPath

const cli = path.join(ROOT, 'node_modules', '@dcloudio', 'vite-plugin-uni', 'bin', 'uni.js')
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
	stdio: 'inherit',
	cwd: ROOT,
	env
})

process.exit(result.status === null ? 1 : result.status)
