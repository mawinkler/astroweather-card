import { css } from "lit";

const style = css`
    .chart-container {
        position: relative;
        aspect-ratio: 16/8;
        height: auto;
        width: 100%;
        will-change: transform;
        transform: translateZ(0);       /* helps WKWebView compositing */
        backface-visibility: hidden;
        contain: layout paint;          /* isolate layout/paint; size removed so max-height applies */
    }
    canvas {
        width: 100% !important;
        height: 100% !important;
    }

    ha-card {
        cursor: pointer;
        overflow: hidden;
        letter-spacing: -0.288px;
        font-weight: 400;
    }

    .spacer {
    }

    .clear {
        clear: both;
    }

    .current {
        margin-bottom: 4px;
        font-size: 24px;
        color: var(--primary-text-color);
        line-height: 48px;
        align-items: center;
    }

    .current-location {
        position: relative;
        font-size: 24px;
    }

    .current-condition {
        position: absolute;
        /* font-size: 14px; */
        right: 16px;
    }

    .details {
        font-size: 14px;
        color: var(--primary-text-color);
        list-style: none;
        margin-bottom: 16px;
    }

    /* Conditions, sun, moon, time: each section lays out its own pairs */
    .details-section {
        display: flex;
        flex-flow: row wrap;
        justify-content: space-between;
    }

    .details-section + .details-section {
        border-top: 1px solid var(--divider-color);
        margin-top: 4px;
        padding-top: 4px;
    }

    .details ha-icon {
        height: 12px;
        font-size: 14px;
        color: var(--paper-item-icon-color);
    }

    .details li {
        flex-basis: auto;
        width: 50%;
    }

    .details li:nth-child(2n) {
        text-align: right;
        width: 50%;
    }

    .details li:nth-child(2n) ha-icon {
        height: 12px;
        font-size: 14px;
        margin-right: 0;
        margin-left: 5px;
        float: right;
    }

    .deepskyforecast {
        font-size: 14px;
        display: flex;
        flex-flow: column wrap;
        justify-content: space-between;
        color: var(--primary-text-color);
        list-style: none;
        margin-bottom: 16px;
    }

    .deepskyforecast ha-icon {
        height: 12px;
        font-size: 14px;
        color: var(--paper-item-icon-color);
    }

    .deepskyforecast li {
        flex-basis: auto;
        width: 100%;
    }

    .unit {
        font-size: 12px;
    }

    .forecast {
        width: 100%;
        margin: 0 auto;
        display: flex;
        margin-bottom: 16px;
    }

    .forecast ha-icon {
        height: 12px;
        font-size: 12px;
        margin-right: 5px;
        color: var(--paper-item-icon-color);
        text-align: left;
    }

    .forecastrow {
        font-size: 14px;
        flex: 1;
        display: block;
        text-align: right;
        color: var(--primary-text-color);
        line-height: 2;
        box-sizing: border-box;
    }

    .forecastrowname {
        text-transform: uppercase;
    }

    .forecast .forecastrow:first-child {
        margin-left: 0;
        text-align: left;
    }

    .forecast .forecastrow:nth-last-child(1) {
        border-right: none;
        margin-right: 0;
    }

    .value_item {
    }

    .value_item_bold {
        font-weight: bold;
    }

    .label {
        font-weight: bold;
        text-align: center;
    }

    .center {
        display: block;
        margin-top: auto;
        margin-bottom: auto;
        margin-left: auto;
        margin-right: auto;
        background: var(
            --ha-card-background,
            var(--card-background-color, white)
        );
        box-shadow: var(--ha-card-box-shadow, none);
        color: var(--primary-text-color);
        transition: all 0.3s ease-out 0s;
        position: relative;
        border-radius: var(--ha-card-border-radius, 12px);
        width: 100%;
    }

    .withMargin {
        margin: 5%;
    }

    .withoutMargin {
        margin: 0;
    }

    .not-found {
        flex: 1;
        background-color: yellow;
        color: black;
        padding: 8px;
    }
    /* Modern layout */
    :host {
        --aw-level-1: #2a2f3a;
        --aw-level-2: #35524a;
        --aw-level-3: #3f7a5c;
        --aw-level-4: #56a06c;
        --aw-level-5: #8fd18a;
        --aw-window: #7cc47f;
        --aw-dew: #82aaff;
        --aw-moon: #b9c0cc;
        --aw-cloud: #a7afb9;
    }
    .modern {
        display: flex;
        flex-direction: column;
        color: var(--primary-text-color);
        font-size: 14px;
        font-variant-numeric: tabular-nums;
        letter-spacing: normal;
        margin-bottom: 16px;
    }
    .m-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 14px 0;
    }
    .m-section:first-child {
        padding-top: 0;
    }
    .m-section + .m-section {
        border-top: 1px solid var(--divider-color);
    }
    .m-muted {
        color: var(--secondary-text-color);
        font-size: 12px;
    }
    .m-heading {
        font-weight: 500;
    }
    .m-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 6px;
    }
    .m-title {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
    .m-location {
        font-size: 24px;
        line-height: 1.2;
    }
    .m-condition {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-shrink: 0;
    }
    .m-condition-text {
        text-align: right;
    }
    .m-condition-plain {
        font-size: 20px;
        font-weight: 500;
    }
    .m-ring-track {
        fill: none;
        stroke: var(--divider-color);
        stroke-width: 6;
    }
    .m-ring {
        fill: none;
        stroke-width: 6;
        stroke-linecap: round;
        stroke: var(--aw-level-4);
    }
    .m-ring.level-1 { stroke: var(--aw-level-1); }
    .m-ring.level-2 { stroke: var(--aw-level-2); }
    .m-ring.level-3 { stroke: var(--aw-level-3); }
    .m-ring.level-5 { stroke: var(--aw-level-5); }
    .m-ring-text {
        fill: var(--primary-text-color);
        font-size: 14px;
        font-weight: 500;
    }
    .m-tiles {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
        gap: 8px;
    }
    .m-tile {
        background: var(--secondary-background-color);
        border-radius: 10px;
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
    .m-tile-value {
        font-size: 20px;
        font-weight: 500;
        line-height: 1.2;
    }
    .m-tile-value .m-unit {
        white-space: nowrap;
    }
    .m-tile .m-muted {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .m-unit {
        font-size: 12px;
        font-weight: 400;
        color: var(--secondary-text-color);
    }
    .m-row-header {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 12px;
    }
    /* Leaves room on the left for the labels of the cloud rows */
    .m-timeline {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-left: 18px;
    }
    .m-lanes {
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin-top: -2px;
    }
    .m-lane {
        position: relative;
        height: 7px;
    }
    .m-lane i {
        position: absolute;
        top: 0;
        bottom: 0;
        border-right: 1px solid var(--card-background-color, transparent);
        box-sizing: border-box;
    }
    .m-lane-label {
        position: absolute;
        right: 100%;
        top: -4px;
        padding-right: 5px;
        font-size: 10px;
        line-height: 14px;
        color: var(--secondary-text-color);
    }
    .m-moon-track {
        position: relative;
        height: 16px;
    }
    .m-moon-up {
        position: absolute;
        top: 11px;
        height: 4px;
        border-radius: 2px;
        background: var(--aw-moon);
    }
    .m-moon-label {
        position: absolute;
        top: -3px;
        font-size: 11px;
        color: var(--secondary-text-color);
        white-space: nowrap;
    }
    .m-bar {
        position: relative;
        height: 32px;
        border-radius: 8px;
        overflow: hidden;
    }
    .m-clouds {
        position: absolute;
        inset: 0;
    }
    .m-cloud-hour {
        position: absolute;
        top: 0;
        bottom: 0;
    }
    .m-window {
        position: absolute;
        top: 0;
        bottom: 0;
        background: color-mix(in srgb, var(--aw-window) 25%, transparent);
        border-top: 4px solid var(--aw-window);
        box-sizing: border-box;
    }
    .m-dew {
        position: absolute;
        top: 7px;
        transform: translateX(-50%);
        color: var(--aw-dew);
        --mdc-icon-size: 16px;
    }
    .m-ticks {
        position: relative;
        height: 14px;
        font-size: 11px;
        color: var(--secondary-text-color);
    }
    .m-ticks span {
        position: absolute;
        transform: translateX(-50%);
    }
    .m-legend,
    .m-list {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
        gap: 4px 16px;
        font-size: 13px;
    }
    .m-legend > div,
    .m-list > div {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        white-space: nowrap;
    }
    .m-legend .m-muted,
    .m-list .m-muted {
        font-size: 13px;
    }
    .m-key {
        display: inline-block;
        width: 10px;
        height: 10px;
        margin-right: 6px;
        border-radius: 2px;
    }
    .m-key-window { background: var(--aw-window); }
    .m-key-dew { background: var(--aw-dew); border-radius: 5px; }
    .m-key-cloud { background: var(--aw-cloud); }
    .m-key-moon { background: var(--aw-moon); height: 4px; vertical-align: middle; }
    .m-strip-day {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
    .m-strip {
        display: grid;
        gap: 2px;
    }
    .m-cell {
        height: 14px;
        border-radius: 3px;
        background: var(--divider-color);
        opacity: 0.4;
    }
    .m-cell.level-1 { background: var(--aw-level-1); opacity: 1; }
    .m-cell.level-2 { background: var(--aw-level-2); opacity: 1; }
    .m-cell.level-3 { background: var(--aw-level-3); opacity: 1; }
    .m-cell.level-4 { background: var(--aw-level-4); opacity: 1; }
    .m-cell.level-5 { background: var(--aw-level-5); opacity: 1; }
    .m-strip-legend {
        display: flex;
        justify-content: space-between;
        align-items: center;
    }
    .m-scale {
        display: flex;
        align-items: center;
        gap: 6px;
    }
    .m-scale-bar {
        display: inline-block;
        width: 60px;
        height: 6px;
        border-radius: 3px;
        background: linear-gradient(
            90deg,
            var(--aw-level-1),
            var(--aw-level-2),
            var(--aw-level-3),
            var(--aw-level-4),
            var(--aw-level-5)
        );
    }
    .m-moon {
        display: flex;
        align-items: center;
        gap: 12px;
        background: var(--secondary-background-color);
        border-radius: 10px;
        padding: 8px 12px;
    }
    .m-moon-dark { fill: #3a3f4b; }
    .m-moon-lit { fill: #e8e6dc; }
    .m-moon-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
`;

export default style;
