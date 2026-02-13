import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Plus, Edit, Trash2, Map, Image as ImageIcon, Check, X, ShieldAlert, Phone } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Polygon, useMap, useMapEvents } from 'react-leaflet';
import { Document, Page, pdfjs } from 'react-pdf';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';

// Configure PDF worker
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import L from 'leaflet';

// Fix Leaflet marker icons (needed anywhere we use <Marker />)
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

const DefaultIcon = L.icon({
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

type LatLng = [number, number]; // [lat, lng]

type District = {
  id: string;
  name: string;
  color: string; // hex, used for stroke + fill
  fillOpacity: number; // 0..1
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

// Ray-casting point-in-polygon (treat lat/lng as planar for editor UX)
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

// Polygon centroid (planar). Falls back to average if area is 0.
function polygonCentroid(points: LatLng[]): LatLng | null {
  if (points.length < 3) return null;
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [x0, y0] = points[j]; // lat, lng (treat as x,y)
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
      // strip closing point if present
      const points =
        pts.length >= 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]
          ? pts.slice(0, -1)
          : pts;
      const props = f?.properties || {};
      const id = typeof props.id === 'string' && props.id ? props.id : `d-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const name = typeof props.name === 'string' ? props.name : 'District';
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

function districtsToGeoJsonString(districts: District[]): string | null {
  const usable = districts.filter(d => d.points.length >= 3);
  if (usable.length === 0) return null;
  return JSON.stringify({
    type: 'FeatureCollection',
    features: usable.map(d => {
      const closed = [...d.points, d.points[0]];
      return {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [closed.map(([lat, lng]) => [lng, lat])],
        },
        properties: {
          id: d.id,
          name: d.name,
          color: d.color,
          fillOpacity: d.fillOpacity,
        },
      };
    }),
  });
}

function dist2(a: LatLng, b: LatLng) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function pointToSegmentDist2(p: LatLng, a: LatLng, b: LatLng) {
  // Treat lat/lng as planar for UX (good enough at city scale)
  const ax = a[0], ay = a[1];
  const bx = b[0], by = b[1];
  const px = p[0], py = p[1];
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLen2 = abx * abx + aby * aby;
  if (abLen2 === 0) return dist2(p, a);
  let t = (apx * abx + apy * aby) / abLen2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

function insertPointIntoRing(points: LatLng[], p: LatLng): LatLng[] {
  // Allow any number of points. Also insert into the nearest edge for better boundary refinement.
  if (points.length < 2) return [...points, p];

  let bestIdx = points.length; // default append
  let bestD = Number.POSITIVE_INFINITY;

  // Consider segments (i -> i+1) and the closing segment (last -> first)
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const d = pointToSegmentDist2(p, a, b);
    if (d < bestD) {
      bestD = d;
      bestIdx = i + 1;
    }
  }

  return [...points.slice(0, bestIdx), p, ...points.slice(bestIdx)];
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

function defaultRectAroundCenter(center: LatLng): LatLng[] {
  const [lat, lng] = center;
  const dLat = 0.02;
  const dLng = 0.02;
  return [
    [lat - dLat, lng - dLng],
    [lat - dLat, lng + dLng],
    [lat + dLat, lng + dLng],
    [lat + dLat, lng - dLng],
  ];
}

/** E.164 to WhatsApp link: +97412345678 → 97412345678 */
function whatsappWaMe(e164: string): string {
  return `https://wa.me/${String(e164).replace(/\D/g, '')}`;
}

function geofencePointsToGeoJsonString(points: LatLng[]): string | null {
  if (points.length < 3) return null;
  const closed = [...points, points[0]];
  const geojson = {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [
        closed.map(([lat, lng]) => [lng, lat]),
      ],
    },
    properties: {},
  };
  return JSON.stringify(geojson);
}

function FitBoundsOnce({ points, center, fitKey }: { points: LatLng[]; center: LatLng; fitKey: string }) {
  const map = useMap();
  useEffect(() => {
    if (points.length >= 3) {
      map.fitBounds(points as any, { padding: [20, 20] });
    } else {
      map.setView(center as any, map.getZoom());
    }
    // Intentionally do NOT re-fit on points changes; managers want stable zoom while editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey]);
  return null;
}

function GeofenceEvents({ onAddPoint, addMode }: { onAddPoint: (p: LatLng) => void; addMode: boolean }) {
  useMapEvents({
    click(e) {
      // Avoid accidental point creation while panning/using the map:
      // - If "Add Points mode" is ON: click adds a point
      // - Otherwise: Shift+Click adds a point (desktop-friendly)
      const shift = (e.originalEvent as MouseEvent)?.shiftKey;
      if (addMode || shift) {
        onAddPoint([e.latlng.lat, e.latlng.lng]);
      }
    },
  });
  return null;
}

function DistrictEvents({ onAddPoint, addMode }: { onAddPoint: (p: LatLng) => void; addMode: boolean }) {
  useMapEvents({
    click(e) {
      const shift = (e.originalEvent as MouseEvent)?.shiftKey;
      if (addMode || shift) {
        onAddPoint([e.latlng.lat, e.latlng.lng]);
      }
    },
  });
  return null;
}

const ManagerDashboard = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [geofencePreviewLayer, setGeofencePreviewLayer] = useState<'street' | 'satellite'>('street');
  const [locations, setLocations] = useState<any[]>([]);
  const [pendingPins, setPendingPins] = useState<any[]>([]);
  const [allPins, setAllPins] = useState<any[]>([]);
  const [autoApproveAds, setAutoApproveAds] = useState<boolean>(false);
  const [settingsLoading, setSettingsLoading] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [editingPinStatus, setEditingPinStatus] = useState<{ pinId: number; status: string } | null>(null);
  const [selectedPinDetails, setSelectedPinDetails] = useState<any | null>(null);
  const [selectedPinLocation, setSelectedPinLocation] = useState<{ name_en: string; name_ar: string } | null>(null);
  const [pinDetailsLoading, setPinDetailsLoading] = useState(false);
  const [pinEditMode, setPinEditMode] = useState(false);
  const [pinEditForm, setPinEditForm] = useState({ developer_name: '', title: '', whatsapp_phone_e164: '' });
  const [pinEditSaving, setPinEditSaving] = useState(false);
  const [editingLocation, setEditingLocation] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    name_en: '',
    name_ar: '',
    type: 'map' as 'map' | 'image' | 'pdf' | 'svg',
    map_center_lat: 0,
    map_center_lng: 0,
    map_zoom: 12,
    image_url: '',
    geofence_border_color: '#0A0A0A',
    geofence_border_weight: 3,
    geofence_street_border_color: '#0A0A0A',
    geofence_street_border_weight: 3,
    geofence_street_border_dash: '',
    geofence_satellite_border_color: '#0A0A0A',
    geofence_satellite_border_weight: 3,
    geofence_satellite_border_dash: '',
  });
  const [editSaving, setEditSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [geofencePoints, setGeofencePoints] = useState<LatLng[]>([]);
  const [geofenceOriginal, setGeofenceOriginal] = useState<LatLng[]>([]);
  const [geofenceAddMode, setGeofenceAddMode] = useState(true);
  const [geofenceUndoStack, setGeofenceUndoStack] = useState<LatLng[][]>([]);
  const [editorTarget, setEditorTarget] = useState<'geofence' | 'district'>('geofence');
  const [districts, setDistricts] = useState<District[]>([]);
  const [activeDistrictId, setActiveDistrictId] = useState<string | null>(null);
  const [districtAddMode, setDistrictAddMode] = useState(true);
  const [districtError, setDistrictError] = useState<string | null>(null);
  const [districtUndoStacks, setDistrictUndoStacks] = useState<Record<string, LatLng[][]>>({});
  const [isCreatingLocation, setIsCreatingLocation] = useState(false);
  const [createForm, setCreateForm] = useState({ name_en: '', name_ar: '', type: 'map' as 'map' | 'image' | 'pdf' | 'svg' });
  const [createSaving, setCreateSaving] = useState(false);
  const [contactForm, setContactForm] = useState({
    why_we_built_en: '',
    why_we_built_ar: '',
    developer_about_en: '',
    developer_about_ar: '',
    developer_contact_phone: '',
    tab_label_en: 'Contact us',
    tab_label_ar: 'اتصل بنا',
  });
  const [contactPageSaving, setContactPageSaving] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        await axios.get('/api/manager/session');
        const [locsRes, pendingRes, allPinsRes, contactRes, settingsRes] = await Promise.all([
          axios.get('/api/locations'),
          axios.get('/api/pins/pending').catch(() => ({ data: [] })),
          axios.get('/api/pins/manager/pins').catch(() => ({ data: [] })),
          axios.get('/api/manager/contact-page').catch(() => ({ data: null })),
          axios.get('/api/manager/settings').catch(() => ({ data: { auto_approve_ads: false } })),
        ]);
        setLocations(locsRes.data);
        setPendingPins(pendingRes.data);
        setAllPins(allPinsRes.data);
        setAutoApproveAds(Boolean(settingsRes.data?.auto_approve_ads));
        setSettingsLoading(false);
        if (contactRes.data) {
          setContactForm({
            why_we_built_en: contactRes.data.why_we_built_en ?? '',
            why_we_built_ar: contactRes.data.why_we_built_ar ?? '',
            developer_about_en: contactRes.data.developer_about_en ?? '',
            developer_about_ar: contactRes.data.developer_about_ar ?? '',
            developer_contact_phone: contactRes.data.developer_contact_phone ?? '',
            tab_label_en: contactRes.data.tab_label_en ?? 'Contact us',
            tab_label_ar: contactRes.data.tab_label_ar ?? 'اتصل بنا',
          });
        }
      } catch (err) {
        navigate('/manager/login');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [navigate]);

  const updateAutoApproveAds = async (next: boolean) => {
    setAutoApproveAds(next);
    setSettingsLoading(true);
    try {
      await axios.put('/api/manager/settings', { auto_approve_ads: next });
    } catch (e) {
      // revert on failure
      setAutoApproveAds((prev) => !prev);
      alert('Failed to update settings');
    } finally {
      setSettingsLoading(false);
    }
  };

  const handleUpdatePinStatus = async (pinId: number, status: string) => {
    try {
      await axios.put(`/api/pins/${pinId}/status`, { status });
      setPendingPins(prev => prev.filter(p => p.id !== pinId));
      setAllPins(prev => prev.map(p => p.id === pinId ? { ...p, status } : p));
      setEditingPinStatus(null);
    } catch (err) {
      alert('Error updating status');
    }
  };

  const handleDeletePin = async (pinId: number) => {
    if (!window.confirm('Delete this pin? This cannot be undone.')) return;
    try {
      await axios.delete(`/api/pins/manager/${pinId}`);
      setAllPins(prev => prev.filter(p => p.id !== pinId));
      setPendingPins(prev => prev.filter(p => p.id !== pinId));
      setSelectedPinDetails(null);
      setSelectedPinLocation(null);
    } catch (err) {
      alert('Error deleting pin');
    }
  };

  const openPinDetails = async (listPin: any) => {
    setSelectedPinLocation({ name_en: listPin.location_name_en || '', name_ar: listPin.location_name_ar || '' });
    setPinDetailsLoading(true);
    setSelectedPinDetails(null);
    setPinEditMode(false);
    try {
      const res = await axios.get(`/api/pins/${listPin.id}`);
      setSelectedPinDetails(res.data);
      setPinEditForm({
        developer_name: res.data.developer_name || '',
        title: res.data.title || '',
        whatsapp_phone_e164: res.data.whatsapp_phone_e164 || res.data.owner_phone_e164 || '',
      });
    } catch (err) {
      alert('Failed to load pin details');
      setSelectedPinLocation(null);
    } finally {
      setPinDetailsLoading(false);
    }
  };

  const handleSavePinEdit = async () => {
    if (!selectedPinDetails) return;
    setPinEditSaving(true);
    try {
      await axios.put(`/api/pins/manager/${selectedPinDetails.id}`, {
        developer_name: pinEditForm.developer_name.trim() || undefined,
        title: pinEditForm.title.trim() || null,
        whatsapp_phone_e164: pinEditForm.whatsapp_phone_e164.trim() || null,
      });
      setSelectedPinDetails((p: any) => p ? { ...p, ...pinEditForm, developer_name: pinEditForm.developer_name.trim() || p.developer_name, title: pinEditForm.title.trim() || p.title, whatsapp_phone_e164: pinEditForm.whatsapp_phone_e164.trim() || p.whatsapp_phone_e164 } : null);
      setAllPins(prev => prev.map((p: any) => p.id === selectedPinDetails.id ? { ...p, developer_name: pinEditForm.developer_name.trim() || p.developer_name, title: pinEditForm.title.trim() || p.title, whatsapp_phone_e164: pinEditForm.whatsapp_phone_e164.trim() || p.whatsapp_phone_e164 } : p));
      setPinEditMode(false);
    } catch (err) {
      alert('Failed to update pin');
    } finally {
      setPinEditSaving(false);
    }
  };

  const handleDeleteLocation = async (id: number) => {
    if (!window.confirm('Are you sure?')) return;
    try {
      await axios.delete(`/api/locations/${id}`);
      setLocations(locations.filter(l => l.id !== id));
    } catch (err) {
      alert('Error deleting location');
    }
  };

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name_en.trim() || !createForm.name_ar.trim()) return;
    setCreateSaving(true);
    try {
      const payload: any = {
        name_en: createForm.name_en.trim(),
        name_ar: createForm.name_ar.trim(),
        type: createForm.type,
      };
      if (createForm.type === 'map') {
        payload.map_center_lat = 25.2854;
        payload.map_center_lng = 51.531;
        payload.map_zoom = 12;
      }
      const res = await axios.post('/api/locations', payload);
      const newId = res.data.id;
      // Refresh locations
      const locsRes = await axios.get('/api/locations');
      setLocations(locsRes.data);
      setIsCreatingLocation(false);
      setCreateForm({ name_en: '', name_ar: '', type: 'map' });
      // Open edit modal for further configuration
      const newLoc = locsRes.data.find((l: any) => l.id === newId);
      if (newLoc) openEditLocation(newLoc);
    } catch (err) {
      console.error(err);
      alert('Error creating location');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditLocation = (loc: any) => {
    setEditingLocation(loc);
    setGeofencePreviewLayer('street');
    const center: LatLng = [loc.map_center_lat ?? 25.2854, loc.map_center_lng ?? 51.531];
    const parsedPoints = safeParseGeofencePoints(loc.geofence_geojson);
    const initialPoints =
      (loc.type || 'map') === 'map'
        ? (parsedPoints.length >= 3 ? parsedPoints : defaultRectAroundCenter(center))
        : [];
    setGeofenceOriginal(initialPoints);
    setGeofencePoints(initialPoints);
    setGeofenceAddMode(true);
    setGeofenceUndoStack([]);
    const parsedDistricts = safeParseDistricts(loc.districts_geojson);
    setDistricts(parsedDistricts);
    setActiveDistrictId(parsedDistricts[0]?.id ?? null);
    setDistrictAddMode(true);
    setDistrictError(null);
    setDistrictUndoStacks({});
    setEditorTarget('geofence');
    setEditForm({
      name_en: loc.name_en || '',
      name_ar: loc.name_ar || '',
      type: loc.type || 'map',
      map_center_lat: loc.map_center_lat ?? 25.2854,
      map_center_lng: loc.map_center_lng ?? 51.531,
      map_zoom: loc.map_zoom ?? 12,
      image_url: loc.image_url || '',
      geofence_border_color: loc.geofence_border_color || '#0A0A0A',
      geofence_border_weight: typeof loc.geofence_border_weight === 'number' ? loc.geofence_border_weight : 3,
      geofence_street_border_color: loc.geofence_street_border_color || loc.geofence_border_color || '#0A0A0A',
      geofence_street_border_weight: typeof loc.geofence_street_border_weight === 'number'
        ? loc.geofence_street_border_weight
        : (typeof loc.geofence_border_weight === 'number' ? loc.geofence_border_weight : 3),
      geofence_street_border_dash: typeof loc.geofence_street_border_dash === 'string' ? loc.geofence_street_border_dash : '',
      geofence_satellite_border_color: loc.geofence_satellite_border_color || loc.geofence_border_color || '#0A0A0A',
      geofence_satellite_border_weight: typeof loc.geofence_satellite_border_weight === 'number'
        ? loc.geofence_satellite_border_weight
        : (typeof loc.geofence_border_weight === 'number' ? loc.geofence_border_weight : 3),
      geofence_satellite_border_dash: typeof loc.geofence_satellite_border_dash === 'string' ? loc.geofence_satellite_border_dash : '',
    });
  };

  const activeDistrict = useMemo(
    () => (activeDistrictId ? districts.find(d => d.id === activeDistrictId) ?? null : null),
    [districts, activeDistrictId],
  );

  const pushGeofenceUndo = (prev: LatLng[]) => {
    setGeofenceUndoStack(stack => [...stack, prev]);
  };

  const undoGeofence = () => {
    setGeofenceUndoStack(stack => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1];
      setGeofencePoints(prev);
      return stack.slice(0, -1);
    });
  };

  const pushDistrictUndo = (id: string, prev: LatLng[]) => {
    setDistrictUndoStacks(stacks => ({
      ...stacks,
      [id]: [...(stacks[id] ?? []), prev],
    }));
  };

  const undoDistrict = (id: string) => {
    setDistrictUndoStacks(stacks => {
      const stack = stacks[id] ?? [];
      if (stack.length === 0) return stacks;
      const prev = stack[stack.length - 1];
      setDistricts(ds => ds.map(d => d.id === id ? { ...d, points: prev } : d));
      return { ...stacks, [id]: stack.slice(0, -1) };
    });
  };

  const updateDistrict = (id: string, updater: (d: District) => District) => {
    setDistricts(prev => prev.map(d => (d.id === id ? updater(d) : d)));
  };

  const addDistrict = () => {
    const baseName = `District ${districts.length + 1}`;
    const id = `d-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const center: LatLng = [editForm.map_center_lat || 25.2854, editForm.map_center_lng || 51.531];
    const newDistrict: District = {
      id,
      name: baseName,
      color: '#22c55e',
      fillOpacity: 0.25,
      points: [],
    };
    // If we already have a geofence, pre-seed a small rectangle around center (only if it fits)
    const seed = defaultRectAroundCenter(center);
    if (geofencePoints.length >= 3 && seed.every(p => isPointInPolygon(p[0], p[1], geofencePoints))) {
      newDistrict.points = seed;
    }
    setDistricts(prev => [...prev, newDistrict]);
    setDistrictUndoStacks(stacks => ({ ...stacks, [id]: [] }));
    setActiveDistrictId(id);
    setEditorTarget('district');
    setDistrictAddMode(true);
    setDistrictError(null);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLocation) return;
    setEditSaving(true);
    try {
      const payload: any = {
        name_en: editForm.name_en,
        name_ar: editForm.name_ar,
        type: editForm.type,
        image_url: editForm.image_url,
      };
      if (editForm.type === 'map') {
        payload.map_center_lat = editForm.map_center_lat;
        payload.map_center_lng = editForm.map_center_lng;
        payload.map_zoom = editForm.map_zoom;
        payload.geofence_geojson = geofencePointsToGeoJsonString(geofencePoints);
        payload.districts_geojson = districtsToGeoJsonString(districts);
        payload.geofence_border_color = editForm.geofence_border_color || '#0A0A0A';
        payload.geofence_border_weight = Number.isFinite(editForm.geofence_border_weight)
          ? Math.max(1, Math.min(20, Number(editForm.geofence_border_weight)))
          : 3;
        // Per-layer styles (fallbacks are fine)
        payload.geofence_street_border_color = editForm.geofence_street_border_color || payload.geofence_border_color;
        payload.geofence_street_border_weight = Number.isFinite(editForm.geofence_street_border_weight)
          ? Math.max(1, Math.min(20, Number(editForm.geofence_street_border_weight)))
          : payload.geofence_border_weight;
        payload.geofence_street_border_dash = editForm.geofence_street_border_dash || '';

        payload.geofence_satellite_border_color = editForm.geofence_satellite_border_color || payload.geofence_border_color;
        payload.geofence_satellite_border_weight = Number.isFinite(editForm.geofence_satellite_border_weight)
          ? Math.max(1, Math.min(20, Number(editForm.geofence_satellite_border_weight)))
          : payload.geofence_border_weight;
        payload.geofence_satellite_border_dash = editForm.geofence_satellite_border_dash || '';
      }
      await axios.put(`/api/locations/${editingLocation.id}`, payload);
      setLocations(locations.map(l => l.id === editingLocation.id ? { ...l, ...payload } : l));
      setEditingLocation(null);
    } catch (err) {
      alert('Error updating location');
    } finally {
      setEditSaving(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingLocation) return;

    const formData = new FormData();
    formData.append('image', file);

    setImageUploading(true);
    try {
      const res = await axios.post(`/api/locations/${editingLocation.id}/image`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      setEditForm(f => ({ ...f, image_url: res.data.image_url }));
      setLocations(prev => prev.map(l => l.id === editingLocation.id ? { ...l, image_url: res.data.image_url } : l));
    } catch (err) {
      console.error(err);
      alert('Failed to upload image');
    } finally {
      setImageUploading(false);
    }
  };

  if (loading) return <div className="p-8 text-center font-bold">{t('loading')}</div>;

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-12">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-black uppercase tracking-tight">Manager Dashboard</h1>
        <button 
          onClick={async () => {
            await axios.post('/api/manager/logout').catch(() => undefined);
            navigate('/manager/login');
          }}
          className="brutal-btn bg-brutal-cream"
        >
          {t('logout')}
        </button>
      </div>

      {/* Locations Management */}
      <section className="space-y-6">
        <div className="flex justify-between items-center border-b-2 border-brutal-black pb-2">
          <h2 className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
            <Map /> Locations
          </h2>
          <button
            type="button"
            onClick={() => { setIsCreatingLocation(true); setCreateForm({ name_en: '', name_ar: '', type: 'map' }); }}
            className="brutal-btn bg-brutal-green flex items-center gap-2"
          >
            <Plus size={20} /> Add Location
          </button>
        </div>
        
        <div className="grid grid-cols-1 gap-4">
          {locations.map(loc => {
            const locPins = allPins.filter((p: any) => p.location_id === loc.id);
            return (
              <div key={loc.id} className="brutal-card bg-brutal-white">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex items-center gap-4">
                    <div className="p-2 border-2 border-brutal-black bg-brutal-cream">
                      {loc.type === 'map' ? <Map size={24} /> : <ImageIcon size={24} />}
                    </div>
                    <div>
                      <h3 className="text-xl font-bold">{loc.name_en} / {loc.name_ar}</h3>
                      <p className="text-sm text-brutal-black/60 uppercase font-bold">{loc.type}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditLocation(loc)}
                      className="p-2 border-2 border-brutal-black bg-brutal-blue text-brutal-white shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                      title="Edit location"
                    >
                      <Edit size={20} />
                    </button>
                    <button 
                      onClick={() => handleDeleteLocation(loc.id)}
                      className="p-2 border-2 border-brutal-black bg-red-500 text-brutal-white shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                    >
                      <Trash2 size={20} />
                    </button>
                  </div>
                </div>
                {/* Pins in this location */}
                {locPins.length > 0 && (
                  <div className="border-t-2 border-brutal-black/20 pt-3 mt-3 space-y-2">
                    <p className="text-xs font-black uppercase text-brutal-black/60">Pins ({locPins.length})</p>
                    {locPins.map((pin: any) => (
                      <div
                        key={pin.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openPinDetails(pin)}
                        onKeyDown={(e) => e.key === 'Enter' && openPinDetails(pin)}
                        className="flex justify-between items-center py-2 px-3 bg-brutal-cream border-2 border-brutal-black/20 cursor-pointer hover:bg-brutal-yellow/30 transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-mono text-brutal-black/60 mr-2">ID {pin.id}</span>
                          <span className="font-bold">{pin.title || pin.developer_name || '—'}</span>
                          <span className={`ml-2 text-xs font-bold uppercase px-1.5 py-0.5 border border-brutal-black ${
                            pin.status === 'active' ? 'bg-brutal-green/30' : pin.status === 'pending' ? 'bg-brutal-yellow/50' : 'bg-brutal-black/10'
                          }`}>
                            {pin.status}
                          </span>
                        </div>
                        <div className="flex gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                          {editingPinStatus?.pinId === pin.id ? (
                            <>
                              {(['active', 'hidden', 'pending'] as const).map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => handleUpdatePinStatus(pin.id, s)}
                                  className={`px-2 py-1 text-xs border-2 border-brutal-black font-bold uppercase ${
                                    pin.status === s ? 'bg-brutal-yellow shadow-none translate-x-[1px] translate-y-[1px]' : 'bg-brutal-white shadow-brutal-sm'
                                  }`}
                                >
                                  {s}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setEditingPinStatus(null)}
                                className="px-2 py-1 text-xs border-2 border-brutal-black font-bold bg-brutal-cream"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingPinStatus({ pinId: pin.id, status: pin.status })}
                                className="p-1.5 border-2 border-brutal-black bg-brutal-blue text-brutal-white shadow-brutal-sm"
                                title="Edit status"
                              >
                                <Edit size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePin(pin.id)}
                                className="p-1.5 border-2 border-brutal-black bg-red-500 text-brutal-white shadow-brutal-sm"
                                title="Delete pin"
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Create Location Modal */}
      {isCreatingLocation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brutal-black/40" onClick={() => setIsCreatingLocation(false)}>
          <div className="brutal-card bg-brutal-white w-full max-w-md max-h-[85vh] overflow-auto p-6 shadow-brutal" onClick={e => e.stopPropagation()}>
            <h3 className="text-xl font-black uppercase tracking-tight mb-4">New Location</h3>
            <form onSubmit={handleCreateLocation} className="space-y-4">
              <div>
                <label className="block text-sm font-bold uppercase mb-1">Name (English)</label>
                <input
                  type="text"
                  value={createForm.name_en}
                  onChange={e => setCreateForm(f => ({ ...f, name_en: e.target.value }))}
                  className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                  placeholder="e.g. The Pearl"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold uppercase mb-1">Name (Arabic)</label>
                <input
                  type="text"
                  value={createForm.name_ar}
                  onChange={e => setCreateForm(f => ({ ...f, name_ar: e.target.value }))}
                  className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                  placeholder="e.g. اللؤلؤة"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold uppercase mb-1">Type</label>
                <select
                  value={createForm.type}
                  onChange={e => setCreateForm(f => ({ ...f, type: e.target.value as 'map' | 'image' | 'pdf' | 'svg' }))}
                  className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                >
                  <option value="map">Map</option>
                  <option value="image">Image</option>
                  <option value="pdf">Enhanced PDF</option>
                  <option value="svg">Vector SVG (Best Quality)</option>
                </select>
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreatingLocation(false)}
                  className="brutal-btn bg-brutal-cream"
                >
                  Cancel
                </button>
                <button type="submit" disabled={createSaving} className="brutal-btn bg-brutal-green">
                  {createSaving ? 'Creating…' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Location Modal */}
      {editingLocation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brutal-black/40" onClick={() => setEditingLocation(null)}>
          <div className="brutal-card bg-brutal-white w-[96vw] max-w-6xl h-[92vh] max-h-[92vh] overflow-auto p-6 shadow-brutal" onClick={e => e.stopPropagation()}>
            <h3 className="text-xl font-black uppercase tracking-tight mb-4">Edit Location</h3>
            <form onSubmit={handleSaveLocation} className="space-y-4">
              <div>
                <label className="block text-sm font-bold uppercase mb-1">Name (English)</label>
                <input
                  type="text"
                  value={editForm.name_en}
                  onChange={e => setEditForm(f => ({ ...f, name_en: e.target.value }))}
                  className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold uppercase mb-1">Name (Arabic)</label>
                <input
                  type="text"
                  value={editForm.name_ar}
                  onChange={e => setEditForm(f => ({ ...f, name_ar: e.target.value }))}
                  className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold uppercase mb-1">Type</label>
                <select
                  value={editForm.type}
                  onChange={e => setEditForm(f => ({ ...f, type: e.target.value as 'map' | 'image' | 'pdf' | 'svg' }))}
                  className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                >
                  <option value="map">Map</option>
                  <option value="image">Image</option>
                  <option value="pdf">Enhanced PDF</option>
                  <option value="svg">Vector SVG (Best Quality)</option>
                </select>
              </div>
              {(editForm.type === 'image' || editForm.type === 'pdf' || editForm.type === 'svg') && (
                <div className="border-2 border-brutal-black bg-brutal-cream p-3 space-y-3">
                  <p className="font-black uppercase tracking-tight">
                    {editForm.type === 'pdf' ? 'Location PDF' : editForm.type === 'svg' ? 'Location SVG (Vector)' : 'Location Image'}
                  </p>
                  {editForm.image_url ? (
                    editForm.type === 'pdf' ? (
                      <div className="relative h-[500px] border-2 border-brutal-black bg-gray-100 overflow-hidden">
                        <TransformWrapper
                          initialScale={1}
                          minScale={0.5}
                          maxScale={10}
                          centerOnInit={true}
                          limitToBounds={false}
                        >
                          {({ zoomIn, zoomOut }) => (
                            <>
                              <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }} contentStyle={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <Document
                                  file={editForm.image_url}
                                  loading={<div className="font-bold p-4">Loading PDF...</div>}
                                  error={<div className="font-bold text-red-500 p-4">Failed to load PDF</div>}
                                >
                                  <Page 
                                    pageNumber={1} 
                                    renderMode="svg" 
                                    width={800}
                                    className="shadow-lg"
                                  />
                                </Document>
                              </TransformComponent>

                              {/* Floating zoom controls */}
                              <div className="absolute bottom-2 left-2 z-10 flex flex-col gap-2">
                                <button
                                  type="button"
                                  className="brutal-btn w-10 h-10 flex items-center justify-center bg-brutal-cream text-brutal-black"
                                  onClick={(e) => { e.stopPropagation(); zoomIn(0.3); }}
                                  title="Zoom in"
                                  aria-label="Zoom in"
                                >
                                  <span className="text-xl font-black leading-none">+</span>
                                </button>
                                <button
                                  type="button"
                                  className="brutal-btn w-10 h-10 flex items-center justify-center bg-brutal-cream text-brutal-black"
                                  onClick={(e) => { e.stopPropagation(); zoomOut(0.3); }}
                                  title="Zoom out"
                                  aria-label="Zoom out"
                                >
                                  <span className="text-2xl font-black leading-none -mt-[2px]">−</span>
                                </button>
                              </div>
                            </>
                          )}
                        </TransformWrapper>
                        <div className="absolute bottom-2 right-2 bg-black/50 text-white px-2 py-1 text-xs font-bold rounded pointer-events-none">
                          Scroll to Zoom • Drag to Pan
                        </div>
                      </div>
                    ) : editForm.type === 'svg' ? (
                      <div className="relative h-[500px] border-2 border-brutal-black bg-gray-100 overflow-hidden">
                        <TransformWrapper
                          initialScale={1}
                          minScale={0.5}
                          maxScale={50}
                          centerOnInit={true}
                          limitToBounds={false}
                        >
                          {({ zoomIn, zoomOut }) => (
                            <>
                              <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }} contentStyle={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {/* NOTE: Use <img> (not <object>) so wheel/drag events reach the zoom/pan wrapper */}
                                <img
                                  src={editForm.image_url}
                                  alt="Location SVG"
                                  className="shadow-lg block"
                                  draggable={false}
                                  style={{
                                    width: '100%',
                                    height: 'auto',
                                    minWidth: '600px',
                                    maxWidth: 'none',
                                    pointerEvents: 'none',
                                  }}
                                  onError={(e) => {
                                    // Show a simple fallback message if the SVG fails to load
                                    const el = e.currentTarget;
                                    el.alt = 'Failed to load SVG';
                                  }}
                                />
                              </TransformComponent>

                              {/* Floating zoom controls */}
                              <div className="absolute bottom-2 left-2 z-10 flex flex-col gap-2">
                                <button
                                  type="button"
                                  className="brutal-btn w-10 h-10 flex items-center justify-center bg-brutal-cream text-brutal-black"
                                  onClick={(e) => { e.stopPropagation(); zoomIn(0.3); }}
                                  title="Zoom in"
                                  aria-label="Zoom in"
                                >
                                  <span className="text-xl font-black leading-none">+</span>
                                </button>
                                <button
                                  type="button"
                                  className="brutal-btn w-10 h-10 flex items-center justify-center bg-brutal-cream text-brutal-black"
                                  onClick={(e) => { e.stopPropagation(); zoomOut(0.3); }}
                                  title="Zoom out"
                                  aria-label="Zoom out"
                                >
                                  <span className="text-2xl font-black leading-none -mt-[2px]">−</span>
                                </button>
                              </div>
                            </>
                          )}
                        </TransformWrapper>
                        <div className="absolute bottom-2 right-2 bg-black/50 text-white px-2 py-1 text-xs font-bold rounded pointer-events-none">
                          Scroll to Zoom • Drag to Pan • Infinite Resolution
                        </div>
                      </div>
                    ) : (
                      <div className="relative group">
                        <img 
                          src={editForm.image_url} 
                          alt="Location" 
                          className="w-full h-48 object-cover border-2 border-brutal-black"
                        />
                        <div className="absolute inset-0 bg-brutal-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <p className="text-brutal-white font-bold uppercase">Change Image</p>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="w-full h-48 border-2 border-dashed border-brutal-black flex flex-col items-center justify-center bg-brutal-white">
                      <ImageIcon size={48} className="text-brutal-black/20" />
                      <p className="text-sm font-bold text-brutal-black/40 uppercase mt-2">
                        No {editForm.type === 'pdf' ? 'PDF' : editForm.type === 'svg' ? 'SVG' : 'image'} uploaded
                      </p>
                    </div>
                  )}
                  <div>
                    <input
                      type="file"
                      accept={editForm.type === 'pdf' ? ".pdf" : editForm.type === 'svg' ? ".svg" : "image/*"}
                      onChange={handleImageUpload}
                      disabled={imageUploading}
                      className="hidden"
                      id="location-image-upload"
                    />
                    <label
                      htmlFor="location-image-upload"
                      className={`brutal-btn block text-center cursor-pointer ${imageUploading ? 'bg-brutal-cream' : 'bg-brutal-blue text-brutal-white'}`}
                    >
                      {imageUploading ? 'Uploading...' : editForm.image_url ? `Replace ${editForm.type === 'pdf' ? 'PDF' : editForm.type === 'svg' ? 'SVG' : 'Image'}` : `Upload ${editForm.type === 'pdf' ? 'PDF' : editForm.type === 'svg' ? 'SVG' : 'Image'}`}
                    </label>
                    <p className="text-[10px] font-bold text-brutal-black/60 uppercase mt-2">
                      {editForm.type === 'svg' ? 'SVG files provide infinite zoom without pixelation.' : editForm.type === 'pdf' ? 'PDFs are scanned and sanitized.' : 'Images are scanned and sanitized.'} Max 50MB.
                    </p>
                  </div>
                </div>
              )}
              {editForm.type === 'map' && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-bold uppercase mb-1">Map center lat</label>
                      <input
                        type="number"
                        step="any"
                        value={editForm.map_center_lat}
                        onChange={e => setEditForm(f => ({ ...f, map_center_lat: parseFloat(e.target.value) || 0 }))}
                        className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold uppercase mb-1">Map center lng</label>
                      <input
                        type="number"
                        step="any"
                        value={editForm.map_center_lng}
                        onChange={e => setEditForm(f => ({ ...f, map_center_lng: parseFloat(e.target.value) || 0 }))}
                        className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold uppercase mb-1">Map zoom</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={editForm.map_zoom}
                      onChange={e => setEditForm(f => ({ ...f, map_zoom: parseInt(e.target.value, 10) || 12 }))}
                      className="w-full px-3 py-2 border-2 border-brutal-black bg-brutal-cream font-medium"
                    />
                  </div>

                  <div className="border-2 border-brutal-black bg-brutal-cream p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div>
                        <p className="font-black uppercase tracking-tight">Geofence & Districts editor</p>
                        <p className="text-xs font-bold text-brutal-black/70">
                          Add points: click on the map (or Shift+Click). Drag points to move. Right-click a point to delete.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={`px-3 py-1 border-2 border-brutal-black font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px] ${
                            editorTarget === 'geofence' ? 'bg-brutal-yellow' : 'bg-brutal-white'
                          }`}
                          onClick={() => setEditorTarget('geofence')}
                          title="Edit main geofence"
                        >
                          Edit Geofence
                        </button>
                        <button
                          type="button"
                          className={`px-3 py-1 border-2 border-brutal-black font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px] ${
                            editorTarget === 'district' ? 'bg-brutal-yellow' : 'bg-brutal-white'
                          }`}
                          onClick={() => setEditorTarget('district')}
                          title="Edit districts"
                        >
                          Edit Districts
                        </button>
                        <button
                          type="button"
                          className={`px-3 py-1 border-2 border-brutal-black font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px] ${
                            (editorTarget === 'geofence' ? geofenceAddMode : districtAddMode) ? 'bg-brutal-yellow' : 'bg-brutal-white'
                          }`}
                          onClick={() => {
                            if (editorTarget === 'geofence') setGeofenceAddMode(v => !v);
                            else setDistrictAddMode(v => !v);
                          }}
                          title="Toggle add-points mode"
                        >
                          Add points: {(editorTarget === 'geofence' ? geofenceAddMode : districtAddMode) ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1 border-2 border-brutal-black bg-brutal-white font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                          onClick={() => {
                            if (editorTarget === 'geofence') undoGeofence();
                            else if (activeDistrict) undoDistrict(activeDistrict.id);
                          }}
                          disabled={editorTarget === 'geofence' ? geofenceUndoStack.length === 0 : !(activeDistrict && (districtUndoStacks[activeDistrict.id]?.length ?? 0) > 0)}
                          title="Undo last edit"
                        >
                          Undo
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1 border-2 border-brutal-black bg-brutal-white font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                          onClick={() => {
                            if (editorTarget === 'geofence') {
                              pushGeofenceUndo(geofencePoints);
                              setGeofencePoints(geofenceOriginal);
                            } else if (activeDistrict) {
                              pushDistrictUndo(activeDistrict.id, activeDistrict.points);
                              updateDistrict(activeDistrict.id, d => ({ ...d, points: [] }));
                            }
                          }}
                          title="Reset geofence to original"
                        >
                          {editorTarget === 'geofence' ? 'Reset' : 'Clear District'}
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1 border-2 border-brutal-black bg-red-500 text-brutal-white font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                          onClick={() => {
                            if (editorTarget === 'geofence') {
                              pushGeofenceUndo(geofencePoints);
                              setGeofencePoints([]);
                            }
                            else if (activeDistrict) {
                              const remaining = districts.filter(d => d.id !== activeDistrict.id);
                              setDistricts(remaining);
                              setActiveDistrictId(remaining[0]?.id ?? null);
                            }
                          }}
                          title="Clear all points"
                        >
                          {editorTarget === 'geofence' ? 'Clear' : 'Delete District'}
                        </button>
                      </div>
                    </div>

                    {/* Geofence border style */}
                    <div className="mb-3 border-2 border-brutal-black bg-brutal-white p-3">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <p className="text-xs font-black uppercase text-brutal-black/70">Geofence style per map layer</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setGeofencePreviewLayer('street')}
                            className={`px-3 py-1 border-2 border-brutal-black font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px] ${
                              geofencePreviewLayer === 'street' ? 'bg-brutal-yellow' : 'bg-brutal-white'
                            }`}
                          >
                            Street preview
                          </button>
                          <button
                            type="button"
                            onClick={() => setGeofencePreviewLayer('satellite')}
                            className={`px-3 py-1 border-2 border-brutal-black font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px] ${
                              geofencePreviewLayer === 'satellite' ? 'bg-brutal-yellow' : 'bg-brutal-white'
                            }`}
                          >
                            Satellite preview
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="border-2 border-brutal-black bg-brutal-cream p-3">
                          <p className="text-[10px] font-black uppercase text-brutal-black/70 mb-2">Street</p>
                          <div className="flex flex-wrap items-end gap-4">
                            <div>
                              <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">Color</label>
                              <input
                                type="color"
                                value={editForm.geofence_street_border_color || '#0A0A0A'}
                                onChange={(e) => setEditForm((f) => ({ ...f, geofence_street_border_color: e.target.value, geofence_border_color: e.target.value }))}
                                className="w-[120px] h-9 border-2 border-brutal-black bg-brutal-white"
                              />
                            </div>
                            <div className="min-w-[220px]">
                              <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">
                                Thickness ({editForm.geofence_street_border_weight || 3}px)
                              </label>
                              <input
                                type="range"
                                min={1}
                                max={20}
                                value={editForm.geofence_street_border_weight || 3}
                                onChange={(e) => {
                                  const v = parseInt(e.target.value, 10) || 3;
                                  setEditForm((f) => ({ ...f, geofence_street_border_weight: v, geofence_border_weight: v }));
                                }}
                                className="w-full"
                              />
                            </div>
                            <div className="min-w-[180px]">
                              <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">Border style</label>
                              <select
                                className="px-2 py-2 border-2 border-brutal-black bg-brutal-white font-bold text-sm w-full"
                                value={editForm.geofence_street_border_dash || ''}
                                onChange={(e) => setEditForm((f) => ({ ...f, geofence_street_border_dash: e.target.value }))}
                              >
                                <option value="">Solid</option>
                                <option value="6 6">Dashed</option>
                                <option value="2 6">Dotted</option>
                              </select>
                            </div>
                          </div>
                        </div>

                        <div className="border-2 border-brutal-black bg-brutal-cream p-3">
                          <p className="text-[10px] font-black uppercase text-brutal-black/70 mb-2">Satellite</p>
                          <div className="flex flex-wrap items-end gap-4">
                            <div>
                              <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">Color</label>
                              <input
                                type="color"
                                value={editForm.geofence_satellite_border_color || '#0A0A0A'}
                                onChange={(e) => setEditForm((f) => ({ ...f, geofence_satellite_border_color: e.target.value }))}
                                className="w-[120px] h-9 border-2 border-brutal-black bg-brutal-white"
                              />
                            </div>
                            <div className="min-w-[220px]">
                              <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">
                                Thickness ({editForm.geofence_satellite_border_weight || 3}px)
                              </label>
                              <input
                                type="range"
                                min={1}
                                max={20}
                                value={editForm.geofence_satellite_border_weight || 3}
                                onChange={(e) => {
                                  const v = parseInt(e.target.value, 10) || 3;
                                  setEditForm((f) => ({ ...f, geofence_satellite_border_weight: v }));
                                }}
                                className="w-full"
                              />
                            </div>
                            <div className="min-w-[180px]">
                              <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">Border style</label>
                              <select
                                className="px-2 py-2 border-2 border-brutal-black bg-brutal-white font-bold text-sm w-full"
                                value={editForm.geofence_satellite_border_dash || ''}
                                onChange={(e) => setEditForm((f) => ({ ...f, geofence_satellite_border_dash: e.target.value }))}
                              >
                                <option value="">Solid</option>
                                <option value="6 6">Dashed</option>
                                <option value="2 6">Dotted</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* District controls */}
                    <div className="mb-3 border-2 border-brutal-black bg-brutal-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-black uppercase text-brutal-black/70">Districts</span>
                          <button
                            type="button"
                            className="px-3 py-1 border-2 border-brutal-black bg-brutal-green text-brutal-white font-black uppercase shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                            onClick={addDistrict}
                            title="Add a new district polygon"
                          >
                            + Add District
                          </button>
                          <select
                            value={activeDistrictId ?? ''}
                            onChange={(e) => {
                              setActiveDistrictId(e.target.value || null);
                              setEditorTarget('district');
                              setDistrictError(null);
                            }}
                            className="px-2 py-1 border-2 border-brutal-black bg-brutal-cream font-bold text-sm"
                          >
                            <option value="">(none selected)</option>
                            {districts.map(d => (
                              <option key={d.id} value={d.id}>{d.name || 'District'}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {activeDistrict ? (
                        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">Label</label>
                            <input
                              type="text"
                              value={activeDistrict.name}
                              onChange={(e) => updateDistrict(activeDistrict.id, d => ({ ...d, name: e.target.value }))}
                              className="w-full px-2 py-1 border-2 border-brutal-black bg-brutal-cream font-bold text-sm"
                              placeholder="District 1"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">Color</label>
                            <input
                              type="color"
                              value={activeDistrict.color}
                              onChange={(e) => updateDistrict(activeDistrict.id, d => ({ ...d, color: e.target.value }))}
                              className="w-full h-9 border-2 border-brutal-black bg-brutal-cream"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-brutal-black/70 mb-1">Opacity ({Math.round(activeDistrict.fillOpacity * 100)}%)</label>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={Math.round(activeDistrict.fillOpacity * 100)}
                              onChange={(e) => updateDistrict(activeDistrict.id, d => ({ ...d, fillOpacity: Math.max(0, Math.min(1, Number(e.target.value) / 100)) }))}
                              className="w-full"
                            />
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs font-bold text-brutal-black/60 uppercase">
                          Add/select a district to edit its inner polygon.
                        </p>
                      )}

                      {districtError && (
                        <p className="mt-2 text-xs font-black uppercase text-red-600">
                          {districtError}
                        </p>
                      )}
                    </div>

                    <div className="border-2 border-brutal-black bg-brutal-white">
                      <MapContainer
                        center={[editForm.map_center_lat || 25.2854, editForm.map_center_lng || 51.531]}
                        zoom={editForm.map_zoom || 12}
                        className="w-full"
                        style={{ height: 560 }}
                      >
                        {geofencePreviewLayer === 'street' ? (
                          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                        ) : (
                          <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />
                        )}
                        <FitBoundsOnce
                          points={geofencePoints}
                          center={[editForm.map_center_lat || 25.2854, editForm.map_center_lng || 51.531]}
                          fitKey={String(editingLocation.id)}
                        />
                        {editorTarget === 'geofence' ? (
                          <GeofenceEvents
                            addMode={geofenceAddMode}
                            onAddPoint={(p) => {
                              setGeofencePoints(prev => {
                                pushGeofenceUndo(prev);
                                return insertPointIntoRing(prev, p);
                              });
                            }}
                          />
                        ) : (
                          <DistrictEvents
                            addMode={districtAddMode}
                            onAddPoint={(p) => {
                              setDistrictError(null);
                              if (!activeDistrict) return;
                              if (geofencePoints.length >= 3 && !isPointInPolygon(p[0], p[1], geofencePoints)) {
                                setDistrictError('District points must be inside the main geofence.');
                                return;
                              }
                              pushDistrictUndo(activeDistrict.id, activeDistrict.points);
                              updateDistrict(activeDistrict.id, d => ({ ...d, points: insertPointIntoRing(d.points, p) }));
                            }}
                          />
                        )}

                        {geofencePoints.length >= 3 && (
                          <Polygon
                            positions={geofencePoints as any}
                            pathOptions={{
                              color:
                                geofencePreviewLayer === 'satellite'
                                  ? (editForm.geofence_satellite_border_color || editForm.geofence_border_color || '#0A0A0A')
                                  : (editForm.geofence_street_border_color || editForm.geofence_border_color || '#0A0A0A'),
                              weight:
                                geofencePreviewLayer === 'satellite'
                                  ? (Number.isFinite(editForm.geofence_satellite_border_weight) ? editForm.geofence_satellite_border_weight : (Number.isFinite(editForm.geofence_border_weight) ? editForm.geofence_border_weight : 3))
                                  : (Number.isFinite(editForm.geofence_street_border_weight) ? editForm.geofence_street_border_weight : (Number.isFinite(editForm.geofence_border_weight) ? editForm.geofence_border_weight : 3)),
                              dashArray:
                                geofencePreviewLayer === 'satellite'
                                  ? (editForm.geofence_satellite_border_dash || undefined)
                                  : (editForm.geofence_street_border_dash || undefined),
                              fillColor: '#F59E0B',
                              fillOpacity: 0.25,
                            }}
                          />
                        )}

                        {/* Render districts */}
                        {districts.map(d => (
                          d.points.length >= 3 ? (
                            <Polygon
                              key={d.id}
                              positions={d.points as any}
                              pathOptions={{
                                color: d.color,
                                weight: d.id === activeDistrictId ? 4 : 3,
                                fillColor: d.color,
                                fillOpacity: d.fillOpacity,
                              }}
                              eventHandlers={{
                                click: () => {
                                  setActiveDistrictId(d.id);
                                  setEditorTarget('district');
                                  setDistrictError(null);
                                },
                              }}
                            />
                          ) : null
                        ))}

                        {/* District labels */}
                        {districts.map(d => {
                          if (!d.name || d.points.length < 3) return null;
                          const c = polygonCentroid(d.points);
                          if (!c) return null;
                          const icon = L.divIcon({
                            className: '',
                            // Center the label at the marker position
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
                            />
                          );
                        })}

                        {/* Vertex markers (only for currently edited target to avoid clutter) */}
                        {editorTarget === 'geofence' ? (
                          geofencePoints.map((p, idx) => (
                            <Marker
                              key={`geofence-${p[0]}-${p[1]}-${idx}`}
                              position={p as any}
                              draggable
                              eventHandlers={{
                                dragend: (e) => {
                                  const ll = (e.target as any).getLatLng();
                                  setGeofencePoints(prev => {
                                    pushGeofenceUndo(prev);
                                    return prev.map((pt, i) => i === idx ? [ll.lat, ll.lng] : pt);
                                  });
                                },
                                contextmenu: () => {
                                  setGeofencePoints(prev => {
                                    pushGeofenceUndo(prev);
                                    return prev.filter((_, i) => i !== idx);
                                  });
                                },
                              }}
                            />
                          ))
                        ) : activeDistrict ? (
                          activeDistrict.points.map((p, idx) => (
                            <Marker
                              key={`district-${activeDistrict.id}-${p[0]}-${p[1]}-${idx}`}
                              position={p as any}
                              draggable
                              eventHandlers={{
                                dragend: (e) => {
                                  setDistrictError(null);
                                  const ll = (e.target as any).getLatLng();
                                  const next: LatLng = [ll.lat, ll.lng];
                                  if (geofencePoints.length >= 3 && !isPointInPolygon(next[0], next[1], geofencePoints)) {
                                    setDistrictError('District points must be inside the main geofence.');
                                    return;
                                  }
                                  pushDistrictUndo(activeDistrict.id, activeDistrict.points);
                                  updateDistrict(activeDistrict.id, d => ({
                                    ...d,
                                    points: d.points.map((pt, i) => i === idx ? next : pt),
                                  }));
                                },
                                contextmenu: () => {
                                  pushDistrictUndo(activeDistrict.id, activeDistrict.points);
                                  updateDistrict(activeDistrict.id, d => ({ ...d, points: d.points.filter((_, i) => i !== idx) }));
                                },
                              }}
                            />
                          ))
                        ) : null}
                      </MapContainer>
                    </div>

                    <p className="mt-2 text-xs font-bold text-brutal-black/70">
                      Tip: keep at least 3 points for a valid polygon.
                    </p>
                  </div>
                </>
              )}
              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setEditingLocation(null)}
                  className="brutal-btn bg-brutal-cream"
                >
                  Cancel
                </button>
                <button type="submit" disabled={editSaving} className="brutal-btn bg-brutal-green">
                  {editSaving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contact page content (manager-editable) */}
      <section className="space-y-6">
        <div className="flex justify-between items-center border-b-2 border-brutal-black pb-2">
          <h2 className="text-xl font-black uppercase tracking-tight">Contact page</h2>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setContactPageSaving(true);
            try {
              await axios.put('/api/manager/contact-page', {
                why_we_built_en: contactForm.why_we_built_en,
                why_we_built_ar: contactForm.why_we_built_ar,
                developer_about_en: contactForm.developer_about_en,
                developer_about_ar: contactForm.developer_about_ar,
                developer_contact_phone: contactForm.developer_contact_phone.trim() || null,
                tab_label_en: contactForm.tab_label_en,
                tab_label_ar: contactForm.tab_label_ar,
              });
              alert('Contact page saved.');
            } catch (err) {
              alert('Failed to save contact page.');
            } finally {
              setContactPageSaving(false);
            }
          }}
          className="brutal-card bg-brutal-cream space-y-6"
        >
          <div>
            <p className="text-sm font-black uppercase text-brutal-black/70 mb-2">Tab label (header)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase mb-1">English</label>
                <input
                  type="text"
                  className="brutal-input w-full"
                  value={contactForm.tab_label_en}
                  onChange={(e) => setContactForm((f) => ({ ...f, tab_label_en: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase mb-1">العربية</label>
                <input
                  type="text"
                  className="brutal-input w-full"
                  value={contactForm.tab_label_ar}
                  onChange={(e) => setContactForm((f) => ({ ...f, tab_label_ar: e.target.value }))}
                />
              </div>
            </div>
          </div>
          <div>
            <p className="text-sm font-black uppercase text-brutal-black/70 mb-2">Section 1: Why we built this website</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase mb-1">English</label>
                <textarea
                  className="brutal-input w-full min-h-[120px]"
                  value={contactForm.why_we_built_en}
                  onChange={(e) => setContactForm((f) => ({ ...f, why_we_built_en: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase mb-1">العربية</label>
                <textarea
                  className="brutal-input w-full min-h-[120px]"
                  value={contactForm.why_we_built_ar}
                  onChange={(e) => setContactForm((f) => ({ ...f, why_we_built_ar: e.target.value }))}
                />
              </div>
            </div>
          </div>
          <div>
            <p className="text-sm font-black uppercase text-brutal-black/70 mb-2">Section 2: About the developer & contact</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase mb-1">English</label>
                <textarea
                  className="brutal-input w-full min-h-[120px]"
                  value={contactForm.developer_about_en}
                  onChange={(e) => setContactForm((f) => ({ ...f, developer_about_en: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase mb-1">العربية</label>
                <textarea
                  className="brutal-input w-full min-h-[120px]"
                  value={contactForm.developer_about_ar}
                  onChange={(e) => setContactForm((f) => ({ ...f, developer_about_ar: e.target.value }))}
                />
              </div>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-bold uppercase mb-1">Developer contact phone (E.164, for violations/problems)</label>
              <input
                type="tel"
                className="brutal-input w-full font-mono"
                placeholder="+97412345678"
                value={contactForm.developer_contact_phone}
                onChange={(e) => setContactForm((f) => ({ ...f, developer_contact_phone: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="brutal-btn bg-brutal-green" disabled={contactPageSaving}>
              {contactPageSaving ? t('loading') : t('save')}
            </button>
          </div>
        </form>
      </section>

      {/* Moderation Queue */}
      <section className="space-y-6">
        <div className="flex justify-between items-center border-b-2 border-brutal-black pb-2">
          <h2 className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
            <ShieldAlert /> Moderation Queue
          </h2>
        </div>

        {/* Ads approval mode */}
        <div className="brutal-card bg-brutal-cream">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <p className="text-sm font-black uppercase tracking-tight">{t('auto_approve_ads')}</p>
              <p className="text-xs font-bold text-brutal-black/70 mt-1">{t('auto_approve_ads_desc')}</p>
            </div>
            <button
              type="button"
              disabled={settingsLoading}
              onClick={() => updateAutoApproveAds(!autoApproveAds)}
              className={`brutal-btn ${autoApproveAds ? 'bg-brutal-green' : 'bg-brutal-yellow'} disabled:opacity-60`}
            >
              {settingsLoading ? 'Saving…' : autoApproveAds ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
        
        {pendingPins.length === 0 ? (
          <p className="font-bold italic text-brutal-black/60">No pending pins to moderate.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {pendingPins.map(pin => (
              <div key={pin.id} className="brutal-card flex justify-between items-center bg-brutal-cream">
                <div>
                  <h3 className="text-xl font-bold">{pin.title || pin.developer_name}</h3>
                  <p className="text-sm">By: {pin.developer_name} ({pin.owner_phone_e164})</p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleUpdatePinStatus(pin.id, 'active')}
                    className="p-2 border-2 border-brutal-black bg-brutal-green shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                  >
                    <Check size={20} />
                  </button>
                  <button 
                    onClick={() => handleUpdatePinStatus(pin.id, 'hidden')}
                    className="p-2 border-2 border-brutal-black bg-red-500 text-brutal-white shadow-brutal-sm active:shadow-none active:translate-x-[1px] active:translate-y-[1px]"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pin Details Modal (manager view) */}
      {(selectedPinDetails !== null || pinDetailsLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brutal-black/40" onClick={() => { if (!pinDetailsLoading) { setSelectedPinDetails(null); setSelectedPinLocation(null); } }}>
          <div className="bg-brutal-white border-2 border-brutal-black shadow-brutal-lg w-full max-w-lg max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b-2 border-brutal-black flex justify-between items-center bg-brutal-yellow flex-shrink-0">
              <h3 className="text-lg font-black uppercase tracking-tight">Pin details</h3>
              <button
                type="button"
                onClick={() => { setSelectedPinDetails(null); setSelectedPinLocation(null); }}
                className="p-1 border-2 border-brutal-black bg-brutal-white shadow-brutal-sm"
              >
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {pinDetailsLoading ? (
                <div className="flex justify-center py-12">
                  <p className="font-bold">{t('loading')}</p>
                </div>
              ) : selectedPinDetails ? (
                <>
                  {selectedPinLocation && (
                    <div>
                      <p className="text-xs font-bold uppercase text-brutal-black/60">Location</p>
                      <p className="font-black">{selectedPinLocation.name_en} / {selectedPinLocation.name_ar}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-bold uppercase text-brutal-black/60">Pin ID</p>
                    <p className="font-mono font-bold">{selectedPinDetails.id}</p>
                  </div>
                  {pinEditMode ? (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold uppercase text-brutal-black/60 mb-1">{t('developer')}</label>
                        <input
                          type="text"
                          className="brutal-input w-full"
                          value={pinEditForm.developer_name}
                          onChange={e => setPinEditForm(f => ({ ...f, developer_name: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-brutal-black/60 mb-1">Title</label>
                        <input
                          type="text"
                          className="brutal-input w-full"
                          value={pinEditForm.title}
                          onChange={e => setPinEditForm(f => ({ ...f, title: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-brutal-black/60 mb-1">WhatsApp number (E.164)</label>
                        <input
                          type="tel"
                          className="brutal-input w-full font-mono"
                          placeholder="+97412345678"
                          value={pinEditForm.whatsapp_phone_e164}
                          onChange={e => setPinEditForm(f => ({ ...f, whatsapp_phone_e164: e.target.value }))}
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <p className="text-xs font-bold uppercase text-brutal-black/60">{t('developer')}</p>
                        <p className="font-black">{selectedPinDetails.developer_name || '—'}</p>
                      </div>
                      {(selectedPinDetails.title != null && selectedPinDetails.title !== '') && (
                        <div>
                          <p className="text-xs font-bold uppercase text-brutal-black/60">Title</p>
                          <p className="font-bold">{selectedPinDetails.title}</p>
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-bold uppercase text-brutal-black/60">Status</p>
                        <span className={`inline-block text-xs font-bold uppercase px-2 py-1 border-2 border-brutal-black ${
                          selectedPinDetails.status === 'active' ? 'bg-brutal-green/30' : selectedPinDetails.status === 'pending' ? 'bg-brutal-yellow/50' : 'bg-brutal-black/10'
                        }`}>
                          {selectedPinDetails.status}
                        </span>
                      </div>
                      {selectedPinDetails.owner_phone_e164 && (
                        <div className="flex items-center gap-2">
                          <Phone size={18} className="flex-shrink-0" />
                          <div>
                            <p className="text-xs font-bold uppercase text-brutal-black/60">{t('phone')}</p>
                            <a href={`tel:${selectedPinDetails.owner_phone_e164}`} className="font-bold font-mono text-brutal-black hover:underline">
                              {selectedPinDetails.owner_phone_e164}
                            </a>
                          </div>
                        </div>
                      )}
                      {(selectedPinDetails.whatsapp_phone_e164 || selectedPinDetails.owner_phone_e164) && (
                        <a
                          href={whatsappWaMe(selectedPinDetails.whatsapp_phone_e164 || selectedPinDetails.owner_phone_e164)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-3 py-2 border-2 border-brutal-black bg-[#25D366] text-brutal-black font-bold shadow-brutal-sm"
                        >
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                          WhatsApp
                        </a>
                      )}
                    </>
                  )}
                  {selectedPinDetails.properties?.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-sm font-black uppercase border-b-2 border-brutal-black pb-1">{t('properties')}</h4>
                      {selectedPinDetails.properties.map((prop: any) => (
                        <div key={prop.id} className="p-3 border-2 border-brutal-black bg-brutal-cream">
                          <div className="flex justify-between items-start mb-2">
                            <span className="bg-brutal-blue px-2 py-0.5 border-2 border-brutal-black text-xs font-black uppercase">
                              {t(prop.property_type)}
                            </span>
                            <span className="font-black">
                              {prop.price_on_ask || prop.price === 0
                                ? t('price_on_ask')
                                : `${prop.price?.toLocaleString()} ${prop.currency || 'QAR'}`}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-y-1 text-sm">
                            <span><span className="font-bold">{t('bedrooms')}:</span> {prop.bedrooms}</span>
                            <span><span className="font-bold">{t('size')}:</span> {prop.size_sqm}</span>
                            <span><span className="font-bold">{t('level')}:</span> {/^[0-5]$/.test(String(prop.level)) ? t(`level_${prop.level}`) : prop.level}</span>
                            <span><span className="font-bold">{t('finished_status')}:</span> {t(prop.finished_status)}</span>
                          </div>
                          {prop.notes && (
                            <p className="mt-2 text-xs border-t border-brutal-black/20 pt-2">{prop.notes}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </div>
            {selectedPinDetails && (
              <div className="p-4 border-t-2 border-brutal-black bg-brutal-cream flex flex-wrap gap-2 flex-shrink-0">
                {pinEditMode ? (
                  <>
                    <button type="button" onClick={handleSavePinEdit} disabled={pinEditSaving} className="brutal-btn bg-brutal-green">
                      {pinEditSaving ? 'Saving…' : 'Save'}
                    </button>
                    <button type="button" onClick={() => setPinEditMode(false)} className="brutal-btn bg-brutal-cream">Cancel</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => setPinEditMode(true)} className="brutal-btn bg-brutal-blue">Edit details</button>
                    <span className="text-xs font-bold uppercase text-brutal-black/60 self-center w-full mt-1">Change status</span>
                    {(['active', 'hidden', 'pending'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => { handleUpdatePinStatus(selectedPinDetails.id, s); setSelectedPinDetails((p: any) => p ? { ...p, status: s } : null); }}
                        className={`px-3 py-1.5 text-sm border-2 border-brutal-black font-bold uppercase ${
                          selectedPinDetails.status === s ? 'bg-brutal-yellow shadow-none translate-x-[1px] translate-y-[1px]' : 'bg-brutal-white shadow-brutal-sm'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                    <button type="button" onClick={() => handleDeletePin(selectedPinDetails.id)} className="brutal-btn bg-red-500 text-brutal-white">
                      Delete pin
                    </button>
                    <button type="button" onClick={() => { setSelectedPinDetails(null); setSelectedPinLocation(null); }} className="brutal-btn bg-brutal-cream ml-auto">
                      Close
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ManagerDashboard;
