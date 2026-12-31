// The live connection behind the bell and the Downloads list: once it is fully
// down it gets one new attempt per prompt (network back, tab back, export,
// Downloads opened), never a timed retry.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hub = vi.hoisted(() => ({ state: 'Disconnected', start: vi.fn(), stop: vi.fn(), on: vi.fn(), onreconnected: vi.fn() }))
vi.mock('@microsoft/signalr', () => ({
  HubConnectionState: { Disconnected: 'Disconnected', Connected: 'Connected', Reconnecting: 'Reconnecting' },
  HubConnectionBuilder: class {
    withUrl() { return this }
    withAutomaticReconnect() { return this }
    build() { return hub }
  },
}))

import { connectNotificationsHub, disconnectNotificationsHub, onHubReconnected, reviveNotificationsHub } from '@/lib/notificationsHub'

const flush = () => new Promise(r => setTimeout(r, 0))
const healed = vi.fn()
let off = () => {}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  hub.state = 'Disconnected'
  hub.start.mockReset().mockImplementation(async () => { hub.state = 'Connected' })
  hub.stop.mockReset().mockImplementation(async () => { hub.state = 'Disconnected' })
  healed.mockReset()
  off = onHubReconnected(healed)
})
afterEach(() => { off(); disconnectNotificationsHub(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('reviving the notifications hub', () => {
  it('reconnects after a failed first connect and reloads what was missed', async () => {
    hub.start.mockRejectedValueOnce(new Error('down'))
    connectNotificationsHub()
    await flush()
    window.dispatchEvent(new Event('online'))
    await flush()
    expect(hub.start).toHaveBeenCalledTimes(2)
    expect(healed).toHaveBeenCalledTimes(1)
  })

  it('reconnects when the tab is shown again after the connection gave up', async () => {
    connectNotificationsHub()
    await flush()
    hub.state = 'Disconnected'
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(hub.start).toHaveBeenCalledTimes(2)
    expect(healed).toHaveBeenCalledTimes(1)
  })

  it('leaves a connection that is up, or already reconnecting, alone', async () => {
    connectNotificationsHub()
    await flush()
    reviveNotificationsHub()
    hub.state = 'Reconnecting'
    reviveNotificationsHub()
    await flush()
    expect(hub.start).toHaveBeenCalledTimes(1)
    expect(healed).not.toHaveBeenCalled()
  })

  it('tries once per prompt, with no timed retry after a failure', async () => {
    vi.useFakeTimers()
    hub.start.mockRejectedValue(new Error('down'))
    connectNotificationsHub()
    reviveNotificationsHub()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(hub.start).toHaveBeenCalledTimes(2)
    expect(healed).not.toHaveBeenCalled()
  })

  it('does nothing after logout', async () => {
    connectNotificationsHub()
    await flush()
    disconnectNotificationsHub()
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    reviveNotificationsHub()
    await flush()
    expect(hub.start).toHaveBeenCalledTimes(1)
  })
})
