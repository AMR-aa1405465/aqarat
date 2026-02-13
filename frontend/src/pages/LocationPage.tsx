import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { MapContainer, TileLayer, Marker, Pane, Polygon, useMap, useMapEvents, Tooltip } from 'react-leaflet';
import L from 'leaflet';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { Document, Page, pdfjs } from 'react-pdf';
import FilterPanel from '../components/FilterPanel';
import PinDetails from '../components/PinDetails';
import AddPinModal from '../components/AddPinModal';
import OwnerAuthModal from '../components/OwnerAuthModal.tsx';
import { useFilterSidebar } from '../context/FilterSidebarContext';
import { Filter, Plus } from 'lucide-react';

import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

// Configure PDF worker
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

// Fix Leaflet marker icons
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

let DefaultIcon = L.icon({
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41]
});
L.Marker.prototype.options.icon = DefaultIcon;

// Red pin for satellite mode (high contrast on imagery). Same size/anchor as default.
const RED_PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="25" height="41" viewBox="0 0 25 41">
  <path fill="#E53935" stroke="#0A0A0A" stroke-width="2" d="M12.5 0C5.6 0 0 5.6 0 12.5c0 9.4 12.5 28 12.5 28s12.5-18.6 12.5-28C25 5.6 19.4 0 12.5 0z"/>
  <circle cx="12.5" cy="12.5" r="4" fill="#fff"/>
</svg>`;
const redPinIcon = L.divIcon({
  html: `<div style="filter: drop-shadow(2px 2px 0 #0A0A0A);">${RED_PIN_SVG}</div>`,
  className: 'aqarat-red-pin',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
const redPinGhostIcon = L.divIcon({
  html: `<div style="filter: drop-shadow(2px 2px 0 #0A0A0A); opacity: 0.85;">${RED_PIN_SVG}</div>`,
  className: 'aqarat-red-pin',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

type LatLng = [number, number]; // [lat, lng]

type District = {
  id: string;
  name: string;
  color: string;
  fillOpacity: number;
  points: LatLng[];
};

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function safeParseDistricts(districtsGeoJson: unknown): District[] {
  if (typeof districtsGeoJson !== 'string' || !districtsGeoJson.trim()) return [];
  try {
    const parsed = JSON.parse(districtsGeoJson);
    const features = parsed?.type === 'FeatureCollection' ? parsed?.features : null;
    if (!Array.isArray(features)) return [];
    const districts: District[] = [];
    for (const f of features) {
      const coords = f?.geometry?.coordinates;
      if (f?.geometry?.type !== 'Polygon' || !Array.isArray(coords) || !Array.isArray(coords[0])) continue;
      const ring = coords[0] as any[];
      const pts: LatLng[] = ring
        .filter((p: any) => Array.isArray(p) && p.length >= 2)
        .map((p: any) => [Number(p[1]), Number(p[0])] as LatLng)
        .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
      const points =
        pts.length >= 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]
          ? pts.slice(0, -1)
          : pts;
      const props = f?.properties || {};
      const id = typeof props.id === 'string' && props.id ? props.id : `d-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const name = typeof props.name === 'string' ? props.name : '';
      const color = typeof props.color === 'string' && props.color ? props.color : '#22c55e';
      const fillOpacityRaw = Number(props.fillOpacity);
      const fillOpacity = Number.isFinite(fillOpacityRaw) ? Math.max(0, Math.min(1, fillOpacityRaw)) : 0.25;
      districts.push({ id, name, color, fillOpacity, points });
    }
    return districts;
  } catch {
    return [];
  }
}

function polygonCentroid(points: LatLng[]): LatLng | null {
  if (points.length < 3) return null;
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [x0, y0] = points[j]; // lat,lng treated as x,y
    const [x1, y1] = points[i];
    const f = x0 * y1 - x1 * y0;
    area += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  area *= 0.5;
  if (area === 0) {
    const avgLat = points.reduce((s, p) => s + p[0], 0) / points.length;
    const avgLng = points.reduce((s, p) => s + p[1], 0) / points.length;
    return [avgLat, avgLng];
  }
  cx /= (6 * area);
  cy /= (6 * area);
  return [cx, cy];
}

/** Abbreviate price for map label: 1500000 -> "1.5M", 800000 -> "800K", 1500 -> "1.5K" */
function formatPriceShort(price: number): string {
  if (price >= 1_000_000) {
    const m = price / 1_000_000;
    return m % 1 === 0 ? `${m}M` : `${m.toFixed(1)}M`;
  }
  if (price >= 1_000) {
    const k = price / 1_000;
    return k % 1 === 0 ? `${k}K` : `${k.toFixed(1)}K`;
  }
  return String(price);
}

