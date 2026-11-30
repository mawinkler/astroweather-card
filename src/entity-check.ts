import type { TranslationKey } from "./localize";

const ATTRIBUTION_PREFIX = "Powered by Met.no";

// Returns the error to show for the configured entity, or undefined if it can be rendered.
//
// The entity registry tells reliably whether an entity belongs to AstroWeather. The
// attribution is only a fallback: Home Assistant leaves it out while an entity is
// unavailable, so checking it alone reports unavailable AstroWeather entities as
// "not an AstroWeather entity".
export function checkEntity(hass: any, entityId: string): TranslationKey | undefined {
  const stateObj = hass?.states?.[entityId];
  if (!stateObj) {
    return "error.entity_not_available";
  }

  const platform = hass.entities?.[entityId]?.platform;
  const isAstroWeather = platform
    ? platform === "astroweather"
    : Boolean(stateObj.attributes?.attribution?.startsWith(ATTRIBUTION_PREFIX));
  if (!isAstroWeather) {
    return "error.not_astroweather";
  }

  if (stateObj.state === "unavailable") {
    return "error.entity_unavailable";
  }
  return undefined;
}
