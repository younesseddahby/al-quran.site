import { renderQuranHub } from './components/QuranHub.js';
import { renderSettingsPage, resetSettingsPageState } from './components/SettingsPage.js';
import { renderCreditsPage } from './components/CreditsPage.js';
import { renderHomePage } from './components/HomePage.js';
// Heavy tabs are code-split: loaded on first visit, not with the reader.
const lazyTab = (load, name, labelKey) => async (container, props) => {
    const label = labelKey ? t(labelKey) : t('loading');
    container.innerHTML = `<div class="max-w-3xl mx-auto py-10" role="status" aria-label="${label}"><p class="text-sm font-bold text-slate-600 mb-4">${label}</p><div class="space-y-3">${'<div class="h-16 rounded-2xl border border-[#e4e7ec] bg-slate-50 animate-pulse"></div>'.repeat(4)}</div></div>`;
    let mod;
    try { mod = await load(); } catch (e) {
        if (container.isConnected) container.innerHTML = '<div class="py-20 text-center"><p class="text-slate-600 font-medium mb-4">This section failed to load. Check your connection.</p><button class="px-5 min-h-[44px] btn-primary rounded-xl font-bold" onclick="location.reload()">Retry</button></div>';
        return null;
    }
    if (!container.isConnected) return null;
    container.innerHTML = '';
    return mod[name](container, props);
};
const renderHadithViewer = lazyTab(() => import('./components/HadithViewer.js'), 'renderHadithViewer', 'hadith');
const renderLibrary = lazyTab(() => import('./components/Library.js'), 'renderLibrary', 'library');
const renderAdhanTimes = lazyTab(() => import('./components/AdhanTimes.js'), 'renderAdhanTimes', 'prayerTimes');
const renderHisnMuslim = lazyTab(() => import('./components/HisnMuslim.js'), 'renderHisnMuslim', 'hisnMuslim');
const renderTasbih = lazyTab(() => import('./components/Tasbih.js'), 'renderTasbih', 'tasbih');
const renderSeerah = lazyTab(() => import('./components/Seerah.js'), 'renderSeerah', 'prophetSeerah');
const renderBookmarks = lazyTab(() => import('./components/Bookmarks.js'), 'renderBookmarks', 'bookmarks');
const renderQuiz = lazyTab(() => import('./components/Quiz.js'), 'renderQuiz', 'islamicQuiz');
const renderProphetStories = lazyTab(() => import('./components/ProphetStories.js'), 'renderProphetStories', 'prophetStories');
const renderSahabaStories = lazyTab(() => import('./components/SahabaStories.js'), 'renderSahabaStories', 'sahabaStories');
const renderAsmaUlHusna = lazyTab(() => import('./components/AsmaUlHusna.js'), 'renderAsmaUlHusna', 'asmaUlHusna');
const renderQiblaFinder = lazyTab(() => import('./components/QiblaFinder.js'), 'renderQiblaFinder', 'qiblaFinder');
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
    localStorage.removeItem('theme');

    let state = {
        activeTab: 'home',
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

    const TasbihBeadsIcon = ({className = 'w-6 h-6'} = {}) => `<svg class="${className}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path stroke-linecap="round" d="M5 4c1 5 3.5 8 7 8s6-3 7-8" opacity="0.35"/><circle cx="5.2" cy="5" r="1.6"/><circle cx="7" cy="9" r="1.6"/><circle cx="10" cy="11.4" r="1.6"/><circle cx="14" cy="11.4" r="1.6"/><circle cx="17" cy="9" r="1.6"/><circle cx="18.8" cy="5" r="1.6"/><path stroke-linecap="round" d="M12 12v4m0 0-1.5 4M12 16l1.5 4M12 16v5"/></svg>`;
    const getTabs = () => [
        { id: 'home', label: t('home'), icon: HomeIcon, mobileLabel: t('home') },
        { id: 'quran', label: t('quran'), icon: QuranIcon, mobileLabel: t('quran') },
        { id: 'hadith', label: t('hadith'), icon: HadithIcon, mobileLabel: t('hadithTab') },
        { id: 'tasbih', label: t('tasbih'), icon: TasbihBeadsIcon, mobileLabel: t('tasbihTab') },
        { id: 'adhan', label: t('prayerTimes'), icon: PrayerIcon, mobileLabel: t('adhanTab') },
    ];

    const applyStyles = () => {
        const root = document.documentElement;
        root.className = `light theme-classic ${state.arabicFont}`;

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
        const isHidden = state.activeTab === 'settings' || state.activeTab === 'credits' || (state.activeTab === 'quran' && state.isReaderMode);
        header.className = isHidden ? 'hidden' : 'bg-white sticky top-0 z-40 border-b border-[#e4e7ec]';
        if (isHidden) return;

        const isHome = state.activeTab === 'home';
        const isRtl = state.language === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

        // Shell-once: the header shell never changes except for the active tab
        // pill and the back button (home vs inner tab). Rebuilding it on every
        // navigation wasted work and reset its state, so only update those bits
        // unless the language changed or we moved between home and an inner tab.
        if (headerBuilt && lastHeaderLanguage === state.language && lastHeaderIsHome === isHome) {
            const DESK_ACTIVE = ['text-theme-700', 'bg-theme-50', 'font-bold', 'ring-1', 'ring-theme-100'];
            const DESK_INACTIVE = ['text-slate-600', 'hover:bg-slate-100', 'hover:text-slate-900'];
            header.querySelectorAll('[data-tab]').forEach(b => {
                const on = b.dataset.tab === state.activeTab;
                b.classList.remove(...(on ? DESK_INACTIVE : DESK_ACTIVE));
                b.classList.add(...(on ? DESK_ACTIVE : DESK_INACTIVE));
            });
            return;
        }

        header.innerHTML = `
            <div class="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
                <div class="flex justify-between items-center h-10 md:h-11">
                    <div class="flex items-center gap-1.5 md:gap-2">
                        ${!isHome ? `
                            <button id="header-back-btn" class="min-w-[40px] min-h-[40px] -ml-2 rounded-full hover:bg-slate-50 transition-colors flex items-center justify-center gap-1 text-slate-600" aria-label="Home">
                                ${BackIcon({className: "w-[18px] h-[18px]"})}
                            </button>
                        ` : ''}
                        <h1 dir="ltr" aria-label="Al Quran Web" class="text-sm md:text-base font-bold text-[#101828] whitespace-nowrap">Al Quran&nbsp;<span class="text-theme-700">Web</span></h1>
                    </div>
                    <nav class="hidden lg:flex items-center gap-0.5 text-[13px] font-medium">
                         ${getTabs().map(tab => `
                            <button data-tab="${tab.id}" class="flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${state.activeTab === tab.id ? 'text-theme-700 bg-theme-50 font-bold ring-1 ring-theme-100' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}">
                                ${tab.icon({className: "w-[15px] h-[15px]"})} <span>${tab.label}</span>
                            </button>
                        `).join('')}
                    </nav>
                    <div class="flex items-center gap-2">
                        <button id="header-settings-btn" class="min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-50 transition-colors text-slate-600 flex items-center justify-center" aria-label="Settings">
                            ${SettingsIcon({className: "w-[18px] h-[18px]"})}
                        </button>
                    </div>
                </div>
            </div>`;
        
        header.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { 
            state.activeTab = b.dataset.tab;
            state.isReaderMode = false;
            CACHE.readerView = 'list';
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
        const isHidden = (state.isReaderMode && state.activeTab === 'quran') || state.activeTab === 'settings' || state.activeTab === 'credits';
        mobileNav.className = isHidden ? 'hidden' : 'lg:hidden fixed bottom-0 left-0 right-0 bg-white z-50 border-t border-[#e4e7ec] pb-safe';
        mobileNavPlaceholder.className = isHidden ? 'hidden' : 'lg:hidden h-16';
        if (isHidden) return;

        // Shell-once: same idea as the header — only the active tab pill moves.
        if (mobileNavBuilt && lastNavLanguage === state.language) {
            const MOB_ACTIVE = ['text-theme-600'];
            const MOB_INACTIVE = ['text-slate-500', 'hover:text-slate-700'];
            mobileNav.querySelectorAll('button').forEach(b => {
                const on = b.dataset.tab === state.activeTab;
                b.classList.remove(...(on ? MOB_INACTIVE : MOB_ACTIVE));
                b.classList.add(...(on ? MOB_ACTIVE : MOB_INACTIVE));
                const tile = b.querySelector('div');
                tile?.classList.toggle('bg-theme-50', on);
                const svg = b.querySelector('svg');
                
            });
            return;
        }

        mobileNav.innerHTML = `
            <div class="flex items-center justify-around h-16 px-2 overflow-x-auto hide-scrollbar relative">
                ${getTabs().map(tab => `
                    <button data-tab="${tab.id}" class="relative flex-shrink-0 flex flex-col items-center justify-center w-16 h-full space-y-1 transition-colors ${state.activeTab === tab.id ? 'text-theme-600' : 'text-slate-500 hover:text-slate-700'}">
                        <div class="p-1.5 rounded-xl transition-colors ${state.activeTab === tab.id ? 'bg-theme-50' : ''}">
                            ${tab.icon({className: `w-5 h-5`})}
                        </div>
                        <span class="text-[11px] font-bold tracking-tight truncate w-full text-center transition-colors">${tab.mobileLabel}</span>
                    </button>`).join('')}
            </div>`;
        mobileNav.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { 
            state.activeTab = b.dataset.tab;
            state.isReaderMode = false;
            CACHE.readerView = 'list';
            render();
        }));
        mobileNavBuilt = true;
        lastNavLanguage = state.language;
    };

    let lastRenderedLanguage = state.language;

    // One shared way to open the reader: sets EVERY navigation store
    // (tab, hub mode, reader view, chrome mode, config) and forces a
    // remount, so Continue Reading / AI / deep links can never land
    // on a blank reader that nobody fetches data for.
    const openReader = (surahNumber, ayahNumber = 1) => {
        const num = parseInt(surahNumber, 10);
        if (!num || num < 1 || num > 114) return;
        state.activeTab = 'quran';
        state.quranMode = 'read';
        CACHE.hubMode = 'read';
        CACHE.selectedSurah = { number: num };
        CACHE.activeAyahForNav = ayahNumber || 1;
        CACHE.readerView = 'reader';
        if (CACHE.readerPageData && CACHE.readerPageData.number !== num) CACHE.readerPageData = null;
        state.isReaderMode = true;
        state.readerConfig = { surah: { number: num }, ayah: ayahNumber || 1 };
        state.isAIModalOpen = false;
        lastRenderedTab = null;
        render();
    };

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
                if (isCurrentlyReader === state.isReaderMode && !(CACHE.readerView === 'reader' && !isCurrentlyReader)) return;
            } else {
                return;
            }
        }

        if (currentContentCleanup) currentContentCleanup();
        mainContent.innerHTML = '';
        mainContent.className = state.isReaderMode && state.activeTab === 'quran'
            ? 'w-full px-0 py-0 pb-24'
            : 'w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 xl:px-12 py-4 md:py-6 pb-28';
        
        lastRenderedLanguage = state.language;
        lastRenderedTab = state.activeTab;

        const props = {
            ...state,
            setActiveTab: (t) => { state.activeTab = t; render(); },
            setQuranMode: (m) => { state.quranMode = m; CACHE.hubMode = m; if (m === 'listen') { CACHE.readerView = 'list'; state.isReaderMode = false; } },
            setHadithMode: (cfg) => {
                state.activeTab = 'hadith';
                state.hadithConfig = cfg;
                render();
            },
            setReaderMode: (c) => { state.isReaderMode = !!c; state.readerConfig = c; render(); },
            setLanguage: (l) => { state.language = l; setI18nLanguage(l); localStorage.setItem('language', l); render(); },
            setArabicFont: (f) => { state.arabicFont = f; applyStyles(); localStorage.setItem('arabicFont', f); render(); },
            setFontSize: (s) => { state.fontSize = s; applyStyles(); localStorage.setItem('fontSize', s); render(); },
            setReaderDisplayMode: (m) => { state.readerDisplayMode = m; localStorage.setItem('readerDisplayMode', m); render(); },
            navigateTo: ({ surahNumber, ayahNumber }) => openReader(surahNumber, ayahNumber),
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
            onBack: () => { state.activeTab = 'home'; state.isReaderMode = false; render(); },
            onOpenCredits: () => { state.activeTab = 'credits'; render(); }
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
            case 'credits': renderCreditsPage(mainContent, { ...props, onBack: () => { state.activeTab = 'settings'; render(); } }); break;
        }
        lastRenderedTab = state.activeTab;
    };

    let aiPreloadPromise = null;
    const preloadAI = () => {
        if (!aiPreloadPromise) aiPreloadPromise = import('./components/AIAssistant.js').catch(() => { aiPreloadPromise = null; return null; });
        return aiPreloadPromise;
    };
    const escapeHtmlApp = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
            <div class="relative w-full max-w-2xl bg-white rounded-2xl border border-[#e4e7ec] overflow-hidden flex flex-col h-[85dvh]">
                <div id="ai-modal-content" class="flex-1 overflow-hidden"></div>
            </div>
        `;

        document.body.appendChild(overlay);

        const content = overlay.querySelector('#ai-modal-content');
        // Instant shell: header, labeled Close/Clear, saved history and
        // input render NOW, before the AI chunk arrives. Clear works in
        // the shell too; the real component replaces it when loaded.
        let shellHistory = [];
        try { const parsed = JSON.parse(localStorage.getItem('ai_chat_history') || '[]'); if (Array.isArray(parsed)) shellHistory = parsed.filter(m => m && typeof m.text === 'string'); } catch (e) {}
        const shellRtl = state.language === 'ar';
        content.innerHTML = `
            <div class="flex flex-col h-full w-full px-4 py-4" dir="${shellRtl ? 'rtl' : 'ltr'}">
                <div class="flex items-center justify-between pb-4 mb-2 border-b border-slate-200">
                    <button type="button" id="ai-shell-close" class="min-h-[44px] px-3 -ms-2 rounded-full hover:bg-slate-100 text-sm font-bold text-slate-700" aria-label="${escapeHtmlApp(t('close'))}"><span aria-hidden="true" class="text-lg leading-none">×</span> ${escapeHtmlApp(t('close'))}</button>
                    <h2 class="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">${escapeHtmlApp(t('aiAssistant'))}</h2>
                    <button type="button" id="ai-shell-clear" class="min-h-[44px] px-3 rounded-full hover:bg-slate-100 text-slate-600 text-sm font-bold" aria-label="${escapeHtmlApp(t('clearChat'))}">${escapeHtmlApp(t('clearChat'))}</button>
                </div>
                <div class="flex-1 overflow-y-auto py-2 space-y-3 flex flex-col" id="ai-shell-history">
                    ${shellHistory.length ? shellHistory.map(m => `<div class="flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}"><div dir="auto" class="max-w-[85%] px-4 py-3 rounded-xl text-sm leading-relaxed break-words ${m.role === 'user' ? 'bg-[#101828] text-white' : 'bg-white text-slate-800 border border-[#e4e7ec]'}">${escapeHtmlApp(m.text)}</div></div>`).join('') : `<p class="text-sm text-slate-500 text-center py-8">${escapeHtmlApp(t('loading'))}</p>`}
                </div>
                <div class="pt-3"><div class="flex items-center gap-2 bg-white border border-slate-200 rounded-xl ps-4 pe-2 py-2">
                    <input type="text" disabled dir="${shellRtl ? 'rtl' : 'auto'}" style="text-align:start" placeholder="${escapeHtmlApp(t('askPlaceholder'))}" class="flex-1 min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none">
                    <span class="w-5 h-5 border-2 border-theme-500 border-t-transparent rounded-full animate-spin shrink-0" role="status" aria-label="${escapeHtmlApp(t('loading'))}"></span>
                </div></div>
            </div>`;
        content.querySelector('#ai-shell-close').onclick = () => { state.isAIModalOpen = false; render(); };
        content.querySelector('#ai-shell-clear').onclick = () => {
            if (confirm(t('confirmClearChat'))) { localStorage.removeItem('ai_chat_history'); content.querySelector('#ai-shell-history').innerHTML = ''; }
        };
        preloadAI().then((mod) => { if (!mod || !content.isConnected) return; const { renderAIAssistant } = mod; content.innerHTML = ''; return renderAIAssistant(content, {
            ...state,
            onBack: () => {
                state.isAIModalOpen = false;
                render();
            },
            navigateTo: (nav) => openReader(nav.surahNumber, nav.ayahNumber)
        }); }).catch(() => {
            if (content.isConnected) content.innerHTML = `<div class="h-full flex flex-col items-center justify-center gap-4 p-8 text-center"><p class="text-sm font-bold text-slate-700">${t('sectionLoadError')}</p><button type="button" class="btn-primary px-5 min-h-[44px] rounded-xl font-bold" onclick="location.reload()">${t('retry')}</button></div>`;
        });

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
        btn.className = "btn-primary fixed bottom-20 end-4 lg:bottom-8 lg:end-8 w-14 h-14 rounded-2xl flex items-center justify-center z-50 transition-colors";
        btn.title = t('aiAssistant') || 'AI assistant';
        btn.innerHTML = `
            ${SparklesIcon({className: "w-7 h-7"})}
        `;

        btn.addEventListener('click', () => {
            state.isAIModalOpen = true;
            render();
        });
        btn.addEventListener('pointerenter', preloadAI);
        btn.addEventListener('focus', preloadAI);
        btn.addEventListener('touchstart', preloadAI, { passive: true });
        if (window.requestIdleCallback) window.requestIdleCallback(preloadAI, { timeout: 4000 });
        else setTimeout(preloadAI, 2500);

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
            },
            credits: {
                title: 'Credits & Sources | Al Quran Web',
                description: 'Content credits and sources for Al Quran Web: QuranEnc, HadeethEnc, IslamHouse, Quran Foundation, MP3Quran, EveryAyah, Aladhan and AlQuran Cloud.'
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

    let applyingRoute = false;
    const render = () => {
        renderHeader(); renderMobileNav(); renderContent(); renderFloatingAI(); renderAIModal();
        if (!applyingRoute) updateUrl();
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
            window.history.pushState({
                tab: state.activeTab,
                hubMode: CACHE.hubMode,
                readerView: CACHE.readerView,
                surah: CACHE.selectedSurah?.number || null,
                ayah: CACHE.activeAyahForNav || 1,
            }, '', path);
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
                CACHE.hubMode = 'read';
                CACHE.selectedSurah = { number: surahNum };
                CACHE.activeAyahForNav = parseInt(parts[2]) || 1;
                CACHE.readerView = 'reader';
                state.isReaderMode = true;
                state.readerConfig = { surah: { number: surahNum }, ayah: CACHE.activeAyahForNav };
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
            const validTabs = getTabs().map(t => t.id).concat(['settings', 'credits', 'bookmarks', 'quiz', 'stories', 'sahaba', 'asma', 'qibla', 'library', 'hisn', 'seerah']);
            if (validTabs.includes(parts[0])) {
                state.activeTab = parts[0];
            }
        }
    };

    window.addEventListener('popstate', (e) => {
        applyingRoute = true;
        try {
            if (e.state && e.state.tab) {
                state.activeTab = e.state.tab;
                CACHE.hubMode = e.state.hubMode || CACHE.hubMode;
                if (e.state.tab === 'quran' && e.state.readerView === 'reader' && e.state.surah) {
                    CACHE.selectedSurah = { number: e.state.surah };
                    CACHE.activeAyahForNav = e.state.ayah || 1;
                    CACHE.readerView = 'reader';
                    if (CACHE.readerPageData && CACHE.readerPageData.number !== e.state.surah) CACHE.readerPageData = null;
                    state.isReaderMode = true;
                    state.readerConfig = { surah: { number: e.state.surah }, ayah: e.state.ayah || 1 };
                } else {
                    CACHE.readerView = 'list';
                    state.isReaderMode = false;
                    state.readerConfig = null;
                }
                lastRenderedTab = null;
                render();
            } else {
                state.isReaderMode = false;
                state.readerConfig = null;
                CACHE.readerView = 'list';
                handleInitialRouting();
                lastRenderedTab = null;
                render();
            }
        } finally { applyingRoute = false; }
    });

    initI18n(state.language);
    handleInitialRouting();
    applyStyles();
    appContainer.className = 'min-h-screen text-ink transition-colors duration-300';
    [header, mainContent, mobileNavPlaceholder, mobileNav].forEach(el => appContainer.appendChild(el));
    rootElement.innerHTML = ''; rootElement.appendChild(appContainer);

    // Global Event Listeners
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.isAIModalOpen) { state.isAIModalOpen = false; render(); }
    });
    window.addEventListener('ask-ai-tafsir', (e) => {
        const { surahName, ayahNum, text } = e.detail;
        window.aiAssistantInitialPrompt = t('aiExplainVersePrompt', { surahName, ayahNum, text });
        state.isAIModalOpen = true;
        render();
    });

    render();
};

export default App;
