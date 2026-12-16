// Affichage des chiffres de course, à la française : « 5,23 km », « 5:32 /km », « 1:02:33 ».

// Distance en km, deux décimales (une au-delà de 100 km)
export function fmtKm(m, dec = 2) {
  const km = Math.max(0, m || 0) / 1000;
  return km.toLocaleString('fr-FR', { minimumFractionDigits: km >= 100 ? 1 : dec, maximumFractionDigits: km >= 100 ? 1 : dec });
}
// Durée en secondes : « 42:10 », « 1:02:33 »
export function fmtDur(s) {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? h + ':' + p(m) + ':' + p(r) : m + ':' + p(r);
}
// Durée courte, en mots : « 42 min », « 1 h 02 »
export function fmtDurWords(s) {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  if (!h) return Math.max(1, m) + ' min';
  return h + ' h ' + String(m === 60 ? 59 : m).padStart(2, '0');
}
// Allure (s par km) : « 5:32 » ; trop lente ou inconnue : « –:– »
export function fmtPace(spk) {
  if (!(spk > 0) || spk > 59 * 60) return '–:–';
  const s = Math.round(spk), m = Math.floor(s / 60), r = s % 60;
  return m + ':' + String(r).padStart(2, '0');
}
// Allure pour la voix : « 5 minutes 32 »
export function sayPace(spk) {
  if (!(spk > 0) || spk > 59 * 60) return '';
  const s = Math.round(spk), m = Math.floor(s / 60), r = s % 60;
  return m + (m > 1 ? ' minutes' : ' minute') + (r ? ' ' + r : '');
}
// Durée pour la voix : « 1 heure 2 minutes », « 16 minutes 40 secondes »
export function sayDur(s) {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const w = (n, one, many) => n + ' ' + (n > 1 ? many : one);
  if (h) return w(h, 'heure', 'heures') + (m ? ' ' + w(m, 'minute', 'minutes') : '');
  return (m ? w(m, 'minute', 'minutes') : '') + (r ? (m ? ' ' : '') + w(r, 'seconde', 'secondes') : '');
}
// Vitesse (km/h) d'une allure
export function kmh(spk) { return spk > 0 ? 3600 / spk : 0; }

// « Course du matin », « du midi », « de l'après-midi », « du soir », « de nuit »
export function runTitle(t, sportName = 'Course') {
  if (sportName === 'Course à pied') sportName = 'Course';
  const h = new Date(t).getHours();
  const when = h < 5 ? 'de nuit' : h < 11 ? 'du matin' : h < 14 ? 'du midi' : h < 18 ? 'de l’après-midi' : h < 22 ? 'du soir' : 'de nuit';
  return sportName + ' ' + when;
}
// « mar. 16 déc. · 18:32 »
export function fmtWhen(t) {
  const d = new Date(t);
  return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · '
    + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
