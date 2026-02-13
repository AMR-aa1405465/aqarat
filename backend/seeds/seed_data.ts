import type { Knex } from "knex";
import argon2 from "argon2";

export async function seed(knex: Knex): Promise<void> {
  // Deletes ALL existing entries
  await knex("properties").del();
  await knex("pins").del();
  await knex("locations").del();
  await knex("managers").del();

  // Default manager for development: username "admin", password "admin123"
  const managerHash = await argon2.hash("admin123");
  await knex("managers").insert({
    username: "admin",
    password_hash: managerHash,
  });

  // Inserts seed entries
  const [dohaId] = await knex("locations").insert({
    name_en: "Doha",
    name_ar: "الدوحة",
    type: "map",
    map_center_lat: 25.2854,
    map_center_lng: 51.531,
    map_zoom: 12,
    geofence_geojson: JSON.stringify({
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [51.4, 25.2],
            [51.7, 25.2],
            [51.7, 25.4],
            [51.4, 25.4],
            [51.4, 25.2],
          ],
        ],
      },
    }),
  }).returning('id');

  const [pearlId] = await knex("locations").insert({
    name_en: "The Pearl",
    name_ar: "اللؤلؤة",
    type: "image",
    image_url: "/uploads/pearl_map.jpg",
  }).returning('id');

  const ownerHash = await argon2.hash("+97412345678:1234");

  const [pin1Id] = await knex("pins").insert({
    location_id: dohaId.id || dohaId,
    mode: "map",
    lat: 25.2867,
    lng: 51.5333,
    title: "West Bay Tower",
    developer_name: "Qatar Real Estate",
    offers_text: "1 month free",
    owner_auth_hash: ownerHash,
    owner_phone_e164: "+97412345678",
    status: "active",
  }).returning('id');

  await knex("properties").insert([
    {
      pin_id: pin1Id.id || pin1Id,
      property_type: "apartment",
      price: 8000,
      size_sqm: 120,
      level: "15",
      bedrooms: 2,
      bathrooms: 2,
      finished_status: "finished",
      installment_available: true,
      notes: "Sea view",
    },
    {
      pin_id: pin1Id.id || pin1Id,
      property_type: "penthouse",
      price: 15000,
      size_sqm: 300,
      level: "40",
      bedrooms: 4,
      bathrooms: 4,
      finished_status: "finished",
      installment_available: false,
      notes: "Luxury",
    },
  ]);
}
