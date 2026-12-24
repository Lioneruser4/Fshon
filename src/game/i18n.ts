export type LangCode = 'tr' | 'az' | 'en';

export const LANG_LABELS: Record<LangCode, string> = {
  tr: 'Türkçe',
  az: 'Azərbaycanca',
  en: 'English',
};

export function detectLanguage(telegramLang?: string | null): LangCode {
  const pick = (raw?: string | null): LangCode | null => {
    if (!raw) return null;
    const code = raw.toLowerCase().trim();
    if (code.startsWith('az')) return 'az';
    if (code.startsWith('tr')) return 'tr';
    if (code.startsWith('en')) return 'en';
    return null;
  };
  return pick(telegramLang) ?? pick(typeof navigator !== 'undefined' ? navigator.language : null) ?? 'tr';
}

export interface TranslationPack {
  tagline: string;
  play: string;
  loginTitle: string;
  loginPlaceholder: string;
  loginBtn: string;
  loginHint: string;
  hintFeed: string;
  hintZoom: string;
  hintEgg: string;
  hintTrash: string;
  rotateHint: string;
  balance: string;
  fish: string;
  eggs: string;
  hungry: string;
  hide: string;
  show: string;
  tabShop: string;
  tabFoods: string;
  tabDecor: string;
  tabCases: string;
  tabWheel: string;
  tabEggs: string;
  tabTank: string;
  tabStats: string;
  statsTitle: string;
  shopTitle: string;
  shopCaseNote: string;
  foodsTitle: string;
  decorTitle: string;
  casesTitle: string;
  eggsTitle: string;
  tankTitle: string;
  tankUpgradeTitle: string;
  tankLevel: string;
  tankMax: string;
  tankUpgradeBtn: string;
  capacity: string;
  buy: string;
  sell: string;
  feed: string;
  hatch: string;
  sellAll: string;
  selected: string;
  select: string;
  ownedInTank: string;
  placeInTank: string;
  lit: string;
  plain: string;
  openCase: string;
  caseFishTag: string;
  caseFoodTag: string;
  caseOnlyBadge: string;
  lifespan: string;
  eggValue: string;
  size: string;
  value: string;
  hp: string;
  hunger: string;
  noEggs: string;
  rescueTitle: string;
  rescueDesc: string;
  rescueBtn: string;
  cleanupTitle: string;
  trashEaten: string;
  trashStarved: string;
  discardTrash: string;
  menuTitle: string;
  permanentActive: string;
  soldStat: string;
  casesStat: string;
  cleanedStat: string;
  backupDownload: string;
  backupUpload: string;
  resume: string;
  home: string;
  wheelTitle: string;
  wheelSubtitle: string;
  wheelBet: string;
  wheelSpin: string;
  wheelSpinning: string;
  wheelWin: string;
  wheelLose: string;
  wheelRuleNote: string;
  close: string;
  skip: string;
  fast: string;
  openAgain: string;
  addToTank: string;
  quickSell: string;
  claimFood: string;
  languageLabel: string;
  moveDecor: string;
}

