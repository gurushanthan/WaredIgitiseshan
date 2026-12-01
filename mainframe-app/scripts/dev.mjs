import { spawn } from 'node:child_process'

const api = spawn(process.execPath, ['server.mjs'], { stdio: 'inherit' })
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1'], { stdio: 'inherit' })
let stopping = false
const stop = (code = 0) => {
  if (stopping) return
  stopping = true
  api.kill('SIGTERM')
  vite.kill('SIGTERM')
  process.exitCode = code
}
api.on('exit', code => { if (!stopping && code !== 0) stop(code || 1) })
vite.on('exit', code => { if (!stopping) stop(code || 0) })
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
