// Le téléphone pendant la course : position GPS, écran allumé, annonces à voix haute.
//
// Web app (aujourd'hui) : navigator.geolocation, seulement tant que l'app est à l'écran ; on garde
// l'écran allumé (Wake Lock) pour que le GPS ne s'arrête pas.
// App iPhone / Android (Capacitor) : le greffon de localisation en arrière-plan, qui continue écran
// verrouillé (« UIBackgroundModes: location » côté iOS, service au premier plan côté Android).

import { isNative } from '../core/native.js';

// Un point normalisé : { t, lat, lng, acc, alt, altAcc }
function fromWeb(pos) {
  const c = pos.coords, now = Date.now();
  // heure de la mesure si elle est plausible, sinon celle de réception (horloges qui divergent)
  const t = pos.timestamp && Math.abs(pos.timestamp - now) < 60000 ? pos.timestamp : now;
  return { t, lat: c.latitude, lng: c.longitude, acc: c.accuracy,
    alt: c.altitude == null ? null : c.altitude, altAcc: c.altitudeAccuracy == null ? null : c.altitudeAccuracy };
}
function fromNative(l) {
  return { t: l.time || Date.now(), lat: l.latitude, lng: l.longitude, acc: l.accuracy,
    alt: l.altitude == null ? null : l.altitude, altAcc: l.altitudeAccuracy == null ? null : l.altitudeAccuracy };
}

export function gpsAvailable() {
  return isNative() || (typeof navigator !== 'undefined' && !!navigator.geolocation);
}
// Le suivi continue-t-il écran verrouillé ? (seulement dans l'app native)
export function backgroundGps() { return isNative(); }

// Suivre la position. onFix(point) ; onError(code) avec code 'denied' | 'unavailable' | 'timeout'.
// Renvoie une fonction qui arrête le suivi.
export function watchGps(onFix, onError = () => {}) {
  let stopped = false, stop = () => {};
  if (isNative()) {
    import('./gps-natif.js').then(async ({ BackgroundGeolocation }) => {
      if (stopped) return;
      const id = await BackgroundGeolocation.addWatcher({
        backgroundTitle: 'Course en cours',
        backgroundMessage: 'Grind enregistre ton parcours.',
        requestPermissions: true, stale: false, distanceFilter: 0,
      }, (loc, err) => {
        if (err) { onError(err.code === 'NOT_AUTHORIZED' ? 'denied' : 'unavailable'); return; }
        if (loc) onFix(fromNative(loc));
      });
      stop = () => BackgroundGeolocation.removeWatcher({ id }).catch(() => {});
      if (stopped) stop();
    }).catch(() => onError('unavailable'));
    return () => { stopped = true; stop(); };
  }
  if (!navigator.geolocation) { onError('unavailable'); return () => {}; }
  const id = navigator.geolocation.watchPosition((p) => onFix(fromWeb(p)), (e) => {
    onError(e && e.code === 1 ? 'denied' : e && e.code === 3 ? 'timeout' : 'unavailable');
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  return () => { stopped = true; navigator.geolocation.clearWatch(id); };
}

// Ouvrir les réglages de localisation (app native seulement)
export async function openLocationSettings() {
  if (!isNative()) return false;
  try { const { BackgroundGeolocation } = await import('./gps-natif.js'); await BackgroundGeolocation.openSettings(); return true; } catch (e) { return false; }
}

// ---- Écran allumé ----
let lock = null, wanted = false;
async function acquire() {
  if (!wanted || lock || typeof navigator === 'undefined' || !navigator.wakeLock) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch (e) { lock = null; }
}
export function keepAwake(on) {
  wanted = !!on;
  if (on) acquire();
  else if (lock) { const l = lock; lock = null; l.release().catch(() => {}); }
}
export function awakeSupported() { return typeof navigator !== 'undefined' && !!navigator.wakeLock; }
if (typeof document !== 'undefined') {
  // l'écran revient (app rouverte) : le verrou d'écran allumé est perdu, on le redemande
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') acquire(); });
}

// ---- Voix ----
let voice = null;
function frVoice() {
  if (voice !== null) return voice;
  try {
    const vs = speechSynthesis.getVoices() || [];
    voice = vs.find((v) => /^fr(-|_)FR/i.test(v.lang) && v.localService) || vs.find((v) => /^fr/i.test(v.lang)) || false;
  } catch (e) { voice = false; }
  return voice;
}
// À appeler pendant un toucher : sur iPhone, la voix n'est permise qu'après un geste
export function unlockVoice() {
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* pas de voix */ }
}
export function say(text) {
  if (!text) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR'; u.rate = 1.03;
    const v = frVoice(); if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) { /* pas de voix */ }
}
export function voiceSupported() { return typeof window !== 'undefined' && 'speechSynthesis' in window; }
