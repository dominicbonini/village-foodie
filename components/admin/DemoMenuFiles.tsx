'use client'

// components/admin/DemoMenuFiles.tsx — menu-import-pages-1 (14 December 2026, docs/menu-import-pages-1-report.md).
// Admin › Trucks, on a demo truck's row: "Menu files" opens the list of that demo's stored menu pages (the private demo-menus bucket,
// lib/demo-menu-files.ts) — every page, each with view and download, through the same 60-second signed links as Admin › Demos.
import { useState } from 'react'
import { nativeAuthHeader } from '@/lib/native/session'

type DemoFile = { path: string; name: string; size: number | null }

export default function DemoMenuFiles({ truckId }: { truckId: string }) {
  const [files, setFiles] = useState<DemoFile[] | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = async () => {
    if (open) { setOpen(false); return }
    setOpen(true); setError(null)
    try {
      const res = await fetch(`/api/admin/demos?files_of=${encodeURIComponent(truckId)}`, { cache: 'no-store', headers: await nativeAuthHeader() })
      const body = await res.json().catch(() => null)
      if (Array.isArray(body?.files)) setFiles(body.files)
      else setError(body?.error ?? 'Could not load the menu files.')
    } catch { setError('Could not reach the server.') }
  }
  const openFile = async (path: string, download: boolean) => {
    const res = await fetch(`/api/admin/demos?file=${encodeURIComponent(path)}${download ? '&download=1' : ''}`, { cache: 'no-store', headers: await nativeAuthHeader() })
    const body = await res.json().catch(() => null)
    if (body?.url) window.open(body.url, '_blank', 'noopener,noreferrer')
    else setError(body?.error ?? 'That file could not be opened.')
  }

  return (
    <span className="block mt-0.5 text-[11px] font-normal" data-demo-menu-files={truckId}>
      <button type="button" onClick={toggle} className="text-slate-500 underline underline-offset-2">{open ? 'Hide menu files' : 'Menu files'}</button>
      {open && (
        <span className="flex flex-col gap-0.5 mt-0.5">
          {error && <span className="text-red-600">{error}</span>}
          {files === null && !error && <span className="text-slate-400">…</span>}
          {files?.length === 0 && <span className="text-slate-400">—</span>}
          {files?.map(f => (
            <span key={f.path} className="whitespace-nowrap">
              <button type="button" onClick={() => openFile(f.path, false)} className="text-orange-700 underline underline-offset-2">{f.name.length > 30 ? `${f.name.slice(0, 28)}…` : f.name}</button>
              <button type="button" onClick={() => openFile(f.path, true)} className="ml-1.5 text-slate-500 underline underline-offset-2">download</button>
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
