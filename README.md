# Lovelace AstroWeather Card

![GitHub release](https://img.shields.io/badge/release-v0.85.0-blue)
[![hacs_badge](https://img.shields.io/badge/HACS-Default-orange.svg)](https://github.com/custom-components/hacs)

This is a custom weather card for my custom [Home Assistant](https://www.home-assistant.io/) integration [AstroWeather](https://github.com/mawinkler/astroweather).

<img src="./images/astroweather-card.png" alt="AstroWeather Card" width="400"/>
<img src="./images/astroweather-card-chart.png" alt="AstroWeather Card chart" width="400"/>

The percentages that are calculated and graphed are to be read like 100% is perfect, 0% is bad. This also means, that a percentage of e.g. 87% for cloud does stand for a sky being nearly cloud free ;-).

The card shows, from top to bottom:

- **Header and tiles**: the location, its local time, the current condition as a ring and tiles with the most important current values (cloudless, seeing, transparency and wind by default, see `tiles` below).
- **Night timeline**: a bar from now over the next 24 (or 48) hours. Its color follows day, civil, nautical and astronomical twilight and night. On it the time the Moon is up, the imaging window (green line) and the start of the dew risk. A grey veil shows the total cloud cover of each hour, three rows below the bar the high, medium and low clouds. The legend lists all times as "↓ set · ↑ rise", the imaging window, the dew risk, the Moon and the average cloudless share of the remaining dark hours.
- **Deep sky forecast**: one colored cell per hour of the astronomical night, for tonight and tomorrow night, from grey (bad) to light green (excellent).
- **Details and Moon**: the remaining current values, the Moon phase as it is in the sky and the dates of the next new Moon, full Moon and dark night.
- **Chart**: the hourly forecast on the same time axis as the timeline, with the twilight in the background, the imaging window shaded in green, a strip at the bottom while the Moon is up and a tooltip with all values of an hour. Click a legend entry to show or hide its series.

The imaging window and the dew risk require AstroWeather 0.84.0 or newer, the actual sunrise and sunset AstroWeather 0.86.0 or newer. The minimum condition for the window is set in the options of the integration.

Prefer the look of earlier versions? `layout: classic` brings it back, unchanged.

Thanks for all picking this card up.

## Installation

### HACS installation

This Integration is part of the default HACS store, so go to the HACS page and search for *AstroWeather* within the Lovelace category.

### Manual Installation

To add the AstroWeather card to your installation, download the `astroweather-card.js` from the [release](https://raw.githubusercontent.com/mawinkler/astroweather-card/main/dist/astroweather-card.js)-page and copy it to `/config/www/custom-lovelace/astroweather-card/`.

Add the card to your dashboard by choosing `[Edit Dashboard]` and then `[Manage Resources]`.

Use `/local/custom-lovelace/astroweather-card/astroweather-card.js` for the URL parameter and set the resource type to `JavaScript Module`.

Alternatively, add the following to resources in your lovelace config:

```yaml
resources:
  - url: /local/custom-lovelace/astroweather-card/astroweather-card.js
    type: module
```

## Configuration

And add a card with type `custom:astroweather-card`:

```yaml
type: custom:astroweather-card
entity: weather.astroweather_backyard
layout: modern
timeline_hours: 24
chart_hours: 24
tiles:
  - cloudless
  - seeing
  - transparency
  - wind
details: true
current: true
deepskydetails: true
forecast: false
graph: true
graph_condition: true
graph_cloudless: true
graph_seeing: false
graph_transparency: false
graph_calm: true
graph_li: false
graph_precip: true
graph_fog: true
number_of_forecasts: "8"
line_color_condition: "#f07178"
line_color_condition_night: "#eeffff"
line_color_cloudless: "#c3e88d"
line_color_seeing: "#ffcb6b"
line_color_transparency: "#82aaff"
line_color_calm: "#ff5370"
line_color_li: "#89ddff"
line_color_precip: "#82aaff"
line_color_fog: "#dde8ff"
```

| Option | Default | Meaning |
| --- | --- | --- |
| `entity` | | The AstroWeather weather entity |
| `layout` | `modern` | `modern` or `classic`, the look of earlier versions |
| `timeline_hours` | `24` | Span of the night timeline from now, `24` or `48` hours (modern) |
| `chart_hours` | `24` | Span of the chart from now, `24` or `48` hours (modern) |
| `tiles` | `cloudless`, `seeing`, `transparency`, `wind` | Tiles under the header, any of `condition`, `cloudless`, `seeing`, `transparency`, `wind`, `temperature`, `dewpoint`, `humidity`, `precipitation`, `lifted_index` (modern). The values not chosen are shown in the details. |
| `current` | `true` | Header and tiles (classic: title and current conditions) |
| `details` | `true` | Night timeline, details and Moon (classic: details) |
| `deepskydetails` | `true` | Deep sky forecast for tonight and tomorrow |
| `forecast` | `true` | Hourly forecast table |
| `graph` | `true` | Chart |
| `graph_*` | `true` (new cards) | Series in the chart. In the modern layout temperature, calm, lifted index, precipitation and fog start hidden and can be shown with a click on the legend. |
| `number_of_forecasts` | `8` | Rows of the forecast table, and hours of the chart in the classic layout |
| `line_color_*` | | Line colors of the chart. `line_color_condition` and `line_color_condition_night` apply to the classic layout only, the modern one colors the condition line by its level. |

Units of temperature, wind and precipitation are taken from the weather entity, so they follow your Home Assistant unit system.

The colors of the modern layout are CSS variables and can be changed, e.g. with [card-mod](https://github.com/thomasloven/lovelace-card-mod):

| Variable | Default | Used for |
| --- | --- | --- |
| `--aw-level-1` … `--aw-level-5` | `#2a2f3a` … `#8fd18a` | Condition levels from bad to excellent (ring, deep sky cells) |
| `--aw-window` | `#7cc47f` | Imaging window |
| `--aw-dew` | `#82aaff` | Dew risk |
| `--aw-moon` | `#b9c0cc` | Moon |
| `--aw-cloud` | `#a7afb9` | Cloud veil and cloud rows |

```yaml
card_mod:
  style: |
    ha-card {
      --aw-window: #ffcb6b;
    }
```

Optionally, you can define custom tap actions to happen when clicking on the card. Below are some examples:

```yaml
tap_action:
  action: more-info
```

```yaml
# Assumes an input boolean to put your house into stargazer mode
tap_action:
  action: call-service
  service: input_boolean.toggle
  data:
    entity_id: input_boolean.stargazer_mode
```

```yaml
# Assumes you have a view called astroweather
tap_action:
  action: navigate
  navigation_path: /lovelace/astroweather
```

```yaml
# Navigates you to Meteoblue seeing forecast
tap_action:
  action: url
  url_path: https://www.meteoblue.com/en/weather/outdoorsports/seeing
```

```yaml
# Assumes you have UpTonight and browser_mod
tap_action:
  action: fire-dom-event
  browser_mod:
    service: browser_mod.popup
    data:
      title: UpTonight
      size: wide
      content:
        type: picture-entity
        entity: image.uptonight
```

It is best to only choose the forecast table or the chart since the chart can display 48 hours easily which is not possible with the table. You might create a dedicated card for the table view, simply clone the card and enable forecast only.

```yaml
type: custom:astroweather-card
entity: weather.astroweather_LONGITUDE_LATITUDE
name: Backyard
current: false
details: false
deepskydetails: false
forecast: true
graph: false
number_of_forecasts: '8'
```

The card owns a card editor which pops up if you click on `[Edit]` which being in edit mode of your view.

## TS Migration

```sh
npm install --save-dev rollup @rollup/plugin-node-resolve @rollup/plugin-typescript @rollup/plugin-commonjs tslib custom-card-helpers

npm install
export PATH=$PWD/node_modules/.bin:$PATH

npm run build
```

## Development Instructions

To do development work on this card (either for your personal use, or to contribute via pull requests), follow these steps:

1. Create a fork of this repository on GitHub
2. Download and setup the repository on your local machine, by running:
```
git clone https://github.com/mawinkler/astroweather-card
cd astroweather-card
git remote add upstream https://github.com/mawinkler/astroweather-card
```
3. Once the repository is setup, install the npm dependencies with `npm install`
4. Make local edits as needed to the grocy chores card. 
5. To test changes, run `npm run build`. This will create a compiled version of the card in `dist/astroweather-card.js` and `dist/astroweather-card-editor.js`.
6. Copy the compiled card in the `dist/` folder to your Home Assistant installation and update the dashboard resources to point to it. Make sure the cache is cleared each time you try updating with new changes.
7. Push the changes back to your GitHub origin, and open a pull request if you want to contribute them to the main repository.
