import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

// Windows のサンドボックスでは LOCALAPPDATA が別の場所になる。既存のフル版 Chromium を優先する。
function installedChromium() {
  const bundled = chromium.executablePath()
  if (existsSync(bundled) || process.platform !== 'win32') return bundled
  const root = join(homedir(), 'AppData', 'Local', 'ms-playwright')
  if (!existsSync(root)) return bundled
  return readdirSync(root)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((name) => join(root, name, 'chrome-win64', 'chrome.exe'))
    .find((file) => existsSync(file)) ?? bundled
}

export async function launchBrowser() {
  return chromium.launch({
    executablePath: installedChromium(),
    args: ['--mute-audio', '--ignore-gpu-blocklist', '--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
  })
}
