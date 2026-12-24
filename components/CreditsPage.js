import { ArrowLeftIcon, ArrowRightIcon } from './Icons.js';
import { t, getCurrentLanguage } from '../i18n.js';
import { SOURCE_URLS, linkifySource } from '../utils/sourceLink.js';
import { fetchQuranEncListCached } from '../utils/quranEncCache.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// What each source provides, per UI language (English fallback).
const PROVIDES = {
    en: {
        'QuranEnc.com': 'Quran translations and tafsir footnotes, shown in full exactly as published, with the translation name, version and source where they appear.',
        'HadeethEnc.com': 'Hadith by topic, with narrator attribution, grade, explanation and hints, shown exactly as published.',
        'IslamHouse.com': 'Library books, articles, audio lectures and videos. Files open and stream from IslamHouse hosting.',
        'quran.com': 'Word-by-word: Quran.com API. Source: quran.com — Quran data provided by Quran Foundation. Also used for verse search grounding in the AI assistant.',
        'MP3Quran.net': 'Full-surah recitation audio in the listening section.',
        'EveryAyah.com': 'Per-ayah recitation audio in the reader.',
        'Aladhan.com': 'Prayer times and Hijri date.',
        'AlQuran.cloud': 'Arabic Quran text, surah list and verse search.',
    },
    ar: {
        'QuranEnc.com': 'ترجمات القرآن وتفسيره في الحواشي، تُعرض كاملة كما نُشرت تمامًا، مع اسم الترجمة ورقم إصدارها ومصدرها حيث تظهر.',
        'HadeethEnc.com': 'الأحاديث حسب الموضوع، مع التخريج والدرجة والشرح والفوائد، كما نُشرت تمامًا.',
        'IslamHouse.com': 'كتب المكتبة ومقالاتها والمحاضرات الصوتية والمرئية. تُفتح الملفات وتُبث من استضافة IslamHouse.',
        'quran.com': 'كلمة كلمة: Quran.com API. Source: quran.com — بيانات القرآن مقدمة من Quran Foundation. ويُستخدم أيضًا في بحث الآيات للمساعد الذكي.',
        'MP3Quran.net': 'تلاوات السور كاملة في قسم الاستماع.',
        'EveryAyah.com': 'تلاوة كل آية على حدة في صفحة القراءة.',
        'Aladhan.com': 'مواقيت الصلاة والتاريخ الهجري.',
        'AlQuran.cloud': 'النص العربي للقرآن وقائمة السور وبحث الآيات.',
    },
    fr: {
        'QuranEnc.com': 'Traductions du Coran et notes de tafsir, affichées en intégralité telles que publiées, avec le nom, la version et la source là où elles apparaissent.',
        'HadeethEnc.com': 'Hadiths par thème, avec attribution du rapporteur, degré, explication et enseignements, tels que publiés.',
        'IslamHouse.com': 'Livres, articles, conférences audio et vidéos de la bibliothèque. Les fichiers s’ouvrent depuis l’hébergement IslamHouse.',
        'quran.com': 'Mot à mot : Quran.com API. Source: quran.com — données coraniques fournies par Quran Foundation. Aussi utilisé pour la recherche de versets de l’assistant IA.',
        'MP3Quran.net': 'Récitation audio des sourates entières dans la section écoute.',
        'EveryAyah.com': 'Récitation audio verset par verset dans le lecteur.',
        'Aladhan.com': 'Horaires de prière et date hégirienne.',
        'AlQuran.cloud': 'Texte arabe du Coran, liste des sourates et recherche de versets.',
    },
    es: {
        'QuranEnc.com': 'Traducciones del Corán y notas de tafsir, mostradas completas tal como se publican, con el nombre, la versión y la fuente donde aparecen.',
        'HadeethEnc.com': 'Hadices por tema, con atribución del narrador, grado, explicación y enseñanzas, tal como se publican.',
        'IslamHouse.com': 'Libros, artículos, conferencias de audio y vídeos de la biblioteca. Los archivos se abren desde el alojamiento de IslamHouse.',
        'quran.com': 'Palabra por palabra: Quran.com API. Source: quran.com — datos del Corán proporcionados por Quran Foundation. También se usa en la búsqueda de versículos del asistente IA.',
        'MP3Quran.net': 'Recitación en audio de suras completas en la sección de escucha.',
        'EveryAyah.com': 'Recitación en audio versículo a versículo en el lector.',
        'Aladhan.com': 'Horarios de oración y fecha hiyrí.',
        'AlQuran.cloud': 'Texto árabe del Corán, lista de suras y búsqueda de versículos.',
    },
};

