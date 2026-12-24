import { t, getCurrentLanguage } from '../i18n.js';
import { BookOpenIcon, ListenIcon, HadithIcon, ClockIcon, ShieldIcon, BeadsIcon, ChevronRightIcon, QuizIcon, BookmarkIcon, QiblaIcon, UsersIcon, QuranIcon, SparklesIcon, CalendarIcon } from './Icons.js';
import { fetchWithRetry } from '../utils/fetchUtils.js';
import { fetchQuranEncListCached } from '../utils/quranEncCache.js';
import { linkifySource, sourceLineHtml } from '../utils/sourceLink.js';

// --- HELPER FUNCTIONS ---
const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parseStored = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t('greetingMorning');
    if (hour < 18) return t('greetingAfternoon');
    return t('greetingEvening');
};

const getHijriDate = async () => {
    const CACHE_KEY = `hijri_date_${getCurrentLanguage()}`;
    const cachedData = localStorage.getItem(CACHE_KEY);
    const now = new Date();
    const today = now.toISOString().split('T')[0];

    if (cachedData) {
        const { date, hijri } = parseStored(CACHE_KEY) || {};
        if (date === today) return hijri;
    }

    try {
        const response = await fetchWithRetry(`https://api.aladhan.com/v1/gToH?date=${now.getDate()}-${now.getMonth()+1}-${now.getFullYear()}`);
        const data = await response.json();
        if (data.code === 200) {
            const hijri = data.data.hijri;
            const formattedHijri = `${hijri.day} ${hijri.month[getCurrentLanguage() === 'ar' ? 'ar' : 'en']} ${hijri.year} ${t('hijriSuffix')}`;
            localStorage.setItem(CACHE_KEY, JSON.stringify({ date: today, hijri: formattedHijri }));
            return formattedHijri;
        }
        return null;
    } catch (e) {
        console.error("Failed to fetch Hijri date:", e);
        return null;
    }
};

const getPrayerTimes = async () => {
    const location = parseStored('prayerLocation');
    if (!location || (!location.city && !location.lat)) return null;

    const CACHE_KEY = `prayer_times_v3_${location.lat && location.lon ? `${location.lat},${location.lon}` : location.city}`;
    const cachedData = localStorage.getItem(CACHE_KEY);
    const today = new Date().toISOString().split('T')[0];

    if (cachedData) {
        const { date, times } = parseStored(CACHE_KEY) || {};
        if (date === today) return times;
    }

    try {
        // Same state/logic as the Prayer page: saved coords win over a
        // placeholder city name ("Current Location"), Morocco method 21.
        const method = /morocco|maroc|المغرب/i.test(location.country || '') || location.country_code === 'ma'
            || (location.lat >= 27.6 && location.lat <= 35.9 && location.lon >= -17.1 && location.lon <= -1.0) ? 21 : 2;
        const url = location.lat && location.lon
            ? `https://api.aladhan.com/v1/timings?latitude=${location.lat}&longitude=${location.lon}&method=${method}`
            : `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(location.city)}&country=${encodeURIComponent(location.country || '')}&method=${method}`;
        const response = await fetchWithRetry(url);
        const data = await response.json();
        if (data.code === 200) {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ date: today, times: data.data }));
            return data.data;
        }
        return null;
    } catch (e) {
        console.error("Failed to fetch prayer times:", e);
        return null;
    }
};

// Ayah counts per surah, to map a global ayah number to surah:ayah.
const AYAH_COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const dayOfYear = () => {
    const start = new Date(new Date().getFullYear(), 0, 0);
    return Math.floor((new Date() - start) / 86400000);
};

