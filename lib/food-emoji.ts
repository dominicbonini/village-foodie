// lib/food-emoji.ts — the emoji a truck can pick for its menu (Manage › Settings › the emoji picker), by category. stamps-colour-1
// (29 December 2026, docs/stamps-colour-1-report.md): moved here from app/(app)/manage/[token]/page.tsx so the loyalty stamps' bundled
// colour emoji set (public/loyalty-emoji/, built by scripts/fetch-stamp-emoji.cjs) is made from the SAME list — every emoji the picker
// offers, plus the cuisine emoji (lib/cuisines.ts) and the star, heart and flame.
// ⚠️ The headings' words are by POSITION (EMOJI_CATEGORY_KEYS in the Manage page), never by `label`.
export const FOOD_EMOJI_CATEGORIES = [
  {
    label: 'Street food & fast food',
    emojis: ['🍕', '🍔', '🌮', '🌯', '🥙', '🌭', '🥪', '🍟', '🧆', '🫔', '🥡'],
  },
  {
    label: 'Meat & protein',
    emojis: ['🥩', '🍖', '🍗', '🥓', '🍳', '🥚', '🧀'],
  },
  {
    label: 'Fish & seafood',
    emojis: ['🐟', '🦐', '🦞', '🦀', '🦑', '🦪', '🍤'],
  },
  {
    label: 'World cuisine',
    emojis: ['🍜', '🍝', '🍛', '🍲', '🥘', '🫕', '🍱', '🍣', '🥟', '🍙', '🍚', '🍥', '🥮', '🍢', '🍡'],
  },
  {
    label: 'Bread & breakfast',
    emojis: ['🍞', '🥐', '🥖', '🫓', '🥨', '🥯', '🧇', '🥞', '🧈'],
  },
  {
    label: 'Sweet & dessert',
    emojis: ['🍰', '🎂', '🧁', '🍩', '🍪', '🍫', '🍬', '🍭', '🍮', '🍦', '🍨', '🍧', '🥧', '🍿'],
  },
  {
    label: 'Fruit & veg',
    emojis: ['🥗', '🌽', '🥦', '🥕', '🍅', '🫛', '🥬', '🥔', '🍠', '🧄', '🧅', '🍄', '🫒', '🥑', '🌶️', '🥜'],
  },
  {
    label: 'Drinks',
    emojis: ['☕', '🍵', '🫖', '🧃', '🥤', '🧋', '🥛', '🍺', '🥂', '🍷', '🥃', '🍹', '🧉', '🍾'],
  },
  {
    label: 'Utensils & dining',
    emojis: ['🍽️', '🍴', '🥢', '🥄', '🔪', '🫙', '🧂'],
  },
  {
    label: 'Truck & vibe',
    emojis: ['🚚', '🔥', '⭐', '✨', '🏆', '👨‍🍳', '🧑‍🍳', '🎪'],
  },
]
