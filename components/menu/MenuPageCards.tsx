'use client'

// components/menu/MenuPageCards.tsx — menu-import-pages-1 (14 December 2026, docs/menu-import-pages-1-report.md).
// THE PAGES OF ONE MENU UPLOAD (Claude Design boards "Adding pages – step by step" and "Menu import – multiple pages", Dominic 14 Dec):
//   • no page yet  → nothing here; the caller shows its usual drop zone and hands what is chosen to `addFiles`;
//   • 1 page       → a small card "Page 1" with ×, a dashed "+ Add page" beside it, and "1 page · add more if your menu has more pages";
//   • 2–3 pages    → "Page 2", "Page 3"; "+ Add page" moves along and is gone at 3; the line reads "{n} pages".
// A PDF counts by its pages (one card per page; × on any of them removes that PDF). Over 3 pages → one line, "Up to 3 pages". Photos are
// shrunk on the way in (lib/menu-pages.ts shrinkMenuImage) so the whole upload stays under Vercel's 4.5 MB request limit; a file that
// would still take it over is refused with the existing "too big" line (errorsOnboarding.file_too_big).
// Used by components/menu/MenuUploadFields.tsx (Manage, the live landing pop-up, Admin's Create demo) and the new landing's pop-up
// (components/public/landing/UploadPopup.tsx).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/demoUpload'
import '@/lib/i18n/catalog/errorsOnboarding'
import { MAX_MENU_PAGES, MENU_UPLOAD_TOTAL_BYTES, isPdf, pagesInFile, shrinkMenuImage } from '@/lib/menu-pages'
import s from './menu-page-cards.module.css'

/** An image, or a .pdf — the upload's accept rule (MENU_UPLOAD_ACCEPT). */
export function isMenuUploadFile(f: File): boolean {
  return (f.type || '').startsWith('image/') || isPdf(f)
}

const pageCache = new WeakMap<File, number>()
const pagesOf = (f: File) => pageCache.get(f) ?? 1
export const totalMenuPages = (files: File[]) => files.reduce((n, f) => n + pagesOf(f), 0)

export type MenuPagesNotice = null | 'maxPages' | 'tooBig'
export interface MenuPagesApi {
  files: File[]
  total: number
  addFiles: (list: File[] | FileList | null | undefined) => Promise<void>
  remove: (f: File) => void
  busy: boolean
  notice: MenuPagesNotice
}

/** The upload's pages, controlled by the caller (`files` / `onFiles`). */
export function useMenuPages(files: File[], onFiles: (files: File[]) => void): MenuPagesApi {
  const latest = useRef(files)
  useEffect(() => { latest.current = files }, [files])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<MenuPagesNotice>(null)

  const addFiles = async (list: File[] | FileList | null | undefined) => {
    const chosen = Array.from(list ?? []).filter(isMenuUploadFile)
    if (!chosen.length) return
    setBusy(true); setNotice(null)
    try {
      let cur = [...latest.current]
      let pages = totalMenuPages(cur)
      let bytes = cur.reduce((n, f) => n + f.size, 0)
      let note: MenuPagesNotice = null
      for (const raw of chosen) {
        if (pages >= MAX_MENU_PAGES) { note = 'maxPages'; break }
        const f = await shrinkMenuImage(raw)
        const n = await pagesInFile(f)
        pageCache.set(f, n)
        if (pages + n > MAX_MENU_PAGES) { note = 'maxPages'; continue }
        if (bytes + f.size > MENU_UPLOAD_TOTAL_BYTES) { note = note ?? 'tooBig'; continue }
        cur = [...cur, f]; pages += n; bytes += f.size
      }
      latest.current = cur
      onFiles(cur)
      setNotice(note)
    } finally { setBusy(false) }
  }
  const remove = (f: File) => { setNotice(null); const next = latest.current.filter(x => x !== f); latest.current = next; onFiles(next) }
  return { files, total: totalMenuPages(files), addFiles, remove, busy, notice }
}

const ACCENT = { app: '#F97316', landing: 'var(--orange)', new: 'var(--hg-orange)' } as const

/** The cards, "+ Add page", the line and the notice. Renders only the notice when there is no page yet. */
export function MenuPageCards({ api, accent = 'app', disabled = false, translate }: {
  api: MenuPagesApi
  accent?: keyof typeof ACCENT
  disabled?: boolean
  /** dev ?pseudo=1 on the new landing: the words passed through its pseudo-localiser */
  translate?: (s: string) => string
}) {
  const t0 = useT('demoUpload')
  const tErr = useT('errorsOnboarding')
  const tr = translate ?? ((x: string) => x)
  const t = (k: Parameters<typeof t0>[0], v?: Record<string, string | number>) => tr(t0(k, v as never))
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)

  // one object URL per photo, released when the photo goes
  const urls = useMemo(() => new Map(api.files.filter(f => !isPdf(f)).map(f => [f, URL.createObjectURL(f)])), [api.files])
  useEffect(() => () => { urls.forEach(u => URL.revokeObjectURL(u)) }, [urls])

  const cards: { file: File; page: number }[] = []
  for (const f of api.files) for (let i = 0; i < pagesOf(f); i++) cards.push({ file: f, page: cards.length + 1 })
  const canAdd = api.total < MAX_MENU_PAGES && !disabled

  const drag = {
    onDragEnter: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); depth.current++; setDragging(true) },
    onDragLeave: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); depth.current--; if (depth.current <= 0) { depth.current = 0; setDragging(false) } },
    onDragOver: (e: DragEvent) => { e.preventDefault(); e.stopPropagation() },
    onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); depth.current = 0; setDragging(false); void api.addFiles(e.dataTransfer.files) },
  }
  const notice = api.notice === 'maxPages' ? t('fields.maxPages')
    : api.notice === 'tooBig' ? tr(tErr('file_too_big', { mb: Math.floor(MENU_UPLOAD_TOTAL_BYTES / 1_000_000) } as never)) : null

  return (
    <div className={s.wrap} style={{ '--mpc-accent': ACCENT[accent] } as CSSProperties} data-menu-pages={api.total}>
      {cards.length > 0 && (
        <>
          <div className={s.row}>
            {cards.map(({ file, page }) => (
              <div key={page} className={s.card} data-menu-page={page}>
                {isPdf(file) ? <span className={s.pdf} aria-hidden="true">PDF</span>
                  // eslint-disable-next-line @next/next/no-img-element -- a local object URL, never optimised
                  : <img className={s.thumb} src={urls.get(file)} alt="" />}
                <span className={s.label}>{t('fields.page', { n: page })}</span>
                {!disabled && (
                  <button type="button" className={s.remove} onClick={() => api.remove(file)} aria-label={t('fields.removePage', { n: page })}>×</button>
                )}
              </div>
            ))}
            {canAdd && (
              <label className={`${s.add} ${dragging ? s.addDragging : ''} ${api.busy ? s.addBusy : ''}`} {...drag} data-menu-add-page="">
                {t('fields.addPage')}
                <input type="file" multiple accept="image/*,.pdf" className={s.input} disabled={api.busy}
                  onChange={e => { void api.addFiles(e.target.files); e.target.value = '' }} />
              </label>
            )}
          </div>
          <p className={s.line} data-menu-pages-line="">{api.total === 1 ? t('fields.onePage') : t('fields.pages', { n: api.total })}</p>
        </>
      )}
      {notice && <p className={s.notice} role="status" data-menu-pages-notice="">{notice}</p>}
    </div>
  )
}