const TR: TranslationPack = {
  tagline: 'CANLI 3D AKVARYUM',
  play: 'Oyna',
  loginTitle: 'Kalıcı Oyuncu Girişi',
  loginPlaceholder: 'Adını yaz...',
  loginBtn: 'Giriş Yap ve Oyna',
  loginHint: 'Bu isim ve akvaryumun cihazında kalıcı olarak saklanır; bir daha sorulmaz.',
  hintFeed: 'Dokun: Yem At',
  hintZoom: 'Tekerlek / İki Parmak: Yakınlaştır',
  hintEgg: 'Yumurtaya Tıkla: Topla',
  hintTrash: 'Ölü Balığa Tıkla: Çöpe At',
  rotateHint: 'En iyi görünüm için telefonu yan çevirin',
  balance: 'BAKİYE',
  fish: 'BALIK',
  eggs: 'YUMURTA',
  hungry: 'aç',
  hide: 'Gizle',
  show: 'Göster',
  tabShop: 'Balıklar',
  tabFoods: 'Yemler',
  tabDecor: 'Eşyalar',
  tabCases: 'Kasalar',
  tabWheel: 'Çark',
  tabEggs: 'Yumurtalar',
  tabTank: 'Akvaryum',
  tabStats: 'Tablo',
  statsTitle: 'Akvaryum Değer & Balık Tablosu',
  shopTitle: 'Balık Mağazası',
  shopCaseNote: 'Nadir ve Altın ★ özel balıklar sadece kasalardan çıkar!',
  foodsTitle: 'Yem Mağazası & Seçimi',
  decorTitle: 'Akvaryum Eşyaları & Büyütme',
  casesTitle: 'Balık & Yem Kasaları',
  eggsTitle: 'Yumurtalar',
  tankTitle: 'Akvaryumum',
  tankUpgradeTitle: 'Akvaryum Boyutu',
  tankLevel: 'Seviye',
  tankMax: 'Maksimum Seviye',
  tankUpgradeBtn: 'Büyüt',
  capacity: 'Kapasite',
  buy: 'Satın Al',
  sell: 'Sat',
  feed: 'Besle',
  hatch: 'Çatlat',
  sellAll: 'Tümünü Sat',
  selected: 'Seçili',
  select: 'Seç',
  ownedInTank: 'Akvaryumda (Gizle)',
  placeInTank: 'Akvaryuma Koy',
  lit: 'Işıklı',
  plain: 'Sade',
  openCase: 'Kasayı Aç',
  caseFishTag: 'BALIK KASASI',
  caseFoodTag: 'YEM KASASI',
  caseOnlyBadge: 'Kasa Özel',
  lifespan: 'Ömür',
  eggValue: 'Yumurta',
  size: 'Boyut',
  value: 'Değer',
  hp: 'Can',
  hunger: 'Tokluk',
  noEggs: 'Henüz yumurta yok. Balıklar beslendikçe zamanla yumurta bırakır.',
  rescueTitle: 'Akvaryumda balık kalmadı!',
  rescueDesc: 'Her zaman ücretsiz 5 sade balık alıp yeniden başlayabilirsin.',
  rescueBtn: 'Ücretsiz 5 Sade Balık Al',
  cleanupTitle: 'Temizlenecek Ölü / Yenmiş Balıklar',
  trashEaten: 'Yenmiş',
  trashStarved: 'Açlıktan',
  discardTrash: 'Çöpe At',
  menuTitle: 'Menü',
  permanentActive: 'Kalıcı Kayıt Aktif',
  soldStat: 'Satılan',
  casesStat: 'Kasa',
  cleanedStat: 'Temizlenen',
  backupDownload: 'Yedek İndir',
  backupUpload: 'Yedek Yükle',
  resume: 'Devam Et',
  home: 'Ana Ekran',
  wheelTitle: 'Şans Para Çarkı',
  wheelSubtitle: 'Süresiz çevirme · 1x · 1.5x · 2x · 3x · 5x · 10x · 5SPIN · 100x ★',
  wheelBet: 'Bahis',
  wheelSpin: 'Çarkı Çevir',
  wheelSpinning: 'Dönüyor...',
  wheelWin: 'Tebrikler! Kazandın:',
  wheelLose: '0x geldi — bu sefer olmadı!',
  wheelRuleNote: 'Süresiz çevirme · Şansını dene · 5SPIN & dev ödüller ★',
  close: 'Kapat',
  skip: 'Atla',
  fast: 'Hızlı',
  openAgain: 'Tekrar Aç',
  addToTank: 'Akvaryuma Ekle',
  quickSell: 'Hemen Sat',
  claimFood: 'Yem Deposuna Ekle',
  languageLabel: 'Dil',
  moveDecor: 'Eşya Taşı',
};

