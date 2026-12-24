import { renderQuranHub } from './components/QuranHub.js';
import { renderSettingsPage, resetSettingsPageState } from './components/SettingsPage.js';
import { renderHomePage } from './components/HomePage.js';
// Heavy tabs are code-split: loaded on first visit, not with the reader.
const lazyTab = (load, name) => async (container, props) => {
    container.innerHTML = '<div class="flex justify-center py-20"><div class="w-8 h-8 border-2 border-theme-500 border-t-transparent rounded-full animate-spin"></div></div>';
    const mod = await load();
    if (!container.isConnected) return null;
    container.innerHTML = '';
    return mod[name](container, props);
};
const renderHadithViewer = lazyTab(() => import('./components/HadithViewer.js'), 'renderHadithViewer');
const renderLibrary = lazyTab(() => import('./components/Library.js'), 'renderLibrary');
const renderAdhanTimes = lazyTab(() => import('./components/AdhanTimes.js'), 'renderAdhanTimes');
const renderHisnMuslim = lazyTab(() => import('./components/HisnMuslim.js'), 'renderHisnMuslim');
const renderTasbih = lazyTab(() => import('./components/Tasbih.js'), 'renderTasbih');
const renderSeerah = lazyTab(() => import('./components/Seerah.js'), 'renderSeerah');
const renderBookmarks = lazyTab(() => import('./components/Bookmarks.js'), 'renderBookmarks');
const renderQuiz = lazyTab(() => import('./components/Quiz.js'), 'renderQuiz');
const renderProphetStories = lazyTab(() => import('./components/ProphetStories.js'), 'renderProphetStories');
const renderSahabaStories = lazyTab(() => import('./components/SahabaStories.js'), 'renderSahabaStories');
const renderAsmaUlHusna = lazyTab(() => import('./components/AsmaUlHusna.js'), 'renderAsmaUlHusna');
const renderQiblaFinder = lazyTab(() => import('./components/QiblaFinder.js'), 'renderQiblaFinder');
import { 
    HomeIcon, QuranIcon, HadithIcon, PrayerIcon, SettingsIcon, ShieldIcon, BeadsIcon, 
    ArrowLeftIcon, ArrowRightIcon, BookOpenIcon, BookmarkIcon, QuizIcon, SparklesIcon, UsersIcon
} from './components/Icons.js';
import { THEME_COLORS } from './theme.js';
import { initI18n, t, setLanguage as setI18nLanguage } from './i18n.js';
import { SURAH_SLUGS } from './components/QuranData.js';

const CACHE = { surahs: null, hubMode: 'read', readerView: 'list' };

