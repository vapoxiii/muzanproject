// Apple Santé (iPhone, et donc l'Apple Watch) et Health Connect (Android) : lecture des pas, de
// l'énergie active et des entraînements. Seulement dans l'app native (Capacitor) : dans la web app,
// healthSupported() est faux et rien ne s'affiche.
//
// Greffon : capacitor-health (chargé à la demande, chunk « natif »). Pour les tests et l'aperçu, un faux
// greffon peut être posé dans window.__GRIND_FAKE_HEALTH__ (mêmes méthodes, platform: 'ios').
import { isNative, platform } from '../core/native.js';

export { workoutSport, normWorkout, isRunLike, workoutRun, workoutDays, applyWorkoutDay, mergeDays, OTHER_NAME } from './map.js';

const fake = () => (typeof window !== 'undefined' && window.__GRIND_FAKE_HEALTH__) || null;
let pluginP = null;
function plugin() {
  if (fake()) return Promise.resolve(fake());
  if (!isNative()) return Promise.resolve(null);
  return (pluginP = pluginP || import('./natif.js').then((m) => m.Health).catch((e) => { pluginP = null; throw e; }));
}

// Lecture seule : pas, énergie active, entraînements (avec tracé et fréquence cardiaque), distance
export const PERMISSIONS = ['READ_STEPS', 'READ_ACTIVE_CALORIES', 'READ_WORKOUTS', 'READ_DISTANCE', 'READ_HEART_RATE', 'READ_ROUTE'];

export function healthSupported() { return !!fake() || isNative(); }
export function healthPlatform() { const f = fake(); return f ? f.platform || 'ios' : platform(); }
// « Apple Santé » ou « Health Connect »
export function healthName() { return healthPlatform() === 'android' ? 'Health Connect' : 'Apple Santé'; }

export async function healthAvailable() {
  const p = await plugin(); if (!p) return false;
  try { return !!(await p.isHealthAvailable()).available; } catch (e) { return false; }
}
// Demande l'accès (écran du système). iOS ne dit pas ce que l'utilisateur a refusé : on le voit aux données.
export async function healthConnect() {
  const p = await plugin(); if (!p) return false;
  await p.requestHealthPermissions({ permissions: PERMISSIONS });
  return true;
}
export async function openHealthSettings() {
  const p = await plugin(); if (!p) return;
  try { if (healthPlatform() === 'android') await p.openHealthConnectSettings(); else await p.openAppleHealthSettings(); } catch (e) { /* rien */ }
}
export async function installHealthConnect() {
  const p = await plugin(); if (!p) return;
  try { await p.showHealthConnectInPlayStore(); } catch (e) { /* rien */ }
}

const iso = (t) => new Date(t).toISOString();
// Pas et énergie active par jour, de from à to (ms, minuit local) : réponses brutes du greffon
export async function readAggregated(from, to) {
  const p = await plugin(); if (!p) return { steps: [], active: [] };
  const q = (dataType) => p.queryAggregated({ startDate: iso(from), endDate: iso(to), dataType, bucket: 'day' })
    .then((r) => (r && r.aggregatedData) || []).catch(() => []);
  const [steps, active] = await Promise.all([q('steps'), q('active-calories')]);
  return { steps, active };
}
// Entraînements commencés entre from et to (ms), avec tracé, fréquence cardiaque et pas
export async function readWorkouts(from, to) {
  const p = await plugin(); if (!p) return [];
  try {
    const r = await p.queryWorkouts({ startDate: iso(from), endDate: iso(to), includeHeartRate: true, includeRoute: true, includeSteps: true });
    return (r && r.workouts) || [];
  } catch (e) { return []; }
}