const AZ: TranslationPack = {
  tagline: 'CANLI 3D AKVARİUM',
  play: 'Oyna',
  loginTitle: 'Daimi Oyunçu Girişi',
  loginPlaceholder: 'Adını yaz...',
  loginBtn: 'Daxil Ol və Oyna',
  loginHint: 'Bu ad və akvariumun cihazında daimi saxlanılır; bir daha soruşulmur.',
  hintFeed: 'Toxun: Yem At',
  hintZoom: 'Təkər / İki Barmaq: Yaxınlaşdır',
  hintEgg: 'Yumurtaya Bas: Yığ',
  hintTrash: 'Ölü Balığa Bas: Zibilə At',
  rotateHint: 'Ən yaxşı görünüş üçün telefonu yan çevirin',
  balance: 'BALANS',
  fish: 'BALIQ',
  eggs: 'YUMURTA',
  hungry: 'ac',
  hide: 'Gizlət',
  show: 'Göstər',
  tabShop: 'Balıqlar',
  tabFoods: 'Yemlər',
  tabDecor: 'Əşyalar',
  tabCases: 'Kasalar',
  tabWheel: 'Çarx',
  tabEggs: 'Yumurtalar',
  tabTank: 'Akvarium',
  tabStats: 'Cədvəl',
  statsTitle: 'Akvarium Dəyər & Balıq Cədvəli',
  shopTitle: 'Balıq Mağazası',
  shopCaseNote: 'Nadir və Qızıl ★ xüsusi balıqlar yalnız kasalardan çıxır!',
  foodsTitle: 'Yem Mağazası və Seçimi',
  decorTitle: 'Akvarium Əşyaları və Böyütmə',
  casesTitle: 'Balıq və Yem Kasaları',
  eggsTitle: 'Yumurtalar',
  tankTitle: 'Akvariumum',
  tankUpgradeTitle: 'Akvarium Ölçüsü',
  tankLevel: 'Səviyyə',
  tankMax: 'Maksimum Səviyyə',
  tankUpgradeBtn: 'Böyüt',
  capacity: 'Tutum',
  buy: 'Satın Al',
  sell: 'Sat',
  feed: 'Yedirt',
  hatch: 'Çıxart',
  sellAll: 'Hamısını Sat',
  selected: 'Seçildi',
  select: 'Seç',
  ownedInTank: 'Akvariumda (Gizlət)',
  placeInTank: 'Akvariuma Qoy',
  lit: 'İşıqlı',
  plain: 'Sadə',
  openCase: 'Kasanı Aç',
  caseFishTag: 'BALIQ KASASI',
  caseFoodTag: 'YEM KASASI',
  caseOnlyBadge: 'Kasa Xüsusi',
  lifespan: 'Ömür',
  eggValue: 'Yumurta',
  size: 'Ölçü',
  value: 'Dəyər',
  hp: 'Can',
  hunger: 'Toxluq',
  noEggs: 'Hələ yumurta yoxdur. Balıqlar yedikcə yumurta qoyur.',
  rescueTitle: 'Akvariumda balıq qalmadı!',
  rescueDesc: 'Hər zaman pulsuz 5 sadə balıq götürüb yenidən başlaya bilərsən.',
  rescueBtn: 'Pulsuz 5 Sadə Balıq Al',
  cleanupTitle: 'Təmizlənəcək Ölü / Yeyilmiş Balıqlar',
  trashEaten: 'Yeyilmiş',
  trashStarved: 'Aclıqdan',
  discardTrash: 'Zibilə At',
  menuTitle: 'Menyu',
  permanentActive: 'Daimi Yaddaş Aktiv',
  soldStat: 'Satılan',
  casesStat: 'Kasa',
  cleanedStat: 'Təmizlənən',
  backupDownload: 'Ehtiyat Yüklə',
  backupUpload: 'Ehtiyat Bərpa Et',
  resume: 'Davam Et',
  home: 'Ana Ekran',
  wheelTitle: 'Şans Pul Çarxı',
  wheelSubtitle: 'Limitsiz fırlatma · 1x · 1.5x · 2x · 3x · 5x · 10x · 5SPIN · 100x ★',
  wheelBet: 'Mərc',
  wheelSpin: 'Çarxı Fırlat',
  wheelSpinning: 'Fırlanır...',
  wheelWin: 'Təbriklər! Qazandın:',
  wheelLose: '0x çıxdı — bu dəfə alınmadı!',
  wheelRuleNote: 'Limitsiz · Şansını sına · 5SPIN & böyük mükafatlar ★',
  close: 'Bağla',
  skip: 'Keç',
  fast: 'Sürətli',
  openAgain: 'Yenidən Aç',
  addToTank: 'Akvariuma Əlavə Et',
  quickSell: 'Dərhal Sat',
  claimFood: 'Yem Anbarına Əlavə Et',
  languageLabel: 'Dil',
  moveDecor: 'Əşya Daşı',
};

