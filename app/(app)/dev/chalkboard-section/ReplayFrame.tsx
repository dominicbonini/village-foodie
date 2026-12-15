'use client'

// app/(app)/dev/chalkboard-section/ReplayFrame.tsx — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md)
// DEV ONLY. The previews' "Replay (dev only)" button: it remounts the server-rendered section passed in as children (a new key), so the
// section's island starts again from the server HTML and the animation plays again. Used by /dev/chalkboard-section and /dev/what-it-does.
import { Fragment, useState, type ReactNode } from 'react'

export function ReplayFrame({ children }: { children: ReactNode }) {
  const [run, setRun] = useState(0)
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'center', padding: '16px' }}>
        <button type="button" data-dev-replay onClick={() => setRun(n => n + 1)}
          style={{ font: '600 14px/1 system-ui, sans-serif', padding: '10px 16px', borderRadius: 8, border: '1px solid #0F2440', background: '#FFFFFF', color: '#0F2440', cursor: 'pointer' }}>
          Replay (dev only)
        </button>
      </div>
      <Fragment key={run}>{children}</Fragment>
    </>
  )
}
