// The 0.0.16 package lacks the helpers in the background-state guide.
// Implement their registration contract using the host hooks documented there.
type State = Record<string, unknown>
export type SnapshotHost = {
  __getStateSnapshot?: () => string
  __restoreState?: (snapshot: string | State) => void
}

export function backgroundState(host: SnapshotHost) {
  const exporters = new Map<string, () => State>()
  const restorers = new Map<string, (saved: State) => void>()

  host.__getStateSnapshot = () => JSON.stringify(
    Object.fromEntries(Array.from(exporters, ([key, read]) => [key, read()])),
  )
  host.__restoreState = (snapshot) => {
    let decoded: State
    try {
      decoded = typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot
    } catch {
      return
    }
    if (!decoded || typeof decoded !== 'object') return
    for (const [key, restore] of restorers) {
      const saved = decoded[key]
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) restore(saved as State)
    }
  }

  return {
    setBackgroundState: (key: string, read: () => State) => { exporters.set(key, read) },
    onBackgroundRestore: (key: string, restore: (saved: State) => void) => { restorers.set(key, restore) },
  }
}
