// MapLibre, chargé seulement quand une carte s'ouvre (et gardé en cache au premier affichage,
// pas à l'installation de l'app : voir vite.config.js). Son « worker » est un fichier à part.
import { Map, Marker, LngLatBounds, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(new URL(workerUrl, document.baseURI).href);

export { Map, Marker, LngLatBounds };
