// components/public/landing/sample-data.ts — landing-local-1 (14 December 2026, docs/landing-local-1-report.md).
// THE NEW LANDING'S SAMPLE DATA, PER COUNTRY — the ONE source every section reads (the hero's tablet and phone, the "See your menu live"
// chalkboard and its phone; What it does has no prices or names), so a price or a name never differs between sections.
//   • PRICES: the UK sample menu (BASE_GBP, the figures the English drawings always showed) × the country's street-food price level ×
//     the currency's rate per £1 (./sample-price-levels.ts, generated from the repo's meal-price research and exchange rates), rounded
//     to a local price point (niceRound: "₺350", "€9.50", "$14", "¥1,200"). The UK keeps its own figures exactly. Totals are computed
//     (quantity × the rounded unit price), so they always add up.
//   • FORMAT: the page's money format (moneyFormatOf — the country's currency and locale: symbol position, decimal comma, a currency's
//     own decimals). Where every sample price is a whole number (TRY, JPY, INR, …), the ".00" is left off ("₺350", not "₺350,00").
//   • NAMES: a common first name and a surname initial, per locale (else the language), three women and three men, in the order the
//     hero's tablet lists them. Japanese, Chinese and Korean write a name the way an order screen there does (佐藤様, 陳小姐, 김*연).
// Pure data and pure functions: safe for a public page.
import { formatMajor, type MoneyFormat } from '@/lib/money-format'
import { SAMPLE_LEVEL, SAMPLE_FX_PER_GBP } from './sample-price-levels'

/** The UK sample menu, in pounds — the hero's six pizzas and sides, and the chalkboard's eight dishes. */
export const BASE_GBP = {
  garlicBread: 4.5, pepperoni: 9.5, veggie: 9, special: 10.5, fourCheese: 9.5, margherita: 8.5,
  burger: 12, fries: 8, tacos: 10, cornDog: 6, wrap: 9, onionRings: 5, churros: 6, milkshake: 5,
} as const
export type SampleDish = keyof typeof BASE_GBP
const HERO_DISHES: readonly SampleDish[] = ['garlicBread', 'pepperoni', 'veggie', 'special', 'fourCheese', 'margherita']
const BOARD_DISHES: readonly SampleDish[] = ['burger', 'fries', 'tacos', 'cornDog', 'wrap', 'onionRings', 'churros', 'milkshake']

/**
 * A local price point: the first two figures, the second rounded to 0 or 5 where the price starts with 2 or more, to any digit where it
 * starts with 1 — 9.27 → 9.5, 14.2 → 14, 352 → 350, 1,234 → 1,200, 27,800 → 30,000, 71,400 → 70,000. `minStep` 1 keeps a price whole
 * (the chalkboard is chalked in whole units).
 */
export function niceRound(v: number, minStep = 0): number {
  if (!(v > 0)) return 0
  const e = Math.floor(Math.log10(v)), d = 10 ** (e - 1), lead = v / 10 ** e
  const step = Math.max(lead < 2.5 ? d : 5 * d, minStep)
  const r = Math.round(v / step) * step
  return Number((r || step).toPrecision(12))
}

export interface LandingSample {
  /** Each dish's price, major units, in `money.currency`. */
  price: Readonly<Record<SampleDish, number>>
  /** A price as the page writes it. */
  fmt: (major: number) => string
  /** The chalkboard's price as chalked (whole units). */
  board: (major: number) => string
  /** Six customers, in the tablet's order (woman, man, woman, man, woman, man); the sixth is the order that arrives. */
  names: readonly [string, string, string, string, string, string]
  money: MoneyFormat
}

const GB_MONEY: MoneyFormat = { currency: 'GBP', locale: 'en-GB' }

