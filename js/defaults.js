// Domains, tracker types and the starting configuration. Every item here is
// only a starting point: the user can rename, switch off or delete all of it.

export const DOMAINS = [
  { id: 'fit', label: 'כושר' },
  { id: 'health', label: 'בריאות' },
  { id: 'learn', label: 'לימוד' },
  { id: 'habits', label: 'הרגלים' },
  { id: 'soul', label: 'נפש' },
];

export const TYPES = {
  check: 'וי/איקס',
  number: 'מספר',
  counter: 'מונה',
  hours: 'שעות',
  minutes: 'דקות',
  daily: 'לימוד יומי',
  track: 'מסלול לימוד',
  goal: 'יעד עד תאריך',
  activity: 'אימון',
  scale5: 'דירוג 1–5',
  text: 'טקסט',
};

export const TYPES_BY_DOMAIN = {
  fit: ['check', 'number', 'counter', 'minutes', 'activity', 'goal'],
  health: ['check', 'number', 'counter', 'hours', 'minutes', 'goal'],
  learn: ['daily', 'track', 'minutes', 'check', 'goal'],
  habits: ['check', 'number', 'counter', 'minutes', 'goal'],
  soul: ['check', 'scale5', 'text', 'counter'],
};

/** How often a check item is due. 'week' goes with t.times. */
export const FREQS = [['day', 'כל יום'], ['alt', 'פעם ביומיים'], ['week', 'כל שבוע']];

/** Sefaria daily-learning calendars: [key used by the API, Hebrew label]. */
export const SEFARIA_SOURCES = [
  ['Daf Yomi', 'דף יומי'],
  ['Daily Mishnah', 'משנה יומית'],
  ['Halakhah Yomit', 'הלכה יומית'],
  ['Daily Rambam', 'רמב״ם יומי'],
  ['Daily Rambam (3 Chapters)', 'רמב״ם 3 פרקים'],
  ['929', '929'],
  ['Tanakh Yomi', 'תנ״ך יומי'],
  ['Tanya Yomi', 'תניא יומי'],
  ['Arukh HaShulchan Yomi', 'ערוך השולחן היומי'],
  ['Yerushalmi Yomi', 'ירושלמי יומי'],
  ['Daf a Week', 'דף השבוע'],
  ['Chok LeYisrael', 'חק לישראל'],
];

/** Cities with Hebcal (GeoNames) ids, checked against the Hebcal API. */
export const CITIES = [
  [281184, 'ירושלים'], [293397, 'תל אביב'], [294801, 'חיפה'], [295530, 'באר שבע'],
  [295514, 'בני ברק'], [293918, 'פתח תקווה'], [293788, 'רמת גן'], [295629, 'אשדוד'],
  [294071, 'נתניה'], [295432, 'בית שמש'], [293703, 'ראשון לציון'], [282926, 'מודיעין'],
  [293322, 'טבריה'], [293100, 'צפת'],
];

export const HEALTH_KEYS = [['steps', 'צעדים'], ['sleep', 'שינה']];

const T = (o) => ({
  unit: '', goal: null, period: 'day', step: 1, decimals: 0, source: 'manual', healthKey: '',
  onHome: false, homeChart: false, checkin: false, active: true, deleted: false, ...o,
});