const ORDER = ['QuranEnc.com', 'HadeethEnc.com', 'IslamHouse.com', 'quran.com',
    'MP3Quran.net', 'EveryAyah.com', 'Aladhan.com', 'AlQuran.cloud'];

export const renderCreditsPage = (container, props) => {
    const { onBack } = props;
    const lang = getCurrentLanguage();
    const provides = PROVIDES[lang] || PROVIDES.en;
    const BackIcon = lang === 'ar' ? ArrowRightIcon : ArrowLeftIcon;

    container.innerHTML = `
        <div class="max-w-3xl mx-auto w-full pb-16">
            <header class="flex items-center gap-3 py-4 border-b border-[#e4e7ec] mb-6">
                <button type="button" id="credits-back-btn" aria-label="${t('back')}" class="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-700">
                    ${BackIcon({ className: 'w-5 h-5' })}
                </button>
                <div>
                    <h1 class="text-2xl font-bold text-[#101828] tracking-tight">${t('credits')}</h1>
                    <p class="text-sm text-slate-600">${t('creditsSubtitle')}</p>
                </div>
            </header>

            <p class="text-sm leading-relaxed text-slate-700 mb-4">${t('creditsIntro')}</p>

            <div class="space-y-4">
                ${ORDER.map(domain => `
                <section class="surface-card p-5 md:p-6">
                    <h2 class="text-base font-bold text-[#101828] mb-2 flex items-center gap-3">
                        <span class="diamond-dot" aria-hidden="true"></span>
                        <a href="${SOURCE_URLS[domain]}" target="_blank" rel="noopener noreferrer" class="hover:text-theme-700"><bdi dir="ltr">${domain}</bdi></a>
                    </h2>
                    <p class="text-sm leading-relaxed text-slate-700">${escapeHtml(provides[domain])}</p>
                    ${domain === 'QuranEnc.com' ? '<p id="credits-current-translation" class="text-[12px] text-slate-600 mt-2"></p>' : ''}
                    <p class="text-[12px] text-slate-500 mt-3"><bdi dir="ltr">${linkifySource(`Source: ${domain}`)}</bdi></p>
                </section>`).join('')}

                <section class="surface-card p-5 md:p-6">
                    <h2 class="text-base font-bold text-[#101828] mb-2 flex items-center gap-3">
                        <span class="diamond-dot" aria-hidden="true"></span>${t('creditsTermsTitle')}
                    </h2>
                    <p class="text-sm leading-relaxed text-slate-700">${t('creditsTerms')}</p>
                    <p class="text-sm leading-relaxed text-slate-700 mt-3">${t('creditsReportError')}
                        <a href="mailto:admin@islamhouse.com" class="source-link">admin@islamhouse.com</a>
                    </p>
                </section>
            </div>
        </div>`;

    container.querySelector('#credits-back-btn')?.addEventListener('click', onBack);

    // Selected translation name + live version, as shown in the reader.
    const currentEl = container.querySelector('#credits-current-translation');
    if (currentEl) {
        fetchQuranEncListCached().then(list => {
            if (!currentEl.isConnected) return;
            const key = localStorage.getItem('quranenc_translation') || 'english_rwwad';
            const meta = (list || []).find(tr => tr.key === key);
            if (meta) {
                const name = (meta.title || '').split(' - ').slice(1).join(' - ') || meta.title;
                currentEl.innerHTML = `<bdi dir="ltr">${linkifySource(`${name}, version ${meta.version}. Source: QuranEnc.com`)}</bdi>`;
            }
        }).catch(() => {});
    }
};
