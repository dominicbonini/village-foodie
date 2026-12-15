# till-law-1 — the till plan checked against the French texts

*24 November 2026 · branch `france-vat-1` · **read-only**. This report is the only file written: no code, database row or
other doc was changed, the harness sweep was not run (till-pack-1 is building in this folder), and no `.env` file was opened.
Not legal advice. Where a point comes from a commentator or a vendor and not from the text, it says so.*

**What was checked:** the design in [till-pack-0-report.md](till-pack-0-report.md) (§1–§6, §10) and the manual's §83.9,
against the official texts below.

## 0 · Prompt check and sources

- **Garbled spans:** none. **Conflicting instructions:** none.
- **One premise to correct:** CGI art. 286 was last amended by **loi n° 2026-534 of 25 June 2026, art. 87**, not by the 2026
  finance law. The finance law (n° 2026-103, art. 125) amended **art. 1770 duodecies** and brought back the editor's
  attestation. Both changes are covered below.

**Sources:**

| Source | Status | URL |
|---|---|---|
| **BOI-TVA-DECLA-30-10-30**, version of **25/03/2026** (the version in force) | Read in full (§ numbers below are its paragraphs) | <https://bofip.impots.gouv.fr/bofip/10691-PGP.html> |
| **BOI-LETTRE-000242**, version of 25/03/2026, compared with 30/12/2020 | Read | <https://bofip.impots.gouv.fr/bofip/10692-PGP.html> |
| ACTU-2026-00073 (attestation restored from 21 Feb 2026) | Read | <https://bofip.impots.gouv.fr/bofip/15035-PGP.html/ACTU-2026-00073> |
| ACTU-2025-00160 (the 1 Sep 2026 certificate deadline) | Read | <https://bofip.impots.gouv.fr/doctrine/pgp/14826-PGP> |
| **BOI-CF-COM-20-60**, 25/03/2026 (the unannounced till inspection) | Read | <https://bofip.impots.gouv.fr/doctrine/pgp/11316-PGP> |
| BOI-CF-COM-10-10-30, 03/09/2025 (keeping documents, where invoices are stored) | Read | <https://bofip.impots.gouv.fr/doctrine/pgp/645-PGP> |
| **CGI** art. 286 I 3° bis, 1770 duodecies, 1770 undecies, 1770 quaterdecies | Read on the codes.droit.org mirror, which is built from the Légifrance API (consolidated 21 Nov 2026). **Légifrance itself refused automated fetches (HTTP 403).** | <https://codes.droit.org/payloads/Code%20g%C3%A9n%C3%A9ral%20des%20imp%C3%B4ts.xml> |
| **LPF** L102 B, L102 C, L102 D, L80 O, L96 J, L47 A | Read on the same mirror (consolidated 1 Oct 2026) | <https://codes.droit.org/payloads/Livre%20des%20proc%C3%A9dures%20fiscales.xml> |
| Loi n° 2026-534 art. 36 (10 years) and art. 87 (tills, terminals) | **Not readable** (Légifrance 403). Taken from commentaries: KPMG, CMS, Kohen Avocats. | <https://www.legifrance.gouv.fr/jorf/article_jo/JORFARTI000054310065> |
| economie.gouv.fr page on till certification | **Refused (HTTP 403)** | — |
| impots.gouv.fr FAQ page | **404** at the known address | — |
| LNE / InfoCert NF525 pages | **404**. NF525 appears below only through a vendor document's search excerpt, and is marked as such. | — |
| Cridon Nord-Est on the CIBS move (commentary, 30 Jul 2026) | Read | <https://www.cridon-ne.org/recodification-tva-cibs-reportee/> |

---

## 1 · Short answer

The design follows the texts' structure: inalterable records, corrections as new entries, three kinds of close, a perpetual
total, a yearly archive in an open format with a French notice, and major/minor versions. **Twelve gaps** need changing,
**four of them in till-pack-1, which is being built now:**

1. **Seal at acceptance, not at first payment** (pack-1). The texts make every recorded transaction inalterable (§ 80). In
   the design, an accepted order stays freely editable until it is paid, and most hatch orders are never marked paid.
2. **The sealed line must hold the line total excluding VAT and its VAT rate, always** (pack-1). § 50 lists both. The design
   seals the rate only "where stamped" and has no excluding-VAT total per line.
3. **A till number on every transaction** (pack-1). § 50 requires « le numéro de la caisse ».
4. **The business identity behind each receipt must be sealed** (pack-1). § 130 secures « les données permettant la
   production des pièces justificatives émises ». The chain holds `truck_id` only.
