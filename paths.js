import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
export const appDir = fileURLToPath(new URL('./', import.meta.url))
const data = process.versions.electron ? join(homedir(), '.sprite-foundry') : appDir
export const library = resolve(process.env.FOUNDRY_LIBRARY || join(data, 'library'))
export const models = resolve(process.env.FOUNDRY_MODELS || join(data, 'models'))
export function connection() {
  return {
    command: process.execPath,
    args: [join(appDir, 'mcp.js')],
    env: {
      ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
      FOUNDRY_LIBRARY: library,
      FOUNDRY_MODELS: models,
    },
  }
}
