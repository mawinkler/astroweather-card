// Values that the modern layout can show as tiles. Shared by the card and
// its editor.
export const TILE_KEYS = [
  "condition",
  "cloudless",
  "seeing",
  "transparency",
  "wind",
  "temperature",
  "dewpoint",
  "humidity",
  "precipitation",
  "lifted_index",
] as const;

export type TileKey = (typeof TILE_KEYS)[number];

export const DEFAULT_TILES: TileKey[] = [
  "cloudless",
  "seeing",
  "transparency",
  "wind",
];

// Configured tiles, or the defaults. Unknown keys are dropped.
export function configuredTiles(config: Record<string, any>): TileKey[] {
  if (!Array.isArray(config?.tiles)) return DEFAULT_TILES;
  return config.tiles.filter((key) =>
    (TILE_KEYS as readonly string[]).includes(key)
  );
}