5. **A period grand total** (since the start of the business's accounting year) on every close, next to the perpetual one
   (pack-4). § 170 names both. The design has the perpetual total and an absolute total, but no period total.
6. **The accounting year must be set per truck, not per country** (pack-4). § 170 says « ou par exercice ».
7. **Payments must actually be recorded** for French VAT trucks in till mode (pack-2). The text is about recording « les
   règlements ». Volet 2 of the attestation has the truck certify it uses the software to record them.
8. **Sign closes and archive manifests with a key held outside the database, and send the truck its day's hash** (pack-4/5).
   A bare sha256 chain is acceptable as « chaînage » (§ 140), but the database owner (HatchGrab) can recompute it. The
   editor's own attestation makes that HatchGrab's liability.
9. **The archive must contain every § 50 field, follow the truck's accounting year, and be handed to the truck** (pack-5).
   The duty to keep it is the truck's (§ 250).
10. **The till module's version and licence must be visible in the app** (pack-6). An inspector checks that the attestation
    matches the version in use, « immédiatement ou par un accès rapide » (BOI-CF-COM-20-60 § 90).
11. **The attestation flow** (pack-6): volet 1 pre-filled and signed by HatchGrab's legal representative; volet 2 signed by
    each truck, nominative, with its start date. Every new major version needs a new attestation for every truck.
12. **The editor's own duties** (pack-6): keep the source code and documentation of each fiscal version until the end of the
    third year after it stops being distributed (LPF L102 D), and produce them on request (L96 J).

**The design's Q11 and Q13:**
- **Q11 (grand totals):** the "net grand total" is the text's « total perpétuel ». The "absolute total" is an NF525 practice,
  not in the tax text: keep it. **Add the period grand total.**
- **Q13 (versions):** the X.Y.Z scheme fits § 340 / § 380 as it stands.

---

## 2 · Point by point

### 1 · What must be recorded, and what a « donnée d'encaissement » is

The BOFiP doesn't use the phrase « donnée d'encaissement ». It says « toutes les données liées à la réalisation d'une
transaction » (§ 50). The software is a till when it can « mémoriser et à enregistrer extra-comptablement des paiements
reçus » (§ 30), **including software accessible online** (§ 30). This holds whatever the method of payment: « espèces,
chèques, cartes bancaires, virements… » (§ 30).

| The law says | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| « le numéro du justificatif » | § 50 | **Yes.** `receipt_no` is sealed (C1). | — |
| « la date (année-mois-jour-heure-minute) » | § 50 | **Yes.** `placed_at` (else `created_at`) and `collected_at` are sealed; payments carry `created_at`. | Also seal the time zone used (already in `till_closes`), so a minute in truck time can be rebuilt. |
| « le numéro de la caisse » (not required for invoicing software) | § 50 | **Partly.** `van_id` is sealed, but it is null for one-van trucks and for online orders. | Seal a non-null `till_id`: the van for hatch orders, `web` for online orders, and the device for offline replays. **pack-1.** |
| « le montant total toutes taxes comprises » | § 50 | **Yes.** `total`, `total_minor`. | — |
| « le détail des articles ou prestations (libellé, quantité, prix unitaire, total hors taxe de la ligne, taux de TVA associé) » | § 50 | **Partly.** The name, quantity, unit price and modifiers are sealed. The rate is sealed only "where stamped", and **there is no excluding-VAT total per line**. | The sealed form of each line carries `line_total_excl_vat_minor` and `vat_rate_milli`, always. They are computed by the order's `tax_breakdown` rules and fall back to the order's single rate. Deals are split to lines the same way. **pack-1.** |
| « toutes les données liées à la réception (immédiate ou attendue) du paiement », including « mode de règlement » | § 50 | **Partly.** Payment rows are sealed with `channel` / `method`. An accepted order with no payment ("expected") is sealed only at its day's close. A payment "in person, no method" (222 live) has no method. | Seal on acceptance (point 3), with the expected method (`pay at the truck` / `online card`). Require a method in till mode (point 9 · c). **pack-1 / pack-2.** |
| « les traces de modifications et corrections apportées aux transactions » | § 50, § 100 | **Partly.** Versions after the first seal: yes. Before the first seal, edits leave no trace. | See point 3. |
| Data needed for traceability, integrity and the archive, and **test or training transactions** (« module de type « école » ou « test » ») | § 50, § 150 | **Yes for demo trucks:** they aren't a business's till (Q7). **No rule yet** for a real truck that places test orders. | No hidden test mode. A real truck's test orders are real records. If a training mode is ever built, mark it « factice / simulation » (§ 150). **Note in pack-1.** |
| Securing « les données permettant la production des pièces justificatives émises » | § 130 | **No.** The receipt shows the truck's legal name, address, SIRET, VAT number and regime. The chain holds `truck_id` only, so a receipt issued before those details changed can't be rebuilt. | A chained `identity` entry is written each time those receipt details change, and each order version points to it. This is business data. A sole trader's name in it is kept under a legal duty (Q-adviser 9). **pack-1.** |

**Excluding personal data from the sealed record** (customer name, email, phone, notes, free-text reasons) is a design choice
the text neither allows nor forbids. § 50's "every data linked to a transaction" is broad, but those fields carry no fiscal
amount. **This is a question for the adviser (§ 4 · 2).**

### 2 · Closings and grand totals (Q11)

| The law says | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| « doivent prévoir obligatoirement une clôture journalière et une clôture mensuelle et annuelle (ou par exercice lorsque l'exercice ne coïncide pas avec l'année civile). Ces trois échéances sont cumulatives et impératives. » | § 170 | **Partly.** Day, month and year closes: yes. But the year follows `country_settings.tax_year_start_*`, which is set per country. A French company's **accounting year (exercice)** is its own, for example ending 30 June. | `till_settings.fiscal_year_end` per truck (default 31 Dec). The year close and the yearly archive follow it. **pack-4.** |
| Each close holds « des données cumulatives et récapitulatives, intègres et inaltérables », for example « le cumul du grand total de la période et le total perpétuel pour la période » | § 170 | **Partly.** Totals per rate, per method and counts: yes. Sealed and chained: yes. Perpetual total: yes. **Period total: no.** | Add `gt_period` to every close: the running total since the start of the truck's current accounting year. It resets at each new year (the year close carries the final figure). **pack-4.** |
| « cumul du grand total de la période » = « le cumul de chiffre d'affaires décompté depuis l'ouverture de la période comptable en cours » | § 170 | — (see above) | — |
| « total perpétuel » = « le cumul de chiffre d'affaires décompté depuis le début de l'utilisation du logiciel ou système de caisse » | § 170 | **Yes.** The design's GT never resets, not at a month, a year or a change of regime. | Count it from the truck's **till start date** (point 7), not from its first-ever order. Baseline entries (Q8) are listed but not counted. |
| A new version keeps counting; a hardware or software change restarts at zero, with the old counters archived | § 170 | **Yes.** The version is stamped and the GT carries. | — |
| « Ces données cumulatives et récapitulatives ne doivent donc jamais être purgées » | § 170, § 260 | **Yes.** `till_closes` is append-only and never deleted. | — |
| « Un assujetti qui ne conserve que les Z de caisse ne respecte pas les obligations » | § 180 | **Yes.** Every line is kept in the chain. | — |
| The "absolute" perpetual total | **Not in the tax text.** It is NF525 practice: a vendor's NF525 document seals a "Cumulative Perpetual Grand Total (real value)" next to an absolute total. This is a search excerpt only; the document wasn't readable. | Not required | **Keep it** (Q11 = yes). It costs nothing and shows cancellations that cancel each other out in the net figure. |
| Closing days with no activity | Silent | — | Keep Q12 (no day close without activity; month and year closes always). Confirm with the adviser if wanted. |
| Which day a sale or payment belongs to | Silent. The text only fixes the recorded timestamp. | **Partly.** Q2 puts a pre-paid online order in the close of its **event** day. The payment was **received** on the day it was placed. | Keep sales on `event_date`. Add a line **"payments received today for later days"** (deposits) to each day's close, so every payment also appears on the day it was received. The adviser should confirm, because VAT on a deposit for goods may be due when it is received (§ 4 · 3). **pack-4.** |

### 3 · Inalterability: corrections, and edits before a close

| The law says | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| « Toutes les données mentionnées au I-C § 50 doivent être inaltérables. » | § 80 | **Partly.** In the design, an order is sealed at its first payment, its final state or its day's close. **Before that, an accepted order can be edited without a trace,** and that is most hatch orders: 1,551 live `confirmed/unpaid`, sealed only by the night's close. | **Add a seal moment 0: acceptance.** Walk-ups are accepted when created; online orders when the truck confirms them. From then on, every change to a sealed field is a version. Pending orders are still not sealed (not yet a sale). **pack-1.** |
| « ces corrections (modifications ou annulations) s'effectuent par des opérations de « plus » et de « moins » et non par modification directe des données d'origine enregistrées » | § 90 | **Partly.** The original stays in the chain and the new version is chained, so nothing is lost. But the live `orders` row is overwritten, and a version is a full copy, not a plus/minus. | Each version entry also seals a **delta**: the lines and amounts removed (minus) and added (plus), with the time and the actor's role. The close counts corrections from these deltas. Treat the chain as the record of the transaction, and say so in the technical document. **pack-1** (the delta) and **pack-4** (counting it). Whether this satisfies § 90 is **a question for the adviser (§ 4 · 1).** |
| Corrections are recorded, and « ne peuvent pas être modifiées sans laisser de trace » | § 90, § 100 | **Yes.** Versions, reversal rows, refunds. | — |
| Access for the administration to « le détail daté (année-mois-jour-heure-minute) des opérations et des corrections » | § 100 | **Yes**, through the chain and the archive. | — |
| Edits before or after a close | The text makes **no difference**: corrections are allowed at any time, as traced plus/minus entries. | **Yes.** Before the close: a version. After the close: refused, and the correction is a new refund or reversal row dated today. | Nothing more. Refusing after the close is stricter than the text, and that's fine. |
| Deleting records | § 80–§ 100 | **Yes, once the guard enforces** (pack-3). **No until then:** in observe mode, `undo_*` still deletes. | Don't attest before pack-3 (as till-pack-0 §9 · 4 says). |
| « une inaltérabilité logique de haut niveau » (users have no modify functions, and bypasses are detected) plus « de bas niveau » (« empreinte numérique à clé privée, chaînage, etc. ») | § 100, § 120 | **Partly.** Users have no modify path (guard, route locks). Detection depends on someone running `till_verify`. | Run `till_verify` automatically after every close. A failure is written to the till event log (point 4) and alerts HatchGrab. **pack-4.** |

### 4 · Security: what's expected, and whether a per-truck sha256 chain is enough

| The law says | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| « Le législateur n'a pas défini de cahier des charges, ni de solution technique. » | § 60 | — | — |
| « Cette sécurisation peut être assurée par tout procédé technique fiable », for example « une technique de chaînage des enregistrements ou de signature électronique des données » | § 140 | **Yes in form.** A per-truck sha256 chain is « chaînage ». | — |
| The data must be secured, and the software must « empêcher leur suppression ou modification sans laisser de trace » | § 130 | **Partly.** An unkeyed chain shows tampering by anyone who can't recompute it. **The database owner can rewrite rows and recompute every hash.** With the editor's own attestation, that owner is the party that attests (point 7). | (a) **Sign each close and each archive manifest** with an Ed25519 or ECDSA private key held outside the database (a server secret, never in SQL). The public key goes in the technical document and the README. (b) **Send the truck owner the close's head hash** with the day's Z (email or app). Q14's external anchor then becomes the truck itself. **pack-4 / pack-5.** |
| Traceability of archive generation and purges (« traçabilité de la génération des données d'archives, selon un procédé fiable ») | § 240 | **Yes.** The archive manifest is a chain entry. | — |
| A technical event log | **Not in the tax text** (NF525's « JET » is certification practice) | Partly (`till_guard_events`, `till_failures`, `action_audit_log`) | Add **`kind = 'event'`** chain entries: guard mode changes, software version changes, closes, archives, verify results, exports, the start and end of till mode. It's cheap, and a certifier would expect it. **pack-1** (the kind) and **pack-4/6** (writing them). |

**Verdict on sha256 per truck:** acceptable under the text, as chaining is one of its two examples. It is stronger with the
signature and the hash sent to the owner. Neither is required by the text, but both make the attestation defensible.

### 5 · Keeping and archiving

| The law says | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| The software itself keeps the data (« La conservation des données … doit être assurée par le logiciel ») | § 155 | **Yes.** The chain is never purged. | — |
| **How long:** the BOFiP (March 2026) still says « six ans » (L102 B). **Loi n° 2026-534 art. 36 raises L102 B to ten years** for documents whose six-year period ends after 1 Jan 2027 (KPMG: « Le délai de 10 ans s'applique aux documents et pièces dont le délai de conservation expire après le 1er janvier 2027 »; CMS the same). | § 155, § 250; L102 B; commentaries | **Yes:** 10 years. | ⚠️ The mirror's consolidated L102 B (1 Oct 2026) **still reads six years**. The ten-year rule is from the commentaries; the text of art. 36 wasn't readable. Keep 10. |
| **How often:** « selon une périodicité choisie, au maximum annuelle ou par exercice », to « figer les données et de donner date certaine » | § 220 | **Partly.** Yearly on the country's tax year. | Follow the truck's accounting year (point 2). **pack-5.** |
| **Content:** « un fichier d'archive complète des données mentionnées au I-C § 50 » | § 250 | **Partly.** `orders.csv`, `order_lines.csv`, `payments.csv` and `closes.csv` hold the sealed fields, but those fields miss the till number, the line excluding-VAT total and rate, and the identity history. | The archive gains whatever pack-1 adds (`till_id`, line totals and rates, deltas, `identity` entries, `event` entries). **pack-5.** |
| **Format:** « enregistrées dans un format ouvert. Une notice explicative en langue française doit être jointe » | § 230 | **Yes.** CSV, JSONL, `README-FR.txt`. | — |
| « Les archives doivent pouvoir être lues aisément par l'administration en cas de contrôle »; encryption only with a key provided | § 230 | **Yes.** Unencrypted, and spreadsheet-ready. | — |
| **New since loi 2026-534 art. 87:** art. 286 now adds that archived data must be returned **in a format meeting standards set by the administration** (the mirror's consolidated text; Kohen: « d'archivage et de restitution »). | CGI 286 (mirror); Kohen | **Unknown.** No standard has been found published. | Watch for the standard. The CSV/JSONL layout must be easy to remap. **Adviser question (§ 4 · 6).** |
| Integrity over time: « l'intégrité dans le temps des archives produites et leur conformité aux données initiales » | § 220 | **Partly.** The manifest hash is chained, with the weakness of point 4. | Sign the manifest (point 4). **pack-5.** |
| **Where:** archives may sit on « des serveurs distants accessibles par internet ou à un tiers archiveur »; « Aucune solution technique n'est imposée » | § 250 | **Yes.** A private bucket. | — |
| **Hosting outside France (UK):** the till texts set **no country rule.** L102 C limits **invoices only**: France, the EU, or a non-EU country linked by a mutual-assistance convention (or online access rights) listed by the arrêté of 15 May 2013 (BOI-CF-COM-10-10-30 § 380–§ 400). A storage place outside France must be declared (§ 460). | L102 C; BOI-CF-COM-10-10-30 | **Probably yes** for till data. **Not checked:** whether the UK is on the 2013 list. That would matter only if HatchGrab receipts were used as invoices (B2B). | Adviser question (§ 4 · 5). The archive also goes to the truck, which helps either way (next row). |
| **The duty is the user's:** « les utilisateurs ont en effet l'obligation de conserver les données archivées »; editors must « prévoir obligatoirement une fonction permettant de générer des fichiers d'archive pour les utilisateurs » | § 250 | **Partly.** On-demand archives by API; the owner download comes "later". | The yearly archive is **sent to the truck** (a link plus its hash) and can be downloaded at any time. When a truck closes its account or leaves till mode, a final archive is made and sent first. **pack-5.** |
| Converting files if the system changes during the keeping period | BOI-CF-COM-10-10-30 § 190 | **Yes.** Plain files. | — |

### 6 · Software versions (Q13)

| The law says | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| Major version = one obtained by changing « un ou plusieurs paramètres impactant le respect des conditions »; minor = without changing them | § 340 | **Yes.** X changes on any change that affects sealing, chaining, the guard, closes, archives or verification. | List in the technical document which files and functions are "parameters". The pin harness's file set is that list. **pack-6.** |
| The attestation must name « la racine de la dernière version majeure » and « les subdivisions de cette racine » used for later minor versions. The editor commits to use them only for minor versions, « à l'exclusion de toute version majeure ». | § 380; model (optional paragraph, note 3) | **Yes.** The root is "X"; minor versions are "X.Y.Z". | Volet 1 states: root `1`, subdivisions `1.y.z`. |
| « Toute nouvelle version majeure … doit donner lieu à l'établissement d'une nouvelle attestation visant expressément cette version. » | § 380 | **Not in the plan.** | Each major bump means a **new attestation for every French VAT truck**, with volet 2 signed again, before or when it is deployed. **Keep majors rare:** group fiscal changes. The harness must block a deploy of a new major until the new volet 1 exists. **pack-6.** |
| A certificate stays valid until a new major version; renewal depends on versions, not on dates | § 330 | n/a (attestation route) | — |
| A third party who changes the functions invalidates the certificate or attestation | § 315 | n/a | Say in the T&Cs that the till module can't be modified by trucks or integrators. |
| The inspector checks the version against the attestation; the truck must show the version identifier (e.g. the licence number) « immédiatement ou par un accès rapide » | BOI-CF-COM-20-60 § 80–§ 90 | **No.** Nothing shows the version to the truck. | Show "HatchGrab till module X.Y.Z · licence <truck id>" in the truck's app, on the Z and on the attestation. **pack-6.** |

### 7 · The editor's attestation (BOI-LETTRE-000242)

**The model's exact mentions (25/03/2026; the wording is the same as the 2020 version):**

- **Top:** volets 1 and 2 must be shown on inspection. « Elle n'a de valeur que si son volet 2 est dûment complété et signé
  par l'entreprise utilisatrice ».
- **Volet 1 (editor or integrator):** « NOM Prénom, représentant légal de la société RAISON SOCIALE »; « éditeur du logiciel
  / système de caisse » plus its name and references; the whole software « OU les fonctionnalités de caisse »; « mis sur le
  marché à compter du DATE »; « dans sa version n° … »; « sous le numéro de licence » (« Quand il existe une licence »);
  « satisfait … aux conditions d'inaltérabilité, de sécurisation, de conservation et d'archivage des données » (CGI 286 I
  3° bis).
- **Volet 1, optional paragraph:** the version root « XXX » and minor versions « XXX-aaa », with the commitment above.
- **Volet 1, perimeter:** « Le périmètre couvert par cette attestation concerne les fonctionnalités suivantes » and
  « Les fonctionnalités suivantes ne sont pas couvertes ».
- **Volet 1, signature:** « Fait à (VILLE), Le (DATE) », « Signature du représentant légal de l'éditeur ».
- **Volet 2 (user):** the user's legal representative and company; « certifie avoir acquis ou téléchargé le DATE, auprès de
  RAISON SOCIALE du distributeur, le logiciel »; uses it « pour enregistrer les règlements de mes clients particuliers,
  conformément à la réglementation fiscale en vigueur, depuis le DATE »; place, date, signature.
- **Both volets:** a warning that a false attestation, and its use, carry 3 years and €45,000 (code pénal art. 441-1).

| The law says | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| Must follow the model; paper or electronic | § 390 | Planned as a draft in pack-6 | Build both volets as a document HatchGrab generates. |
| **Nominative:** « délivrée nominativement à l'assujetti »; « Une simple mention dans les conditions générales … ne vaut pas attestation individuelle » | § 370 | **Not planned** | One attestation per truck (business). A pre-filled volet 1, **with the editor's signature already on it, is allowed** (§ 370); the truck completes its identity, date and proof of purchase. **pack-6.** |
| **Who signs:** « établie par l'éditeur … ou par son représentant légal lorsqu'il s'agit d'une société »; the editor is « la personne qui détient le code source … et qui a la maîtrise de la modification des paramètres » | § 370, § 300 | Q15 open | HatchGrab's legal entity (the one holding the code) signs through its director. No proxy is mentioned anywhere. |
| **A foreign editor:** « soit rédigée en français, soit rédigée en langue étrangère et accompagnée d'une traduction en français certifiée » | § 365 | — | A UK company may issue it. **Write it in French**, so no certified translation is needed. No text found requires the editor to be in France or the EU (the EU-seat rule in § 320 is about **certifying bodies**). Adviser to confirm (§ 4 · 7). |
| The editor « engage sa responsabilité », unless a third party changed the system | § 300 | — | — |
| A false document: 3 years and €45,000; the same for knowingly using one | § 400; C. pén. 441-1 | — | — |
| An editor whose software **allowed records to be manipulated**: a fine of « 15 % du chiffre d'affaires provenant de la commercialisation de ces logiciels », plus joint liability for the users' evaded tax | CGI 1770 undecies; BOI-CF-COM-20-60 § 140 | — | This is why point 4's signature matters. |
| **The user**, with no valid proof: « une amende de 7 500 € par logiciel ou système de caisse concerné », then 60 days to comply, after which the fine can apply again | CGI 1770 duodecies | — | — |
| Volet 2's dates: acquisition or download, and use « depuis le DATE » | model | **Not stored** | `till_settings.till_started_at` per truck, plus the date volet 2 was signed. **pack-6.** |
| The perimeter covered and not covered | model | — | **Covered:** order recording, payments, corrections, closes, archives, verification. **Not covered:** marketing, menus, the e-reporting file and B2B invoicing. **pack-6.** |
| **Status in 2026:** both routes again: « un seul de ces deux documents … suffit », from 21 Feb 2026 (ACTU-2026-00073). The earlier "certificate only from 1 Sep 2026" (ACTU-2025-00160) predates that law; the March 2026 BOFiP no longer mentions it. | Part III; ACTU-2026-00073 | — | ⚠️ The consolidated **L80 O** (since loi 2026-534) speaks of checking « la détention du certificat ». VAT moves into the **CIBS on 1 Jan 2027** (Cridon), and Kohen places the till rule at CIBS L216-48. **Adviser question (§ 4 · 6):** confirm the attestation route survives both. |

### 8 · An inspector's visit

**The unannounced inspection (LPF L80 O; BOI-CF-COM-20-60):**
- **Who and when:** agents of « contrôleur » grade or above, between 8:00 and 20:00 or during business hours, in
  professional premises (the van at an event counts; private parts don't). They hand over an « avis d'intervention ».
- **What they check:**
  - that the truck holds the certificate or attestation for **each** till, and that it matches the version in use (§ 80–§ 90);
  - **since loi 2026-534:** that every payment terminal or system, « reliés ou non à une caisse », is presented. They record
    its references and the bank account identifiers the money goes to. A refusal costs **€7,500 per device not presented**
    (1770 quaterdecies).
- **Limits:** they can't examine the accounts (§ 100).
- **Outcome:** a procès-verbal. The truck then has **30 days** to send observations and the attestation; if it does, there is
  no fine (§ 130, § 180). If fined, it has 60 days to comply (§ 190).
- **Outside this visit** (an audit, or a request for information), the till must give the administration « un accès … à
  l'ensemble des données enregistrées » (§ 60), and the archives must be easy to read (§ 230).

| What the truck must be able to show | Source | till-pack-0 meets it? | Change needed |
|---|---|---|---|
| The attestation (both volets) for the version in use | L80 O; CF-COM-20-60 § 90 | **No** | An **"Inspection" page** in the truck's app: the attestation PDF, the module version and licence, and the till start date. **Screens** (after mockups); the data comes from **pack-6**. |
| The version identifier, quickly | § 90 | **No** | The same page (point 6). |
| **Payment terminals**: here, the phones running Tap to Pay and any readers, plus the bank account the payouts go to | L80 O (2026); 1770 quaterdecies | **No** | List the truck's Stripe devices and payout account (last 4 digits) on the same page. The truck must present every phone used to take payments. **Screens.** |
| The data: closes, transactions over a range, archives | § 60, § 230 | **Partly.** API only. | Z view, range export and archive download (already "later screens" in till-pack-0). |

### 9 · Other things the texts require that till-pack-0 doesn't cover

| The law says | Source | Change needed |
|---|---|---|
| Editors must keep « codes, données, traitements et documentation » until the end of the third year after the software stops being distributed | LPF L102 D; BOI-CF-COM-10-10-30 § 60 | Keep a source archive and the technical document per fiscal version (git tag plus a stored zip, never rewritten), and keep them 3 years after the version is retired. **pack-6.** |
| Editors must present « tous codes, données, traitements ou documentation qui s'y rattachent » on request | LPF L96 J | The same archive, ready to hand over. **pack-6.** |
| Scope: every VAT-registered business that records consumers' payments in a till, including an online one; the bank exemption fails « dès lors qu'une partie des ventes … est payée par un autre moyen » | § 1, § 30, § 35 | ⚠️ **Today**, a French VAT-registered truck that taps "collected cash" or "mark paid" in HatchGrab is using a till with no attestation. That exposes it to €7,500. **Product decision:** until the attestation exists, hide the payment-recording buttons for French trucks under the normal VAT regime and tell them why, or keep the rule (Open items 43, 47) that HatchGrab doesn't replace their till. **Decision for you (§ 3).** |
| Payments must be recorded (volet 2: « pour enregistrer les règlements ») | model; § 30 | **pack-2:** in till mode, collecting needs a method (cash or card). There is no "in person, no method" for French VAT trucks. Accepted orders never collected appear on the Z (Q4) and on a "to settle" list. |
| One attestation per product; one is enough for identical systems across one company's sites | § 280 | Web, iOS and Android load the same site: one product. The offline outbox (`lib/native/`) is in the perimeter. |
| Offline records before they sync | (not addressed) | The device should hash each queued walk-up when it is created; the hash and device time are sealed when it syncs. **pack-1/2**; adviser question 10. |
| Franchise en base, B2B-only and VAT-exempt-only businesses are outside the rule | § 10, § 25 | Matches §83.9. Till mode can stay on for every truck; only French VAT trucks need the attestation. |
| Receipt reprints, a « duplicata » mark | Not in the tax text (NF525 practice) | Optional: mark reprints « Duplicata ». No pack needed now. |

---

## 3 · Changes to the build plan

| # | Change | Pack | Size |
|---|---|---|---|
| 1 | Seal at **acceptance** (moment 0); pending orders still unsealed | **pack-1** (now) | S |
| 2 | Sealed lines carry `line_total_excl_vat_minor` and `vat_rate_milli`, always; deals split to lines | **pack-1** | S–M |
| 3 | A non-null `till_id` (van, `web`, device) on every order version | **pack-1** | S |
| 4 | `identity` chain entries (legal name, address, SIRET, VAT no., regime) when they change, referenced by order versions | **pack-1** | S |
| 5 | Each version also seals a plus/minus **delta** | **pack-1** | S |
| 6 | `event` chain kind (mode, version, close, archive, verify, export, till start/end) | **pack-1** (the kind), pack-4/6 (writers) | S |
| 7 | A payment method is required to collect in till mode; a "to settle" list | **pack-2** | S |
| 8 | Device-side hash for offline walk-ups | pack-2 | S |
| 9 | `fiscal_year_end` per truck; `gt_period` on every close; the perpetual total counts from `till_started_at` | **pack-4** | S |
| 10 | A "payments received today for later days" line on the day close | pack-4 | S |
| 11 | Closes signed with a key held outside the database; head hash sent to the owner; automatic `till_verify` after each close | **pack-4** | M |
| 12 | Archive: every § 50 field, the truck's accounting year, signed manifest, sent to the truck, a final archive before account closure or leaving till mode | **pack-5** | S–M |
| 13 | Versions: parameter list, major-bump gate, version and licence shown in the app, `till_started_at`, volet 1 pre-signed, volet 2 e-signed per truck, perimeter text, source archive per fiscal version (L102 D / L96 J) | **pack-6** | M |
| 14 | The "Inspection" page (attestation, version, devices, payout account, Z, export, archive) | screens (after mockups) | M |

**Decision for you:** until the attestation is signed, should French trucks under the normal VAT regime have the
payment-recording buttons (collected cash/card, mark paid) hidden, with a line saying why? Or do we only keep telling them
that HatchGrab doesn't replace their till? **I recommend hiding them:** today those buttons make HatchGrab an unattested till
for those trucks.

## 4 · Questions for a French tax adviser

1. **Versions and § 90.** Is "the original stays in an append-only chain, each correction is a new chained version with a
   plus/minus delta, and the working row is updated" acceptable as corrections « par des opérations de « plus » et de
   « moins » »?
2. **Personal data.** May the inalterable record leave out the customer's name and contact details, order notes and
   free-text reasons, given § 50's "every data linked to a transaction"?
3. **Which day.** For a pre-paid online order collected on a later day, should the daily close count the sale on the
   collection day and the payment on the day it was received? Is VAT due on such a deposit for goods when it is received?
4. **Grand totals.** Is « chiffre d'affaires » for the grand totals including or excluding VAT? The design uses including VAT
   and also records excluding VAT.
5. **Hosting.** Is the UK on the arrêté of 15 May 2013 list? Does any location rule apply to till data (as opposed to
   invoices) hosted in the UK?
6. **The 2026 laws.** Does the attestation route survive the new L80 O wording (« certificat »), and the move of the till
   rule to the CIBS (L216-48, from 1 Jan 2027)? Has the administration published the "standards" for returning archived data
   that art. 286 now mentions?
7. **A UK editor.** Can a UK company sign the attestation in French through its director, with no French establishment?
8. **The bank exemption.** Does Stripe (an EU-regulated payment institution) count for § 35 for a truck that takes only card
   payments? Today this is moot, because most trucks take cash.
9. **A sole trader's identity.** Must their legal name and address stay in the till record for 10 years after they close
   their account? (This is also a privacy-policy question; see till-pack-0 Q9.)
10. **Offline orders.** Is an order typed on a phone while offline, and sealed when it syncs, acceptable? Is a device-side
    hash enough?

## 5 · Not checked

- The **text** of loi n° 2026-534 arts. 36 and 87, and of the CIBS article L216-48: Légifrance refused automated fetches.
  They come from commentaries and the mirror.
- **NF525 itself**, and the LNE and InfoCert pages (404). Only a vendor's search excerpt was seen.
- The economie.gouv.fr (403) and impots.gouv.fr (404) pages.
- Where the Supabase project is hosted. The prompt says UK; the database was not queried.
- **The arrêté of 15 May 2013** list of countries.
