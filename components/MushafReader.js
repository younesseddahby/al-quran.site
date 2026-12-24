import { createSpinner } from './Spinner.js';
import { renderErrorState } from './UI.js';
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon, BookmarkIcon, BookmarkSolidIcon, SettingsIcon } from './Icons.js';
import { t, getCurrentLanguage } from '../i18n.js';
import { fetchWithRetry } from '../utils/fetchUtils.js';

// Mushaf mode: Arabic only, one full printed-mushaf page at a time
// (604 pages, Madani mushaf pagination via api.alquran.cloud).
//
// Exported API:
//   renderMushafReader(container, cache, props, opts) -> cleanupFn
//   opts: {
//     initialPage,                  // 1..604 (wins over initialSurah)
//     initialSurah, initialAyah,    // used to resolve the page when no
//                                   // initialPage, and to pre-select an ayah
//     onExit(),                     // back button
//     onOpenTranslation(surah, ayah),
//     onPageChange(page, firstSurah, firstAyah),
//   }
//   props (all optional, read defensively): bookmarks, toggleBookmark,
//   fontSize ('x-small'|'small'|'medium'|'large'|'x-large'|'xx-large'|
//   'xxx-large').
// Pure helpers mushafStripBismillah / clampPage are exported for tests.

export const MUSHAF_TOTAL_PAGES = 604;

const API_BASE = 'https://api.alquran.cloud/v1';
// Exact api.alquran.cloud uthmani prefix (shadda before fatha); escapes
// keep the diacritic order unambiguous in source.
const BISMILLAH = '\u0628\u0650\u0633\u0652\u0645\u0650 \u0671\u0644\u0644\u0651\u064e\u0647\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u0652\u0645\u064e\u0670\u0646\u0650 \u0671\u0644\u0631\u0651\u064e\u062d\u0650\u064a\u0645\u0650';

// --- pure helpers (testable, no DOM) -------------------------------------

// Clamp any input to a valid mushaf page number. Non-numeric -> 1.
export const clampPage = (value) => {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n)) return 1;
    return Math.min(MUSHAF_TOTAL_PAGES, Math.max(1, n));
};

// The page endpoint prefixes ayah 1 of every surah except 1 and 9 with the
// bismillah. Strip that prefix so it can be shown as its own centered line
// under the surah header. Surah 1 ayah 1 IS the bismillah (kept as an
// ayah); surah 9 has none. Comparison ignores diacritics so small
// orthographic variants of the prefix still strip cleanly.
const stripDiacritics = (word) => String(word)
    .replace(/[ً-ٰٟۖ-ۭـ]/g, '')
    .replace(/ٱ/g, 'ا');

export const mushafStripBismillah = (text, surahNumber, numberInSurah = 1) => {
    const original = String(text ?? '');
    if (numberInSurah !== 1 || surahNumber === 1 || surahNumber === 9) return original;
    if (original.startsWith(BISMILLAH)) {
        const rest = original.slice(BISMILLAH.length).trim();
        return rest || original;
    }
    const words = original.trim().split(/\s+/);
    const head = words.slice(0, 4).map(stripDiacritics).join(' ');
    if (head === 'بسم الله الرحمن الرحيم' && words.length > 4) {
        return words.slice(4).join(' ');
    }
    return original;
};

