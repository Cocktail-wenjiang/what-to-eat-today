import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
process.env.UNI_INPUT_DIR = root
process.env.UNI_PLATFORM = 'h5'
process.env.NODE_ENV = 'production'
process.env.VITE_LOCAL_MODE ??= 'true'
const { preview } = await import('vite')
const server = await preview({
	root, build: { outDir: 'dist/build/h5' },
	preview: { host: '127.0.0.1', port: 4173, strictPort: true }
})
server.printUrls()