export function landingSampleFor(country: string, locale: string, money?: MoneyFormat | null): LandingSample {
  const c = (country || 'GB').toUpperCase()
  const f = money && money.currency && money.locale ? money : GB_MONEY
  const rate = SAMPLE_FX_PER_GBP[f.currency]
  const level = SAMPLE_LEVEL[c] ?? 1
  const exact = f.currency === 'GBP' && level === 1   // the UK keeps its own figures
  const price = {} as Record<SampleDish, number>
  for (const k of Object.keys(BASE_GBP) as SampleDish[]) {
    const v = BASE_GBP[k] * (rate ?? 1) * (rate ? level : 1)
    price[k] = exact || !rate ? BASE_GBP[k] : niceRound(v, BOARD_DISHES.includes(k) ? 1 : 0)
  }
  const whole = HERO_DISHES.every(k => Number.isInteger(price[k])) && BOARD_DISHES.every(k => Number.isInteger(price[k]))
  return {
    price,
    fmt: (major: number) => formatMajor(major, f, whole ? { trimWhole: true } : {}),
    board: (major: number) => formatMajor(major, f, { decimals: 0 }),
    names: namesFor(locale),
    money: f,
  }
}

type Six = readonly [string, string, string, string, string, string]
/** Locale (or language) → six customers: woman, man, woman, man, woman, man. */
const NAMES: Readonly<Record<string, Six>> = {
  en: ['Sarah M.', 'James C.', 'Emma W.', 'Tom D.', 'Lisa B.', 'Ben H.'],
  'en-US': ['Jessica R.', 'Michael T.', 'Ashley M.', 'Chris P.', 'Megan L.', 'Tyler J.'],
  'en-IE': ['Aoife M.', 'Conor B.', 'Niamh K.', 'Seán O.', 'Ciara D.', 'Darragh F.'],
  'en-AU': ['Chloe W.', 'Jack T.', 'Olivia S.', 'Liam H.', 'Mia R.', 'Noah B.'],
  'en-NZ': ['Grace T.', 'Nikau W.', 'Ruby H.', 'Liam P.', 'Isla M.', 'Oliver K.'],
  'en-CA': ['Emily T.', 'Ethan L.', 'Sophie M.', 'Noah G.', 'Chloe B.', 'Logan R.'],
  'en-MT': ['Maria C.', 'Luke B.', 'Martina V.', 'Matthew G.', 'Nicole Z.', 'Jake A.'],
  'en-GI': ['Laura G.', 'Daniel P.', 'Sarah B.', 'James O.', 'Natalie R.', 'Liam S.'],
  'en-SG': ['Rachel T.', 'Wei Ming L.', 'Priya S.', 'Jun Hao C.', 'Nur A.', 'Daniel K.'],
  'en-ZA': ['Thandi M.', 'Sipho N.', 'Lerato K.', 'Johan V.', 'Ayesha P.', 'Pieter D.'],
  'en-KE': ['Wanjiru K.', 'Brian O.', 'Akinyi O.', 'Kevin M.', 'Faith W.', 'Kamau N.'],
  'en-NG': ['Chiamaka O.', 'Tunde A.', 'Ngozi E.', 'Emeka N.', 'Aisha B.', 'Seun O.'],
  'en-GH': ['Akosua M.', 'Kwame A.', 'Abena O.', 'Kofi B.', 'Ama D.', 'Yaw K.'],
  'en-JM': ['Shanice B.', 'Andre W.', 'Kayla F.', 'Jason C.', 'Tamika R.', 'Marlon G.'],
  'en-TT': ['Shanice B.', 'Andre W.', 'Kayla F.', 'Jason C.', 'Tamika R.', 'Marlon G.'],
  'en-BS': ['Shanice B.', 'Andre W.', 'Kayla F.', 'Jason C.', 'Tamika R.', 'Marlon G.'],
  'en-BB': ['Shanice B.', 'Andre W.', 'Kayla F.', 'Jason C.', 'Tamika R.', 'Marlon G.'],
  'en-PH': ['Maria S.', 'Jose R.', 'Andrea C.', 'Mark D.', 'Kristine L.', 'Paolo G.'],
  fil: ['Maria S.', 'Jose R.', 'Andrea C.', 'Mark D.', 'Kristine L.', 'Paolo G.'],
  fr: ['Camille L.', 'Thomas M.', 'Léa D.', 'Hugo B.', 'Chloé R.', 'Lucas P.'],
  'fr-LU': ['Laura S.', 'Luca W.', 'Emma K.', 'Noah M.', 'Léa H.', 'Tom F.'],
  'fr-MA': ['Yasmine B.', 'Mehdi A.', 'Salma E.', 'Youssef K.', 'Imane L.', 'Karim M.'],
  'fr-TN': ['Yasmine B.', 'Mehdi A.', 'Salma E.', 'Youssef K.', 'Imane L.', 'Karim M.'],
  'fr-SN': ['Aminata D.', 'Moussa S.', 'Fatou N.', 'Ibrahima B.', 'Awa K.', 'Mamadou T.'],
  'fr-CI': ['Aya K.', 'Koffi A.', 'Mariam T.', 'Yao N.', 'Awa D.', 'Ibrahim K.'],
  de: ['Anna S.', 'Lukas M.', 'Lena W.', 'Jonas B.', 'Laura K.', 'Felix H.'],
  es: ['Lucía G.', 'Pablo M.', 'Marta R.', 'Javier L.', 'Carmen S.', 'Álvaro F.'],
  'es-MX': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  'es-AR': ['Sofía G.', 'Martín L.', 'Camila R.', 'Facundo P.', 'Lucía M.', 'Matías F.'],
  'es-UY': ['Sofía G.', 'Martín L.', 'Camila R.', 'Facundo P.', 'Lucía M.', 'Matías F.'],
  'es-PY': ['María G.', 'Juan B.', 'Camila R.', 'Diego A.', 'Lucía F.', 'Matías O.'],
  'es-CL': ['Catalina M.', 'Benjamín R.', 'Javiera S.', 'Matías G.', 'Constanza P.', 'Vicente L.'],
  'es-CO': ['Valentina G.', 'Santiago R.', 'Daniela M.', 'Andrés L.', 'Laura C.', 'Camilo P.'],
  'es-PE': ['Valeria Q.', 'Luis M.', 'Camila R.', 'Diego T.', 'Andrea F.', 'Jorge C.'],
  'es-BO': ['Valeria Q.', 'Luis M.', 'Camila R.', 'Diego T.', 'Andrea F.', 'Jorge C.'],
  'es-EC': ['Valeria Q.', 'Luis M.', 'Camila R.', 'Diego T.', 'Andrea F.', 'Jorge C.'],
  'es-CR': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  'es-PA': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  'es-DO': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  'es-GT': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  'es-SV': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  'es-HN': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  'es-NI': ['María F.', 'José L.', 'Valeria G.', 'Diego H.', 'Fernanda R.', 'Luis M.'],
  it: ['Giulia R.', 'Marco B.', 'Francesca C.', 'Luca F.', 'Chiara M.', 'Matteo G.'],
  pt: ['Inês S.', 'João F.', 'Beatriz C.', 'Tiago M.', 'Mariana R.', 'Rui P.'],
  'pt-BR': ['Ana C.', 'Lucas S.', 'Juliana O.', 'Rafael L.', 'Camila P.', 'Gabriel M.'],
  'pt-AO': ['Esperança M.', 'Nelson D.', 'Joana B.', 'Edson C.', 'Luzia T.', 'Paulo N.'],
  'pt-MZ': ['Esperança M.', 'Nelson D.', 'Joana B.', 'Edson C.', 'Luzia T.', 'Paulo N.'],
  'pt-CV': ['Esperança M.', 'Nelson D.', 'Joana B.', 'Edson C.', 'Luzia T.', 'Paulo N.'],
  nl: ['Sanne J.', 'Daan V.', 'Lotte B.', 'Thijs D.', 'Fleur M.', 'Bram K.'],
  sv: ['Emma L.', 'Erik J.', 'Sara N.', 'Oskar A.', 'Elin K.', 'Johan B.'],
  da: ['Ida H.', 'Mads N.', 'Freja J.', 'Rasmus P.', 'Sofie L.', 'Mikkel S.'],
  nb: ['Ingrid H.', 'Ola B.', 'Nora L.', 'Henrik J.', 'Emma S.', 'Sindre K.'],
  pl: ['Anna K.', 'Piotr N.', 'Zuzanna W.', 'Kacper M.', 'Julia Z.', 'Tomasz L.'],
  cs: ['Tereza N.', 'Jakub S.', 'Eliška D.', 'Tomáš K.', 'Lucie P.', 'Martin H.'],
  hu: ['Anna N.', 'Bence K.', 'Réka T.', 'Máté S.', 'Eszter H.', 'Dávid V.'],
  sk: ['Zuzana K.', 'Martin H.', 'Lucia P.', 'Peter S.', 'Simona B.', 'Tomáš V.'],
  ro: ['Andreea P.', 'Andrei I.', 'Ioana M.', 'Mihai C.', 'Elena D.', 'Bogdan R.'],
  hr: ['Ana K.', 'Luka H.', 'Petra B.', 'Ivan M.', 'Marija P.', 'Marko J.'],
  sl: ['Nina K.', 'Luka N.', 'Eva H.', 'Jan K.', 'Maja Z.', 'Žan P.'],
  fi: ['Aino V.', 'Mikko K.', 'Emma L.', 'Juho H.', 'Sofia N.', 'Ville M.'],
  et: ['Liis T.', 'Martin K.', 'Kertu S.', 'Rasmus M.', 'Grete P.', 'Karl R.'],
  lv: ['Laura B.', 'Jānis O.', 'Anna K.', 'Mārtiņš L.', 'Elīna Z.', 'Roberts P.'],
  lt: ['Gabija K.', 'Lukas P.', 'Austėja J.', 'Matas V.', 'Emilija S.', 'Jonas B.'],
  el: ['Μαρία Π.', 'Γιώργος Κ.', 'Ελένη Δ.', 'Νίκος Α.', 'Κατερίνα Μ.', 'Δημήτρης Σ.'],
  bg: ['Мария И.', 'Георги П.', 'Елена Д.', 'Иван С.', 'Десислава К.', 'Николай Т.'],
  ms: ['Nurul A.', 'Ahmad F.', 'Siti N.', 'Hafiz H.', 'Farah Z.', 'Amir R.'],
  id: ['Putri S.', 'Budi H.', 'Dewi L.', 'Agus P.', 'Ayu W.', 'Rizky S.'],
  vi: ['Linh N.', 'Minh T.', 'Trang P.', 'Huy L.', 'Mai H.', 'Tuấn V.'],
  ja: ['佐藤様', '鈴木様', '高橋様', '田中様', '伊藤様', '渡辺様'],
  'zh-HK': ['陳小姐', '黃先生', '李小姐', '張先生', '林小姐', '王先生'],
  'zh-TW': ['林小姐', '陳先生', '王小姐', '張先生', '李小姐', '吳先生'],
  ko: ['김*연', '이*준', '박*은', '최*호', '정*아', '강*민'],
  th: ['สมศรี ก.', 'สมชาย ร.', 'นภา ส.', 'ธนากร ป.', 'ปิยะนุช ว.', 'วีระพงษ์ ท.'],
  ar: ['فاطمة ع.', 'محمد س.', 'مريم ح.', 'أحمد ك.', 'نورة م.', 'خالد ر.'],
  'ar-EG': ['منة ع.', 'محمد ح.', 'ياسمين س.', 'أحمد م.', 'سارة ف.', 'عمر ك.'],
  'ar-JO': ['رنا ع.', 'محمد س.', 'لينا ح.', 'أحمد ك.', 'سارة م.', 'خالد ر.'],
  he: ['נועה כ.', 'יוסי ל.', 'מאיה א.', 'איתי ש.', 'תמר ב.', 'דניאל מ.'],
  tr: ['Ayşe K.', 'Mehmet Y.', 'Zeynep D.', 'Emre Ç.', 'Elif A.', 'Burak Ş.'],
  is: ['Guðrún J.', 'Jón S.', 'Anna K.', 'Sigurður B.', 'Katrín Þ.', 'Ólafur G.'],
  sr: ['Jelena P.', 'Marko J.', 'Milica N.', 'Nikola S.', 'Ana M.', 'Stefan Đ.'],
  ru: ['Анна С.', 'Дмитрий К.', 'Алина Б.', 'Артём Н.', 'Дарья М.', 'Тимур А.'],
  uk: ['Олена К.', 'Андрій М.', 'Марія Ш.', 'Тарас Б.', 'Ірина Л.', 'Олег П.'],
  kk: ['Айгерім С.', 'Нұрлан Б.', 'Әсел Қ.', 'Ерлан Т.', 'Дана М.', 'Арман Ж.'],
  uz: ['Dilnoza K.', 'Jasur T.', 'Madina R.', 'Bekzod S.', 'Nilufar A.', 'Sardor M.'],
  az: ['Aysel M.', 'Elvin H.', 'Leyla Ə.', 'Rauf Q.', 'Nərmin S.', 'Tural İ.'],
  ka: ['ნინო ბ.', 'გიორგი ქ.', 'მარიამ ლ.', 'ლუკა ჩ.', 'ანა მ.', 'დავით გ.'],
  hy: ['Անի Հ.', 'Արամ Պ.', 'Մարիամ Ս.', 'Դավիթ Կ.', 'Լիլիթ Մ.', 'Տիգրան Ա.'],
  mn: ['Сараа Б.', 'Батбаяр Д.', 'Номин Г.', 'Тэмүүлэн О.', 'Ану Э.', 'Ганзориг Ц.'],
  hi: ['प्रिया श.', 'राहुल व.', 'अंजलि म.', 'अमित क.', 'नेहा ग.', 'रोहन स.'],
  bn: ['তানিয়া র.', 'রাকিব হ.', 'নুসরাত জ.', 'সাকিব আ.', 'ফারহানা ক.', 'আরিফ ম.'],
  ur: ['عائشہ خ.', 'علی ر.', 'فاطمہ ن.', 'حمزہ ا.', 'زینب م.', 'بلال ش.'],
  ne: ['सीता श.', 'राम थ.', 'अनिता ग.', 'सुमन क.', 'प्रिया र.', 'बिकास ब.'],
  sq: ['Arta H.', 'Ardit K.', 'Elira M.', 'Erion B.', 'Jonida D.', 'Klevis P.'],
  bs: ['Amra H.', 'Emir K.', 'Lejla S.', 'Adnan M.', 'Selma B.', 'Haris D.'],
  mk: ['Ана С.', 'Марко Т.', 'Елена Ј.', 'Стефан П.', 'Марија Н.', 'Филип К.'],
  ca: ['Laia P.', 'Jordi M.', 'Núria G.', 'Pau F.', 'Marta S.', 'Arnau C.'],
  sw: ['Neema M.', 'Juma A.', 'Amani K.', 'Baraka O.', 'Rehema S.', 'Hamisi J.'],
  si: ['නිමාලි ප.', 'කසුන් ද.', 'ඉෂාරා ස.', 'චමින්ද ර.', 'හංසි ග.', 'නුවන් ක.'],
  ta: ['பிரியா க.', 'கார்த்திக் ர.', 'அனிதா ச.', 'அருண் ம.', 'கவிதா வ.', 'விஜய் த.'],
  km: ['សុភា ក.', 'វិចិត្រ ស.', 'ស្រីនាង ម.', 'ដារ៉ា ព.', 'ចាន់ធី ហ.', 'សុខា រ.'],
  lo: ['ນ້ອຍ ສ.', 'ສົມພອນ ກ.', 'ແກ້ວ ພ.', 'ບຸນມີ ວ.', 'ດາວ ຄ.', 'ສົມສັກ ດ.'],
  am: ['ሔለን ተ.', 'ዮናስ ገ.', 'ማርታ አ.', 'ዳዊት በ.', 'ሰላም ኃ.', 'ሚካኤል ደ.'],
}

/** The six names for a locale: its own list, else its language's, else the UK's. */
export function namesFor(locale: string): Six {
  const l = locale || 'en-GB'
  return NAMES[l] ?? NAMES[l.split('-')[0]] ?? NAMES.en
}

/** Every name list, for the check scripts (an English sample name on a non-English page fails). */
export const SAMPLE_NAMES: Readonly<Record<string, Six>> = NAMES
