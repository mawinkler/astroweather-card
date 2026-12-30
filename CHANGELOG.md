# Changelog

## [0.86.0](https://github.com/mawinkler/astroweather-card/compare/v0.85.0...v0.86.0) (2026-12-30)

### New Features

- **Modern layout** (`src/night.ts`, `src/tiles.ts`): The card has a new default layout. The previous one stays available as *Classic* (`layout: classic`).
  - **Header**: location, date, local time and GFS status, the condition as text and as a ring.
  - **Tiles** for the most important values, by default cloudless, seeing, transparency and wind. Choose them with `tiles` in the card editor; the values not shown as tiles are listed further down.
  - **Night timeline**: a bar from now over the next 24 hours whose color follows day, civil, nautical and astronomical twilight and night, with the time the Moon is up, the imaging window and the start of the dew risk. Under the bar, three rows of grey cells show the high, medium and low clouds of each hour, the darker the cloudier. A grey veil over the bar shows the total cloud cover of each hour: the cloudier the hour, the denser the veil (hover over an hour for its value). The legend has the average cloudless share of the remaining dark hours. Below it all times as "↓ set · ↑ rise". `timeline_hours: 48` shows the next 48 hours. Nights after the first one are estimated from it, which is accurate to a few minutes.
  - **Deep sky forecast** as one colored cell per hour from astronomical dusk to dawn, for tonight and tomorrow night, instead of the block characters.
  - **Moon** with a drawing of its current phase, waxing or waning, and the next new moon, full moon and dark night.
  - **Chart** (modern layout only, the classic one keeps its chart):
    - The three dashed H/M/L cloud lines are left out while the night timeline shows the cloud layers.
    - The background shows the twilight like the night timeline, a strip at the bottom shows when the Moon is up, and a line marks the current time.
    - The time axis matches the night timeline: it starts now, shows the next 24 hours (`chart_hours: 48` the next 48 hours) and has the same hour labels, right below those of the timeline. The value axes are drawn inside the chart, the percentage axis with 0, 50 and 100 % only. `number_of_forecasts` now applies to the forecast table only (and to the chart of the classic layout).
    - Larger labels. Hovering shows all values of the hour in one tooltip, with a vertical line.
    - At the start only condition, cloudless, seeing and transparency are shown; the others can be switched on in the legend. The axes of hidden series are hidden as well, and the lifted index has no axis of its own any more, its values are in the tooltip.
    - The condition line is colored by its level, from grey (bad) to light green (excellent). The cloudless line is dashed to keep it apart. `line_color_condition` and `line_color_condition_night` apply to the classic layout.
  - Units of temperature, wind and precipitation are taken from the weather entity, so a wind speed in km/h is shown as km/h.
  - The colors can be changed with the CSS variables `--aw-level-1` to `--aw-level-5`, `--aw-window`, `--aw-dew`, `--aw-moon` and `--aw-cloud`, e.g. with card-mod.
