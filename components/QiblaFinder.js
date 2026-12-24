import { t, getCurrentLanguage } from '../i18n.js';
import { ArrowLeftIcon, ArrowRightIcon, QiblaIcon } from './Icons.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const renderQiblaFinder = (container, props = {}) => {
    const isRtl = getCurrentLanguage() === 'ar';
    const BackIcon = isRtl ? ArrowRightIcon : ArrowLeftIcon;

    let state = {
        heading: 0,
        qiblaAngle: null,
        error: null,
        permissionGranted: false,
        location: null,
        manualAngle: null,
        manualCity: null,
        cityQuery: '',
        cityLoading: false,
        cityError: null
    };

    const MAKKAH_LAT = 21.422487;
    const MAKKAH_LNG = 39.826206;

    const calculateQibla = (lat, lng) => {
        const phiK = MAKKAH_LAT * Math.PI / 180.0;
        const lambdaK = MAKKAH_LNG * Math.PI / 180.0;
        const phi = lat * Math.PI / 180.0;
        const lambda = lng * Math.PI / 180.0;

        const y = Math.sin(lambdaK - lambda);
        const x = Math.cos(phi) * Math.tan(phiK) - Math.sin(phi) * Math.cos(lambdaK - lambda);
        
        let qibla = Math.atan2(y, x) * 180.0 / Math.PI;
        return (qibla + 360.0) % 360.0;
    };

    const handleOrientation = (event) => {
        const heading = Number.isFinite(event.webkitCompassHeading)
            ? event.webkitCompassHeading
            : (Number.isFinite(event.alpha) ? Math.abs(event.alpha - 360) : NaN);
        if (Number.isFinite(heading)) {
            state.heading = heading;
            updateCompass();
        }
    };

    const requestPermission = async () => {
        try {
            if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                const permission = await DeviceOrientationEvent.requestPermission();
                if (permission === 'granted') {
                    startCompass();
                } else {
                    state.error = t('compassPermissionDenied') || 'Compass permission denied.';
                    render();
                }
            } else {
                startCompass();
            }
        } catch (err) {
            state.error = err.message;
            render();
        }
    };

    const startCompass = () => {
        state.permissionGranted = true;
        window.addEventListener('deviceorientationabsolute', handleOrientation, true);
        window.addEventListener('deviceorientation', handleOrientation, true);
        
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const { latitude, longitude } = position.coords;
                    state.location = { latitude, longitude };
                    state.qiblaAngle = calculateQibla(latitude, longitude);
                    render();
                },
                (err) => {
                    state.error = t('locationPermissionDenied') || 'Location permission denied. Cannot calculate Qibla.';
                    render();
                }
            );
        } else {
            state.error = 'Geolocation is not supported by this browser.';
            render();
        }
    };

    const searchCityQibla = async (query) => {
        const q = (query || '').trim();
        state.cityQuery = q;
        if (q.length < 3) {
            state.cityError = 'Enter at least 3 letters of a city name.';
            render();
            return;
        }
        state.cityLoading = true;
        state.cityError = null;
        render();
        try {
            const res = await fetch(`https://nominatim.openstreetmap.org/search?city=${encodeURIComponent(q)}&format=json&accept-language=en&limit=1`);
            const data = await res.json();
            if (!data || !data.length) {
                state.cityError = 'City not found. Try another name.';
            } else {
                const parts = data[0].display_name.split(', ');
                state.manualCity = parts[0] + (parts.length > 1 ? ', ' + parts[parts.length - 1] : '');
                const lat = parseFloat(data[0].lat), lon = parseFloat(data[0].lon);
                if (!Number.isFinite(lat) || !Number.isFinite(lon)) { state.cityError = 'City not found. Try another name.'; }
                else state.manualAngle = calculateQibla(lat, lon);
            }
        } catch (err) {
            state.cityError = 'Could not look up that city. Check your connection and try again.';
        }
        state.cityLoading = false;
        render();
    };

    const updateCompass = () => {
        const compassEl = container.querySelector('#compass-dial');
        const qiblaPointer = container.querySelector('#qibla-pointer');
        
        if (compassEl) {
            compassEl.style.transform = `rotate(${-state.heading}deg)`;
        }
        
        if (qiblaPointer && state.qiblaAngle !== null) {
            // The qibla pointer should point to the Qibla relative to North
            // Since the compass dial rotates to keep North up, the Qibla pointer
            // should rotate by the Qibla angle relative to the dial.
            qiblaPointer.style.transform = `rotate(${state.qiblaAngle}deg)`;
        }

        const headingText = container.querySelector('#heading-text');
        if (headingText) {
            headingText.textContent = `${Math.round(state.heading)}°`;
        }
    };

    const render = () => {
        container.innerHTML = `
            <div class="space-y-6 w-full max-w-3xl mx-auto">
                <div class="flex items-center gap-4 mb-8">
                    <button type="button" id="qibla-back-btn" class="p-2 -ml-2 rounded-lg hover:bg-slate-100 text-slate-700 transition-colors flex items-center gap-1">
                        ${BackIcon()}
                        
                    </button>
                    <div>
                        <h2 class="text-2xl md:text-3xl font-bold text-slate-900 font-display tracking-tight">${t('qiblaFinder') || 'Qibla Finder'}</h2>
                        <p class="text-sm text-slate-500 mt-1">${t('qiblaDesc') || 'Find the direction of the Kaaba'}</p>
                    </div>
                </div>

                ${state.error ? `
                    <div class="p-4 bg-red-50 text-red-600 rounded-xl border border-red-100 text-center">
                        <p class="break-words">${escapeHtml(state.error)}</p>
                        <button type="button" id="qibla-retry-btn" class="btn-primary mt-3 px-4 min-h-[44px] rounded-xl text-sm font-bold">${t('retry')}</button>
                    </div>
                ` : ''}

                ${!state.permissionGranted && !state.error && state.manualAngle === null ? `
                    <div class="bg-white p-4 sm:p-8 rounded-xl text-center border border-slate-200/50 shadow-sm">
                        <div class="w-20 h-20 mx-auto bg-theme-50 text-theme-600 rounded-full flex items-center justify-center mb-6">
                            <svg class="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path stroke-linejoin="round" d="M12 5l2.2 7L12 19l-2.2-7L12 5z" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>
                        </div>
                        <h3 class="text-xl font-bold text-slate-900 mb-2">${t('compassPermission') || 'Compass & Location Access'}</h3>
                        <p dir="auto" class="text-slate-500 mb-8 max-w-md mx-auto">${t('compassPermissionDesc') || 'We need access to your device\'s compass and location to accurately determine the Qibla direction.'}</p>
                        <button type="button" id="grant-permission-btn" class="btn-primary px-8 min-h-[44px] rounded-xl font-bold transition-colors">
                            ${t('grantPermission') || 'Grant Permission'}
                        </button>
                        <div class="mt-8 pt-6 border-t border-slate-200 text-start">
                            <p class="font-bold text-slate-900 mb-1">${t('qiblaManualTitle')}</p>
                            <p dir="auto" class="text-sm text-slate-600 mb-3">${t('qiblaManualHint')}</p>
                            <div class="flex gap-2">
                                <input id="qibla-city-input" type="text" aria-label="${t('cityName')}" value="${escapeHtml(state.cityQuery)}" placeholder="${t('cityName')}" class="flex-1 min-w-0 bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-theme-600">
                                <button type="button" id="qibla-city-btn" class="btn-primary shrink-0 px-4 min-h-[44px] rounded-xl text-sm font-bold transition-colors" ${state.cityLoading ? 'disabled' : ''}>
                                    ${state.cityLoading ? t('loading') : t('calculate')}
                                </button>
                            </div>
                            ${state.cityError ? `<p class="text-sm text-red-600 mt-2 break-words">${escapeHtml(state.cityError)}</p>` : ''}
                        </div>
                    </div>
                ` : ''}

                ${!state.permissionGranted && !state.error && state.manualAngle !== null ? `
                    <div class="bg-white p-4 sm:p-8 rounded-xl text-center border border-slate-200 shadow-sm">
                        <p class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1 break-words">${escapeHtml(state.manualCity || '')}</p>
                        <div class="text-5xl font-bold text-theme-600 mb-2">${Math.round(state.manualAngle)}°</div>
                        <p class="text-slate-600 text-sm mb-8 max-w-xs mx-auto">${t('qiblaInstruction')} <bdi dir="ltr">${Math.round(state.manualAngle)}°</bdi></p>
                        <div class="relative w-64 h-64 mx-auto mb-8">
                            <div class="absolute inset-0 rounded-full border-4 border-slate-200 flex items-center justify-center">
                                <div class="absolute top-2 text-red-500 font-bold text-lg">N</div>
                                <div class="absolute bottom-2 text-slate-400 font-bold text-lg">S</div>
                                <div class="absolute right-2 text-slate-400 font-bold text-lg">E</div>
                                <div class="absolute left-2 text-slate-400 font-bold text-lg">W</div>
                                <div class="absolute inset-0" style="transform: rotate(${state.manualAngle}deg)">
                                    <div class="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-4 flex flex-col items-center">
                                        <div class="w-4 h-4 bg-theme-500 rotate-45"></div>
                                        <div class="w-1 h-32 bg-theme-500/20"></div>
                                    </div>
                                </div>
                            </div>
                            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 bg-slate-800 rounded-full border-2 border-white z-10"></div>
                        </div>
                        <button type="button" id="qibla-manual-back-btn" class="text-sm font-bold text-theme-600 hover:underline">Back to compass</button>
                    </div>
                ` : ''}

                ${state.permissionGranted ? `
                    <div class="bg-white p-4 sm:p-8 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center min-h-[400px] relative overflow-hidden">
                        
                        <div class="absolute top-4 right-4 text-center">
                            <div class="text-xs text-slate-400 uppercase tracking-widest font-bold mb-1">${t('heading') || 'Heading'}</div>
                            <div id="heading-text" class="text-2xl font-mono font-bold text-slate-900">0°</div>
                        </div>

                        ${state.qiblaAngle !== null ? `
                            <div class="absolute top-4 left-4 text-center">
                                <div class="text-xs text-slate-400 uppercase tracking-widest font-bold mb-1">${t('qibla') || 'Qibla'}</div>
                                <div class="text-2xl font-mono font-bold text-theme-600">${Math.round(state.qiblaAngle)}°</div>
                            </div>
                        ` : ''}

                        <div class="relative w-64 h-64 md:w-80 md:h-80 mt-8">
                            <!-- Compass Dial -->
                            <div id="compass-dial" class="absolute inset-0 rounded-full border-4 border-slate-200 transition-transform duration-100 ease-out flex items-center justify-center shadow-inner">
                                <div class="absolute top-2 text-red-500 font-bold text-lg">N</div>
                                <div class="absolute bottom-2 text-slate-400 font-bold text-lg">S</div>
                                <div class="absolute right-2 text-slate-400 font-bold text-lg">E</div>
                                <div class="absolute left-2 text-slate-400 font-bold text-lg">W</div>
                                
                                <!-- Tick marks -->
                                ${Array.from({length: 12}).map((_, i) => `
                                    <div class="absolute w-1 h-3 bg-slate-300" style="transform: rotate(${i * 30}deg) translateY(-120px)"></div>
                                `).join('')}

                                <!-- Qibla Pointer (rotates with dial, but offset by qiblaAngle) -->
                                ${state.qiblaAngle !== null ? `
                                    <div id="qibla-pointer" class="absolute inset-0 transition-transform duration-500 ease-out" style="transform: rotate(${state.qiblaAngle}deg)">
                                        <div class="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-4 flex flex-col items-center">
                                            <div class="w-4 h-4 bg-theme-500 rotate-45"></div>
                                            <div class="w-1 h-32 bg-theme-500/20"></div>
                                        </div>
                                    </div>
                                ` : ''}
                            </div>
                            
                            <!-- Center Pin -->
                            <div class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 bg-slate-800 rounded-full shadow-sm z-10 border-2 border-white"></div>
                        </div>

                        ${!state.location ? `
                            <div class="mt-12 text-slate-500 animate-pulse text-sm">
                                ${t('gettingLocation') || 'Getting location...'}
                            </div>
                        ` : `
                            <div class="mt-12 text-slate-500 text-sm text-center max-w-xs">
                                ${t('qiblaInstruction') || 'Rotate your device until the compass aligns with the Qibla pointer.'}
                            </div>
                        `}
                    </div>
                ` : ''}
            </div>
        `;

        container.querySelector('#qibla-back-btn')?.addEventListener('click', () => {
            window.removeEventListener('deviceorientationabsolute', handleOrientation, true);
            window.removeEventListener('deviceorientation', handleOrientation, true);
            if (props.onBack) props.onBack();
        });

        container.querySelector('#grant-permission-btn')?.addEventListener('click', requestPermission);
        container.querySelector('#qibla-retry-btn')?.addEventListener('click', () => { state.error = null; state.permissionGranted = false; render(); });
        const cityBtn = container.querySelector('#qibla-city-btn');
        const cityInput = container.querySelector('#qibla-city-input');
        cityBtn?.addEventListener('click', () => searchCityQibla(cityInput?.value || ''));
        cityInput?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') searchCityQibla(cityInput.value);
        });
        container.querySelector('#qibla-manual-back-btn')?.addEventListener('click', () => {
            state.manualAngle = null;
            state.manualCity = null;
            render();
        });
        
        if (state.permissionGranted) {
            updateCompass();
        }
    };

    render();
};
