import { assistantSetup } from './connection.js'

const $ = (id) => document.getElementById(id)
function el(parent, tag, text, cls) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  parent.append(node)
  return node
}
function action(parent, label, fn, cls) {
  const btn = el(parent, 'button', label, cls)
  btn.onclick = async () => {
    btn.disabled = true
    try {
      await fn(btn)
    } catch (e) {
      el(parent, 'p', e.message, 'error')
    } finally {
      btn.disabled = false
    }
  }
  return btn
}
function copy(parent, label, value) {
  action(parent, label, async (b) => {
    await navigator.clipboard.writeText(value)
    b.textContent = 'Copied'
    setTimeout(() => (b.textContent = label), 1800)
  })
}
function assistantPanel(body, config) {
  const { shell, json, claude, antigravity, codex } = assistantSetup(config)
  const test =
    'Use the sprite_foundry MCP server to call list_motions. Name three available actions. Do not create or edit any assets.'
  const choices = [
    {
      label: 'MCP JSON',
      hint: 'Merge sprite_foundry into your client’s mcpServers object. Keep existing servers. Reconnect to use this library with the editor closed.',
      value: json,
      button: 'Copy MCP JSON',
    },
    {
      label: 'Claude Code',
      hint: `Run once in ${shell} to enable Sprite Foundry for all your projects. Start a new Claude Code session and check /mcp.`,
      value: claude,
      button: 'Copy command',
    },
    {
      label: 'Antigravity',
      hint: `Run in ${shell} for all projects, then check /mcp in agy. For the IDE, use MCP JSON and merge the server under Manage MCP Servers → View raw config.`,
      value: antigravity,
      button: 'Copy command',
    },
    {
      label: 'Codex',
      hint: 'Add this server to ~/.codex/config.toml or update its existing entry. Open a new Codex session and check /mcp.',
      value: codex,
      button: 'Copy Codex TOML',
    },
  ]
  el(body, 'h3', 'Connect an AI assistant')
  const tabs = el(body, 'div', null, 'assistantChoices')
  tabs.setAttribute('role', 'group')
  tabs.setAttribute('aria-label', 'Assistant setup')
  const hint = el(body, 'p', null, 'assistantHint')
  hint.setAttribute('aria-live', 'polite')
  const field = el(body, 'textarea')
  field.rows = 4
  field.readOnly = true
  field.setAttribute('aria-label', 'MCP connection')
  const buttons = el(body, 'div', null, 'line')
  function select(choice) {
    for (const tab of tabs.children) {
      const selected = tab.textContent === choice.label
      tab.classList.toggle('on', selected)
      tab.setAttribute('aria-pressed', String(selected))
    }
    hint.textContent = choice.hint
    field.value = choice.value
    field.scrollTop = 0
    buttons.replaceChildren()
    copy(buttons, choice.button, choice.value)
    copy(buttons, 'Copy test request', test)
  }
  for (const choice of choices) {
    const tab = el(tabs, 'button', choice.label)
    tab.onclick = () => select(choice)
  }
  select(choices[0])
}
function origin(v) {
  return { editor: 'Editor', mcp: 'MCP', cli: 'CLI' }[v.via] || 'Local'
}
function preview(parent, id) {
  const image = el(parent, 'img')
  image.alt = ''
  image.loading = 'lazy'
  image.src = '/thumb/' + id
  return image
}
export function libraryUI({ modal, api, open, save, modelsChanged }) {
  const body = $('body')
  async function load(id) {
    const sprite = await api('library/' + id)
    $('dialog').close()
    open(sprite, id)
  }
  async function review(v) {
    const [diff, before, after] = await Promise.all([
      api('changes', { before: v.parentId, after: v.id }),
      api('library/' + v.parentId),
      api('library/' + v.id),
    ])
    modal('Review changes', 'wideModal')
    el(body, 'h3', v.name)
    if (v.note) el(body, 'p', v.note)
    const count = (n, unit) => n + ' changed ' + unit + (n === 1 ? '' : 's')
    const summary = count(diff.frames.length, 'frame') + ' · ' + count(diff.changedPixels, 'pixel')
    el(body, 'p', summary + (diff.metadataChanged ? ' · metadata updated' : ''))
    const options = el(body, 'select')
    options.setAttribute('aria-label', 'Inspect changed frame')
    for (const f of diff.frames)
      el(
        options,
        'option',
        [f.action, f.dir, '· Frame ' + (f.frame + 1), '· ' + f.changed + ' px']
          .filter(Boolean)
          .join(' '),
      )
    options.hidden = !diff.frames.length
    const pane = el(body, 'div', null, 'compare')
    function display() {
      const { track, frame } = diff.frames[options.selectedIndex] || { track: 0, frame: 0 }
      const a = before.tracks[track]?.frames[frame],
        b = after.tracks[track]?.frames[frame]
      pane.replaceChildren()
      for (const [title, pixels] of [
        ['Parent', a],
        ['Revision', b],
        ['Changes', null],
      ]) {
        const slot = el(pane, 'div')
        const canvas = el(slot, 'canvas')
        canvas.width = canvas.height = after.size
        const ctx = canvas.getContext('2d')
        for (let i = 0; i < after.size ** 2; i++) {
          const c =
            title === 'Changes'
              ? (a?.[i] ?? null) === (b?.[i] ?? null)
                ? null
                : b?.[i]
                  ? '#ffc267'
                  : '#ff7087'
              : pixels?.[i]
          if (c) {
            ctx.fillStyle = c
            ctx.fillRect(i % after.size, Math.floor(i / after.size), 1, 1)
          }
        }
        el(slot, 'p', title)
      }
    }
    options.onchange = display
    display()
    el(body, 'p', 'Gold marks painted pixels. Pink marks erasures.')
    const actions = el(body, 'div', null, 'line')
    action(actions, 'Library', show)
    action(actions, 'Open parent', () => load(v.parentId))
    action(actions, 'Open revision', () => load(v.id), 'primary')
  }
  async function show() {
    const entries = await api('library')
    modal('Local library', 'wideModal')
    if (!entries.length) {
      el(body, 'p', 'Save a sprite or ask your AI assistant to make one.')
      return
    }
    const search = el(body, 'input')
    search.type = 'search'
    search.placeholder = 'Search by name, ID, note or source'
    search.setAttribute('aria-label', 'Search library')
    const results = el(body, 'div', null, 'entries')
    function filter() {
      results.replaceChildren()
      const term = search.value.toLowerCase().trim()
      for (const v of entries) {
        if (![v.name, v.kind, v.id, v.note, origin(v)].join(' ').toLowerCase().includes(term))
          continue
        const row = el(results, 'div', null, 'revision')
        const pick = action(row, '', () => load(v.id), 'pick')
        preview(pick, v.id)
        const label = el(pick, 'div')
        el(label, 'strong', v.name)
        el(
          label,
          'p',
          origin(v) +
            ' · ' +
            v.kind +
            ' · ' +
            new Date(v.date).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }),
        )
        if (v.note) el(label, 'span', v.note, 'note')
        const side = el(row, 'div', null, 'side')
        if (v.parentId) action(side, 'Changes', () => review(v))
        copy(side, 'Copy ID', v.id)
      }
      if (!results.children.length) el(results, 'p', 'No matching versions.')
    }
    search.oninput = filter
    filter()
    search.focus()
  }
  $('library').onclick = () => show().catch((e) => alert(e.message))
  $('handoff').onclick = () => {
    modal('Hand off a sprite')
    el(
      body,
      'p',
      'Save a new version to the shared local library. Add a note for the next artist or AI assistant.',
    )
    const input = el(body, 'textarea')
    input.placeholder = 'What changed, or what should happen next?'
    input.rows = 3
    input.maxLength = 240
    input.setAttribute('aria-label', 'Handoff note')
    input.focus()
    action(
      body,
      'Save handoff',
      async () => {
        const v = await save(input.value)
        body.replaceChildren()
        el(body, 'h3', v.name)
        el(body, 'p', 'Saved. Give this ID to your assistant or reopen it in Library.')
        const id = el(body, 'input')
        id.value = v.id
        id.readOnly = true
        id.onfocus = () => id.select()
        copy(body, 'Copy ID', v.id)
        copy(
          body,
          'Copy request',
          'Use Sprite Foundry to inspect sprite ' +
            v.id +
            ' with view_sprite and check sprite_history for my latest note. Save any changes as a new revision.',
        )
      },
      'primary',
    )
  }
  $('setup').onclick = async () => {
    modal('Local setup', 'wideModal')
    el(body, 'h3', 'Optional AI models')
    el(
      body,
      'p',
      'Characters, tiles, drawing and animation work offline without weights. Install once from Hugging Face for text-to-image generation.',
    )
    const panel = el(body, 'div', null, 'modelPanel')
    try {
      const [status, config] = await Promise.all([api('models'), api('connection')])
      for (const [key, label] of [
        ['small', '16 × 16 · 246 MB'],
        ['large', '32 × 32 and 64 × 64 · 1.08 GB'],
      ]) {
        const item = el(panel, 'div', null, 'line')
        el(item, 'span', label)
        if (status[key]) el(item, 'span', 'Installed', 'installed')
        else
          action(item, 'Install', async (b) => {
            b.textContent = 'Downloading…'
            try {
              modelsChanged(await api('install', { key }))
              b.remove()
              el(item, 'span', 'Installed', 'installed')
            } catch (e) {
              b.textContent = 'Retry'
              throw e
            }
          })
      }
      assistantPanel(body, config)
    } catch (e) {
      el(body, 'p', e.message, 'error')
    }
  }
}
