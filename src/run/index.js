// Course à pied façon Strava : moteur (tracé, splits, records) et écrans.
// Importé par le code d'origine sous le nom RUN (voir vite.config.js).
export { dist, encodePath, decodePath, svgPath, bounds } from './geo.js';
export { blankTrack, startTrack, pauseTrack, resumeTrack, finishTrack, addFix, liveStats, gpsLevel, kmCrossed, elapsedMs, TRACK_DEFAULTS } from './track.js';
export { EFFORTS, packRun, unpackPath, fromRoute, smoothFixes, splits, bestEfforts, runKcal, runId } from './stats.js';
export { RUN_KEY, validRun, sortRuns, records, newRecords, weekTotals, weeksDist, dayKey, dayKcal, mondayMs } from './history.js';
export { fmtKm, fmtDur, fmtDurWords, fmtPace, runTitle, fmtWhen } from './format.js';
