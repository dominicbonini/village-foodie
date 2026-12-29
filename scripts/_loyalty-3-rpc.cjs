// scripts/_loyalty-3-rpc.cjs — loyalty-3 (26 December 2026, docs/loyalty-3-report.md). The four functions of migration 20261191, MIRRORED
// statement for statement for the in-memory Supabase of scripts/loyalty-2.cjs and scripts/loyalty-3.cjs (the real functions were proved
// against the live schema by 20261191's own rolled-back self-check, 26 December 2026):
//   loyalty_apply_stamp_3 (email and/or phone key: find by email, else phone, else create; attach the missing key unless another card
//   owns it; two different cards → the email's card, not merged, noted once), loyalty_manual_stamp (±1, ignores one-per-visit, never
//   below 0, never touches a reward), loyalty_use_reward_now, loyalty_card_for_pass_2 (email only).
// add(RPC, T, id, expiryAt, live30) puts them on the harness's RPC table; T gets loyalty_card_keys and loyalty_card_events.
'use strict'

function add(RPC, T, id, expiryAt, live30) {
  T.loyalty_card_keys ??= []
  T.loyalty_card_events ??= []
  const HEX = /^[0-9a-f]{64}$/
  const keyCard = (truck, kind, hash) => { backfill(T); const k = T.loyalty_card_keys.find(x => x.truck_id === truck && x.kind === kind && x.key_hash === hash); return k ? k.card_id : null }
  const addKey = (card, truck, kind, hash) => {
    // on conflict do nothing: unique (truck_id, kind, key_hash) and unique (card_id, kind)
    if (T.loyalty_card_keys.some(x => (x.truck_id === truck && x.kind === kind && x.key_hash === hash) || (x.card_id === card && x.kind === kind))) return
    T.loyalty_card_keys.push({ id: id(), card_id: card, truck_id: truck, kind, key_hash: hash, created_at: new Date().toISOString() })
  }
  const event = (card, truck, kind, actor, rewardId, at) => T.loyalty_card_events.push({ id: id(), card_id: card, truck_id: truck, kind, actor: actor ?? null, reward_id: rewardId ?? null, created_at: at })
  const newReward = (a, cardId, stampId, need, notify) => {
    const rid = id()
    T.loyalty_rewards.push({ id: rid, card_id: cardId, truck_id: a.p_truck_id, earned_at: a.p_now, earned_from_stamp_id: stampId, stamps_used: need,
      expires_at: expiryAt(a.p_now, a.p_expiry), redeemed_at: null, redeemed_order_key: null, voided_at: null, voided_reason: null,
      reward_type: a.p_reward_type, reward_menu_item_id: a.p_reward_item, reward_item_name: a.p_reward_item_name, reward_amount_minor: a.p_reward_amount,
      reward_value_minor: a.p_reward_value, reward_label: a.p_reward_label, claimed_at: null, claim_ref: null, restored_at: null,
      notify_due_at: notify, notified_at: null, notify_attempts: 0, notify_status: null })
    return rid
  }

  RPC.loyalty_apply_stamp_3 = a => {
    if (a.p_stamps_required == null || a.p_stamps_required < 2 || a.p_stamps_required > 20) throw new Error('loyalty_apply_stamp_3: stamps_required must be 2–20')
    if (a.p_email_key == null && a.p_phone_key == null) throw new Error('loyalty_apply_stamp_3: an email or a phone key is required')
    if (a.p_email_key != null && !HEX.test(a.p_email_key)) throw new Error('loyalty_apply_stamp_3: bad email key')
    if (a.p_phone_key != null && !HEX.test(a.p_phone_key)) throw new Error('loyalty_apply_stamp_3: bad phone key')
    if (!a.p_visit_key) throw new Error('loyalty_apply_stamp_3: a visit key is required')
    if (!/^(e:[0-9A-Za-z_-]{1,64}|d:[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(a.p_visit_key)) throw new Error('check loyalty_stamps_visit_key_chk')
    if (!['3m', '6m', '12m', 'none'].includes(a.p_expiry)) throw new Error('loyalty_apply_stamp_3: expiry must be 3m, 6m, 12m or none')
    const none = r => [{ out_result: r, out_card_id: null, out_stamps: null, out_target: null, out_reward_id: null, out_split: false }]
    if (!T.orders.some(o => o.order_key === a.p_order_key && o.truck_id === a.p_truck_id)) return none('wrong_truck')
    if (T.loyalty_stamps.some(s => s.order_key === a.p_order_key)) return none('duplicate')
    const emailCard = a.p_email_key != null ? keyCard(a.p_truck_id, 'email', a.p_email_key) : null
    const phoneCard = a.p_phone_key != null ? keyCard(a.p_truck_id, 'phone', a.p_phone_key) : null
    let cardId = emailCard ?? phoneCard
    if (cardId == null) {
      const ck = a.p_email_key ?? a.p_phone_key
      let card = T.loyalty_cards.find(c => c.truck_id === a.p_truck_id && c.customer_key === ck)
      if (!card) { card = { id: id(), truck_id: a.p_truck_id, customer_key: ck, stamps: 0, lifetime_stamps: 0, target: a.p_stamps_required, created_at: a.p_now, last_stamp_at: null, last_redeemed_at: null }; T.loyalty_cards.push(card) }
      cardId = card.id
    }
    if (a.p_email_key != null && emailCard == null) addKey(cardId, a.p_truck_id, 'email', a.p_email_key)
    if (a.p_phone_key != null && phoneCard == null) addKey(cardId, a.p_truck_id, 'phone', a.p_phone_key)
    let split = false
    if (emailCard != null && phoneCard != null && emailCard !== phoneCard) {
      split = true
      if (!T.loyalty_card_events.some(e => e.card_id === cardId && e.kind === 'phone_on_other_card')) event(cardId, a.p_truck_id, 'phone_on_other_card', null, null, a.p_now)
    }
    const card = T.loyalty_cards.find(c => c.id === cardId)
    if (T.loyalty_stamps.some(s => s.card_id === cardId && s.visit_key === a.p_visit_key && !s.reversed_at))
      return [{ out_result: 'same_visit', out_card_id: cardId, out_stamps: card.stamps, out_target: card.target ?? a.p_stamps_required, out_reward_id: null, out_split: split }]
    const stamp = { id: id(), card_id: cardId, truck_id: a.p_truck_id, order_key: a.p_order_key, stamped_at: a.p_stamped_at, visit_key: a.p_visit_key, reversed_at: null, reversed_reason: null }
    T.loyalty_stamps.push(stamp)
    const need = Math.min(card.target ?? a.p_stamps_required, a.p_stamps_required)
    let stamps = card.stamps + 1, target, rewardId = null
    if (stamps >= need) { rewardId = newReward(a, cardId, stamp.id, need, a.p_notify_due); stamps -= need; target = a.p_stamps_required } else target = card.target ?? a.p_stamps_required
    Object.assign(card, { stamps, lifetime_stamps: card.lifetime_stamps + 1, target, last_stamp_at: [card.last_stamp_at ?? a.p_stamped_at, a.p_stamped_at].sort().pop() })
    return [{ out_result: 'stamped', out_card_id: cardId, out_stamps: stamps, out_target: target, out_reward_id: rewardId, out_split: split }]
  }

  RPC.loyalty_manual_stamp = a => {
    if (![1, -1].includes(a.p_delta)) throw new Error('loyalty_manual_stamp: delta must be 1 or -1')
    if (a.p_stamps_required == null || a.p_stamps_required < 2 || a.p_stamps_required > 20) throw new Error('loyalty_manual_stamp: stamps_required must be 2–20')
    if (!['3m', '6m', '12m', 'none'].includes(a.p_expiry)) throw new Error('loyalty_manual_stamp: bad expiry')
    const card = T.loyalty_cards.find(c => c.id === a.p_card_id && c.truck_id === a.p_truck_id)
    if (!card) return [{ out_result: 'not_found', out_stamps: null, out_target: null, out_reward_id: null }]
    const need = Math.min(card.target ?? a.p_stamps_required, a.p_stamps_required)
    if (a.p_delta === -1) {
      if (card.stamps <= 0) return [{ out_result: 'at_zero', out_stamps: card.stamps, out_target: need, out_reward_id: null }]
      const was = card.stamps
      Object.assign(card, { stamps: card.stamps - 1, lifetime_stamps: Math.max(card.lifetime_stamps - 1, 0) })
      event(card.id, a.p_truck_id, 'stamp_removed', a.p_actor, null, a.p_now)
      return [{ out_result: 'removed', out_stamps: was - 1, out_target: need, out_reward_id: null }]
    }
    let stamps = card.stamps + 1, target, rewardId = null
    if (stamps >= need) {
      if (a.p_reward_type == null || a.p_reward_label == null) return [{ out_result: 'no_reward', out_stamps: stamps - 1, out_target: need, out_reward_id: null }]
      rewardId = newReward(a, card.id, null, need, null); stamps -= need; target = a.p_stamps_required
    } else target = card.target ?? a.p_stamps_required
    Object.assign(card, { stamps, lifetime_stamps: card.lifetime_stamps + 1, target, last_stamp_at: [card.last_stamp_at ?? a.p_now, a.p_now].sort().pop() })
    event(card.id, a.p_truck_id, 'stamp_added', a.p_actor, rewardId, a.p_now)
    return [{ out_result: 'added', out_stamps: stamps, out_target: Math.min(target, a.p_stamps_required), out_reward_id: rewardId }]
  }

  RPC.loyalty_use_reward_now = a => {
    const r = T.loyalty_rewards.find(x => x.id === a.p_reward_id && x.truck_id === a.p_truck_id)
    if (!r) return 'not_found'
    if (r.redeemed_at) return 'already_redeemed'
    if (r.voided_at) return 'voided'
    if (r.expires_at && Date.parse(r.expires_at) <= Date.parse(a.p_now)) return 'expired'
    if (r.claimed_at && Date.parse(r.claimed_at) > Date.parse(a.p_now) - 30 * 60_000) return 'claimed_elsewhere'
    Object.assign(r, { redeemed_at: a.p_now, claimed_at: null, claim_ref: null })
    const card = T.loyalty_cards.find(c => c.id === r.card_id); if (card) card.last_redeemed_at = [card.last_redeemed_at ?? a.p_now, a.p_now].sort().pop()
    event(r.card_id, a.p_truck_id, 'reward_used', a.p_actor, r.id, a.p_now)
    return 'used'
  }

  RPC.loyalty_card_for_pass_2 = a => {
    if (!HEX.test(a.p_email_key || '')) throw new Error('loyalty_card_for_pass_2: bad key')
    const have = keyCard(a.p_truck_id, 'email', a.p_email_key)
    if (have) return have
    let card = T.loyalty_cards.find(c => c.truck_id === a.p_truck_id && c.customer_key === a.p_email_key)
    if (!card) { card = { id: id(), truck_id: a.p_truck_id, customer_key: a.p_email_key, stamps: 0, lifetime_stamps: 0, target: null, created_at: new Date().toISOString(), last_stamp_at: null, last_redeemed_at: null }; T.loyalty_cards.push(card) }
    addKey(card.id, a.p_truck_id, 'email', a.p_email_key)
    return card.id
  }
  // loyalty-rewards-1 (29 December 2026, docs/loyalty-rewards-1-report.md): migration 20261195's two wrappers — the same call, then the
  // earned reward copies the free item's scope (categories, items, cap).
  const scope = (rid, a) => {
    if (!rid) return
    const r = T.loyalty_rewards.find(x => x.id === rid)
    if (r) Object.assign(r, { reward_category_ids: a.p_reward_categories ?? null, reward_item_ids: a.p_reward_items ?? null, reward_cap_minor: a.p_reward_cap ?? null })
  }
  RPC.loyalty_apply_stamp_4 = a => { const out = RPC.loyalty_apply_stamp_3(a); scope(out[0] && out[0].out_reward_id, a); return out }
  RPC.loyalty_manual_stamp_2 = a => { const out = RPC.loyalty_manual_stamp(a); scope(out[0] && out[0].out_reward_id, a); return out }
  // loyalty-rewards-2 (docs/loyalty-rewards-2-report.md): migration 20261196's two — a free item with no price passed in takes the
  // settings row's reward_last_value_minor, else the cap; then _4 / _2.
  const lastValue = a => {
    if (a.p_reward_type !== 'free_item' || (a.p_reward_value !== null && a.p_reward_value !== undefined)) return a
    const s = (T.truck_loyalty_settings || []).find(x => x.truck_id === a.p_truck_id)
    const v = s && typeof s.reward_last_value_minor === 'number' ? s.reward_last_value_minor : (a.p_reward_cap ?? null)
    return { ...a, p_reward_value: v }
  }
  RPC.loyalty_apply_stamp_5 = a => RPC.loyalty_apply_stamp_4(lastValue(a))
  RPC.loyalty_manual_stamp_3 = a => RPC.loyalty_manual_stamp_2(lastValue(a))
  void live30
  return RPC
}

/** 20261191's backfill, for harnesses that seed cards straight into loyalty_cards: every card with no key gets its customer_key as an
 *  email key (on conflict do nothing). Called before each read of loyalty_card_keys and by the mirrors. */
function backfill(T) {
  T.loyalty_card_keys ??= []
  for (const c of T.loyalty_cards || []) {
    if (T.loyalty_card_keys.some(k => k.card_id === c.id)) continue
    if (T.loyalty_card_keys.some(k => k.truck_id === c.truck_id && k.kind === 'email' && k.key_hash === c.customer_key)) continue
    T.loyalty_card_keys.push({ id: `bf-${c.id}`, card_id: c.id, truck_id: c.truck_id, kind: 'email', key_hash: c.customer_key, created_at: c.created_at ?? null })
  }
}

/** on delete cascade from loyalty_cards (retention, card deletion). */
function cascade(T, goneCardIds) {
  const gone = new Set(goneCardIds)
  if (T.loyalty_card_keys) T.loyalty_card_keys = T.loyalty_card_keys.filter(k => !gone.has(k.card_id))
  if (T.loyalty_card_events) T.loyalty_card_events = T.loyalty_card_events.filter(e => !gone.has(e.card_id))
}

module.exports = { add, cascade, backfill }
