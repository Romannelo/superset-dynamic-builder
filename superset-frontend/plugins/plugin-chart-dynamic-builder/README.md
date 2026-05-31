# Dynamic Chart Builder

Dynamic Chart Builder is a Superset chart plugin that lets chart owners define an allowed pool of metrics and dimensions in Explore, then lets dashboard viewers change the rendered chart directly inside the chart tile.

## Current Capabilities

- Chart type switcher: line, bar, area, scatter, box plot.
- Excel-like field blocks for X-axis, breakdown, and measures.
- Runtime panel tabs for Settings and Customization so the chart fits in the
  standard Superset viewport.
- Runtime metric multi-select with stable ordering and compact per-measure
  settings.
- Per-measure chart type, color, and primary/secondary axis overrides inside
  the measures selector.
- Breakdown value filtering before pivot aggregation.
- Separate developer allowlists for X-axis fields and split fields.
- Runtime dimension selection for categories and series splits.
- Runtime X-axis sorting with ascending and descending icon buttons.
- Runtime visual customization for series width, opacity, chart grid offsets,
  grid mode, editable axis labels, and independent primary/secondary axis
  ranges.
- Runtime chart type select and smoothing control for softer lines/bars.
- Runtime colors for each split value, for example country or product.
- Runtime time-grain switching for configured time axes.
- Dynamic runtime data queries after users change X-axis, split field, selected
  metrics, time grain, or split-value filters.
- Runtime queries request only the currently selected fields and metrics.
- Split-value filtering is applied both in the backend query and in the local
  pivot fallback.
- Client-side chart rebuilding with ECharts from the latest runtime query
  result.
- Browser-local runtime state persistence via `localStorage`.
- Excel export as a native `.xlsx` workbook with a first `Chart` worksheet and
  a hidden source `Data` worksheet.

## Owner Configuration

In Explore, the owner configures:

- dataset
- metrics, used as the allowed runtime metric pool
- X-axis fields, used as the allowed runtime category/time axis pool
- split fields, used as the allowed runtime breakdown pool
- Dimensions can stay empty when X-axis fields and split fields are configured
  in the developer section.
- default chart type
- allowed time intervals and source grain
- whether field hints and the breakdown block are visible
- row limit and standard ECharts display controls

## Dashboard Runtime Behavior

Inside the dashboard chart tile, users can change:

- chart type
- X-axis field
- breakdown field
- split-value filters for the selected breakdown field
- selected metrics
- colors for visible split values
- time granularity when the X-axis is temporal
- visual chart settings: grid mode, line/bar width, opacity, axis labels, and
  primary/secondary axis ranges
- Excel export as an `.xlsx` workbook with a native Excel chart and hidden
  source data.

The runtime selection is not written back to the shared chart configuration. It is stored locally in the viewer's browser.

## Implementation Plan

1. Superset registration

- `VizType.DynamicBuilder` registers the plugin as a separate chart type.
- `MainPreset` loads `DynamicBuilderChartPlugin`.
- The plugin remains isolated under
  `superset-frontend/plugins/plugin-chart-dynamic-builder`.

2. Developer configuration in Explore

- Query controls provide metrics, optional time axis, row limit, and standard
  display controls.
- `Поля для оси X` and `Поля для разбиения` are separate developer allowlists.
- `buildQuery` appends both allowlists to query columns, including snake_case
  control names, so fields do not have to be duplicated in `Dimensions`.

3. Runtime user interaction

- The chart panel has two tabs: `Настройка` and `Кастомизация`.
- `Настройка` contains X-axis, time granularity, X sorting, split field, metric
  selection, per-metric chart type, per-metric color, primary/secondary axis
  placement, breakdown value filtering, and Excel export.
- `Кастомизация` contains default chart type, width, opacity, smoothing,
  chart grid offsets, grid mode, axis labels, primary/secondary axis ranges,
  and split-value colors.
- Metric settings are collapsed behind a settings button next to each selected
  metric, keeping the dropdown compact in the standard Superset chart viewport.
- Runtime state is browser-local through `localStorage`; it does not mutate the
  shared Superset chart configuration.

4. Rendering model

- `transformProps` normalizes Superset data into the runtime component props.
- `utils.ts` contains pure logic for interval filtering, date bucketing,
  numeric/date-aware X sorting, color keys, and pivot-style aggregation.