// Verse of the day from QuranEnc (IslamHouse terms: full text verbatim,
// attribution shown, free, latest version live, errors to
// admin@islamhouse.com).
const getDailyAyah = async () => {
    const today = new Date().toISOString().split('T')[0];
    const translationKey = localStorage.getItem('quranenc_translation') || 'english_rwwad';
    const CACHE_KEY = 'daily_ayah_quranenc';
    try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
        if (cached?.date === today && cached?.key === translationKey) return cached.ayah;
    } catch (e) {}
    try {
        let n = (dayOfYear() * 137) % 6236 + 1;
        let surahNumber = 1;
        while (n > AYAH_COUNTS[surahNumber - 1]) { n -= AYAH_COUNTS[surahNumber - 1]; surahNumber++; }
        const [ayaRes, list] = await Promise.all([
            fetchWithRetry(`https://quranenc.com/api/v1/translation/aya/${translationKey}/${surahNumber}/${n}`),
            fetchQuranEncListCached(fetchWithRetry).catch(() => []),
        ]);
        const ayaData = await ayaRes.json();
        const r = ayaData.result;
        if (!r) return null;
        let attribution = null;
        let direction = 'ltr';
        if (list?.length) {
            const meta = list.find(tr => tr.key === translationKey);
            if (meta) {
                const name = (meta.title || '').split(' - ').slice(1).join(' - ') || meta.title;
                attribution = `${name}, version ${meta.version}. Source: QuranEnc.com`;
                direction = meta.direction || 'ltr';
            }
        }
        const ayah = {
            arabic: r.arabic_text,
            text: r.translation,
            footnotes: r.footnotes || '',
            surahNumber,
            numberInSurah: n,
            attribution,
            direction,
        };
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ date: today, key: translationKey, ayah })); } catch (e) {}
        return ayah;
    } catch (e) {
        console.error("Failed to fetch daily ayah:", e);
        return null;
    }
};

// Hadith of the day from HadeethEnc, rotating through Virtues & Manners
// (category 5). Same IslamHouse terms; Source: HadeethEnc.com shown.
const getDailyHadith = async () => {
    const today = new Date().toISOString().split('T')[0];
    const ui = getCurrentLanguage();
    const lang = ['en', 'fr', 'es', 'ar'].includes(localStorage.getItem('hadeethenc_lang'))
        ? localStorage.getItem('hadeethenc_lang')
        : (['en', 'fr', 'es', 'ar'].includes(ui) ? ui : 'en');
    const CACHE_KEY = 'daily_hadith_hadeethenc';
    try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
        if (cached?.date === today && cached?.lang === lang) return cached.hadith;
    } catch (e) {}
    try {
        const firstRes = await fetchWithRetry(`https://hadeethenc.com/api/v1/hadeeths/list/?language=${lang}&category_id=5&page=1&per_page=1`);
        const first = await firstRes.json();
        const total = parseInt(first.meta?.total_items || '0');
        if (!total) return null;
        const index = (dayOfYear() * 47) % total;
        const pageRes = await fetchWithRetry(`https://hadeethenc.com/api/v1/hadeeths/list/?language=${lang}&category_id=5&page=${index + 1}&per_page=1`);
        const page = await pageRes.json();
        const id = page.data?.[0]?.id;
        if (!id) return null;
        const oneRes = await fetchWithRetry(`https://hadeethenc.com/api/v1/hadeeths/one/?language=${lang}&id=${id}`);
        const h = await oneRes.json();
        if (!h?.hadeeth) return null;
        const hadith = { title: h.title, text: h.hadeeth, attribution: h.attribution, grade: h.grade, lang };
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ date: today, lang, hadith })); } catch (e) {}
        return hadith;
    } catch (e) {
        console.error("Failed to fetch daily hadith:", e);
        return null;
    }
};

const shareText = async (title, text) => {
    if (navigator.share) {
        try { await navigator.share({ title, text }); return; } catch (e) {}
    }
    try {
        await navigator.clipboard.writeText(text);
        if (window.showToast) window.showToast(t('ayahCopied'), 'success');
    } catch (e) {}
};

