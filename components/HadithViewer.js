import { renderErrorState } from './UI.js';
import { t, getCurrentLanguage } from '../i18n.js';
import { ArrowLeftIcon, ArrowRightIcon, ShareIcon, BookOpenIcon, BookmarkIcon, BookmarkSolidIcon, ChevronRightIcon } from './Icons.js';
import { renderHadithEnc } from './HadithEnc.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COLLECTIONS = [
  { slug: 'bukhari', name_en: 'Sahih al-Bukhari', name_ar: 'صحيح البخاري', desc_en: 'Compiled by Imam al-Bukhari', desc_ar: 'جمعه الإمام البخاري' },
  { slug: 'muslim', name_en: 'Sahih Muslim', name_ar: 'صحيح مسلم', desc_en: 'Compiled by Imam Muslim', desc_ar: 'جمعه الإمام مسلم' },
  { slug: 'nasai', name_en: 'Sunan an-Nasa\'i', name_ar: 'سنن النسائي', desc_en: 'Compiled by Imam an-Nasa\'i', desc_ar: 'جمعه الإمام النسائي' },
  { slug: 'abudawud', name_en: 'Sunan Abi Dawud', name_ar: 'سنن أبي داود', desc_en: 'Compiled by Imam Abu Dawud', desc_ar: 'جمعه الإمام أبو داود' },
  { slug: 'tirmidhi', name_en: 'Jami at-Tirmidhi', name_ar: 'جامع الترمذي', desc_en: 'Compiled by Imam at-Tirmidhi', desc_ar: 'جمعه الإمام الترمذي' },
  { slug: 'ibnmajah', name_en: 'Sunan Ibn Majah', name_ar: 'سنن ابن ماجه', desc_en: 'Compiled by Imam Ibn Majah', desc_ar: 'جمعه الإمام ابن ماجه' },
  { slug: 'malik', name_en: 'Muwatta Malik', name_ar: 'موطأ مالك', desc_en: 'Compiled by Imam Malik', desc_ar: 'جمعه الإمام مالك' },
  { slug: 'nawawi', name_en: '40 Hadith Nawawi', name_ar: 'الأربعون النووية', desc_en: 'Compiled by Imam an-Nawawi', desc_ar: 'جمعه الإمام النووي' },
  { slug: 'qudsi', name_en: 'Hadith Qudsi', name_ar: 'الأحاديث القدسية', desc_en: 'Sacred Hadiths', desc_ar: 'أحاديث قدسية' },
  { slug: 'riyadussalihin', name_en: 'Riyad as-Salihin', name_ar: 'رياض الصالحين', desc_en: 'The Meadows of the Righteous', desc_ar: 'كتاب رياض الصالحين' },
];

