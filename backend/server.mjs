import { createReadStream } from 'node:fs'
import { access, readFile, stat } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { readModelConfig } from '../server/model-config.mjs'
import { MODEL_CHAIN } from '../server/meal-planner/config.mjs'
import { createMealPlanService } from '../server/mealPlanService.mjs'
import { createBudgetedChat } from '../server/mealModel.mjs'
import rag from '../uniCloud-alipay/cloudfunctions/ragQuery/index.js'
import { recommendByRules } from '../api/ruleEngine.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.BACKEND_PORT || 8787)
const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || path.join(ROOT, 'static', 'images', 'recipes'))
const RECIPES_FILE = path.join(ROOT, 'static', 'data', 'recipes.json')
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*'
const MAX_BODY_BYTES = 64 * 1024
const MEAL_SECRET = process.env.MEAL_SESSION_SECRET || randomUUID()

const MIME_TYPES = {
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml'
}

let recipesCache = null

function setCommonHeaders(res, type = 'application/json; charset=utf-8') {
	res.setHeader('Content-Type', type)
	res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN)
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
	res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
}

function sendJson(res, status, payload) {
	setCommonHeaders(res)
	res.statusCode = status
	res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
	let raw = ''
	req.setEncoding('utf8')
	for await (const chunk of req) {
		raw += chunk
		if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
			const error = new Error('request-too-large')
			error.statusCode = 413
			throw error
		}
	}
	try {
		return JSON.parse(raw || '{}')
	} catch {
		const error = new Error('invalid-request')
		error.statusCode = 400
		throw error
	}
}

function publicImageUrl(fileName) {
	return `/media/${encodeURIComponent(fileName)}`
}

async function loadRecipes() {
	if (recipesCache) return recipesCache
	const raw = await readFile(RECIPES_FILE, 'utf8')
	const parsed = JSON.parse(raw)
	const list = Array.isArray(parsed) ? parsed : parsed.recipes
	recipesCache = (Array.isArray(list) ? list : []).map((recipe) => ({
		...recipe,
		image: recipe.image ? publicImageUrl(path.basename(recipe.image)) : ''
	}))
	return recipesCache
}

async function serveMedia(req, res, fileName) {
	const safeName = path.basename(decodeURIComponent(fileName))
	if (!/^R-\d+\.(?:jpe?g|png|webp)$/i.test(safeName)) {
		sendJson(res, 404, { error: 'media-not-found' })
		return
	}
	const filePath = path.join(MEDIA_DIR, safeName)
	try {
		await access(filePath)
		const fileStat = await stat(filePath)
		setCommonHeaders(res, MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream')
		res.setHeader('Cache-Control', 'public, max-age=604800, immutable')
		res.setHeader('Content-Length', fileStat.size)
		createReadStream(filePath).pipe(res)
	} catch {
		sendJson(res, 404, { error: 'media-not-found' })
	}
}

async function createMealService() {
	const config = readModelConfig()
	const model = process.env.LAB7_MODEL || config.model
	const chat = createBudgetedChat({ config, models: model ? [model] : MODEL_CHAIN })
	return createMealPlanService({ chat, secret: MEAL_SECRET })
}

const qaHandler = rag.createHandler({
	getConfig: () => ({ ...rag.readConfig(process.env), ...readModelConfig(process.env) })
})

const server = http.createServer(async (req, res) => {
	setCommonHeaders(res)
	if (req.method === 'OPTIONS') {
		res.statusCode = 204
		res.end()
		return
	}

	const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
	const pathname = requestUrl.pathname

	try {
		if (req.method === 'GET' && pathname === '/api/health') {
			sendJson(res, 200, { ok: true, service: 'eat-well-backend' })
			return
		}
		if (req.method === 'GET' && pathname === '/api/recipes') {
			sendJson(res, 200, { recipes: await loadRecipes() })
			return
		}
		if (req.method === 'POST' && pathname === '/api/recommend') {
			const request = await readJsonBody(req)
			const recipes = await loadRecipes()
			const result = recommendByRules(recipes, request)
			sendJson(res, 200, {
				id: null,
				recommendations: result.recommendations,
				mode: result.mode,
				channel: 'backend'
			})
			return
		}
		if (req.method === 'GET' && pathname.startsWith('/media/')) {
			await serveMedia(req, res, pathname.slice('/media/'.length))
			return
		}
		if (req.method === 'POST' && pathname === '/api/meal-plan') {
			const body = await readJsonBody(req)
			const result = await (await createMealService())(body)
			sendJson(res, 200, result)
			return
		}
		if (req.method === 'POST' && pathname === '/api/qa') {
			const result = await qaHandler(await readJsonBody(req))
			sendJson(res, 200, result)
			return
		}
		sendJson(res, 404, { error: 'not-found' })
	} catch (error) {
		sendJson(res, error.statusCode || 503, {
			error: error.statusCode === 413 ? 'request-too-large' : 'service-unavailable'
		})
	}
})

server.listen(PORT, '0.0.0.0', () => {
	console.log(`Backend listening on http://127.0.0.1:${PORT}`)
	console.log(`Media directory: ${MEDIA_DIR}`)
})
