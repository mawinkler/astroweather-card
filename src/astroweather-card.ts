import { LitElement, html, css, PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { HomeAssistant, LovelaceCardEditor } from "custom-card-helpers";
import Chart from "chart.js/auto";
import style from "./style";
import { getLanguage, localize, TranslationKey } from "./localize";
import { astroWeatherEntities, checkEntity } from "./entity-check";
import "./astroweather-card-editor";
import {
  conditionLevel,
  hourTicks,
  isWaxing,
  moonPhasePath,
  moonUpIntervals,
  nightEvents,
  NightEvents,
  offset,
  position,
  timelineSpan,
  toDate,
} from "./night";
import { configuredTiles, TileKey, TILE_KEYS } from "./tiles";

const CARD_VERSION = "v0.86.0";

console.info(
  `%c  ASTROWEATHER-CARD  \n%c Version ${CARD_VERSION}  `,
  "color: yellow; font-weight: bold; background: navy",
  "color: white; font-weight: bold; background: black"
);

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<any>;
    customCards?: Array<{
      type: string;
      name: string;
      description: string;
      preview: boolean;
    }>;
  }
}

interface Hass {
  states: Record<string, any>;
  connection: any;
  config: { unit_system: { length: string } };
  selectedLanguage?: string;
  language: string;
}

interface CardConfig {
  entity: string;
  [key: string]: any;
}

// This puts your card into the UI card picker dialog
window.customCards = window.customCards || [];
window.customCards.push({
  type: "astroweather-card",
  name: "AstroWeather Card",
  description:
    "A custom weather card made for AstroWeather. Repo: https://github.com/mawinkler/astroweather-card",
  preview: true,
});

const DATASET = {
  CONDITION: 0,
  CLOUDLESS: 1,
  CLOUDS_HIGH: 2,
  CLOUDS_MEDIUM: 3,
  CLOUDS_LOW: 4,
  TEMPERATURE: 5,
  SEEING: 6,
  TRANSPARENCY: 7,
  CALM: 8,
  LI: 9,
  PRECIP: 10,
  FOG: 11,
} as const;

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function rescaleY(
  chart: any,
  {
    axisId = "y",
    precipMax = 1,
    pad = 0.1,
    beginAtZero = true,
    hard = false,
  } = {}
) {
  const paddedMax = precipMax * (1 + pad);
  const scaleOpts = (chart.options.scales[axisId] ||= {});
  scaleOpts.beginAtZero = beginAtZero;
  if (hard) {
    delete scaleOpts.suggestedMin;
    delete scaleOpts.suggestedMax;
    scaleOpts.min = beginAtZero ? 0 : undefined;
    scaleOpts.max = paddedMax || (beginAtZero ? 1 : undefined);
  } else {
    delete scaleOpts.min;
    delete scaleOpts.max;
    scaleOpts.suggestedMin = beginAtZero ? 0 : undefined;
    scaleOpts.suggestedMax = paddedMax || (beginAtZero ? 1 : undefined);
  }
}

@customElement("astroweather-card")
export class AstroWeatherCard extends LitElement {
  @property({ attribute: false }) private _hass?: HomeAssistant;
  @state() private _config!: CardConfig;
  @state() private _weather?: any;
  @state() private _forecasts: any[] = [];
  @state() private _forecastChart?: Chart;
  @state() private _forecastSubscriber?: any;
  private _lastDataTs = 0;
  private _lastResizeTs = 0;
  private _resizeObs?: ResizeObserver;

  // tune these
  private static readonly REDRAW_DEBOUNCE_MS = 300;
  private static readonly RESIZE_DEBOUNCE_MS = 200;