const renderHadithBooks = (container, props = {}) => {
  const isRtl = getCurrentLanguage() === 'ar';
  const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

  let state = {
    view: 'collections', // 'collections', 'sections', or 'hadiths'
    selectedCollection: null,
    selectedSection: null,
    sections: [],
    allHadiths: [],
    hadiths: [],
    loading: false,
    error: null,
    page: 1,
    hasMore: true
  };

  const initJump = async () => {
    if (props.jumpToHadith) {
      const { collection, hadithNumber } = props.jumpToHadith;
      const col = COLLECTIONS.find(c => c.slug === collection);
      if (col) {
        state.selectedCollection = col;
        state.loading = true;
        render();
        await fetchCollectionData();
        
        const section = state.sections.find(s => hadithNumber >= s.first && hadithNumber <= s.last);
        if (section) {
          state.selectedSection = section;
          state.view = 'hadiths';
          
          const sectionHadiths = state.allHadiths.filter(h => {
            const num = h.hadithNumber;
            return num >= section.first && num <= section.last;
          });
          
          const index = sectionHadiths.findIndex(h => h.hadithNumber == hadithNumber);
          if (index !== -1) {
            state.page = Math.floor(index / 10) + 1;
            paginateHadiths(false);
            
            setTimeout(() => {
              const target = container.querySelector(`[data-hadith-num="${hadithNumber}"]`);
              if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                target.classList.add('ring-2', 'ring-theme-500', 'ring-offset-4');
                setTimeout(() => target.classList.remove('ring-2', 'ring-theme-500', 'ring-offset-4'), 3000);
              }
            }, 800);
          }
        }
        state.loading = false;
        render();
      }
    }
  };

  const render = () => {
    container.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'space-y-6';

    if (state.view === 'collections') {
      renderCollectionsView(wrapper);
    } else if (state.view === 'sections') {
      renderSectionsView(wrapper);
    } else {
      renderHadithsView(wrapper);
    }

    container.appendChild(wrapper);
  };

  const renderCollectionsView = (wrapper) => {
    const lang = getCurrentLanguage();
    
    wrapper.innerHTML = `
      <div class="flex items-center gap-3 mb-6">
        <button type="button" id="hadith-main-back-btn" class="p-1.5 rounded-xl bg-white hover:bg-theme-100 transition-all active:scale-90 flex items-center gap-1 text-slate-600 border border-slate-200 shadow-sm">
          ${BackIcon({className: "w-4 h-4"})}
          <span class="text-[11px] font-bold uppercase tracking-wider pr-1">${t('back')}</span>
        </button>
        <div>
          <h2 class="text-2xl md:text-3xl font-bold font-display text-slate-900 tracking-tight">${t('hadithCollection')}</h2>
          <p class="text-sm text-slate-500">${t('selectCollection') || 'Select a collection to read'}</p>
        </div>
      </div>
      
      <div class="space-y-2">
        ${COLLECTIONS.map(col => `
          <button type="button" data-collection="${col.slug}" class="group surface-card w-full text-left ${isRtl ? 'text-right' : ''} px-4 py-3.5 flex items-center gap-3 relative overflow-hidden">
            
            <div class="w-9 h-9 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center relative z-10 shadow-sm group-hover:bg-theme-500/10 group-hover:text-theme-600 transition-all duration-500">
              ${BookOpenIcon({className: "w-4 h-4"})}
            </div>
            <div class="relative z-10">
              <h3 class="text-base font-bold text-slate-900 font-display tracking-tight group-hover:text-theme-600 transition-colors leading-tight">${escapeHtml(lang === 'ar' ? col.name_ar : col.name_en)}</h3>
              <p class="text-[11px] text-slate-500 mt-0.5 leading-relaxed font-bold uppercase tracking-wider opacity-80">${escapeHtml(lang === 'ar' ? col.desc_ar : col.desc_en)}</p>
            </div>
            <div class="absolute bottom-3 right-3 opacity-0 group-hover:opacity-100 transition-all duration-500 translate-x-4 group-hover:translate-x-0">
              <div class="w-6 h-6 rounded-full bg-theme-500/10 flex items-center justify-center text-theme-600">
                ${ChevronRightIcon({className: "w-3 h-3"})}
              </div>
            </div>
          </button>
        `).join('')}
      </div>
    `;

    wrapper.querySelector('#hadith-main-back-btn')?.addEventListener('click', () => {
      if (props.onBack) props.onBack();
    });

    wrapper.querySelectorAll('[data-collection]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedCollection = COLLECTIONS.find(c => c.slug === btn.dataset.collection);
        state.view = 'sections';
        state.sections = [];
        state.allHadiths = [];
        state.hadiths = [];
        state.page = 1;
        state.hasMore = true;
        render();
        fetchCollectionData();
      });
    });
  };

  const renderSectionsView = (wrapper) => {
    const lang = getCurrentLanguage();
    
    wrapper.innerHTML = `
      <div class="flex items-center gap-3 mb-6">
        <button type="button" id="sections-back-btn" class="p-1.5 rounded-xl bg-white hover:bg-theme-100 transition-all active:scale-90 flex items-center gap-1 text-slate-600 border border-slate-200 shadow-sm">
          ${BackIcon({className: "w-4 h-4"})}
          <span class="text-[11px] font-bold uppercase tracking-wider pr-1">${t('back')}</span>
        </button>
        <div>
          <h2 class="text-2xl md:text-3xl font-bold font-display text-slate-900 tracking-tight break-words">${escapeHtml(lang === 'ar' ? state.selectedCollection.name_ar : state.selectedCollection.name_en)}</h2>
          <p class="text-sm text-slate-500">${t('selectSection') || 'Select a section'}</p>
        </div>
      </div>
      
      <div id="sections-list" class="grid grid-cols-1 gap-2">
        ${state.loading ? `
          ${Array(8).fill(0).map(() => `
            <div class="h-12 bg-white rounded-xl border border-slate-200 animate-pulse"></div>
          `).join('')}
        ` : state.error ? `
          <div class="col-span-full">${renderErrorState(state.error, () => fetchCollectionData())}</div>
        ` : state.sections.map(sec => `
          <button type="button" data-section="${escapeHtml(sec.id)}" class="group text-left ${isRtl ? 'text-right' : ''} p-3 bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-sm hover:bg-slate-50 transition-all flex items-center justify-between gap-4">
            <div class="flex items-center gap-3 min-w-0">
                <div class="w-7 h-7 shrink-0 rounded-lg bg-white border border-slate-200 text-theme-600 flex items-center justify-center text-[11px] font-bold shadow-inner group-hover:bg-theme-500 group-hover:text-white transition-all">
                    ${sec.id}
                </div>
                <span class="text-sm font-bold text-slate-900 group-hover:text-theme-600 transition-colors tracking-tight leading-tight">${escapeHtml(sec.title || t('section') + ' ' + sec.id)}</span>
            </div>
            <div class="flex items-center gap-3">
                <div class="px-2 py-0.5 bg-theme-500/10 rounded-md text-[11px] font-bold text-theme-600 uppercase tracking-wider whitespace-nowrap shrink-0">
                    ${Number.isFinite(sec.hadithCount) ? sec.hadithCount : 0} ${t('hadiths') || 'Hadiths'}
                </div>
                ${ChevronRightIcon({className: "w-3 h-3 text-slate-300  group-hover:text-theme-500 transition-colors"})}
            </div>
          </button>
        `).join('')}
      </div>
    `;

    wrapper.querySelector('#sections-back-btn')?.addEventListener('click', () => {
      state.view = 'collections';
      render();
    });

    wrapper.querySelectorAll('[data-section]').forEach(btn => {
      btn.addEventListener('click', () => {
        const secId = btn.dataset.section;
        state.selectedSection = state.sections.find(s => s.id === secId);
        state.view = 'hadiths';
        state.hadiths = [];
        state.page = 1;
        state.hasMore = true;
        render();
        paginateHadiths(false);
      });
    });
  };

  const renderHadithsView = (wrapper) => {
    const lang = getCurrentLanguage();
    
    wrapper.innerHTML = `
      <div class="flex items-center gap-3 mb-6 sticky top-16 md:top-20 z-30 bg-white py-2 -mx-4 px-4 sm:mx-0 sm:px-0 border-b border-slate-200/50">
        <button type="button" id="hadith-back-btn" class="p-1.5 rounded-xl bg-white hover:bg-theme-100 transition-all active:scale-90 flex items-center gap-1 text-slate-600 border border-slate-200 shadow-sm">
          ${BackIcon({className: "w-4 h-4"})}
          <span class="text-[11px] font-bold uppercase tracking-wider pr-1">${t('back')}</span>
        </button>
        <div class="min-w-0">
          <h2 class="text-lg font-bold font-display text-slate-900 truncate">${escapeHtml(state.selectedSection?.title || (lang === 'ar' ? state.selectedCollection.name_ar : state.selectedCollection.name_en))}</h2>
          <p class="text-[11px] text-slate-500 font-bold uppercase tracking-wider truncate">${escapeHtml(lang === 'ar' ? state.selectedCollection.name_ar : state.selectedCollection.name_en)}</p>
        </div>
      </div>
      
      <div id="hadith-list-container" class="space-y-4"></div>
      <div id="load-more-container" class="flex justify-center py-8"></div>
    `;

    wrapper.querySelector('#hadith-back-btn')?.addEventListener('click', () => {
      state.view = 'sections';
      render();
    });

    updateHadithsList(wrapper);
  };

  const updateHadithsList = (wrapper) => {
    const listContainer = wrapper.querySelector('#hadith-list-container');
    const loadMoreContainer = wrapper.querySelector('#load-more-container');

    if (!listContainer) return;

    if (state.loading && state.page === 1) {
      listContainer.innerHTML = Array(3).fill(0).map(() => `
        <div class="p-5 bg-white rounded-xl border border-slate-200 shadow-sm animate-pulse">
            <div class="h-4 bg-slate-200 rounded w-1/4 mb-4"></div>
            <div class="space-y-3">
                <div class="h-4 bg-slate-200 rounded w-full"></div>
                <div class="h-4 bg-slate-200 rounded w-5/6"></div>
                <div class="h-4 bg-slate-200 rounded w-4/6"></div>
            </div>
        </div>
      `).join('');
      loadMoreContainer.innerHTML = '';
    } else {
      if (state.page === 1) listContainer.innerHTML = '';
      
      const startIndex = (state.page - 1) * 10;
      const newHadiths = state.hadiths.slice(startIndex);
      
      newHadiths.forEach(hadith => {
          listContainer.appendChild(createHadithCard(hadith));
      });

      if (state.hasMore && state.hadiths.length > 0) {
        loadMoreContainer.innerHTML = `
          <button type="button" id="load-more-btn" class="px-5 py-2 bg-white text-theme-600 text-[11px] font-bold rounded-xl border border-slate-200 hover:border-theme-500 transition-all shadow-sm flex items-center gap-2 uppercase tracking-wider">
            ${t('loadMore')}
          </button>
        `;
        loadMoreContainer.querySelector('#load-more-btn')?.addEventListener('click', () => paginateHadiths(true));
      } else {
        loadMoreContainer.innerHTML = '';
      }
    }
  };

  const createHadithCard = (hadith) => {
    const card = document.createElement('div');
    const hadithNumber = hadith.hadithNumber;
    card.dataset.hadithNum = hadithNumber;
    card.className = 'surface-card p-5 md:p-6 relative group overflow-hidden';
    
    const lang = getCurrentLanguage();
    const isAr = lang === 'ar';
    const isId = lang === 'id';
    
    const textDir = isAr ? 'rtl' : 'ltr';
    const textAlign = isAr ? 'text-right' : 'text-left';
    
    let hadithText = '';
    let arabicText = hadith.arab || '';
    
    if (isAr) {
        hadithText = arabicText || hadith.text || hadith.hadith || '';
    } else {
        // For non-Arabic languages, show translation
        hadithText = hadith.text || hadith.hadith || '';
        
        // If still no translation found for non-Arabic, show Arabic as fallback
        if (!hadithText || hadithText.trim() === '') {
            hadithText = arabicText;
        }
    }

    const isBookmarked = (props.bookmarks?.hadith || []).some(b => b.id === `${state.selectedCollection.slug}:${hadithNumber}`);

    // Clean up HTML tags if any
    if (typeof hadithText === 'string') {
        hadithText = hadithText.replace(/<[^>]*>?/gm);
    } else {
        hadithText = String(hadithText || '');
    }

    // Final check for blank text
    if (!hadithText || hadithText.trim() === '') {
        hadithText = t('hadithTextNotAvailable') || 'Hadith text not available in this edition.';
    }

    card.innerHTML = `
        <div class="flex justify-between items-start mb-4">
            <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-theme-600 font-bold font-display shadow-inner text-xs">
                    ${escapeHtml(hadithNumber)}
                </div>
                <div class="min-w-0">
                    <h4 class="text-[13px] font-bold text-slate-900 tracking-tight truncate">${escapeHtml(getCurrentLanguage() === 'ar' ? state.selectedCollection.name_ar : state.selectedCollection.name_en)}</h4>
                    <p class="text-[12px] font-bold text-slate-600 mt-0.5 truncate">${t('hadith')} <bdi>${escapeHtml(hadithNumber)}</bdi>${hadith.grades?.[0]?.grade ? ` · <bdi>${escapeHtml(hadith.grades[0].grade)}</bdi>` : ''}</p>
                </div>
            </div>
            <div class="flex items-center gap-1.5">
                <button type="button" aria-label="Bookmark" class="bookmark-btn p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-theme-500 hover:text-white text-slate-400 transition-all active:scale-90">
                    ${isBookmarked ? BookmarkSolidIcon({className: "w-3.5 h-3.5 text-theme-600 group-hover:text-white"}) : BookmarkIcon({className: "w-3.5 h-3.5"})}
                </button>
                <button type="button" aria-label="Share" class="share-btn p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-theme-500 hover:text-white text-slate-400 transition-all active:scale-90">
                    ${ShareIcon({className: "w-3.5 h-3.5"})}
                </button>
            </div>
        </div>
        <div class="relative">
            <div class="absolute -top-6 -left-1 text-5xl text-theme-500/5 font-serif select-none pointer-events-none">"</div>
            <p class="text-[15px] md:text-base leading-relaxed text-slate-800 font-serif ${textAlign} relative z-10 break-words whitespace-pre-line" dir="${textDir}">
                ${escapeHtml(hadithText)}
            </p>
        </div>
    `;

    card.querySelector('.bookmark-btn')?.addEventListener('click', () => {
        props.toggleBookmark('hadith', {
            id: `${state.selectedCollection.slug}:${hadithNumber}`,
            collection: state.selectedCollection.slug,
            hadithNumber,
            title: lang === 'ar' ? state.selectedCollection.name_ar : state.selectedCollection.name_en,
            subtitle: `${t('hadith')} ${hadithNumber}`,
            text: hadithText,
            lang: isAr ? 'ar' : 'en'
        });
    });

    card.querySelector('.share-btn')?.addEventListener('click', () => {
        const textToShare = `${hadithText}\n\n[${state.selectedCollection.slug} - ${hadithNumber}]\n${t('appName')}`;
        if (navigator.share) {
            navigator.share({
                title: t('hadith'),
                text: textToShare,
            }).catch(console.error);
        } else {
            navigator.clipboard.writeText(textToShare);
            alert(t('copySuccess'));
        }
    });

    return card;
  };

  const fetchCollectionData = async () => {
    if (state.loading) return;
    state.loading = true;
    state.error = null;
    render();

    try {
      const lang = getCurrentLanguage();
      const book = state.selectedCollection.slug;
      const langMap = { 'en': 'eng', 'ar': 'ara', 'id': 'ind', 'fr': 'fra', 'ur': 'urd', 'tr': 'tur' };
      const langCode = langMap[lang] || 'eng';
      
      const edition = `${langCode}-${book}`;
      const url = `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${edition}.json`;
      const arabicUrl = `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${book}.json`;

      const [res, araRes] = await Promise.all([
          fetch(url),
          langCode !== 'ara' ? fetch(arabicUrl) : Promise.resolve(null)
      ]);

      if (!res.ok) throw new Error(`Failed to fetch Hadiths: ${res.status}`);
      
      const data = await res.json();
      const araData = araRes && araRes.ok ? await araRes.json() : null;
      
      let allHadiths = data.hadiths || [];
      
      if (araData && araData.hadiths) {
          allHadiths = allHadiths.map((h, i) => ({
              ...h,
              arab: araData.hadiths[i]?.text || '',
              hadithNumber: h.hadithnumber || h.number || (i + 1)
          }));
      } else {
          allHadiths = allHadiths.map((h, i) => ({
              ...h,
              hadithNumber: h.hadithnumber || h.number || (i + 1)
          }));
      }

      state.allHadiths = allHadiths;
      
      // Extract sections from metadata
      const sections = [];
      const metadata = data.metadata || {};
      const sectionNames = metadata.sections || {};
      const sectionDetails = metadata.section_details || {};
      
      Object.keys(sectionNames).forEach(id => {
          if (id === '0' && !sectionNames[id]) return; // Skip empty section 0
          const details = sectionDetails[id] || {};
          sections.push({
              id,
              title: sectionNames[id],
              first: details.hadithnumber_first || details.hadithnumber_last || 0,
              last: details.hadithnumber_last || 0,
              hadithCount: Math.max(0, (details.hadithnumber_last || 0) - (details.hadithnumber_first || 0) + 1) || 0
          });
      });

      // If no sections found, create a default one
      if (sections.length === 0) {
          sections.push({
              id: '1',
              title: lang === 'ar' ? 'الكل' : 'All',
              first: 1,
              last: allHadiths.length,
              hadithCount: allHadiths.length
          });
      }

      state.sections = sections;
      
      // If only one section, skip to hadiths
      if (sections.length === 1) {
          state.selectedSection = sections[0];
          state.view = 'hadiths';
          paginateHadiths(false);
      }

    } catch (err) {
      console.error('Error fetching collection data:', err);
      state.error = err.message;
    } finally {
      state.loading = false;
      render();
    }
  };

  const paginateHadiths = (append = false) => {
    if (append) state.page += 1;
    
    const limit = 10;
    const section = state.selectedSection;
    
    // Filter hadiths by section range
    const sectionHadiths = state.allHadiths.filter(h => {
        const num = h.hadithNumber;
        return num >= section.first && num <= section.last;
    });

    const start = (state.page - 1) * limit;
    const end = start + limit;
    const newPageHadiths = sectionHadiths.slice(start, end);
    
    if (append) {
        state.hadiths = [...state.hadiths, ...newPageHadiths];
    } else {
        state.hadiths = newPageHadiths;
    }
    
    state.hasMore = end < sectionHadiths.length;
    
    const wrapper = container.querySelector('.space-y-6');
    if (wrapper && state.view === 'hadiths') updateHadithsList(wrapper);
  };

  initJump();
  render();
};


