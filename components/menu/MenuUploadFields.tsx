'use client'

// components/menu/MenuUploadFields.tsx
// THE menu-upload input pair — drag/drop-or-tap file picker + "or paste as text".
//
// EXTRACTED from the Manage import wizard's first step (app/manage/[token]/page.tsx, `importStep ===
// 'upload'`) so the public demo modal and the operator importer are literally the same control. Two
// dropzones WOULD drift — different accept lists, different drag affordances, one of them quietly missing
// a fix the other got.
//
// SCOPE — fields only, deliberately:
//   • no modal chrome    — the two surfaces sit in different shells
//   • no submit/cancel   — Manage uses its local <Btn>; the demo has its own footer
//   • no wizard state    — this step never read any (no importResult / reviewStep / categoryPrep), which
//                          is why the extraction is safe rather than a refactor of the wizard
// It owns the useDragDrop instance, because the drag behaviour IS the thing being shared.

//
// menu-import-pages-1 (14 December 2026): UP TO 3 PAGES. `files` replaces `file`: the first page chosen turns the drop zone into
// the page cards (components/menu/MenuPageCards.tsx — "Page 1" ×, "+ Add page", the page line, "Up to 3 pages"). Paste text stays
// one box. With no page the drop zone is exactly as before (it now takes several files at once).
import { useRef, useState, type DragEvent } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/demoUpload'
import { MenuPageCards, useMenuPages } from '@/components/menu/MenuPageCards'

/** Accept list — one definition, both surfaces. Kept identical to the Manage original. */
export const MENU_UPLOAD_ACCEPT = ['image/*', '.pdf']

/** Accent palette. 'app' = the dashboard/Manage orange (default — Manage must not change). 'landing' =
 *  the landing page's warmer amber (--orange / --orange-line / --orange-wash), used by the public demo
 *  modal so its dropzone matches the CTA that opened it. Class strings are literal on both branches so
 *  Tailwind's JIT keeps them; the landing branch reads the tokens shared onto `.hg-demo-modal`. */
const ACCENT = {
  app: {
    dragging: 'border-orange-400 bg-orange-50',
    idle: 'border-slate-200 hover:border-orange-300 hover:bg-orange-50/30',
    ring: 'focus:ring-orange-400',
  },
  landing: {
    dragging: 'border-[var(--orange)] bg-[var(--orange-wash)]',
    idle: 'border-slate-200 hover:border-[var(--orange-line)] hover:bg-[var(--orange-wash)]/40',
    ring: 'focus:ring-[var(--orange)]',
  },
} as const

export function MenuUploadFields({
  files, onFiles, text, onText, disabled = false, accent = 'app',
}: {
  /** The pages, in order (up to 3 pages — a PDF counts by its pages). */
  files: File[]
  onFiles: (f: File[]) => void
  text: string
  onText: (t: string) => void
  disabled?: boolean
  accent?: keyof typeof ACCENT
}) {
  const a = ACCENT[accent]
  // languages-1: the control's words in the page's language (they were inline English).
  const t = useT('demoUpload')
  const pages = useMenuPages(files, onFiles)
  const [isDragging, setDragging] = useState(false)
  const depth = useRef(0)
  const dragProps = {
    onDragEnter: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); depth.current++; setDragging(true) },
    onDragLeave: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); depth.current--; if (depth.current <= 0) { depth.current = 0; setDragging(false) } },
    onDragOver: (e: DragEvent) => { e.preventDefault(); e.stopPropagation() },
    onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); depth.current = 0; setDragging(false); if (!disabled) void pages.addFiles(e.dataTransfer.files) },
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-bold text-slate-600 mb-1">{t('fields.uploadLabel')}</label>
        {files.length === 0 ? (
          <label
            {...dragProps}
            className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl p-8 cursor-pointer transition-colors ${isDragging ? a.dragging : a.idle}`}
          >
            <span className="text-3xl">{isDragging ? '📂' : pages.busy ? '⏳' : '📷'}</span>
            <span className="text-sm text-slate-700 text-center break-all">
              {isDragging ? t('fields.dropHere') : t('fields.dragOrTap')}
            </span>
            {!isDragging && (
              <span className="text-xs text-slate-500">{t('fields.fileTypes')}</span>
            )}
            <input
              type="file" multiple accept="image/*,.pdf" className="sr-only" disabled={disabled || pages.busy}
              onChange={e => { void pages.addFiles(e.target.files); e.target.value = '' }}
            />
          </label>
        ) : null}
        <div className={files.length ? '' : 'mt-2'}>
          <MenuPageCards api={pages} accent={accent} disabled={disabled} />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-slate-200" />
        <span className="text-xs text-slate-400 font-medium">{t('fields.or')}</span>
        <div className="flex-1 h-px bg-slate-200" />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-600 mb-1">{t('fields.pasteLabel')}</label>
        <textarea
          value={text}
          onChange={e => onText(e.target.value)}
          disabled={disabled}
          placeholder={t('fields.pastePlaceholder')}
          rows={5}
          className={`w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 ${a.ring}`}
        />
      </div>
    </div>
  )
}