const App = (rootElement) => {
    const hexToRgb = (hex) => {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? `${parseInt(result[1], 16)} ${parseInt(result[2], 16)} ${parseInt(result[3], 16)}` : null;
    };
    
    // Dead-setting cleanup: drop stored values left over from Surah List Layout.
    localStorage.removeItem('surahListLayout');
    localStorage.removeItem('surahGridCols');

    let state = {
        activeTab: 'home',
        theme: localStorage.getItem('theme') === 'dark' ? 'dark' : 'light',
        language: localStorage.getItem('language') || 'en',
        fontSize: localStorage.getItem('fontSize') || 'medium',
        arabicFont: localStorage.getItem('arabicFont') || 'noto_naskh_arabic',
        readerDisplayMode: localStorage.getItem('readerDisplayMode') || 'both', // 'both', 'translation', 'arabic'
        bookmarks: (() => {
            const defaults = { quran: [], hadith: [], seerah: [], sahaba: [], stories: [] };
            try {
                const saved = JSON.parse(localStorage.getItem('bookmarks') || '{}');
                return { ...defaults, ...saved };
            } catch (e) {
                return defaults;
            }
        })(),
        isReaderMode: false,
        readerConfig: null,
        quranMode: 'read',
    };

    const appContainer = document.createElement('div');
    const header = document.createElement('header');
    const mainContent = document.createElement('main');
    const mobileNav = document.createElement('nav');
    const mobileNavPlaceholder = document.createElement('div');

    let currentContentCleanup = null;
    let lastRenderedTab = null;

    const getTabs = () => [
        { id: 'home', label: t('home'), icon: HomeIcon, mobileLabel: t('home') },
        { id: 'quran', label: t('quran'), icon: QuranIcon, mobileLabel: t('quran') },
        { id: 'hadith', label: t('hadith'), icon: HadithIcon, mobileLabel: t('hadithTab') },
        { id: 'tasbih', label: t('tasbih'), icon: BeadsIcon, mobileLabel: t('tasbihTab') },
        { id: 'adhan', label: t('prayerTimes'), icon: PrayerIcon, mobileLabel: t('adhanTab') },
    ];

    const applyStyles = () => {
        const root = document.documentElement;
        root.className = `${state.theme === 'dark' ? 'dark' : 'light'} theme-classic ${state.arabicFont}`;

        const colors = THEME_COLORS.blue;
        Object.entries(colors).forEach(([shade, hex]) => {
            const rgb = hexToRgb(hex);
            if (rgb) root.style.setProperty(`--theme-color-${shade}-rgb`, rgb);
        });

        // Update theme-color meta tag
        const metaThemeColor = document.querySelector('meta[name="theme-color"]');
        if (metaThemeColor) {
            metaThemeColor.setAttribute('content', colors[600] || colors[500]);
        }
    };

    // Back-to-top visibility only: the reader chrome itself never hides
    // on scroll anymore (calm, static chrome — no sliding bars).
    window.addEventListener('scroll', () => {
        const btt = document.getElementById('back-to-top');
        if (!btt) return;
        const show = window.scrollY > 400;
        btt.style.opacity = show ? '1' : '0';
        btt.style.transform = show ? 'translateY(0)' : 'translateY(10px)';
    }, { passive: true });

    let headerBuilt = false;
    let lastHeaderLanguage = null;
    let lastHeaderIsHome = null;
    let mobileNavBuilt = false;
    let lastNavLanguage = null;

    const renderHeader = () => {
        const isHidden = state.activeTab === 'settings' || (state.activeTab === 'quran' && state.isReaderMode);
        header.className = isHidden ? 'hidden' : 'bg-white sticky top-0 z-40 border-b border-slate-200/50 dark:border-slate-800/50';
        if (isHidden) return;

        const isHome = state.activeTab === 'home';
        const isRtl = state.language === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

        // Shell-once: the header shell never changes except for the active tab
        // pill and the back button (home vs inner tab). Rebuilding it on every
        // navigation wasted work and reset its state, so only update those bits
        // unless the language changed or we moved between home and an inner tab.
        if (headerBuilt && lastHeaderLanguage === state.language && lastHeaderIsHome === isHome) {
            const DESK_ACTIVE = ['text-theme-700', 'dark:text-theme-300', 'bg-theme-500/15', 'shadow-sm', 'font-bold', 'ring-1', 'ring-theme-500/20'];
            const DESK_INACTIVE = ['text-slate-600', 'dark:text-slate-400', 'hover:bg-slate-100', 'dark:hover:bg-slate-800/50', 'hover:text-slate-900', 'dark:hover:text-slate-200'];
            header.querySelectorAll('[data-tab]').forEach(b => {
                const on = b.dataset.tab === state.activeTab;
                b.classList.remove(...(on ? DESK_INACTIVE : DESK_ACTIVE));
                b.classList.add(...(on ? DESK_ACTIVE : DESK_INACTIVE));
            });
            return;
        }

        header.innerHTML = `
            <div class="container mx-auto px-4 sm:px-6 lg:px-8">
                <div class="flex justify-between items-center h-14 md:h-16">
                    <div class="flex items-center gap-2 md:gap-3">
                        ${!isHome ? `
                            <button id="header-back-btn" class="p-2 -ml-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 text-slate-600 dark:text-slate-300">
                                ${BackIcon({className: "w-5 h-5"})}
                            </button>
                        ` : ''}
                        <h1 class="text-base md:text-lg font-bold text-slate-900 dark:text-white font-display tracking-tight">${t('appName')}</h1>
                    </div>
                    <nav class="hidden lg:flex items-center gap-1 text-sm font-medium">
                         ${getTabs().map(tab => `
                            <button data-tab="${tab.id}" class="flex items-center gap-2 px-4 py-1.5 rounded-full transition-colors ${state.activeTab === tab.id ? 'text-theme-700 dark:text-theme-300 bg-theme-500/15 shadow-sm font-bold ring-1 ring-theme-500/20' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200'}">
                                ${tab.icon({className: "w-4 h-4"})} <span>${tab.label}</span>
                            </button>
                        `).join('')}
                    </nav>
                    <div class="flex items-center gap-2">
                        <button id="header-settings-btn" class="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-600 dark:text-slate-300">
                            ${SettingsIcon({className: "w-5 h-5"})}
                        </button>
                    </div>
                </div>
            </div>`;
        
        header.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { 
            state.activeTab = b.dataset.tab; 
            state.isReaderMode = false;
            render(); 
        }));
        header.querySelector('#header-back-btn')?.addEventListener('click', () => { 
            state.activeTab = 'home'; 
            state.isReaderMode = false;
            render(); 
        });
        header.querySelector('#header-settings-btn')?.addEventListener('click', () => { 
            state.activeTab = 'settings'; 
            render(); 
        });
        headerBuilt = true;
        lastHeaderLanguage = state.language;
        lastHeaderIsHome = isHome;
    };

    const renderMobileNav = () => {
        const isHidden = (state.isReaderMode && state.activeTab === 'quran') || state.activeTab === 'settings';
        mobileNav.className = isHidden ? 'hidden' : 'lg:hidden fixed bottom-0 left-0 right-0 bg-white z-50 border-t border-slate-200/50 dark:border-slate-800/50 pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.05)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.2)]';
        mobileNavPlaceholder.className = isHidden ? 'hidden' : 'lg:hidden h-16';
        if (isHidden) return;

        // Shell-once: same idea as the header — only the active tab pill moves.
        if (mobileNavBuilt && lastNavLanguage === state.language) {
            const MOB_ACTIVE = ['text-theme-600', 'dark:text-theme-400'];
            const MOB_INACTIVE = ['text-slate-500', 'dark:text-slate-400', 'hover:text-slate-700', 'dark:hover:text-slate-300'];
            mobileNav.querySelectorAll('button').forEach(b => {
                const on = b.dataset.tab === state.activeTab;
                b.classList.remove(...(on ? MOB_INACTIVE : MOB_ACTIVE));
                b.classList.add(...(on ? MOB_ACTIVE : MOB_INACTIVE));
                const tile = b.querySelector('div');
                tile?.classList.toggle('bg-theme-500/10', on);
                const svg = b.querySelector('svg');
                
            });
            return;
        }

        mobileNav.innerHTML = `
            <div class="flex items-center justify-around h-16 px-2 overflow-x-auto hide-scrollbar relative">
                ${getTabs().map(tab => `
                    <button data-tab="${tab.id}" class="relative flex-shrink-0 flex flex-col items-center justify-center w-16 h-full space-y-1 transition-colors ${state.activeTab === tab.id ? 'text-theme-600 dark:text-theme-400' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}">
                        <div class="p-1.5 rounded-xl transition-colors ${state.activeTab === tab.id ? 'bg-theme-500/10' : ''}">
                            ${tab.icon({className: `w-5 h-5`})}
                        </div>
                        <span class="text-[10px] font-bold tracking-tight truncate w-full text-center transition-colors">${tab.mobileLabel}</span>
                    </button>`).join('')}
            </div>`;
        mobileNav.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { 
            state.activeTab = b.dataset.tab; 
            state.isReaderMode = false;
            render(); 
        }));
        mobileNavBuilt = true;
        lastNavLanguage = state.language;
    };

    let lastRenderedLanguage = state.language;

    const renderContent = () => {
        const langChanged = lastRenderedLanguage !== state.language;
        
        // Optimization: Don't clear and re-render if the tab hasn't changed.
        // We only skip if the tab is the same, the language hasn't changed,
        // and content is already mounted. For Quran, skip only when the
        // mounted view (reader topbar present = reader) already matches
        // the requested mode, so list<->reader switches still re-render.
        // Settings follows the same rule: its toggles update themselves
        // in place, so a toggle must not rebuild (and fade) the whole page.
        if (lastRenderedTab === state.activeTab && !langChanged && mainContent.children.length > 0) {
            // Special case for Quran: if we are in reader mode, we want to stay there
            // The only reason to re-render is if we are switching BETWEEN list and reader
            // or if the reader config changed significantly (handled by navigateTo)
            if (state.activeTab === 'quran') {
                // If we are already in the correct mode (reader vs list), skip.
                // The reader topbar only exists in reader view.
                const isCurrentlyReader = !!mainContent.querySelector('#reader-topbar');
                if (isCurrentlyReader === state.isReaderMode) return;
            } else {
                return;
            }
        }

        if (currentContentCleanup) currentContentCleanup();
        mainContent.innerHTML = '';
        mainContent.className = state.isReaderMode && state.activeTab === 'quran' 
            ? 'w-full px-0 py-0 pb-24' 
            : 'container mx-auto px-2 sm:px-4 py-4 md:py-6 pb-24 md:pb-8';
        
        lastRenderedLanguage = state.language;
        lastRenderedTab = state.activeTab;

        const props = {
            ...state,
            setActiveTab: (t) => { state.activeTab = t; render(); },
            setQuranMode: (m) => { state.quranMode = m; },
            setHadithMode: (cfg) => {
                state.activeTab = 'hadith';
                state.hadithConfig = cfg;
                render();
            },
            setReaderMode: (c) => { state.isReaderMode = !!c; state.readerConfig = c; render(); },
            setTheme: (t) => { state.theme = t; applyStyles(); localStorage.setItem('theme', t); render(); },
            setLanguage: (l) => { state.language = l; setI18nLanguage(l); localStorage.setItem('language', l); render(); },
            setArabicFont: (f) => { state.arabicFont = f; applyStyles(); localStorage.setItem('arabicFont', f); render(); },
            setFontSize: (s) => { state.fontSize = s; applyStyles(); localStorage.setItem('fontSize', s); render(); },
            setReaderDisplayMode: (m) => { state.readerDisplayMode = m; localStorage.setItem('readerDisplayMode', m); render(); },
            navigateTo: ({ surahNumber, ayahNumber }) => {
                state.activeTab = 'quran';
                state.quranMode = 'read';
                CACHE.selectedSurah = { number: surahNumber };
                CACHE.activeAyahForNav = ayahNumber;
                CACHE.readerView = 'reader';
                state.isAIModalOpen = false;
                render();
            },
            toggleBookmark: (type, item) => {
                const bookmarks = { ...state.bookmarks };
                if (!bookmarks[type]) bookmarks[type] = [];
                const list = bookmarks[type];
                const index = list.findIndex(b => b.id === item.id);
                if (index > -1) {
                    list.splice(index, 1);
                    window.showToast?.(t('bookmarkRemoved') || 'Removed from bookmarks', 'info');
                } else {
                    list.push(item);
                    window.showToast?.(t('bookmarkAdded') || 'Added to bookmarks', 'success');
                }
                state.bookmarks = bookmarks;
                localStorage.setItem('bookmarks', JSON.stringify(bookmarks));
                
                // If we are in bookmarks tab, we need a full render to update the list
                // Otherwise, we just update the state and let the current component handle UI if needed
                if (state.activeTab === 'bookmarks') {
                    render();
                } else {
                    // Just update the header/nav if needed, but don't re-render the whole content
                    renderHeader(header, { ...props, activeTab: state.activeTab });
                    renderMobileNav(mobileNav, { ...props, activeTab: state.activeTab });
                }
            },
            onBack: () => { state.activeTab = 'home'; state.isReaderMode = false; render(); }
        };

        switch (state.activeTab) {
            case 'home': currentContentCleanup = renderHomePage(mainContent, props); break;
            case 'quran': currentContentCleanup = renderQuranHub(mainContent, CACHE, props); break;
            case 'hadith': renderHadithViewer(mainContent, { ...props, jumpToHadith: state.hadithConfig }).then(c => { currentContentCleanup = c; }); state.hadithConfig = null; break;
            case 'library': renderLibrary(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'hisn': renderHisnMuslim(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'tasbih': renderTasbih(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'seerah': renderSeerah(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'bookmarks': renderBookmarks(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'quiz': renderQuiz(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'stories': renderProphetStories(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'sahaba': renderSahabaStories(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'asma': renderAsmaUlHusna(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'qibla': renderQiblaFinder(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'adhan': renderAdhanTimes(mainContent, props).then(c => { currentContentCleanup = c; }); break;
            case 'settings': renderSettingsPage(mainContent, props); break;
        }
        lastRenderedTab = state.activeTab;
    };

    const renderAIModal = () => {
        const existing = document.getElementById('ai-modal-overlay');
        if (!state.isAIModalOpen) {
            if (existing) existing.remove();
            return;
        }

        if (existing) return;

        const overlay = document.createElement('div');
        overlay.id = 'ai-modal-overlay';
        overlay.className = "fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6";
        overlay.innerHTML = `
            <div class="absolute inset-0 bg-slate-950/50" id="ai-modal-backdrop"></div>
            <div class="relative w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col h-[85vh]">
                <div id="ai-modal-content" class="flex-1 overflow-hidden"></div>
            </div>
        `;

        document.body.appendChild(overlay);

        const content = overlay.querySelector('#ai-modal-content');
        import('./components/AIAssistant.js').then(({ renderAIAssistant }) => renderAIAssistant(content, {
            ...state,
            onBack: () => {
                state.isAIModalOpen = false;
                render();
            },
            navigateTo: (nav) => {
                state.activeTab = 'quran';
                state.quranMode = 'read';
                CACHE.selectedSurah = { number: nav.surahNumber };
                CACHE.activeAyahForNav = nav.ayahNumber;
                CACHE.readerView = 'reader';
                state.isAIModalOpen = false;
                render();
            }
        }));

        overlay.querySelector('#ai-modal-backdrop').onclick = () => {
            state.isAIModalOpen = false;
            render();
        };
    };

    const renderFloatingAI = () => {
        const existing = document.getElementById('floating-ai-btn');
        // Shell-once: keep the button alive across navigation and only show/hide
        // it (recreating it restarted its animation on every tab switch).
        if (existing) {
            existing.classList.toggle('hidden', state.isReaderMode && state.activeTab === 'quran');
            return;
        }

        // Hide if in reader mode
        if (state.isReaderMode && state.activeTab === 'quran') return;

        const btn = document.createElement('button');
        btn.id = 'floating-ai-btn';
        btn.setAttribute('aria-label', t('aiAssistant') || 'AI assistant');
        btn.className = "fixed bottom-20 right-4 lg:bottom-8 lg:right-8 w-14 h-14 rounded-2xl bg-theme-500 text-white shadow-md flex items-center justify-center z-50 transition-colors";
        btn.innerHTML = `
            ${SparklesIcon({className: "w-7 h-7"})}
        `;

        btn.addEventListener('click', () => {
            state.isAIModalOpen = true;
            render();
        });

        document.body.appendChild(btn);
    };

    const updateMetadata = () => {
        const baseUrl = 'https://al-quran.site';
        let title = 'The Holy Quran App | Read, Listen & Learn Islam Online';
        let description = 'Experience the Holy Quran online with translations, audio recitations, prayer times, and daily Islamic reminders. Your all-in-one digital Islamic companion.';
        let canonical = baseUrl;

        const seoData = {
            home: {
                title: 'The Holy Quran App | Read, Listen & Learn Islam Online',
                description: 'Experience the Holy Quran online with translations, audio recitations, prayer times, and daily Islamic reminders. Your all-in-one digital Islamic companion.'
            },
            quran: {
                title: 'Read & Listen to Holy Quran Online | Multi-Language',
                description: 'Access the full Holy Quran with beautiful recitations and accurate translations. Read by Surah or Juz with customizable fonts for a better experience.'
            },
            hadith: {
                title: 'Explore Sahih Hadith Collections | Prophet\'s Sayings',
                description: 'Search and read authentic Hadith from Sahih al-Bukhari, Muslim, and more. Gain deeper insights into the Sunnah and teachings of Prophet Muhammad (PBUH).'
            },
            seerah: {
                title: 'Prophet Muhammad (PBUH) Seerah | Life of the Messenger',
                description: 'Discover the detailed biography of Prophet Muhammad (PBUH). Learn about his life, character, and the history of Islam through an engaging and educational Seerah.'
            },
            tasbih: {
                title: 'Digital Tasbih Counter | Online Dhikr & Zikir',
                description: 'Use our digital Tasbih counter for your daily Dhikr. Save custom supplications, track your progress, and stay consistent with your morning and evening zikir.'
            },
            adhan: {
                title: 'Accurate Prayer Times & Adhan Alerts | Global Search',
                description: 'Get precise Salah times for your location. Never miss a prayer with Adhan notifications, Hijri calendar integration, and a countdown to the next prayer.'
            },
            hisn: {
                title: 'Hisn al-Muslim | Authentic Duas & Supplications',
                description: 'Access the complete Hisn al-Muslim collection. Find authentic Duas for every occasion, from morning and evening adhkar to specific prayers for protection.'
            },
            quiz: {
                title: 'Islamic Quiz | Test Your Knowledge of Islam',
                description: 'Challenge yourself with our interactive Islamic quiz. Learn about the Quran, Hadith, Seerah, and Islamic history while having fun and tracking your score.'
            },
            stories: {
                title: 'Stories of the Prophets | From Adam to Muhammad (PBUH)',
                description: 'Read inspiring stories of the Prophets mentioned in the Quran. Learn about their struggles, miracles, and the timeless lessons they brought to humanity.'
            },
            sahaba: {
                title: 'Stories of the Sahaba | Companions of the Prophet (PBUH)',
                description: 'Discover the inspiring lives of the Sahaba (companions) of Prophet Muhammad (PBUH). Learn about their sacrifices, virtues, and their dedication to spreading Islam.'
            },
            asma: {
                title: '99 Names of Allah | Asma-ul-Husna with Meanings',
                description: 'Explore the 99 Names of Allah (Asma-ul-Husna). Learn the beautiful meanings, benefits, and spiritual significance of each Divine Name in Islam.'
            },
            qibla: {
                title: 'Accurate Qibla Finder | Locate Kaaba Direction Online',
                description: 'Find the exact Qibla direction from anywhere in the world. Use our precise compass tool to locate the Kaaba in Makkah for your daily prayers.'
            },
            bookmarks: {
                title: 'My Bookmarks | Saved Verses & Hadiths',
                description: 'Access your saved Quranic verses, Hadiths, and Seerah chapters in one place. Keep track of your spiritual journey and favorite Islamic content.'
            },
            settings: {
                title: 'Settings | Customize Your Islamic App Experience',
                description: 'Personalize your app with languages and display options. Configure prayer times and interface preferences to suit your needs.'
            }
        };

        if (state.activeTab === 'quran' && CACHE.selectedSurah && CACHE.readerView === 'reader') {
            const surahNum = CACHE.selectedSurah.number;
            const slug = Object.keys(SURAH_SLUGS).find(key => SURAH_SLUGS[key] === surahNum) || surahNum;
            const surahName = slug.toString().split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('-');
            title = `Surah ${surahName} (${surahNum}) | Read Quran Online with Translation & Tafsir`;
            description = `Read Surah ${surahName}, chapter ${surahNum} of the Holy Quran, with translation, tafsir and per-ayah audio recitation. Free on Al Quran Web.`;
            canonical = `${baseUrl}/surah/${slug}`;
        } else {
            const data = seoData[state.activeTab] || seoData.home;
            title = data.title;
            description = data.description;
            canonical = state.activeTab === 'home' ? baseUrl : `${baseUrl}/${state.activeTab}`;
        }

        document.title = title;
        
        // Update meta description
        let metaDesc = document.querySelector('meta[name="description"]');
        if (!metaDesc) {
            metaDesc = document.createElement('meta');
            metaDesc.setAttribute('name', 'description');
            document.head.appendChild(metaDesc);
        }
        metaDesc.setAttribute('content', description);

        // Update canonical link
        let link = document.querySelector("link[rel='canonical']");
        if (!link) {
            link = document.createElement('link');
            link.setAttribute('rel', 'canonical');
            document.head.appendChild(link);
        }
        link.setAttribute('href', canonical);
        // Keep Open Graph / Twitter in sync for shared surah links.
        const setMeta = (selector, attr, value) => {
            let el = document.querySelector(selector);
            if (!el) { el = document.createElement('meta'); const m = selector.match(/\[(\w+)="([^"]+)"\]/); if (m) el.setAttribute(m[1], m[2]); document.head.appendChild(el); }
            el.setAttribute(attr, value);
        };
        setMeta('meta[property="og:title"]', 'content', title);
        setMeta('meta[property="og:description"]', 'content', description);
        setMeta('meta[property="og:url"]', 'content', canonical);
        setMeta('meta[name="twitter:title"]', 'content', title);
        setMeta('meta[name="twitter:description"]', 'content', description);
        setMeta('meta[name="twitter:url"]', 'content', canonical);
    };

    const render = () => {
        renderHeader(); renderMobileNav(); renderContent(); renderFloatingAI(); renderAIModal();
        updateUrl();
        updateMetadata();
    };

    const updateUrl = () => {
        let path = state.activeTab === 'home' ? '/' : `/${state.activeTab}`;
        
        if (state.activeTab === 'quran' && CACHE.selectedSurah && CACHE.readerView === 'reader') {
            const surahNum = CACHE.selectedSurah.number;
            const slug = Object.keys(SURAH_SLUGS).find(key => SURAH_SLUGS[key] === surahNum) || surahNum;
            path = `/surah/${slug}`;
        }

        if (window.location.pathname !== path) {
            window.history.pushState({ tab: state.activeTab }, '', path);
        }
    };

    const handleInitialRouting = () => {
        const path = window.location.pathname;
        const parts = path.split('/').filter(Boolean);
        
        if (parts.length === 0) {
            state.activeTab = 'home';
        } else if (parts[0] === 'surah' && parts[1]) {
            let surahNum = parseInt(parts[1]);
            if (isNaN(surahNum)) {
                // Try slug
                surahNum = SURAH_SLUGS[parts[1].toLowerCase()];
            }
            if (surahNum) {
                state.activeTab = 'quran';
                state.quranMode = 'read';
                CACHE.selectedSurah = { number: surahNum };
                CACHE.readerView = 'reader';
            }
        } else if (parts[0] === 'juz' && parts[1]) {
            const juzNum = parseInt(parts[1]);
            if (!isNaN(juzNum)) {
                state.activeTab = 'quran';
                state.quranMode = 'read';
                // Note: The app might need more logic to handle Juz specifically in CACHE
                // For now we just set the tab
                state.activeTab = 'quran';
            }
        } else {
            const validTabs = getTabs().map(t => t.id).concat(['settings', 'bookmarks', 'quiz', 'stories', 'sahaba', 'asma', 'qibla']);
            if (validTabs.includes(parts[0])) {
                state.activeTab = parts[0];
            }
        }
    };

    window.addEventListener('popstate', (e) => {
        if (e.state && e.state.tab) {
            state.activeTab = e.state.tab;
            state.isReaderMode = false;
            render();
        } else {
            handleInitialRouting();
            render();
        }
    });

    initI18n(state.language);
    handleInitialRouting();
    applyStyles();
    appContainer.className = 'min-h-screen bg-parchment dark:bg-night text-ink transition-colors duration-300';
    [header, mainContent, mobileNavPlaceholder, mobileNav].forEach(el => appContainer.appendChild(el));
    rootElement.innerHTML = ''; rootElement.appendChild(appContainer);

    // Global Event Listeners
    window.addEventListener('ask-ai-tafsir', (e) => {
        const { surahName, ayahNum, text } = e.detail;
        window.aiAssistantInitialPrompt = t('aiExplainVersePrompt', { surahName, ayahNum, text });
        state.isAIModalOpen = true;
        render();
    });

    render();
};

export default App;
