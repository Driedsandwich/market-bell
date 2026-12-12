import assert from 'node:assert/strict'
import test from 'node:test'
import { OsEventTypeList as Event } from '@evenrealities/even_hub_sdk'
import { listenForInput } from '../src/input.ts'

function fakeInput() {
  const actions = []
  const calls = []
  const pending = []
  let emit
  const bridge = {
    onEvenHubEvent(listener) {
      emit = listener
      return () => { emit = undefined }
    },
    async shutDownPageContainer(mode) {
      calls.push(mode)
      return true
    },
  }
  const stop = listenForInput(bridge, action => actions.push(action), task => pending.push(task()))
  return { actions, calls, pending, emit: event => emit(event), stop }
}

test('three DOUBLE_CLICK envelopes each request shutdown confirmation before tap handling', async t => {
  const input = fakeInput()
  const log = t.mock.method(console, 'log')
  input.emit({ sysEvent: { eventType: Event.DOUBLE_CLICK_EVENT }, textEvent: {} })
  input.emit({ sysEvent: {}, textEvent: { eventType: Event.DOUBLE_CLICK_EVENT } })
  input.emit({ sysEvent: { eventType: Event.CLICK_EVENT }, listEvent: { eventType: Event.DOUBLE_CLICK_EVENT } })
  await Promise.all(input.pending)
  assert.deepEqual(input.calls, [1, 1, 1])
  assert.deepEqual(log.mock.calls.map(call => call.arguments), [['exit-confirm'], ['exit-confirm'], ['exit-confirm']])
  assert.deepEqual(input.actions, [])
  t.diagnostic(`shutDownPageContainer(1) calls: ${input.calls.length}`)
  input.stop()
})

test('explicit and omitted zero are taps, and missing envelopes have no gesture', () => {
  const input = fakeInput()
  input.emit({})
  input.emit({ sysEvent: { eventType: Event.CLICK_EVENT } })
  input.emit({ textEvent: {} })
  input.emit({ listEvent: {} })
  assert.deepEqual(input.actions.map(action => action.kind), ['tap', 'tap', 'tap'])
  assert.deepEqual(input.calls, [])
  input.stop()
})

test('scroll and lifecycle events route to the app', () => {
  const input = fakeInput()
  input.emit({ textEvent: { eventType: Event.SCROLL_TOP_EVENT } })
  input.emit({ textEvent: { eventType: Event.SCROLL_BOTTOM_EVENT } })
  input.emit({ sysEvent: { eventType: Event.FOREGROUND_EXIT_EVENT } })
  input.emit({ sysEvent: { eventType: Event.FOREGROUND_ENTER_EVENT } })
  input.emit({ sysEvent: { eventType: Event.SYSTEM_EXIT_EVENT } })
  assert.deepEqual(input.actions, [
    { kind: 'scroll', step: 1 }, { kind: 'scroll', step: -1 },
    { kind: 'background' }, { kind: 'foreground' }, { kind: 'exit' },
  ])
  input.stop()
})