function toLatLngOrNull(pin: any): LatLng | null {
  const lat = Number(pin?.lat);
  const lng = Number(pin?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

/** Ray-casting: true if (lat, lng) is inside the polygon (closed ring of [lat, lng]). */
function isPointInPolygon(lat: number, lng: number, polygon: LatLng[]): boolean {
  if (polygon.length < 3) return true;
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [latI, lngI] = polygon[i];
    const [latJ, lngJ] = polygon[j];
    if (((latI > lat) !== (latJ > lat)) && lng < (lngJ - lngI) * (lat - latI) / (latJ - latI) + lngI) inside = !inside;
  }
  return inside;
}

function safeParseGeofencePoints(geofenceGeoJson: unknown): LatLng[] {
  if (typeof geofenceGeoJson !== 'string' || !geofenceGeoJson.trim()) return [];
  try {
    const parsed = JSON.parse(geofenceGeoJson);
    const coords = parsed?.geometry?.coordinates;
    if (!Array.isArray(coords) || !Array.isArray(coords[0])) return [];
    const ring = coords[0] as any[];
    // GeoJSON is [lng, lat]. Last point may repeat first; we strip the closing point.
    const points: LatLng[] = ring
      .filter((p: any) => Array.isArray(p) && p.length >= 2)
      .map((p: any) => [Number(p[1]), Number(p[0])] as LatLng)
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));

    if (points.length >= 2) {
      const [aLat, aLng] = points[0];
      const [bLat, bLng] = points[points.length - 1];
      if (aLat === bLat && aLng === bLng) return points.slice(0, -1);
    }
    return points;
  } catch {
    return [];
  }
}

/** Clickable district polygon that zooms the map to fit the district bounds. */
function DistrictPolygon({ district }: { district: District }) {
  const map = useMap();
  const bounds = useMemo(
    () => (district.points.length >= 3 ? L.latLngBounds(district.points as [number, number][]) : null),
    [district.points],
  );
  const handleClick = useCallback(() => {
    if (bounds) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18 });
  }, [map, bounds]);
  if (district.points.length < 3) return null;
  return (
    <Polygon
      positions={district.points as any}
      interactive
      eventHandlers={{ click: handleClick }}
      pathOptions={{
        color: district.color,
        weight: 3,
        fillColor: district.color,
        fillOpacity: district.fillOpacity,
      }}
    />
  );
}

function GeofenceLock({ points, center, zoom }: { points: LatLng[]; center: LatLng; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    if (points.length >= 3) {
      const bounds = L.latLngBounds(points as any);
      map.fitBounds(bounds, { padding: [24, 24] });
      map.setMaxBounds(bounds);
      // Hard lock so the user can't pan away
      (map as any).options.maxBoundsViscosity = 1.0;
    } else {
      map.setView(center as any, zoom);
      map.setMaxBounds(undefined as any);
    }
  }, [map, points, center, zoom]);
  return null;
}

/** When the map has pins, fit the view once so all pins (and geofence) are in view. */
function FitAllPins({ pins, geofencePoints }: { pins: any[]; geofencePoints: LatLng[] }) {
  const map = useMap();
  const hasFittedRef = useRef(false);
  useEffect(() => {
    if (hasFittedRef.current || pins.length === 0) return;
    const positions: LatLng[] = [];
    pins.forEach((pin) => {
      const pos = toLatLngOrNull(pin);
      if (pos) positions.push(pos);
    });
    if (geofencePoints.length >= 3) {
      geofencePoints.forEach((p) => positions.push(p));
    }
    if (positions.length === 0) return;
    hasFittedRef.current = true;
    const bounds = L.latLngBounds(positions as [number, number][]);
    map.fitBounds(bounds, { padding: [12, 12], maxZoom: 18 });
    // Zoom in one more level so the view is closer
    setTimeout(() => {
      const z = map.getZoom();
      if (typeof z === 'number' && z < 18) map.setZoom(z + 1);
    }, 50);
  }, [map, pins, geofencePoints]);
  return null;
}

/** Shows venue type + abbreviated price above marker when zoomed. Placed above pin head so it doesn't hide it. */
function MarkerPriceLabel({ pin }: { pin: { min_price?: number | null; min_price_type?: string | null } }) {
  const map = useMap();
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(() => map.getZoom());

  useEffect(() => {
    const handler = () => setZoom(map.getZoom());
    map.on('zoomend', handler);
    return () => { map.off('zoomend', handler); };
  }, [map]);

  if (zoom < 14 || pin.min_price == null) return null;
  const price = Number(pin.min_price);
  if (!Number.isFinite(price) || price === 0) return null; // 0 = price on ask
  const typeLabel = pin.min_price_type ? t(pin.min_price_type) : null;
  return (
    <Tooltip permanent direction="top" offset={[0, -50]} className="marker-price-tooltip">
      <div className="text-center">
        {typeLabel && <div className="font-bold uppercase text-[10px] leading-tight">{typeLabel}</div>}
        <div className="font-black">{formatPriceShort(price)}</div>
      </div>
    </Tooltip>
  );
}

