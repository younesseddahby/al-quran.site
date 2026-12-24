import { createSpinner } from './Spinner.js';
import { PlayIcon, PauseIcon, SkipForwardIcon, SkipBackwardIcon, DownloadIcon, SaveIcon, TrashIcon, ArrowLeftIcon, ArrowRightIcon, ChevronRightIcon, SpeakerWaveIcon, SpeakerXMarkIcon, Backward10Icon, Forward10Icon } from './Icons.js';
import { renderErrorState } from './UI.js';
import { t, getCurrentLanguage } from '../i18n.js';
import { FAMOUS_RECITERS } from './QuranData.js';
import { fetchWithRetry } from '../utils/fetchUtils.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parseStored = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };

export const renderQuranListener = (container, cache, props) => {
    let isScrubbing = false;

    let state = {
        view: 'reciter-selection', // 'reciter-selection', 'surah-list', 'player'
        surahs: cache.surahs || [],
        loadingSurahs: !cache.surahs,
        error: null,
        
        reciters: FAMOUS_RECITERS,
        selectedReciter: null,
        reciterSearchQuery: '',
        
        currentSurah: null,
        isPlaying: false,
        isLoadingAudio: false,
        audio: new Audio(),
        currentTime: 0,
        duration: 0,
        volume: Math.min(1, Math.max(0, parseFloat(localStorage.getItem('quranPlayerVolume')) || 0.75)),
        isMuted: false,
        
        isMemorizationMode: false,
        repeatCount: 1,
        currentRepeat: 0,
        verseDelay: 0,
        hideArabic: false,
        hideTranslation: false,
        
        downloadingProgress: {}, // { 'reciterId_surahNum': true }
    };

    const { audio } = state;
    audio.volume = state.volume;
    audio.preload = "auto"; // Optimize loading

    container.innerHTML = `<div id="quran-listener-content" class="space-y-6"></div>`;
    const contentContainer = container.querySelector('#quran-listener-content');
    
    const render = () => {
        if (state.loadingSurahs && (state.view === 'surah-list' || state.view === 'reciter-selection')) {
            contentContainer.innerHTML = `
                <div class="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
                    ${createSpinner(t('loading')).outerHTML}
                    <p class="text-slate-500 animate-pulse">${t('preparingYourExperience') || 'Preparing your experience...'}</p>
                </div>
            `;
            return;
        }
        if (state.error) {
            contentContainer.replaceChildren(renderErrorState(state.error, () => {
                state.error = null;
                init();
            }));
            return;
        }

        switch(state.view) {
            case 'surah-list':
                renderSurahListView();
                break;
            case 'player':
                renderPlayerView();
                break;
            case 'reciter-selection':
            default:
                renderReciterSelectionView();
                break;
        }
    };

    const setState = (newState) => {
        const oldView = state.view;
        Object.assign(state, newState);

        if (oldView !== state.view) {
            render();
        } else if (state.view === 'player') {
            if (newState.currentTime === undefined) {
                renderPlayerView();
            }
        } else if (state.view === 'surah-list') {
            renderSurahListView();
        } else if (state.view === 'reciter-selection') {
            renderReciterSelectionView();
        }
    };

    const fetchSurahList = async () => {
        if (cache.surahs && cache.surahs.length > 0) {
            state.surahs = cache.surahs;
            state.loadingSurahs = false;
            return;
        }
        setState({ loadingSurahs: true });
        try {
            const response = await fetchWithRetry('https://api.alquran.cloud/v1/surah');
            const data = await response.json();
            if (!Array.isArray(data.data)) throw new Error(t('pageLoadError') || 'Failed to load');
            const surahs = data.data.map(s => ({
                number: s.number, 
                name: s.name, 
                englishName: s.englishName,
                englishNameTranslation: s.englishNameTranslation, 
                numberOfAyahs: s.numberOfAyahs,
                revelationType: s.revelationType
            }));
            state.surahs = surahs;
            cache.surahs = surahs;
        } catch (err) {
            state.error = err.message;
        } finally {
            setState({ loadingSurahs: false });
        }
    };
    
    const renderReciterSelectionView = () => {
        const lang = getCurrentLanguage();
        const isRtl = lang === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

        const lowerQuery = state.reciterSearchQuery.toLowerCase();
        const filteredReciters = state.reciters.filter(r => 
            r.name_en.toLowerCase().includes(lowerQuery) || 
            r.name_ar.toLowerCase().includes(lowerQuery)
        );

        const lastPlayed = parseStored('quran_listener_last_played');
        let continueListeningHtml = '';
        if (lastPlayed) {
            const reciter = state.reciters.find(r => r.id === lastPlayed.reciterId);
            const surah = state.surahs.find(s => s.number === lastPlayed.surahNumber);
            if (reciter && surah) {
                continueListeningHtml = `
                    <div class="mb-10">
                        <h2 class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-4 flex items-center gap-2">
                            <span class="w-8 h-[1px] bg-slate-200"></span>
                            ${t('continueListening') || 'Continue Listening'}
                        </h2>
                        <button type="button" id="continue-listening-card" class="group relative overflow-hidden w-full text-left bg-white rounded-xl border border-slate-200 p-5 md:p-6 cursor-pointer hover:shadow-sm transition-all">
                            <div class="flex items-center justify-between relative z-10">
                                <div class="flex items-center gap-4">
                                    <div class="w-12 h-12 rounded-xl bg-theme-500 flex items-center justify-center text-white shadow-sm group-hover:scale-110 transition-transform duration-500">
                                        ${PlayIcon({className: "w-6 h-6"})}
                                    </div>
                                    <div>
                                        <h3 class="text-base font-bold text-slate-900 group-hover:text-theme-600 transition-colors">${escapeHtml(lang === 'ar' ? surah.name : surah.englishName)}</h3>
                                        <p class="text-[11px] text-slate-500 mt-0.5 font-bold uppercase tracking-wider">${escapeHtml(lang === 'ar' ? reciter.name_ar : reciter.name_en)}</p>
                                    </div>
                                </div>
                                <div class="flex items-center gap-3">
                                    <span class="hidden md:inline text-[11px] font-bold uppercase tracking-widest text-theme-600 opacity-0 group-hover:opacity-100 translate-x-4 group-hover:translate-x-0 transition-all duration-500">${t('resume') || 'Resume'}</span>
                                    <div class="w-9 h-9 rounded-full bg-theme-50 flex items-center justify-center text-theme-600 border border-theme-200 group-hover:bg-theme-500 group-hover:text-white group-hover:border-theme-500 transition-all duration-500">
                                        ${ChevronRightIcon({className: `w-4 h-4 ${isRtl ? 'rotate-180' : ''}`})}
                                    </div>
                                </div>
                            </div>
                        </button>
                    </div>
                `;
            }
        }

        contentContainer.innerHTML = `
            <div class="w-full py-4 md:py-8 space-y-6 md:space-y-10">
                ${continueListeningHtml}
                <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div class="flex items-center gap-3">
                        <button type="button" id="listener-reciters-back" class="p-2 -ml-2 rounded-full bg-white hover:bg-theme-100 transition-all active:scale-90 flex items-center gap-1 text-slate-600 border border-slate-200">
                            ${BackIcon({className: "w-5 h-5"})}
                            <span class="hidden sm:inline text-xs font-bold uppercase tracking-wider">${t('back')}</span>
                        </button>
                        <div class="min-w-0">
                            <h2 class="text-2xl md:text-3xl font-bold text-slate-900 font-display tracking-tight truncate">${t('listen')}</h2>
                            <p class="text-sm text-slate-500 mt-0.5 truncate">${t('selectReciterDescription') || 'Choose your favorite reciter to begin listening'}</p>
                        </div>
                    </div>
                    <div class="relative group max-w-md w-full">
                        <div class="absolute inset-y-0 left-4 flex items-center pointer-events-none text-slate-400 group-focus-within:text-theme-500 transition-colors">
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                        </div>
                        <input id="reciter-search-input" type="text" aria-label="Search reciters" value="${escapeHtml(state.reciterSearchQuery)}" placeholder="${t('searchReciterPlaceholder')}" class="w-full pl-10 pr-4 py-2.5 bg-white rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-theme-500/50 focus:border-theme-500 transition-all shadow-sm text-sm">
                    </div>
                </div>

                <div id="reciter-list-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-4">
                </div>
            </div>
        `;

        const gridContainer = contentContainer.querySelector('#reciter-list-grid');
        if (filteredReciters.length > 0) {
            gridContainer.innerHTML = filteredReciters.map(r => `
                <button type="button" data-reciter-id="${escapeHtml(r.id)}" class="reciter-card group cursor-pointer w-full text-left p-3.5 bg-white rounded-xl border border-slate-200 shadow-sm hover:border-theme-500/30 transition-all relative overflow-hidden">
                    
                    <div class="flex items-center gap-3 relative z-10">
                        <div class="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-all duration-500 shadow-sm font-display font-bold text-base relative">
                            <span class="relative z-10">${escapeHtml((lang === 'ar' ? r.name_ar : r.name_en).charAt(0))}</span>
                            <div class="absolute inset-0 bg-theme-500/20 rounded-xl scale-0 group-hover:scale-100 transition-transform duration-500"></div>
                        </div>
                        <div class="flex-grow min-w-0">
                            <h3 class="font-bold text-sm md:text-base text-slate-800 group-hover:text-theme-600 transition-colors truncate tracking-tight">${escapeHtml(lang === 'ar' ? r.name_ar : r.name_en)}</h3>
                            <div class="flex items-center gap-2 mt-0.5">
                                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400 truncate">${escapeHtml(lang === 'ar' ? r.rewaya_ar : r.rewaya_en)}</span>
                            </div>
                        </div>
                        <div class="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-all duration-500 flex-shrink-0">
                            ${ChevronRightIcon({className: `w-3 h-3 ${isRtl ? 'rotate-180' : ''}`})}
                        </div>
                    </div>
                </button>
            `).join('');
        } else {
            gridContainer.innerHTML = `
                <div class="col-span-full py-20 text-center space-y-4">
                    <div class="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-400">
                        <svg class="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.172 9.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    </div>
                    <p class="text-slate-500 font-medium">${t('noRecitersMatch')}</p>
                </div>
            `;
        }

        contentContainer.querySelector('#listener-reciters-back')?.addEventListener('click', () => {
            if (props.onBack) props.onBack();
        });

        contentContainer.querySelector('#reciter-search-input').addEventListener('input', (e) => {
            state.reciterSearchQuery = e.target.value;
            renderReciterSelectionView();
            const input = contentContainer.querySelector('#reciter-search-input');
            if (input) { input.focus(); const v = input.value; input.value = ''; input.value = v; }
        });

        contentContainer.querySelector('#continue-listening-card')?.addEventListener('click', () => {
            const lastPlayed = parseStored('quran_listener_last_played');
            if (lastPlayed) {
                const reciter = state.reciters.find(r => r.id === lastPlayed.reciterId);
                const surah = state.surahs.find(s => s.number === lastPlayed.surahNumber);
                if (reciter && surah) {
                    setState({ 
                        selectedReciter: reciter, 
                        currentSurah: surah, 
                        view: 'player',
                        currentTime: lastPlayed.currentTime 
                    });
                    playFullSurah(surah, lastPlayed.currentTime);
                }
            }
        });

        contentContainer.querySelectorAll('.reciter-card').forEach(card => card.addEventListener('click', () => {
            const reciterId = parseInt(card.dataset.reciterId, 10);
            const reciter = state.reciters.find(r => r.id === reciterId);
            setState({ selectedReciter: reciter, view: 'surah-list' });
        }));
    };

    const renderSurahListView = () => {
        const lang = getCurrentLanguage();
        const isRtl = lang === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

        contentContainer.innerHTML = `
            <div class="w-full py-4 md:py-8 space-y-6 md:space-y-8">
                <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div class="flex items-center gap-3 md:gap-5">
                        <button type="button" id="back-to-reciters" class="p-2 -ml-2 rounded-full bg-white hover:bg-theme-100 transition-all active:scale-90 flex items-center gap-1 text-slate-600 border border-slate-200">
                            ${BackIcon({className: "w-5 h-5"})}
                            <span class="hidden sm:inline text-xs font-bold uppercase tracking-wider">${t('back')}</span>
                        </button>
                        <div class="min-w-0">
                            <h2 class="text-2xl md:text-3xl font-bold text-slate-900 font-display tracking-tight truncate">${escapeHtml(lang === 'ar' ? state.selectedReciter.name_ar : state.selectedReciter.name_en)}</h2>
                            <p class="text-sm text-slate-500 mt-0.5 truncate">${escapeHtml(lang === 'ar' ? state.selectedReciter.rewaya_ar : state.selectedReciter.rewaya_en)}</p>
                        </div>
                    </div>
                    <div class="relative group max-w-xs w-full">
                        <div class="absolute inset-y-0 left-4 flex items-center pointer-events-none text-slate-400 group-focus-within:text-theme-500 transition-colors">
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                        </div>
                        <input id="surah-search-input" type="text" aria-label="Search surahs" placeholder="${t('searchSurahPlaceholder')}" class="w-full pl-10 pr-4 py-2.5 bg-white rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-theme-500/50 focus:border-theme-500 transition-all text-sm">
                    </div>
                </div>

                <div class="grid grid-cols-1 gap-2 md:gap-3" id="surah-list-container">
                </div>
            </div>
        `;

        const listContainer = contentContainer.querySelector('#surah-list-container');
        const renderList = (query = '') => {
            const lowerQuery = query.toLowerCase();
            const filtered = state.surahs.filter(s => 
                s.englishName.toLowerCase().includes(lowerQuery) || 
                s.name.includes(query) ||
                s.number.toString().includes(query)
            );

            if (filtered.length === 0) {
                listContainer.innerHTML = `
                    <div class="py-20 text-center text-slate-500">
                        <p>${t('noSurahsFound') || 'No Surahs found matching your search'}</p>
                    </div>
                `;
                return;
            }

            listContainer.innerHTML = filtered.map(s => {
                const downloadKey = `${state.selectedReciter.id}_${s.number}`;
                const isDownloading = !!state.downloadingProgress[downloadKey];

                let buttonHtml = '';
                if (isDownloading) {
                    buttonHtml = `<div class="w-4 h-4 border-2 border-slate-300 border-t-theme-500 rounded-full animate-spin"></div>`;
                } else {
                    buttonHtml = `
                        <button type="button" data-action="save-device" aria-label="Download" title="${escapeHtml(t('download') || 'Download')}" class="download-btn w-9 h-9 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-theme-600 hover:bg-theme-50 transition-all active:scale-90">${DownloadIcon({className: "w-4 h-4"})}</button>
                    `;
                }

                return `
                    <div data-surah-id="${escapeHtml(s.number)}" class="surah-row group flex items-center justify-between p-2.5 md:p-3 bg-white rounded-xl border border-slate-200 shadow-sm hover:border-theme-500/30 transition-all relative overflow-hidden">
                         
                         <button type="button" class="flex items-center gap-3 md:gap-3.5 flex-grow cursor-pointer play-area min-w-0 relative z-10 text-left">
                            <div class="w-9 h-9 md:w-10 md:h-10 flex-shrink-0 flex items-center justify-center bg-slate-100 rounded-xl font-bold text-sm text-slate-500 group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-all duration-500 shadow-sm font-display relative">
                                <span class="relative z-10">${s.number}</span>
                                <div class="absolute inset-0 bg-theme-500/20 rounded-xl scale-0 group-hover:scale-100 transition-transform duration-500"></div>
                            </div>
                            <div class="flex-grow min-w-0">
                                <h4 class="font-bold text-slate-800 group-hover:text-theme-600 transition-colors truncate text-sm md:text-base tracking-tight">${escapeHtml(s.englishName)}</h4>
                                <div class="flex items-center gap-2 mt-0.5 overflow-hidden">
                                    <span class="px-2 py-0.5 rounded-lg bg-slate-100 text-[11px] text-slate-500 font-bold whitespace-nowrap uppercase tracking-wider">${escapeHtml(s.revelationType)}</span>
                                    <span class="px-2 py-0.5 rounded-lg bg-theme-50 text-[11px] text-theme-600 font-bold whitespace-nowrap border border-theme-200">${escapeHtml(s.numberOfAyahs)} ${t('ayahs')}</span>
                                </div>
                            </div>
                            <div class="text-right mr-3 md:mr-4 rtl:mr-0 rtl:ml-3 md:rtl:ml-4 flex-shrink-0">
                                <p class="font-amiri text-lg md:text-xl text-slate-800 leading-none group-hover:text-theme-600 transition-colors">${escapeHtml(s.name)}</p>
                            </div>
                         </button>
                         <div class="download-action-area flex items-center gap-2 md:gap-2.5 flex-shrink-0 relative z-10">
                            ${buttonHtml}
                            <div class="w-7 h-7 md:w-8 md:h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-all duration-500 ml-1 md:ml-1.5 rtl:ml-0 rtl:mr-1 md:rtl:mr-1.5">
                                ${ChevronRightIcon({className: `w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`})}
                            </div>
                         </div>
                    </div>
                `;
            }).join('');

            listContainer.querySelectorAll('.surah-row').forEach(row => {
                const surahId = row.dataset.surahId;
                const surah = state.surahs.find(s => s.number == surahId);

                row.querySelector('.play-area').addEventListener('click', () => {
                    playFullSurah(surah);
                    setState({ view: 'player' });
                });
                
                // Attach listeners to all download buttons (Download, Save to Device, Delete)
                row.querySelectorAll('.download-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const action = btn.dataset.action;
                        if (action === 'save-device') {
                            handleSaveToDevice(surah);
                        }
                    });
                });
            });
        };

        renderList();

        contentContainer.querySelector('#surah-search-input').addEventListener('input', (e) => {
            renderList(e.target.value);
        });

        contentContainer.querySelector('#back-to-reciters').addEventListener('click', () => {
            setState({ view: 'reciter-selection', selectedReciter: null });
        });
    };
    
    const formatTime = (seconds) => {
        if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    const renderPlayerView = () => {
        const { currentSurah, isPlaying, duration, currentTime, selectedReciter, isLoadingAudio } = state;
        if (!currentSurah || !selectedReciter) {
            setState({ view: 'surah-list' });
            return;
        }

        const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
        const lang = getCurrentLanguage();
        const isRtl = lang === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

        const progressFillStyle = isRtl
            ? `right: 0; width: ${progressPercent}%;`
            : `left: 0; width: ${progressPercent}%;`;

        const isFirstSurah = currentSurah.number === 1;
        const isLastSurah = currentSurah.number === 114;
        
        const playPauseIcon = isLoadingAudio 
            ? `<div class="w-10 h-10 border-4 border-white/40 border-t-white rounded-full animate-spin"></div>`
            : (isPlaying ? PauseIcon({className: 'w-12 h-12'}) : PlayIcon({className: 'w-12 h-12'}));
            
        const volumeIcon = state.isMuted ? SpeakerXMarkIcon({className: 'w-6 h-6'}) : SpeakerWaveIcon({className: 'w-6 h-6'});

        contentContainer.innerHTML = `
            <div class="min-h-[80vh] flex flex-col items-center justify-center p-4 md:p-8 relative overflow-hidden">

                <div class="w-full max-w-xl z-10 space-y-6 md:space-y-12">
                    <!-- Header Controls -->
                    <div class="flex items-center justify-between px-2">
                         <button type="button" id="back-to-surah-list" aria-label="Back to surah list" class="w-10 h-10 md:w-12 md:h-12 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-700 transition-all active:scale-90 group" title="${escapeHtml(t('backToSurahList'))}">
                            ${BackIcon({className: "w-4 h-4 md:w-5 md:h-5 group-hover:-translate-x-1 rtl:group-hover:translate-x-1 transition-transform"})}
                        </button>
                        <div class="text-center flex-grow px-4">
                            <span class="text-[11px] font-bold text-theme-600 uppercase tracking-wider block mb-0.5">${t('nowPlaying') || 'NOW PLAYING'}</span>
                            <h3 class="text-slate-900 font-bold text-xs md:text-sm tracking-tight truncate max-w-[150px] md:max-w-xs mx-auto">${escapeHtml(lang === 'ar' ? selectedReciter.name_ar : selectedReciter.name_en)}</h3>
                        </div>
                        <button type="button" id="mem-mode-toggle" aria-pressed="${state.isMemorizationMode}" aria-label="Memorization mode" class="w-10 h-10 md:w-12 md:h-12 flex items-center justify-center rounded-xl transition-all ${state.isMemorizationMode ? 'bg-theme-600 text-white shadow-sm border border-theme-600' : 'bg-white text-slate-500 hover:bg-slate-50 border border-slate-200'}" title="${escapeHtml(t('memorizationMode'))}">
                            <svg class="w-4 h-4 md:w-5 md:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
                        </button>
                    </div>

                    <!-- Visualizer/Art Area -->
                    <div class="text-center space-y-4 md:space-y-6">
                        <div class="relative inline-block">
                            <div class="w-36 h-36 md:w-60 md:h-60 rounded-xl bg-theme-700 flex items-center justify-center shadow-sm relative z-10 overflow-hidden group">
                                <span class="text-6xl md:text-[8rem] font-bold text-white/10 select-none tracking-tighter">${currentSurah.number}</span>
                                <div class="absolute inset-0 flex items-center justify-center">
                                    <div class="w-20 h-20 md:w-36 md:h-36 rounded-full border-2 border-white/20 flex items-center justify-center">
                                        <div class="w-12 h-12 md:w-24 md:h-24 rounded-full border border-white/20 flex items-center justify-center">
                                            <div class="w-1.5 h-1.5 md:w-2.5 md:h-2.5 bg-white rounded-full shadow-sm"></div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <!-- Decorative Rings -->
                            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[115%] md:w-[125%] h-[115%] md:h-[125%] border border-slate-200 rounded-full pointer-events-none"></div>
                            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[130%] md:w-[150%] h-[130%] md:h-[150%] border border-slate-200 rounded-full pointer-events-none opacity-50"></div>
                        </div>

                        <div class="space-y-1 md:space-y-2 px-6">
                            <h2 class="text-3xl md:text-5xl font-bold text-slate-900 font-display tracking-tight break-words transition-all duration-700 ${state.hideArabic ? 'blur-2xl opacity-10 scale-90' : 'opacity-100'}">${escapeHtml(currentSurah.englishName)}</h2>
                            <p class="font-amiri text-2xl md:text-3xl text-theme-600 leading-relaxed transition-all duration-700 ${state.hideArabic ? 'blur-2xl opacity-10 scale-90' : 'opacity-100'}">${escapeHtml(currentSurah.name)}</p>
                        </div>
                    </div>

                    <!-- Memorization Controls -->
                    ${state.isMemorizationMode ? `
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 p-5 bg-white rounded-xl border border-slate-200 shadow-sm mx-2">
                        <div class="space-y-1.5 text-left">
                            <label for="repeat-select" class="text-[11px] font-bold text-slate-500 uppercase tracking-wider ml-1">${t('autoRepeat')}</label>
                            <select id="repeat-select" class="w-full bg-white text-slate-800 rounded-xl px-3 py-2 text-[11px] border border-slate-200 focus:ring-2 focus:ring-theme-500 outline-none appearance-none cursor-pointer">
                                ${[1, 2, 3, 5, 10].map(n => `<option value="${n}" ${state.repeatCount == n ? 'selected' : ''} class="bg-white">${n}x</option>`).join('')}
                            </select>
                        </div>
                        <div class="space-y-1.5 text-left">
                            <label for="delay-select" class="text-[11px] font-bold text-slate-500 uppercase tracking-wider ml-1">${t('verseDelay')}</label>
                            <select id="delay-select" class="w-full bg-white text-slate-800 rounded-xl px-3 py-2 text-[11px] border border-slate-200 focus:ring-2 focus:ring-theme-500 outline-none appearance-none cursor-pointer">
                                ${[0, 1, 2, 3, 5].map(n => `<option value="${n}" ${state.verseDelay == n ? 'selected' : ''} class="bg-white">${n}s</option>`).join('')}
                            </select>
                        </div>
                        <button type="button" id="hide-arabic-btn" aria-pressed="${state.hideArabic}" class="flex flex-col items-center justify-center gap-1 p-2 rounded-xl transition-all active:scale-95 ${state.hideArabic ? 'bg-theme-600 text-white shadow-sm' : 'bg-white text-slate-500 hover:bg-slate-50 border border-slate-200'}">
                            <span class="text-[11px] font-bold uppercase tracking-widest">${t('hideArabic')}</span>
                        </button>
                        <button type="button" id="hide-trans-btn" aria-pressed="${state.hideTranslation}" class="flex flex-col items-center justify-center gap-1 p-2 rounded-xl transition-all active:scale-95 ${state.hideTranslation ? 'bg-theme-600 text-white shadow-sm' : 'bg-white text-slate-500 hover:bg-slate-50 border border-slate-200'}">
                            <span class="text-[11px] font-bold uppercase tracking-widest">${t('hideTranslation')}</span>
                        </button>
                    </div>
                    ` : ''}
                    
                    <!-- Main Player Controls -->
                    <div class="space-y-8 md:space-y-12 bg-white rounded-xl p-5 sm:p-8 md:p-14 border border-slate-200 shadow-sm mx-2 relative overflow-hidden">
                        <div class="absolute top-0 left-0 w-full h-1 bg-theme-500/20"></div>
                        
                        <!-- Progress Bar -->
                        <div class="space-y-4 md:space-y-6">
                            <div class="relative h-2 rounded-full bg-slate-200 group cursor-pointer" id="progress-container">
                                <div id="progress-fill" class="absolute h-full rounded-full bg-theme-600" style="${progressFillStyle}"></div>
                                <input type="range" id="progress-bar" aria-label="Seek" class="absolute w-full h-10 -top-4 appearance-none bg-transparent cursor-pointer z-10 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:bg-theme-600 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-theme-600 transition-all active:[&::-webkit-slider-thumb]:scale-125" min="0" max="${duration || 100}" value="${currentTime}" step="0.1" />
                            </div>
                            <div class="flex justify-between text-[11px] md:text-sm font-bold font-mono text-slate-500 uppercase tracking-wider">
                                <span id="player-current-time">${formatTime(currentTime)}</span>
                                <span id="player-duration">${formatTime(duration)}</span>
                            </div>
                        </div>
                        
                        <div class="flex flex-col gap-8 md:gap-12">
                            <!-- Playback Buttons -->
                            <div class="flex items-center justify-center gap-1 sm:gap-4 md:gap-12">
                                <button type="button" id="player-prev-surah-btn" aria-label="Previous surah" ${isFirstSurah ? 'disabled' : ''} class="w-11 h-11 sm:w-12 sm:h-12 md:w-16 md:h-16 flex items-center justify-center text-slate-400 hover:text-slate-900 disabled:opacity-30 transition-all transform active:scale-90" title="${escapeHtml(t('prevSurah'))}">${SkipBackwardIcon({className: 'w-7 h-7 md:w-10 md:h-10'})}</button>
                                <button type="button" id="player-skip-back-btn" aria-label="Back 10 seconds" class="w-11 h-11 sm:w-12 sm:h-12 md:w-16 md:h-16 flex items-center justify-center text-slate-500 hover:text-slate-900 transition-all transform active:scale-90" title="-10s">${Backward10Icon({className: 'w-7 h-7 md:w-10 md:h-10'})}</button>
                                
                                <button type="button" id="player-play-pause-btn" aria-label="${isPlaying ? 'Pause' : 'Play'}" class="w-20 h-20 md:w-32 md:h-32 shrink-0 bg-theme-600 text-white rounded-full flex items-center justify-center shadow-sm hover:bg-theme-700 active:scale-90 transition-all group relative">
                                    <div class="group-hover:scale-110 transition-transform relative z-10">${playPauseIcon}</div>
                                </button>
    
                                <button type="button" id="player-skip-forward-btn" aria-label="Forward 10 seconds" class="w-11 h-11 sm:w-12 sm:h-12 md:w-16 md:h-16 flex items-center justify-center text-slate-500 hover:text-slate-900 transition-all transform active:scale-90" title="+10s">${Forward10Icon({className: 'w-7 h-7 md:w-10 md:h-10'})}</button>
                                <button type="button" id="player-next-surah-btn" aria-label="Next surah" ${isLastSurah ? 'disabled' : ''} class="w-11 h-11 sm:w-12 sm:h-12 md:w-16 md:h-16 flex items-center justify-center text-slate-400 hover:text-slate-900 disabled:opacity-30 transition-all transform active:scale-90" title="${escapeHtml(t('nextSurah'))}">${SkipForwardIcon({className: 'w-7 h-7 md:w-10 md:h-10'})}</button>
                            </div>

                            <!-- Volume Control -->
                            <div class="flex items-center justify-center gap-6 max-w-sm mx-auto w-full px-4">
                                <button type="button" id="player-mute-btn" aria-label="Mute" class="w-10 h-10 md:w-12 md:h-12 shrink-0 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-900 transition-all active:scale-90">
                                    ${volumeIcon}
                                </button>
                                <div class="flex-grow min-w-0 flex items-center bg-white rounded-full px-4 h-10 border border-slate-200 relative group">
                                    <input type="range" id="volume-slider" aria-label="Volume" class="w-full h-1.5 appearance-none bg-slate-200 rounded-full cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:bg-theme-600 [&::-webkit-slider-thumb]:rounded-full transition-all" min="0" max="1" step="0.01" value="${state.volume}" />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        attachPlayerListeners();
    };

    const handleMuteToggle = () => {
        const newMutedState = !state.isMuted;
        audio.muted = newMutedState;
        setState({ isMuted: newMutedState });
    };

    const attachPlayerListeners = () => {
        const backBtn = contentContainer.querySelector('#back-to-surah-list');
        if (backBtn) backBtn.addEventListener('click', () => {
            setState({ view: 'surah-list' });
        });

        const playPauseBtn = contentContainer.querySelector('#player-play-pause-btn');
        if (playPauseBtn) playPauseBtn.addEventListener('click', () => {
            if (!audio.src || audio.src === window.location.href) return;
            if (state.isPlaying) {
                audio.pause();
            } else {
                const playPromise = audio.play();
                if (playPromise !== undefined) {
                    playPromise.catch(e => {
                        if (e.name !== 'AbortError') {
                          console.warn("Audio play blocked/failed:", e.message);
                          window.showToast?.(t('pageLoadError'), 'error');
                        }
                    });
                }
            }
        });

        const prevBtn = contentContainer.querySelector('#player-prev-surah-btn');
        if (prevBtn) prevBtn.addEventListener('click', () => playAdjacentSurah('prev'));

        const nextBtn = contentContainer.querySelector('#player-next-surah-btn');
        if (nextBtn) nextBtn.addEventListener('click', () => playAdjacentSurah('next'));

        const skipBackBtn = contentContainer.querySelector('#player-skip-back-btn');
        if (skipBackBtn) skipBackBtn.addEventListener('click', () => {
            audio.currentTime = Math.max(0, audio.currentTime - 10);
            updateProgressUI();
        });

        const skipForwardBtn = contentContainer.querySelector('#player-skip-forward-btn');
        if (skipForwardBtn) skipForwardBtn.addEventListener('click', () => {
            if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, audio.currentTime + 10);
            updateProgressUI();
        });
        
        const progressBar = contentContainer.querySelector('#progress-bar');
        
        const handleSeek = (e) => {
             if (!audio.duration || isNaN(audio.duration)) return;
             const seekTime = parseFloat(e.target.value);
             
             // Update UI immediately while scrubbing
             const currentTimeEl = document.getElementById('player-current-time');
             const progressFill = document.getElementById('progress-fill');
             if (currentTimeEl) currentTimeEl.textContent = formatTime(seekTime);
             if (progressFill) {
                const percent = (seekTime / audio.duration) * 100;
                progressFill.style.width = `${percent}%`;
             }

             if (!isScrubbing) {
                audio.currentTime = seekTime;
             }
        };

        const handleSeekEnd = (e) => {
            if (!audio.duration || isNaN(audio.duration)) return;
            const seekTime = parseFloat(e.target.value);
            audio.currentTime = seekTime;
            isScrubbing = false;
            updateProgressUI();
        };

        if (progressBar) {
            progressBar.addEventListener('input', handleSeek);
            progressBar.addEventListener('change', handleSeekEnd);
            progressBar.addEventListener('mousedown', () => { isScrubbing = true; });
            progressBar.addEventListener('mouseup', () => { /* handled by change */ });
            progressBar.addEventListener('touchstart', () => { isScrubbing = true; });
            progressBar.addEventListener('touchend', () => { /* handled by change */ });
        }

        const muteBtn = contentContainer.querySelector('#player-mute-btn');
        if (muteBtn) muteBtn.addEventListener('click', () => {
            handleMuteToggle();
        });

        const volumeSlider = contentContainer.querySelector('#volume-slider');
        if (volumeSlider) {
            volumeSlider.addEventListener('input', (e) => {
                const vol = parseFloat(e.target.value);
                audio.volume = vol;
                state.volume = vol;
                state.isMuted = vol === 0;
                localStorage.setItem('quranPlayerVolume', vol.toString());
                // Update icon without full re-render for performance
                const muteBtn = contentContainer.querySelector('#player-mute-btn');
                if (muteBtn) {
                    muteBtn.innerHTML = state.isMuted ? SpeakerXMarkIcon({className: 'w-6 h-6'}) : SpeakerWaveIcon({className: 'w-6 h-6'});
                }
            });
        }

        // Memorization Mode Listeners
        const memToggle = contentContainer.querySelector('#mem-mode-toggle');
        if (memToggle) memToggle.onclick = () => {
            setState({ isMemorizationMode: !state.isMemorizationMode });
        };

        if (state.isMemorizationMode) {
            contentContainer.querySelector('#repeat-select').onchange = (e) => {
                setState({ repeatCount: parseInt(e.target.value), currentRepeat: 0 });
            };
            contentContainer.querySelector('#delay-select').onchange = (e) => {
                setState({ verseDelay: parseInt(e.target.value) });
            };
            contentContainer.querySelector('#hide-arabic-btn').onclick = () => {
                setState({ hideArabic: !state.hideArabic });
            };
            contentContainer.querySelector('#hide-trans-btn').onclick = () => {
                setState({ hideTranslation: !state.hideTranslation });
            };
        }
    };

    const updateProgressUI = () => {
        if (state.view !== 'player' || isScrubbing) return;

        state.currentTime = audio.currentTime;
        state.duration = audio.duration;
        const progressPercent = state.duration > 0 ? Math.min(100, Math.max(0, (state.currentTime / state.duration) * 100)) : 0;

        const progressBar = document.getElementById('progress-bar');
        const currentTimeEl = document.getElementById('player-current-time');
        const durationEl = document.getElementById('player-duration');
        const progressFill = document.getElementById('progress-fill');
        
        if (progressBar) {
            progressBar.max = state.duration || 100;
            progressBar.value = state.currentTime;
        }
        if (currentTimeEl) currentTimeEl.textContent = formatTime(state.currentTime);
        if (durationEl) durationEl.textContent = formatTime(state.duration);
        if (progressFill) {
            const lang = getCurrentLanguage();
            if (lang === 'ar') {
                progressFill.style.left = 'auto';
                progressFill.style.right = '0';
            } else {
                progressFill.style.right = 'auto';
                progressFill.style.left = '0';
            }
            progressFill.style.width = `${progressPercent}%`;
        }
    };

    const playFullSurah = (surah, startTime = 0) => {
        if (!surah || !state.selectedReciter || !state.selectedReciter.url) return;
        const audioUrl = `${state.selectedReciter.url}${String(surah.number).padStart(3, '0')}.mp3`;
        
        if (audio.src === audioUrl && !audio.error) {
            if (startTime > 0) audio.currentTime = startTime;
            audio.play().catch(e => {
               if (e.name !== 'AbortError') console.error("Audio play error:", e);
            });
            return;
        }

        state.currentSurah = surah;
        state.currentTime = startTime;
        state.duration = 0;
        
        audio.pause();
        audio.src = audioUrl;
        if (startTime > 0) {
            audio.addEventListener('loadedmetadata', function onLoaded() {
                audio.currentTime = startTime;
                audio.removeEventListener('loadedmetadata', onLoaded);
            });
        }
        audio.load(); // Explicitly call load() after setting src
        audio.volume = state.volume;
        audio.muted = state.isMuted;
        
        setState({ isLoadingAudio: true, isPlaying: false });

        const playPromise = audio.play();
        if (playPromise !== undefined) {
            playPromise.then(_ => {
              // Playback started successfully
            }).catch(e => {
                if (e.name !== 'AbortError') {
                    console.warn("Audio play start error:", e.message); 
                    setState({ isPlaying: false, isLoadingAudio: false });
                }
            });
        }
    };

    const playAdjacentSurah = (direction) => {
        if (!state.currentSurah) return;
        const surahsList = state.surahs;
        const currentIndex = surahsList.findIndex(s => s.number === state.currentSurah.number);
        
        if (currentIndex === -1) return;
        let nextIndex;
        if (direction === 'next') {
            if (currentIndex === surahsList.length - 1) return;
            nextIndex = currentIndex + 1;
        } else {
            if (currentIndex === 0) return;
            nextIndex = currentIndex - 1;
        }
        
        const nextSurah = surahsList[nextIndex];
        if (nextSurah) {
            playFullSurah(nextSurah);
        }
    };
    
    // Download Handlers
    const handleSaveToDevice = async (surah) => {
        try {
            window.showToast?.(t('downloadStarting', { surahName: surah.englishName }), 'success');
            
            const audioUrl = `${state.selectedReciter.url}${String(surah.number).padStart(3, '0')}.mp3`;
            const fileName = `${surah.englishName}_${state.selectedReciter.name_en}.mp3`;
            
            const response = await fetch(audioUrl);
            if (!response.ok) throw new Error('Network response was not ok');
            
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
            
            window.showToast?.(t('downloadSuccess', { surahName: surah.englishName }), 'success');
        } catch (e) {
            console.error("Save to device failed:", e);
            window.showToast?.(t('downloadError', { surahName: surah.englishName }), 'error');
        }
    };

    // --- Audio Event Listeners ---
    const onPlay = () => setState({ isPlaying: true, isLoadingAudio: false });
    const onPause = () => setState({ isPlaying: false, isLoadingAudio: false });
    const onEnded = async () => {
        if (state.isMemorizationMode && state.currentRepeat < state.repeatCount - 1) {
            setState({ currentRepeat: state.currentRepeat + 1 });
            audio.currentTime = 0;
            if (state.verseDelay > 0) {
                await new Promise(resolve => setTimeout(resolve, state.verseDelay * 1000));
            }
            audio.play().catch(() => {});
        } else {
            setState({ currentRepeat: 0 });
            if (state.verseDelay > 0) {
                await new Promise(resolve => setTimeout(resolve, state.verseDelay * 1000));
            }
            playAdjacentSurah('next');
        }
    };
    const onLoadedMetadata = () => updateProgressUI();
    const onTimeUpdate = () => {
        updateProgressUI();
        if (!isScrubbing && state.currentSurah && state.selectedReciter) {
            localStorage.setItem('quran_listener_last_played', JSON.stringify({
                reciterId: state.selectedReciter.id,
                surahNumber: state.currentSurah.number,
                currentTime: audio.currentTime,
                timestamp: new Date().getTime()
            }));
        }
    };
    const onWaiting = () => setState({ isLoadingAudio: true });
    const onPlaying = () => setState({ isLoadingAudio: false });
    
    const onError = (e) => {
        // Only report error if we actually have a source and it wasn't just cleared during cleanup
        if (audio.src && audio.src !== "" && !audio.src.endsWith(window.location.pathname) && audio.src !== window.location.href) {
            const error = audio.error;
            let msg = t('pageLoadError');
            if (error) {
                console.error("Audio internal error:", {
                    code: error.code,
                    message: error.message,
                    src: audio.src
                });
                if (error.code === 4) msg = "Format not supported or server error";
            }
            setState({ 
                isPlaying: false, 
                isLoadingAudio: false, 
                error: msg
            });
        }
    };
    
    const attachAudioListeners = () => {
        audio.addEventListener('play', onPlay);
        audio.addEventListener('pause', onPause);
        audio.addEventListener('ended', onEnded);
        audio.addEventListener('loadedmetadata', onLoadedMetadata);
        audio.addEventListener('timeupdate', onTimeUpdate);
        audio.addEventListener('waiting', onWaiting);
        audio.addEventListener('playing', onPlaying);
        audio.addEventListener('error', onError);
    };
    
    const detachAudioListeners = () => {
        audio.removeEventListener('play', onPlay);
        audio.removeEventListener('pause', onPause);
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('loadedmetadata', onLoadedMetadata);
        audio.removeEventListener('timeupdate', onTimeUpdate);
        audio.removeEventListener('waiting', onWaiting);
        audio.removeEventListener('playing', onPlaying);
        audio.removeEventListener('error', onError);
    };

    const handleGlobalMouseUp = () => {
        if (isScrubbing) isScrubbing = false;
    };

    const init = async () => {
        await fetchSurahList();
        render();
    };
    
    init();
    attachAudioListeners();
    document.addEventListener('mouseup', handleGlobalMouseUp);

    return () => {
        detachAudioListeners();
        audio.pause();
        audio.src = ''; // Clear source to stop buffering
        try { audio.load(); } catch(e) {} // Force state reset
        document.removeEventListener('mouseup', handleGlobalMouseUp);
    };
};