// Hadith tab: HadeethEnc topics (IslamHouse) is the main section; the
// existing book collections stay available under the Books tab.
export const renderHadithViewer = (container, props = {}) => {
  let tab = props.jumpToHadith ? 'books' : (localStorage.getItem('hadith_tab') || 'topics');
  const draw = () => {
    container.innerHTML = `
      <div class="w-full max-w-6xl mx-auto pt-6">
        <div class="flex p-1 bg-slate-100 rounded-xl w-fit">
          <button type="button" data-hadith-tab="topics" class="px-6 py-2 text-xs font-bold uppercase tracking-wider rounded-lg ${tab === 'topics' ? 'bg-white text-theme-600 shadow-sm' : 'text-slate-500'}">${t('topics')}</button>
          <button type="button" data-hadith-tab="books" class="px-6 py-2 text-xs font-bold uppercase tracking-wider rounded-lg ${tab === 'books' ? 'bg-white text-theme-600 shadow-sm' : 'text-slate-500'}">${t('books')}</button>
        </div>
      </div>
      <div id="hadith-tab-content"></div>`;
    container.querySelectorAll('[data-hadith-tab]').forEach(btn => {
      btn.onclick = () => {
        tab = btn.dataset.hadithTab;
        localStorage.setItem('hadith_tab', tab);
        draw();
      };
    });
    const content = container.querySelector('#hadith-tab-content');
    if (tab === 'topics') renderHadithEnc(content, props);
    else renderHadithBooks(content, props);
  };
  draw();
};