const EN: TranslationPack = {
  tagline: 'LIVE 3D AQUARIUM',
  play: 'Play',
  loginTitle: 'Permanent Player Login',
  loginPlaceholder: 'Enter your name...',
  loginBtn: 'Sign In & Play',
  loginHint: 'Your name and aquarium stay saved on this device permanently.',
  hintFeed: 'Tap: Drop Food',
  hintZoom: 'Wheel / Pinch: Zoom',
  hintEgg: 'Tap Egg: Collect',
  hintTrash: 'Tap Dead Fish: Discard',
  rotateHint: 'Rotate your phone to landscape for best view',
  balance: 'BALANCE',
  fish: 'FISH',
  eggs: 'EGGS',
  hungry: 'hungry',
  hide: 'Hide',
  show: 'Show',
  tabShop: 'Fish',
  tabFoods: 'Foods',
  tabDecor: 'Decor',
  tabCases: 'Cases',
  tabWheel: 'Wheel',
  tabEggs: 'Eggs',
  tabTank: 'My Tank',
  tabStats: 'Table',
  statsTitle: 'Aquarium Value & Fish Table',
  shopTitle: 'Fish Shop',
  shopCaseNote: 'Rare & Gold ★ exclusive fish drop only from Cases!',
  foodsTitle: 'Food Shop & Selection',
  decorTitle: 'Decorations & Tank Upgrade',
  casesTitle: 'Fish & Food Cases',
  eggsTitle: 'Eggs',
  tankTitle: 'My Aquarium',
  tankUpgradeTitle: 'Tank Size',
  tankLevel: 'Level',
  tankMax: 'Max Level',
  tankUpgradeBtn: 'Upgrade',
  capacity: 'Capacity',
  buy: 'Buy',
  sell: 'Sell',
  feed: 'Feed',
  hatch: 'Hatch',
  sellAll: 'Sell All',
  selected: 'Active',
  select: 'Select',
  ownedInTank: 'Placed (Hide)',
  placeInTank: 'Place in Tank',
  lit: 'Lit',
  plain: 'Plain',
  openCase: 'Open Case',
  caseFishTag: 'FISH CASE',
  caseFoodTag: 'FOOD CASE',
  caseOnlyBadge: 'Case Only',
  lifespan: 'Lifespan',
  eggValue: 'Egg',
  size: 'Size',
  value: 'Value',
  hp: 'HP',
  hunger: 'Hunger',
  noEggs: 'No eggs yet. Well-fed fish lay eggs over time.',
  rescueTitle: 'Your tank is empty!',
  rescueDesc: 'You can always claim 5 free starter fish anytime.',
  rescueBtn: 'Claim 5 Free Starter Fish',
  cleanupTitle: 'Dead / Half-Eaten Fish to Clean',
  trashEaten: 'Eaten',
  trashStarved: 'Starved',
  discardTrash: 'Discard',
  menuTitle: 'Menu',
  permanentActive: 'Permanent Save Active',
  soldStat: 'Sold',
  casesStat: 'Cases',
  cleanedStat: 'Cleaned',
  backupDownload: 'Export Backup',
  backupUpload: 'Import Backup',
  resume: 'Resume',
  home: 'Home',
  wheelTitle: 'Fortune Money Wheel',
  wheelSubtitle: 'Unlimited spins · 1x · 1.5x · 2x · 3x · 5x · 10x · 5SPIN · 100x ★',
  wheelBet: 'Bet',
  wheelSpin: 'Spin Wheel',
  wheelSpinning: 'Spinning...',
  wheelWin: 'Congrats! You won:',
  wheelLose: 'Landed on 0x — better luck next spin!',
  wheelRuleNote: 'Unlimited spins · Try your luck · 5SPIN & mega prizes ★',
  close: 'Close',
  skip: 'Skip',
  fast: 'Fast',
  openAgain: 'Open Again',
  addToTank: 'Add to Tank',
  quickSell: 'Quick Sell',
  claimFood: 'Add to Pantry',
  languageLabel: 'Language',
  moveDecor: 'Move Decor',
};

export const I18N: Record<LangCode, TranslationPack> = { tr: TR, az: AZ, en: EN };

export function getText(lang: LangCode): TranslationPack {
  return I18N[lang] ?? TR;
}

const RARITY_LOC: Record<LangCode, Record<'common' | 'rare' | 'epic' | 'legendary' | 'gold', string>> = {
  tr: { common: 'Yaygın', rare: 'Nadir', epic: 'Epik', legendary: 'Efsanevi', gold: 'Özel ★' },
  az: { common: 'Adi', rare: 'Nadir', epic: 'Epik', legendary: 'Əfsanəvi', gold: 'Xüsusi ★' },
  en: { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', gold: 'Special ★' },
};

const TEMP_LOC: Record<LangCode, Record<'peaceful' | 'shark', string>> = {
  tr: { peaceful: 'Barışçıl', shark: 'Köpekbalığı' },
  az: { peaceful: 'Sülhsevər', shark: 'Köpəkbalığı' },
  en: { peaceful: 'Peaceful', shark: 'Shark' },
};

export function rarityLabel(
  id: 'common' | 'rare' | 'epic' | 'legendary' | 'gold',
  lang: LangCode
): string {
  return RARITY_LOC[lang]?.[id] ?? RARITY_LOC.tr[id];
}

export function temperamentLabel(id: 'peaceful' | 'shark', lang: LangCode): string {
  return TEMP_LOC[lang]?.[id] ?? TEMP_LOC.tr[id];
}

export function formatHoursLoc(hours: number, lang: LangCode): string {
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    if (lang === 'en') return `${mins}m`;
    if (lang === 'az') return `${mins} dəq`;
    return `${mins} dk`;
  }
  if (hours >= 24) {
    const days = hours / 24;
    const num = Number.isInteger(days) ? `${days}` : `${days.toFixed(1)}`;
    if (lang === 'en') return `${num}d`;
    return `${num} gün`;
  }
  const h = Math.floor(hours);
  const remMin = Math.round((hours - h) * 60);
  if (remMin >= 5 && remMin < 55) {
    if (lang === 'en') return `${h}h ${remMin}m`;
    if (lang === 'az') return `${h}s ${remMin}d`;
    return `${h}s ${remMin}dk`;
  }
  const rounded = Math.round(hours);
  if (lang === 'en') return `${rounded}h`;
  if (lang === 'az') return `${rounded} saat`;
  return `${rounded} saat`;
}

