
import { t, getCurrentLanguage } from '../i18n.js';
import { RefreshIcon, BeadsIcon, ArrowLeftIcon, ArrowRightIcon, PlusIcon, TrashIcon, SettingsIcon, XMarkIcon } from './Icons.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const storedInt = (key, fallback) => { const v = parseInt(localStorage.getItem(key), 10); return Number.isFinite(v) && v >= 0 ? v : fallback; };
const storedPhrases = () => { try { const v = JSON.parse(localStorage.getItem('tasbihCustomPhrases') || '[]'); return Array.isArray(v) ? v.filter(p => p && typeof p.ar === 'string') : []; } catch (e) { return []; } };

const PREDEFINED_TASBIH = [
    { ar: "سُبْحَانَ ٱللَّٰهِ", en: "SubhanAllah", translation: "Glory be to Allah", id: "Maha Suci Allah", tr: "Allah'ı tüm eksikliklerden tenzih ederim" },
    { ar: "ٱلْحَمْدُ لِلَّٰهِ", en: "Alhamdulillah", translation: "All praise is due to Allah", id: "Segala puji bagi Allah", tr: "Hamd Allah'adır" },
    { ar: "ٱللَّٰهُ أَكْبَرُ", en: "Allahu Akbar", translation: "Allah is the Greatest", id: "Allah Maha Besar", tr: "Allah en büyüktür" },
    { ar: "لَا إِلَٰهَ إِلَّا ٱللَّٰهُ", en: "La ilaha illa Allah", translation: "There is no god but Allah", id: "Tidak ada Tuhan selain Allah", tr: "Allah'tan başka ilah yoktur" },
    { ar: "أَسْتَغْفِرُ ٱللَّٰهَ", en: "Astaghfirullah", translation: "I seek forgiveness from Allah", id: "Aku memohon ampun kepada Allah", tr: "Allah'tan bağışlanma dilerim" },
    { ar: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِٱللَّٰهِ", en: "La hawla wa la quwwata illa billah", translation: "There is no power and no strength except with Allah", id: "Tidak ada daya dan upaya kecuali dengan kekuatan Allah", tr: "Güç ve kuvvet ancak Allah'ındır" },
];

export const renderTasbih = (container, props = {}) => {
    const isRtl = getCurrentLanguage() === 'ar';
    const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;
    
    let state = {
        count: storedInt('tasbihCount', 0),
        target: storedInt('tasbihTarget', 33),
        selectedPhraseIndex: storedInt('tasbihPhraseIndex', 0),
        customPhrases: storedPhrases(),
        hapticEnabled: localStorage.getItem('tasbihHaptic') !== 'false',
        totalCount: storedInt('tasbihTotalCount', 0),
        sessions: storedInt('tasbihSessions', 0),
        autoAdvance: localStorage.getItem('tasbihAutoAdvance') === 'true',
        showSettings: false,
        showAddPhrase: false,
        showPhraseDropdown: false
    };

    const saveState = () => {
        localStorage.setItem('tasbihCount', state.count);
        localStorage.setItem('tasbihTarget', state.target);
        localStorage.setItem('tasbihPhraseIndex', state.selectedPhraseIndex);
        localStorage.setItem('tasbihCustomPhrases', JSON.stringify(state.customPhrases));
        localStorage.setItem('tasbihHaptic', state.hapticEnabled);
        localStorage.setItem('tasbihTotalCount', state.totalCount);
        localStorage.setItem('tasbihSessions', state.sessions);
        localStorage.setItem('tasbihAutoAdvance', state.autoAdvance);
    };

    const getAllPhrases = () => [...PREDEFINED_TASBIH, ...state.customPhrases];

    const render = () => {
        const lang = getCurrentLanguage();
        const allPhrases = getAllPhrases();
        const phrase = allPhrases[state.selectedPhraseIndex] || allPhrases[0];
        const progress = state.target > 0 ? Math.min(state.count / state.target, 1) : 0;
        const isUnlimited = state.target === 0;
        
        container.innerHTML = `
            <div class="flex flex-col h-full w-full">
                <!-- Header -->
                <div class="flex items-center justify-between p-4 md:p-6 pb-2">
                    <div class="flex items-center gap-3">
                        <button type="button" id="tasbih-back-btn" aria-label="Back" class="w-9 h-9 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-theme-600 hover:bg-theme-50 transition-all">
                            ${BackIcon({className: "w-5 h-5"})}
                        </button>
                        <div>
                            <h2 class="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight leading-tight">${t('tasbih')}</h2>
                            <p class="text-sm text-slate-500">${t('dailyDhikr')}</p>
                        </div>
                    </div>
                    <div class="flex items-center gap-2">
                        <button type="button" id="tasbih-settings-btn" aria-label="Settings" class="w-9 h-9 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-theme-600 hover:bg-theme-50 transition-all">
                            ${SettingsIcon({className: "w-4 h-4"})}
                        </button>
                        <button type="button" id="reset-btn" aria-label="Reset" class="w-9 h-9 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 transition-all">
                            ${RefreshIcon({className: "w-4 h-4"})}
                        </button>
                    </div>
                </div>

                <!-- Main Counter Area -->
                <div class="flex-grow flex flex-col items-center justify-center p-4 md:p-8 relative">
                    <!-- Phrase Selection -->
                    <div class="w-full max-w-sm mb-6 relative z-10">
                        <div class="flex items-center gap-2">
                            <button type="button" id="prev-phrase-btn" aria-label="Previous phrase" class="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-slate-200/50 text-slate-400 hover:text-theme-600 hover:border-theme-500/30 transition-all active:scale-90">
                                ${ArrowLeftIcon({className: "w-4 h-4"})}
                            </button>
                            
                            <button type="button" id="phrase-select-btn" aria-expanded="${state.showPhraseDropdown}" class="flex-1 p-4 md:p-5 bg-white rounded-2xl border border-slate-200/50 flex items-center justify-between group hover:border-theme-500/30 transition-all duration-300 min-w-0">
                                <div class="text-left min-w-0 flex-grow pr-2">
                                    <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-2">${t('currentPhrase')}</p>
                                    <h3 class="font-amiri text-xl md:text-2xl text-slate-800 truncate leading-[1.4]">${escapeHtml(phrase.ar)}</h3>
                                    <p class="text-[11px] text-slate-500 truncate mt-0.5">${escapeHtml(phrase.en || phrase.translation || '')}</p>
                                </div>
                                <div class="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:text-theme-600 transition-colors ml-2 flex-shrink-0">
                                    ${ArrowRightIcon({className: `w-3 h-3 transition-transform duration-300 ${state.showPhraseDropdown ? 'rotate-90' : 'rotate-0'}`})}
                                </div>
                            </button>

                            <button type="button" id="next-phrase-btn" aria-label="Next phrase" class="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-slate-200/50 text-slate-400 hover:text-theme-600 hover:border-theme-500/30 transition-all active:scale-90">
                                ${ArrowRightIcon({className: "w-4 h-4"})}
                            </button>
                        </div>

                        <!-- Phrase Dropdown -->
                        <div id="phrase-dropdown" class="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl border border-slate-200 shadow-md z-50 ${state.showPhraseDropdown ? 'block' : 'hidden'} max-h-[280px] overflow-y-auto custom-scrollbar">
                            <div class="p-1.5 space-y-1">
                                ${allPhrases.map((p, i) => `
                                    <button type="button" data-index="${i}" class="phrase-option w-full p-2.5 rounded-xl text-left transition-all ${state.selectedPhraseIndex === i ? 'bg-theme-500/10 border border-theme-500/20' : 'hover:bg-slate-50'}">
                                        <p class="font-amiri text-base text-slate-800 leading-tight break-words">${escapeHtml(p.ar)}</p>
                                        <p class="text-[11px] text-slate-500 mt-0.5 break-words">${escapeHtml(p.en || p.translation || '')}</p>
                                    </button>
                                `).join('')}
                                <button type="button" id="add-custom-phrase-btn" class="w-full p-2.5 rounded-xl text-left border border-dashed border-slate-300 hover:border-theme-500/50 hover:bg-theme-50/50 transition-all group">
                                    <div class="flex items-center gap-2 text-theme-600">
                                        ${PlusIcon({className: "w-3.5 h-3.5"})}
                                        <span class="text-[11px] font-bold uppercase tracking-wider">${t('addCustomPhrase')}</span>
                                    </div>
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- Counter Circle -->
                    <div id="tasbih-tap-area" role="button" tabindex="0" aria-label="Count" class="relative w-64 h-64 md:w-72 md:h-72 max-w-[85vw] max-h-[85vw] flex items-center justify-center cursor-pointer group active:scale-[0.98] transition-transform duration-150">
                        <!-- Progress Ring -->
                        <svg viewBox="0 0 100 100" class="absolute inset-0 w-full h-full -rotate-90">
                            <circle cx="50" cy="50" r="45" class="stroke-slate-100 fill-none" stroke-width="6"></circle>
                            <circle id="tasbih-progress-ring" cx="50" cy="50" r="45" class="stroke-theme-500 fill-none transition-all duration-500" stroke-width="6" stroke-dasharray="282.7" stroke-dashoffset="${282.7 * (1 - progress)}" stroke-linecap="round" style="opacity: ${state.count === 0 || isUnlimited ? 0 : 1}"></circle>
                        </svg>

                        <!-- Inner Circle -->
                        <div class="w-[88%] h-[88%] rounded-full bg-white border border-slate-200/50 shadow-inner flex flex-col items-center justify-center relative overflow-hidden group-hover:border-theme-500/30 transition-colors">
                            <div class="absolute inset-0 bg-theme-500/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <span class="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">${t('count')}</span>
                            <span id="tasbih-count" class="text-7xl md:text-8xl font-display font-bold text-slate-800 tabular-nums tracking-tighter transition-all duration-200">${state.count}</span>
                            <div class="mt-2 flex flex-col items-center">
                                <span class="text-[11px] font-bold text-theme-600">${isUnlimited ? '∞' : Math.floor(progress * 100) + '%'}</span>
                                <span class="text-[11px] text-slate-400 font-medium uppercase tracking-wider">${t('target')}: ${isUnlimited ? t('unlimited') : state.target}</span>
                            </div>
                        </div>

                        <!-- Tap Ripple Effect Container -->
                        <div id="ripple-container" class="absolute inset-0 pointer-events-none overflow-hidden rounded-full"></div>
                    </div>

                    <p class="mt-4 text-xs font-semibold text-theme-600">${t('tapToCount')}</p>
                    <!-- Total Stats -->
                    <div class="mt-10 flex items-center gap-8">
                        <div class="text-center">
                            <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">${t('total')}</p>
                            <p class="text-lg font-bold text-slate-700">${state.totalCount.toLocaleString()}</p>
                        </div>
                        <div class="w-px h-8 bg-slate-200"></div>
                        <div class="text-center">
                            <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1">${t('sessions')}</p>
                            <p class="text-lg font-bold text-slate-700">${state.sessions.toLocaleString()}</p>
                        </div>
                    </div>
                </div>

                <!-- Settings Overlay -->
                <div id="tasbih-settings-overlay" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] flex items-end sm:items-center justify-center p-4 ${state.showSettings ? 'flex' : 'hidden'}">
                    <div class="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden max-h-[90vh] overflow-y-auto">
                        <div class="p-6">
                            <div class="flex items-center justify-between mb-6">
                                <h3 class="text-xl font-bold text-slate-800">${t('tasbihSettings')}</h3>
                                <button type="button" id="close-settings-btn" aria-label="Close" class="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100 transition-colors">
                                    ${XMarkIcon({className: "w-5 h-5"})}
                                </button>
                            </div>

                            <div class="space-y-6">
                                <!-- Target Selection -->
                                <div>
                                    <label for="custom-target-input" class="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-3">${t('targetCount')}</label>
                                    <div class="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-3">
                                        ${[33, 99, 100, 1000, 0].map(val => `
                                            <button type="button" data-target="${val}" aria-pressed="${state.target === val}" class="target-option py-2 rounded-xl border transition-all font-bold text-xs ${state.target === val ? 'bg-theme-500 border-theme-500 text-white shadow-sm' : 'border-slate-200 text-slate-600 hover:border-theme-500/50'}">
                                                ${val === 0 ? t('unlimited') : val}
                                            </button>
                                        `).join('')}
                                    </div>
                                    <div class="relative">
                                        <input id="custom-target-input" type="number" min="1" aria-label="Custom target" value="${state.target}" class="w-full p-3 pl-10 bg-white rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-theme-500/50 text-sm font-bold" placeholder="${t('enterCustomTarget')}">
                                        <div class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                                            ${BeadsIcon({className: "w-4 h-4"})}
                                        </div>
                                    </div>
                                </div>

                                <!-- Haptic Feedback -->
                                <div class="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200/50">
                                    <div class="flex items-center gap-3">
                                        <div class="w-10 h-10 rounded-xl bg-theme-500/10 flex items-center justify-center text-theme-600">
                                            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>
                                        </div>
                                        <div>
                                            <p class="text-sm font-bold text-slate-800">${t('hapticFeedback')}</p>
                                            <p class="text-[11px] text-slate-500">${t('vibrateOnTap')}</p>
                                        </div>
                                    </div>
                                    <button type="button" id="haptic-toggle" role="switch" aria-checked="${state.hapticEnabled}" aria-label="Haptic feedback" class="w-12 h-6 rounded-full relative transition-colors ${state.hapticEnabled ? 'bg-theme-500' : 'bg-slate-300'}">
                                        <span class="absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${state.hapticEnabled ? 'translate-x-6' : ''}"></span>
                                    </button>
                                </div>

                                <!-- Auto Advance -->
                                <div class="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200/50">
                                    <div class="flex items-center gap-3">
                                        <div class="w-10 h-10 rounded-xl bg-theme-500/10 flex items-center justify-center text-theme-600">
                                            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                                        </div>
                                        <div>
                                            <p class="text-sm font-bold text-slate-800">${t('autoAdvance')}</p>
                                            <p class="text-[11px] text-slate-500">${t('autoAdvanceDesc')}</p>
                                        </div>
                                    </div>
                                    <button type="button" id="auto-advance-toggle" role="switch" aria-checked="${state.autoAdvance}" aria-label="Auto advance" class="w-12 h-6 rounded-full relative transition-colors ${state.autoAdvance ? 'bg-theme-500' : 'bg-slate-300'}">
                                        <span class="absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${state.autoAdvance ? 'translate-x-6' : ''}"></span>
                                    </button>
                                </div>

                                <!-- Custom Phrases Management -->
                                <div>
                                    <div class="flex items-center justify-between mb-3">
                                        <span class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">${t('customPhrases')}</span>
                                        <button type="button" id="add-phrase-inline-btn" class="px-3 py-1 bg-theme-500/10 text-theme-600 rounded-lg text-[11px] font-bold uppercase tracking-wider hover:bg-theme-500 hover:text-white transition-all active:scale-95 border border-theme-500/20">${t('add')}</button>
                                    </div>
                                    <div class="space-y-2 max-h-[150px] overflow-y-auto custom-scrollbar pr-1">
                                        ${state.customPhrases.length === 0 ? `
                                            <p class="text-xs text-slate-400 italic text-center py-4">${t('noCustomPhrases')}</p>
                                        ` : state.customPhrases.map((p, i) => `
                                            <div class="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200/50 group">
                                                <div class="min-w-0">
                                                    <p class="font-amiri text-sm text-slate-800 truncate">${escapeHtml(p.ar)}</p>
                                                    <p class="text-[11px] text-slate-500 truncate">${escapeHtml(p.en || '')}</p>
                                                </div>
                                                <button type="button" aria-label="Delete phrase" data-delete-phrase="${i}" class="p-1.5 shrink-0 text-slate-400 hover:text-red-500 transition-colors">
                                                    ${TrashIcon({className: "w-4 h-4"})}
                                                </button>
                                            </div>
                                        `).join('')}
                                    </div>
                                </div>
                            </div>

                            <button type="button" id="settings-done-btn" class="w-full mt-8 py-3 bg-theme-600 hover:bg-theme-700 text-white font-bold rounded-2xl shadow-sm transition-all active:scale-95">
                                ${t('done')}
                            </button>
                        </div>
                    </div>
                </div>

                <!-- Add Phrase Overlay -->
                <div id="add-phrase-overlay" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[70] flex items-end sm:items-center justify-center p-4 ${state.showAddPhrase ? 'flex' : 'hidden'}">
                    <div class="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden max-h-[90vh] overflow-y-auto">
                        <div class="p-6">
                            <h3 class="text-xl font-bold text-slate-800 mb-6">${t('addCustomPhrase')}</h3>
                            <div class="space-y-4">
                                <div>
                                    <label for="new-phrase-arabic" class="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">${t('arabicText')}</label>
                                    <textarea id="new-phrase-arabic" class="w-full p-4 bg-white rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-theme-500/50 font-amiri text-xl text-right text-slate-900 placeholder:text-slate-500" rows="2" placeholder="سبحان الله"></textarea>
                                </div>
                                <div>
                                    <label for="new-phrase-translation" class="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">${t('translation')}</label>
                                    <input id="new-phrase-translation" type="text" class="w-full p-4 bg-white rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-theme-500/50 text-sm text-slate-900 placeholder:text-slate-500" placeholder="Glory be to Allah">
                                </div>
                            </div>
                            <div class="flex gap-3 mt-8">
                                <button type="button" id="cancel-add-phrase-btn" class="flex-1 py-3 bg-slate-100 text-slate-600 font-bold rounded-2xl hover:bg-slate-200 transition-all">
                                    ${t('cancel')}
                                </button>
                                <button type="button" id="save-phrase-btn" class="flex-1 py-3 bg-theme-600 hover:bg-theme-700 text-white font-bold rounded-2xl shadow-sm transition-all">
                                    ${t('save')}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Event Listeners
        container.querySelector('#tasbih-back-btn')?.addEventListener('click', () => props.onBack?.());
        
        const tapArea = container.querySelector('#tasbih-tap-area');
        const countEl = container.querySelector('#tasbih-count');
        const progressRing = container.querySelector('#tasbih-progress-ring');
        
        tapArea?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapArea.click(); }
        });
        tapArea?.addEventListener('click', (e) => {
            state.count++;
            state.totalCount++;
            
            // Ripple effect
            const rippleContainer = container.querySelector('#ripple-container');
            const ripple = document.createElement('div');
            ripple.className = 'absolute rounded-full bg-theme-500/20 animate-ripple pointer-events-none';
            const rect = tapArea.getBoundingClientRect();
            const size = Math.max(rect.width, rect.height);
            ripple.style.width = ripple.style.height = `${size}px`;
            ripple.style.left = `${e.clientX - rect.left - size/2}px`;
            ripple.style.top = `${e.clientY - rect.top - size/2}px`;
            rippleContainer.appendChild(ripple);
            setTimeout(() => ripple.remove(), 600);

            // Update UI selectively instead of full render
            if (countEl) countEl.textContent = state.count;
            if (progressRing && state.target > 0) {
                const progress = Math.min(state.count / state.target, 1);
                progressRing.style.strokeDashoffset = 282.7 * (1 - progress);
                progressRing.style.opacity = state.count === 0 ? 0 : 1;
            }

            if (state.target > 0 && state.count >= state.target) {
                state.sessions++;
                state.count = 0;
                if (state.autoAdvance) {
                    state.selectedPhraseIndex = (state.selectedPhraseIndex + 1) % getAllPhrases().length;
                    render(); // Need full render for phrase change
                } else {
                    // Update UI for reset
                    if (countEl) countEl.textContent = state.count;
                    if (progressRing) progressRing.style.strokeDashoffset = 282.7;
                }
                if (state.hapticEnabled && navigator.vibrate) navigator.vibrate([100, 50, 100]);
            } else if (state.hapticEnabled && navigator.vibrate) {
                navigator.vibrate(20);
            }
            
            saveState();
            // render(); // Removed full render
        });

        container.querySelector('#reset-btn')?.addEventListener('click', () => {
            state.count = 0;
            state.totalCount = 0;
            state.sessions = 0;
            saveState();
            render();
        });

        container.querySelector('#phrase-select-btn')?.addEventListener('click', () => {
            state.showPhraseDropdown = !state.showPhraseDropdown;
            render();
        });

        container.querySelector('#prev-phrase-btn')?.addEventListener('click', () => {
            const allPhrases = getAllPhrases();
            state.selectedPhraseIndex = (state.selectedPhraseIndex - 1 + allPhrases.length) % allPhrases.length;
            state.count = 0;
            saveState();
            render();
        });

        container.querySelector('#next-phrase-btn')?.addEventListener('click', () => {
            const allPhrases = getAllPhrases();
            state.selectedPhraseIndex = (state.selectedPhraseIndex + 1) % allPhrases.length;
            state.count = 0;
            saveState();
            render();
        });

        container.querySelectorAll('.phrase-option').forEach(btn => {
            btn.addEventListener('click', () => {
                state.selectedPhraseIndex = parseInt(btn.dataset.index, 10);
                state.count = 0;
                state.showPhraseDropdown = false;
                saveState();
                render();
            });
        });

        container.querySelector('#tasbih-settings-btn')?.addEventListener('click', () => {
            state.showSettings = true;
            render();
        });

        container.querySelector('#close-settings-btn')?.addEventListener('click', () => {
            state.showSettings = false;
            render();
        });

        container.querySelector('#settings-done-btn')?.addEventListener('click', () => {
            state.showSettings = false;
            render();
        });

        container.querySelectorAll('.target-option').forEach(btn => {
            btn.addEventListener('click', () => {
                state.target = parseInt(btn.dataset.target, 10);
                state.count = 0;
                saveState();
                render();
            });
        });

        container.querySelector('#custom-target-input')?.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            if (val > 0) {
                state.target = val;
                state.count = 0;
                saveState();
                render();
            }
        });

        container.querySelector('#haptic-toggle')?.addEventListener('click', () => {
            state.hapticEnabled = !state.hapticEnabled;
            saveState();
            render();
        });

        container.querySelector('#auto-advance-toggle')?.addEventListener('click', () => {
            state.autoAdvance = !state.autoAdvance;
            saveState();
            render();
        });

        container.querySelector('#add-custom-phrase-btn')?.addEventListener('click', () => {
            state.showPhraseDropdown = false;
            state.showAddPhrase = true;
            render();
        });

        container.querySelector('#add-phrase-inline-btn')?.addEventListener('click', () => {
            state.showAddPhrase = true;
            render();
        });

        container.querySelector('#cancel-add-phrase-btn')?.addEventListener('click', () => {
            state.showAddPhrase = false;
            render();
        });

        container.querySelector('#save-phrase-btn')?.addEventListener('click', () => {
            const ar = container.querySelector('#new-phrase-arabic').value.trim();
            const en = container.querySelector('#new-phrase-translation').value.trim();
            if (ar) {
                state.customPhrases.push({ ar, en });
                state.showAddPhrase = false;
                state.selectedPhraseIndex = getAllPhrases().length - 1;
                state.count = 0;
                saveState();
                render();
            }
        });

        container.querySelectorAll('[data-delete-phrase]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(btn.dataset.deletePhrase, 10);
                state.customPhrases.splice(idx, 1);
                const predefinedCount = PREDEFINED_TASBIH.length;
                if (state.selectedPhraseIndex >= predefinedCount + idx) {
                    state.selectedPhraseIndex = Math.max(0, state.selectedPhraseIndex - 1);
                }
                saveState();
                render();
            });
        });
    };

    render();
};
