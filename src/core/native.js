// App native (Capacitor, iPhone / Android) ou web app ?
//
// Dans l'app native, Capacitor installe window.Capacitor avant le chargement de la page.
// Build « app » (npm run build:app) : pas de service worker, l'app est déjà sur le téléphone.

export const APP_BUILD = import.meta.env.VITE_APP === '1';

export function isNative() {
  try { return !!(typeof window !== 'undefined' && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; }
}
// 'ios' | 'android' | 'web'
export function platform() {
  try { return (isNative() && window.Capacitor.getPlatform && window.Capacitor.getPlatform()) || 'web'; } catch (e) { return 'web'; }
}
