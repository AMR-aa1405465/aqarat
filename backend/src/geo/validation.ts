import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point, polygon as turfPolygon } from '@turf/helpers';

export function isPointInGeoFence(lat: number, lng: number, geojsonString: string): boolean {
  try {
    const geojson = JSON.parse(geojsonString);
    const pt = point([lng, lat]); // turf uses [lng, lat]
    
    // Support both Feature and Geometry
    const poly = geojson.type === 'Feature' ? geojson.geometry : geojson;
    
    if (poly.type !== 'Polygon') return false;
    
    return booleanPointInPolygon(pt, turfPolygon(poly.coordinates));
  } catch (error) {
    console.error('GeoFence validation error:', error);
    return false;
  }
}

export function isPointInImageBounds(x: number, y: number): boolean {
  return x >= 0 && x <= 1 && y >= 0 && y <= 1;
}
