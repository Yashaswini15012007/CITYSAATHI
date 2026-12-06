export const env = {
  appName: import.meta.env.VITE_APP_NAME || "CitySaathi",
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "",
  defaultCity: import.meta.env.VITE_DEFAULT_CITY || "Chennai",
  mapTileUrl:
    import.meta.env.VITE_MAP_TILE_URL ||
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  mapAttribution:
    import.meta.env.VITE_MAP_ATTRIBUTION ||
    "&copy; OpenStreetMap contributors",
} as const;
