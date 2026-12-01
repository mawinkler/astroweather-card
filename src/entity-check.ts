import type { TranslationKey } from "./localize";

const ATTRIBUTION_PREFIX = "Powered by Met.no";

// Tells whether an entity belongs to AstroWeather. The entity ID says nothing about
// this, users can rename it (e.g. weather.back_garden_astroweather).
//
// The entity registry tells reliably whether an entity belongs to AstroWeather. The
// attribution is only a fallback: Home Assistant leaves it out while an entity is
// unavailable.
export function isAstroWeatherEntity(hass: any, entityId: string): boolean {
  const platform = hass?.entities?.[entityId]?.platform;
  if (platform) {
    return platform === "astroweather";
  }
  const attribution = hass?.states?.[entityId]?.attributes?.attribution;
  return typeof attribution === "string" && attribution.startsWith(ATTRIBUTION_PREFIX);
}

// Returns the AstroWeather weather entities.
export function astroWeatherEntities(hass: any, entityIds: string[]): string[] {
  return entityIds.filter(
    (e) => e.startsWith("weather.") && isAstroWeatherEntity(hass, e)
  );
}

// Returns the error to show for the configured entity, or undefined if it can be rendered.
export function checkEntity(hass: any, entityId: string): TranslationKey | undefined {
  const stateObj = hass?.states?.[entityId];
  if (!stateObj) {
    return "error.entity_not_available";
  }
  if (!isAstroWeatherEntity(hass, entityId)) {
    return "error.not_astroweather";
  }
  if (stateObj.state === "unavailable") {
    return "error.entity_unavailable";
  }
  return undefined;
}