- **Actual sunrise and sunset**: The sun section of the details now starts with the time the Sun actually sets and rises, e.g. "Sonne: 16:23" and "Sonne: 08:14", followed by the civil, nautical and astronomical twilight as before. The times come from the new attributes `sun_next_sunset` and `sun_next_sunrise` ([pyastroweatherio#6](https://github.com/mawinkler/pyastroweatherio/pull/6), thanks @jan-tdy). Requires AstroWeather 0.86.0; with older versions the two entries are not shown and the timeline falls back to civil twilight.

### Fixes

- **Wrong wind speed unit**: The card always labelled the wind speed as m/s (or mph), but Home Assistant converts it to the unit of the weather entity, km/h by default in metric systems. A wind of 3.5 km/h was shown as "3.5 m/s". The details, the hourly forecast and its unit column now use the unit the entity names.

### Improvements

- **Arabic and Dutch translations** (`src/translations/ar.ts`, `nl.ts`): The card and the card editor are now translated into Arabic and Dutch, the two languages the AstroWeather integration gained in [astroweather#90](https://github.com/mawinkler/astroweather/pull/90) and [astroweather#91](https://github.com/mawinkler/astroweather/pull/91). In Arabic, times and numbers use Arabic-Indic digits, as the browser formats them for that language; abbreviations like ASD, DSD, LI and the term "Seeing" stay unchanged.

## [0.85.0](https://github.com/mawinkler/astroweather-card/compare/v0.84.2...v0.85.0) (2026-12-05)

### New Features

- **Imaging window and dew risk**: The details show the best imaging window of the coming night and when dew becomes likely, e.g. "Fenster: 22:40–03:00" and "Tau ab: 23:00" ("jetzt" if the risk has already begun, "–" if there is no window or no dew risk tonight). Both are in the second row, next to ASD and DSD, followed by a divider line. The chart shades the imaging window in light green, with a stronger strip at the top. Requires AstroWeather 0.84.0; with older versions the two entries and the shading are not shown.

## [0.84.2](https://github.com/mawinkler/astroweather-card/compare/v0.84.1...v0.84.2) (2026-12-01)

### Fixes

- **Renamed AstroWeather entities rejected** ([#27](https://github.com/mawinkler/astroweather-card/issues/27)): The card only accepted entities whose ID starts with `weather.astroweather` and showed "Entity is not an AstroWeather entity" for renamed ones, e.g. `weather.back_garden_astroweather`. The card now uses the entity registry to tell whether an entity belongs to AstroWeather, whatever its ID. The card editor also lists renamed entities, and a new card picks them up.

## [0.84.1](https://github.com/mawinkler/astroweather-card/compare/v0.84.0...v0.84.1) (2026-11-30)

### Fixes

- **Misleading "Entity is not an AstroWeather entity" error** ([#27](https://github.com/mawinkler/astroweather-card/issues/27)): The card recognized AstroWeather entities by their attribution, which Home Assistant leaves out while an entity is unavailable. The card now uses the entity registry to tell whether an entity belongs to AstroWeather, and shows "Entity is unavailable … Check the AstroWeather integration in the Home Assistant log" for an unavailable AstroWeather entity. The attribution is still used as a fallback.

## [0.84.0](https://github.com/mawinkler/astroweather-card/compare/v0.83.0...v0.84.0) (2026-11-30)

### New Features

- **Moon transit**: The details show when the Moon next reaches its highest point in the sky (its transit) and the altitude it reaches, e.g. "Kulmination: 01.12., 06:10" and "Kulm.-Höhe: 48,2°". Requires AstroWeather 0.83.0; with older versions the two entries are not shown ([astroweather#84](https://github.com/mawinkler/astroweather/issues/84)).

### Improvements

- **Sections in the details**: Thin lines separate the details into conditions, sun, moon and time/GFS. They use the theme's divider color and take only a few pixels.

## [0.83.0](https://github.com/mawinkler/astroweather-card/compare/v0.82.0...v0.83.0) (2026-10-26)

### Improvements

- **Card translated**: All labels of the card and the card editor are translated into the languages of the AstroWeather integration (English, German, French, Italian, Polish, Slovak), following the Home Assistant language. Other languages fall back to English. This includes the details, the deep sky forecast, the chart legend and tooltips, the current condition ("Excellent" … "Bad"), the GFS status and error messages. Abbreviations like ASD, DSD and LI stay the same in all languages.

### Fixes

- **Chart legend toggling**: Clicking a legend entry now shows or hides the dataset. The legend items were missing their dataset index.

## [0.82.0](https://github.com/mawinkler/astroweather-card/compare/v0.80.1...v0.82.0) (2026-10-26)

### Improvements

- **Translated deep sky forecast description**: With AstroWeather 0.82.0 or later the card shows the translated state of the deep sky forecast description sensors (e.g. "Teilweise bewölkt" instead of "Partlycloudy night"). With older AstroWeather versions it keeps showing the description attribute of the weather entity ([astroweather#71](https://github.com/mawinkler/astroweather/issues/71)).
- **Localized day names**: The day names of the deep sky forecast are shown in the user's language.

## [0.80.1](https://github.com/mawinkler/astroweather-card/compare/v0.80.0...v0.80.1) (2026-09-08)

### Fix

- A minor fix has been made to support variable-width cards in the Lovelace Sections layout.

## [0.80.0](https://github.com/mawinkler/astroweather-card/compare/v0.74.2...v0.80.0) (2026-05-29)

### New Features

- **GFS status in `_renderDetails`** (`astroweather-card.ts`): The details panel now shows whether GFS (Global Forecast System — NOAA's global NWP model) supplementary data was active during the last update cycle. The item uses the `mdi:satellite-uplink` icon and displays "Active" when GFS data was successfully fetched, or "Estimated" when the fetch failed and atmospheric parameters (seeing, fog density, lifted index) were derived from surface observations only. The value is read from `stateObj.attributes.gfs_supplementary_data` on the weather entity.