// Next prayer: the first of today's prayers still ahead, otherwise
// tomorrow's Fajr (so the countdown target is always in the future).
const getNextPrayer = (timings) => {
    const prayerOrder = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    const now = new Date();
    for (const name of prayerOrder) {
        if (!timings?.[name]) continue;
        const [h, m] = timings[name].split(':').map(Number);
        if (!Number.isFinite(h) || !Number.isFinite(m)) continue;
        const d = new Date(now);
        d.setHours(h, m, 0, 0);
        if (d > now) return { name, time: timings[name], date: d };
    }
    const [h, m] = (timings?.Fajr || '05:00').split(':').map(Number);
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(h, m, 0, 0);
    return { name: 'Fajr', time: timings.Fajr, date: d };
};

const formatCountdown = (target) => {
    const mins = Math.max(0, Math.floor((target - new Date()) / 60000));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (getCurrentLanguage() === 'ar') {
        const num = (n) => n.toLocaleString('ar-EG');
        return h > 0 ? `بعد ${num(h)} س ${num(m)} د` : `بعد ${num(m)} د`;
    }
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

// Saved prayer city names come from reverse geocoding in Latin script;
// show the Arabic name in Arabic UI for the Moroccan cities users pick.
const AR_CITY_NAMES = {
    tangier: 'طنجة', casablanca: 'الدار البيضاء', rabat: 'الرباط', marrakech: 'مراكش',
    fes: 'فاس', fez: 'فاس', agadir: 'أكادير', meknes: 'مكناس', oujda: 'وجدة',
    kenitra: 'القنيطرة', tetouan: 'تطوان', salé: 'سلا', sale: 'سلا', mohammedia: 'المحمدية',
    khouribga: 'خريبكة', 'el jadida': 'الجديدة', 'beni mellal': 'بني ملال', nador: 'الناظور',
    taza: 'تازة', settat: 'سطات', errachidia: 'الرشيدية', 'laayoune': 'العيون', dakhla: 'الداخلة',
    essaouira: 'الصويرة', 'al hoceima': 'الحسيمة', larache: 'العرائش', 'ksar el kebir': 'القصر الكبير',
    chefchaouen: 'شفشاون', ouarzazate: 'ورزازات', 'safi': 'آسفي', azrou: 'أزرو', ifrane: 'إفران',
};
const displayCity = (city) => {
    if (!city) return '';
    if (getCurrentLanguage() === 'ar') return AR_CITY_NAMES[String(city).trim().toLowerCase()] || city;
    return city;
};

const getLastRead = () => {
    try {
        const data = JSON.parse(localStorage.getItem('quran_last_read'));
        if (data && Number.isFinite(data.surah) && Number.isFinite(data.ayah)) return data;
        return null;
    } catch (e) {
        return null;
    }
};

// --- SECTION PIECES (one shared language: solid white cards, one
// section header style, solid cards, no entrance animation) ---
const sectionHeader = (title) => `
    <h3 class="font-bold text-lg text-[#101828] mb-4 flex items-center gap-3 tracking-tight">
        <span class="diamond-dot" aria-hidden="true"></span>
        ${title}
    </h3>
`;

const renderGreeting = (container) => {
    const now = new Date();
    const block = document.createElement('div');
    block.className = 'islamic-hero border border-[#e4e7ec] rounded-2xl px-5 py-8 md:py-12 text-center overflow-hidden';
    const lastRead = getLastRead();
    block.innerHTML = `
        <p dir="rtl" class="font-amiri text-4xl md:text-6xl leading-[1.9] text-theme-700">ٱقْرَأْ بِٱسْمِ رَبِّكَ</p>
        <h1 class="text-3xl md:text-5xl font-bold text-[#101828] tracking-tight mt-3"><bdi dir="${getCurrentLanguage() === 'ar' ? 'rtl' : 'ltr'}">${t('welcomeMessage')}</bdi></h1>
        <p class="text-sm md:text-base text-slate-600 font-medium mt-3"><bdi>${getGreeting()}</bdi> · <bdi>${now.toLocaleDateString(getCurrentLanguage(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</bdi> · <bdi id="hijri-date">...</bdi></p>
        <button type="button" data-nav="quran" ${lastRead ? `data-surah="${lastRead.surah}" data-ayah="${lastRead.ayah}"` : 'data-sub-nav="read"'} class="btn-primary mt-6 px-6 min-h-[44px] rounded-full text-sm font-bold">${lastRead ? t('continueReading') : t('startReading')}</button>
    `;
    container.appendChild(block);
};

// One card, one job: the next prayer only. The full five-prayer list
// lives on the Prayer Times tab, so home no longer duplicates it.
const renderNextPrayerCard = (container, state) => {
    const card = document.createElement('div');
    card.id = 'next-prayer-card';
    card.className = 'surface-card pattern-card p-5';

    const fill = () => {
        if (!state.prayerTimes) {
            const savedLocation = parseStored('prayerLocation');
            const hasSavedLocation = !!(savedLocation && (savedLocation.city || savedLocation.lat));
            if (hasSavedLocation && !state.prayerSettled) {
                // Saved location exists but times are still loading: show a
                // labeled skeleton, never the "not set up" message.
                card.innerHTML = `
                    <div class="flex items-center gap-4" role="status" aria-label="${t('loadingPrayerTimes')}">
                        <div class="icon-square">
                            ${ClockIcon({ className: 'w-5 h-5' })}
                        </div>
                        <div class="min-w-0 flex-1">
                            <p class="font-bold text-sm text-slate-900">${t('prayerTimes')}</p>
                            <p class="text-xs text-slate-500 mt-0.5">${t('loadingPrayerTimes')}</p>
                            <div class="h-2 rounded-full bg-slate-100 animate-pulse mt-2 w-2/3" aria-hidden="true"></div>
                        </div>
                    </div>
                `;
                return;
            }
            card.innerHTML = `
                <div class="flex items-center justify-between gap-4">
                    <div class="flex items-center gap-4">
                        <div class="icon-square">
                            ${ClockIcon({ className: 'w-5 h-5' })}
                        </div>
                        <div>
                            <p class="font-bold text-sm text-slate-900">${t('prayerTimes')}</p>
                            <p class="text-xs text-slate-500 mt-0.5">${t('setupPrayerTimes')}</p>
                        </div>
                    </div>
                    <button type="button" data-nav="adhan" class="btn-primary shrink-0 px-4 min-h-[44px] text-xs font-bold rounded-xl">${t('setupNow')}</button>
                </div>
            `;
            return;
        }
        const next = getNextPrayer(state.prayerTimes.timings);
        state.nextPrayer = next;
        const location = parseStored('prayerLocation');
        card.innerHTML = `
            <div class="flex items-center justify-between gap-4">
                <div class="flex items-center gap-4 min-w-0">
                    <div class="icon-square">
                        ${ClockIcon({ className: 'w-5 h-5' })}
                    </div>
                    <div class="min-w-0">
                        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${t('nextPrayer')}</p>
                        <p class="text-lg font-bold font-display text-slate-900 leading-tight truncate">${t(`prayer_${next.name}`) || next.name} <span class="font-medium text-slate-500 text-base">• ${next.time}</span></p>
                        <p class="text-xs text-slate-500 mt-0.5"><span id="next-prayer-countdown">${formatCountdown(next.date)}</span>${location?.city ? ` • ${escapeHtml(displayCity(location.city))}` : ''}</p>
                    </div>
                </div>
                <button type="button" data-nav="adhan" class="shrink-0 text-xs font-bold text-theme-600 flex items-center gap-1">
                    ${t('viewAll')} ${ChevronRightIcon({ className: 'w-4 h-4' })}
                </button>
            </div>
        `;
    };

    fill();
    state.fillNextPrayer = fill;
    container.appendChild(card);
};

const renderContinueReading = (container) => {
    const lastRead = getLastRead();
    if (!lastRead) return;
    const card = document.createElement('button');
    card.type = 'button';
    card.dataset.nav = 'quran';
    card.dataset.surah = String(lastRead.surah);
    card.dataset.ayah = String(lastRead.ayah);
    card.className = 'surface-card w-full text-left p-5 flex items-center gap-4';
    card.innerHTML = `
        <div class="icon-square">
            ${BookOpenIcon({ className: 'w-5 h-5' })}
        </div>
        <div class="min-w-0 flex-1">
            <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${t('continueReading')}</p>
            <p class="font-bold text-sm text-slate-900 truncate mt-0.5">${escapeHtml(lastRead.surahName || '')}</p>
            <p class="text-xs text-slate-600 mt-0.5"><bdi dir="ltr">${lastRead.ayah}${lastRead.totalAyahs ? ` / ${lastRead.totalAyahs}` : ''}</bdi></p>
        </div>
        ${ChevronRightIcon({ className: 'w-5 h-5 text-slate-400 shrink-0' })}
    `;
    container.appendChild(card);
};

// The daily ayah used to be fetched and never shown (its widget did not
// exist in the layout). Now it is a real card on home.
const renderDailyVerse = (container) => {
    const card = document.createElement('div');
    card.id = 'daily-ayah-widget';
    card.className = 'arch-card daily-card flex flex-col items-center justify-start bg-white border border-[#e4e7ec] px-5 pb-6 pt-10 md:px-8 md:pt-12 text-center';
    // Inline sizing: the width cap must hold even if a stale stylesheet or
    // the Tailwind CDN sheet wins the cascade (rounds 2-3 CSS caps did not
    // reach the rendered cards in Youness's browser).
    card.style.cssText = 'width:100%;max-width:min(560px,100%);min-width:0;height:auto;min-height:0;box-sizing:border-box;margin-inline:auto;justify-self:center;overflow-wrap:anywhere;';
    card.innerHTML = `
        <p class="text-[11px] font-bold uppercase tracking-[0.18em] text-theme-700 mb-3">${t('verseOfTheDay')}</p>
        <p id="daily-ayah-arabic" dir="rtl" class="font-amiri text-2xl md:text-3xl leading-[2] text-center text-[#101828]"></p>
        <p id="daily-ayah-text" class="text-base leading-relaxed text-slate-600 mt-3">...</p>
        <p id="daily-ayah-ref" class="text-xs text-slate-500 font-medium mt-3"></p>
        <p id="daily-ayah-attribution" class="text-[11px] text-slate-500 mt-1"></p>
        <button type="button" id="daily-ayah-share" class="mt-4 px-4 min-h-[44px] bg-white border border-[#e4e7ec] rounded-full text-[12px] font-bold text-slate-600">${t('share')}</button>
    `;
    container.appendChild(card);
    return card;
};

const renderDailyHadith = (container) => {
    const card = document.createElement('div');
    card.id = 'daily-hadith-widget';
    card.className = 'arch-card daily-card flex flex-col items-center justify-start bg-white border border-[#e4e7ec] px-5 pb-6 pt-10 md:px-8 md:pt-12 text-center';
    card.style.cssText = 'width:100%;max-width:min(560px,100%);min-width:0;height:auto;min-height:0;box-sizing:border-box;margin-inline:auto;justify-self:center;overflow-wrap:anywhere;';
    card.innerHTML = `
        <p class="text-[11px] font-bold uppercase tracking-[0.18em] text-theme-700 mb-3">${t('hadithOfTheDay')}</p>
        <p id="daily-hadith-text" class="text-base leading-relaxed text-[#101828]">...</p>
        <p id="daily-hadith-ref" class="text-xs text-slate-500 font-medium mt-3"></p>
        <p class="text-[12px] text-slate-600 mt-1"><bdi dir="ltr">${sourceLineHtml('HadeethEnc.com')}</bdi></p>
        <button type="button" id="daily-hadith-share" class="mt-4 px-4 min-h-[44px] bg-white border border-[#e4e7ec] rounded-full text-[12px] font-bold text-slate-600">${t('share')}</button>
    `;
    container.appendChild(card);
    return card;
};

const renderExplore = (container) => {
    const header = document.createElement('div');
    header.innerHTML = sectionHeader(t('explore') || 'Explore');
    container.appendChild(header);

    const linkGroups = [
        { title: t('sectionReadListen') || 'Read & Listen', items: [
            { nav: 'quran', subNav: 'read', icon: QuranIcon({ className: 'w-5 h-5' }), title: t('readQuran'), desc: t('readQuranDesc') || 'Read the Holy Quran' },
            { nav: 'quran', subNav: 'listen', icon: ListenIcon({ className: 'w-5 h-5' }), title: t('exploreRecitations'), desc: t('exploreRecitationsDesc') },
        ]},
        { title: t('sectionLearn') || 'Learn', items: [
            { nav: 'seerah', icon: CalendarIcon({ className: 'w-5 h-5' }), title: t('prophetSeerah') || "Prophet's Seerah", desc: t('seerahHeroDesc') || 'Explore the life and legacy of the Prophet Muhammad (PBUH)' },
            { nav: 'sahaba', icon: UsersIcon({ className: 'w-5 h-5' }), title: t('sahabaStories') || 'Sahaba Stories', desc: t('sahabaStoriesDesc') || 'Life of the Companions of the Prophet (PBUH)' },
            { nav: 'hadith', icon: HadithIcon({ className: 'w-5 h-5' }), title: t('discoverHadith'), desc: t('discoverHadithDesc') },
            { nav: 'asma', icon: SparklesIcon({ className: 'w-5 h-5' }), title: t('asmaUlHusna'), desc: t('asmaUlHusnaDesc') || 'The 99 Names of Allah' },
            { nav: 'quiz', icon: QuizIcon({ className: 'w-5 h-5' }), title: t('islamicQuiz'), desc: t('testYourKnowledge') || 'Test your Islamic knowledge.' },
            { nav: 'library', icon: BookOpenIcon({ className: 'w-5 h-5' }), title: t('library') || 'Library', desc: t('libraryDesc') || 'Books, articles, audio lectures and videos from IslamHouse.' },
        ]},
        { title: t('sectionPractice') || 'Practice', items: [
            { nav: 'bookmarks', icon: BookmarkIcon({ className: 'w-5 h-5' }), title: t('bookmarks') || 'Bookmarks', desc: t('bookmarksTab') || 'View your saved verses.' },
            { nav: 'hisn', icon: ShieldIcon({ className: 'w-5 h-5' }), title: t('readHisn'), desc: t('readHisnDesc') },
            { nav: 'tasbih', icon: `<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path stroke-linecap="round" d="M5 4c1 5 3.5 8 7 8s6-3 7-8" opacity="0.35"/><circle cx="5.2" cy="5" r="1.6"/><circle cx="7" cy="9" r="1.6"/><circle cx="10" cy="11.4" r="1.6"/><circle cx="14" cy="11.4" r="1.6"/><circle cx="17" cy="9" r="1.6"/><circle cx="18.8" cy="5" r="1.6"/><path stroke-linecap="round" d="M12 12v4m0 0-1.5 4M12 16l1.5 4M12 16v5"/></svg>`, title: t('tasbih'), desc: t('tasbihDesc') },
            { nav: 'qibla', icon: `<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path stroke-linejoin="round" d="M12 5l2.2 7L12 19l-2.2-7L12 5z" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>`, title: t('qiblaFinder') || 'Qibla Finder', desc: t('qiblaDesc') || 'Find the direction of the Kaaba' },
        ]},
    ];

    linkGroups.forEach((group) => {
        const groupLabel = document.createElement('p');
        groupLabel.className = 'text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3 mt-6 first:mt-0';
        groupLabel.textContent = group.title;
        container.appendChild(groupLabel);
        const grid = document.createElement('div');
        grid.className = `grid grid-cols-1 sm:grid-cols-2 gap-3 ${group.items.length === 6 ? 'lg:grid-cols-3' : group.items.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-2 max-w-4xl'}`;
        grid.innerHTML = group.items.map((link) => `
            <button type="button" data-nav="${link.nav}" ${link.subNav ? `data-sub-nav="${link.subNav}"` : ''} class="surface-card explore-card p-4 flex items-center gap-3 text-left min-w-0 min-h-[72px]">
                <div class="icon-square">
                    ${link.icon}
                </div>
                <div class="min-w-0">
                    <h4 class="font-bold text-sm text-slate-800 truncate">${escapeHtml(link.title)}</h4>
                    <p class="text-xs text-slate-500 leading-snug line-clamp-2 mt-0.5 break-words">${escapeHtml(link.desc || '')}</p>
                </div>
            </button>
        `).join('');
        container.appendChild(grid);
    });
};

const renderProphetStoriesSection = (container) => {
    const header = document.createElement('div');
    header.innerHTML = sectionHeader(t('prophetStories') || 'Prophet Stories');
    container.appendChild(header);

    const storiesContainer = document.createElement('div');
    storiesContainer.className = 'grid grid-cols-3 sm:grid-cols-6 gap-3';

    const prophets = [
        { id: 'adam', name: 'Adam', nameAr: 'آدم' },
        { id: 'nuh', name: 'Noah', nameAr: 'نوح' },
        { id: 'ibrahim', name: 'Abraham', nameAr: 'إبراهيم' },
        { id: 'musa', name: 'Moses', nameAr: 'موسى' },
        { id: 'isa', name: 'Jesus', nameAr: 'عيسى' },
        { id: 'muhammad', name: 'Muhammad', nameAr: 'محمد' }
    ];

    storiesContainer.innerHTML = prophets.map((p) => `
        <button type="button" data-nav="stories" data-prophet-id="${p.id}" class="py-2 text-center flex flex-col items-center gap-2 min-w-0">
            <div class="w-14 h-14 md:w-16 md:h-16 rounded-full bg-theme-50 border border-theme-100 flex items-center justify-center text-theme-700 font-amiri text-base px-1 text-center leading-tight">
                ${p.nameAr}
            </div>
            <span class="text-[12px] font-bold text-slate-700 break-words leading-tight min-h-[2lh]">${getCurrentLanguage() === 'ar' ? p.nameAr : p.name}</span>
        </button>
    `).join('');

    container.appendChild(storiesContainer);
};

// --- MAIN COMPONENT ---
export const renderHomePage = (container, props) => {
    const { setActiveTab, setQuranMode } = props;

    let countdownInterval;

    const state = {
        prayerTimes: null,
        nextPrayer: null,
    };

    const init = () => {
        container.innerHTML = '';
        const homeWrapper = document.createElement('div');
        homeWrapper.className = 'w-full space-y-8 pb-24'; // clearance so the floating AI button never covers the last cards
        if (getCurrentLanguage() === 'ar') homeWrapper.dir = 'rtl';

        renderGreeting(homeWrapper);
        const topRow = document.createElement('div');
        topRow.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch';
        renderNextPrayerCard(topRow, state);
        renderContinueReading(topRow);
        if (topRow.children.length === 1) topRow.firstElementChild.classList.add('lg:col-span-2');
        homeWrapper.appendChild(topRow);
        const dailyRow = document.createElement('div');
        dailyRow.className = 'daily-row';
        // Inline row sizing; only the column count lives in CSS (.daily-row
        // media query) so mobile stays single-column full width.
        dailyRow.style.cssText = 'display:grid;gap:24px;width:100%;max-width:1160px;min-width:0;margin-inline:auto;justify-content:center;justify-items:center;align-items:start;box-sizing:border-box;';
        const dailyVerseCard = renderDailyVerse(dailyRow);
        const dailyHadithCard = renderDailyHadith(dailyRow);
        homeWrapper.appendChild(dailyRow);

        const exploreContainer = document.createElement('div');
        renderExplore(exploreContainer);
        homeWrapper.appendChild(exploreContainer);

        const storiesContainer = document.createElement('div');
        renderProphetStoriesSection(storiesContainer);
        homeWrapper.appendChild(storiesContainer);

        container.appendChild(homeWrapper);

        // --- Asynchronously fetch and fill the dynamic sections ---
        getPrayerTimes().then(times => {
            state.prayerTimes = times;
            state.prayerSettled = true;
            if (state.fillNextPrayer) state.fillNextPrayer();
            if (times && state.nextPrayer) {
                clearInterval(countdownInterval);
                countdownInterval = setInterval(() => {
                    const el = container.querySelector('#next-prayer-countdown');
                    if (el && state.nextPrayer) el.textContent = formatCountdown(state.nextPrayer.date);
                }, 60000);
            }
        });

        getDailyAyah().then(ayah => {
            if (ayah && dailyVerseCard) {
                dailyVerseCard.querySelector('#daily-ayah-arabic').textContent = ayah.arabic || '';
                const textEl = dailyVerseCard.querySelector('#daily-ayah-text');
                textEl.textContent = `"${ayah.text}"`;
                textEl.dir = ayah.direction || 'ltr';
                dailyVerseCard.querySelector('#daily-ayah-ref').textContent = `${t('surah')} ${ayah.surahNumber}:${ayah.numberInSurah}`;
                dailyVerseCard.querySelector('#daily-ayah-attribution').innerHTML = ayah.attribution ? `<bdi dir="ltr">${linkifySource(ayah.attribution)}</bdi>` : '';
                dailyVerseCard.querySelector('#daily-ayah-share').onclick = () => shareText(
                    `${t('surah')} ${ayah.surahNumber}:${ayah.numberInSurah}`,
                    `"${ayah.arabic}"\n\n${ayah.text}${ayah.attribution ? `\n${ayah.attribution}` : ''}\n\n— Quran ${ayah.surahNumber}:${ayah.numberInSurah}\n\nRead more at: ${window.location.origin}/surah/${ayah.surahNumber}`);
            } else if (dailyVerseCard) {
                dailyVerseCard.remove();
            }
        });

        getDailyHadith().then(hadith => {
            if (hadith && dailyHadithCard) {
                const textEl = dailyHadithCard.querySelector('#daily-hadith-text');
                textEl.textContent = `"${hadith.text}"`;
                textEl.dir = hadith.lang === 'ar' ? 'rtl' : 'ltr';
                dailyHadithCard.querySelector('#daily-hadith-ref').textContent =
                    [hadith.attribution, hadith.grade].filter(Boolean).join(' · ');
                dailyHadithCard.querySelector('#daily-hadith-share').onclick = () => shareText(
                    'Hadith of the Day',
                    `"${hadith.text}"\n\n${[hadith.attribution, hadith.grade].filter(Boolean).join(' · ')}\nSource: HadeethEnc.com\n\nRead more at: ${window.location.origin}`);
            } else if (dailyHadithCard) {
                dailyHadithCard.remove();
            }
        });

        getHijriDate().then(dateStr => {
            const hijriEl = container.querySelector('#hijri-date');
            if (hijriEl) hijriEl.textContent = dateStr || t('notAvailable');
        });

        container.addEventListener('click', handleNavigation);
    };

    const handleNavigation = (e) => {
        const link = e.target.closest('[data-nav]');
        if (link) {
            e.preventDefault();
            const tabId = link.dataset.nav;
            const prophetId = link.dataset.prophetId;

            if (tabId === 'stories' && prophetId) {
                localStorage.setItem('last_prophet_story', prophetId);
            }

            const surah = link.dataset.surah;
            const ayah = link.dataset.ayah;

            if (tabId === 'quran' && surah && ayah && props.navigateTo) {
                props.navigateTo({ surahNumber: parseInt(surah), ayahNumber: parseInt(ayah) });
                return;
            }

            const subNav = link.dataset.subNav;
            if (subNav === 'listen') {
                setQuranMode('listen');
            } else {
                setQuranMode('read');
            }
            setActiveTab(tabId);
        }
    };

    init();

    return () => {
        clearInterval(countdownInterval);
        container.removeEventListener('click', handleNavigation);
    };
};
