'use client'
// components/manage/GoogleReviewsCard.tsx — reviews-1 (25 December 2026, docs/reviews-1-report.md): Manage › Settings › Order settings ›
// "Ask for Google reviews". Every plan. The truck switches it on; nothing is asked of customers and the email's words are ours.
//   • the switch — can't be switched on without a valid Google review link (greyed, with one line saying why);
//   • "Your Google review link" — PASTE a link (checked here with the same rule the server saves with, lib/reviews/link.ts) OR
//     "Find my business": a Google Places search on the server (the key never reaches the browser, which sees only names and addresses); the
//     truck taps its business and confirms it; the link is then built from the place ID;
//   • "Send the email" — 1 hour / 2 hours / 4 hours / next morning;
//   • the 60-day line.
// Saved through /api/manage: get_review_settings, update_review_settings, find_google_business (app/api/manage/route.ts).
// ⚠️ No mockup was on disk when this was built (reviews-1 report §flags): layout follows the Delivery and Order settings cards.
import { useEffect, useState } from 'react'
import { Card, Toggle } from './primitives'
import { SUBCARD_HEADING } from '@/lib/ui-tokens'
import { checkGoogleReviewUrl } from '@/lib/reviews/link'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageSettings'

type Timing = '1h' | '2h' | '4h' | 'next_morning'
const TIMINGS: Timing[] = ['1h', '2h', '4h', 'next_morning']
type Place = { placeId: string; name: string; address: string }
type Settings = { enabled: boolean; url: string | null; place: Place | null; timing: Timing }

