import { app, BrowserWindow, dialog, Menu } from 'electron'
import { fork } from 'node:child_process'
import { join } from 'node:path'
import { appDir } from './paths.js'

const smoke = process.argv.includes('--smoke-test')
let backend,
  win,
  quitting = false
function fail(error) {
  if (quitting) return
  if (!smoke) dialog.showErrorBox('Sprite Foundry', error.message)
  console.error(error)
  backend?.kill()
  app.exit(1)
}
app.on('before-quit', () => {
  quitting = true
  backend?.kill()
})
app.on('window-all-closed', () => app.quit())
if (smoke) setTimeout(() => fail(Error('Desktop startup timed out')), 45000).unref()
app
  .whenReady()
  .then(() => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
    backend = fork(join(appDir, 'server.js'), [], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', FOUNDRY_PORT: '0' },
      silent: true,
      windowsHide: true,
    })
    let errors = ''
    backend.stderr.on('data', (chunk) => {
      errors = (errors + chunk).slice(-1500)
    })
    backend.stdout.resume()
    backend.on('error', fail)
    backend.on('exit', () => fail(Error(errors || 'The local editor stopped. Reopen the app.')))
    backend.once('message', async ({ url }) => {
      try {
        win = new BrowserWindow({
          width: 1390,
          height: 920,
          minWidth: 950,
          minHeight: 680,
          backgroundColor: '#181a21',
          show: false,
          webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
        })
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        win.webContents.on('will-navigate', (e) => e.preventDefault())
        await win.loadURL(url)
        if (smoke) {
          const ready = await win.webContents.executeJavaScript(`(async()=>{
      if(!document.querySelector('#frames canvas'))return false
      const response=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'Actor'})})
      return (await response.json())[0].tracks.length===16
    })()`)
          if (!ready) throw Error('Editor failed to render')
          app.quit()
        } else win.show()
      } catch (e) {
        fail(e)
      }
    })
  })
  .catch(fail)