// First ayah of each juz (same mapping as QuranReader's JUZ_MAPPING);
// the page is resolved through the ayah endpoint.
export const MUSHAF_JUZ_STARTS = [
    [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148],
    [5, 82], [6, 111], [7, 88], [8, 41], [9, 93], [11, 6],
    [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1],
    [25, 21], [27, 56], [29, 46], [33, 31], [36, 28], [39, 32],
    [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];

// --- component ------------------------------------------------------------

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// t() returns the key itself when a translation is missing; fall back then.
const tx = (key, fallback) => {
    const value = t(key);
    return (!value || value === key) ? fallback : value;
};

const FONT_SIZES = ['x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];

export const renderMushafReader = (container, cache, props, opts) => {
    props = props || {};
    opts = opts || {};
    cache = cache || {};

    const isAr = getCurrentLanguage() === 'ar';
    const fontSizeClass = `font-size-${FONT_SIZES.includes(props.fontSize) ? props.fontSize : 'medium'}`;
    const arabicNum = (n) => Number(n).toLocaleString('ar-EG');

    // Page cache shared through the app cache object when provided, so
    // leaving and re-entering mushaf mode does not refetch visited pages.
    if (!(cache.mushafPages instanceof Map)) cache.mushafPages = new Map();
    const pageCache = cache.mushafPages;
    const ayahPageCache = new Map(); // "surah:ayah" -> page

    let destroyed = false;
    let requestSeq = 0;
    let page = null;               // current page number once known
    let ayahs = [];                // ayahs of the current page
    let selected = null;           // { surah, ayah } | null
    let offlineNote = false;
    let surahList = Array.isArray(cache.surahs) && cache.surahs.length === 114 ? cache.surahs : null;
    let firstLoadDone = false;

    if (opts.initialSurah && opts.initialAyah) {
        selected = { surah: Number(opts.initialSurah), ayah: Number(opts.initialAyah) };
    }

    const storedPage = () => {
        try { return clampPage(localStorage.getItem('mushaf_page')); } catch (e) { return 1; }
    };

    // --- data -------------------------------------------------------------

    const fetchJson = async (url) => {
        const res = await fetchWithRetry(url);
        const json = (res && typeof res.json === 'function') ? await res.json() : res;
        if (!json || json.code !== 200 || !json.data) throw new Error('Bad API response');
        return json.data;
    };

    const fetchPageData = async (pageNum) => {
        const n = clampPage(pageNum);
        if (pageCache.has(n)) return pageCache.get(n);
        const data = await fetchJson(`${API_BASE}/page/${n}/quran-uthmani`);
        if (!Array.isArray(data.ayahs) || data.ayahs.length === 0) throw new Error('Empty page');
        pageCache.set(n, data.ayahs);
        // Keep the cache bounded; Map iteration order is insertion order.
        while (pageCache.size > 40) pageCache.delete(pageCache.keys().next().value);
        return data.ayahs;
    };

    const resolveAyahPage = async (surah, ayah) => {
        const key = `${surah}:${ayah}`;
        if (ayahPageCache.has(key)) return ayahPageCache.get(key);
        const data = await fetchJson(`${API_BASE}/ayah/${surah}:${ayah}`);
        const resolved = clampPage(data.page);
        ayahPageCache.set(key, resolved);
        return resolved;
    };

    const fetchSurahList = async () => {
        if (surahList) return surahList;
        try {
            const cached = JSON.parse(localStorage.getItem('surah_list_cache'));
            if (Array.isArray(cached) && cached.length === 114) {
                surahList = cached;
                cache.surahs = cached;
                return surahList;
            }
        } catch (e) { /* fall through to network */ }
        const data = await fetchJson(`${API_BASE}/surah`);
        surahList = data.map(s => ({
            number: s.number,
            name: s.name,
            englishName: s.englishName,
            numberOfAyahs: s.numberOfAyahs,
            revelationType: s.revelationType,
        }));
        cache.surahs = surahList;
        try { localStorage.setItem('surah_list_cache', JSON.stringify(surahList)); } catch (e) { /* quota */ }
        return surahList;
    };

    const saveLastPageData = (pageNum, pageAyahs) => {
        try {
            localStorage.setItem('mushaf_page', String(pageNum));
            localStorage.setItem('mushaf_last_page_data', JSON.stringify({ page: pageNum, ayahs: pageAyahs }));
        } catch (e) { /* quota: offline copy is best-effort */ }
        cache.mushafPage = pageNum;
    };

    const readLastPageData = (pageNum) => {
        try {
            const saved = JSON.parse(localStorage.getItem('mushaf_last_page_data'));
            if (saved && saved.page === pageNum && Array.isArray(saved.ayahs) && saved.ayahs.length) {
                return saved.ayahs;
            }
        } catch (e) { /* ignore */ }
        return null;
    };

    // --- derived state ------------------------------------------------------

    const selectedAyah = () => (selected
        ? ayahs.find(a => a.surah.number === selected.surah && a.numberInSurah === selected.ayah) || null
        : null);

    // Reference used by the top bar / translation button: the selected
    // ayah when it is on this page, otherwise the first ayah of the page.
    const currentRef = () => {
        const sel = selectedAyah();
        if (sel) return { surah: sel.surah.number, ayah: sel.numberInSurah, surahMeta: sel.surah };
        const first = ayahs[0];
        if (first) return { surah: first.surah.number, ayah: first.numberInSurah, surahMeta: first.surah };
        return { surah: Number(opts.initialSurah) || 1, ayah: Number(opts.initialAyah) || 1, surahMeta: null };
    };

    const isBookmarked = (surah, ayah) =>
        (props.bookmarks?.quran || []).some(b => b.id === `${surah}:${ayah}`);

    // --- rendering ----------------------------------------------------------

    const revelationLabel = (type) => {
        if (!type) return '';
        if (isAr) return type === 'Meccan' ? 'مكية' : 'مدنية';
        return type;
    };

    const surahBandHtml = (surah) => `
        <div class="surah-band my-5 px-4 py-3 text-center">
            <p class="font-amiri text-[28px] leading-relaxed text-slate-900">${escapeHtml(surah.name)}</p>
            <p class="text-[12px] font-bold text-slate-700">${escapeHtml(surah.englishName)}${surah.englishNameTranslation ? ` · ${escapeHtml(surah.englishNameTranslation)}` : ''}</p>
            <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1">
                ${escapeHtml(tx('surah', 'Surah'))} ${surah.number} · ${surah.numberOfAyahs} ${escapeHtml(tx('ayahs', 'Ayahs'))} · ${escapeHtml(revelationLabel(surah.revelationType))}
            </p>
        </div>
        ${(surah.number !== 1 && surah.number !== 9)
            ? `<p dir="rtl" class="font-amiri text-center text-slate-900 my-4" style="font-size: var(--arabic-size); line-height: 2;">${BISMILLAH}</p>`
            : ''}`;

    const ayahHtml = (a) => {
        const text = mushafStripBismillah(a.text, a.surah.number, a.numberInSurah);
        const isSelected = selected && selected.surah === a.surah.number && selected.ayah === a.numberInSurah;
        const sajda = a.sajda
            ? ` <span class="ayah-number-end text-theme-700" title="Sajda" aria-label="Sajda">۩</span>`
            : '';
        return `<span class="mushaf-ayah cursor-pointer rounded px-0.5 ${isSelected ? 'bg-theme-500/15' : ''}" tabindex="0" role="button" data-surah="${a.surah.number}" data-ayah="${a.numberInSurah}" aria-label="${escapeHtml(tx('surah', 'Surah'))} ${a.surah.number} ${escapeHtml(tx('ayah', 'Ayah'))} ${a.numberInSurah}">${escapeHtml(text)} <span class="ayah-number-end text-theme-700">۝${arabicNum(a.numberInSurah)}</span>${sajda}</span> `;
    };

    const pageBodyHtml = () => {
        const first = ayahs[0];
        const last = ayahs[ayahs.length - 1];
        const juzLabel = first.juz === last.juz ? `${first.juz}` : `${first.juz}–${last.juz}`;
        const firstHizb = Math.ceil(first.hizbQuarter / 4);
        const lastHizb = Math.ceil(last.hizbQuarter / 4);
        const hizbLabel = firstHizb === lastHizb ? `${firstHizb}` : `${firstHizb}–${lastHizb}`;
        const juzText = isAr ? `الجزء ${arabicNum(first.juz)}${first.juz !== last.juz ? `–${arabicNum(last.juz)}` : ''}` : `${tx('juz', 'Juz')} ${juzLabel}`;
        const hizbText = isAr ? `الحزب ${arabicNum(firstHizb)}${firstHizb !== lastHizb ? `–${arabicNum(lastHizb)}` : ''}` : `${tx('hizb', 'Hizb')} ${hizbLabel}`;

        // Flowing text, split into segments wherever a surah starts so the
        // header band + bismillah can sit between segments, like print.
        let flow = '';
        let segment = '';
        const flush = () => {
            if (segment) flow += `<p dir="rtl" class="quran-arabic-text text-slate-900">${segment}</p>`;
            segment = '';
        };
        ayahs.forEach(a => {
            if (a.numberInSurah === 1) {
                flush();
                flow += surahBandHtml(a.surah);
            }
            segment += ayahHtml(a);
        });
        flush();

        return `
            <div class="flex items-center justify-between gap-3 border-b border-slate-200 pb-3 mb-2">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${escapeHtml(juzText)}</span>
                <span class="font-amiri text-lg leading-none text-slate-900">${escapeHtml(currentRef().surahMeta?.name || first.surah.name)}</span>
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${escapeHtml(hizbText)}</span>
            </div>
            ${offlineNote ? `<p class="text-[11px] font-bold text-slate-500 text-center py-2">${escapeHtml(isAr ? 'غير متصل — يتم عرض الصفحة المحفوظة' : 'Offline — showing the saved page')}</p>` : ''}
            ${flow}
            <div class="mt-8 pt-4 border-t border-slate-200 flex flex-col items-center gap-1">
                <span class="w-10 h-10 rounded-full border border-slate-300 flex items-center justify-center text-[13px] font-bold text-slate-700">${page}</span>
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${escapeHtml(tx('page', 'Page'))} ${page} / ${MUSHAF_TOTAL_PAGES}</span>
            </div>`;
    };

    const selectedBarHtml = () => {
        const sel = selectedAyah();
        if (!sel) return '';
        const bookmarked = isBookmarked(sel.surah.number, sel.numberInSurah);
        return `
        <div id="mushaf-selected-bar" class="reader-selected-bar fixed bottom-20 inset-x-0 z-[59] px-3 pb-2 pointer-events-none">
            <div class="max-w-3xl mx-auto bg-white border border-[#e4e7ec] rounded-xl px-3 py-2 flex items-center justify-between gap-2 pointer-events-auto">
                <span class="text-[12px] font-bold text-slate-700 truncate">${escapeHtml(sel.surah.englishName)} ${sel.surah.number}:${sel.numberInSurah}</span>
                <span class="flex items-center gap-2 shrink-0">
                    ${typeof props.toggleBookmark === 'function' ? `
                    <button id="mushaf-selected-bookmark" aria-label="${escapeHtml(tx('bookmarks', 'Bookmark'))}" class="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:text-theme-600 hover:border-theme-500/40">
                        ${bookmarked ? BookmarkSolidIcon({ className: 'w-5 h-5 text-theme-600' }) : BookmarkIcon({ className: 'w-5 h-5' })}
                    </button>` : ''}
                    <button id="mushaf-selected-close" aria-label="Clear selection" class="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600">${CloseIcon({ className: 'w-5 h-5' })}</button>
                </span>
            </div>
        </div>`;
    };

    // Full shell render. The top bar is rendered synchronously on mount
    // (id="mushaf-topbar") so the parent can detect the mounted view even
    // while the first page is still loading.
    const render = (bodyHtml) => {
        if (destroyed) return;
        const ref = currentRef();
        const BackIcon = isAr ? ArrowRightIcon : ArrowLeftIcon;
        const bookmarked = isBookmarked(ref.surah, ref.ayah);
        const atFirst = page !== null && page <= 1;
        const atLast = page !== null && page >= MUSHAF_TOTAL_PAGES;

        container.innerHTML = `
        <div id="mushaf-topbar" class="sticky top-0 z-[60] bg-white border-b border-[#e4e7ec] flex items-center px-2 md:px-4 min-h-14 md:min-h-16 justify-between gap-1">
            <button type="button" id="mushaf-back" aria-label="${escapeHtml(tx('back', 'Back'))}" class="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center border border-slate-200 shrink-0">
                ${BackIcon({ className: 'w-5 h-5' })}
            </button>
            <button type="button" data-sidebar-open class="lg:hidden min-h-[44px] px-3 rounded-xl border border-slate-200 text-[12px] font-bold text-slate-700 shrink-0">${escapeHtml(tx('surah', 'Surah'))}</button>
            <div class="min-w-0 flex-1 px-1">
                <div class="flex items-center gap-2 min-w-0">
                    <h2 class="font-amiri text-xl md:text-2xl font-bold leading-none text-slate-900 truncate">${escapeHtml(ref.surahMeta?.name || tx('mushaf', 'Mushaf'))}</h2>
                    <button type="button" id="mushaf-page-chip" aria-label="Jump to page, surah or juz" class="btn-primary min-h-[44px] px-3 rounded-full font-bold text-[11px] uppercase tracking-wider shrink-0">${escapeHtml(tx('page', 'Page'))} ${page ?? '…'} / ${MUSHAF_TOTAL_PAGES}</button>
                </div>
                <p class="text-[11px] text-slate-500 uppercase tracking-wider font-bold truncate">${escapeHtml(ref.surahMeta?.englishName || '')}${ref.surahMeta ? ` · ${escapeHtml(tx('surah', 'Surah'))} ${ref.surah}` : ''}</p>
            </div>
            <div class="hidden sm:flex p-1 bg-white border border-[#e4e7ec] rounded-full shrink-0" role="tablist" aria-label="Reading mode">
                <button type="button" class="min-h-[44px] px-3 text-[12px] font-bold rounded-full btn-primary" aria-current="true">${escapeHtml(tx('mushafMode', 'Mushaf'))}</button>
                <button type="button" id="mushaf-translation" class="min-h-[44px] px-3 text-[12px] font-bold rounded-full text-slate-600">${escapeHtml(tx('translationMode', 'Translation'))}</button>
            </div>
            <button type="button" id="mushaf-translation-mobile" class="sm:hidden min-h-[44px] px-3 rounded-xl border border-slate-200 text-[12px] font-bold text-slate-700 shrink-0">${escapeHtml(tx('translationMode', 'Translation'))}</button>
            <button type="button" id="mushaf-settings" aria-label="Reader settings" class="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center border border-slate-200 shrink-0">${SettingsIcon({ className: 'w-5 h-5' })}</button>
        </div>

        <div class="pt-4 pb-8 w-full ${fontSizeClass}" data-mushaf-body>
            <div class="max-w-3xl mx-auto px-3 md:px-6">
                <div id="mushaf-page-card" class="mushaf-frame bg-white px-4 sm:px-8 py-6">
                    ${bodyHtml}
                </div>
            </div>
        </div>

        ${selectedBarHtml()}

        <div id="mushaf-bottombar" class="sticky bottom-0 z-[60] bg-white border-t border-[#e4e7ec]">
            <div class="max-w-3xl mx-auto min-h-16 px-3 md:px-6 flex items-center justify-between gap-2">
                <button type="button" id="mushaf-next" ${atLast ? 'disabled' : ''} class="min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-[12px] font-bold ${atLast ? 'text-slate-300 cursor-not-allowed' : 'text-slate-700 hover:bg-slate-100 border border-slate-200'}">
                    ${ArrowLeftIcon({ className: 'w-5 h-5' })}
                    <span>${escapeHtml(tx('nextPage', 'Next page'))}</span>
                </button>
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">${escapeHtml(tx('page', 'Page'))} ${page ?? '…'} / ${MUSHAF_TOTAL_PAGES}</span>
                <button type="button" id="mushaf-prev" ${atFirst ? 'disabled' : ''} class="min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-[12px] font-bold ${atFirst ? 'text-slate-300 cursor-not-allowed' : 'text-slate-700 hover:bg-slate-100 border border-slate-200'}">
                    <span>${escapeHtml(tx('prevPage', 'Previous page'))}</span>
                    ${ArrowRightIcon({ className: 'w-5 h-5' })}
                </button>
            </div>
        </div>`;

        bindChrome();
    };

    const renderLoading = () => {
        render(`<div class="flex min-h-[50vh] flex-col items-center justify-center">${createSpinner(tx('loading', 'Loading...')).outerHTML}</div>`);
    };

    const renderError = (retryPage) => {
        render('<div id="mushaf-error"></div>');
        const slot = container.querySelector('#mushaf-error');
        if (!slot) return;
        try {
            slot.appendChild(renderErrorState(tx('pageLoadError', 'Failed to load page. Check your internet connection.'), () => loadPage(retryPage)));
        } catch (e) {
            slot.innerHTML = `
                <div class="flex flex-col items-center justify-center py-16 gap-4 text-center">
                    <p class="text-sm font-bold text-slate-700">${escapeHtml(tx('pageLoadError', 'Failed to load page. Check your internet connection.'))}</p>
                    <button id="mushaf-retry" class="min-h-[44px] px-5 rounded-xl bg-theme-600 text-white text-sm font-bold hover:bg-theme-700">${escapeHtml(tx('retry', 'Retry'))}</button>
                </div>`;
            slot.querySelector('#mushaf-retry').onclick = () => loadPage(retryPage);
        }
    };

    // --- actions ------------------------------------------------------------

    const selectAyah = (surah, ayah, { persist = true } = {}) => {
        selected = { surah, ayah };
        const sel = selectedAyah();
        if (sel && persist) {
            try {
                localStorage.setItem('quran_last_read', JSON.stringify({
                    surah: sel.surah.number,
                    ayah: sel.numberInSurah,
                    surahName: sel.surah.englishName,
                    totalAyahs: sel.surah.numberOfAyahs,
                    page,
                }));
            } catch (e) { /* ignore */ }
        }
        // Re-render keeps top bar title, bookmark state and the selected
        // bar in sync; scroll position is preserved across the swap.
        const scrollY = window.scrollY;
        render(pageBodyHtml());
        window.scrollTo(0, scrollY);
        container.querySelector(`.mushaf-ayah[data-surah="${surah}"][data-ayah="${ayah}"]`)
            ?.focus({ preventScroll: true });
    };

    const toggleSelectedBookmark = () => {
        if (typeof props.toggleBookmark !== 'function' || !ayahs.length) return;
        const ref = currentRef();
        const ayah = ayahs.find(a => a.surah.number === ref.surah && a.numberInSurah === ref.ayah);
        props.toggleBookmark('quran', {
            id: `${ref.surah}:${ref.ayah}`,
            surahNum: ref.surah,
            ayahNum: ref.ayah,
            title: `${tx('surah', 'Surah')} ${ref.surah}: ${ref.surahMeta?.englishName || ''}`,
            subtitle: `${tx('ayah', 'Ayah')} ${ref.ayah}`,
            text: ayah ? ayah.text : '',
            lang: 'ar',
        });
        const scrollY = window.scrollY;
        render(pageBodyHtml());
        window.scrollTo(0, scrollY);
    };

    const openTranslation = () => {
        const ref = currentRef();
        if (typeof opts.onOpenTranslation === 'function') opts.onOpenTranslation(ref.surah, ref.ayah);
    };

    const goToPage = (pageNum) => {
        const n = clampPage(pageNum);
        if (n === page && ayahs.length) return;
        // A selection from another page no longer applies.
        selected = null;
        loadPage(n);
    };

    const nextPage = () => { if (page !== null && page < MUSHAF_TOTAL_PAGES) goToPage(page + 1); };
    const prevPage = () => { if (page !== null && page > 1) goToPage(page - 1); };

    const bindChrome = () => {
        container.querySelector('#mushaf-back').onclick = () => {
            if (typeof opts.onExit === 'function') opts.onExit();
        };
        container.querySelector('#mushaf-translation').onclick = openTranslation;
        container.querySelector('#mushaf-translation-mobile').onclick = openTranslation;
        container.querySelector('[data-sidebar-open]').onclick = () => { if (typeof opts.onOpenSidebar === 'function') opts.onOpenSidebar(); };
        container.querySelector('#mushaf-settings').onclick = () => { if (typeof opts.onOpenSettings === 'function') opts.onOpenSettings(); };
        container.querySelector('#mushaf-page-chip').onclick = openJumpModal;
        container.querySelector('#mushaf-next').onclick = nextPage;
        container.querySelector('#mushaf-prev').onclick = prevPage;
        const selectedBookmarkBtn = container.querySelector('#mushaf-selected-bookmark');
        if (selectedBookmarkBtn) selectedBookmarkBtn.onclick = toggleSelectedBookmark;
        const selectedCloseBtn = container.querySelector('#mushaf-selected-close');
        if (selectedCloseBtn) selectedCloseBtn.onclick = () => {
            selected = null;
            const scrollY = window.scrollY;
            render(pageBodyHtml());
            window.scrollTo(0, scrollY);
        };

        const card = container.querySelector('#mushaf-page-card');
        card.addEventListener('click', (e) => {
            const el = e.target.closest('.mushaf-ayah');
            if (el) selectAyah(parseInt(el.dataset.surah, 10), parseInt(el.dataset.ayah, 10));
        });
        card.addEventListener('keydown', (e) => {
            const el = e.target.closest?.('.mushaf-ayah');
            if (el && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                selectAyah(parseInt(el.dataset.surah, 10), parseInt(el.dataset.ayah, 10));
            }
        });
    };

    // --- page loading ---------------------------------------------------------

    const loadPage = async (pageNum) => {
        const n = clampPage(pageNum);
        const seq = ++requestSeq;
        page = n;
        offlineNote = false;
        if (!pageCache.has(n)) {
            ayahs = [];
            renderLoading();
        }
        try {
            const data = await fetchPageData(n);
            if (destroyed || seq !== requestSeq) return;
            ayahs = data;
            if (selected && !selectedAyah()) selected = null;
            saveLastPageData(n, data);
            render(pageBodyHtml());
            window.scrollTo(0, 0);
            if (!firstLoadDone) {
                firstLoadDone = true;
                // Bring a pre-selected ayah (deep link) into view once.
                const sel = selectedAyah();
                if (sel && !(sel === ayahs[0])) {
                    container.querySelector(`.mushaf-ayah[data-surah="${sel.surah.number}"][data-ayah="${sel.numberInSurah}"]`)
                        ?.scrollIntoView({ block: 'center' });
                }
            }
            if (typeof opts.onPageChange === 'function') {
                try { opts.onPageChange(n, ayahs[0].surah.number, ayahs[0].numberInSurah); } catch (e) { /* parent callback */ }
            }
            // Quietly prefetch neighbours for instant page turns.
            if (n < MUSHAF_TOTAL_PAGES) fetchPageData(n + 1).catch(() => {});
            if (n > 1) fetchPageData(n - 1).catch(() => {});
        } catch (e) {
            if (destroyed || seq !== requestSeq) return;
            const saved = readLastPageData(n);
            if (saved) {
                ayahs = saved;
                offlineNote = true;
                if (selected && !selectedAyah()) selected = null;
                try { localStorage.setItem('mushaf_page', String(n)); } catch (err) { /* ignore */ }
                cache.mushafPage = n;
                render(pageBodyHtml());
                window.scrollTo(0, 0);
                if (typeof opts.onPageChange === 'function') {
                    try { opts.onPageChange(n, ayahs[0].surah.number, ayahs[0].numberInSurah); } catch (err) { /* parent callback */ }
                }
            } else {
                ayahs = [];
                renderError(n);
            }
        }
    };

    // --- jump modal -----------------------------------------------------------

    const closeJumpModal = () => document.getElementById('mushaf-jump-modal')?.remove();
    const jumpModalOpen = () => !!document.getElementById('mushaf-jump-modal');

    const openJumpModal = () => {
        closeJumpModal();
        const modal = document.createElement('div');
        modal.id = 'mushaf-jump-modal';
        modal.className = 'fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/60';
        const surahOptions = surahList
            ? surahList.map(s => `<option value="${s.number}" ${s.number === currentRef().surah ? 'selected' : ''}>${s.number}. ${escapeHtml(s.englishName)} — ${escapeHtml(s.name)}</option>`).join('')
            : `<option value="">${escapeHtml(tx('loading', 'Loading...'))}</option>`;
        const juzOptions = MUSHAF_JUZ_STARTS.map(([s, a], i) =>
            `<option value="${i + 1}">${escapeHtml(tx('juz', 'Juz'))} ${i + 1} · ${s}:${a}</option>`).join('');
        modal.innerHTML = `
        <div class="bg-white rounded-xl border border-slate-200 shadow-sm w-full max-w-md p-5 max-h-[90vh] overflow-y-auto">
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-base font-bold text-slate-900">${escapeHtml(tx('jumpToPage', 'Go to page'))}</h3>
                <button id="mushaf-jump-close" aria-label="Close" class="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600">${CloseIcon({ className: 'w-5 h-5' })}</button>
            </div>
            <p id="mushaf-jump-error" class="hidden text-[12px] font-bold text-red-600 mb-3"></p>

            <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="mushaf-jump-page">${escapeHtml(tx('page', 'Page'))} (1–${MUSHAF_TOTAL_PAGES})</label>
            <div class="flex gap-2 mb-4">
                <input id="mushaf-jump-page" type="number" inputmode="numeric" min="1" max="${MUSHAF_TOTAL_PAGES}" value="${page ?? 1}" class="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-300 outline-none focus:border-theme-500 text-sm font-bold text-slate-800">
                <button id="mushaf-jump-page-go" class="min-h-[44px] px-5 rounded-lg bg-theme-600 text-white text-sm font-bold hover:bg-theme-700">${escapeHtml(tx('goTo', 'Go'))}</button>
            </div>

            <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="mushaf-jump-surah">${escapeHtml(tx('selectSurah', 'Select Surah'))}</label>
            <div class="flex gap-2 mb-4">
                <select id="mushaf-jump-surah" class="flex-1 min-w-0 min-h-[44px] px-2 rounded-lg border border-slate-300 outline-none focus:border-theme-500 bg-white text-sm font-bold text-slate-800">${surahOptions}</select>
                <button id="mushaf-jump-surah-go" class="min-h-[44px] px-5 rounded-lg bg-theme-600 text-white text-sm font-bold hover:bg-theme-700">${escapeHtml(tx('goTo', 'Go'))}</button>
            </div>

            <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="mushaf-jump-juz">${escapeHtml(tx('selectJuz', 'Select Juz'))}</label>
            <div class="flex gap-2">
                <select id="mushaf-jump-juz" class="flex-1 min-w-0 min-h-[44px] px-2 rounded-lg border border-slate-300 outline-none focus:border-theme-500 bg-white text-sm font-bold text-slate-800">${juzOptions}</select>
                <button id="mushaf-jump-juz-go" class="min-h-[44px] px-5 rounded-lg bg-theme-600 text-white text-sm font-bold hover:bg-theme-700">${escapeHtml(tx('goTo', 'Go'))}</button>
            </div>
        </div>`;
        document.body.appendChild(modal);

        const errorEl = modal.querySelector('#mushaf-jump-error');
        const showError = (msg) => { errorEl.textContent = msg; errorEl.classList.remove('hidden'); };
        const setBusy = (btn, busy) => {
            btn.disabled = busy;
            btn.textContent = busy ? '…' : tx('goTo', 'Go');
        };

        modal.addEventListener('click', (e) => { if (e.target === modal) closeJumpModal(); });
        modal.querySelector('#mushaf-jump-close').onclick = closeJumpModal;

        const pageInput = modal.querySelector('#mushaf-jump-page');
        const goPage = () => {
            const raw = parseInt(pageInput.value, 10);
            if (!Number.isFinite(raw)) {
                showError(isAr ? 'أدخل رقم صفحة صحيحا' : 'Enter a valid page number.');
                return;
            }
            closeJumpModal();
            goToPage(clampPage(raw));
        };
        modal.querySelector('#mushaf-jump-page-go').onclick = goPage;
        pageInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') goPage(); });

        const surahSelect = modal.querySelector('#mushaf-jump-surah');
        if (!surahList) {
            fetchSurahList().then(list => {
                if (!modal.isConnected) return;
                surahSelect.innerHTML = list.map(s =>
                    `<option value="${s.number}" ${s.number === currentRef().surah ? 'selected' : ''}>${s.number}. ${escapeHtml(s.englishName)} — ${escapeHtml(s.name)}</option>`).join('');
            }).catch(() => {
                if (modal.isConnected) showError(tx('fetchSurahListError', 'Failed to fetch surah list.'));
            });
        }
        const surahGoBtn = modal.querySelector('#mushaf-jump-surah-go');
        surahGoBtn.onclick = async () => {
            const surah = parseInt(surahSelect.value, 10);
            if (!Number.isFinite(surah) || surah < 1 || surah > 114) {
                showError(isAr ? 'اختر سورة' : 'Select a surah.');
                return;
            }
            setBusy(surahGoBtn, true);
            try {
                const target = await resolveAyahPage(surah, 1);
                if (destroyed) return;
                closeJumpModal();
                selected = { surah, ayah: 1 };
                if (target === page) { render(pageBodyHtml()); window.scrollTo(0, 0); }
                else loadPage(target);
            } catch (e) {
                if (modal.isConnected) { setBusy(surahGoBtn, false); showError(tx('pageLoadError', 'Failed to load page. Check your internet connection.')); }
            }
        };

        const juzSelect = modal.querySelector('#mushaf-jump-juz');
        const juzGoBtn = modal.querySelector('#mushaf-jump-juz-go');
        juzGoBtn.onclick = async () => {
            const juz = Math.min(30, Math.max(1, parseInt(juzSelect.value, 10) || 1));
            const [surah, ayah] = MUSHAF_JUZ_STARTS[juz - 1];
            setBusy(juzGoBtn, true);
            try {
                const target = await resolveAyahPage(surah, ayah);
                if (destroyed) return;
                closeJumpModal();
                selected = { surah, ayah };
                if (target === page) { render(pageBodyHtml()); window.scrollTo(0, 0); }
                else loadPage(target);
            } catch (e) {
                if (modal.isConnected) { setBusy(juzGoBtn, false); showError(tx('pageLoadError', 'Failed to load page. Check your internet connection.')); }
            }
        };

        pageInput.focus();
        pageInput.select();
    };

    // --- keyboard + swipe -------------------------------------------------------
    // Printed-mushaf direction: the next page is to the LEFT, so ArrowLeft
    // (and a rightward swipe, flipping the page over) advances.

    const onKeyDown = (e) => {
        if (destroyed) return;
        if (jumpModalOpen()) {
            if (e.key === 'Escape') closeJumpModal();
            return;
        }
        const tag = e.target?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
        if (e.key === 'ArrowLeft' || e.key === 'PageDown') { e.preventDefault(); nextPage(); }
        else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); prevPage(); }
    };
    document.addEventListener('keydown', onKeyDown);

    let touchStart = null;
    const onTouchStart = (e) => {
        const touch = e.changedTouches?.[0];
        touchStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const onTouchEnd = (e) => {
        const touch = e.changedTouches?.[0];
        if (!touchStart || !touch || jumpModalOpen()) { touchStart = null; return; }
        const dx = touch.clientX - touchStart.x;
        const dy = touch.clientY - touchStart.y;
        touchStart = null;
        if (Math.abs(dx) < 60 || Math.abs(dy) > 50) return;
        if (dx > 0) nextPage(); else prevPage();
    };
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchend', onTouchEnd, { passive: true });

    // --- init -------------------------------------------------------------------

    // Shell (with #mushaf-topbar) synchronously, before any await, so the
    // parent never sees an unmounted container while the page resolves.
    renderLoading();

    (async () => {
        let initial = null;
        if (opts.initialPage) {
            initial = clampPage(opts.initialPage);
        } else if (opts.initialSurah) {
            renderLoading();
            try {
                initial = await resolveAyahPage(
                    Math.min(114, Math.max(1, Number(opts.initialSurah) || 1)),
                    Math.max(1, Number(opts.initialAyah) || 1),
                );
            } catch (e) {
                initial = storedPage();
            }
        } else {
            initial = storedPage();
        }
        if (destroyed) return;
        loadPage(initial);
    })();

    // --- cleanup ------------------------------------------------------------------

    return () => {
        destroyed = true;
        requestSeq++;
        document.removeEventListener('keydown', onKeyDown);
        container.removeEventListener('touchstart', onTouchStart);
        container.removeEventListener('touchend', onTouchEnd);
        closeJumpModal();
        container.innerHTML = '';
    };
};