export function GoogleReviewsCard({ truckName, api, showToast }: {
  truckName: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
  api: (action: string, extra?: Record<string, unknown>) => Promise<any>
  showToast: (msg: string, kind?: 'success' | 'error') => void
}) {
  const t = useT('manageSettings')
  const [s, setS] = useState<Settings | null>(null)
  const [findOk, setFindOk] = useState(false)
  const [editing, setEditing] = useState(false)
  const [paste, setPaste] = useState('')
  const [pasteBad, setPasteBad] = useState(false)
  const [busy, setBusy] = useState(false)
  // Find my business: closed → the search box → the results → the one tapped, to confirm.
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState(truckName)
  const [results, setResults] = useState<Place[] | null>(null)
  const [findMsg, setFindMsg] = useState<'none' | 'failed' | 'busy' | null>(null)
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState<Place | null>(null)

  useEffect(() => {
    let live = true
    api('get_review_settings').then(r => {
      if (!live || !r?.settings) return
      setS(r.settings as Settings); setFindOk(r.findAvailable === true)
      if (!r.settings.url) setEditing(true)
    }).catch(() => {})
    return () => { live = false }
  }, [api])

  const save = async (data: Record<string, unknown>): Promise<boolean> => {
    setBusy(true)
    try {
      const r = await api('update_review_settings', data)
      if (r?.settings) setS(r.settings as Settings)
      return true
    } catch (e) {
      showToast((e instanceof Error && e.message) || t('reviews.saveFailed'), 'error')
      return false
    } finally { setBusy(false) }
  }

  const linkOk = !!s?.url && checkGoogleReviewUrl(s.url).ok
  const closeFind = () => { setFinding(false); setResults(null); setPicked(null); setFindMsg(null) }

  const savePaste = async () => {
    const c = checkGoogleReviewUrl(paste)
    if (!c.ok) { setPasteBad(true); return }
    if (await save({ link: c.url })) { setPaste(''); setPasteBad(false); setEditing(false); closeFind(); showToast(t('reviews.linkSaved'), 'success') }
  }
  const search = async () => {
    if (query.trim().length < 2) return
    setSearching(true); setFindMsg(null); setResults(null); setPicked(null)
    try {
      const r = await api('find_google_business', { query })
      const list = (r?.results ?? []) as Place[]
      setResults(list)
      if (r?.state !== 'ok') setFindMsg('failed')
      else if (!list.length) setFindMsg('none')
    } catch (e) {
      const status = (e as { data?: { code?: string } }).data?.code
      setFindMsg(status === 'domain_too_many_checks' ? 'busy' : 'failed')
    } finally { setSearching(false) }
  }
  const confirmPlace = async () => {
    if (!picked) return
    if (await save({ place: picked })) { setEditing(false); closeFind(); showToast(t('reviews.linkSaved'), 'success') }
  }

  if (!s) return <Card className="p-4"><p className={SUBCARD_HEADING}>{t('reviews.title')}</p><p className="text-xs text-slate-400 mt-1">{t('reviews.loading')}</p></Card>

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-start justify-between gap-3" data-reviews-card="">
        <div className="min-w-0">
          <p className={SUBCARD_HEADING}>{t('reviews.title')}</p>
          <p className="text-xs text-slate-500 mt-0.5">{t('reviews.help')}</p>
        </div>
        <div className="shrink-0" data-reviews-switch="">
          <Toggle on={s.enabled} disabled={busy || (!s.enabled && !linkOk)} ariaLabel={t('reviews.title')}
            onToggle={() => { void save({ enabled: !s.enabled }) }} />
        </div>
      </div>
      {!linkOk && <p className="text-xs text-amber-700" data-reviews-need-link="">{t('reviews.needLink')}</p>}

      {/* Your Google review link */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3">
        <p className="text-sm font-semibold text-slate-800">{t('reviews.linkTitle')}</p>

        {linkOk && !editing && (
          <div className="flex items-start justify-between gap-3" data-reviews-current="">
            <div className="min-w-0">
              {s.place ? (
                <>
                  <p className="text-sm font-semibold text-slate-900 truncate">{s.place.name}</p>
                  {s.place.address && <p className="text-xs text-slate-500 truncate">{s.place.address}</p>}
                </>
              ) : (
                <p className="text-xs text-slate-600 break-all">{s.url}</p>
              )}
              <a href={s.url ?? '#'} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-orange-600 underline mt-1 inline-block">{t('reviews.open')}</a>
            </div>
            <button type="button" onClick={() => { setEditing(true); setPaste('') }} className="shrink-0 text-sm font-semibold px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">{t('reviews.change')}</button>
          </div>
        )}

        {(editing || !linkOk) && !finding && (
          <div className="space-y-2" data-reviews-paste="">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={paste}
                onChange={e => { setPaste(e.target.value); setPasteBad(false) }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void savePaste() } }}
                placeholder={t('reviews.linkPlaceholder')}
                inputMode="url" autoComplete="off" spellCheck={false}
                aria-invalid={pasteBad}
                className={`flex-1 min-w-0 border rounded-xl px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 ${pasteBad ? 'border-red-400 bg-red-50' : 'border-slate-200'}`}
                data-reviews-input=""
              />
              <button type="button" disabled={busy || !paste.trim()} onClick={() => { void savePaste() }}
                className="text-sm font-semibold px-4 py-2 rounded-xl bg-slate-800 text-white disabled:opacity-50">{t('reviews.linkSave')}</button>
            </div>
            {pasteBad && <p className="text-xs text-red-600" data-reviews-invalid="">{t('reviews.linkInvalid')}</p>}
            {findOk && (
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">{t('reviews.or')}</span>
                <button type="button" onClick={() => { setFinding(true); setQuery(q => q || truckName) }}
                  className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700" data-reviews-find="">{t('reviews.find')}</button>
              </div>
            )}
            {editing && linkOk && (
              <button type="button" onClick={() => { setEditing(false); setPasteBad(false) }} className="text-xs font-semibold text-slate-500 underline">{t('reviews.cancel')}</button>
            )}
          </div>
        )}

        {finding && (
          <div className="space-y-2" data-reviews-finder="">
            {!picked && (
              <>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void search() } }}
                    placeholder={t('reviews.findPlaceholder')}
                    className="flex-1 min-w-0 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                    data-reviews-query=""
                  />
                  <button type="button" disabled={searching || query.trim().length < 2} onClick={() => { void search() }}
                    className="text-sm font-semibold px-4 py-2 rounded-xl bg-slate-800 text-white disabled:opacity-50">{searching ? t('reviews.findSearching') : t('reviews.findSearch')}</button>
                </div>
                {results && results.length > 0 && (
                  <>
                    <p className="text-xs text-slate-500">{t('reviews.findPick')}</p>
                    <ul className="space-y-1.5" data-reviews-results="">
                      {results.map(p => (
                        <li key={p.placeId}>
                          <button type="button" onClick={() => setPicked(p)}
                            className="w-full text-left bg-white border border-slate-200 rounded-xl px-3 py-2 hover:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-400">
                            <span className="block text-sm font-semibold text-slate-900">{p.name}</span>
                            {p.address && <span className="block text-xs text-slate-500">{p.address}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {findMsg && <p className="text-xs text-slate-600" data-reviews-find-msg={findMsg}>{t(findMsg === 'none' ? 'reviews.findNone' : findMsg === 'busy' ? 'reviews.findBusy' : 'reviews.findFailed')}</p>}
              </>
            )}
            {picked && (
              <div className="bg-white border border-orange-300 rounded-xl p-3 space-y-2" data-reviews-confirm="">
                <p className="text-xs font-semibold text-slate-500">{t('reviews.confirmTitle')}</p>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{picked.name}</p>
                  {picked.address && <p className="text-xs text-slate-500">{picked.address}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => { void confirmPlace() }}
                    className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-slate-800 text-white disabled:opacity-50">{t('reviews.confirmYes')}</button>
                  <button type="button" onClick={() => setPicked(null)}
                    className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">{t('reviews.confirmNo')}</button>
                </div>
              </div>
            )}
            <button type="button" onClick={closeFind} className="text-xs font-semibold text-slate-500 underline">{t('reviews.findClose')}</button>
          </div>
        )}
      </div>

      {/* Send the email */}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-800" id="reviews-timing-label">{t('reviews.timingTitle')}</p>
        <div role="radiogroup" aria-labelledby="reviews-timing-label" className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-reviews-timing="">
          {TIMINGS.map(k => {
            const on = s.timing === k
            return (
              <button key={k} type="button" role="radio" aria-checked={on} disabled={busy}
                onClick={() => { if (!on) void save({ timing: k }) }}
                className={`text-sm font-semibold px-3 py-2 rounded-xl border ${on ? 'bg-orange-50 border-orange-400 text-orange-700' : 'bg-white border-slate-200 text-slate-700'}`}
                data-timing={k}>{t(`reviews.timing.${k}`)}</button>
            )
          })}
        </div>
        <p className="text-xs text-slate-500">{t('reviews.timingHelp')}</p>
      </div>

      <p className="text-xs text-slate-500" data-reviews-limits="">{t('reviews.limits')}</p>
    </Card>
  )
}