  constructor() {
    super();
  }

  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    return document.createElement(
      "astroweather-card-editor"
    ) as unknown as LovelaceCardEditor;
  }

  public static getStubConfig(hass, unusedEntities, allEntities) {
    const entity =
      astroWeatherEntities(hass, unusedEntities)[0] ??
      astroWeatherEntities(hass, allEntities)[0];
    return {
      entity,
      details: true,
      current: true,
      deepskydetails: true,
      forecast: true,
      graph: true,
      graph_condition: true,
      graph_cloudless: true,
      graph_temperature: true,
      graph_seeing: true,
      graph_transparency: true,
      graph_calm: true,
      graph_li: true,
      graph_precip: true,
      graph_fog: true,
      number_of_forecasts: "8",
      line_color_condition: "#f07178", // magenta
      line_color_condition_night: "#eeffff", // white
      line_color_cloudless: "#c3e88d", // green
      line_color_temperature: "#ffcb6b", // yellow
      line_color_seeing: "#ffcb6b", // yellow
      line_color_transparency: "#82aaff", // blue
      line_color_calm: "#ff5370", // red
      line_color_li: "#89ddff", // cyan
      line_color_precip: "#82aaff", // blue
      line_color_fog: "#dde8ff", // blue
    };
    // materialBox colors:
    // black: '#263238',
    // red: '#FF5370',
    // green: '#C3E88D',
    // yellow: '#FFCB6B',
    // blue: '#82AAFF',
    // magenta: '#F07178',
    // cyan: '#89DDFF',
    // white: '#EEFFFF',
  }

  public setConfig(config) {
    if (!config.entity) {
      throw new Error("Please define an AstroWeather entity");
    }
    this._config = config;
  }

  set hass(hass: HomeAssistant) {
    if (!this._config) return;

    // Throttle noisy hass updates
    const now = Date.now();
    this._hass = hass as any;
    if (now - this._lastDataTs >= AstroWeatherCard.REDRAW_DEBOUNCE_MS) {
      this._lastDataTs = now;
      this._updateChart(); // imperatively update chart (no recreate)
    }

    this._weather =
      this._config.entity in hass.states
        ? hass.states[this._config.entity]
        : null;

    if (this._weather && !this._forecastSubscriber) {
      this.subscribeForecastEvents();
    }
  }

  public getCardSize(): number {
    const card = this.shadowRoot?.querySelector("ha-card");
    if (!card) return 4; // fallback

    // Pixel height of the card
    const height = card.getBoundingClientRect().height;

    // Convert pixels → "rows" (approx. 50px per row in Lovelace grid)
    return Math.ceil(height / 50);
  }

  subscribeForecastEvents() {
    const callback = (event) => {
      this._forecasts = event.forecast;
      this.requestUpdate();
      this._updateChart();
    };

    if (this._hass) {
      this._forecastSubscriber = this._hass.connection.subscribeMessage(
        callback,
        {
          type: "weather/subscribe_forecast",
          forecast_type: "hourly",
          entity_id: this._config.entity,
        }
      );
    } else {
      console.error("this._hass is undefined");
    }
  }

  supportsFeature(feature) {
    return (this._weather.attributes.supported_features & feature) !== 0;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resizeObs?.disconnect();
    if (typeof this._forecastSubscriber === "function") {
      this._forecastSubscriber();
    }
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    // Only re-render DOM when config changes (or first render).
    // Chart updates are done imperatively, not through DOM re-render.
    if (changedProps.has("_config")) return true;

    // Allow DOM updates only when the bound entity actually changes:
    const oldHass = changedProps.get("_hass") as HomeAssistant | undefined;
    if (!oldHass) return true;
    const eid = this._config?.entity;
    return oldHass.states[eid] !== this._hass?.states[eid];
  }

  private _initChartIfNeeded() {
    if (this._forecastChart || this._config?.graph === false) return;
    const chartCanvas = this.shadowRoot?.getElementById(
      "forecastChart"
    ) as HTMLCanvasElement | null;
    if (!chartCanvas) return;
    this._drawChart(chartCanvas);
  }

  firstUpdated() {
    this._initChartIfNeeded();

    // Throttled resize handling
    this._resizeObs = new ResizeObserver(() => {
      const now = Date.now();
      if (now - this._lastResizeTs < AstroWeatherCard.RESIZE_DEBOUNCE_MS)
        return;
      this._lastResizeTs = now;
      this._forecastChart?.resize();
      this._forecastChart?.update("none");
    });
    // this._resizeObs.observe(this.renderRoot.host);

    const host =
      this.renderRoot instanceof ShadowRoot
        ? this.renderRoot.host
        : this;

    this._resizeObs.observe(host as Element);
  }

  async updated(changedProperties) {
    await this.updateComplete;

    this._initChartIfNeeded();

    if (
      changedProperties.has("_config") &&
      changedProperties.get("_config") !== undefined
    ) {
      const oldConfig = changedProperties.get("_config");

      const entityChanged =
        oldConfig && this._config.entity !== oldConfig.entity;

      // The modern and the classic layout configure the chart differently,
      // and the modern one leaves out the cloud lines while the timeline
      // shows the cloud layers
      if (
        oldConfig &&
        ((oldConfig.layout === "classic") !== (this._config.layout === "classic") ||
          (oldConfig.details !== false) !== (this._config.details !== false) ||
          oldConfig.chart_hours !== this._config.chart_hours)
      ) {
        this._forecastChart?.destroy();
        this._forecastChart = undefined;
        this._initChartIfNeeded();
      }

      if (entityChanged) {
        if (
          this._forecastSubscriber &&
          typeof this._forecastSubscriber === "function"
        ) {
          this._forecastSubscriber();
        }

        this.subscribeForecastEvents();
      }

      if (this._forecasts && this._forecasts.length) {
        this._updateChart();
      }
    }

    if (this._config.graph !== false) {
      if (
        changedProperties.has("_config") &&
        changedProperties.get("_config") !== undefined
      ) {
        this._updateChart();
      }
      if (changedProperties.has("_weather")) {
        this._updateChart();
      }
    }
  }

  static get styles() {
    return [
      style,
      css`
        .not-found {
          flex: 1;
          background-color: yellow;
          color: black;
          padding: 8px;
        }
      `,
    ];
  }

  // Render card
  protected render() {
    if (!this._config || !this._hass) {
      return html``;
    }

    const lang = getLanguage(this._hass);
    const stateObj = this._hass.states[this._config.entity];

    const entityError = checkEntity(this._hass, this._config.entity);
    if (entityError) {
      return html`
        <ha-card>
          <div class="not-found">
            ${this._t(entityError, { entity: this._config.entity })}
          </div>
        </ha-card>
      `;
    }

    return html`
      <ha-card @click=${(e) => this._handlePopup(e, this._config.entity)}>
        <div class="card-content">
          ${this._config.layout === "classic"
            ? html`${this._config.current !== false
                ? this._renderCurrent(stateObj)
                : ""}
              ${this._config.details !== false
                ? this._renderDetails(stateObj, lang)
                : ""}
              ${this._config.deepskydetails !== false
                ? this._renderDeepSkyForecast(stateObj)
                : ""}`
            : this._renderModern(stateObj, lang)}
          ${this._config.forecast !== false ? this._renderForecast(lang) : ""}
          ${this._config.graph !== false
            ? html`<div class="chart-container">
                <canvas id="forecastChart"></canvas>
              </div>`
            : ""}
        </div>
      </ha-card>
    `;
  }

  // ###########################################################################
  // Modern layout
  // ###########################################################################
  private _renderModern(stateObj, lang) {
    const a = stateObj.attributes;
    const night = nightEvents(a);
    const sections: unknown[] = [];
    if (this._config.current !== false) {
      sections.push(html`${this._renderModernHeader(a, lang)}
      ${this._renderTiles(a)}`);
    }
    if (this._config.details !== false) {
      sections.push(this._renderTimeline(a, night, lang));
    }
    if (this._config.deepskydetails !== false) {
      sections.push(this._renderDeepSkyStrip(a, night, lang));
    }
    if (this._config.details !== false) {
      sections.push(html`${this._renderCompactDetails(a)}
      ${this._renderMoon(a, lang)}`);
    }
    return html`<div class="modern">
      ${sections.map((section) => html`<div class="m-section">${section}</div>`)}
    </div>`;
  }

  // Current time at the location, as a Date whose local time is the location's
  private _locationNow(a): Date {
    const diff = new Date().getTimezoneOffset();
    return new Date(Date.now() + (a.time_shift ?? 0) * 1000 + diff * 60000);
  }

  private _renderModernHeader(a, lang) {
    const value = Math.min(100, Math.max(0, Number(a.condition_percentage) || 0));
    const level = conditionLevel(a.condition_percentage);
    const circumference = 2 * Math.PI * 26;
    const now = this._locationNow(a);
    const date = now.toLocaleDateString(lang, {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
    });
    const time = now.toLocaleTimeString(lang, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const gfs = a.gfs_supplementary_data
      ? this._t("details.gfs_active")
      : this._t("details.gfs_estimated");
    return html`
      <div class="m-header">
        <div class="m-title">
          <div class="m-location">${a.location_name || "AstroWeather"}</div>
          <div class="m-muted">
            ${date} · ${time} ${this._t("details.local_time")} ·
            ${this._t("details.gfs")} ${gfs}
          </div>
        </div>
        <div class="m-condition">
          <div class="m-condition-text">
            <div class="m-condition-plain">
              ${this._conditionPlain(a.condition_plain)}
            </div>
            <div class="m-muted">${this._t("details.condition")}</div>
          </div>
          <svg
            width="60"
            height="60"
            viewBox="0 0 60 60"
            role="img"
            aria-label="${this._t("details.condition")} ${value} %"
          >
            <circle class="m-ring-track" cx="30" cy="30" r="26"></circle>
            <circle
              class="m-ring level-${level}"
              cx="30"
              cy="30"
              r="26"
              stroke-dasharray="${(circumference * value) / 100} ${circumference}"
              transform="rotate(-90 30 30)"
            ></circle>
            <text class="m-ring-text" x="30" y="35" text-anchor="middle">
              ${value}%
            </text>
          </svg>
        </div>
      </div>
    `;
  }

  // Label, value and unit of a value that can be shown as a tile
  private _metric(key: TileKey, a): { label: string; value: string; unit: string } {
    const windSpeed = this._windSpeed(a.wind_speed);
    const windUnit = this._windUnit();
    switch (key) {
      case "condition":
        return { label: this._t("details.condition"), value: `${a.condition_percentage}`, unit: "%" };
      case "cloudless":
        return { label: this._t("details.cloudless"), value: `${a.cloudless_percentage}`, unit: "%" };
      case "seeing":
        return { label: this._t("details.seeing"), value: `${a.seeing}`, unit: "″" };
      case "transparency":
        return { label: this._t("details.transparency"), value: `${a.transparency}`, unit: "mag" };
      case "wind":
        return {
          // The direction goes next to the label, so the value fits the tile
          label: a.wind_bearing ? `${this._t("details.wind")} · ${a.wind_bearing}` : this._t("details.wind"),
          value: `${windSpeed}`,
          unit: windUnit,
        };
      case "temperature":
        return { label: this._t("details.temperature"), value: `${a.temperature}`, unit: a.temperature_unit ?? this._getUnit("temperature") };
      case "dewpoint":
        return { label: this._t("details.dewpoint"), value: `${a.dewpoint}`, unit: "°C" };
      case "humidity":
        return { label: this._t("details.humidity"), value: `${a.humidity}`, unit: "%" };
      case "precipitation":
        return { label: this._t("details.precipitation"), value: `${a.precipitation_amount}`, unit: a.precipitation_unit ?? this._getUnit("precipitation") };
      case "lifted_index":
        return { label: this._t("details.lifted_index"), value: `${a.lifted_index}`, unit: "°C" };
    }
  }

  private _renderTiles(a) {
    const tiles = configuredTiles(this._config);
    if (!tiles.length) return "";
    return html`
      <div class="m-tiles">
        ${tiles.map((key) => {
          const metric = this._metric(key, a);
          return html`<div class="m-tile">
            <div class="m-muted">${metric.label}</div>
            <div class="m-tile-value">
              ${metric.value}<span class="m-unit"> ${metric.unit}</span>
            </div>
          </div>`;
        })}
      </div>
    `;
  }

  private _duration(seconds): string {
    const minutes = Math.round((Number(seconds) || 0) / 60);
    return `${Math.floor(minutes / 60)}h ${minutes % 60}min`;
  }

  private _time(date: Date | undefined, lang): string {
    return date ? this._formatTime(date.toISOString(), lang) : "–";
  }

  // "↓ 16:23 · ↑ 08:14"
  private _setRise(set: Date | undefined, rise: Date | undefined, lang) {
    return html`↓ ${this._time(set, lang)} · ↑ ${this._time(rise, lang)}`;
  }

  private _renderTimeline(a, night: NightEvents | null, lang) {
    const header = html`<div class="m-row-header">
      <div class="m-heading">
        ${this._t("modern.night")}${night
          ? html` · ${night.start.toLocaleDateString(lang, {
              weekday: "short",
              day: "2-digit",
              month: "2-digit",
            })}`
          : ""}
      </div>
      <div class="m-muted">
        ${this._t("details.asd")} ${this._duration(a.night_duration_astronomical)} ·
        ${this._t("details.dsd")} ${this._duration(a.deep_sky_darkness)}
      </div>
    </div>`;

    const moonRise = toDate(a.moon_next_rising);
    const moonSet = toDate(a.moon_next_setting);
    const moonEvents = [
      ...(moonRise ? [{ time: moonRise, up: true }] : []),
      ...(moonSet ? [{ time: moonSet, up: false }] : []),
    ].sort((x, y) => x.time.getTime() - y.time.getTime());
    const hasNightPlanning = "imaging_window_start" in a;
    const windowStart = toDate(a.imaging_window_start);
    const windowEnd = toDate(a.imaging_window_end);
    const dew = toDate(a.dew_risk_from);

    // Average cloudless share of the remaining dark hours of this night
    const darkClouds = night
      ? this._hourlyCloudless(
          night.astroDusk ?? night.nauticalDusk ?? night.civilDusk ?? night.start,
          night.astroDawn ?? night.nauticalDawn ?? night.civilDawn ?? night.end
        )
      : [];
    const darkCloudless = darkClouds.length
      ? Math.round(
          darkClouds.reduce((sum, hour) => sum + hour.cloudless, 0) / darkClouds.length
        )
      : undefined;

    const legend = html`<div class="m-legend">
      ${night?.sunset || toDate(a.sun_next_sunset)
        ? html`<div><span class="m-muted">${this._t("details.sun")}</span>
            <span>${this._setRise(night?.sunset, night?.sunrise, lang)}</span></div>`
        : ""}
      <div><span class="m-muted">${this._t("details.civil")}</span>
        <span>${this._setRise(night?.civilDusk, night?.civilDawn, lang)}</span></div>
      <div><span class="m-muted">${this._t("details.nautical")}</span>
        <span>${this._setRise(night?.nauticalDusk, night?.nauticalDawn, lang)}</span></div>
      <div><span class="m-muted">${this._t("details.astronomical")}</span>
        <span>${this._setRise(night?.astroDusk, night?.astroDawn, lang)}</span></div>
      ${hasNightPlanning
        ? html`<div><span class="m-muted"><i class="m-key m-key-window"></i>${this._t("details.imaging_window")}</span>
              <span>${this._formatTimeRange(a.imaging_window_start, a.imaging_window_end, lang)}</span></div>
            <div><span class="m-muted"><i class="m-key m-key-dew"></i>${this._t("details.dew_risk_from")}</span>
              <span>${this._formatTimeOrNow(a.dew_risk_from, lang)}</span></div>`
        : ""}
      <div><span class="m-muted"><i class="m-key m-key-moon"></i>${this._t("details.moon")}</span>
        <span>${moonEvents.map(
          (event, index) =>
            html`${index ? " · " : ""}${event.up ? "↑" : "↓"} ${this._time(event.time, lang)}`
        )}</span></div>
      ${darkCloudless !== undefined
        ? html`<div><span class="m-muted"><i class="m-key m-key-cloud"></i>${this._t("details.cloudless")} Ø</span>
            <span>${darkCloudless} %</span></div>`
        : ""}
      ${a.moon_next_transit
        ? html`<div><span class="m-muted">${this._t("details.moon_transit")}</span>
            <span>${this._time(toDate(a.moon_next_transit), lang)} ·
              ${a.moon_transit_altitude !== undefined && a.moon_transit_altitude !== null
                ? `${Math.round(a.moon_transit_altitude)}°`
                : "–"}</span></div>`
        : ""}
    </div>`;

    if (!night) {
      return html`${header}${legend}`;
    }

    const hours = Number(this._config.timeline_hours) >= 48 ? 48 : 24;
    const span = timelineSpan(hours);
    const pos = (date: Date) => position(span, date);
    const DAY = 24 * 3600 * 1000;
    const later = (date: Date | undefined, days: number) =>
      date ? new Date(date.getTime() + days * DAY) : undefined;
    const sky = {
      day: "#6f8fb8",
      horizon: "#b98a6a",
      civil: "#3b4f78",
      nautical: "#1f2b47",
      night: "#0b1020",
    };
    const stops: Array<[Date | undefined, string]> = [
      [night.sunset, sky.horizon],
      [night.civilDusk, sky.civil],
      [night.nauticalDusk, sky.nautical],
      [night.astroDusk, sky.night],
      [night.astroDawn, sky.night],
      [night.nauticalDawn, sky.nautical],
      [night.civilDawn, sky.civil],
      [night.sunrise, sky.horizon],
    ];
    // The timeline starts now, so it covers the current or next night and,
    // over 48 h, the following ones. These repeat the first night a day
    // later, with daylight from an hour after sunrise to an hour before
    // sunset. Stops outside the timeline keep the colors at its edges right.
    const evening = night.sunset ?? night.civilDusk;
    const morning = night.sunrise ?? night.civilDawn;
    const allStops = [0, 1, 2].flatMap((k) => [
      [later(evening, k - 1 / 24), sky.day] as [Date | undefined, string],
      ...stops.map(([date, color]) => [later(date, k), color] as [Date | undefined, string]),
      [later(morning, k + 1 / 24), sky.day] as [Date | undefined, string],
    ]);
    const gradient = allStops
      .filter(([date]) => date)
      .map(([date, color]) => `${color} ${offset(span, date as Date).toFixed(2)}%`)
      .join(", ");

    const moonUp = moonUpIntervals(moonRise, moonSet, span.start, span.end);

    return html`
      ${header}
      <div class="m-timeline">
      <div class="m-moon-track">
        ${moonUp.map(([from, to]) => {
          const left = pos(from);
          const width = pos(to) - left;
          return html`<div class="m-moon-up" style="left: ${left}%; width: ${width}%"></div>
            ${from > span.start
              ? html`<div class="m-moon-label" style="left: ${Math.min(left, 85)}%">
                  ↑ ${this._time(from, lang)}</div>`
              : ""}
            ${to < span.end
              ? html`<div class="m-moon-label" style="left: ${Math.min(pos(to), 85)}%">
                  ↓ ${this._time(to, lang)}</div>`
              : ""}`;
        })}
      </div>
      <div class="m-bar" style="background: linear-gradient(90deg, ${gradient})">
        ${this._renderCloudVeil(span, pos)}
        ${windowStart && windowEnd
          ? html`<div
              class="m-window"
              style="left: ${pos(windowStart)}%; width: ${pos(windowEnd) - pos(windowStart)}%"
            ></div>`
          : ""}
        ${dew && dew >= span.start && dew <= span.end
          ? html`<div class="m-dew" style="left: ${pos(dew)}%">
              <ha-icon icon="mdi:water"></ha-icon>
            </div>`
          : ""}
      </div>
      ${this._renderCloudLanes(span, pos)}
      <div class="m-ticks">
        ${hourTicks(span, hours === 48 ? 4 : 2).map(
          (tick) => html`<span style="left: ${pos(tick)}%"
            >${String(tick.getHours()).padStart(2, "0")}</span
          >`
        )}
      </div>
      </div>
      ${legend}
    `;
  }

  // Hourly cloudless share from the forecast, for the hours from start to end
  private _hourlyCloudless(start: Date, end: Date) {
    const HOUR = 3600 * 1000;
    const hours: Array<{ time: Date; cloudless: number }> = [];
    for (const hourly of this._forecasts ?? []) {
      const time = toDate(hourly.datetime);
      const cloudless = Number(hourly.cloudless_percentage);
      if (!time || isNaN(cloudless)) continue;
      if (time.getTime() + HOUR <= start.getTime() || time >= end) continue;
      hours.push({ time, cloudless: Math.min(100, Math.max(0, cloudless)) });
    }
    return hours.sort((x, y) => x.time.getTime() - y.time.getTime());
  }

  // Grey veil over the night bar, the denser the cloudier the hour. A smooth
  // gradient through the middle of each hour, plus one transparent box per
  // hour for its tooltip.
  private _renderCloudVeil(span: { start: Date; end: Date }, pos: (date: Date) => number) {
    const HOUR = 3600 * 1000;
    const hours = this._hourlyCloudless(span.start, span.end);
    if (!hours.length) return "";
    const veil = (cloudless: number) =>
      `color-mix(in srgb, var(--aw-cloud) ${Math.round((100 - cloudless) * 0.6)}%, transparent)`;
    const first = hours[0];
    const last = hours[hours.length - 1];
    const stops = [
      `transparent ${pos(first.time).toFixed(2)}%`,
      ...hours.map(
        (hour) =>
          `${veil(hour.cloudless)} ${pos(new Date(hour.time.getTime() + HOUR / 2)).toFixed(2)}%`
      ),
      `transparent ${pos(new Date(last.time.getTime() + HOUR)).toFixed(2)}%`,
    ];
    return html`<div
        class="m-clouds"
        style="background: linear-gradient(90deg, ${stops.join(", ")})"
      ></div>
      ${hours.map((hour) => {
        const left = pos(hour.time);
        const width = pos(new Date(hour.time.getTime() + HOUR)) - left;
        return width > 0
          ? html`<div
              class="m-cloud-hour"
              style="left: ${left}%; width: ${width}%"
              title="${this._t("details.cloudless")} ${String(hour.time.getHours()).padStart(2, "0")}:00: ${hour.cloudless} %"
            ></div>`
          : "";
      })}`;
  }

  // Hourly condition of tonight and tomorrow night as colored cells, from
  // astronomical dusk to dawn
  private _renderDeepSkyStrip(a, night: NightEvents | null, lang) {
    if (!night || !this._forecasts?.length) {
      return this._renderDeepSkyForecast({ attributes: a });
    }
    const HOUR = 3600 * 1000;
    const DAY = 24 * HOUR;
    const from = night.astroDusk ?? night.nauticalDusk ?? night.civilDusk ?? night.start;
    const to = night.astroDawn ?? night.nauticalDawn ?? night.civilDawn ?? night.end;
    const first = Math.floor(from.getTime() / HOUR) * HOUR;
    const last = Math.ceil(to.getTime() / HOUR) * HOUR;

    const condition = new Map<number, number>();
    for (const hourly of this._forecasts) {
      const time = toDate(hourly.datetime);
      if (time) condition.set(Math.floor(time.getTime() / HOUR) * HOUR, hourly.condition);
    }

    const days = ["today", "tomorrow"].map((day, k) => {
      const cells: Array<{ hour: number; level: number; value?: number }> = [];
      for (let time = first + k * DAY; time < last + k * DAY; time += HOUR) {
        const value = condition.get(time);
        cells.push({
          hour: new Date(time).getHours(),
          level: conditionLevel(value),
          value,
        });
      }
      const precip = a[`deepsky_forecast_${day}_precipitation_amount6`];
      return {
        name: new Date(night.start.getTime() + k * DAY).toLocaleDateString(lang, {
          weekday: "long",
        }),
        description: this._forecastDescription(
          { attributes: a },
          `deepsky_forecast_${day}_desc`
        ),
        precip:
          precip > 0
            ? `, ${this._t("deepsky.precipitation")}: ${precip} ${this._getUnit("precipitation")}`
            : "",
        cells,
      };
    });
    const shown = days.filter((day) => day.cells.some((cell) => cell.level > 0));
    if (!shown.length) {
      return this._renderDeepSkyForecast({ attributes: a });
    }
    const hourLabel = (hour: number) => String(hour).padStart(2, "0");
    const firstHour = new Date(first).getHours();
    const lastHour = new Date(last).getHours();

    return html`
      ${shown.map(
        (day) => html`<div class="m-strip-day">
          <div class="m-row-header">
            <span class="m-heading">${day.name}</span>
            <span class="m-muted">${day.description}${day.precip}</span>
          </div>
          <div class="m-strip" style="grid-template-columns: repeat(${day.cells.length}, minmax(0, 1fr))">
            ${day.cells.map(
              (cell) => html`<div
                class="m-cell level-${cell.level}"
                title="${hourLabel(cell.hour)}:00${cell.value !== undefined ? ` · ${cell.value} %` : ""}"
              ></div>`
            )}
          </div>
        </div>`
      )}
      <div class="m-strip-legend m-muted">
        <span>${hourLabel(firstHour)}</span>
        <span class="m-scale">
          ${this._t("condition.bad")}
          <span class="m-scale-bar"></span>
          ${this._t("condition.excellent")}
        </span>
        <span>${hourLabel(lastHour)}</span>
      </div>
    `;
  }

  // Everything not shown as a tile
  private _renderCompactDetails(a) {
    const tiles = configuredTiles(this._config);
    const keys = TILE_KEYS.filter(
      (key) => key !== "condition" && !tiles.includes(key)
    );
    return html`
      <div class="m-list">
        ${keys.map((key) => {
          const metric = this._metric(key, a);
          return html`<div>
            <span class="m-muted">${metric.label}</span>
            <span>${metric.value} ${metric.unit}</span>
          </div>`;
        })}
      </div>
    `;
  }

  private _renderMoon(a, lang) {
    const phase = Number(a.moon_phase) || 0;
    const waxing = isWaxing(a.moon_icon);
    const southern = Number((this._hass as any)?.config?.latitude) < 0;
    const date = (value) =>
      value
        ? new Date(value).toLocaleDateString(lang, { day: "2-digit", month: "2-digit" })
        : "–";
    const trend =
      phase > 1 && phase < 99
        ? ` · ${this._t(waxing ? "modern.waxing" : "modern.waning")}`
        : "";
    return html`
      <div class="m-moon">
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <circle class="m-moon-dark" cx="20" cy="20" r="17"></circle>
          <path class="m-moon-lit" d="${moonPhasePath(phase, waxing, southern, 20, 17)}"></path>
        </svg>
        <div class="m-moon-text">
          <div class="m-heading">${this._t("details.moon")} ${phase} %${trend}</div>
          <div class="m-muted">
            ${this._t("details.new_moon")} ${date(a.moon_next_new_moon)} ·
            ${this._t("details.full_moon")} ${date(a.moon_next_full_moon)} ·
            ${this._t("details.dark_night")} ${date(a.moon_next_dark_night)}
          </div>
        </div>
      </div>
    `;
  }

  private _renderCurrent(stateObj) {
    return html`
      <div class="current">
        <span class="current-location"
          >${stateObj.attributes.location_name
            ? stateObj.attributes.location_name
            : "AstroWeather"}</span
        >

        <span class="current-condition"
          >${this._conditionPlain(stateObj.attributes.condition_plain)}</span
        >
      </div>
    `;
  }

  private _renderDetails(stateObj, lang) {
    // Actual sunrise and sunset, available from AstroWeather 0.86.0 on.
    const hasSunriseSunset =
      stateObj.attributes.sun_next_sunrise != null &&
      stateObj.attributes.sun_next_sunset != null;
    const sun_next_sunrise = hasSunriseSunset
      ? new Date(stateObj.attributes.sun_next_sunrise).toLocaleTimeString(lang, {
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : "";
    const sun_next_sunset = hasSunriseSunset
      ? new Date(stateObj.attributes.sun_next_sunset).toLocaleTimeString(lang, {
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : "";
    const sun_next_rising = new Date(
      stateObj.attributes.sun_next_rising
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const sun_next_setting = new Date(
      stateObj.attributes.sun_next_setting
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const sun_next_rising_nautical = new Date(
      stateObj.attributes.sun_next_rising_nautical
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const sun_next_setting_nautical = new Date(
      stateObj.attributes.sun_next_setting_nautical
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const sun_next_rising_astro = new Date(
      stateObj.attributes.sun_next_rising_astro
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const sun_next_setting_astro = new Date(
      stateObj.attributes.sun_next_setting_astro
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const moon_next_rising = new Date(
      stateObj.attributes.moon_next_rising
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const moon_next_setting = new Date(
      stateObj.attributes.moon_next_setting
    ).toLocaleTimeString(lang, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    // Since AstroWeather 0.83.0
    const moon_next_transit = stateObj.attributes.moon_next_transit
      ? new Date(stateObj.attributes.moon_next_transit).toLocaleTimeString(
          lang,
          {
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }
        )
      : undefined;
    const moon_transit_altitude =
      typeof stateObj.attributes.moon_transit_altitude === "number"
        ? stateObj.attributes.moon_transit_altitude.toLocaleString(lang, {
            maximumFractionDigits: 1,
          })
        : undefined;
    // Since AstroWeather 0.84.0. The attributes exist but are null when there is no
    // imaging window or no dew risk tonight.
    const hasNightPlanning = "imaging_window_start" in stateObj.attributes;
    const imaging_window = this._formatTimeRange(
      stateObj.attributes.imaging_window_start,
      stateObj.attributes.imaging_window_end,
      lang
    );
    const dew_risk_from = this._formatTimeOrNow(
      stateObj.attributes.dew_risk_from,
      lang
    );
    const moon_next_new_moon = new Date(
      stateObj.attributes.moon_next_new_moon
    ).toLocaleDateString(lang, {
      month: "2-digit",
      day: "2-digit",
    });
    const moon_next_full_moon = new Date(
      stateObj.attributes.moon_next_full_moon
    ).toLocaleDateString(lang, {
      month: "2-digit",
      day: "2-digit",
    });
    const moon_next_dark_night = new Date(
      stateObj.attributes.moon_next_dark_night
    ).toLocaleDateString(lang, {
      month: "2-digit",
      day: "2-digit",
    });
    const diff = new Date().getTimezoneOffset();
    const local_time = new Date(
      Date.now() + stateObj.attributes.time_shift * 1000 + diff * 60000
    ).toLocaleTimeString(lang, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    const asd_duration = stateObj.attributes.night_duration_astronomical / 60;
    const asd_h = Math.floor(asd_duration / 60);
    const asd_m = Math.round(asd_duration - asd_h * 60);

    const dsd_duration = stateObj.attributes.deep_sky_darkness / 60;
    const dsd_h = Math.floor(dsd_duration / 60);
    const dsd_m = Math.round(dsd_duration - dsd_h * 60);

    return html`
      <div class="details">
        <div class="details-section">
        <li>
          <ha-icon icon="mdi:shield-sun"></ha-icon>
          <b>${this._t("details.asd")}: ${asd_h}h ${asd_m}min</b>
        </li>
        <li>
          <ha-icon icon="mdi:shield-moon"></ha-icon>
          <b>${this._t("details.dsd")}: ${dsd_h}h ${dsd_m}min</b>
        </li>
        ${hasNightPlanning
          ? html`<li>
                <ha-icon icon="mdi:telescope"></ha-icon>
                ${this._t("details.imaging_window")}: ${imaging_window}
              </li>
              <li>
                <ha-icon icon="mdi:water-alert-outline"></ha-icon>
                ${this._t("details.dew_risk_from")}: ${dew_risk_from}
              </li>`
          : ""}
        </div>
        <div class="details-section">
        <li>
          <ha-icon icon="mdi:weather-snowy-rainy"></ha-icon>
          <b
            >${this._t("details.condition")}: ${stateObj.attributes.condition_percentage}<span
              class="unit"
            >
              %
            </span></b
          >
        </li>
        <li>
          <ha-icon icon="mdi:weather-night-partly-cloudy"></ha-icon>
          <b
            >${this._t("details.cloudless")}: ${stateObj.attributes.cloudless_percentage}<span
              class="unit"
            >
              %
            </span></b
          >
        </li>
        <li>
          <ha-icon icon="mdi:waves"></ha-icon>
          <b
            >${this._t("details.seeing")}: ${stateObj.attributes.seeing}<span class="unit">
              asec</span
            ></b
          >
        </li>
        <li>
          <ha-icon icon="mdi:safety-goggles"></ha-icon>
          <b
            >${this._t("details.transparency")}: ${stateObj.attributes.transparency}<span class="unit">
              mag</span
            ></b
          >
        </li>
        <li>
          <ha-icon icon="mdi:thermometer"></ha-icon>
          <b
            >${this._t("details.temperature")}: ${stateObj.attributes.temperature}
            ${this._getUnit("temperature")}</b
          >
        </li>
        <li>
          <ha-icon icon="mdi:water-percent"></ha-icon>
          <b>${this._t("details.humidity")}: ${stateObj.attributes.humidity} %</b>
        </li>
        <li>
          <ha-icon icon="mdi:thermometer"></ha-icon>
          <b
            >${this._t("details.dewpoint")}: ${stateObj.attributes.dewpoint}<span class="unit">
              °C</span
            ></b
          >
        </li>
        <li>
          <b
            >${this._t("details.precipitation")}:
            ${stateObj.attributes.precipitation_amount >= 2
              ? html` <ha-icon icon="mdi:weather-pouring"></ha-icon> `
              : stateObj.attributes.precipitation_amount >= 0.2
                ? html` <ha-icon icon="mdi:weather-rainy"></ha-icon> `
                : stateObj.attributes.precipitation_amount >= 0
                  ? html` <ha-icon icon="mdi:weather-cloudy"></ha-icon> `
                  : ""}
            ${stateObj.attributes.precipitation_amount}
            ${this._getUnit("precipitation")}</b
          >
        </li>
        <li>
          <ha-icon icon="mdi:windsock"></ha-icon>
          <b
            >${this._t("details.wind")}: ${stateObj.attributes.wind_bearing}
            ${this._windSpeed(stateObj.attributes.wind_speed)}
            ${this._windUnit()}</b
          >
        </li>
        <li>
          <ha-icon icon="mdi:hand-pointing-up"></ha-icon>
          <b
            >${this._t("details.lifted_index")}: ${stateObj.attributes.lifted_index}<span class="unit">
              °C</span
            ></b
          >
        </li>
        </div>
        <div class="details-section">
        ${hasSunriseSunset
          ? html`<li>
                <ha-icon icon="mdi:weather-sunset-down"></ha-icon>
                ${this._t("details.sun")}: ${sun_next_sunset}
              </li>
              <li>
                <ha-icon icon="mdi:weather-sunset-up"></ha-icon>
                ${this._t("details.sun")}: ${sun_next_sunrise}
              </li>`
          : ""}
        <li>
          <ha-icon icon="mdi:weather-sunset-down"></ha-icon>
          ${this._t("details.civil")}: ${sun_next_setting}
        </li>
        <li>
          <ha-icon icon="mdi:weather-sunset-up"></ha-icon>
          ${this._t("details.civil")}: ${sun_next_rising}
        </li>
        <li>
          <ha-icon icon="mdi:weather-sunset-down"></ha-icon>
          ${this._t("details.nautical")}: ${sun_next_setting_nautical}
        </li>
        <li>
          <ha-icon icon="mdi:weather-sunset-up"></ha-icon>
          ${this._t("details.nautical")}: ${sun_next_rising_nautical}
        </li>
        <li>
          <ha-icon icon="mdi:weather-sunset-down"></ha-icon>
          ${this._t("details.astronomical")}: ${sun_next_setting_astro}
        </li>
        <li>
          <ha-icon icon="mdi:weather-sunset-up"></ha-icon>
          ${this._t("details.astronomical")}: ${sun_next_rising_astro}
        </li>
        </div>
        <div class="details-section">
        <li>
          <ha-icon icon="mdi:arrow-down-circle-outline"></ha-icon>
          ${this._t("details.moon")}: ${moon_next_setting}
        </li>
        <li>
          <ha-icon icon="mdi:arrow-up-circle-outline"></ha-icon>
          ${this._t("details.moon")}: ${moon_next_rising}
        </li>
        ${moon_next_transit && moon_transit_altitude !== undefined
          ? html`<li>
                <ha-icon icon="mdi:arrow-collapse-up"></ha-icon>
                ${this._t("details.moon_transit")}: ${moon_next_transit}
              </li>
              <li>
                <ha-icon icon="mdi:angle-acute"></ha-icon>
                ${this._t("details.moon_transit_altitude")}:
                ${moon_transit_altitude}°
              </li>`
          : ""}
        <li>
          <ha-icon icon="mdi:moon-new"></ha-icon>
          ${this._t("details.new_moon")}: ${moon_next_new_moon}
        </li>
        <li>
          <ha-icon icon="mdi:moon-full"></ha-icon>
          ${this._t("details.full_moon")}: ${moon_next_full_moon}
        </li>
        <li>
          <ha-icon icon="mdi:${stateObj.attributes.moon_icon}"></ha-icon>
          ${this._t("details.phase")}: ${stateObj.attributes.moon_phase} %
        </li>
        <li>
          <ha-icon icon="mdi:rocket-launch-outline"></ha-icon>
          ${this._t("details.dark_night")}: ${moon_next_dark_night}
        </li>
        </div>
        <div class="details-section">
        <li>
          <ha-icon icon="mdi:map-clock-outline"></ha-icon>
          ${this._t("details.local_time")}: ${local_time}
        </li>
        <li>
          <ha-icon icon="mdi:satellite-uplink"></ha-icon>
          ${this._t("details.gfs")}: ${stateObj.attributes.gfs_supplementary_data
            ? this._t("details.gfs_active")
            : this._t("details.gfs_estimated")}
        </li>
        </div>
      </div>
    `;
  }

  private _renderDeepSkyForecast(stateObj) {
    return html`
      <div class="deepskyforecast clear">
        ${stateObj.attributes.deepsky_forecast_today_plain
          ? html`
              <li>
                <ha-icon icon="mdi:weather-night"></ha-icon>
                <b
                  >${this._localizeDayname(
                    stateObj.attributes.deepsky_forecast_today_dayname
                  )}:</b
                >
                ${stateObj.attributes.deepsky_forecast_today_plain}
              </li>
              <li>
                <ha-icon icon="mdi:image-text"></ha-icon>
                <b
                  >${this._forecastDescription(
                    stateObj,
                    "deepsky_forecast_today_desc"
                  )}
                  ${stateObj.attributes
                    .deepsky_forecast_today_precipitation_amount6 > 0
                    ? html`, ${this._t("deepsky.precipitation")}:
                      ${stateObj.attributes
                        .deepsky_forecast_today_precipitation_amount6}
                      ${this._getUnit("precipitation")}`
                    : ""}
                </b>
              </li>
            `
          : ""}
        ${stateObj.attributes.deepsky_forecast_tomorrow_plain
          ? html`
              <li>
                <ha-icon icon="mdi:weather-night"></ha-icon>
                <b
                  >${this._localizeDayname(
                    stateObj.attributes.deepsky_forecast_tomorrow_dayname
                  )}:</b
                >
                ${stateObj.attributes.deepsky_forecast_tomorrow_plain}
              </li>
              <li>
                <ha-icon icon="mdi:image-text"></ha-icon>
                <b
                  >${this._forecastDescription(
                    stateObj,
                    "deepsky_forecast_tomorrow_desc"
                  )}
                  ${stateObj.attributes
                    .deepsky_forecast_tomorrow_precipitation_amount6 > 0
                    ? html`, ${this._t("deepsky.precipitation")}:
                      ${stateObj.attributes
                        .deepsky_forecast_tomorrow_precipitation_amount6}
                      ${this._getUnit("precipitation")}`
                    : ""}
                </b>
              </li>
            `
          : ""}
      </div>
    `;
  }

  private _renderForecast(lang) {
    if (!this._forecasts || !this._forecasts.length || !this._config) {
      return [];
    }

    return html`
      <div class="forecast clear">
        <div class="forecastrow">
          <ha-icon icon="mdi:progress-clock"></ha-icon><br />
          ${this._config.graph_condition
            ? html`<ha-icon icon="mdi:weather-snowy-rainy"></ha-icon><br />`
            : ""}
          ${this._config.graph_cloudless
            ? html`<ha-icon icon="mdi:weather-night-partly-cloudy"></ha-icon
                ><br />`
            : ""}
          ${this._config.graph_seeing
            ? html`<ha-icon icon="mdi:waves"></ha-icon><br />`
            : ""}
          ${this._config.graph_transparency
            ? html`<ha-icon icon="mdi:safety-goggles"></ha-icon><br />`
            : ""}
          ${this._config.graph_calm
            ? html`<ha-icon icon="mdi:windsock"></ha-icon><br />`
            : ""}
          ${this._config.graph_li
            ? html`<ha-icon icon="mdi:hand-pointing-up"></ha-icon><br />`
            : ""}
          ${this._config.graph_precip
            ? html`<ha-icon icon="mdi:weather-rainy"></ha-icon>`
            : ""}
          ${this._config.graph_fog
            ? html`<ha-icon icon="mdi:weather-fog"></ha-icon>`
            : ""}
        </div>
        ${this._forecasts
          ? this._forecasts
              .slice(0, Math.min(Number(this._config.number_of_forecasts) || 5, 7))
              .map(
                (hourly) => html`
                  <div class="forecastrow">
                    <div class="forecastrowname">
                      ${new Date(hourly.datetime).toLocaleTimeString(lang, {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                      ${this._config.graph_condition
                        ? html`<div class="value_item_bold">
                            ${hourly.condition}
                          </div>`
                        : ""}
                      ${this._config.graph_cloudless
                        ? html`<div class="value_item">
                            ${hourly.cloudcover_percentage}
                          </div>`
                        : ""}
                      ${this._config.graph_seeing
                        ? html`<div class="value_item">
                            ${(
                              ((100 - hourly.seeing_percentage) * 2.5) /
                              100
                            ).toFixed(2)}
                          </div>`
                        : ""}
                      ${this._config.graph_transparency
                        ? html`<div class="value_item">
                            ${(
                              ((100 - hourly.transparency_percentage) * 1) /
                              100
                            ).toFixed(2)}
                          </div>`
                        : ""}
                      ${this._config.graph_calm
                        ? html`<div class="value_item">
                            ${this._windSpeed(hourly.wind_speed)}
                          </div>`
                        : ""}
                      ${this._config.graph_li
                        ? html`<div class="value_item">
                            ${hourly.lifted_index}
                          </div>`
                        : ""}
                      ${this._config.graph_precip
                        ? html`<div class="value_item">
                            ${hourly.precipitation_amount}
                          </div>`
                        : ""}
                      ${this._config.graph_fog
                        ? html`<div class="value_item">
                            ${hourly.fog_area_fraction}
                          </div>`
                        : ""}
                    </div>
                  </div>
                `
              )
          : ""}
        <div class="forecastrow">
          <br />
          ${this._config.graph_condition ? html`%<br />` : ""}
          ${this._config.graph_cloudless ? html`%<br />` : ""}
          ${this._config.graph_seeing ? html`asec<br />` : ""}
          ${this._config.graph_transparency ? html`mag<br />` : ""}
          ${this._config.graph_calm ? html`${this._windUnit()}<br />` : ""}
          ${this._config.graph_li ? html`°C<br />` : ""}
          ${this._config.graph_precip ? html`mm<br />` : ""}
          ${this._config.graph_fog ? html`mm<br />` : ""}
        </div>
      </div>
    `;
  }

  private _drawChart(chartCanvas: HTMLCanvasElement) {
    const lang = getLanguage(this._hass);

    if (!this._forecasts || !this._config || !chartCanvas) {
      return [];
    }

    const ctx = chartCanvas.getContext("2d");
    if (!ctx) {
      return [];
    }

    // Render forecast
    const forecast = this._chartForecast();

    const graphCondition = this._config.graph_condition;
    const graphCloudless = this._config.graph_cloudless;
    const graphTemperature = this._config.graph_temperature;
    const graphSeeing = this._config.graph_seeing;
    const graphTransparency = this._config.graph_transparency;
    const graphCalm = this._config.graph_calm;
    const graphLi = this._config.graph_li;
    const graphPrecip = this._config.graph_precip;
    const graphFog = this._config.graph_fog;

    const style = getComputedStyle(document.body);
    const backgroundColor = style.getPropertyValue("--card-background-color");
    const textColor = style.getPropertyValue("--primary-text-color");

    const colorCondition = this._config.line_color_condition
      ? this._config.line_color_condition
      : "#f07178";
    const colorConditionNight = this._config.line_color_condition_night
      ? this._config.line_color_condition_night
      : "#eeffff";
    const colorCloudless = this._config.line_color_cloudless
      ? this._config.line_color_cloudless
      : "#c3e88d";
    const colorCloudlessLevels = colorCloudless + "80";
    const colorTemperature = this._config.line_color_temperature
      ? this._config.line_color_temperature
      : "#ffcb6b";
    const colorSeeing = this._config.line_color_seeing
      ? this._config.line_color_seeing
      : "#ffcb6b";
    const colorTransparency = this._config.line_color_transparency
      ? this._config.line_color_transparency
      : "#82aaff";
    const colorCalm = this._config.line_color_calm
      ? this._config.line_color_calm
      : "#ff5370";
    const colorLi = this._config.line_color_li
      ? this._config.line_color_li
      : "#89ddff";
    const colorPrecip = this._config.line_color_precip
      ? this._config.line_color_precip
      : "#82aaff";
    const colorFog = this._config.line_color_fog
      ? this._config.line_color_fog
      : "#dde8ff";
    const colorDivider = style.getPropertyValue("--divider-color");
    const fillLine = false;

    const dateTime: string[] = [];
    const condition: number[] = [];
    const clouds: number[] = [];
    const clouds_high: number[] = [];
    const clouds_medium: number[] = [];
    const clouds_low: number[] = [];
    const temperature: number[] = [];
    const seeing: number[] = [];
    const transparency: number[] = [];
    const calm: number[] = [];
    const li: number[] = [];
    const precip: number[] = [];
    const fog: number[] = [];

    Chart.defaults.color = textColor;
    Chart.defaults.scale.grid.color = colorDivider;
    Chart.defaults.elements.line.fill = false;
    Chart.defaults.elements.line.tension = 0.4;
    Chart.defaults.elements.line.borderWidth = 1.5;
    Chart.defaults.elements.point.radius = 2;
    Chart.defaults.elements.point.hitRadius = 10;
    Chart.defaults.plugins.legend.position = "bottom";
    Chart.defaults.animation = false;
    Chart.defaults.transitions.active.animation.duration = 0;

    const colorConditionGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorCloudlessGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorTemperatureGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorSeeingGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorTransparencyGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorCalmGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorLiGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorPrecipGradient = ctx.createLinearGradient(0, 0, 0, 300);
    const colorFogGradient = ctx.createLinearGradient(0, 0, 0, 300);
    colorConditionGradient.addColorStop(0, colorCondition);
    colorConditionGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorCloudlessGradient.addColorStop(0, colorCloudless);
    colorCloudlessGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorTemperatureGradient.addColorStop(0, colorTemperature);
    colorTemperatureGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorSeeingGradient.addColorStop(0, colorSeeing);
    colorSeeingGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorTransparencyGradient.addColorStop(0, colorTransparency);
    colorTransparencyGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorCalmGradient.addColorStop(0, colorCalm);
    colorCalmGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorLiGradient.addColorStop(0, colorLi);
    colorLiGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorPrecipGradient.addColorStop(0, colorPrecip);
    colorPrecipGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    colorFogGradient.addColorStop(0, colorFog);
    colorFogGradient.addColorStop(1, "rgba(0, 0, 0, 0)");

    const sun_next_setting_astro = this._weather
      ? new Date(this._weather.attributes.sun_next_setting_astro).getHours()
      : 0;
    const sun_next_rising_astro = this._weather
      ? new Date(this._weather.attributes.sun_next_rising_astro).getHours()
      : 0;

    const astroDarknessBackgroundPlugin = {
      id: "astroDarknessBackground",
      beforeDraw(chart: any, _args: any, pluginOptions: any) {
        const {
          ctx,
          chartArea: { top, bottom, left, right },
        } = chart;

        const xAxis = chart.scales["x"];
        const labels = (chart.data.labels || []) as string[];
        if (!xAxis || !labels.length || !pluginOptions) return;

        const sunSetHour: number = pluginOptions.sunSetHour;
        const sunRiseHour: number = pluginOptions.sunRiseHour;
        const color: string =
          pluginOptions.color || "rgba(255, 255, 255, 0.06)"; // tweak to taste

        // Build mask per label: is this point in astronomical darkness?
        const darkMask = labels.map((label) => {
          const hour = new Date(label).getHours();
          if (Number.isNaN(hour)) return false;

          if (sunSetHour < sunRiseHour) {
            // Darkness between same-evening set and next-morning rise
            return hour >= sunSetHour && hour <= sunRiseHour;
          } else {
            // Darkness spans midnight
            return hour >= sunSetHour || hour <= sunRiseHour;
          }
        });

        ctx.save();
        ctx.fillStyle = color;

        // Find contiguous dark segments and draw rectangles
        let segmentStart: number | null = null;
        for (let i = 0; i < darkMask.length; i++) {
          const isDark = darkMask[i];
          const isLast = i === darkMask.length - 1;

          if (isDark && segmentStart === null) {
            segmentStart = i;
          }

          if ((segmentStart !== null && !isDark) || (segmentStart !== null && isLast)) {
            const startIndex = segmentStart;
            const endIndex = isLast && isDark ? i : i - 1;

            // Convert label positions to pixels on x-axis
            const xStart = xAxis.getPixelForValue(labels[startIndex]);
            const xEnd = xAxis.getPixelForValue(labels[endIndex]);
            const width = xEnd - xStart || 0;

            if (width !== 0) {
              ctx.fillRect(xStart, top, width, bottom - top);
            }
            segmentStart = null;
          }
        }

        ctx.restore();
      },
    };

    // Shades tonight's imaging window. The labels are hourly, so the window's start
    // and end are placed between them by their minutes.
    const imagingWindowBackgroundPlugin = {
      id: "imagingWindowBackground",
      beforeDraw(chart: any, _args: any, pluginOptions: any) {
        const xAxis = chart.scales["DateTimeAxis"] || chart.scales["x"];
        const labels = (chart.data.labels || []) as string[];
        if (!xAxis || labels.length < 2 || !pluginOptions?.start || !pluginOptions?.end) return;

        const { ctx, chartArea: { top, bottom } } = chart;
        if (xAxis.type === "linear") {
          // Time axis of the modern layout
          const xStart = xAxis.getPixelForValue(Math.max(new Date(pluginOptions.start).getTime(), xAxis.min));
          const xEnd = xAxis.getPixelForValue(Math.min(new Date(pluginOptions.end).getTime(), xAxis.max));
          if (xEnd <= xStart) return;
          ctx.save();
          ctx.fillStyle = pluginOptions.color;
          ctx.fillRect(xStart, top, xEnd - xStart, bottom - top);
          ctx.fillStyle = pluginOptions.stripColor;
          ctx.fillRect(xStart, top, xEnd - xStart, 3);
          ctx.restore();
          return;
        }
        const first = new Date(labels[0]).getTime();
        const step = new Date(labels[1]).getTime() - first;
        if (!step) return;
        const toIndex = (value: string) => (new Date(value).getTime() - first) / step;
        const startIndex = Math.max(toIndex(pluginOptions.start), 0);
        const endIndex = Math.min(toIndex(pluginOptions.end), labels.length - 1);
        if (endIndex <= startIndex) return;

        const xStart = xAxis.getPixelForValue(startIndex);
        const xEnd = xAxis.getPixelForValue(endIndex);
        ctx.save();
        ctx.fillStyle = pluginOptions.color;
        ctx.fillRect(xStart, top, xEnd - xStart, bottom - top);
        // A stronger strip at the top marks the window even over dark backgrounds
        ctx.fillStyle = pluginOptions.stripColor;
        ctx.fillRect(xStart, top, xEnd - xStart, 3);
        ctx.restore();
      },
    };

    const chartConfig: any = {
      type: "bar",
      data: {
        labels: dateTime,
        datasets: [
          {
            label: this._t("chart.condition"),
            type: "line",
            data: condition,
            yAxisID: "PercentageAxis",
            backgroundColor: colorConditionGradient,
            borderDash: [2, 4],
            fill: fillLine,
            borderWidth: 4,
            borderColor: colorCondition,
            pointStyle: "star",
          },
          {
            label: this._t("chart.cloudless"),
            type: "line",
            data: clouds,
            yAxisID: "PercentageAxis",
            backgroundColor: colorCloudlessGradient,
            fill: fillLine,
            borderColor: colorCloudless,
            pointBorderColor: colorCloudless,
            pointRadius: 0,
            pointStyle: "rect",
          },
          {
            label: this._t("chart.clouds_high"),
            type: "line",
            data: clouds_high,
            borderDash: [9, 2],
            yAxisID: "PercentageAxis",
            backgroundColor: colorCloudlessGradient,
            fill: fillLine,
            borderColor: colorCloudlessLevels,
            pointBorderColor: colorCloudless,
            pointRadius: 0,
            pointStyle: "rect",
          },
          {
            label: this._t("chart.clouds_medium"),
            type: "line",
            data: clouds_medium,
            borderDash: [6, 2],
            yAxisID: "PercentageAxis",
            backgroundColor: colorCloudlessGradient,
            fill: fillLine,
            borderColor: colorCloudlessLevels,
            pointBorderColor: colorCloudless,
            pointRadius: 0,
            pointStyle: "rect",
          },
          {
            label: this._t("chart.clouds_low"),
            type: "line",
            data: clouds_low,
            borderDash: [3, 2],
            yAxisID: "PercentageAxis",
            backgroundColor: colorCloudlessGradient,
            fill: fillLine,
            borderColor: colorCloudlessLevels,
            pointBorderColor: colorCloudless,
            pointRadius: 0,
            pointStyle: "rect",
          },

          {
            label: this._t("chart.temperature"),
            type: "line",
            data: temperature,
            yAxisID: "TemperatureAxis",
            backgroundColor: colorTemperatureGradient,
            fill: fillLine,
            borderColor: colorTemperature,
            pointBorderColor: colorTemperature,
            pointRadius: 0,
            pointStyle: "triangle",
          },

          {
            label: this._t("chart.seeing"),
            type: "line",
            data: seeing,
            yAxisID: "PercentageAxis",
            backgroundColor: colorSeeingGradient,
            fill: fillLine,
            borderColor: colorSeeing,
            pointBorderColor: colorSeeing,
            pointRadius: 0,
            pointStyle: "triangle",
          },

          {
            label: this._t("chart.transparency"),
            type: "line",
            data: transparency,
            yAxisID: "PercentageAxis",
            backgroundColor: colorTransparencyGradient,
            fill: fillLine,
            borderColor: colorTransparency,
            pointBorderColor: colorTransparency,
            pointRadius: 0,
            pointStyle: "circle",
          },

          {
            label: this._t("chart.calm"),
            type: "line",
            data: calm,
            yAxisID: "PercentageAxis",
            backgroundColor: colorCalmGradient,
            fill: fillLine,
            borderColor: colorCalm,
            pointBorderColor: colorCalm,
            pointRadius: 0,
            pointStyle: "circle",
          },

          {
            label: this._t("chart.lifted_index"),
            type: "line",
            data: li,
            yAxisID: "LiftedIndexAxis",
            backgroundColor: colorLiGradient,
            fill: fillLine,
            borderColor: colorLi,
            pointBorderColor: colorLi,
            pointRadius: 0,
            pointStyle: "circle",
          },

          {
            label: this._t("chart.precipitation"),
            type: "bar",
            data: precip,
            yAxisID: "PrecipitationAxis",
            backgroundColor: colorPrecipGradient,
            borderColor: colorPrecip,
            pointStyle: "circle",
          },

          {
            label: this._t("chart.fog"),
            type: "bar",
            data: fog,
            yAxisID: "PercentageAxis",
            backgroundColor: colorFogGradient,
            borderColor: colorFog,
            pointStyle: "circle",
          },
        ],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: true,
        layout: {
          padding: {
            bottom: 10,
          },
        },
        scales: {
          DateTimeAxis: {
            position: "top",
            grid: {
              display: false,
              drawTicks: false,
            },
            ticks: {
              maxRotation: 0,
              padding: 8,
              font: {
                size: 8,
              },
              callback: function (this: any, value) {
                const datetime = this.getLabelForValue(Number(value));
                return new Date(datetime).toLocaleTimeString(lang, {
                  hour12: false,
                  hour: "numeric",
                  minute: "numeric",
                });
              },
            },
          },
          PercentageAxis: {
            position: "left",
            beginAtZero: true,
            min: 0,
            max: 100,
            grid: {
              display: false,
              drawTicks: true,
            },
            ticks: {
              display: true,
              font: {
                size: 8,
              },
              callback: function (value) {
                return value + "%"; // Add unit
              },
            },
          },
          TemperatureAxis: {
            position: "right",
            beginAtZero: true,
            min: -10,
            max: 35,
            grid: {
              display: false,
              drawTicks: true,
            },
            ticks: {
              display: graphTemperature !== undefined ? !!graphTemperature : true,
              font: {
                size: 8,
              },
              callback: function (value) {
                return value + "°C"; // Add unit
              },
            },
          },
          LiftedIndexAxis: {
            position: "right",
            beginAtZero: true,
            min: -7,
            max: 7,
            grid: {
              display: false,
              drawTicks: true,
            },
            ticks: {
              display: graphLi !== undefined ? !!graphLi : true,
              font: {
                size: 8,
              },
              callback: function (value) {
                return value + "°C"; // Add unit
              },
            },
          },
          PrecipitationAxis: {
            position: "right",
            beginAtZero: true,
            min: 0,
            max: 1,
            grid: {
              display: false,
              drawTicks: true,
            },
            ticks: {
              display: graphPrecip !== undefined ? !!graphPrecip : true,
              font: {
                size: 8,
              },
              callback: function (value) {
                return value + "mm"; // Add unit
              },
            },
          },
          x: {
            grid: {
              display: false,
              drawTicks: true,
            },
            ticks: {
              display: false, // ✅ Hides X-axis labels
            },
          },
        },
        plugins: {
          legend: {
            display: true,
            position: "bottom",
            onClick: (_e, legendItem, legend) => {
              const index = legendItem.datasetIndex;
              const ci = legend.chart;
              ci.setDatasetVisibility(
                Number(index),
                !ci.isDatasetVisible(Number(index))
              );
              ci.update();
            },
            labels: {
              boxWidth: 10,
              font: {
                size: 8,
              },
              padding: 5,
              pointStyle: "circle",
              usePointStyle: true,
              generateLabels: (chart) => {
                return chart.data.datasets.map((ds: any, i) => ({
                  text: ds.label ?? "",
                  fontColor: textColor,
                  strokeStyle: ds.borderColor as any,
                  fillStyle: backgroundColor as any,
                  lineWidth: 2, //ds.borderWidth,
                  lineDash: ds.borderDash || [],
                  lineDashOffset: ds.borderDashOffset || 0,
                  hidden: !chart.isDatasetVisible(i),
                  datasetIndex: i,
                  index: i,
                }));
              },
              // Match by dataset index, the label text is translated
              filter: function (legendItem) {
                switch (legendItem.datasetIndex) {
                  case DATASET.CONDITION:
                    return !!graphCondition;
                  case DATASET.CLOUDLESS:
                  case DATASET.CLOUDS_HIGH:
                  case DATASET.CLOUDS_MEDIUM:
                  case DATASET.CLOUDS_LOW:
                    return !!graphCloudless;
                  case DATASET.TEMPERATURE:
                    return !!graphTemperature;
                  case DATASET.SEEING:
                    return !!graphSeeing;
                  case DATASET.TRANSPARENCY:
                    return !!graphTransparency;
                  case DATASET.CALM:
                    return !!graphCalm;
                  case DATASET.LI:
                    return !!graphLi;
                  case DATASET.PRECIP:
                    return !!graphPrecip;
                  case DATASET.FOG:
                    return !!graphFog;
                  default:
                    return false;
                }
              },
            },
          },
          tooltip: {
            caretSize: 0,
            caretPadding: 15,
            callbacks: {
              title: function (tooltipItem) {
                var datetime = tooltipItem[0].label;
                return new Date(datetime).toLocaleDateString(lang, {
                  month: "short",
                  day: "numeric",
                  weekday: "short",
                  hour: "numeric",
                  minute: "numeric",
                });
              },
              label: function (tooltipItem) {
                const units = {
                  0: "%",
                  1: "%",
                  2: "%",
                  3: "%",
                  4: "%",
                  5: "°C",
                  6: "%",
                  7: "%",
                  8: "%",
                  9: "°C",
                  10: "mm",
                  11: "%",
                };

                // Get dataset index and corresponding unit
                const datasetIndex = tooltipItem.datasetIndex; // Index of the data point
                const dataIndex = tooltipItem.dataIndex;

                const unit = units[datasetIndex] || "";
                const label = tooltipItem.dataset.label || "";
                const value = tooltipItem.raw;

                // Format tooltip text
                return `${label}: ${value}${unit}`;
              },
            },
          },
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore: custom plugin options not in Chart.js type definitions
          astroDarknessBackground: {
            sunSetHour: sun_next_setting_astro,
            sunRiseHour: sun_next_rising_astro,
            color: "rgba(0, 0, 0, 0.25)",
          },
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore: custom plugin options not in Chart.js type definitions
          imagingWindowBackground: {
            start: this._weather?.attributes.imaging_window_start,
            end: this._weather?.attributes.imaging_window_end,
            color: "rgba(195, 232, 141, 0.12)",
            stripColor: "rgba(195, 232, 141, 0.8)",
          },
        },
      },
      plugins: [
        astroDarknessBackgroundPlugin,
        imagingWindowBackgroundPlugin,
      ],
    };
    if (this._config.layout !== "classic") {
      this._modernizeChart(chartConfig);
    }
    this._forecastChart ||= new Chart(ctx, chartConfig);
  }

  // Cloud layers (high, medium, low) as rows of grey cells under the night
  // bar, one cell per forecast hour. The darker the cell, the more clouds.
  private _renderCloudLanes(span: { start: Date; end: Date }, pos: (date: Date) => number) {
    const HOUR = 3600 * 1000;
    const hours = (this._forecasts ?? [])
      .map((hourly) => ({ hourly, time: toDate(hourly.datetime) }))
      .filter(
        ({ time }) =>
          time && time.getTime() + HOUR > span.start.getTime() && time < span.end
      ) as Array<{ hourly: any; time: Date }>;
    if (!hours.length) return "";
    const rows: Array<[string, string]> = [
      [this._t("chart.clouds_high"), "cloud_area_fraction_high"],
      [this._t("chart.clouds_medium"), "cloud_area_fraction_medium"],
      [this._t("chart.clouds_low"), "cloud_area_fraction_low"],
    ];
    const clamp = (value) => Math.min(100, Math.max(0, Number(value) || 0));
    return html`<div class="m-lanes">
      ${rows.map(
        ([label, key]) => html`<div class="m-lane">
          <span class="m-lane-label">${label}</span>
          ${hours.map(({ hourly, time }) => {
            const cover = clamp(hourly[key]);
            const left = pos(time);
            const width = pos(new Date(time.getTime() + HOUR)) - left;
            const hour = String(time.getHours()).padStart(2, "0");
            return width > 0
              ? html`<i
                  style="left: ${left}%; width: ${width}%; background: color-mix(in srgb, var(--aw-cloud) ${Math.round(cover * 0.9)}%, transparent)"
                  title="${label} ${hour}:00: ${Math.round(cover)} %"
                ></i>`
              : "";
          })}
        </div>`
      )}
    </div>`;
  }

  // Changes the chart for the modern layout: twilight, Moon and the current
  // time in the background, no cloud layer lines while the timeline shows them,
  // larger labels, a tooltip with all values of an hour, fewer axes, fewer
  // series at the start and the condition line colored by its level.
  private _modernizeChart(config: any) {
    const card = this;
    const lang = getLanguage(this._hass);
    const host = getComputedStyle(this);
    const cssVar = (name: string, fallback: string) =>
      host.getPropertyValue(name).trim() || fallback;
    const moonColor = cssVar("--aw-moon", "#b9c0cc");
    const textColor = getComputedStyle(document.body).getPropertyValue("--primary-text-color") || "#e1e1e1";
    // Line colors of the five condition levels. The bad levels are lighter
    // than the cells of the deep sky forecast, so the line stays visible.
    const levelColors = ["#8a8f99", "#6f9c86", "#5fb07a", "#8fd18a", "#c3f0a0"];
    const levelColor = (value: number) => levelColors[Math.max(1, conditionLevel(value)) - 1];
    const DAY = 24 * 3600 * 1000;

    const datasets = config.data.datasets;
    // Cloudless dashed, so it stays apart from the green condition line
    Object.assign(datasets[DATASET.CLOUDLESS], { borderDash: [6, 4] });
    Object.assign(datasets[DATASET.CONDITION], {
      borderDash: [],
      borderWidth: 3,
      borderColor: levelColors[3],
      pointRadius: 0,
      pointHoverRadius: 4,
      pointStyle: "circle",
      segment: {
        borderColor: (ctx) => levelColor((ctx.p0.parsed.y + ctx.p1.parsed.y) / 2),
      },
    });
    // The night timeline shows the cloud layers as rows, so the chart leaves
    // out their lines while the timeline is shown
    const lanesInTimeline = this._config.details !== false;
    if (lanesInTimeline) {
      for (const index of [DATASET.CLOUDS_HIGH, DATASET.CLOUDS_MEDIUM, DATASET.CLOUDS_LOW]) {
        datasets[index].hidden = true;
      }
    }
    // Only condition, cloudless, seeing and transparency at the start, the
    // others can be switched on in the legend
    for (const index of [DATASET.TEMPERATURE, DATASET.CALM, DATASET.LI, DATASET.PRECIP, DATASET.FOG]) {
      datasets[index].hidden = true;
    }

    const options = config.options;
    const scales = options.scales;
    for (const scale of Object.values(scales) as any[]) {
      if (scale.ticks?.font) scale.ticks.font.size = 10;
    }
    // Axes of hidden series disappear with them; LI has no axis of its own,
    // its values are in the tooltip
    scales.TemperatureAxis.display = "auto";
    scales.PrecipitationAxis.display = "auto";
    scales.LiftedIndexAxis.display = false;
    // The time axis matches the night timeline: it starts now, spans 24 or
    // 48 hours and has the same ticks. The value axes are drawn inside the
    // chart and the chart is indented like the timeline, so the hours of the
    // chart are right below the hours of the timeline.
    const hours = this._chartHours();
    const span = timelineSpan(hours);
    for (const id of ["DateTimeAxis", "x"]) {
      Object.assign(scales[id], {
        type: "linear",
        offset: false,
        bounds: "data",
        min: span.start.getTime(),
        max: span.end.getTime(),
      });
    }
    scales.DateTimeAxis.afterBuildTicks = (axis) => {
      const current = { start: new Date(axis.min), end: new Date(axis.max) };
      axis.ticks = hourTicks(current, hours === 48 ? 4 : 2).map((date) => ({
        value: date.getTime(),
      }));
    };
    scales.DateTimeAxis.ticks.autoSkip = false;
    scales.DateTimeAxis.ticks.font.size = 11;
    scales.DateTimeAxis.ticks.callback = (value) =>
      String(new Date(Number(value)).getHours()).padStart(2, "0");
    for (const id of ["PercentageAxis", "TemperatureAxis", "LiftedIndexAxis", "PrecipitationAxis"]) {
      scales[id].ticks.mirror = true;
      scales[id].grid.drawTicks = false;
      scales[id].afterFit = (axis) => {
        axis.width = 0;
      };
    }
    // Only 0, 50 and 100 %, small and pale, just above their lines so the
    // Moon strip and the lines don't run through them
    Object.assign(scales.PercentageAxis.ticks, {
      stepSize: 50,
      labelOffset: -7,
      color: getComputedStyle(document.body).getPropertyValue("--secondary-text-color") || "#9b9b9b",
    });
    scales.PercentageAxis.ticks.font.size = 9;
    options.layout = { padding: { left: 18, right: 0, bottom: 10 } };
    options.plugins.tooltip.callbacks.title = (items) =>
      items.length
        ? new Date(items[0].parsed.x).toLocaleDateString(lang, {
            month: "short",
            day: "numeric",
            weekday: "short",
            hour: "numeric",
            minute: "numeric",
          })
        : "";

    options.interaction = { mode: "index", intersect: false };
    const legend = options.plugins.legend;
    legend.labels.font.size = 11;
    legend.labels.padding = 8;
    const filter = legend.labels.filter;
    legend.labels.filter = (item, data) =>
      !(
        lanesInTimeline &&
        [DATASET.CLOUDS_HIGH, DATASET.CLOUDS_MEDIUM, DATASET.CLOUDS_LOW].includes(item.datasetIndex)
      ) && filter(item, data);
    options.plugins.tooltip.caretPadding = 8;

    // Twilight like the night timeline, the Moon as a strip at the bottom and
    // a line at the current time
    const skyPlugin = {
      id: "awSky",
      beforeDraw(chart: any) {
        const a = card._weather?.attributes;
        const xAxis = chart.scales.DateTimeAxis;
        if (!a || !xAxis) return;
        const xOf = (date: Date) => xAxis.getPixelForValue(date.getTime());
        const { ctx, chartArea } = chart;
        const { top, bottom, left, right } = chartArea;

        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, right - left, bottom - top);
        ctx.clip();

        const night = nightEvents(a);
        if (night) {
          for (let k = 0; k < 4; k++) {
            const shift = (date?: Date) => (date ? new Date(date.getTime() + k * DAY) : undefined);
            const start = shift(night.start) as Date;
            const end = shift(night.end) as Date;
            const xs = xOf(start);
            const xe = xOf(end);
            if (xe < left || xs > right || xe <= xs) continue;
            const span = end.getTime() - start.getTime();
            const gradient = ctx.createLinearGradient(xs, 0, xe, 0);
            const shade = (alpha: number) => `rgba(11, 16, 32, ${alpha})`;
            gradient.addColorStop(0, shade(0));
            const stops: Array<[Date | undefined, number]> = [
              [night.sunset, 0.08],
              [night.civilDusk, 0.2],
              [night.nauticalDusk, 0.32],
              [night.astroDusk, 0.45],
              [night.astroDawn, 0.45],
              [night.nauticalDawn, 0.32],
              [night.civilDawn, 0.2],
              [night.sunrise, 0.08],
            ];
            for (const [date, alpha] of stops) {
              const shifted = shift(date);
              if (!shifted) continue;
              const offset = (shifted.getTime() - start.getTime()) / span;
              gradient.addColorStop(Math.min(1, Math.max(0, offset)), shade(alpha));
            }
            gradient.addColorStop(1, shade(0));
            ctx.fillStyle = gradient;
            ctx.fillRect(xs, top, xe - xs, bottom - top);
          }
        }

        const moon = moonUpIntervals(
          toDate(a.moon_next_rising),
          toDate(a.moon_next_setting),
          new Date(xAxis.min),
          new Date(xAxis.max)
        );
        ctx.fillStyle = moonColor;
        ctx.globalAlpha = 0.7;
        for (const [from, to] of moon) {
          ctx.fillRect(xOf(from), bottom - 3, xOf(to) - xOf(from), 3);
        }
        ctx.globalAlpha = 1;

        const now = xOf(new Date());
        if (now >= left && now <= right) {
          ctx.fillStyle = textColor;
          ctx.globalAlpha = 0.6;
          ctx.fillRect(now - 0.75, top, 1.5, bottom - top);
        }
        ctx.restore();
      },
    };

    // Vertical line at the hour under the pointer
    const crosshairPlugin = {
      id: "awCrosshair",
      afterDatasetsDraw(chart: any) {
        const active = chart.tooltip?.getActiveElements?.() ?? [];
        if (!active.length) return;
        const x = active[0].element.x;
        const { ctx, chartArea } = chart;
        ctx.save();
        ctx.strokeStyle = textColor;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
        ctx.restore();
      },
    };

    config.plugins = [
      skyPlugin,
      ...config.plugins.filter((plugin) => plugin.id !== "astroDarknessBackground"),
      crosshairPlugin,
    ];
  }

  // Forecast hours of the chart: the classic layout takes number_of_forecasts,
  // the modern one the hours from now over 24 or 48 hours like the timeline,
  // with one hour more on each side so the lines reach the edges
  private _chartForecast(): any[] {
    if (this._config.layout === "classic") {
      return this._forecasts.slice(0, Number(this._config.number_of_forecasts) || 5);
    }
    const HOUR = 3600 * 1000;
    const span = timelineSpan(this._chartHours());
    return this._forecasts.filter((hourly) => {
      const time = toDate(hourly.datetime)?.getTime();
      return (
        time !== undefined &&
        time > span.start.getTime() - HOUR &&
        time < span.end.getTime() + HOUR
      );
    });
  }

  private _chartHours(): number {
    return Number(this._config.chart_hours) >= 48 ? 48 : 24;
  }

  private _updateChart() {
    if (!this._forecasts || !this._config || !this._forecastChart) {
      return;
    }

    // Update forecast
    const forecast = this._chartForecast();

    const graphCondition = this._config.graph_condition;
    const graphCloudless = this._config.graph_cloudless;
    const graphTemperature = this._config.graph_temperature;
    const graphSeeing = this._config.graph_seeing;
    const graphTransparency = this._config.graph_transparency;
    const graphCalm = this._config.graph_calm;
    const graphLi = this._config.graph_li;
    const graphPrecip = this._config.graph_precip;
    const graphFog = this._config.graph_fog;

    const dateTime: string[] = [];
    const condition: number[] = [];
    const clouds: number[] = [];
    const clouds_high: number[] = [];
    const clouds_medium: number[] = [];
    const clouds_low: number[] = [];
    const temperature: number[] = [];
    const seeing: number[] = [];
    const transparency: number[] = [];
    const calm: number[] = [];
    const li: number[] = [];
    const precip: number[] = [];
    let precipMax = 0;
    const fog: number[] = [];

    for (let i = 0; i < forecast.length; i++) {
      const d = forecast[i];
      dateTime.push(d.datetime);
      if (graphCondition != undefined ? graphCondition : true) {
        condition.push(d.condition);
      }
      if (graphCloudless != undefined ? graphCloudless : true) {
        clouds.push(d.cloudless_percentage);
        clouds_high.push(100 - d.cloud_area_fraction_high);
        clouds_medium.push(100 - d.cloud_area_fraction_medium);
        clouds_low.push(100 - d.cloud_area_fraction_low);
      }
      if (graphTemperature != undefined ? graphTemperature : true) {
        temperature.push(d.temperature);
      }
      if (graphSeeing != undefined ? graphSeeing : true) {
        seeing.push(d.seeing_percentage);
      }
      if (graphTransparency != undefined ? graphTransparency : true) {
        transparency.push(d.transparency_percentage);
      }
      if (graphCalm != undefined ? graphCalm : true) {
        calm.push(d.calm_percentage);
      }
      if (graphLi != undefined ? graphLi : true) {
        li.push(d.lifted_index);
      }
      if (graphPrecip != undefined ? graphPrecip : true) {
        precip.push(d.precipitation_amount);
        if (d.precipitation_amount > precipMax) {
          precipMax = d.precipitation_amount;
        }
      }
      if (graphFog != undefined ? graphFog : true) {
        fog.push(d.fog_area_fraction);
      }
    }

    // Highlight points during astronomical darkness
    const sun_next_setting_astro = new Date(
      this._weather.attributes.sun_next_setting_astro
    ).getHours();
    const sun_next_rising_astro = new Date(
      this._weather.attributes.sun_next_rising_astro
    ).getHours();

    const colorCondition =
      this._config.line_color_condition || "#f07178";
    const colorConditionNight =
      this._config.line_color_condition_night || "#eeffff";

    const condPointBorderColor: string[] = [];
    const condPointRadius: number[] = [];

    for (let idx = 0; idx < dateTime.length; idx++) {
      const hour = new Date(dateTime[idx]).getHours();

      let inAstroDarkness = false;
      if (sun_next_setting_astro < sun_next_rising_astro) {
        // Darkness between same-evening set and next-morning rise
        inAstroDarkness =
          hour >= sun_next_setting_astro && hour <= sun_next_rising_astro;
      } else {
        // Darkness spans midnight (set late, rise next day)
        inAstroDarkness =
          hour >= sun_next_setting_astro || hour <= sun_next_rising_astro;
      }

      if (inAstroDarkness) {
        condPointBorderColor.push(colorConditionNight); // white
        condPointRadius.push(5);                        // visible point
      } else {
        condPointBorderColor.push(colorCondition);      // normal color or none
        condPointRadius.push(0);                        // hidden point
      }
    }

    if (this._forecastChart) {
      if (this._config.layout === "classic") {
        this._forecastChart.data.labels = dateTime;
      } else {
        // The modern chart has a time axis from now, like the timeline
        this._forecastChart.data.labels = dateTime.map((value) => new Date(value).getTime());
        const span = timelineSpan(this._chartHours());
        const scales: any = this._forecastChart.options.scales;
        for (const id of ["DateTimeAxis", "x"]) {
          scales[id].min = span.start.getTime();
          scales[id].max = span.end.getTime();
        }
      }
      this._forecastChart.data.datasets[DATASET.CONDITION].data = condition;
      this._forecastChart.data.datasets[DATASET.CLOUDLESS].data = clouds;
      this._forecastChart.data.datasets[DATASET.CLOUDS_HIGH].data = clouds_high;
      this._forecastChart.data.datasets[DATASET.CLOUDS_MEDIUM].data = clouds_medium;
      this._forecastChart.data.datasets[DATASET.CLOUDS_LOW].data = clouds_low;
      this._forecastChart.data.datasets[DATASET.TEMPERATURE].data = temperature;
      this._forecastChart.data.datasets[DATASET.SEEING].data = seeing;
      this._forecastChart.data.datasets[DATASET.TRANSPARENCY].data = transparency;
      this._forecastChart.data.datasets[DATASET.CALM].data = calm;
      this._forecastChart.data.datasets[DATASET.LI].data = li;
      this._forecastChart.data.datasets[DATASET.PRECIP].data = precip;
      this._forecastChart.data.datasets[DATASET.FOG].data = fog;

      // Apply the per-point styling to the "Condition" dataset. The modern
      // layout colors the line by condition instead.
      if (this._config.layout === "classic") {
        const conditionDataset: any = this._forecastChart.data.datasets[DATASET.CONDITION];
        conditionDataset.pointBorderColor = condPointBorderColor;
        conditionDataset.pointRadius = condPointRadius;
      }

      const imagingWindow: any = (this._forecastChart.options.plugins as any)
        .imagingWindowBackground;
      if (imagingWindow) {
        imagingWindow.start = this._weather?.attributes.imaging_window_start;
        imagingWindow.end = this._weather?.attributes.imaging_window_end;
      }

      rescaleY(this._forecastChart, {
        axisId: "PrecipitationAxis",
        precipMax: precipMax,
        pad: 0.15,
      });

      this._forecastChart.update("none");
    }
  }

  private _formatTime(value: string, lang: string): string {
    return new Date(value).toLocaleTimeString(lang, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }

  // "22:40–03:00", or "–" without a window
  private _formatTimeRange(start: string | null, end: string | null, lang: string): string {
    if (!start || !end) return "–";
    return `${this._formatTime(start, lang)}–${this._formatTime(end, lang)}`;
  }

  // "23:00", "now" once the time has passed, or "–" without one
  private _formatTimeOrNow(value: string | null, lang: string): string {
    if (!value) return "–";
    if (new Date(value).getTime() <= Date.now()) return this._t("details.now");
    return this._formatTime(value, lang);
  }

  private _t(
    key: TranslationKey,
    params: Record<string, string | number> = {}
  ) {
    return localize(this._hass, key, params);
  }

  // The integration sends the condition in English ("Excellent" ... "Bad")
  private _conditionPlain(condition: string) {
    const key = String(condition ?? "").toLowerCase();
    return ["excellent", "good", "fair", "poor", "bad"].includes(key)
      ? this._t(`condition.${key}` as TranslationKey)
      : condition;
  }

  // Home Assistant converts the wind speed of the weather entity and its
  // forecast to the unit it names in wind_speed_unit (km/h by default in
  // metric systems). Older versions without that attribute sent m/s.
  private _windUnit(): string {
    return this._weather?.attributes?.wind_speed_unit ?? this._getUnit("wind_speed");
  }

  private _windSpeed(value) {
    if (this._weather?.attributes?.wind_speed_unit) return value;
    return this._getUnit("wind_speed") == "m/s" ? value : Math.round(value * 2.23694);
  }

  private _getUnit(measure) {
    if (this._hass) {
      const lengthUnit = this._hass.config.unit_system.length;
      switch (measure) {
        case "air_pressure":
          return lengthUnit === "km" ? "hPa" : "inHg";
        case "length":
          return lengthUnit;
        case "precipitation":
          return lengthUnit === "km" ? "mm" : "in";
        case "temperature":
          return lengthUnit === "km" ? "°C" : "°F";
        case "wind_speed":
          return lengthUnit === "km" ? "m/s" : "mph";
        default:
          return this._hass.config.unit_system.length || "";
      }
    } else {
      return "km";
    }
  }

  // The integration sends English day names (Python strftime("%A")).
  // Map them to a weekday and format that in the user's language.
  private _localizeDayname(dayname: string) {
    const index = WEEKDAYS.indexOf(dayname);
    if (index < 0 || !this._hass) {
      return dayname;
    }
    const lang = getLanguage(this._hass);
    // 2023-01-01 was a Sunday, UTC avoids shifts by the browser's timezone
    const date = new Date(Date.UTC(2023, 0, 1 + index));
    try {
      const weekday = new Intl.DateTimeFormat(lang, {
        weekday: "long",
        timeZone: "UTC",
      }).format(date);
      // Used as a label at the start of the line, e.g. "lundi" -> "Lundi"
      return weekday.charAt(0).toLocaleUpperCase(lang) + weekday.slice(1);
    } catch (e) {
      return dayname;
    }
  }

  // Since AstroWeather 0.82.0 the deep sky forecast description sensors have
  // translated states. Find the sensor of the same device by its translation key
  // and let Home Assistant format its state. Older versions fall back to the
  // English attribute of the weather entity.
  private _forecastDescription(stateObj, translationKey: string) {
    const fallback = stateObj.attributes[translationKey];
    const hass = this._hass as any;
    if (!hass?.entities || typeof hass.formatEntityState !== "function") {
      return fallback;
    }
    const deviceId = hass.entities[this._config.entity]?.device_id;
    if (!deviceId) {
      return fallback;
    }
    const sensor: any = Object.values(hass.entities).find(
      (entry: any) =>
        entry.platform === "astroweather" &&
        entry.device_id === deviceId &&
        entry.translation_key === translationKey
    );
    const sensorState = sensor ? hass.states[sensor.entity_id] : undefined;
    if (
      !sensorState ||
      sensorState.state === "unknown" ||
      sensorState.state === "unavailable"
    ) {
      return fallback;
    }
    return hass.formatEntityState(sensorState);
  }

  private _handlePopup(e, entity) {
    e.stopPropagation();
    this._handleClick(
      this,
      this._hass,
      this._config.tap_action,
      entity.entity_id || entity
    );
  }

  private _handleClick(node, hass, actionConfig, entityId) {
    let e;

    if (actionConfig) {
      switch (actionConfig.action) {
        case "more-info": {
          e = new Event("hass-more-info", { composed: true });
          e.detail = { entityId };
          node.dispatchEvent(e);
          break;
        }
        case "navigate": {
          if (!actionConfig.navigation_path) return;
          window.history.pushState(null, "", actionConfig.navigation_path);
          e = new Event("location-changed", { composed: true });
          e.detail = { replace: false };
          window.dispatchEvent(e);
          break;
        }
        case "call-service": {
          if (!actionConfig.service) return;
          const [domain, service] = actionConfig.service.split(".", 2);
          const data = { ...actionConfig.data };
          hass.callService(domain, service, data);
          break;
        }
        case "url": {
          if (!actionConfig.url_path) return;
          window.location.href = actionConfig.url_path;
          break;
        }
        case "fire-dom-event": {
          e = new Event("ll-custom", { composed: true, bubbles: true });
          e.detail = actionConfig;
          node.dispatchEvent(e);
          break;
        }
      }
    }
  }
}
