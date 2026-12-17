import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const imageDir = path.join(root, 'static', 'images', 'recipes')
const tempDir = `${imageDir}.optimized`

let Jimp
try {
	Jimp = (await import('jimp')).Jimp
} catch {
	throw new Error('图片压缩需要 jimp。当前项目的 node_modules 中没有找到它，请先 npm install jimp --save-dev')
}

const files = (await readdir(imageDir))
	.filter((file) => /^R-\d+\.jpe?g$/i.test(file))
	.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

await rm(tempDir, { recursive: true, force: true })
await mkdir(tempDir, { recursive: true })

let before = 0
let after = 0
for (const file of files) {
	const source = path.join(imageDir, file)
	const target = path.join(tempDir, file)
	const sourceStat = await stat(source)
	before += sourceStat.size
	const image = await Jimp.read(await readFile(source))
	image.scaleToFit({ w: 480, h: 480 })
	const buffer = await image.getBuffer('image/jpeg', { quality: 55 })
	await writeFile(target, buffer)
	after += buffer.length
}

for (const file of files) {
	await rename(path.join(tempDir, file), path.join(imageDir, file))
}
await rm(tempDir, { recursive: true, force: true })

console.log(`Optimized ${files.length} recipe images.`)
console.log(`Before: ${(before / 1024 / 1024).toFixed(2)} MB`)
console.log(`After:  ${(after / 1024 / 1024).toFixed(2)} MB`)
