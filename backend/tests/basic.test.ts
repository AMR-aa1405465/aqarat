import { describe, it, expect } from 'vitest';
import { isPointInGeoFence } from '../src/geo/validation';
import { normalizePhone, getOwnerSecret } from '../src/auth/utils';

describe('Geo Validation', () => {
  const geojson = JSON.stringify({
    type: "Feature",
    geometry: {
      type: "Polygon",
      coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]
    }
  });

  it('should validate point inside polygon', () => {
    expect(isPointInGeoFence(5, 5, geojson)).toBe(true);
  });

  it('should invalidate point outside polygon', () => {
    expect(isPointInGeoFence(15, 15, geojson)).toBe(false);
  });
});

describe('Auth Utils', () => {
  it('should normalize phone numbers', () => {
    expect(normalizePhone('+974 1234 5678')).toBe('+97412345678');
    expect(normalizePhone('12345678')).toBe(null); // No country code
  });

  it('should create canonical owner secret', () => {
    expect(getOwnerSecret('+97412345678', '1234')).toBe('+97412345678:1234');
  });
});
