import { createSpinner } from './Spinner.js';
import { renderErrorState, renderSkeletonGrid } from './UI.js';
import { CloseIcon, SkipBackwardIcon, SkipForwardIcon, SettingsIcon, ArrowLeftIcon, ArrowRightIcon, ChevronRightIcon, MinusIcon, PlusIcon, BookmarkIcon, BookmarkSolidIcon, ArrowUpIcon, SparklesIcon, ShareIcon, SearchIcon, QuranIcon, CheckCircleIcon } from './Icons.js';
import { t, getCurrentLanguage } from '../i18n.js';
import { fetchWithRetry } from '../utils/fetchUtils.js';
import { fetchQuranEncListCached } from '../utils/quranEncCache.js';

const TAFSIR_CACHE = new Map();
// Per-ayah recitation (EveryAyah, same reciter set as QuranData RECITERS).
const AYAH_RECITERS = [
    { id: 'Alafasy_128kbps', name: 'Mishary Rashid Alafasy' },
    { id: 'Husary_128kbps', name: 'Mahmoud Khalil Al-Husary' },
    { id: 'Minshawy_Murattal_128kbps', name: 'Mohamed Siddiq El-Minshawi' },
    { id: 'Abdurrahmaan_As-Sudais_192kbps', name: 'Abdul Rahman Al-Sudais' },
    { id: 'Ghamadi_40kbps', name: 'Saad Al-Ghamdi' },
];
const ayahAudioUrl = (reciter, surah, ayah) =>
    `https://everyayah.com/data/${reciter}/${String(surah).padStart(3,'0')}${String(ayah).padStart(3,'0')}.mp3`;