function PinHoverZoomControl({
  pin,
  onHoverStart,
  onHoverEnd,
  onZoomDone,
}: {
  pin: any;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onZoomDone: () => void;
}) {
  const map = useMap();
  const { i18n } = useTranslation();
  const pos = toLatLngOrNull(pin);
  const zoomToLabel = i18n.language === 'ar' ? 'الذهاب الي' : 'Zoom to';
  const zoomIcon = useMemo(
    () =>
      L.divIcon({
        className: '',
        html: `
          <div style="
            transform: translate(10px, -50%);
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 6px 10px;
            border: 2px solid #0A0A0A;
            background: #FFE54D;
            color: #0A0A0A;
            font-weight: 900;
            text-transform: uppercase;
            font-size: 11px;
            letter-spacing: 0.02em;
            white-space: nowrap;
            box-shadow: 2px 2px 0 #0A0A0A;
            pointer-events: auto;
          ">
            <span style="font-size: 13px; line-height: 1;">+</span>
            <span>${zoomToLabel}</span>
          </div>
        `,
        iconSize: [96, 34],
        iconAnchor: [0, 20],
      }),
    [zoomToLabel],
  );

  const handleZoom = useCallback(
    (e: L.LeafletMouseEvent) => {
      (e.originalEvent as any)?.stopPropagation?.();
      if (!pos) return;
      const targetZoom = Math.min(20, Math.max(18, map.getZoom() + 2));
      map.flyTo(pos as any, targetZoom, { animate: true, duration: 0.7 });
      onZoomDone();
    },
    [map, onZoomDone, pos],
  );

  if (!pos) return null;

  return (
    <Marker
      position={pos}
      icon={zoomIcon as any}
      zIndexOffset={1500}
      eventHandlers={{
        mouseover: onHoverStart,
        mouseout: onHoverEnd,
        click: handleZoom,
      }}
    />
  );
}

function GeofenceMask({
  points,
  borderColor,
  borderWeight,
  borderDash,
}: {
  points: LatLng[];
  borderColor: string;
  borderWeight: number;
  borderDash?: string;
}) {
  if (points.length < 3) return null;
  // A big outer ring + inner ring (hole) = mask outside the geofence
  const outer: LatLng[] = [
    [-90, -180],
    [-90, 180],
    [90, 180],
    [90, -180],
  ];

  return (
        <Pane name="geofenceMaskPane" style={{ zIndex: 350 }}>
      <Polygon
        // Outer ring then inner ring (hole)
        positions={[outer as any, points as any] as any}
        pathOptions={{
          // Fade OUTSIDE the geofence (keep map visible underneath)
          fillColor: '#0A0A0A',
          fillOpacity: 0.18,
          color: borderColor,
          opacity: 0.65,
          weight: borderWeight,
          ...(borderDash ? { dashArray: borderDash } : {}),
        }}
        // Ensure clicks/drags on the masked region don't interact with the map.
        eventHandlers={{
          click: (e) => (e.originalEvent as any)?.stopPropagation?.(),
          mousedown: (e) => (e.originalEvent as any)?.stopPropagation?.(),
          touchstart: (e) => (e.originalEvent as any)?.stopPropagation?.(),
          dblclick: (e) => (e.originalEvent as any)?.stopPropagation?.(),
          contextmenu: (e) => (e.originalEvent as any)?.stopPropagation?.(),
        }}
      />
    </Pane>
  );
}