- The React component issues a lightweight `/api/v1/chart/data` request when a
  data-affecting runtime selection changes.
- Runtime requests include only the selected X-axis, selected split field,
  selected metrics, and the active split-value `IN` filter.
- Visual-only settings such as colors, grid mode, axis labels, axis ranges,
  opacity, and line/bar width do not trigger a backend data request.
- The React component converts the latest runtime data into ECharts options.
- Per-metric chart type overrides are applied at ECharts option generation time,
  so one metric can render as a line while another renders as bars.

5. Excel export

- `Скачать в Excel` posts the current runtime categories and series to
  `/api/v1/chart/dynamic_builder/excel/`.
- The backend returns a real `.xlsx` workbook with a native editable chart on
  the first worksheet and the source table hidden on a separate worksheet.
- The export avoids Excel chart-sheets so rebuilt containers and external
  viewers open the chart view instead of falling back to the source table.
- Excel preserves the supported runtime visual settings: X-axis label,
  primary/secondary Y-axis labels, primary/secondary Y-axis min/max ranges,
  grid mode, line width, and bar width. ECharts line smoothing is intentionally
  not exported because Excel handles smoothing differently.

## Implemented Changes

- Added the Dynamic Chart Builder chart type and registered it through
  `VizType.DynamicBuilder` and `MainPreset`.
- Added an isolated frontend plugin under
  `plugins/plugin-chart-dynamic-builder`.
- Added owner controls for metrics, X-axis field allowlist, breakdown field
  allowlist, default chart type, source grain, allowed time intervals, and
  runtime hint visibility.
- Added runtime panel tabs for chart construction and visual customization.
- Added runtime metric selection, per-metric chart type, per-metric colors, and
  primary/secondary axis assignment.
- Added runtime X-axis selection, breakdown selection, time-grain selection,
  X-axis sorting, and split-value filtering.
- Added runtime visual controls for line/bar width, opacity, smoothing, grid
  offsets, grid mode, axis labels, and axis ranges.
- Added browser-local persistence for runtime selections with `localStorage`.
- Added runtime backend query rebuilding so user interactions fetch only the
  currently selected fields and metrics.
- Added backend split-value filtering for the selected breakdown field.
- Added native `.xlsx` chart export through
  `/api/v1/chart/dynamic_builder/excel/`.
- Fixed Excel export opening as a plain table by replacing chart-sheets with a
  normal first worksheet containing an embedded native chart.
- Added Excel export support for supported visual settings.
- Added frontend unit coverage for query construction, runtime filters,
  transform prop normalization, date/number sorting, pivot aggregation, color
  keys, chart type mapping, and split-value filtering.
- Added backend unit coverage for native Excel workbook generation, empty
  exports, hidden data sheet behavior, chart XML, axis labels/ranges, grid/bar
  width settings, and style sanitization.

## Tests

- `test/buildQuery.test.ts` covers initial query construction, runtime query
  construction, selected metrics, selected X/split fields, split-value backend
  filters, existing adhoc filters, metric fallbacks, and verbose metric objects.
- `test/transformProps.test.ts` covers prop normalization, camelCase and
  snake_case custom controls, empty query data, and fallback X/breakdown fields.
- `test/utils.test.ts` covers interval filtering, date bucketing, timestamp
  fallbacks, value normalization, pivot aggregation, total mode, numeric/date X
  sorting, color modes, chart type mapping, split-value filtering, and color
  sanitization.
- `tests/unit_tests/utils/dynamic_chart_builder_excel_test.py` covers native
  workbook generation, hidden source data sheet, no chart-sheet regression,
  empty workbook behavior, Excel chart XML, axis labels/ranges, grid/bar/line
  style export, and style sanitization.

## Current Limitations

- Drag-and-drop ordering is not implemented yet.
- Full TypeScript validation currently reports pre-existing control panel type
  issues and may exceed local Docker memory limits.
- The current renderer expects backend result keys to match Superset metric and
  column labels, with `__timestamp` used as a fallback x-axis key.

## Focused Validation

From `superset-frontend` or through the `superset-node` container:

```bash
npm run lint -- plugins/plugin-chart-dynamic-builder/src
npx jest --silent plugins/plugin-chart-dynamic-builder/test --runInBand
npx prettier --check plugins/plugin-chart-dynamic-builder
pytest tests/unit_tests/utils/dynamic_chart_builder_excel_test.py -q
```
