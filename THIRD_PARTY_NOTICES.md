# Third-party notices

Material from other projects that HatchGrab bundles and serves as part of the app.

## Noto Color Emoji — the loyalty stamps' pictures

- **What:** 109 colour emoji SVGs, in `public/loyalty-emoji/`. These are every emoji a truck can pick for its menu (`lib/food-emoji.ts`), every cuisine's emoji (`lib/cuisines.ts`), and the star, heart and flame. They are drawn on the loyalty stamp cards and in the Apple Wallet strip, so a stamp looks the same on every phone.
- **Source:** https://github.com/googlefonts/noto-emoji, folder `2D/svg`, fetched on 29 December 2026 by `scripts/fetch-stamp-emoji.cjs`. The files are unchanged.
- **Copyright:** © 2013 Google LLC.
- **Licence:** the repository's `LICENSE` is the SIL Open Font License 1.1, copied in full to `public/loyalty-emoji/LICENSE.txt`. The repository's README also says that "Tools and most image resources are under the Apache license, version 2.0". Both licences allow these files to be bundled and redistributed, with this notice and the licence text kept alongside them.
- **Added by:** stamps-colour-1 (docs/stamps-colour-1-report.md).