const LocationPage = () => {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const [location, setLocation] = useState<any>(null);
  const [pins, setPins] = useState<any[]>([]);
  const [developerOptions, setDeveloperOptions] = useState<string[]>([]);
  const [filterBounds, setFilterBounds] = useState<{
    price_min: number | null;
    price_max: number | null;
    bedrooms_min: number | null;
    bedrooms_max: number | null;
  }>({
    price_min: null,
    price_max: null,
    bedrooms_min: null,
    bedrooms_max: null,
  });
  const [filterBoundsLoading, setFilterBoundsLoading] = useState(true);
  const [filters, setFilters] = useState<any>({});
  const [selectedPin, setSelectedPin] = useState<any>(null);
  const [isAddingPin, setIsAddingPin] = useState(false);
  const [newPinPos, setNewPinPos] = useState<[number, number] | { x: number, y: number } | null>(null);
  const [hoverPinPos, setHoverPinPos] = useState<[number, number] | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showOwnerAuth, setShowOwnerAuth] = useState(false);
  const [mapLayer, setMapLayer] = useState<'street' | 'satellite'>('street');
  const [hoveredPinId, setHoveredPinId] = useState<number | null>(null);
  const filterSidebar = useFilterSidebar();
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState(false);
  const imageViewportRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const imageContentRef = useRef<HTMLDivElement | null>(null);
  const clearHoveredPinTimeoutRef = useRef<number | null>(null);
  const lastZoomToElementRef = useRef<null | ((node: HTMLElement | string, scale?: number, animationTime?: number) => void)>(null);
  const lastSetTransformRef = useRef<null | ((newPositionX: number, newPositionY: number, newScale: number, animationTime?: number) => void)>(null);

  const fitImageToViewport = () => {
    const viewport = imageViewportRef.current;
    const img = imageRef.current;
    const content = imageContentRef.current;
    if (!viewport || !img || !content) return;

    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    // For SVGs, naturalWidth/naturalHeight can be 0 or a default (e.g. 300×150),
    // which makes the initial fit/centering wrong. Prefer layout sizes that ignore transforms.
    const iw = content.offsetWidth || img.offsetWidth || img.naturalWidth || img.width;
    const ih = content.offsetHeight || img.offsetHeight || img.naturalHeight || img.height;
    if (!vw || !vh || !iw || !ih) return;

    const padding = 48; // keep brutal frame visible
    const scale = Math.min((vw - padding) / iw, (vh - padding) / ih, 1);
    // Explicitly center: react-zoom-pan-pinch positions are in wrapper coordinates (top-left origin).
    // Using setTransform avoids edge cases where zoomToElement computes an offset for SVG/object-like sizing.
    const x = (vw - iw * scale) / 2;
    const y = (vh - ih * scale) / 2;

    const st = lastSetTransformRef.current;
    if (st) {
      st(x, y, scale, 0);
      return;
    }

    const zte = lastZoomToElementRef.current;
    if (zte) zte(content, scale, 0);
  };

  useEffect(() => {
    const onResize = () => {
      if (location?.type !== 'image' && location?.type !== 'pdf' && location?.type !== 'svg') return;
      fitImageToViewport();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [location?.type]);

  // IMPORTANT: ALL hooks must be called unconditionally — no hooks after early returns
  const geofencePoints = useMemo(
    () => safeParseGeofencePoints(location?.geofence_geojson),
    [location?.geofence_geojson],
  );

  const districts = useMemo(
    () => safeParseDistricts(location?.districts_geojson),
    [location?.districts_geojson],
  );

  const mapCenter = useMemo<LatLng>(
    () => [location?.map_center_lat || 25.2854, location?.map_center_lng || 51.531],
    [location?.map_center_lat, location?.map_center_lng],
  );
  const mapZoom = useMemo(() => location?.map_zoom || 12, [location?.map_zoom]);

  const geofenceStyle = useMemo(() => {
    const baseColor = typeof location?.geofence_border_color === 'string' && /^#([0-9a-fA-F]{6})$/.test(location.geofence_border_color)
      ? location.geofence_border_color
      : '#0A0A0A';
    const baseWeight = (() => {
      const w = Number(location?.geofence_border_weight);
      return Number.isFinite(w) && w >= 1 && w <= 20 ? w : 3;
    })();

    const layer = mapLayer;
    const prefix = layer === 'satellite' ? 'geofence_satellite_' : 'geofence_street_';
    const rawColor = location?.[`${prefix}border_color`];
    const rawWeight = location?.[`${prefix}border_weight`];
    const rawDash = location?.[`${prefix}border_dash`];

    const color = typeof rawColor === 'string' && /^#([0-9a-fA-F]{6})$/.test(rawColor) ? rawColor : baseColor;
    const weightNum = Number(rawWeight);
    const weight = Number.isFinite(weightNum) && weightNum >= 1 && weightNum <= 20 ? weightNum : baseWeight;
    const dash = typeof rawDash === 'string' && rawDash.trim() ? rawDash.trim() : undefined;
    return { color, weight, dash };
  }, [
    location,
    mapLayer,
  ]);

  useEffect(() => {
    axios.get(`/api/locations/${id}`).then(res => setLocation(res.data));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    axios
      .get(`/api/pins/location/${id}/developers`)
      .then((res) => setDeveloperOptions(Array.isArray(res.data) ? res.data : []))
      .catch(() => setDeveloperOptions([]));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setFilterBoundsLoading(true);
    const parseNullableNumber = (value: unknown): number | null => {
      if (value == null || value === '') return null;
      const num = Number(value);
      return Number.isFinite(num) ? num : null;
    };
    axios
      .get(`/api/pins/location/${id}/filter-bounds`)
      .then((res) => {
        const data = res.data || {};
        setFilterBounds({
          price_min: parseNullableNumber(data.price_min),
          price_max: parseNullableNumber(data.price_max),
          bedrooms_min: parseNullableNumber(data.bedrooms_min),
          bedrooms_max: parseNullableNumber(data.bedrooms_max),
        });
      })
      .catch(() =>
        setFilterBounds({
          price_min: null,
          price_max: null,
          bedrooms_min: null,
          bedrooms_max: null,
        }),
      )
      .finally(() => setFilterBoundsLoading(false));
  }, [id]);

  const clearHoveredPinTimer = useCallback(() => {
    if (clearHoveredPinTimeoutRef.current != null) {
      window.clearTimeout(clearHoveredPinTimeoutRef.current);
      clearHoveredPinTimeoutRef.current = null;
    }
  }, []);

  const holdHoveredPin = useCallback(() => {
    clearHoveredPinTimer();
  }, [clearHoveredPinTimer]);

  const scheduleHoveredPinClear = useCallback(() => {
    clearHoveredPinTimer();
    clearHoveredPinTimeoutRef.current = window.setTimeout(() => {
      setHoveredPinId(null);
      clearHoveredPinTimeoutRef.current = null;
    }, 140);
  }, [clearHoveredPinTimer]);

  useEffect(() => {
    return () => {
      clearHoveredPinTimer();
    };
  }, [clearHoveredPinTimer]);

  const hoveredPin = useMemo(() => pins.find((p) => p.id === hoveredPinId) ?? null, [pins, hoveredPinId]);

  useEffect(() => {
    if ((location?.type === 'image' || location?.type === 'pdf' || location?.type === 'svg') && location?.image_url) {
      console.log('[LocationPage] Image/PDF/SVG location detected:', {
        type: location.type,
        image_url: location.image_url,
        name: location.name_en
      });
      setImageLoading(true);
      setImageError(false);
    }
  }, [location?.type, location?.image_url]);

  useEffect(() => {
    if (!location) return;
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        value.forEach(v => params.append(key, v));
      } else if (value !== undefined && value !== '') {
        params.append(key, value as string);
      }
    });
    axios.get(`/api/pins/location/${id}?${params.toString()}`).then(res => setPins(res.data));
  }, [id, location, filters]);

  if (!location) return <div className="p-8 text-center font-bold">{t('loading')}</div>;

  const hasOwnerCreds = Boolean(
    localStorage.getItem('aqarat_owner_phone') && sessionStorage.getItem('aqarat_owner_pin_session'),
  );

  const MapEvents = () => {
    useMapEvents({
      mousemove(e) {
        if (isAddingPin && !newPinPos) {
          setHoverPinPos([e.latlng.lat, e.latlng.lng]);
        }
      },
      mouseout() {
        if (isAddingPin) setHoverPinPos(null);
      },
      click(e) {
        if (!isAddingPin) return;
        const { lat, lng } = e.latlng;
        if (geofencePoints.length >= 3 && !isPointInPolygon(lat, lng, geofencePoints)) {
          alert(t('pin_inside_geofence'));
          return;
        }
        setNewPinPos([lat, lng]);
      },
    });
    return null;
  };

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isAddingPin) return;
    const rect = e.currentTarget.getBoundingClientRect();
    // Use offsetX/offsetY to get coordinates relative to the target element (the image or container)
    // This is more reliable when zoomed/panned
    const x = (e.nativeEvent.offsetX) / rect.width;
    const y = (e.nativeEvent.offsetY) / rect.height;
    setNewPinPos({ x, y });
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden relative">
      {/* Desktop Filter Sidebar - hide/show via header or close button */}
      {filterSidebar?.filterSidebarOpen && (
        <div className="hidden md:block flex-shrink-0">
          <FilterPanel
            filters={filters}
            setFilters={setFilters}
            developerOptions={developerOptions}
            filterBounds={filterBounds}
            filterBoundsLoading={filterBoundsLoading}
            onClose={() => filterSidebar.setFilterSidebarOpen(false)}
          />
        </div>
      )}

      {/* Mobile Filter Toggle */}
      <button 
        onClick={() => setShowFilters(true)}
        className="md:hidden absolute bottom-6 left-6 z-[1000] brutal-btn bg-brutal-yellow flex items-center gap-2"
      >
        <Filter size={20} />
        {t('filters')}
      </button>

      {/* Mobile Filter Sidebar */}
      {showFilters && (
        <div className="fixed inset-0 z-[2000] md:hidden">
          <div className="absolute inset-0 bg-brutal-black/50" onClick={() => setShowFilters(false)} />
          <div className="absolute top-0 left-0 h-full w-80 max-h-full">
            <FilterPanel
              filters={filters}
              setFilters={setFilters}
              developerOptions={developerOptions}
              filterBounds={filterBounds}
              filterBoundsLoading={filterBoundsLoading}
              onClose={() => setShowFilters(false)}
            />
          </div>
        </div>
      )}

      {/* Main View */}
      <div className="flex-1 min-h-0 relative bg-brutal-gray">
        {location.type === 'map' ? (
          <>
          <MapContainer 
            center={mapCenter as any}
            zoom={mapZoom}
            minZoom={3}
            maxZoom={20}
            className={`h-full w-full ${isAddingPin ? 'cursor-crosshair' : ''}`}
          >
            {mapLayer === 'street' ? (
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                maxZoom={20}
                maxNativeZoom={19}
              />
            ) : (
              <TileLayer
                attribution='&copy; <a href="https://www.esri.com/">Esri</a>'
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                maxZoom={20}
                maxNativeZoom={19}
              />
            )}
            <GeofenceLock
              points={geofencePoints}
              center={mapCenter}
              zoom={mapZoom}
            />
            <FitAllPins pins={pins} geofencePoints={geofencePoints} />
            <GeofenceMask
              points={geofencePoints}
              borderColor={geofenceStyle.color}
              borderWeight={geofenceStyle.weight}
              borderDash={geofenceStyle.dash}
            />

            {/* District overlays: click to zoom into district */}
            <Pane name="districtsPane" style={{ zIndex: 400 }}>
              {districts.map(d => (
                <DistrictPolygon key={d.id} district={d} />
              ))}
            </Pane>
            <Pane name="districtLabelsPane" style={{ zIndex: 405 }}>
              {districts.map(d => {
                if (!d.name || d.points.length < 3) return null;
                const c = polygonCentroid(d.points);
                if (!c) return null;
                const icon = L.divIcon({
                  className: '',
                  html: `<div style="transform:translate(-50%,-50%);font-weight:900;text-transform:uppercase;font-size:12px;letter-spacing:0.02em;white-space:nowrap;color:#0A0A0A;">${escapeHtml(d.name)}</div>`,
                  iconAnchor: [0, 0],
                });
                return (
                  <Marker
                    key={`${d.id}-label`}
                    position={c as any}
                    icon={icon as any}
                    interactive={false}
                    keyboard={false}
                    pane="districtLabelsPane"
                  />
                );
              })}
            </Pane>

            {pins.map((pin) => {
              const pos = toLatLngOrNull(pin);
              if (!pos) return null;
              return (
                <Marker
                  key={pin.id}
                  position={pos}
                  icon={mapLayer === 'satellite' ? redPinIcon : DefaultIcon}
                  eventHandlers={{
                    click: () => setSelectedPin(pin),
                    mouseover: () => {
                      holdHoveredPin();
                      setHoveredPinId(pin.id);
                    },
                    mouseout: () => {
                      scheduleHoveredPinClear();
                    },
                  }}
                >
                  <MarkerPriceLabel pin={pin} />
                  {pin.matching_count > 0 && (
                    <div className="absolute -top-8 -right-4 bg-brutal-pink text-brutal-white text-xs font-black px-1.5 py-0.5 border-2 border-brutal-black shadow-brutal-sm">
                      {pin.matching_count}
                    </div>
                  )}
                </Marker>
              );
            })}
            {hoveredPin && (
              <PinHoverZoomControl
                pin={hoveredPin}
                onHoverStart={holdHoveredPin}
                onHoverEnd={scheduleHoveredPinClear}
                onZoomDone={() => setHoveredPinId(null)}
              />
            )}
            {/* Floating/ghost pin while choosing a spot (only inside geofence when applicable) */}
            {isAddingPin && !newPinPos && hoverPinPos && (geofencePoints.length < 3 || isPointInPolygon(hoverPinPos[0], hoverPinPos[1], geofencePoints)) && (
              <Marker
                position={hoverPinPos}
                icon={mapLayer === 'satellite'
                  ? redPinGhostIcon
                  : L.icon({
                      iconUrl: markerIcon,
                      shadowUrl: markerShadow,
                      iconSize: [25, 41],
                      iconAnchor: [12, 41],
                      className: 'aqarat-ghost-pin',
                    })}
                interactive={false}
              />
            )}
            {newPinPos && Array.isArray(newPinPos) && (
              <Marker
                position={newPinPos}
                icon={mapLayer === 'satellite'
                  ? redPinIcon
                  : L.icon({
                      iconUrl: markerIcon,
                      iconSize: [25, 41],
                      iconAnchor: [12, 41],
                      className: 'brightness-150'
                    })}
              />
            )}
            <MapEvents />
          </MapContainer>
          {/* Location name in big font in the dimmed area outside the geofence */}
          {geofencePoints.length >= 3 && location?.name_en != null && (
            <div
              className="absolute top-6 left-6 z-[655] pointer-events-none select-none"
              aria-hidden
            >
              <span
                className="block font-black uppercase tracking-tight text-brutal-cream/90 drop-shadow-[0_2px_0_rgba(10,10,10,0.8)]"
                style={{ fontSize: 'clamp(2rem, 8vw, 5rem)', lineHeight: 1 }}
              >
                {i18n.language === 'ar' ? (location.name_ar || location.name_en) : location.name_en}
              </span>
            </div>
          )}
          {/* Layer switcher: Street / Satellite (bottom-right so it doesn't overlap mobile filter on left) */}
          <div className="absolute bottom-6 right-6 z-[1000] flex gap-0 border-2 border-brutal-black shadow-brutal-sm bg-brutal-white">
            <button
              type="button"
              onClick={() => setMapLayer('street')}
              className={`px-3 py-2 text-sm font-bold uppercase border-r-2 border-brutal-black transition-colors ${
                mapLayer === 'street' ? 'bg-brutal-yellow text-brutal-black' : 'bg-brutal-cream text-brutal-black hover:bg-brutal-gray'
              }`}
            >
              Street
            </button>
            <button
              type="button"
              onClick={() => setMapLayer('satellite')}
              className={`px-3 py-2 text-sm font-bold uppercase transition-colors ${
                mapLayer === 'satellite' ? 'bg-brutal-yellow text-brutal-black' : 'bg-brutal-cream text-brutal-black hover:bg-brutal-gray'
              }`}
            >
              Satellite
            </button>
          </div>
          </>
        ) : !location.image_url ? (
          <div className="h-full w-full bg-brutal-gray flex items-center justify-center p-8">
            <div className="border-2 border-brutal-black bg-brutal-cream px-6 py-6 shadow-brutal-lg max-w-md text-center">
              <p className="font-black uppercase text-lg text-brutal-black">{t('no_map_image')}</p>
              <p className="text-sm font-bold uppercase text-brutal-black/70 mt-2">
                {t('no_map_image_description')}
              </p>
            </div>
          </div>
        ) : imageError ? (
          <div className="h-full w-full bg-brutal-gray flex items-center justify-center p-8">
            <div className="border-2 border-brutal-black bg-brutal-cream px-6 py-6 shadow-brutal-lg max-w-md text-center">
              <p className="font-black uppercase text-lg text-brutal-black">{t('image_load_error')}</p>
              <p className="text-sm font-bold uppercase text-brutal-black/70 mt-2">
                {t('image_load_error_description')}
              </p>
            </div>
          </div>
        ) : (
          <div ref={imageViewportRef} className="relative h-full w-full bg-brutal-gray overflow-hidden">
            <TransformWrapper
              initialScale={1}
              minScale={0.5}
              maxScale={20}
              centerOnInit={true}
              smooth={true}
              wheel={{ step: 0.1, smoothStep: 0.005 }}
              pinch={{ step: 5 }}
              doubleClick={{ mode: 'reset' }}
              disabled={isAddingPin} // Disable pan/zoom while adding a pin to allow clicking
            >
              {({ zoomToElement, setTransform, zoomIn, zoomOut }) => {
                lastZoomToElementRef.current = zoomToElement;
                lastSetTransformRef.current = setTransform;
                return (
                  <>
                    <TransformComponent
                      // IMPORTANT: don't flex-center the transform wrapper/content.
                      // The library applies translate/scale to the content element; flex-centering introduces an extra offset
                      // that makes centering math produce "top of screen" positioning.
                      wrapperStyle={{ width: '100%', height: '100%' }}
                      contentStyle={{ width: 'fit-content', height: 'fit-content' }}
                    >
                      <div 
                        ref={imageContentRef}
                        className="relative shadow-brutal-lg border-2 border-brutal-black bg-brutal-white"
                        onClick={handleImageClick}
                        style={{ cursor: isAddingPin ? 'crosshair' : 'default' }}
                      >
                        {imageLoading && (
                          <div className="absolute inset-0 z-10 flex items-center justify-center bg-brutal-white/80">
                            <div className="border-2 border-brutal-black bg-brutal-cream px-4 py-3 shadow-brutal-sm">
                              <p className="font-black uppercase text-sm">Loading…</p>
                              <p className="text-xs font-bold uppercase text-brutal-black/60">Large files may take a moment</p>
                            </div>
                          </div>
                        )}
                        
                        {location.type === 'pdf' ? (
                          <Document
                            file={location.image_url}
                            onLoadSuccess={() => {
                              setImageLoading(false);
                              setImageError(false);
                            }}
                            onLoadError={() => {
                              setImageLoading(false);
                              setImageError(true);
                            }}
                            loading={null}
                          >
                            <Page 
                              pageNumber={1} 
                              renderMode="canvas" 
                              className="shadow-lg block"
                              width={1600}
                              devicePixelRatio={4}
                            />
                          </Document>
                        ) : location.type === 'svg' ? (
                          // NOTE: Use <img> (not <object>) so wheel/drag events reach the zoom/pan wrapper.
                          // <object> creates a nested document that swallows wheel events, breaking zoom.
                          <img
                            ref={imageRef as any}
                            src={location.image_url}
                            alt={`${location.name_en} (SVG)`}
                            className="max-w-none block select-none"
                            draggable={false}
                            decoding="async"
                            onLoad={() => {
                              setImageLoading(false);
                              setImageError(false);
                              // 2 RAFs ensures layout is settled before measuring/centering
                              requestAnimationFrame(() => requestAnimationFrame(() => fitImageToViewport()));
                            }}
                            onError={() => {
                              setImageLoading(false);
                              setImageError(true);
                            }}
                            style={{
                              width: '100%',
                              height: 'auto',
                              minWidth: '1200px',
                              maxWidth: 'none',
                              pointerEvents: 'none',
                            }}
                          />
                        ) : (
                          <img
                            ref={imageRef}
                            src={location.image_url}
                            alt={location.name_en}
                            className="max-w-none block"
                            decoding="async"
                            onLoad={() => {
                              setImageLoading(false);
                              setImageError(false);
                              // 2 RAFs ensures layout is settled before measuring/centering
                              requestAnimationFrame(() => requestAnimationFrame(() => fitImageToViewport()));
                            }}
                            onError={() => {
                              setImageLoading(false);
                              setImageError(true);
                            }}
                            style={{
                              imageRendering: 'auto',
                              WebkitBackfaceVisibility: 'hidden',
                            }}
                          />
                        )}

                        {pins.map(pin => (
                          <button
                            key={pin.id}
                            onClick={(e) => { e.stopPropagation(); setSelectedPin(pin); }}
                            className="absolute -translate-x-1/2 -translate-y-1/2 group"
                            style={{ left: `${pin.x_norm * 100}%`, top: `${pin.y_norm * 100}%` }}
                          >
                            <MapPinIcon className="text-brutal-pink drop-shadow-[2px_2px_0px_rgba(0,0,0,1)]" size={32} />
                            {pin.matching_count > 0 && (
                              <div className="absolute -top-2 -right-2 bg-brutal-yellow text-brutal-black text-[10px] font-black px-1 border-2 border-brutal-black shadow-brutal-sm">
                                {pin.matching_count}
                              </div>
                            )}
                          </button>
                        ))}
                        {newPinPos && !Array.isArray(newPinPos) && (
                          <div 
                            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                            style={{ left: `${newPinPos.x * 100}%`, top: `${newPinPos.y * 100}%` }}
                          >
                            <MapPinIcon className="text-brutal-green drop-shadow-[2px_2px_0px_rgba(0,0,0,1)]" size={32} />
                          </div>
                        )}
                      </div>
                    </TransformComponent>

                    {/* Floating zoom controls */}
                    <div className="absolute bottom-6 right-6 z-[1000] flex flex-col gap-2">
                      <button
                        type="button"
                        className="brutal-btn w-11 h-11 flex items-center justify-center bg-brutal-cream text-brutal-black"
                        onClick={(e) => { e.stopPropagation(); zoomIn(0.3); }}
                        title="Zoom in"
                        aria-label="Zoom in"
                      >
                        <span className="text-xl font-black leading-none">+</span>
                      </button>
                      <button
                        type="button"
                        className="brutal-btn w-11 h-11 flex items-center justify-center bg-brutal-cream text-brutal-black"
                        onClick={(e) => { e.stopPropagation(); zoomOut(0.3); }}
                        title="Zoom out"
                        aria-label="Zoom out"
                      >
                        <span className="text-2xl font-black leading-none -mt-[2px]">−</span>
                      </button>
                    </div>
                  </>
                );
              }}
            </TransformWrapper>
          </div>
        )}

        {/* Add Pin CTA */}
        <button 
          onClick={() => {
            if (isAddingPin) {
              setIsAddingPin(false);
              setNewPinPos(null);
              setHoverPinPos(null);
              return;
            }

            if (!hasOwnerCreds) {
              setShowOwnerAuth(true);
              return;
            }

            setIsAddingPin(true);
            setNewPinPos(null);
            setHoverPinPos(null);
          }}
          className={`absolute top-6 right-6 z-[1000] brutal-btn flex items-center gap-2 ${
            isAddingPin ? 'bg-brutal-yellow' : 'bg-brutal-pink text-brutal-white'
          }`}
        >
          {isAddingPin ? t('cancel') : <><Plus size={20} /> {t('add_pin')}</>}
        </button>
      </div>

      {/* Pin Details Drawer */}
      {selectedPin && (
        <PinDetails 
          pinId={selectedPin.id} 
          onClose={() => setSelectedPin(null)} 
          onEdit={() => {/* Handle edit */}}
        />
      )}

      {/* Add Pin Modal */}
      {isAddingPin && newPinPos && (
          <AddPinModal 
            location={location}
            position={newPinPos}
            onClose={() => {
              setIsAddingPin(false);
              setNewPinPos(null);
              setHoverPinPos(null);
            }}
            onSuccess={() => {
              setIsAddingPin(false);
              setNewPinPos(null);
              setHoverPinPos(null);
              // Refresh pins
              setFilters({...filters});
            }}
          />
      )}

      {/* First-time owner auth */}
      {showOwnerAuth && (
        <OwnerAuthModal
          onClose={() => setShowOwnerAuth(false)}
          onSuccess={() => {
            setShowOwnerAuth(false);
            setIsAddingPin(true);
            setNewPinPos(null);
            setHoverPinPos(null);
          }}
        />
      )}
    </div>
  );
};

const MapPinIcon = ({ className, size }: { className?: string, size?: number }) => (
  <svg 
    width={size || 24} 
    height={size || 24} 
    viewBox="0 0 24 24" 
    fill="currentColor" 
    stroke="black" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round" 
    className={className}
  >
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
    <circle cx="12" cy="10" r="3"></circle>
  </svg>
);

export default LocationPage;