export function defaultConfig() {
  return {
    v: 1,
    t: 0,
    trackers: [
      // כושר
      T({ id: 'activity', domain: 'fit', name: 'ריצה / הליכה / אופניים', type: 'activity', unit: 'ק״מ', goal: 15, period: 'week', decimals: 1 }),
      T({ id: 'steps', domain: 'fit', name: 'צעדים', type: 'number', unit: 'צעדים', goal: 8000, step: 500, source: 'health', healthKey: 'steps', onHome: true, checkin: true }),
      // בריאות
      T({ id: 'water', domain: 'health', name: 'מים', type: 'counter', unit: 'כוסות', goal: 8, onHome: true, checkin: true }),
      T({ id: 'sleep', domain: 'health', name: 'שינה', type: 'hours', unit: 'שעות', goal: 7, step: 10, source: 'health', healthKey: 'sleep', onHome: true, checkin: true }),
      T({ id: 'weight', domain: 'health', name: 'משקל', type: 'number', unit: 'ק״ג', step: 0.1, decimals: 1, checkin: true, homeChart: true }),
      T({ id: 'measure', domain: 'health', name: 'היקף מותניים', type: 'number', unit: 'ס״מ', step: 0.5, decimals: 1, active: false }),
      // לימוד
      T({ id: 'dafyomi', domain: 'learn', name: 'דף יומי', type: 'daily', auto: 'Daf Yomi' }),
      T({ id: 'mishna', domain: 'learn', name: 'משנה יומית', type: 'daily', auto: 'Daily Mishnah' }),
      T({ id: 'halacha', domain: 'learn', name: 'הלכה יומית', type: 'daily', auto: 'Halakhah Yomit' }),
      T({ id: 'masechet', domain: 'learn', name: 'מסכת סוכה', type: 'track', unit: 'דפים', total: 55, onHome: true }),
      T({ id: 'book', domain: 'learn', name: 'ספר: הרגלים אטומיים', type: 'track', unit: 'עמ׳', total: 320 }),
      T({ id: 'course', domain: 'learn', name: 'קורס', type: 'track', unit: 'שיעורים', total: 12 }),
      T({ id: 'study', domain: 'learn', name: 'זמן לימוד', type: 'minutes', unit: 'דקות' }),
      // הרגלים ויעדים
      T({ id: 'h_morning', domain: 'habits', name: 'התעמלות בוקר', type: 'check' }),
      T({ id: 'h_read', domain: 'habits', name: 'קריאה לפני השינה', type: 'check' }),
      T({ id: 'h_screen', domain: 'habits', name: 'בלי מסך אחרי 23:00', type: 'check' }),
      T({ id: 'h_bed', domain: 'habits', name: 'שינה עד 23:30', type: 'check' }),
      T({ id: 'g_weight', domain: 'habits', name: 'משקל 75 ק״ג', type: 'goal', target: 75, link: 'weight', deadline: '2027-04-01' }),
      T({ id: 'g_run', domain: 'habits', name: '100 ק״מ ריצה', type: 'goal', target: 100, link: 'activity', deadline: '2026-12-31', start: null, since: '2026-12-01' }),
      // חשבון נפש
      T({ id: 's_shacharit', domain: 'soul', group: 'g_tefila', name: 'שחרית', type: 'check' }),
      T({ id: 's_mincha', domain: 'soul', group: 'g_tefila', name: 'מנחה', type: 'check' }),
      T({ id: 's_arvit', domain: 'soul', group: 'g_tefila', name: 'ערבית', type: 'check' }),
      T({ id: 's_brachot', domain: 'soul', group: 'g_mitzvot', name: 'ברכות בכוונה', type: 'check' }),
      T({ id: 's_tzedaka', domain: 'soul', group: 'g_mitzvot', name: 'צדקה', type: 'check' }),
      T({ id: 's_chesed', domain: 'soul', group: 'g_mitzvot', name: 'מעשה חסד אחד', type: 'check' }),
      T({ id: 's_kriat', domain: 'soul', group: 'g_mitzvot', name: 'קריאת שמע שעל המיטה', type: 'check' }),
      T({ id: 'm_lashon', domain: 'soul', name: 'שמירת הלשון', type: 'scale5' }),
      T({ id: 'm_savlanut', domain: 'soul', name: 'סבלנות ומניעת כעס', type: 'scale5' }),
      T({ id: 'm_anava', domain: 'soul', name: 'ענווה', type: 'scale5' }),
      T({ id: 'm_simcha', domain: 'soul', name: 'שמחה והכרת הטוב', type: 'scale5' }),
      T({ id: 'x_good', domain: 'soul', name: 'במה הצלחתי היום', type: 'text' }),
      T({ id: 'x_better', domain: 'soul', name: 'במה אני רוצה להשתפר מחר', type: 'text' }),
    ],
    groups: [
      { id: 'g_tefila', title: 'תפילות', deleted: false },
      { id: 'g_mitzvot', title: 'מצוות והנהגות', deleted: false },
    ],
    areas: [
      { id: 'a_health', name: 'בריאות', deleted: false },
      { id: 'a_learn', name: 'לימוד', deleted: false },
      { id: 'a_family', name: 'משפחה', deleted: false },
      { id: 'a_work', name: 'עבודה', deleted: false },
    ],
    settings: {
      city: { id: 281184, name: 'ירושלים' },
      email: { enabled: true, offset: 90 },
      noShabbat: true,
      notifications: [
        { id: 'n_checkin', kind: 'checkin', title: 'סיכום ערב', body: 'דקה אחת לסכם את היום', time: '21:30', days: [0, 1, 2, 3, 4, 5, 6], onlyIfEmpty: true, active: true },
      ],
    },
  };
}
