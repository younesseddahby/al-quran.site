import { sourceNoticeHtml } from '../utils/sourceNotice.js';

import { t, getCurrentLanguage } from '../i18n.js';
import { SAHABA_LIST, SAHABA_CONTENT } from '../src/data/sahabaData.js';
import { BookOpenIcon, ArrowLeftIcon, ArrowRightIcon, ChevronRightIcon, SearchIcon, MoonIcon, UsersIcon } from './Icons.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const renderSahabaStories = (container, props) => {
    const { onBack } = props;
    const lang = getCurrentLanguage();
    
    const initialSahabaId = localStorage.getItem('last_sahaba_story');
    const initialSahaba = initialSahabaId ? SAHABA_LIST.find(s => s.id === initialSahabaId) : null;

    let state = {
        view: initialSahaba ? 'story' : 'list',
        activeSahaba: initialSahaba,
        searchQuery: ''
    };

    const render = () => {
        container.innerHTML = '';
        const wrapper = document.createElement('div');
        wrapper.className = 'w-full max-w-5xl mx-auto space-y-6 pb-20';

        if (state.view === 'list') {
            renderListView(wrapper);
        } else {
            renderStoryView(wrapper);
        }

        wrapper.insertAdjacentHTML('afterbegin', sourceNoticeHtml());
        container.appendChild(wrapper);
    };

    const renderListView = (wrapper) => {
        const isRtl = lang === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

        const filteredSahaba = SAHABA_LIST.filter(s => {
            const name = isRtl ? s.nameAr : t(s.nameKey);
            const title = t(s.titleKey);
            return name.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
                   title.toLowerCase().includes(state.searchQuery.toLowerCase());
        });

        wrapper.innerHTML = `
            <div class="flex items-center justify-between mb-8">
                <button type="button" id="sahaba-back-btn" class="p-2 -ml-2 rounded-full bg-white hover:bg-theme-100 text-slate-600 transition-all active:scale-90 flex items-center gap-2 border border-slate-200">
                    ${BackIcon({className: "w-5 h-5"})}
                    <span class="text-xs font-bold uppercase tracking-wider">${t('back')}</span>
                </button>
                <h2 class="text-2xl md:text-3xl font-bold font-display text-slate-900">${t('sahabaStories') || 'Sahaba Stories'}</h2>
                <div class="w-10"></div>
            </div>

            <div class="relative mb-8">
                <div class="absolute inset-y-0 left-4 flex items-center pointer-events-none text-slate-400">
                    ${SearchIcon({className: 'w-5 h-5'})}
                </div>
                <input type="text" id="sahaba-search" aria-label="Search Sahaba" placeholder="${t('searchSahaba') || 'Search Sahaba...'}" value="${escapeHtml(state.searchQuery)}" class="w-full pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-theme-500/20 focus:border-theme-500 transition-all text-sm text-slate-800 placeholder:text-slate-500">
            </div>

            <div class="divide-y divide-slate-200/70">
                ${filteredSahaba.map(sahaba => `
                    <button type="button" data-sahaba-id="${sahaba.id}" class="story-card group w-full py-3 text-left rtl:text-right flex items-center justify-between relative overflow-hidden">
                        
                        <div class="flex items-center gap-4 relative z-10">
                            <div class="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-all duration-500 shadow-sm">
                                ${UsersIcon({className: 'w-6 h-6'})}
                            </div>
                            <div>
                                <h3 class="font-bold text-lg text-slate-900 group-hover:text-theme-600 transition-colors">${escapeHtml(isRtl ? sahaba.nameAr : t(sahaba.nameKey))}</h3>
                                <p class="text-[11px] text-theme-600 font-bold uppercase tracking-wider mt-0.5 break-words">${escapeHtml(t(sahaba.titleKey))}</p>
                            </div>
                        </div>
                        <div class="relative z-10 w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-all duration-500">
                            ${ChevronRightIcon({className: 'w-5 h-5 rtl:rotate-180'})}
                        </div>
                    </button>
                `).join('')}
            </div>
            
            ${filteredSahaba.length === 0 ? `
                <div class="text-center py-20">
                    <div class="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                        ${SearchIcon({className: 'w-10 h-10'})}
                    </div>
                    <p class="text-slate-500">${t('noResultsFound') || 'No results found.'}</p>
                </div>
            ` : ''}
        `;

        wrapper.querySelector('#sahaba-back-btn').onclick = () => onBack?.();
        
        const searchInput = wrapper.querySelector('#sahaba-search');
        searchInput.oninput = (e) => {
            state.searchQuery = e.target.value;
            render();
            const input = wrapper.querySelector('#sahaba-search');
            input.focus();
            const val = input.value;
            input.value = '';
            input.value = val;
        };

        wrapper.querySelectorAll('[data-sahaba-id]').forEach(btn => {
            btn.onclick = () => {
                state.activeSahaba = SAHABA_LIST.find(s => s.id === btn.dataset.sahabaId);
                state.view = 'story';
                localStorage.setItem('last_sahaba_story', btn.dataset.sahabaId);
                render();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            };
        });
    };

    const renderStoryView = (wrapper) => {
        const sahaba = state.activeSahaba;
        const isRtl = lang === 'ar';
        const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;
        const content = SAHABA_CONTENT[lang]?.[sahaba.id] || SAHABA_CONTENT.en?.[sahaba.id] || '';

        const isBookmarked = (props.bookmarks?.sahaba || []).some(b => b.id === sahaba.id);

        // Split content by double newlines to create paragraphs
        const paragraphs = content.split('\n\n');

        wrapper.innerHTML = `
            <div class="flex items-center justify-between mb-8">
                <button type="button" id="story-back-btn" class="p-2 -ml-2 rounded-full bg-white hover:bg-theme-100 text-slate-600 transition-all active:scale-90 flex items-center gap-2 border border-slate-200">
                    ${BackIcon({className: "w-5 h-5"})}
                    <span class="text-xs font-bold uppercase tracking-wider">${t('back')}</span>
                </button>
                <button type="button" id="story-bookmark-btn" aria-label="Bookmark" class="p-3 rounded-2xl bg-white border border-slate-200 transition-all active:scale-95 ${isBookmarked ? 'bg-theme-500/10 text-theme-600 border-theme-500/30' : 'text-slate-400 hover:text-slate-600'}">
                    <svg class="w-6 h-6" fill="${isBookmarked ? 'currentColor' : 'none'}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" />
                    </svg>
                </button>
            </div>

            <article class="bg-white rounded-xl p-6 md:p-10 shadow-sm border border-slate-200 relative overflow-hidden">
                
                <div class="relative z-10 space-y-10">
                    <header class="text-center space-y-6">
                        <div class="w-16 h-16 bg-theme-500/10 border border-slate-200 rounded-xl flex items-center justify-center text-theme-600 mx-auto">
                            ${UsersIcon({className: 'w-12 h-12'})}
                        </div>
                        <div class="space-y-2">
                             <h2 class="text-2xl md:text-3xl font-bold font-display text-slate-900 tracking-tight leading-tight break-words">${escapeHtml(isRtl ? sahaba.nameAr : t(sahaba.nameKey))}</h2>
                             <p class="text-sm text-theme-600 font-bold uppercase tracking-wider break-words">${escapeHtml(t(sahaba.titleKey))}</p>
                        </div>
                        <div class="flex items-center justify-center gap-4">
                            <div class="h-px w-12 bg-slate-200"></div>
                            <span class="text-slate-400 font-bold uppercase tracking-widest text-[11px]">${t('sahabaStories') || 'Sahaba Stories'}</span>
                            <div class="h-px w-12 bg-slate-200"></div>
                        </div>
                    </header>

                    <div class="space-y-8 text-slate-700">
                        ${paragraphs.map((p, i) => `
                            <p class="text-base md:text-lg leading-relaxed text-justify break-words ${i === 0 ? 'first-letter:text-5xl first-letter:font-bold first-letter:text-theme-600 first-letter:mr-3 first-letter:float-left rtl:first-letter:float-none rtl:first-letter:mr-0' : ''}">
                                ${escapeHtml(p.trim())}
                            </p>
                        `).join('')}
                    </div>
                </div>
            </article>

            <div class="flex justify-center pt-12">
                <button type="button" id="story-finish-btn" class="btn-primary px-10 py-5  rounded-2xl font-bold shadow-sm hover:bg-theme-700 transition-all active:scale-95 flex items-center gap-3">
                    ${t('done') || 'Done'}
                    ${ChevronRightIcon({className: 'w-5 h-5 rtl:rotate-180'})}
                </button>
            </div>
        `;

        wrapper.querySelector('#story-back-btn').onclick = () => {
            state.view = 'list';
            localStorage.removeItem('last_sahaba_story');
            render();
        };

        wrapper.querySelector('#story-bookmark-btn').onclick = () => {
            const isRtl = lang === 'ar';
            props.toggleBookmark('sahaba', {
                id: sahaba.id,
                title: isRtl ? sahaba.nameAr : t(sahaba.nameKey),
                subtitle: t(sahaba.titleKey),
                text: content.substring(0, 150) + '...',
                lang: lang
            });
            render();
        };

        wrapper.querySelector('#story-finish-btn').onclick = () => {
            state.view = 'list';
            localStorage.removeItem('last_sahaba_story');
            render();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };
    };

    render();
};
