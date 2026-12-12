import {
  CreateStartUpPageContainer, StartUpPageCreateResult, TextContainerUpgrade,
  waitForEvenAppBridge, type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { backgroundState, type SnapshotHost } from './background.ts'
import { glassesPage, maxOffset, type Layout, type View } from './glasses.ts'
import { listenForInput, type Action } from './input.ts'
import { defaultPreferences, readPreferences } from './markets.ts'
import { loadPreferences, mountSettings, savePreferences } from './settings.ts'

type HostWindow = Window & SnapshotHost & { flutter_inappwebview?: { callHandler?: unknown } }

const host = window as HostWindow
const parameter = new URLSearchParams(host.location.search).get('layout')
const layoutOverride = parameter === 'A' || parameter === 'C' ? parameter : undefined
const glassesStatus = document.getElementById('glasses-status')!
let prefs = defaultPreferences
let view: View = { all: false, offset: 0 }
let restored = false
let bridge: EvenAppBridge | undefined
let rendered: ReturnType<typeof page> | undefined
let pageStarted = false
let active = true
let ended = false
let queue: Promise<unknown> = Promise.resolve()

const { setBackgroundState, onBackgroundRestore } = backgroundState(host)
setBackgroundState('prefs', () => ({ ...prefs, ...view }))
onBackgroundRestore('prefs', saved => {
  const next = readPreferences(saved)
  if (!next) return
  prefs = next
  view = {
    all: saved.all === true,
    offset: typeof saved.offset === 'number' && Number.isInteger(saved.offset) ? Math.max(0, saved.offset) : 0,
  }
  view.offset = Math.min(view.offset, maxOffset(prefs, view))
  restored = true
  settings.show(prefs)
  active = true
  if (pageStarted) send(() => render(true))
})

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}

function send(task: () => Promise<unknown>) {
  void serialized(task).catch(error => {
    console.error(`Glasses update failed: ${error instanceof Error ? error.message : String(error)}`)
    // Resynchronise: the next render rebuilds the whole page instead of patching text that may not have arrived.
    rendered = undefined
    glassesStatus.textContent = 'Could not update the glasses.'
  })
}

async function timed<T>(task: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Even App bridge timed out')), 5000)
      }),
    ])
  } finally {
    clearTimeout(timeout)
  }
}

const settings = mountSettings(next => serialized(async () => {
  await timed(savePreferences(next, bridge))
  prefs = next
  view = { all: false, offset: 0 }
  rendered = undefined
  if (pageStarted) send(render)
}))
settings.show(prefs)

function page() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const layout: Layout = layoutOverride ?? (prefs.tableView ? 'C' : 'A')
  return glassesPage(layout, prefs, view, Date.now(), tz)
}

async function render(rebuild = false) {
  if (rebuild) rendered = undefined
  if (!bridge || !pageStarted || !active || ended) return
  const next = page()
  if (!rendered) {
    if (!await timed(bridge.rebuildPageContainer(next))) throw new Error('Page rebuild rejected')
    rendered = next
  } else {
    for (const text of next.textObject ?? []) {
      const previous = rendered.textObject?.find(container => container.containerID === text.containerID)
      if (!previous || text.content === previous.content) continue
      const { containerID, containerName, content } = text
      const update = new TextContainerUpgrade({ containerID, containerName, content, contentOffset: 0, contentLength: 0 })
      if (!await timed(bridge.textContainerUpgrade(update))) throw new Error('Text update rejected')
      previous.content = content
    }
  }
  glassesStatus.textContent = ''
}

async function act(action: Action) {
  if (ended) return
  if (action.kind === 'tap') {
    view = { all: !view.all, offset: 0 }
  } else if (action.kind === 'scroll') {
    view.offset = Math.max(0, Math.min(view.offset + action.step, maxOffset(prefs, view)))
  }
  await render()
}

async function boot() {
  const available = await waitForEvenAppBridge()
  if (typeof host.flutter_inappwebview?.callHandler === 'function') bridge = available
  let message = ''
  try {
    const saved = await timed(loadPreferences(bridge))
    if (!restored && saved) prefs = saved
  } catch (error) {
    console.error('Could not load preferences', error)
    message = 'Could not load saved settings.'
  }
  settings.show(prefs)
  settings.ready(message)
  if (!bridge) return

  const first = page()
  try {
    const result = await timed(bridge.createStartUpPageContainer(new CreateStartUpPageContainer(first)))
    if (result !== StartUpPageCreateResult.success) throw new Error(`Page creation failed (${result})`)
    rendered = first
  } catch (error) {
    // A reloaded WebView finds the glasses page already created: take it over with a rebuild instead.
    let tookOver = false
    try {
      tookOver = await timed(bridge.rebuildPageContainer(first))
      if (tookOver) rendered = first
    } catch (rebuildError) {
      console.error('Could not rebuild the glasses page', rebuildError)
    }
    if (!tookOver) {
      console.error('Could not create the glasses page', error)
      glassesStatus.textContent = 'Could not open the glasses page.'
    }
  }
  pageStarted = true

  let tickQueued = false
  let tickStartedAt = 0
  const timer = setInterval(() => {
    if (tickQueued && Date.now() - tickStartedAt > 8000) {
      // A bridge call never settled: release the queue so the clock keeps moving, and rebuild the page.
      console.error('Glasses update stalled; rebuilding the page')
      queue = Promise.resolve()
      rendered = undefined
      tickQueued = false
    }
    if (!active || tickQueued) return
    tickQueued = true
    tickStartedAt = Date.now()
    send(async () => {
      try {
        await render()
      } finally {
        tickQueued = false
      }
    })
  }, 1000)

  function stop() {
    ended = true
    clearInterval(timer)
    unsubscribe()
    host.removeEventListener('pagehide', onPageHide)
  }

  function onPageHide(event: PageTransitionEvent) {
    if (!event.persisted) stop()
  }

  const unsubscribe = listenForInput(bridge, action => {
    if (action.kind === 'exit') stop()
    else if (action.kind === 'background') active = false
    else if (action.kind === 'foreground') {
      active = true
      send(render)
    } else send(() => act(action))
  }, task => send(() => timed(task())))
  host.addEventListener('pagehide', onPageHide)
  send(render)
}

void serialized(boot).catch(error => {
  console.error('Market Bell startup failed', error)
  settings.ready('Could not connect to Even App.')
})
