'use client'
// components/loyalty/OrderStampCard.tsx — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): the stamp card on the customer's order
// confirmation. Shown only when the server sent one (loyalty on, the truck's plan has it, the order has an email — lib/loyalty/view.ts).
// Pure: its data comes from /api/orders/<key> (`loyalty`), its words from the `order` namespace.
import { StampCard, type StampLook } from './StampCard'
import { progressKind } from '@/lib/loyalty/words'
import { formatMinorOrBare, type MoneyFormat } from '@/lib/money-format'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/order'
import { useSyncExternalStore } from 'react'

const noSubscribe = () => () => {}

export interface OrderLoyaltyView {
  truckName: string
  colour: string
  stamp: StampLook
  card: { stamps: number; target: number; left: number; alreadyThisVisit: boolean; stampedThisOrder: boolean; ready: { label: string; expiresAt: string | null } | null }
  reward: { type: 'free_item' | 'amount_off'; label: string; dish: string | null; amountMinor: number | null }
  /** loyalty-2 stage 2: the "Add to … Wallet" links (null = that platform isn't set up, or Google isn't offered in the truck's country). */
  wallet?: { apple: string | null; google: string | null }
}

/** Which Wallet buttons a device sees: an iPhone / iPad only Apple's, an Android phone only Google's, a laptop both. */
export function walletButtonsFor(ua: string, wallet: { apple: string | null; google: string | null } | undefined): { apple: string | null; google: string | null } {
  if (!wallet) return { apple: null, google: null }
  const ios = /iPhone|iPad|iPod/i.test(ua), android = /Android/i.test(ua)
  return { apple: android ? null : wallet.apple, google: ios ? null : wallet.google }
}

/** Apple's and Google's official badges (public/wallet/ — see docs/loyalty-2-report.md for their source). */
export const APPLE_BADGE = '/wallet/add-to-apple-wallet.svg'
export const GOOGLE_BADGE = '/wallet/add-to-google-wallet.svg'

export function OrderStampCard({ loyalty, money }: { loyalty: OrderLoyaltyView; money: MoneyFormat | null | undefined }) {
  const t = useT('order')
  const { card, reward } = loyalty
  // the device decides which badges show — read after mount (the server render has no user agent), so nothing flickers in or out twice
  const ua = useSyncExternalStore(noSubscribe, () => (typeof navigator !== 'undefined' ? navigator.userAgent : ''), () => null)
  const buttons = ua === null ? { apple: null, google: null } : walletButtonsFor(ua, loyalty.wallet)
  const amountText = reward.amountMinor ? formatMinorOrBare(reward.amountMinor, money, 'loyalty card') : null
  const kind = progressKind({ type: reward.type, label: reward.label, dish: reward.dish, amountText })
  const progress = kind === 'free' ? t('loyalty.progressFree', { n: card.stamps, left: card.left, dish: reward.dish ?? '' })
    : kind === 'money' ? t('loyalty.progressMoney', { n: card.stamps, left: card.left, amount: amountText ?? '' })
    : t('loyalty.progressOther', { n: card.stamps, left: card.left, reward: reward.label })
  return (
    <div className="mb-4 text-left space-y-2" data-order-loyalty="">
      {/* loyalty-3 (the loyalty-2 review): with a reward ready, "Your reward is ready: {reward}" comes FIRST, then "Next reward: {n} stamps
          to go" — never "0 stamps · …". */}
      <StampCard colour={loyalty.colour} title={t('loyalty.cardTitle', { truck: loyalty.truckName })} look={loyalty.stamp}
        target={card.target} filled={card.stamps} earnedLabel={t('loyalty.stampAlt')} emptyLabel={t('loyalty.stampEmptyAlt')}
        top={card.ready
          ? <p className="text-sm font-bold bg-white/15 rounded-lg px-3 py-2" data-loyalty-ready="">{t('loyalty.ready', { reward: card.ready.label })}</p>
          : <p className="text-sm" data-loyalty-earn="">{card.alreadyThisVisit || card.stampedThisOrder ? t('loyalty.alreadyEarned') : t('loyalty.willEarn')}</p>}>
        {card.ready
          ? <p className="text-sm font-semibold" data-loyalty-progress="">{t('loyalty.nextReward', { n: card.left })}</p>
          : <p className="text-sm font-semibold" data-loyalty-progress="">{progress}</p>}
        {card.ready && <p className="text-sm" data-loyalty-earn="">{card.alreadyThisVisit || card.stampedThisOrder ? t('loyalty.alreadyEarned') : t('loyalty.willEarn')}</p>}
        <p className="text-xs opacity-80">{t('loyalty.perVisit')}</p>
      </StampCard>
      <p className="text-xs text-slate-500" data-loyalty-linked="">{t('loyalty.linked')}</p>
      {(buttons.apple || buttons.google) && (
        <div className="flex flex-wrap items-center gap-3 pt-1" data-loyalty-wallet="">
          {/* eslint-disable-next-line @next/next/no-img-element -- the platforms' own badge artwork, used as given */}
          {buttons.apple && <a href={buttons.apple} data-wallet="apple" rel="nofollow"><img src={APPLE_BADGE} alt={t('loyalty.addApple')} height={48} style={{ height: 48, width: 'auto' }} /></a>}
          {/* eslint-disable-next-line @next/next/no-img-element -- the platforms' own badge artwork, used as given */}
          {buttons.google && <a href={buttons.google} data-wallet="google" rel="nofollow"><img src={GOOGLE_BADGE} alt={t('loyalty.addGoogle')} height={48} style={{ height: 48, width: 'auto' }} /></a>}
        </div>
      )}
    </div>
  )
}
