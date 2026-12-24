import { CheckIcon, ArrowLeftIcon, ArrowRightIcon, GithubIcon, EmailIcon } from './Icons.js';
import { t, getCurrentLanguage } from '../i18n.js';
import { fetchQuranEncListCached } from '../utils/quranEncCache.js';
import { linkifySource } from '../utils/sourceLink.js';

export const resetSettingsPageState = () => {};

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const FONT_OPTIONS = [
    'noto_naskh_arabic', 'amiri', 'scheherazade', 'vazirmatn', 'cairo', 'almarai',
    'tajawal', 'lateef', 'reem_kufi', 'alkalami', 'gulzar', 'el_messiri', 'changa',
    'mada', 'harmattan', 'lalezar', 'kufam', 'aref_ruqaa', 'mirza',
];
const SIZE_OPTIONS = ['x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];
const RECITERS = [
    { id: 'Alafasy_128kbps', name: 'Mishary Rashid Alafasy' },
    { id: 'Husary_128kbps', name: 'Mahmoud Khalil Al-Husary' },
    { id: 'Minshawy_Murattal_128kbps', name: 'Mohamed Siddiq El-Minshawi' },
    { id: 'Abdurrahmaan_As-Sudais_192kbps', name: 'Abdul Rahman Al-Sudais' },
    { id: 'Ghamadi_40kbps', name: 'Saad Al-Ghamdi' },
];
const CONTENT_LANGS = [
    { id: 'ar', name: 'العربية' }, { id: 'en', name: 'English' },
    { id: 'fr', name: 'Français' }, { id: 'es', name: 'Español' },
];

export const renderSettingsPage = (container, props) => {
    const {
        language, setLanguage,
        readerDisplayMode, setReaderDisplayMode,
        fontSize, setFontSize,
        arabicFont, setArabicFont,
        onBack,
    } = props;
    const isRtl = getCurrentLanguage() === 'ar';
    const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;
    const uiLang = getCurrentLanguage();
    const stored = (key, fallback) => localStorage.getItem(key) || fallback;

    const section = (title, body) => `
        <section class="surface-card p-5 md:p-6">
            <h2 class="text-base font-bold text-[#101828] mb-4 flex items-center gap-3">
                <span class="diamond-dot" aria-hidden="true"></span>${title}
            </h2>
            <div class="space-y-5">${body}</div>
        </section>`;
    const row = (label, control) => `
        <div>
            <p class="text-[12px] font-bold uppercase tracking-wider text-slate-500 mb-2">${label}</p>
            ${control}
        </div>`;
    const segmented = (attr, options, current) => `
        <div class="flex flex-wrap p-1 bg-white border border-[#e4e7ec] rounded-2xl w-full">
            ${options.map(([id, label]) => `<button type="button" data-${attr}="${id}" aria-pressed="${current === id}" class="flex-1 min-h-[44px] px-3 text-[13px] font-bold rounded-xl ${current === id ? 'btn-primary' : 'text-slate-600'}">${label}</button>`).join('')}
        </div>`;
    const select = (id, label, options, current, dir) => `
        <select id="${id}" ${dir ? `dir="${dir}"` : ''} aria-label="${label}" class="w-full min-h-[44px] ps-3 pe-10 bg-white rounded-lg border border-slate-300 text-sm font-bold text-slate-700">
            ${options.map(([value, text]) => `<option value="${escapeHtml(value)}" ${value === current ? 'selected' : ''}>${escapeHtml(text)}</option>`).join('')}
        </select>`;

    container.innerHTML = `
        <div class="max-w-3xl mx-auto w-full pb-16">
            <header class="flex items-center gap-3 py-4 border-b border-[#e4e7ec] mb-6">
                <button type="button" id="main-back-btn" aria-label="${t('back')}" class="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700">
                    ${BackIcon({ className: 'w-5 h-5' })}
                </button>
                <div>
                    <h1 class="text-2xl font-bold text-[#101828] tracking-tight">${t('settings')}</h1>
                    <p class="text-sm text-slate-600">${t('customizeExperience')}</p>
                </div>
            </header>

            <div class="space-y-4">
                ${section(t('language'), row(t('language'), `
                    <div class="divide-y divide-[#e4e7ec] border border-[#e4e7ec] rounded-xl bg-white overflow-hidden w-full">
                        ${[['ar', 'العربية'], ['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['id', 'Indonesia'], ['tr', 'Türkçe']].map(([l, name]) => `
                            <button type="button" data-lang="${l}" aria-pressed="${language === l}" class="lang-btn w-full min-h-[44px] flex items-center justify-between px-4 py-3 text-sm font-bold ${language === l ? 'text-theme-700 bg-theme-50' : 'text-slate-700 hover:bg-slate-50'}">
                                <span>${name}</span>${language === l ? CheckIcon({ className: 'w-4 h-4 shrink-0' }) : ''}
                            </button>`).join('')}
                    </div>`))}

                ${section(t('settingsReading'), `
                    ${row(t('displayMode'), segmented('mode', [['both', t('displayBoth')], ['translation', t('displayTranslation')], ['arabic', t('displayArabic')]], readerDisplayMode))}
                    ${row(t('translation'), `
                        <select id="settings-translation" dir="ltr" aria-label="${t('translation')}" class="w-full min-h-[44px] ps-3 pe-10 bg-white rounded-lg border border-slate-300 text-[13px] font-bold text-slate-700">
                            <option value="${escapeHtml(stored('quranenc_translation', 'english_rwwad'))}">${t('loading')}</option>
                        </select>
                        <p id="settings-translation-attribution" class="text-[12px] text-slate-600 mt-2"></p>`)}
                    ${row(t('fontSize'), segmented('size', SIZE_OPTIONS.map(id => [id, t({ 'x-small': 'fontSizeXSmall', small: 'fontSizeSmall', medium: 'fontSizeMedium', large: 'fontSizeLarge', 'x-large': 'fontSizeXLarge', 'xx-large': 'fontSizeXXLarge', 'xxx-large': 'fontSizeXXXLarge' }[id]) || id]), fontSize))}
                    ${row(t('arabicFont'), `
                        ${select('settings-font', t('arabicFont'), FONT_OPTIONS.map(id => [id, t('font_' + id) || id]), arabicFont)}
                        <p id="settings-font-preview" class="preview-${arabicFont} text-3xl text-center text-slate-900 py-3" dir="rtl">بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيْمِ</p>`)}
                `)}

                ${section(t('settingsAudio'), `
                    ${row(t('reciter'), select('settings-reciter', t('reciter'), RECITERS.map(r => [r.id, r.name]), stored('ayahReciter', RECITERS[0].id), 'ltr'))}
                    <div class="grid grid-cols-2 gap-4 w-full">
                        ${row(t('repeat'), select('settings-repeat', t('repeat'), [1, 2, 3, 5, 10].map(n => [String(n), `${n}×`]), stored('ayahRepeat', '1')))}
                        ${row(t('range'), select('settings-range', t('range'), [1, 3, 5, 10, 20].map(n => [String(n), `${n} ${t('ayahs')}`]), stored('ayahRange', '1')))}
                    </div>
                `)}

                ${section(t('settingsContent'), `
                    ${row(t('hadithLanguage'), segmented('hadith-lang', CONTENT_LANGS.map(l => [l.id, l.name]), stored('hadeethenc_lang', ['en', 'fr', 'es', 'ar'].includes(uiLang) ? uiLang : 'en')))}
                    ${row(t('libraryLanguage'), segmented('library-lang', CONTENT_LANGS.map(l => [l.id, l.name]), stored('islamhouse_lang', ['en', 'fr', 'es', 'ar'].includes(uiLang) ? uiLang : 'en')))}
                `)}

                ${section(t('settingsData'), `
                    <div class="flex flex-wrap gap-3">
                        <button type="button" id="clear-ai-chat-btn" class="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-bold text-slate-700">${t('clearAiChat')}</button>
                        <button type="button" id="reset-settings-btn" class="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-bold text-slate-700">${t('resetDefaults')}</button>
                    </div>
                `)}
            </div>

            <footer class="pt-8 text-center space-y-3">
                <p class="text-sm font-medium text-slate-600">${t('madeForCommunity')}</p>
                <div class="text-[12px] leading-relaxed text-slate-500 space-y-1">
                    <p><bdi dir="ltr">${linkifySource('Translations & tafsir: Source: QuranEnc.com · Hadith: Source: HadeethEnc.com · Library: Source: IslamHouse.com')}</bdi></p>
                    <p><bdi dir="ltr">${linkifySource('Word-by-word & verse search: Source: quran.com (Quran data provided by Quran Foundation) · Recitation: Source: MP3Quran.net · Ayah audio: Source: EveryAyah.com')}</bdi></p>
                    <p><bdi dir="ltr">${linkifySource('Prayer times: Source: Aladhan.com · Arabic text: Source: AlQuran.cloud')}</bdi></p>
                    <p>Found an error in QuranEnc, HadeethEnc or IslamHouse content? Please report it to <a href="mailto:admin@islamhouse.com" class="source-link">admin@islamhouse.com</a></p>
                </div>
                <div class="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                    <a href="https://github.com/younesseddahby" target="_blank" rel="noopener noreferrer" class="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-theme-700">
                        ${GithubIcon({ className: 'w-4 h-4' })} GitHub
                    </a>
                    <a href="mailto:youness@eddahby.dev" class="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-theme-700 break-all">
                        ${EmailIcon({ className: 'w-4 h-4 shrink-0' })} youness@eddahby.dev
                    </a>
                </div>
            </footer>
        </div>`;

    // App skips re-rendering this tab on toggle, so controls update in place.
    const wireSegmented = (attr, onPick) => {
        container.querySelectorAll(`[data-${attr}]`).forEach(btn => btn.addEventListener('click', () => {
            container.querySelectorAll(`[data-${attr}]`).forEach(b => {
                const on = b === btn;
                b.classList.toggle('btn-primary', on);
                b.classList.toggle('text-slate-600', !on);
                b.setAttribute('aria-pressed', String(on));
            });
            onPick(btn.dataset[attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase())]);
        }));
    };

    container.querySelector('#main-back-btn')?.addEventListener('click', onBack);
    container.querySelectorAll('.lang-btn').forEach(btn => btn.addEventListener('click', () => setLanguage(btn.dataset.lang)));
    wireSegmented('mode', (v) => setReaderDisplayMode(v));
    wireSegmented('size', (v) => setFontSize(v));
    wireSegmented('hadith-lang', (v) => localStorage.setItem('hadeethenc_lang', v));
    wireSegmented('library-lang', (v) => localStorage.setItem('islamhouse_lang', v));

    const fontSelect = container.querySelector('#settings-font');
    fontSelect?.addEventListener('change', () => {
        setArabicFont(fontSelect.value);
        const preview = container.querySelector('#settings-font-preview');
        if (preview) preview.className = `preview-${fontSelect.value} text-3xl text-center text-slate-900 py-3`;
    });
    container.querySelector('#settings-reciter')?.addEventListener('change', (e) => localStorage.setItem('ayahReciter', e.target.value));
    container.querySelector('#settings-repeat')?.addEventListener('change', (e) => localStorage.setItem('ayahRepeat', e.target.value));
    container.querySelector('#settings-range')?.addEventListener('change', (e) => localStorage.setItem('ayahRange', e.target.value));

    // QuranEnc translation picker: same list + stored key the reader uses,
    // attribution shown where the choice appears (IslamHouse terms).
    const translationSelect = container.querySelector('#settings-translation');
    const attributionEl = container.querySelector('#settings-translation-attribution');
    const showAttribution = (list) => {
        const meta = (list || []).find(tr => tr.key === translationSelect.value);
        if (meta && attributionEl) {
            const name = (meta.title || '').split(' - ').slice(1).join(' - ') || meta.title;
            attributionEl.innerHTML = `<bdi dir="ltr">${linkifySource(`${name}, version ${meta.version}. Source: QuranEnc.com`)}</bdi>`;
        }
    };
    if (translationSelect) {
        fetchQuranEncListCached().then(list => {
            if (!translationSelect.isConnected) return;
            const current = stored('quranenc_translation', 'english_rwwad');
            translationSelect.innerHTML = (list || []).map(tr =>
                `<option value="${escapeHtml(tr.key)}" ${tr.key === current ? 'selected' : ''}>${escapeHtml(tr.title)}</option>`).join('')
                || `<option value="${escapeHtml(current)}">${escapeHtml(current)}</option>`;
            showAttribution(list);
            translationSelect.addEventListener('change', () => {
                localStorage.setItem('quranenc_translation', translationSelect.value);
                showAttribution(list);
            });
        }).catch(() => {});
    }

    container.querySelector('#clear-ai-chat-btn')?.addEventListener('click', () => {
        if (confirm(t('confirmClearChat'))) {
            localStorage.removeItem('ai_chat_history');
            window.showToast?.(t('done'), 'success');
        }
    });
    container.querySelector('#reset-settings-btn')?.addEventListener('click', () => {
        if (confirm(t('confirmResetSettings'))) {
            // Settings only: bookmarks, last-read and progress stay.
            ['language', 'theme', 'fontSize', 'arabicFont', 'readerDisplayMode',
             'quranenc_translation', 'hadeethenc_lang', 'islamhouse_lang',
             'ayahReciter', 'ayahRepeat', 'ayahRange', 'hadith_tab',
             'prayerLocation', 'isAutoLocation'].forEach(k => localStorage.removeItem(k));
            window.location.reload();
        }
    });
};
