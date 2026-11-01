import { t, getCurrentLanguage } from '../i18n.js';
import { BookOpenIcon, ListenIcon, HadithIcon, ClockIcon, ShieldIcon, BeadsIcon, ChevronRightIcon, QuizIcon, BookmarkIcon, QiblaIcon, UsersIcon } from './Icons.js';
import { fetchWithRetry } from '../utils/fetchUtils.js';

// --- HELPER FUNCTIONS ---
const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t('greetingMorning');
    if (hour < 18) return t('greetingAfternoon');
    return t('greetingEvening');
};

const getHijriDate = async () => {
    const CACHE_KEY = 'hijri_date';
    const cachedData = localStorage.getItem(CACHE_KEY);
    const now = new Date();
    const today = now.toISOString().split('T')[0];

    if (cachedData) {
        const { date, hijri } = JSON.parse(cachedData);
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
    const location = JSON.parse(localStorage.getItem('prayerLocation'));
    if (!location) return null;

    const CACHE_KEY = `prayer_times_${location.city}`;
    const cachedData = localStorage.getItem(CACHE_KEY);
    const today = new Date().toISOString().split('T')[0];

    if (cachedData) {
        const { date, times } = JSON.parse(cachedData);
        if (date === today) return times;
    }

    try {
        const response = await fetchWithRetry(`https://api.aladhan.com/v1/timingsByCity?city=${location.city}&country=${location.country}`);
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

const getDailyAyah = async () => {
    const CACHE_KEY = 'daily_ayah';
    const cachedData = localStorage.getItem(CACHE_KEY);
    const today = new Date().toISOString().split('T')[0];
    const lang = getCurrentLanguage();
    const edition = lang === 'ar' ? 'quran-uthmani' : (lang === 'id' ? 'id.indonesian' : (lang === 'tr' ? 'tr.diyanet' : 'en.asad'));

    if (cachedData) {
        const { date, ayah, lang: cachedLang } = JSON.parse(cachedData);
        if (date === today && cachedLang === lang) return ayah;
    }

    try {
        // Use day of year to get a consistent random ayah for the day (1 to 6236)
        const start = new Date(new Date().getFullYear(), 0, 0);
        const diff = new Date() - start;
        const oneDay = 1000 * 60 * 60 * 24;
        const dayOfYear = Math.floor(diff / oneDay);

        // Pseudo-random but consistent for the day
        const ayahNumber = (dayOfYear * 137) % 6236 + 1;

        const response = await fetchWithRetry(`https://api.alquran.cloud/v1/ayah/${ayahNumber}/${edition}`);
        const data = await response.json();

        if (data.code === 200) {
            const ayahData = {
                text: data.data.text,
                surahName: lang === 'ar' ? data.data.surah.name : data.data.surah.englishName,
                surahNumber: data.data.surah.number,
                numberInSurah: data.data.numberInSurah
            };
            localStorage.setItem(CACHE_KEY, JSON.stringify({ date: today, ayah: ayahData, lang }));
            return ayahData;
        }
        return null;
    } catch (e) {
        console.error("Failed to fetch daily ayah:", e);
        return null;
    }
};

// Next prayer: the first of today's prayers still ahead, otherwise
// tomorrow's Fajr (so the countdown target is always in the future).
const getNextPrayer = (timings) => {
    const prayerOrder = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    const now = new Date();
    for (const name of prayerOrder) {
        const [h, m] = timings[name].split(':').map(Number);
        const d = new Date(now);
        d.setHours(h, m, 0, 0);
        if (d > now) return { name, time: timings[name], date: d };
    }
    const [h, m] = timings.Fajr.split(':').map(Number);
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(h, m, 0, 0);
    return { name: 'Fajr', time: timings.Fajr, date: d };
};

const formatCountdown = (target) => {
    const mins = Math.max(0, Math.floor((target - new Date()) / 60000));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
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
// section header style, no glass, no entrance animation) ---
const sectionHeader = (title) => `
    <h3 class="font-bold font-display text-lg text-slate-900 mb-4 flex items-center gap-2">
        <span class="w-1.5 h-6 bg-theme-500 rounded-full"></span>
        ${title}
    </h3>
`;

const renderGreeting = (container) => {
    const now = new Date();
    const block = document.createElement('div');
    block.innerHTML = `
        <p class="text-sm text-slate-500 font-medium">${now.toLocaleDateString(getCurrentLanguage(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        <h1 class="text-2xl md:text-3xl font-bold font-display text-slate-900 tracking-tight mt-1">${getGreeting()}</h1>
        <p class="text-sm text-slate-500 font-medium mt-1"><span id="hijri-date">...</span></p>
    `;
    container.appendChild(block);
};

// One card, one job: the next prayer only. The full five-prayer list
// lives on the Prayer Times tab, so home no longer duplicates it.
const renderNextPrayerCard = (container, state) => {
    const card = document.createElement('div');
    card.id = 'next-prayer-card';
    card.className = 'bg-white border border-slate-200 rounded-2xl shadow-sm p-5';

    const fill = () => {
        if (!state.prayerTimes) {
            card.innerHTML = `
                <div class="flex items-center justify-between gap-4">
                    <div class="flex items-center gap-4">
                        <div class="w-11 h-11 shrink-0 rounded-xl bg-theme-500/10 flex items-center justify-center text-theme-600">
                            ${ClockIcon({ className: 'w-5 h-5' })}
                        </div>
                        <div>
                            <p class="font-bold text-sm text-slate-900">${t('prayerTimes')}</p>
                            <p class="text-xs text-slate-500 mt-0.5">${t('setupPrayerTimes')}</p>
                        </div>
                    </div>
                    <a href="#" data-nav="adhan" class="shrink-0 px-4 py-2.5 bg-theme-600 text-white text-xs font-bold rounded-xl">${t('setupNow')}</a>
                </div>
            `;
            return;
        }
        const next = getNextPrayer(state.prayerTimes.timings);
        state.nextPrayer = next;
        const location = JSON.parse(localStorage.getItem('prayerLocation') || 'null');
        card.innerHTML = `
            <div class="flex items-center justify-between gap-4">
                <div class="flex items-center gap-4 min-w-0">
                    <div class="w-11 h-11 shrink-0 rounded-xl bg-theme-500/10 flex items-center justify-center text-theme-600">
                        ${ClockIcon({ className: 'w-5 h-5' })}
                    </div>
                    <div class="min-w-0">
                        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${t('nextPrayer')}</p>
                        <p class="text-lg font-bold font-display text-slate-900 leading-tight truncate">${t(`prayer_${next.name}`) || next.name} <span class="font-medium text-slate-500 text-base">• ${next.time}</span></p>
                        <p class="text-xs text-slate-500 mt-0.5"><span id="next-prayer-countdown">${formatCountdown(next.date)}</span>${location ? ` • ${location.city}` : ''}</p>
                    </div>
                </div>
                <a href="#" data-nav="adhan" class="shrink-0 text-xs font-bold text-theme-600 flex items-center gap-1">
                    ${t('viewAll')} ${ChevronRightIcon({ className: 'w-4 h-4' })}
                </a>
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
    const card = document.createElement('a');
    card.href = '#';
    card.dataset.nav = 'quran';
    card.dataset.surah = String(lastRead.surah);
    card.dataset.ayah = String(lastRead.ayah);
    card.className = 'block bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex items-center gap-4';
    card.innerHTML = `
        <div class="w-11 h-11 shrink-0 rounded-xl bg-theme-500/10 flex items-center justify-center text-theme-600">
            ${BookOpenIcon({ className: 'w-5 h-5' })}
        </div>
        <div class="min-w-0 flex-1">
            <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${t('continueReading')}</p>
            <p class="font-bold text-sm text-slate-900 truncate mt-0.5">${lastRead.surahName || ''}</p>
            <p class="text-xs text-slate-500 mt-0.5">${lastRead.ayah}${lastRead.totalAyahs ? ` / ${lastRead.totalAyahs}` : ''}</p>
        </div>
        ${ChevronRightIcon({ className: 'w-5 h-5 text-slate-400 shrink-0' })}
    `;
    container.appendChild(card);
};

// The daily ayah used to be fetched and never shown (its widget did not
// exist in the layout). Now it is a real card on home.
const renderDailyVerse = (container) => {
    const card = document.createElement('a');
    card.href = '#';
    card.id = 'daily-ayah-widget';
    card.dataset.nav = 'quran';
    card.className = 'block bg-white border border-slate-200 rounded-2xl shadow-sm p-5';
    const isAr = getCurrentLanguage() === 'ar';
    card.innerHTML = `
        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">${t('verseOfTheDay')}</p>
        <p id="daily-ayah-text" class="text-base leading-relaxed text-slate-800 ${isAr ? 'font-amiri text-lg' : ''}">...</p>
        <p id="daily-ayah-ref" class="text-xs text-slate-500 font-medium mt-3"></p>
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
            { nav: 'quran', subNav: 'read', icon: BookOpenIcon({ className: 'w-5 h-5' }), title: t('readQuran'), desc: t('readQuranDesc') || 'Read the Holy Quran' },
            { nav: 'quran', subNav: 'listen', icon: ListenIcon({ className: 'w-5 h-5' }), title: t('exploreRecitations'), desc: t('exploreRecitationsDesc') },
        ]},
        { title: t('sectionLearn') || 'Learn', items: [
            { nav: 'seerah', icon: BookOpenIcon({ className: 'w-5 h-5' }), title: t('prophetSeerah') || "Prophet's Seerah", desc: t('seerahHeroDesc') || 'Explore the life and legacy of the Prophet Muhammad (PBUH)' },
            { nav: 'sahaba', icon: UsersIcon({ className: 'w-5 h-5' }), title: t('sahabaStories') || 'Sahaba Stories', desc: t('sahabaStoriesDesc') || 'Life of the Companions of the Prophet (PBUH)' },
            { nav: 'hadith', icon: HadithIcon({ className: 'w-5 h-5' }), title: t('discoverHadith'), desc: t('discoverHadithDesc') },
            { nav: 'asma', icon: BookOpenIcon({ className: 'w-5 h-5' }), title: t('asmaUlHusna'), desc: t('asmaUlHusnaDesc') || 'The 99 Names of Allah' },
            { nav: 'quiz', icon: QuizIcon({ className: 'w-5 h-5' }), title: t('islamicQuiz'), desc: t('testYourKnowledge') || 'Test your Islamic knowledge.' },
        ]},
        { title: t('sectionPractice') || 'Practice', items: [
            { nav: 'bookmarks', icon: BookmarkIcon({ className: 'w-5 h-5' }), title: t('bookmarks') || 'Bookmarks', desc: t('bookmarksTab') || 'View your saved verses.' },
            { nav: 'hisn', icon: ShieldIcon({ className: 'w-5 h-5' }), title: t('readHisn'), desc: t('readHisnDesc') },
            { nav: 'tasbih', icon: BeadsIcon({ className: 'w-5 h-5' }), title: t('tasbih'), desc: t('tasbihDesc') },
            { nav: 'qibla', icon: QiblaIcon({ className: 'w-5 h-5' }), title: t('qiblaFinder') || 'Qibla Finder', desc: t('qiblaDesc') || 'Find the direction of the Kaaba' },
        ]},
    ];

    linkGroups.forEach((group) => {
        const groupLabel = document.createElement('p');
        groupLabel.className = 'text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3 mt-6 first:mt-0';
        groupLabel.textContent = group.title;
        container.appendChild(groupLabel);
        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
        grid.innerHTML = group.items.map((link) => `
            <a href="#" data-nav="${link.nav}" ${link.subNav ? `data-sub-nav="${link.subNav}"` : ''} class="bg-white border border-slate-200 rounded-2xl shadow-sm p-4 flex items-center gap-3">
                <div class="w-11 h-11 shrink-0 rounded-xl bg-theme-500/10 flex items-center justify-center text-theme-600">
                    ${link.icon}
                </div>
                <div class="min-w-0">
                    <h4 class="font-bold text-sm text-slate-800 truncate">${link.title}</h4>
                    <p class="text-xs text-slate-500 leading-snug line-clamp-2 mt-0.5">${link.desc || ''}</p>
                </div>
            </a>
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
        <a href="#" data-nav="stories" data-prophet-id="${p.id}" class="py-2 text-center flex flex-col items-center gap-2">
            <div class="w-10 h-10 rounded-full bg-theme-500/10 flex items-center justify-center text-theme-600 font-amiri text-lg">
                ${p.nameAr}
            </div>
            <span class="text-[10px] font-bold text-slate-700">${getCurrentLanguage() === 'ar' ? p.nameAr : p.name}</span>
        </a>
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
        homeWrapper.className = 'w-full max-w-3xl mx-auto space-y-8';
        if (getCurrentLanguage() === 'ar') homeWrapper.dir = 'rtl';

        renderGreeting(homeWrapper);
        renderNextPrayerCard(homeWrapper, state);
        renderContinueReading(homeWrapper);
        const dailyVerseCard = renderDailyVerse(homeWrapper);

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
                dailyVerseCard.dataset.surah = String(ayah.surahNumber);
                dailyVerseCard.dataset.ayah = String(ayah.numberInSurah);
                dailyVerseCard.querySelector('#daily-ayah-ref').textContent = `${ayah.surahName} ${ayah.surahNumber}:${ayah.numberInSurah}`;
                dailyVerseCard.querySelector('#daily-ayah-text').textContent = `"${ayah.text}"`;
            } else if (dailyVerseCard) {
                dailyVerseCard.remove();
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