// QuranEnc (IslamHouse) translations, used under the terms agreed with
// Abdullah Radman: text shown in full exactly as published, source shown
// where the content appears, content stays free, latest version taken
// (version is read live from the API list below), errors reported to
// admin@islamhouse.com.
const QURANENC_PINNED = ['english_rwwad', 'french_rashid', 'spanish_garcia'];
const fetchQuranEncList = () => fetchQuranEncListCached(fetchWithRetry);
const quranEncMeta = (key, list) => (list || []).find(tr => tr.key === key) || null;
const quranEncAttribution = (key, list) => {
    const meta = quranEncMeta(key, list);
    if (!meta) return null;
    const name = (meta.title || '').split(' - ').slice(1).join(' - ') || meta.title || key;
    return `${name}, version ${meta.version}. Source: QuranEnc.com`;
};
const quranEncPickerHtml = (list, selectedKey) => {
    const pinned = QURANENC_PINNED.map(k => quranEncMeta(k, list)).filter(Boolean);
    const groups = {};
    (list || []).forEach(tr => {
        const lang = (tr.language_iso_code || '').toUpperCase() || '—';
        (groups[lang] = groups[lang] || []).push(tr);
    });
    const opt = (tr) => `<option value="${escapeHtml(tr.key)}" data-search="${escapeHtml((tr.title + ' ' + tr.key + ' ' + tr.language_iso_code).toLowerCase())}" ${tr.key === selectedKey ? 'selected' : ''}>${escapeHtml(tr.title)}</option>`;
    let html = '';
    if (pinned.length) html += `<optgroup label="★ English · Français · Español">${pinned.map(opt).join('')}</optgroup>`;
    Object.keys(groups).sort().forEach(lang => {
        html += `<optgroup label="${escapeHtml(lang)}">${groups[lang].map(opt).join('')}</optgroup>`;
    });
    return html || `<option value="english_rwwad">English — Rowwad Translation Center</option>`;
};
const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const renderQuranReader = (container, cache, props) => {
    const { setReaderMode, isReaderMode, readerConfig } = props;

    let state = {
        // Single scrolling reader only; removed views land back here.
        view: cache.readerView === 'reader' ? 'reader' : 'list',
        searchQuery: '',
        surahs: cache.surahs || [],
        selectedSurah: cache.selectedSurah || null,
        pageData: cache.readerPageData || null,
        loading: false,
        processing: false, // New state to handle heavy rendering
        activeAyah: cache.activeAyahForNav || 1,
        ayahTouched: (cache.activeAyahForNav || 1) > 1,
        isJumpModal: false,
        jumpTab: 'surah',
        listTab: 'surah',
        isSettingsModal: cache.isSettingsModalOpen || false,
        isTafsirModal: false,
        loadingTafsir: false,
        tafsirData: null,
        activeTafsirAyah: null,
        verseSearchQuery: '',
        verseSearchResults: [],
        searchingVerses: false,
        error: null,
        translationKey: localStorage.getItem('quranenc_translation') || 'english_rwwad',
        translations: [],
        panelTab: 'surah',
        panelQuery: '',
        panelOpen: false, // mobile only: desktop side panel is always visible in flow
        // Reader settings are applied locally and immediately: App skips
        // re-rendering while reader mode is unchanged, so relying on new
        // props made these controls look dead.
        fontSize: props.fontSize || localStorage.getItem('fontSize') || 'medium',
        arabicFont: props.arabicFont || localStorage.getItem('arabicFont') || 'noto_naskh_arabic',
        displayMode: props.readerDisplayMode || localStorage.getItem('readerDisplayMode') || 'both'
    };

    let contentArea = container.querySelector('.quran-reader-inner');
    if (!contentArea) {
        contentArea = document.createElement('div');
        contentArea.className = 'quran-reader-inner min-h-full transition-opacity duration-300';
        container.innerHTML = '';
        container.appendChild(contentArea);
    }

    const persistCache = () => {
        cache.readerView = state.view;
        cache.selectedSurah = state.selectedSurah;
        cache.readerPageData = state.pageData;
        cache.activeAyahForNav = state.activeAyah;
        cache.isSettingsModalOpen = state.isSettingsModal;
    };
    const surahsHeading = () => ({ ar: 'السور', fr: 'Sourates', es: 'Suras' }[getCurrentLanguage()] || 'Surahs');
    const revelationLabel = (type) => type === 'Meccan' ? t('meccan') : type === 'Medinan' ? t('medinan') : (type || '');
    // Visible side section BESIDE the reading column (in normal page flow,
    // never a hidden drawer): always shown on desktop, collapsible in-flow
    // section under the toolbar on mobile.
    const sidePanelHtml = (currentSurah) => `
        <aside class="reader-side-panel ${state.panelOpen ? 'open' : ''}" aria-label="${surahsHeading()}">
            <div class="p-3 border-b border-[#e4e7ec]">
                <div class="flex items-center justify-between mb-2">
                    <h3 class="text-base font-bold text-slate-900">${surahsHeading()}</h3>
                    <button type="button" data-panel-close aria-label="Close surah list" class="reader-panel-close min-w-[44px] min-h-[44px] items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600">${CloseIcon({className:'w-5 h-5'})}</button>
                </div>
                <input data-panel-search type="search" value="${escapeHtml(state.panelQuery)}" placeholder="${escapeHtml(t('searchSurahPlaceholder') || 'Search surah')}" aria-label="Search surah" class="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-medium outline-none focus:border-theme-500">
                <div class="flex p-1 mt-2 bg-white border border-[#e4e7ec] rounded-full" role="tablist" aria-label="Surah list">
                    <button type="button" data-panel-tab="surah" class="flex-1 min-h-[44px] text-[12px] font-bold rounded-full ${state.panelTab === 'surah' ? 'btn-primary' : 'text-slate-600'}">${t('surah')}</button>
                    <button type="button" data-panel-tab="juz" class="flex-1 min-h-[44px] text-[12px] font-bold rounded-full ${state.panelTab === 'juz' ? 'btn-primary' : 'text-slate-600'}">${t('juz')}</button>
                </div>
            </div>
            <div class="reader-side-panel-list" data-panel-list>
                ${state.panelTab === 'juz'
                    ? JUZ_MAPPING.map(m => `<button type="button" data-panel-juz="${m.juz}" class="reader-side-panel-item">
                        <span class="diamond-badge" aria-hidden="true"><span>${m.juz}</span></span>
                        <span class="min-w-0"><span class="block text-sm font-bold text-slate-800 truncate">${t('juz')} ${m.juz}</span>
                        <span class="block text-[11px] font-bold uppercase tracking-wider text-slate-500">${escapeHtml(state.surahs.find(x => x.number === m.surah)?.englishName || '')} · ${t('ayah')} ${m.ayah}</span></span>
                      </button>`).join('')
                    : state.surahs.map(surah => `<button type="button" data-panel-surah="${surah.number}" data-search="${escapeHtml((surah.englishName + ' ' + surah.name + ' ' + surah.number).toLowerCase())}" class="reader-side-panel-item ${surah.number === currentSurah ? 'current' : ''}" ${surah.number === currentSurah ? 'aria-current="true"' : ''}>
                        <span class="diamond-badge" aria-hidden="true"><span>${surah.number}</span></span>
                        <span class="min-w-0 flex-1"><span class="block text-sm font-bold text-slate-800 truncate">${escapeHtml(surah.englishName)}</span>
                        <span class="block text-[11px] font-bold uppercase tracking-wider text-slate-500">${escapeHtml(revelationLabel(surah.revelationType))} · <bdi>${surah.numberOfAyahs}</bdi> ${t('ayahs')}</span></span>
                        <span class="font-amiri text-lg text-slate-800 shrink-0">${escapeHtml(surah.name)}</span>
                      </button>`).join('')}
            </div>
        </aside>`;
    const bindSidePanel = (root) => {
        const setPanelOpen = (open) => {
            state.panelOpen = open;
            root.querySelector('.reader-side-panel')?.classList.toggle('open', open);
            root.querySelector('[data-panel-toggle]')?.setAttribute('aria-expanded', String(open));
            if (open) scrollPanelToCurrent(root);
        };
        root.querySelectorAll('[data-panel-close]').forEach(el => el.onclick = () => setPanelOpen(false));
        root.querySelectorAll('[data-panel-toggle]').forEach(el => el.onclick = () => setPanelOpen(!state.panelOpen));
        root.querySelectorAll('[data-panel-tab]').forEach(btn => btn.onclick = () => {
            state.panelTab = btn.dataset.panelTab;
            const aside = root.querySelector('.reader-side-panel');
            if (aside) {
                const tmp = document.createElement('div');
                tmp.innerHTML = sidePanelHtml(state.selectedSurah?.number || state.pageData?.number);
                aside.replaceWith(tmp.firstElementChild);
                bindSidePanel(root);
            }
        });
        const search = root.querySelector('[data-panel-search]');
        if (search) search.oninput = () => {
            state.panelQuery = search.value;
            const q = search.value.trim().toLowerCase();
            root.querySelectorAll('[data-panel-surah]').forEach(item => {
                item.style.display = !q || (item.dataset.search || '').includes(q) ? '' : 'none';
            });
            root.querySelectorAll('[data-panel-juz]').forEach(item => {
                item.style.display = !q || item.textContent.toLowerCase().includes(q) ? '' : 'none';
            });
        };
        if (state.panelQuery) search?.dispatchEvent(new Event('input'));
        root.querySelectorAll('[data-panel-surah]').forEach(item => item.onclick = () => {
            state.panelOpen = false;
            openSurah(parseInt(item.dataset.panelSurah, 10), 1);
        });
        root.querySelectorAll('[data-panel-juz]').forEach(item => item.onclick = () => {
            const mapping = JUZ_MAPPING.find(m => m.juz === parseInt(item.dataset.panelJuz, 10));
            state.panelOpen = false;
            if (mapping) openSurah(mapping.surah, mapping.ayah);
        });
        scrollPanelToCurrent(root);
    };
    const scrollPanelToCurrent = (root) => {
        const list = root.querySelector('[data-panel-list]');
        const current = root.querySelector('.reader-side-panel-item.current');
        if (list && current && list.clientHeight > 0) list.scrollTop = Math.max(0, current.offsetTop - list.clientHeight / 2);
    };
    const openSurah = (num, ayah = 1) => fetchPage(num, ayah);

    const setState = (newState) => {
        Object.assign(state, newState);
        persistCache();
        render();
    };

    // Modals live outside the page content (appended to document.body), so
    // they can be synced on their own. Opening or closing one must NOT
    // rebuild the surah list or the reader underneath — that full rebuild
    // (scroll reset, focus loss, animations replaying) is what made a
    // simple button click feel like the whole page was resent.
    const renderModals = () => {
        if (state.isTafsirModal || state.loadingTafsir) renderTafsirModal();
        else document.getElementById('tafsir-panel')?.remove();

        if (state.isJumpModal) renderJumpToModal();
        else document.getElementById('jump-modal')?.remove();

        if (state.isSettingsModal) renderSettingsModal();
        else document.getElementById('reader-settings-modal')?.remove();
    };

    // Modal-only state change: update state + cache and sync just the
    // modals, without rebuilding the list/reader view underneath.
    const setModalState = (newState) => {
        Object.assign(state, newState);
        persistCache();
        renderModals();
    };

    const render = () => {
        renderModals();

        if (state.view === 'list') {
            renderListView();
        } else {
            renderReaderView();
        }
    };

    const fetchSurahList = async () => {
        if (state.surahs.length > 0) return;
        try {
            const cached = JSON.parse(localStorage.getItem('surah_list_cache'));
            if (Array.isArray(cached) && cached.length === 114) {
                cache.surahs = cached;
                setState({ surahs: cached, loading: false });
                return;
            }
        } catch (e) {}
        setState({ loading: true, error: null });
        try {
            const res = await fetchWithRetry('https://api.alquran.cloud/v1/surah');
            const data = await res.json();
            const surahs = data.data.map(s => ({
                number: s.number, 
                name: s.name, 
                englishName: s.englishName,
                numberOfAyahs: s.numberOfAyahs, 
                revelationType: s.revelationType,
            }));
            cache.surahs = surahs;
            try { localStorage.setItem('surah_list_cache', JSON.stringify(surahs)); } catch (e) {}
            setState({ surahs, loading: false });
        } catch (e) { 
            console.error(e);
            setState({ loading: false, error: t('fetchSurahListError') });
        }
    };

    // Verse search results markup, shared by the full list render and the
    // in-place search update below.
    const verseResultsHTML = () => {
        if (state.searchingVerses) {
            return `<div class="flex flex-col items-center justify-center py-20 text-slate-400">
                <div class="w-8 h-8 border-2 border-theme-500 border-t-transparent rounded-full animate-spin"></div>
            </div>`;
        }
        if (state.verseSearchResults.length > 0) {
            return state.verseSearchResults.map(res => `
                <div data-surah="${res.surah.number}" data-ayah="${res.numberInSurah}" class="verse-search-result py-3 cursor-pointer group">
                    <div class="flex justify-between items-start mb-2">
                        <span class="px-2 py-1 bg-theme-500/10 text-theme-600 rounded-lg text-[11px] font-bold uppercase tracking-wider">${res.surah.englishName} ${res.surah.number}:${res.numberInSurah}</span>
                        <p class="font-amiri text-lg text-right text-slate-800 group-hover:text-theme-600 transition-colors">${res.text}</p>
                    </div>
                    <p class="text-sm text-slate-600 line-clamp-2 italic">${res.translation || ''}</p>
                </div>
            `).join('');
        }
        return `<div class="flex flex-col items-center justify-center py-20 text-slate-400">
            ${SearchIcon({className: "w-12 h-12 mb-4 opacity-20"})}
            <p class="font-medium">${state.verseSearchQuery ? t('noVersesFound') : t('searchVersesPlaceholder')}</p>
        </div>`;
    };

    // Update only the verse search results (and the input spinner) in
    // place, so the search input keeps focus while results land.
    const renderVerseResults = () => {
        const resultsEl = contentArea.querySelector('#verse-results');
        if (resultsEl) {
            resultsEl.innerHTML = verseResultsHTML();
            resultsEl.querySelectorAll('.verse-search-result').forEach(c => c.addEventListener('click', () => {
                openSurah(parseInt(c.dataset.surah), parseInt(c.dataset.ayah));
            }));
        }
        const spinner = contentArea.querySelector('#verse-search-spinner');
        if (spinner) spinner.classList.toggle('hidden', !state.searchingVerses);
    };

    const searchVerses = async (query) => {
        if (!query || query.length < 3) {
            state.verseSearchResults = [];
            state.searchingVerses = false;
            renderVerseResults();
            return;
        }
        
        state.searchingVerses = true;
        renderVerseResults();
        const lang = getCurrentLanguage();
        const editionMap = {
            'en': 'en.sahih',
            'id': 'id.indonesian',
            'tr': 'tr.ates'
        };
        const edition = editionMap[lang] || 'en.sahih';
        
        try {
            const res = await fetchWithRetry(`https://api.alquran.cloud/v1/search/${encodeURIComponent(query)}/all/${edition}`);
            const data = await res.json();
            
            if (data.status === 'OK') {
                // Also fetch Arabic for matches
                const results = data.data.matches.slice(0, 20); // Limit to 20 results
                const resultsWithArabic = await Promise.all(results.map(async (res) => {
                    const arRes = await fetchWithRetry(`https://api.alquran.cloud/v1/ayah/${res.surah.number}:${res.numberInSurah}`);
                    const arData = await arRes.json();
                    return {
                        ...res,
                        text: arData.data.text,
                        translation: res.text
                    };
                }));
                
                state.verseSearchResults = resultsWithArabic;
                state.searchingVerses = false;
                renderVerseResults();
            } else {
                state.verseSearchResults = [];
                state.searchingVerses = false;
                renderVerseResults();
            }
        } catch (e) {
            console.error(e);
            state.verseSearchResults = [];
            state.searchingVerses = false;
            renderVerseResults();
        }
    };

    // --- Per-ayah audio: play/pause, repeat count, range playback ---
    let ayahAudio = null, audioState = { surah: 0, ayah: 0, repeatsLeft: 0, rangeEnd: 0 };
    const stopAyahAudio = () => { if (ayahAudio) { ayahAudio.pause(); ayahAudio = null; } audioState = { surah: 0, ayah: 0, repeatsLeft: 0, rangeEnd: 0 }; updateAudioButtons(); };
    const updateAudioButtons = () => {
        contentArea.querySelectorAll('.play-ayah-btn').forEach(btn => {
            const playing = ayahAudio && !ayahAudio.paused && parseInt(btn.dataset.surah) === audioState.surah && parseInt(btn.dataset.ayah) === audioState.ayah;
            btn.innerHTML = playing ? '❚❚' : '▶';
            btn.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ayah ${btn.dataset.ayah}`);
        });
    };
    const playAyahAudio = (surahNum, ayahNum) => {
        if (ayahAudio && audioState.surah === surahNum && audioState.ayah === ayahNum) {
            if (ayahAudio.paused) ayahAudio.play().catch(() => {}); else ayahAudio.pause();
            updateAudioButtons(); return;
        }
        const reciter = localStorage.getItem('ayahReciter') || AYAH_RECITERS[0].id;
        const repeat = parseInt(localStorage.getItem('ayahRepeat') || '1', 10);
        const range = parseInt(localStorage.getItem('ayahRange') || '1', 10);
        audioState = { surah: surahNum, ayah: ayahNum, repeatsLeft: Math.max(1, repeat) - 1, rangeEnd: ayahNum + Math.max(1, range) - 1 };
        startAyahAudio(reciter);
    };
    const startAyahAudio = (reciter) => {
        if (ayahAudio) ayahAudio.pause();
        ayahAudio = new Audio(ayahAudioUrl(reciter, audioState.surah, audioState.ayah));
        ayahAudio.onended = () => {
            if (audioState.repeatsLeft > 0) { audioState.repeatsLeft--; startAyahAudio(reciter); return; }
            const total = state.pageData?.numberOfAyahs || audioState.ayah;
            if (audioState.ayah < Math.min(audioState.rangeEnd, total)) {
                audioState.ayah++;
                audioState.repeatsLeft = Math.max(1, parseInt(localStorage.getItem('ayahRepeat') || '1', 10)) - 1;
                scrollToAyah(audioState.ayah);
                startAyahAudio(reciter); return;
            }
            stopAyahAudio();
        };
        ayahAudio.onerror = () => { stopAyahAudio(); if (window.showToast) window.showToast('Audio unavailable for this ayah', 'error'); };
        ayahAudio.play().catch(() => updateAudioButtons());
        updateAudioButtons();
    };

    // --- Share ayah as image card (canvas, no external service) ---
    const shareAyahImage = async (surahNum, ayahNum) => {
        const surah = state.surahs.find(s => s.number === surahNum) || state.pageData;
        const ayah = state.pageData?.ayahs.find(a => a.numberInSurah === ayahNum);
        if (!ayah) return;
        const W = 1080, H = 1080, c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d');
        x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
        x.fillStyle = '#2563eb'; x.fillRect(0, 0, W, 14);
        const wrap = (text, font, maxW) => { x.font = font; const words = String(text || '').split(/\s+/); const lines = []; let line = '';
            for (const w of words) { const test = line ? line + ' ' + w : w; if (x.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test; }
            if (line) lines.push(line); return lines; };
        let y = 150;
        x.fillStyle = '#0f172a'; x.textAlign = 'center';
        for (const line of wrap(ayah.text, '64px Amiri, serif', W - 160).slice(0, 6)) { x.font = '64px Amiri, serif'; x.fillText(line, W / 2, y); y += 96; }
        y += 30; x.fillStyle = '#334155';
        for (const line of wrap(ayah.translation || '', '36px Georgia, serif', W - 180).slice(0, 7)) { x.font = '36px Georgia, serif'; x.fillText(line, W / 2, y); y += 52; }
        x.fillStyle = '#2563eb'; x.font = 'bold 34px sans-serif';
        x.fillText(`Quran ${surah.englishName} ${surahNum}:${ayahNum}`, W / 2, H - 150);
        x.fillStyle = '#64748b'; x.font = '26px sans-serif';
        if (state.pageData?.attribution) x.fillText(state.pageData.attribution, W / 2, H - 100);
        x.fillText('al-quran.site', W / 2, H - 58);
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        if (!blob) return;
        const file = new File([blob], `quran-${surahNum}-${ayahNum}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], title: `Quran ${surahNum}:${ayahNum}` }); return; } catch (e) { /* fall through to download */ }
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };

    const shareAyah = async (surahNum, ayahNum) => {
        const surah = state.surahs.find(s => s.number === surahNum) || state.pageData;
        const ayah = state.pageData?.ayahs.find(a => a.numberInSurah === ayahNum);
        
        if (!ayah) return;
        
        const shareText = `"${ayah.text}"\n\n${ayah.translation || ''}${state.pageData?.attribution ? `\n${state.pageData.attribution}` : ''}\n\n— Quran ${surah.englishName} (${surahNum}:${ayahNum})\n\nRead more at: ${window.location.origin}/surah/${surahNum}`;
        
        if (navigator.share) {
            try {
                await navigator.share({
                    title: `${t('surah')} ${surah.englishName} ${surahNum}:${ayahNum}`,
                    text: shareText,
                    url: `${window.location.origin}/surah/${surahNum}`
                });
            } catch (e) {
                console.error('Error sharing:', e);
                copyToClipboard(shareText);
            }
        } else {
            copyToClipboard(shareText);
        }
    };

    const copyToClipboard = (text) => {
        navigator.clipboard.writeText(text).then(() => {
            if (window.showToast) window.showToast(t('ayahCopied'), 'success');
        }).catch(err => {
            console.error('Could not copy text: ', err);
        });
    };

    const fetchPage = async (num, ayah = 1) => {
        if (num < 1 || num > 114) return;
        
        const lang = getCurrentLanguage();
        const displayMode = state.displayMode || 'both';
        
        // Use cached page data if available and correct surah
        if (state.pageData?.number === num && state.pageData?.lang === lang && state.pageData?.translationKey === state.translationKey) {
            setState({ view: 'reader', activeAyah: ayah });
            requestAnimationFrame(() => {
                const container = contentArea.querySelector('#ayah-container');
                if (container && container.children.length === 0) {
                    renderAyahsBatch(state.pageData.ayahs, ayah);
                } else {
                    scrollToAyah(ayah);
                }
            });
            return;
        }

        if (ayah <= 1) window.scrollTo({ top: 0 });
        setState({ loading: true, view: 'reader', error: null, activeAyah: ayah, pageData: null });
        
        try {
            // Arabic (alquran.cloud) + QuranEnc translation in parallel.
            // Arabic reading must never break: if QuranEnc is down we use
            // the cached last-good QuranEnc response for this surah, else
            // Arabic only. No other translation source is substituted.
            const translationKey = state.translationKey;
            const cacheKey = `quranenc_cache_${translationKey}_${num}`;
            const [resAr, quranEnc, list] = await Promise.all([
                fetchWithRetry(`https://api.alquran.cloud/v1/surah/${num}`),
                fetchWithRetry(`https://quranenc.com/api/v1/translation/sura/${translationKey}/${num}`)
                    .then(r => r.json()).catch(() => null),
                fetchQuranEncList()
            ]);
            state.translations = list;

            const dataAr = await resAr.json();
            let encAyahs = (quranEnc && Array.isArray(quranEnc.result) && quranEnc.result.length === dataAr.data.ayahs.length)
                ? quranEnc.result : null;
            if (encAyahs) {
                try { localStorage.setItem(cacheKey, JSON.stringify(encAyahs)); } catch (e) {}
            } else {
                try {
                    const cached = JSON.parse(localStorage.getItem(cacheKey));
                    if (Array.isArray(cached) && cached.length === dataAr.data.ayahs.length) encAyahs = cached;
                } catch (e) {}
            }

            const surah = state.surahs.find(s => s.number === num) || dataAr.data;
            const meta = quranEncMeta(translationKey, list);

            // The API prefixes the basmala to ayah 1 of every surah except
            // 1 and 9; the reader already shows it as a header line, so
            // strip the prefix (first 4 tokens, harakat-insensitive) to
            // avoid showing it twice. Surah 1 ayah 1 IS the basmala and
            // 27:30 keeps its internal basmala (only i===0 is touched).
            const stripBasmala = (text) => {
                // Real alquran.cloud Uthmani text: بِسۡمِ ٱللَّهِ ٱلرَّحۡمَـٰنِ
                // ٱلرَّحِیمِ — contains U+06E1 (ۡ), tatweel U+0640 and
                // Farsi yeh U+06CC, none of which the old harakat-only
                // normalizer stripped, so the match silently failed.
                const norm = (w) => w
                    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u200B-\u200F\uFEFF]/g, '')
                    .replace(/[ٱإأآ]/g, 'ا').replace(/ی/g, 'ي').replace(/ى/g, 'ي');
                const words = String(text || '').trim().split(/\s+/);
                const expected = ['بسم', 'الله', 'الرحمن', 'الرحيم'];
                if (words.length > 4 && expected.every((w, i) => norm(words[i]) === w)) return words.slice(4).join(' ');
                return text;
            };
            const combinedAyahs = dataAr.data.ayahs.map((a, i) => ({
                ...a,
                text: (i === 0 && num !== 1 && num !== 9) ? stripBasmala(a.text) : a.text,
                // QuranEnc text is shown in full, exactly as published.
                translation: encAyahs ? encAyahs[i].translation : null,
                footnotes: encAyahs ? (encAyahs[i].footnotes || '') : ''
            }));

            const pageData = { ...dataAr.data, ayahs: combinedAyahs, lang, translationKey,
                direction: meta?.direction || 'ltr',
                attribution: encAyahs ? quranEncAttribution(translationKey, list) : null };
            
            // Update cache before calling setReaderMode to ensure new instance sees it
            cache.readerPageData = pageData;
            cache.selectedSurah = surah;

            if (setReaderMode) {
                setReaderMode({ back: () => setState({ view: 'list', pageData: null }), surah });
            }
            
            // Update local state
            setState({ 
                pageData: pageData, 
                selectedSurah: surah, 
                loading: false,
                processing: true, 
                error: null
            });

            // Heavy rendering optimization: yield to main thread.
            // Ayah 1 opens at the top; only deep links scroll to an ayah.
            requestAnimationFrame(() => {
                renderAyahsBatch(combinedAyahs, ayah > 1 ? ayah : null);
            });
            
        } catch (e) { 
            console.error(e);
            setState({ loading: false, processing: false, error: t('pageLoadError') }); 
        }
    };

    const renderAyahsBatch = (ayahs, jumpTo) => {
        const container = contentArea.querySelector('#ayah-container');
        if (!container) {
            requestAnimationFrame(() => {
                const retryContainer = contentArea.querySelector('#ayah-container');
                if (retryContainer) renderAyahsBatch(ayahs, jumpTo);
            });
            return;
        }

        const lang = getCurrentLanguage();
        const displayMode = state.displayMode || 'both';
        const isArabicOnly = lang === 'ar';
        const arabicOnlyMode = displayMode === 'arabic' || (isArabicOnly && displayMode !== 'both' && displayMode !== 'translation');
        // The Arabic font/size/RTL live on .quran-arabic-text. It must be
        // present exactly in Arabic-only mode and restored when toggling
        // back, or Uthmani glyphs fall back to a Latin font (tofu boxes).
        container.classList.toggle('quran-arabic-text', arabicOnlyMode);
        container.classList.toggle('space-y-1', !arabicOnlyMode);

        // If we already have ayahs and we're not in a fresh processing state, don't re-render
        if (container.querySelectorAll('.ayah-item').length > 0 && !state.processing) {
            if (jumpTo) scrollToAyah(jumpTo);
            return;
        }

        // Render in batches of 30 to keep UI responsive
        const batchSize = 30;
        let index = 0;

        const renderNextBatch = () => {
            if (!contentArea.querySelector('#ayah-container')) return;

            const batch = ayahs.slice(index, index + batchSize);
            
            let html = '';
            if (arabicOnlyMode) {
                // Arabic-only display: flowing inline ayahs
                html = batch.map((a, i) => `
                    <span class="ayah-item ayah-span cursor-pointer hover:text-theme-600 transition-colors inline ${state.ayahTouched && state.activeAyah == a.numberInSurah ? 'active-ayah-span' : ''}" 
                          style="animation-delay: ${i * 30}ms"
                          data-num="${a.numberInSurah}" 
                          data-ayah-number="${a.numberInSurah}">
                        ${a.text} 
                        <span class="ayah-marker inline-flex items-center justify-center relative mx-1.5 translate-y-[-0.15em] select-none group/ayah">
                            <svg class="w-9 h-9 text-theme-600/30 group-hover/ayah:text-theme-500 transition-colors" viewBox="0 0 32 32" fill="none">
                                <path d="M16 2L19 7L24 7L24 12L29 15L24 18L24 23L19 23L16 28L13 23L8 23L8 18L3 15L8 12L8 7L13 7L16 2Z" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
                                <path d="M16 6L18 10L22 10L20 13L22 16L19 19L16 23L13 19L10 16L12 13L10 10L13 10L16 6Z" fill="currentColor" fill-opacity="0.15" />
                                <circle cx="16" cy="16" r="11" stroke="currentColor" stroke-width="0.3" stroke-dasharray="2 2" class="opacity-50" />
                            </svg>
                            <span class="absolute inset-0 flex items-center justify-center text-[11px] font-bold font-sans text-theme-700 group-hover/ayah:text-theme-600 transition-colors">
                                ${a.numberInSurah.toLocaleString('ar-EG')}
                            </span>
                        </span>
                    </span>`).join(' ');
            } else {
                // Block style for translations

                html = batch.map((a, i) => {
                    const isBookmarked = (props.bookmarks?.quran || []).some(b => b.id === `${state.pageData.number}:${a.numberInSurah}`);
                    return `
                    <div class="ayah-item group p-0 md:p-0.5 rounded-md border border-transparent hover:border-theme-500/20 hover:bg-theme-50/30 transition-colors cursor-pointer ${state.ayahTouched && state.activeAyah == a.numberInSurah ? 'bg-theme-50 border-theme-500/30' : ''}" 
                         style="animation-delay: ${i * 30}ms"
                         data-num="${a.numberInSurah}" 
                         data-ayah-number="${a.numberInSurah}">
                        <div class="flex items-start justify-between gap-1 mb-0.5">
                            <div class="flex items-center gap-1">
                                <span class="ayah-num-badge w-6 h-6 flex-shrink-0 flex items-center justify-center bg-slate-100 rounded-md text-[11px] md:text-[11px] font-bold text-slate-600 transition-colors">${a.numberInSurah}</span>
                                <button aria-label="Bookmark ayah ${a.numberInSurah}" class="bookmark-ayah-btn min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md hover:bg-theme-100 text-slate-500 hover:text-theme-600 transition-colors" data-surah="${state.pageData.number}" data-ayah="${a.numberInSurah}">
                                    ${isBookmarked ? BookmarkSolidIcon({className: "w-3.5 h-3.5 md:w-4 md:h-4 text-theme-600"}) : BookmarkIcon({className: "w-3.5 h-3.5 md:w-4 md:h-4"})}
                                </button>
                                <button aria-label="Play ayah ${a.numberInSurah}" class="play-ayah-btn min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md hover:bg-theme-100 text-slate-500 hover:text-theme-600 transition-colors text-sm" data-surah="${state.pageData.number}" data-ayah="${a.numberInSurah}">▶</button>
                            </div>
                            ${displayMode !== 'translation' ? `
                                <p dir="rtl" class="quran-arabic-text text-right leading-[1.9] text-slate-800">${a.text}</p>
                            ` : ''}
                        </div>
                        ${displayMode !== 'arabic' ? `
                            <p dir="${state.pageData?.direction || 'ltr'}" class="text-[15px] md:text-base text-slate-600 font-serif leading-relaxed ${state.pageData?.direction === 'rtl' ? 'text-right' : 'text-left'}">
                                ${escapeHtml(a.translation || '')}
                            </p>
                            ${a.footnotes ? `<p dir="${state.pageData?.direction || 'ltr'}" class="text-[13px] md:text-sm text-slate-500 leading-relaxed ${state.pageData?.direction === 'rtl' ? 'text-right' : 'text-left'} mt-1 whitespace-pre-line">${escapeHtml(a.footnotes)}</p>` : ''}
                        ` : ''}
                    </div>
                `}).join('');
            }
            
            if (index === 0) container.innerHTML = html;
            else container.insertAdjacentHTML('beforeend', html);

            index += batchSize;
            if (index < ayahs.length) {
                if (window.requestIdleCallback) {
                    window.requestIdleCallback(renderNextBatch);
                } else {
                    setTimeout(renderNextBatch, 16);
                }
            } else {
                setState({ processing: false });
                if (jumpTo) scrollToAyah(jumpTo);
                
                updateAudioButtons();
            }
        };

        renderNextBatch();
    };

    const scrollToAyah = (num, retryCount = 0) => {
        const el = contentArea.querySelector(`[data-ayah-number="${num}"]`);
        if (el) {
            // Remove existing highlights
            contentArea.querySelectorAll('.active-ayah-span, .bg-theme-50').forEach(x => {
                x.classList.remove('active-ayah-span', 'bg-theme-50', '', 'border-theme-500/30');
            });

            // Apply new highlight
            if (el.classList.contains('ayah-span')) {
                el.classList.add('active-ayah-span');
            } else {
                el.classList.add('bg-theme-50', '', 'border-theme-500/30');
            }

            // Smooth scroll with fallback for better reliability
            try {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } catch (e) {
                // Fallback for older browsers or edge cases
                const top = el.getBoundingClientRect().top + window.pageYOffset - (window.innerHeight / 2);
                window.scrollTo({ top, behavior: 'smooth' });
            }
            
            // Update local state and UI without full re-render
            state.activeAyah = num;
            
            // Save last read
            if (state.pageData) {
                localStorage.setItem('quran_last_read', JSON.stringify({
                    surah: state.pageData.number,
                    ayah: num,
                    surahName: state.pageData.englishName,
                    totalAyahs: state.pageData.numberOfAyahs
                }));
            }

            const jumpTrigger = contentArea.querySelector('#jump-trigger');
            if (jumpTrigger) {
                jumpTrigger.innerHTML = `${t('jump')} · <bdi dir="ltr">${state.pageData.number}:${num}</bdi>`;
            }
        } else if (retryCount < 10) {
            // If element not found, retry after a short delay (useful during batch rendering)
            setTimeout(() => scrollToAyah(num, retryCount + 1), 150);
        }
    };

    const renderListView = () => {
        const isRtl = getCurrentLanguage() === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

        // Continue Reading Section removed as per user request
        let continueReadingHtml = '';

        if (state.loading && state.surahs.length === 0) {
            contentArea.innerHTML = `<div class="w-full py-8">${renderSkeletonGrid(12).outerHTML}</div>`;
            return;
        }

        if (state.error && state.surahs.length === 0) {
            contentArea.innerHTML = '';
            contentArea.appendChild(renderErrorState(state.error, fetchSurahList));
            return;
        }

        const filtered = state.surahs.filter(s => 
            s.englishName.toLowerCase().includes(state.searchQuery.toLowerCase()) || 
            s.name.includes(state.searchQuery) ||
            s.number.toString().includes(state.searchQuery)
        );
        
        const searchPlaceholder = state.listTab === 'verses' ? t('searchVersesPlaceholder') : t('searchSurahPlaceholder');

        contentArea.innerHTML = `
            <div class="w-full py-6 md:py-10">
                ${continueReadingHtml}
                <div class="flex flex-col md:flex-row items-start md:items-center gap-4 mb-6">
                    <div class="flex items-center gap-4">
                        <div>
                            <h1 class="text-2xl md:text-3xl font-bold font-display text-slate-900 mb-2 tracking-tight">${t('read')}</h1>
                            <p class="text-slate-600 text-sm md:text-base font-medium">${t('exploreQuranDescription') || 'Explore the divine message of the Holy Quran'}</p>
                        </div>
                    </div>
                    <div class="relative w-full md:w-96 md:ms-auto group">
                        <div class="absolute inset-y-0 start-4 flex items-center pointer-events-none text-slate-400 group-focus-within:text-theme-500 transition-colors">
                            ${SearchIcon({className: "w-5 h-5"})}
                        </div>
                        <input id="surah-search" type="text" value="${state.listTab === 'verses' ? state.verseSearchQuery : state.searchQuery}" placeholder="${searchPlaceholder}" class="w-full ps-12 pe-5 py-3.5 bg-white rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-theme-500/20 focus:border-theme-500 transition-colors placeholder:text-slate-500 font-medium">
                        <div id="verse-search-spinner" class="absolute end-4 top-1/2 -translate-y-1/2 ${state.searchingVerses ? '' : 'hidden'}">
                            <div class="w-5 h-5 border-2 border-theme-500 border-t-transparent rounded-full animate-spin"></div>
                        </div>
                    </div>
                </div>

                <div class="flex p-1 bg-white border border-[#e4e7ec] rounded-full mb-8 w-fit max-w-full overflow-x-auto">
                    <button data-tab="surah" class="list-tab-btn px-6 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors ${state.listTab === 'surah' ? 'bg-theme-50 text-theme-700' : 'text-slate-500'}">${t('surah')}</button>
                    <button data-tab="juz" class="list-tab-btn px-6 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors ${state.listTab === 'juz' ? 'bg-theme-50 text-theme-700' : 'text-slate-500'}">${t('juz')}</button>
                    <button data-tab="verses" class="list-tab-btn px-6 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors ${state.listTab === 'verses' ? 'bg-theme-50 text-theme-700' : 'text-slate-500'}">${t('verses')}</button>
                </div>

                <div id="surah-grid" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-8">
                    ${state.listTab === 'surah' ? filtered.map(s => `
                        <div data-num="${s.number}" class="surah-card min-h-[64px] py-3 border-b border-[#e4e7ec] cursor-pointer group">
                            
                            <div class="flex items-center gap-3">
                                <div class="flex items-center gap-2.5 flex-1 min-w-0">
                                    <div class="diamond-badge" aria-hidden="true"><span>${s.number}</span></div>
                                    <div class="min-w-0">
                                        <h3 class="font-bold text-sm md:text-base text-slate-800 group-hover:text-theme-600 transition-colors truncate tracking-tight">${s.englishName}</h3>
                                        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">${revelationLabel(s.revelationType)} · <bdi>${s.numberOfAyahs}</bdi> ${t('ayahs')}</p>
                                    </div>
                                </div>
                                <p class="font-amiri text-lg text-slate-800 leading-none group-hover:text-theme-600 transition-colors shrink-0">${s.name}</p>
                                <div class="w-6 h-6 shrink-0 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-colors">
                                    ${ChevronRightIcon({className: `w-3 h-3 ${isRtl ? 'rotate-180' : ''}`})}
                                </div>
                            </div>
                        </div>`).join('') : state.listTab === 'juz' ? Array.from({length: 30}, (_, i) => i + 1).map(j => {
                            const mapping = JUZ_MAPPING.find(m => m.juz === j);
                            const surah = state.surahs.find(s => s.number === mapping.surah);
                            return `
                            <div data-juz="${j}" class="juz-card min-h-[64px] py-3 border-b border-[#e4e7ec] cursor-pointer group">
                                
                                <div class="flex items-center gap-3">
                                    <div class="diamond-badge" aria-hidden="true"><span>${j}</span></div>
                                    <div class="min-w-0">
                                        <h3 class="font-bold text-sm md:text-base text-slate-800 group-hover:text-theme-600 transition-colors truncate tracking-tight">${t('juz')} ${j}</h3>
                                        <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">${surah ? surah.englishName : ''} • ${t('ayah')} ${mapping.ayah}</p>
                                    </div>
                                </div>
                            </div>`;
                        }).join('') : `
                            <div id="verse-results" class="col-span-full space-y-4">
                                ${state.verseSearchResults.length > 0 ? state.verseSearchResults.map(res => `
                                    <div data-surah="${res.surah.number}" data-ayah="${res.numberInSurah}" class="verse-search-result py-3 cursor-pointer group">
                                        <div class="flex justify-between items-start mb-2">
                                            <span class="px-2 py-1 bg-theme-500/10 text-theme-600 rounded-lg text-[11px] font-bold uppercase tracking-wider">${res.surah.englishName} ${res.surah.number}:${res.numberInSurah}</span>
                                            <p class="font-amiri text-lg text-right text-slate-800 group-hover:text-theme-600 transition-colors">${res.text}</p>
                                        </div>
                                        <p class="text-sm text-slate-600 line-clamp-2 italic">${res.translation || ''}</p>
                                    </div>
                                `).join('') : `
                                    <div class="flex flex-col items-center justify-center py-20 text-slate-400">
                                        ${SearchIcon({className: "w-12 h-12 mb-4 opacity-20"})}
                                        <p class="font-medium">${state.verseSearchQuery ? t('noVersesFound') : t('searchVersesPlaceholder')}</p>
                                    </div>
                                `}
                            </div>
                        `}
                </div>
            </div>`;
        
        contentArea.querySelectorAll('.list-tab-btn').forEach(btn => {
            btn.onclick = () => {
                state.listTab = btn.dataset.tab;
                renderListView();
            };
        });

        contentArea.querySelector('#surah-search')?.addEventListener('input', (e) => {
            const searchVal = e.target.value.toLowerCase();
            if (state.listTab === 'surah') {
                state.searchQuery = e.target.value;
                contentArea.querySelectorAll('.surah-card').forEach(card => {
                    const s = state.surahs.find(x => x.number == card.dataset.num);
                    const matches = s.englishName.toLowerCase().includes(searchVal) || s.name.includes(searchVal) || card.dataset.num.includes(searchVal);
                    card.style.display = matches ? 'block' : 'none';
                });
            } else if (state.listTab === 'juz') {
                state.searchQuery = e.target.value;
                contentArea.querySelectorAll('.juz-card').forEach(card => {
                    const matches = card.innerText.toLowerCase().includes(searchVal);
                    card.style.display = matches ? 'block' : 'none';
                });
            } else {
                state.verseSearchQuery = e.target.value;
                // Debounce verse search
                clearTimeout(this.searchTimeout);
                this.searchTimeout = setTimeout(() => searchVerses(state.verseSearchQuery), 600);
            }
        });

        // Removed continue-reading-card event listener as per user request

        contentArea.querySelectorAll('.verse-search-result').forEach(c => c.addEventListener('click', () => {
            openSurah(parseInt(c.dataset.surah), parseInt(c.dataset.ayah));
        }));

        contentArea.querySelectorAll('.surah-card').forEach(c => c.addEventListener('click', () => openSurah(parseInt(c.dataset.num))));
        contentArea.querySelectorAll('.juz-card').forEach(c => c.addEventListener('click', () => {
            const juzNum = parseInt(c.dataset.juz);
            const mapping = JUZ_MAPPING.find(m => m.juz === juzNum);
            openSurah(mapping.surah, mapping.ayah);
        }));
    };

    const bindAyahTap = () => {
        const ayahContainer = contentArea.querySelector('#ayah-container');
        if (!ayahContainer) return;
        ayahContainer.onclick = (e) => {
            try {
                const playBtn = e.target.closest?.('.play-ayah-btn');
                if (playBtn) {
                    e.stopPropagation();
                    playAyahAudio(parseInt(playBtn.dataset.surah), parseInt(playBtn.dataset.ayah));
                    return;
                }
                const bookmarkBtn = e.target.closest?.('.bookmark-ayah-btn');
                if (bookmarkBtn) {
                    e.stopPropagation();
                    const surahNum = parseInt(bookmarkBtn.dataset.surah);
                    const ayahNum = parseInt(bookmarkBtn.dataset.ayah);
                    const surah = state.pageData;
                    const ayah = surah?.ayahs.find(a => a.numberInSurah === ayahNum);
                    if (!ayah) return;
                    props.toggleBookmark('quran', {
                        id: `${surahNum}:${ayahNum}`, surahNum, ayahNum,
                        title: `${t('surah')} ${surahNum}: ${surah.englishName}`,
                        subtitle: `${t('ayah')} ${ayahNum}`, text: ayah.text, lang: 'ar'
                    });
                    return;
                }
                const item = e.target.closest?.('.ayah-item');
                if (!item || !state.pageData) return;
                const ayahNum = parseInt(item.dataset.num);
                if (!Number.isFinite(ayahNum)) return;
                contentArea.querySelectorAll('.active-ayah-span, .bg-theme-50').forEach(x => {
                    x.classList.remove('active-ayah-span', 'bg-theme-50', 'border-theme-500/30');
                });
                if (item.classList.contains('ayah-span')) item.classList.add('active-ayah-span');
                else item.classList.add('bg-theme-50', 'border-theme-500/30');
                state.ayahTouched = true;
                setModalState({ activeAyah: ayahNum, isTafsirModal: true, loadingTafsir: true, activeTafsirAyah: { surah: state.pageData.number, ayah: ayahNum } });
                const jumpTrigger = contentArea.querySelector('#jump-trigger');
                if (jumpTrigger) jumpTrigger.innerHTML = `${t('jump')} · <bdi dir="ltr">${state.pageData.number}:${ayahNum}</bdi>`;
                fetchTafsir(state.pageData.number, ayahNum);
            } catch (err) {
                console.error('Ayah tap failed:', err);
                // Fallback: never leave a tap doing nothing visible.
                try {
                    const item = e.target.closest?.('.ayah-item');
                    const ayahNum = parseInt(item?.dataset.num);
                    if (Number.isFinite(ayahNum) && state.pageData) {
                        setModalState({ isTafsirModal: true, loadingTafsir: false, activeTafsirAyah: { surah: state.pageData.number, ayah: ayahNum }, tafsirData: { text: t('tafsirNotFound') } });
                    }
                } catch (e2) { console.error(e2); }
            }
        };
    };

    const renderReaderView = () => {
        if (state.loading) {
            contentArea.innerHTML = `<div class="reader-layout"><div class="reader-columns"><div class="reader-pane flex h-[70vh] flex-col items-center justify-center">${createSpinner(t('loadingPage')).outerHTML}</div>${sidePanelHtml(state.selectedSurah?.number)}</div></div>`;
            bindSidePanel(contentArea);
            contentArea.dataset.surahId = '';
            return;
        }

        if (state.error) {
            contentArea.innerHTML = '';
            contentArea.dataset.surahId = '';
            contentArea.appendChild(renderErrorState(state.error, () => fetchPage(state.selectedSurah?.number || 1)));
            return;
        }

        if (!state.pageData) {
            // Never a silent blank: show loading and fetch the surah we
            // were asked to open (Continue Reading / deep link path).
            contentArea.innerHTML = `<div class="reader-layout"><div class="reader-columns"><div class="reader-pane flex h-[70vh] flex-col items-center justify-center gap-4">${createSpinner(t('loadingPage')).outerHTML}<p class="text-sm font-bold text-slate-600">${t('loadingPage')}</p></div>${sidePanelHtml(state.selectedSurah?.number)}</div></div>`;
            bindSidePanel(contentArea);
            const num = state.selectedSurah?.number;
            if (num && !state.loading) fetchPage(num, state.activeAyah || 1);
            return;
        }
        
        const s = state.pageData;

        // If we are already showing this surah, don't re-render the whole shell
        // This prevents wiping out the ayahs rendered by renderAyahsBatch
        if (contentArea.dataset.surahId == s.number && contentArea.dataset.translationKey === (s.translationKey || '') && contentArea.querySelector('#reader-topbar')) {
            const jumpTrigger = contentArea.querySelector('#jump-trigger');
            if (jumpTrigger) {
                jumpTrigger.innerHTML = `${t('jump')} · <bdi dir="ltr">${s.number}:${state.activeAyah}</bdi>`;
            }
            
            // Remove spinner if processing is done
            if (!state.processing) {
                contentArea.querySelector('.processing-spinner-wrap')?.remove();
            }
            // Rebind tap handling on THIS instance: after an App remount
            // this early return used to leave #ayah-container.onclick
            // pointing at the previous, unmounted reader closure, so a
            // tap only highlighted and the sheet never opened.
            bindAyahTap();
            bindSidePanel(contentArea);
            return;
        }

        contentArea.dataset.surahId = s.number;
        contentArea.dataset.translationKey = s.translationKey || '';
        const isRtl = getCurrentLanguage() === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;
        const fontSizeClass = `font-size-${state.fontSize || 'medium'}`;
        const fontClass = state.arabicFont || 'noto_naskh_arabic';

        const percentageRead = (state.activeAyah / s.numberOfAyahs) * 100;
        contentArea.innerHTML = `
            <div class="reader-layout">
            <div id="reader-topbar" class="sticky top-0 z-[60] bg-white border-b border-[#e4e7ec]">
                <div class="absolute bottom-0 start-0 h-[3px] bg-theme-600 rounded-full" id="reader-progress" role="progressbar" aria-label="${t('surah')} ${s.number}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percentageRead)}" style="width: ${percentageRead}%"></div>
                <div class="flex items-center gap-1 px-2 md:px-4 min-h-14 md:min-h-16">
                    <button type="button" id="reader-back" aria-label="${t('back')}" class="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center border border-slate-200 shrink-0">
                        ${BackIcon({className: "w-5 h-5"})}
                    </button>
                    <button type="button" data-panel-toggle aria-expanded="${state.panelOpen}" class="reader-panel-toggle min-h-[44px] px-3 rounded-xl border border-slate-200 text-[12px] font-bold text-slate-700 shrink-0">${surahsHeading()}</button>
                    <div class="min-w-0 flex-1 px-1">
                        <div class="flex items-center gap-2 min-w-0">
                            <h2 class="font-amiri text-xl md:text-2xl font-bold leading-none text-slate-900 truncate">${s.name}</h2>
                            <button type="button" id="jump-trigger" aria-label="${t('jumpTo')}" title="${t('jumpTo')}" class="btn-primary px-3 min-h-[44px] rounded-full font-bold text-[12px] shrink-0">${t('jump')} · <bdi dir="ltr">${s.number}:${state.activeAyah}</bdi></button>
                        </div>
                        <p class="text-[12px] text-slate-600 uppercase tracking-wider font-bold truncate"><bdi>${s.englishName}</bdi> · ${revelationLabel(s.revelationType)} · <bdi>${s.numberOfAyahs}</bdi> ${t('ayahs')}</p>
                    </div>
                    <button type="button" id="settings-trigger" aria-label="${t('readerSettings')}" title="${t('readerSettings')}" class="min-h-[44px] px-3 rounded-xl hover:bg-slate-100 text-slate-700 flex items-center gap-2 border border-slate-200 shrink-0 text-[12px] font-bold">
                        ${SettingsIcon({className: "w-5 h-5"})} <span class="hidden sm:inline">${t('readerSettings')}</span>
                    </button>
                </div>
            </div>

            <div class="reader-columns">
            <div class="reader-pane">
            <div class="pb-16 md:pb-20 w-full ${fontSizeClass} ${fontClass}" id="reader-scroll-container">
                <div class="max-w-3xl mx-auto px-4 md:px-6 relative">
                    <div class="text-center mb-2 md:mb-4 pt-4">
                         ${(s.number !== 1 && s.number !== 9) ? `<p class="font-amiri text-xl md:text-3xl text-slate-900 leading-relaxed">بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيْمِ</p>` : ''}
                    </div>
                    <div class="quran-arabic-text select-none text-slate-800" id="ayah-container">
                        ${state.processing ? '<div class="processing-spinner-wrap flex justify-center py-20">' + createSpinner(t('loading')).innerHTML + '</div>' : ''}
                    </div>
                    <div class="mt-10 md:mt-14 pt-8 text-center">
                        ${s.attribution ? `<p data-translation-attribution class="text-[12px] text-slate-600 mb-4" ${state.displayMode === 'arabic' ? 'hidden' : ''}><bdi dir="ltr">${escapeHtml(s.attribution)}</bdi></p>` : ''}
                        <div class="flex items-center justify-center gap-3 pb-2">
                            <button type="button" id="reader-footer-prev" class="px-4 min-h-[44px] bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 ${s.number === 1 ? 'opacity-40 cursor-not-allowed' : ''}" ${s.number === 1 ? 'disabled' : ''}>${t('prevSurah')}</button>
                            <button type="button" id="reader-footer-next" class="btn-primary px-4 min-h-[44px] rounded-xl text-sm font-bold ${s.number === 114 ? 'opacity-40 cursor-not-allowed' : ''}" ${s.number === 114 ? 'disabled' : ''}>${t('nextSurah')}</button>
                        </div>
                    </div>
                </div>
            </div>
            </div>
            ${sidePanelHtml(s.number)}
            </div>
            </div>`;

        // If not already processing, trigger the batch render for the ayahs
        if (!state.processing) {
            requestAnimationFrame(() => {
                renderAyahsBatch(s.ayahs, state.activeAyah);
            });
        }

        contentArea.querySelector('#reader-back').onclick = () => {
            setState({ view: 'list', pageData: null });
            if (setReaderMode) setReaderMode(false);
            document.getElementById('back-to-top')?.remove();
        };
        
        bindAyahTap();
        contentArea.querySelector('#jump-trigger').onclick = () => setModalState({ isJumpModal: true });
        contentArea.querySelector('#settings-trigger').onclick = () => setModalState({ isSettingsModal: true });
        bindSidePanel(contentArea);
        if (!state.translations.length) fetchQuranEncList().then(list => { state.translations = list; });
        contentArea.querySelector('#reader-footer-prev').onclick = () => fetchPage(s.number - 1);
        contentArea.querySelector('#reader-footer-next').onclick = () => fetchPage(s.number + 1);

        // Add scroll listener to update active ayah and progress
        const scrollHandler = () => {
            if (state.view !== 'reader' || !state.pageData) return;
            const ayahs = contentArea.querySelectorAll('.ayah-item');
            let currentAyah = state.activeAyah;
            const viewportMiddle = window.innerHeight / 3;

            for (const ayah of ayahs) {
                const rect = ayah.getBoundingClientRect();
                if (rect.top <= viewportMiddle && rect.bottom >= viewportMiddle) {
                    currentAyah = parseInt(ayah.dataset.num);
                    break;
                }
            }

            if (currentAyah !== state.activeAyah) {
                state.activeAyah = currentAyah;
                state.ayahTouched = true;
                
                // Save last read
                localStorage.setItem('quran_last_read', JSON.stringify({
                    surah: s.number,
                    ayah: currentAyah,
                    surahName: s.englishName,
                    totalAyahs: s.numberOfAyahs
                }));

                const jumpTrigger = contentArea.querySelector('#jump-trigger');
                if (jumpTrigger) {
                    jumpTrigger.innerHTML = `${t('jump')} · <bdi dir="ltr">${s.number}:${state.activeAyah}</bdi>`;
                }
                const progressBar = contentArea.querySelector('#reader-progress');
                const percentage = (state.activeAyah / s.numberOfAyahs) * 100;
                
                if (progressBar) progressBar.style.width = `${percentage}%`;
            }
        };

        if (contentArea._scrollHandler) window.removeEventListener('scroll', contentArea._scrollHandler);
        window.addEventListener('scroll', scrollHandler, { passive: true });
        contentArea._scrollHandler = scrollHandler;
    };

    const fetchTafsir = async (surah, ayah) => {
        const lang = getCurrentLanguage();
        // Non-Arabic UI: tafsir comes from the QuranEnc footnotes already
        // loaded with the surah, shown verbatim with attribution.
        // Arabic UI keeps ar.muyassar (QuranEnc has no Arabic tafsir).
        if (lang !== 'ar') {
            const cur = state.pageData?.ayahs.find(a => a.numberInSurah == ayah);
            setModalState({ isTafsirModal: true, loadingTafsir: false, activeTafsirAyah: { surah, ayah },
                tafsirData: cur ? { text: cur.translation || '', footnotes: cur.footnotes || '',
                    attribution: state.pageData?.attribution || '', direction: state.pageData?.direction || 'ltr' }
                    : { text: t('tafsirNotFound') } });
            return;
        }
        const cacheKey = `${surah}:${ayah}:${lang}`;
        const cached = TAFSIR_CACHE.get(cacheKey);
        setModalState({ isTafsirModal: true, loadingTafsir: !cached, activeTafsirAyah: { surah, ayah }, tafsirData: cached || null });
        if (cached) return;
        try {
            const res = await fetchWithRetry(`https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/ar.muyassar`);
            const data = await res.json();
            TAFSIR_CACHE.set(cacheKey, data.data);
            if (state.activeTafsirAyah?.ayah == ayah) setModalState({ tafsirData: data.data, loadingTafsir: false });
        } catch (e) { setModalState({ loadingTafsir: false, tafsirData: { text: t('tafsirNotFound') } }); }
    };

    const renderTafsirModal = () => {
        let modal = document.getElementById('tafsir-panel');
        if (!state.isTafsirModal && !state.loadingTafsir) { modal?.remove(); return; }
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'tafsir-panel';
            modal.className = 'fixed inset-0 z-[110] flex items-end justify-center';
            // Inline positioning too: the sheet must appear even if the
            // Tailwind CDN has not generated these arbitrary classes yet.
            modal.style.cssText = 'position:fixed;inset:0;z-index:110;display:flex;align-items:flex-end;justify-content:center;';
            document.body.appendChild(modal);
        }
        const surahName = state.selectedSurah?.englishName || '';
        const ayahNum = state.activeTafsirAyah?.ayah || '';
        const lang = getCurrentLanguage();
        const isAr = lang === 'ar';

        const isBookmarked = (props.bookmarks?.quran || []).some(b => b.id === `${state.pageData?.number}:${ayahNum}`);

        modal.innerHTML = `
            <div class="absolute inset-0 bg-slate-950/80 pointer-events-auto" id="tafsir-backdrop"></div>
            <div class="panel-content w-full max-w-2xl bg-white rounded-t-2xl border border-[#e4e7ec] p-5 md:p-8 pointer-events-auto max-h-[92dvh] overflow-y-auto border-t border-slate-200 relative z-10">
                <div class="w-16 h-1.5 bg-white/10 rounded-full mx-auto mb-10"></div>
                
                <div class="flex justify-between items-start mb-8">
                    <div class="space-y-1">
                        <h3 class="text-2xl md:text-3xl font-bold text-slate-900">${t('tafsir')}</h3>
                        <p class="text-xs font-bold text-theme-600 uppercase tracking-widest">${surahName} • ${t('ayah')} ${ayahNum}</p>
                    </div>
                    <div class="flex items-center gap-3">
                        <button id="tafsir-play-btn" aria-label="${t('playAyah')}" title="${t('playAyah')}" class="min-h-[44px] px-4 flex items-center gap-2 rounded-full bg-white border border-slate-200 text-slate-700 hover:text-theme-600 transition-colors text-sm font-bold">▶ ${t('playAyah')}</button>
                        <button id="tafsir-bookmark-btn" aria-label="${t('bookmarkAyah')}" title="${t('bookmarkAyah')}" class="min-h-[44px] px-4 flex items-center justify-center gap-2 rounded-full bg-white border border-slate-200 text-slate-700 hover:text-theme-600 transition-colors text-sm font-bold">
                            ${isBookmarked ? BookmarkSolidIcon({className: "w-5 h-5 text-theme-600"}) : BookmarkIcon({className: "w-5 h-5"})} ${t('save')}
                        </button>
                        <button id="close-tafsir" class="w-12 h-12 flex items-center justify-center rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-700 transition-colors">
                            ${CloseIcon({className: "w-6 h-6"})}
                        </button>
                    </div>
                </div>

                <div class="tafsir-body ${isAr ? 'text-right font-amiri' : 'text-left'} text-xl md:text-2xl leading-relaxed text-slate-700 mb-10" dir="${isAr ? 'rtl' : 'ltr'}">
                    ${state.loadingTafsir ? `
                        <div class="flex flex-col items-center justify-center py-12 space-y-4">
                            ${createSpinner().outerHTML}
                            <p class="text-xs font-bold text-slate-400 uppercase tracking-widest animate-pulse">${t('loadingTafsir') || 'Loading Tafsir...'}</p>
                        </div>
                    ` : escapeHtml(state.tafsirData?.text || t('tafsirNotFound'))}
                </div>

                ${state.tafsirData?.footnotes ? `
                <div class="mb-10" dir="${state.tafsirData.direction || 'ltr'}">
                    <p class="text-xs font-bold text-theme-600 uppercase tracking-widest mb-3">${t('tafsir')}</p>
                    <p class="text-base md:text-lg leading-relaxed text-slate-700 whitespace-pre-line">${escapeHtml(state.tafsirData.footnotes)}</p>
                    ${state.tafsirData.attribution ? `<p class="text-[11px] text-slate-500 mt-3">${escapeHtml(state.tafsirData.attribution)}</p>` : ''}
                </div>` : (state.pageData?.attribution && lang !== 'ar' ? `<p class="text-[11px] text-slate-500 mb-10">${escapeHtml(state.pageData.attribution)}</p>` : '')}

                <div class="mb-10">
                    <p class="text-xs font-bold text-theme-600 uppercase tracking-widest mb-3">${t('wordByWord')}</p>
                    <div id="wbw-words" class="flex flex-wrap gap-2" dir="rtl"><p class="text-sm text-slate-500">Loading…</p></div>
                    <p class="text-[11px] text-slate-500 mt-3">Word-by-word: Quran.com API. Source: quran.com</p>
                </div>

                <div class="flex flex-col gap-3">
                    <div class="flex gap-3">
                        <button type="button" id="tafsir-share-btn" class="flex-1 min-h-[44px] rounded-xl border border-slate-200 text-sm font-bold text-slate-700 flex items-center justify-center gap-2">
                            ${ShareIcon({className: "w-4 h-4"})} ${t('share')}
                        </button>
                        <button type="button" id="tafsir-share-image-btn" class="flex-1 min-h-[44px] rounded-xl border border-slate-200 text-sm font-bold text-slate-700">${t('shareCard')}</button>
                    </div>
                    <button type="button" id="tafsir-ai-btn" class="btn-primary w-full min-h-[44px] rounded-xl font-bold flex items-center justify-center gap-3">
                        ${SparklesIcon({className: "w-5 h-5"})}
                        ${t('askAiAboutVerse') || 'Ask AI about this verse'}
                    </button>
                </div>
            </div>`;
        
        // Word-by-word (quran.com API, verified live; English gloss + transliteration).
        if (state.activeTafsirAyah?.surah && ayahNum) {
            const wbwEl = modal.querySelector('#wbw-words');
            fetchWithRetry(`https://api.quran.com/api/v4/verses/by_key/${state.activeTafsirAyah.surah}:${ayahNum}?words=true&word_fields=text_uthmani`)
                .then(r => r.json())
                .then(data => {
                    const words = (data.verse?.words || []).filter(w => w.char_type_name === 'word');
                    if (!wbwEl?.isConnected) return;
                    wbwEl.innerHTML = words.length ? words.map(w => `
                        <span class="inline-flex flex-col items-center px-2 py-1 rounded-lg bg-slate-50 border border-slate-200">
                            <span class="font-amiri text-xl text-slate-900">${escapeHtml(w.text_uthmani || w.text || '')}</span>
                            <span class="text-[11px] text-slate-500" dir="ltr">${escapeHtml(w.transliteration?.text || '')}</span>
                            <span class="text-[12px] font-bold text-slate-700" dir="ltr">${escapeHtml(w.translation?.text || '')}</span>
                        </span>`).join('') : '<p class="text-sm text-slate-500">Word-by-word unavailable.</p>';
                })
                .catch(() => { if (wbwEl?.isConnected) wbwEl.innerHTML = '<p class="text-sm text-slate-500">Word-by-word unavailable offline.</p>'; });
        }
        modal.querySelector('#close-tafsir').onclick = () => setModalState({ isTafsirModal: false, loadingTafsir: false });
        modal.querySelector('#tafsir-play-btn')?.addEventListener('click', () => playAyahAudio(state.pageData?.number, parseInt(ayahNum)));
        modal.querySelector('#tafsir-share-btn').onclick = () => shareAyah(state.pageData?.number, parseInt(ayahNum));
        modal.querySelector('#tafsir-share-image-btn').onclick = () => shareAyahImage(state.pageData?.number, parseInt(ayahNum));
        modal.querySelector('#tafsir-bookmark-btn')?.addEventListener('click', () => {
            const surahNum = state.pageData?.number;
            const ayahNum = state.activeTafsirAyah.ayah;
            const surah = state.pageData;
            const ayah = surah.ayahs.find(a => a.numberInSurah === ayahNum);
            
            props.toggleBookmark('quran', {
                id: `${surahNum}:${ayahNum}`,
                surahNum,
                ayahNum,
                title: `${t('surah')} ${surahNum}: ${surah.englishName}`,
                subtitle: `${t('ayah')} ${ayahNum}`,
                text: ayah.text,
                lang: 'ar'
            });
            renderTafsirModal(); // Re-render to update icon
        });
        modal.querySelector('#tafsir-backdrop').onclick = () => setModalState({ isTafsirModal: false, loadingTafsir: false });
        modal.querySelector('#tafsir-ai-btn')?.addEventListener('click', () => {
            const currentAyah = state.pageData?.ayahs.find(a => a.numberInSurah == state.activeTafsirAyah.ayah);
            window.dispatchEvent(new CustomEvent('ask-ai-tafsir', { 
                detail: { 
                    surahName: state.selectedSurah?.englishName || state.pageData?.englishName || 'Unknown',
                    ayahNum: state.activeTafsirAyah?.ayah || '?',
                    text: currentAyah?.text || ''
                } 
            }));
            setModalState({ isTafsirModal: false });
        });
    };

    const JUZ_MAPPING = [
        { juz: 1, surah: 1, ayah: 1 }, { juz: 2, surah: 2, ayah: 142 }, { juz: 3, surah: 2, ayah: 253 },
        { juz: 4, surah: 3, ayah: 93 }, { juz: 5, surah: 4, ayah: 24 }, { juz: 6, surah: 4, ayah: 148 },
        { juz: 7, surah: 5, ayah: 82 }, { juz: 8, surah: 6, ayah: 111 }, { juz: 9, surah: 7, ayah: 88 },
        { juz: 10, surah: 8, ayah: 41 }, { juz: 11, surah: 9, ayah: 93 }, { juz: 12, surah: 11, ayah: 6 },
        { juz: 13, surah: 12, ayah: 53 }, { juz: 14, surah: 15, ayah: 1 }, { juz: 15, surah: 17, ayah: 1 },
        { juz: 16, surah: 18, ayah: 75 }, { juz: 17, surah: 21, ayah: 1 }, { juz: 18, surah: 23, ayah: 1 },
        { juz: 19, surah: 25, ayah: 21 }, { juz: 20, surah: 27, ayah: 56 }, { juz: 21, surah: 29, ayah: 46 },
        { juz: 22, surah: 33, ayah: 31 }, { juz: 23, surah: 36, ayah: 28 }, { juz: 24, surah: 39, ayah: 32 },
        { juz: 25, surah: 41, ayah: 47 }, { juz: 26, surah: 46, ayah: 1 }, { juz: 27, surah: 51, ayah: 31 },
        { juz: 28, surah: 58, ayah: 1 }, { juz: 29, surah: 67, ayah: 1 }, { juz: 30, surah: 78, ayah: 1 }
    ];

    const HIZB_MAPPING = [
        { hizb: 1, surah: 1, ayah: 1 }, { hizb: 2, surah: 2, ayah: 75 }, { hizb: 3, surah: 2, ayah: 142 }, { hizb: 4, surah: 2, ayah: 203 },
        { hizb: 5, surah: 2, ayah: 253 }, { hizb: 6, surah: 3, ayah: 15 }, { hizb: 7, surah: 3, ayah: 93 }, { hizb: 8, surah: 3, ayah: 171 },
        { hizb: 9, surah: 4, ayah: 24 }, { hizb: 10, surah: 4, ayah: 88 }, { hizb: 11, surah: 4, ayah: 148 }, { hizb: 12, surah: 5, ayah: 27 },
        { hizb: 13, surah: 5, ayah: 82 }, { hizb: 14, surah: 6, ayah: 36 }, { hizb: 15, surah: 6, ayah: 111 }, { hizb: 16, surah: 7, ayah: 1 },
        { hizb: 17, surah: 7, ayah: 88 }, { hizb: 18, surah: 7, ayah: 171 }, { hizb: 19, surah: 8, ayah: 41 }, { hizb: 20, surah: 9, ayah: 34 },
        { hizb: 21, surah: 9, ayah: 93 }, { hizb: 22, surah: 10, ayah: 26 }, { hizb: 23, surah: 11, ayah: 6 }, { hizb: 24, surah: 11, ayah: 84 },
        { hizb: 25, surah: 12, ayah: 53 }, { hizb: 26, surah: 13, ayah: 19 }, { hizb: 27, surah: 15, ayah: 1 }, { hizb: 28, surah: 16, ayah: 51 },
        { hizb: 29, surah: 17, ayah: 1 }, { hizb: 30, surah: 17, ayah: 105 }, { hizb: 31, surah: 18, ayah: 75 }, { hizb: 32, surah: 20, ayah: 1 },
        { hizb: 33, surah: 21, ayah: 1 }, { hizb: 34, surah: 22, ayah: 38 }, { hizb: 35, surah: 23, ayah: 1 }, { hizb: 36, surah: 24, ayah: 21 },
        { hizb: 37, surah: 25, ayah: 21 }, { hizb: 38, surah: 27, ayah: 1 }, { hizb: 39, surah: 27, ayah: 56 }, { hizb: 40, surah: 28, ayah: 51 },
        { hizb: 41, surah: 29, ayah: 46 }, { hizb: 42, surah: 31, ayah: 22 }, { hizb: 43, surah: 33, ayah: 31 }, { hizb: 44, surah: 35, ayah: 1 },
        { hizb: 45, surah: 36, ayah: 28 }, { hizb: 46, surah: 37, ayah: 145 }, { hizb: 47, surah: 39, ayah: 32 }, { hizb: 48, surah: 40, ayah: 41 },
        { hizb: 49, surah: 41, ayah: 47 }, { hizb: 50, surah: 43, ayah: 24 }, { hizb: 51, surah: 46, ayah: 1 }, { hizb: 52, surah: 48, ayah: 18 },
        { hizb: 53, surah: 51, ayah: 31 }, { hizb: 54, surah: 54, ayah: 9 }, { hizb: 55, surah: 58, ayah: 1 }, { hizb: 56, surah: 62, ayah: 10 },
        { hizb: 57, surah: 67, ayah: 1 }, { hizb: 58, surah: 72, ayah: 1 }, { hizb: 59, surah: 78, ayah: 1 }, { hizb: 60, surah: 87, ayah: 1 }
    ];

    const renderJumpToModal = () => {
        let modal = document.getElementById('jump-modal');
        if (!state.isJumpModal) { modal?.remove(); return; }
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'jump-modal';
            modal.className = 'fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80';
            document.body.appendChild(modal);
        }

        const currentSurahNum = state.pageData?.number || 1;
        const currentAyahNum = state.activeAyah || 1;

        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-md w-full max-w-sm p-6 md:p-8 border border-slate-200 relative z-10 overflow-hidden">
                                
                <div class="flex justify-between items-center mb-6 relative z-10">
                    <h3 class="text-xl font-bold text-slate-900 tracking-tight">${t('jumpTo')}</h3>
                    <button id="close-jump-modal" class="w-8 h-8 flex items-center justify-center rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-700 transition-colors">
                        ${CloseIcon({className: "w-4 h-4"})}
                    </button>
                </div>

                <div class="flex p-1 bg-slate-100 rounded-xl mb-6 relative z-10">
                    <button data-tab="surah" class="jump-tab-btn flex-1 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all ${state.jumpTab === 'surah' ? 'bg-white text-theme-600 shadow-sm' : 'text-slate-500'}">${t('surah')}</button>
                    <button data-tab="juz" class="jump-tab-btn flex-1 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all ${state.jumpTab === 'juz' ? 'bg-white text-theme-600 shadow-sm' : 'text-slate-500'}">${t('juz')}</button>
                    <button data-tab="hizb" class="jump-tab-btn flex-1 py-2 text-[11px] font-bold uppercase tracking-wider rounded-lg transition-all ${state.jumpTab === 'hizb' ? 'bg-white text-theme-600 shadow-sm' : 'text-slate-500'}">${t('hizb')}</button>
                </div>

                <div class="space-y-6 relative z-10">
                    ${state.jumpTab === 'surah' ? `
                        <div class="space-y-4">
                            <div class="space-y-2">
                                <label class="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">${t('selectSurah')}</label>
                                <div class="relative">
                                    <select id="jump-surah-select" class="w-full p-4 bg-white rounded-xl border border-slate-300 outline-none text-slate-900 focus:ring-2 focus:ring-theme-500/20 focus:border-theme-500 transition-colors appearance-none font-medium text-sm">
                                        ${state.surahs.map(s => `<option value="${s.number}" ${s.number === currentSurahNum ? 'selected' : ''} class="bg-slate-900">${s.number}. ${s.englishName}</option>`).join('')}
                                    </select>
                                    <div class="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
                                    </div>
                                </div>
                            </div>

                            <div class="space-y-2">
                                <label class="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">${t('ayahNumber')}</label>
                                <input id="jump-ayah-input" type="number" min="1" value="${currentAyahNum}" class="w-full p-4 bg-white rounded-xl border border-slate-300 outline-none text-slate-900 focus:ring-2 focus:ring-theme-500/20 focus:border-theme-500 transition-colors font-medium text-sm">
                            </div>
                        </div>
                    ` : state.jumpTab === 'juz' ? `
                        <div class="space-y-2">
                            <label class="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">${t('selectJuz')}</label>
                            <div class="relative">
                                <select id="jump-juz-select" class="w-full p-4 bg-white rounded-xl border border-slate-300 outline-none text-slate-900 focus:ring-2 focus:ring-theme-500/20 focus:border-theme-500 transition-colors appearance-none font-medium text-sm">
                                    ${Array.from({length: 30}, (_, i) => i + 1).map(j => `<option value="${j}" class="bg-slate-900">${t('juz')} ${j}</option>`).join('')}
                                </select>
                                <div class="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
                                </div>
                            </div>
                        </div>
                    ` : `
                        <div class="space-y-2">
                            <label class="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-1">${t('selectHizb')}</label>
                            <div class="relative">
                                <select id="jump-hizb-select" class="w-full p-4 bg-white rounded-xl border border-slate-300 outline-none text-slate-900 focus:ring-2 focus:ring-theme-500/20 focus:border-theme-500 transition-colors appearance-none font-medium text-sm">
                                    ${Array.from({length: 60}, (_, i) => i + 1).map(h => `<option value="${h}" class="bg-slate-900">${t('hizb')} ${h}</option>`).join('')}
                                </select>
                                <div class="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
                                </div>
                            </div>
                        </div>
                    `}

                    <button id="jump-confirm-btn" class="btn-primary w-full py-4 font-bold rounded-xl transition-colors uppercase tracking-wider text-[11px]">
                        ${t('goTo')}
                    </button>
                </div>
            </div>`;

        modal.querySelectorAll('.jump-tab-btn').forEach(btn => {
            btn.onclick = () => {
                setModalState({ jumpTab: btn.dataset.tab });
            };
        });

        const surahSelect = modal.querySelector('#jump-surah-select');
        const ayahInput = modal.querySelector('#jump-ayah-input');
        const juzSelect = modal.querySelector('#jump-juz-select');
        const hizbSelect = modal.querySelector('#jump-hizb-select');

        if (surahSelect && ayahInput) {
            const updateMax = () => {
                const s = state.surahs.find(x => x.number == surahSelect.value);
                if (s) ayahInput.max = s.numberOfAyahs;
            };
            surahSelect.onchange = updateMax;
            updateMax();
        }

        modal.querySelector('#close-jump-modal').onclick = () => setModalState({ isJumpModal: false });
        modal.querySelector('#jump-confirm-btn').onclick = () => {
            let s, a;
            if (state.jumpTab === 'surah') {
                s = parseInt(surahSelect.value);
                a = parseInt(ayahInput.value);
            } else if (state.jumpTab === 'juz') {
                const juzNum = parseInt(juzSelect.value);
                const mapping = JUZ_MAPPING.find(m => m.juz === juzNum);
                s = mapping.surah;
                a = mapping.ayah;
            } else {
                const hizbNum = parseInt(hizbSelect.value);
                const mapping = HIZB_MAPPING.find(m => m.hizb === hizbNum);
                s = mapping.surah;
                a = mapping.ayah;
            }
            setModalState({ isJumpModal: false });
            openSurah(s, a);
        };
    };

    const renderSettingsModal = () => {
        let modal = document.getElementById('reader-settings-modal');
        if (!state.isSettingsModal) { modal?.remove(); return; }
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'reader-settings-modal';
            modal.className = 'fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80';
            document.body.appendChild(modal);
        }

        const fontOptions = [
            { id: 'noto_naskh_arabic', name: t('font_noto_naskh_arabic') },
            { id: 'amiri', name: t('font_amiri') },
            { id: 'scheherazade', name: t('font_scheherazade') },
            { id: 'vazirmatn', name: 'Vazirmatn' },
            { id: 'cairo', name: t('font_cairo') },
            { id: 'almarai', name: t('font_almarai') },
            { id: 'tajawal', name: t('font_tajawal') },
            { id: 'lateef', name: t('font_lateef') },
            { id: 'reem_kufi', name: t('font_reem_kufi') },
            { id: 'alkalami', name: t('font_alkalami') },
            { id: 'gulzar', name: t('font_gulzar') },
            { id: 'el_messiri', name: t('font_el_messiri') },
            { id: 'changa', name: t('font_changa') },
            { id: 'mada', name: t('font_mada') },
            { id: 'harmattan', name: t('font_harmattan') },
            { id: 'lalezar', name: t('font_lalezar') },
            { id: 'kufam', name: t('font_kufam') },
            { id: 'aref_ruqaa', name: t('font_aref_ruqaa') },
            { id: 'mirza', name: t('font_mirza') },
        ];

        const sizeOptions = [
            { id: 'x-small', name: t('fontSizeXSmall') },
            { id: 'small', name: t('fontSizeSmall') },
            { id: 'medium', name: t('fontSizeMedium') },
            { id: 'large', name: t('fontSizeLarge') },
            { id: 'x-large', name: t('fontSizeXLarge') },
            { id: 'xx-large', name: t('fontSizeXXLarge') || (getCurrentLanguage() === 'ar' ? 'ضخم' : 'XX-Large') },
            { id: 'xxx-large', name: t('fontSizeXXXLarge') || (getCurrentLanguage() === 'ar' ? 'ضخم جداً' : 'XXX-Large') },
        ];

        modal.innerHTML = `
            <div class="absolute inset-0" id="reader-settings-backdrop"></div>
            <div class="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg p-5 sm:p-6 fade-in border-t sm:border border-[#e4e7ec] relative z-10 max-h-[92dvh] overflow-y-auto">
                <div class="w-12 h-1.5 bg-slate-200/20 rounded-full mx-auto mb-8 sm:hidden"></div>
                
                <div class="flex justify-between items-center mb-8">
                    <h3 class="text-2xl font-bold text-slate-900 tracking-tight">${t('displaySettings')}</h3>
                    <button id="close-reader-settings" class="w-10 h-10 flex items-center justify-center rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-700 transition-colors">
                        ${CloseIcon({className: "w-5 h-5"})}
                    </button>
                </div>

                <div class="space-y-5">

                    <div class="space-y-3">
                        <label class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">${t('displayMode')}</label>
                        <div class="flex p-1 bg-white border border-[#e4e7ec] rounded-full" role="tablist" aria-label="Display mode">
                            ${[['both',t('displayBoth')],['translation',t('displayTranslation')],['arabic',t('displayArabic')]].map(([id,label]) => `<button type="button" data-display="${id}" class="display-btn flex-1 min-h-[44px] px-2 text-[12px] font-bold rounded-full ${state.displayMode === id ? 'btn-primary' : 'text-slate-600'}">${label}</button>`).join('')}
                        </div>
                    </div>
                    <div class="space-y-3">
                        <label class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">${t('translationLanguage') || 'Translation'}</label>
                        <input id="quranenc-translation-search" type="search" placeholder="${t('searchTranslation')}" aria-label="${t('searchTranslation')}" class="px-3 min-h-[44px] bg-white rounded-lg border border-slate-300 text-sm font-medium text-slate-700 outline-none w-full">
                        <select id="quranenc-translation-select" dir="ltr" aria-label="${t('translation')}" class="ps-3 pe-10 min-h-[44px] bg-white rounded-lg border border-slate-300 text-[13px] font-bold text-slate-700 outline-none w-full">
                            ${quranEncPickerHtml(state.translations, state.translationKey)}
                        </select>
                        ${state.pageData?.attribution ? `<p class="text-[11px] text-slate-500">${escapeHtml(state.pageData.attribution)}</p>` : ''}
                    </div>
                    <div class="space-y-3">
                        <label class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">${t('ayahAudio')}</label>
                        <select id="ayah-reciter" aria-label="${t('reciter')}" class="w-full min-h-[44px] px-3 bg-white rounded-lg border border-slate-300 text-sm font-bold text-slate-700">
                            ${AYAH_RECITERS.map(r => `<option value="${r.id}" ${r.id === (localStorage.getItem('ayahReciter') || AYAH_RECITERS[0].id) ? 'selected' : ''}>${r.name}</option>`).join('')}
                        </select>
                        <div class="flex gap-3">
                            <label class="flex-1 text-[12px] font-bold text-slate-500">${t('repeat')}
                                <select id="ayah-repeat" aria-label="Repeat each ayah" class="w-full min-h-[44px] px-2 bg-white rounded-lg border border-slate-300 text-sm font-bold text-slate-700">
                                    ${[1,2,3,5,10].map(n => `<option value="${n}" ${String(n) === (localStorage.getItem('ayahRepeat') || '1') ? 'selected' : ''}>${n}×</option>`).join('')}
                                </select>
                            </label>
                            <label class="flex-1 text-[12px] font-bold text-slate-500">${t('range')}
                                <select id="ayah-range" aria-label="Ayahs to play in sequence" class="w-full min-h-[44px] px-2 bg-white rounded-lg border border-slate-300 text-sm font-bold text-slate-700">
                                    ${[1,3,5,10,20].map(n => `<option value="${n}" ${String(n) === (localStorage.getItem('ayahRange') || '1') ? 'selected' : ''}>${n} ${t('ayahs')}</option>`).join('')}
                                </select>
                            </label>
                        </div>
                    </div>
                    <div class="space-y-3">
                        <label class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">${t('fontSize')}</label>
                        <div class="flex flex-wrap gap-2">
                            ${sizeOptions.map(opt => `<button type="button" data-size="${opt.id}" class="size-btn min-h-[44px] px-3 text-[12px] font-bold rounded-full border ${state.fontSize === opt.id ? 'btn-primary' : 'bg-white border-slate-300 text-slate-700'}">${opt.name}</button>`).join('')}
                        </div>
                    </div>
                    <div class="space-y-3">
                        <label class="text-[11px] font-bold text-slate-500 uppercase tracking-wider" for="arabic-font-select">${t('arabicFont')}</label>
                        <select id="arabic-font-select" class="w-full min-h-[44px] px-3 bg-white rounded-lg border border-slate-300 text-sm font-bold text-slate-700">
                            ${fontOptions.map(opt => `<option value="${opt.id}" ${state.arabicFont === opt.id ? 'selected' : ''}>${escapeHtml(opt.name || opt.id)}</option>`).join('')}
                        </select>
                        <p class="preview-${state.arabicFont} text-3xl text-center text-slate-900 py-2" id="arabic-font-preview">بِسْمِ اللهِ</p>
                    </div>
                    <button type="button" id="done-reader-settings" class="btn-primary w-full min-h-[44px] rounded-xl font-bold text-sm">
                        ${t('done') || 'Done'}
                    </button>
                </div>
            </div>`;

        modal.querySelector('#close-reader-settings').onclick = () => setModalState({ isSettingsModal: false });
        modal.querySelector('#done-reader-settings').onclick = () => setModalState({ isSettingsModal: false });
        modal.querySelector('#reader-settings-backdrop').onclick = () => setModalState({ isSettingsModal: false });
        
        modal.querySelectorAll('.display-btn').forEach(btn => btn.onclick = () => {
            state.displayMode = btn.dataset.display;
            try { localStorage.setItem('readerDisplayMode', state.displayMode); } catch (e) {}
            if (props.setReaderDisplayMode) props.setReaderDisplayMode(state.displayMode);
            modal.querySelectorAll('.display-btn').forEach(b => {
                const on = b.dataset.display === state.displayMode;
                b.classList.toggle('btn-primary', on);
                b.classList.toggle('text-slate-600', !on);
            });
            contentArea.querySelectorAll('[data-translation-attribution]').forEach(el => { el.hidden = state.displayMode === 'arabic'; });
            if (state.pageData) {
                const container = contentArea.querySelector('#ayah-container');
                if (container) container.innerHTML = '';
                state.processing = true;
                renderAyahsBatch(state.pageData.ayahs, state.activeAyah);
            }
        });
        modal.querySelectorAll('.size-btn').forEach(btn => btn.onclick = () => {
            state.fontSize = btn.dataset.size;
            try { localStorage.setItem('fontSize', state.fontSize); } catch (e) {}
            if (props.setFontSize) props.setFontSize(state.fontSize);
            modal.querySelectorAll('.size-btn').forEach(b => {
                const on = b.dataset.size === state.fontSize;
                b.classList.toggle('btn-primary', on);
                b.classList.toggle('bg-white', !on);
                b.classList.toggle('border-slate-300', !on);
                b.classList.toggle('text-slate-700', !on);
            });
            const pane = contentArea.querySelector('#reader-scroll-container');
            if (pane) {
                [...pane.classList].filter(c => c.startsWith('font-size-')).forEach(c => pane.classList.remove(c));
                pane.classList.add(`font-size-${state.fontSize}`);
            }
        });
        const fontSelect = modal.querySelector('#arabic-font-select');
        if (fontSelect) fontSelect.onchange = () => {
            state.arabicFont = fontSelect.value;
            try { localStorage.setItem('arabicFont', state.arabicFont); } catch (e) {}
            document.documentElement.className = `light theme-classic ${state.arabicFont}`;
            if (props.setArabicFont) props.setArabicFont(state.arabicFont);
            const preview = modal.querySelector('#arabic-font-preview');
            if (preview) preview.className = `preview-${state.arabicFont} text-3xl text-center text-slate-900 py-2`;
        };
        modal.querySelector('#ayah-reciter')?.addEventListener('change', e => localStorage.setItem('ayahReciter', e.target.value));
        modal.querySelector('#ayah-repeat')?.addEventListener('change', e => localStorage.setItem('ayahRepeat', e.target.value));
        modal.querySelector('#ayah-range')?.addEventListener('change', e => localStorage.setItem('ayahRange', e.target.value));
        const translationSelect = modal.querySelector('#quranenc-translation-select');
        if (translationSelect && !state.translations.length) {
            fetchQuranEncList().then(list => {
                state.translations = list;
                if (translationSelect.isConnected) translationSelect.innerHTML = quranEncPickerHtml(list, state.translationKey);
            });
        }
        if (translationSelect) translationSelect.onchange = () => {
            state.translationKey = translationSelect.value;
            localStorage.setItem('quranenc_translation', state.translationKey);
            const ayah = state.activeAyah;
            const surahNum = state.pageData?.number || state.selectedSurah?.number;
            state.pageData = null;
            cache.readerPageData = null;
            contentArea.dataset.surahId = '';
            setModalState({ isSettingsModal: false });
            if (surahNum) fetchPage(surahNum, ayah);
        };
        const translationSearch = modal.querySelector('#quranenc-translation-search');
        if (translationSearch && translationSelect) translationSearch.oninput = () => {
            const q = translationSearch.value.trim().toLowerCase();
            translationSelect.querySelectorAll('option').forEach(o => {
                o.hidden = !!q && !(o.dataset.search || '').includes(q);
            });
            translationSelect.querySelectorAll('optgroup').forEach(g => {
                g.hidden = ![...g.querySelectorAll('option')].some(o => !o.hidden);
            });
        };
    };

    const onReaderEscape = (e) => {
        if (e.key === 'Escape' && (state.isTafsirModal || state.isJumpModal || state.isSettingsModal)) {
            setModalState({ isTafsirModal: false, loadingTafsir: false, isJumpModal: false, isSettingsModal: false });
        }
    };
    document.addEventListener('keydown', onReaderEscape);

    // Initialize
    render();
    fetchSurahList();
    if (state.view === 'reader') {
        const num = readerConfig?.surah?.number || state.selectedSurah?.number;
        if (num && (!state.pageData || state.pageData.number !== num)) {
            fetchPage(num, readerConfig?.ayah || state.activeAyah || 1);
        }
    }


    return () => {
        document.removeEventListener('keydown', onReaderEscape);
        if (contentArea._scrollHandler) window.removeEventListener('scroll', contentArea._scrollHandler);
        stopAyahAudio();
        document.getElementById('tafsir-panel')?.remove();
        document.getElementById('jump-modal')?.remove(); 
        document.getElementById('back-to-top')?.remove();
    };
};