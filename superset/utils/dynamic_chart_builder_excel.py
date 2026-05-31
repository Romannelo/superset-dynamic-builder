# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
from __future__ import annotations

from io import BytesIO
from typing import Any

import xlsxwriter

EXCEL_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _normalize_chart_type(chart_type: Any) -> str:
    if chart_type == "bar":
        return "column"
    if chart_type in {"area", "line", "scatter"}:
        return chart_type
    return "column"


def _write_value(worksheet: Any, row: int, col: int, value: Any) -> None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        worksheet.write_number(row, col, value)
        return

    try:
        parsed = float(value)
    except (TypeError, ValueError):
        worksheet.write(row, col, "" if value is None else str(value))
        return

    worksheet.write_number(row, col, parsed)


def _parse_number(value: Any) -> float | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    return parsed


def _axis_range_options(min_value: Any, max_value: Any) -> dict[str, float]:
    options = {}
    parsed_min = _parse_number(min_value)
    parsed_max = _parse_number(max_value)
    if parsed_min is not None and parsed_max is not None and parsed_min >= parsed_max:
        return options
    if parsed_min is not None:
        options["min"] = parsed_min
    if parsed_max is not None:
        options["max"] = parsed_max
    return options


def _normalize_grid_mode(value: Any) -> str:
    return value if value in {"both", "horizontal", "none", "vertical"} else "none"


def _normalize_series_width(value: Any) -> float:
    parsed = _parse_number(value)
    if parsed is None:
        return 2.0
    return min(24.0, max(1.0, parsed))


def _normalize_data_label_font_size(value: Any) -> int:
    parsed = _parse_number(value)
    if parsed is None:
        return 11
    return int(min(24.0, max(8.0, parsed)))


def _bar_gap_from_width(width: float) -> int:
    return int(min(400, max(20, 260 - width * 10)))


def _normalize_opacity(value: Any) -> float:
    parsed = _parse_number(value)
    if parsed is None:
        return 100.0
    return min(100.0, max(0.0, parsed))


def _write_raw_data_sheet(
    workbook: Any,
    raw_data: list[dict[str, Any]],
    header_format: Any,
) -> None:
    raw_sheet = workbook.add_worksheet("Raw Data")
    columns = list(dict.fromkeys(column for row in raw_data for column in row.keys()))

    for col_index, column in enumerate(columns):
        raw_sheet.write(0, col_index, column, header_format)

    for row_index, row in enumerate(raw_data, start=1):
        for col_index, column in enumerate(columns):
            _write_value(raw_sheet, row_index, col_index, row.get(column))

    raw_sheet.set_column(0, max(0, len(columns) - 1), 18)
    raw_sheet.freeze_panes(1, 0)


def _add_native_chart(
    workbook: Any,
    chart_sheet: Any,
    payload: dict[str, Any],
    table_row: int,
    line_width: float,
    bar_gap: int,
    show_data_labels: bool,
    data_label_font_size: int,
) -> None:
    categories = payload.get("categories") or []
    series = payload.get("series") or []
    style = payload.get("style") if isinstance(payload.get("style"), dict) else {}
    title = str(payload.get("title") or "Dynamic chart")
    x_axis_label = str(payload.get("xAxisLabel") or "X")
    grid_mode = _normalize_grid_mode(style.get("gridMode"))
    primary_axis_label = str(style.get("primaryAxisLabel") or "Значение")
    secondary_axis_label = str(style.get("secondaryAxisLabel") or "Вторая ось")

    first_type = _normalize_chart_type(series[0].get("chartType"))
    chart = workbook.add_chart({"type": first_type})
    charts_by_type: dict[str, Any] = {first_type: chart}

    for col_index, item in enumerate(series, start=1):
        chart_type = _normalize_chart_type(item.get("chartType"))
        target_chart = charts_by_type.get(chart_type)
        if target_chart is None:
            target_chart = workbook.add_chart({"type": chart_type})
            charts_by_type[chart_type] = target_chart
            chart.combine(target_chart)
        if chart_type == "column":
            target_bar_gap = (
                _bar_gap_from_width(_normalize_series_width(item.get("seriesWidth")))
                if item.get("seriesWidth") is not None
                else bar_gap
            )
            target_chart.series_gap_1 = target_bar_gap
            target_chart.series_gap_2 = target_bar_gap

        color = item.get("color")
        opacity = _normalize_opacity(item.get("opacity"))
        transparency = int(100 - opacity)
        target_line_width = max(
            0.75,
            min(
                8.0,
                _normalize_series_width(
                    item.get("seriesWidth")
                    if item.get("seriesWidth") is not None
                    else line_width,
                ),
            ),
        )
        series_options = {
            "name": ["Data", table_row, col_index],
            "categories": [
                "Data",
                table_row + 1,
                0,
                table_row + len(categories),
                0,
            ],
            "values": [
                "Data",
                table_row + 1,
                col_index,
                table_row + len(categories),
                col_index,
            ],
        }
        if item.get("secondaryAxis") is True:
            series_options["y2_axis"] = True
        if item.get("showDataLabels") is True or (
            item.get("showDataLabels") is None and show_data_labels
        ):
            series_options["data_labels"] = {
                "value": True,
                "font": {
                    "size": _normalize_data_label_font_size(
                        item.get("dataLabelFontSize"),
                    )
                    if item.get("dataLabelFontSize") is not None
                    else data_label_font_size,
                },
            }
        if isinstance(color, str) and color.startswith("#"):
            series_options.update(
                {
                    "fill": {"color": color, "transparency": transparency},
                    "line": {
                        "color": color,
                        "transparency": transparency,
                        "width": target_line_width or line_width,
                    },
                    "marker": {
                        "type": "circle",
                        "size": 5,
                        "border": {"color": color},
                        "fill": {"color": color},
                    },
                }
            )
        target_chart.add_series(series_options)

    chart.set_title({"name": title})
    chart.set_x_axis(
        {
            "name": str(style.get("xAxisLabel") or x_axis_label),
            "major_gridlines": {
                "visible": grid_mode in {"both", "vertical"},
            },
        }
    )
    chart.set_y_axis(
        {
            "name": primary_axis_label,
            "major_gridlines": {
                "visible": grid_mode in {"both", "horizontal"},
            },
            **_axis_range_options(
                style.get("primaryAxisMin"),
                style.get("primaryAxisMax"),
            ),
        }
    )
    if any(item.get("secondaryAxis") is True for item in series):
        y2_axis_options = {
            "name": secondary_axis_label,
            **_axis_range_options(
                style.get("secondaryAxisMin"),
                style.get("secondaryAxisMax"),
            ),
        }
        chart.set_y2_axis(y2_axis_options)
        for target_chart in charts_by_type.values():
            target_chart.set_y2_axis(y2_axis_options)
    chart.set_legend({"position": "bottom"})
    chart_sheet.insert_chart(
        "B2",
        chart,
        {
            "x_scale": 2.2,
            "y_scale": 1.8,
        },
    )


def build_dynamic_chart_builder_excel(payload: dict[str, Any]) -> BytesIO:
    output = BytesIO()
    workbook = xlsxwriter.Workbook(output, {"in_memory": True})
    chart_sheet = workbook.add_worksheet("Chart")
    data_sheet = workbook.add_worksheet("Data")

    x_axis_label = str(payload.get("xAxisLabel") or "X")
    split_by_label = str(payload.get("splitByLabel") or "")
    categories = payload.get("categories") or []
    series = payload.get("series") or []
    style = payload.get("style") if isinstance(payload.get("style"), dict) else {}
    series_width = _normalize_series_width(style.get("seriesWidth"))
    show_data_labels = style.get("showDataLabels") is True
    data_label_font_size = _normalize_data_label_font_size(
        style.get("dataLabelFontSize"),
    )
    line_width = max(0.75, min(8.0, series_width))
    bar_gap = _bar_gap_from_width(series_width)

    meta_format = workbook.add_format({"font_color": "#666666"})
    header_format = workbook.add_format({"bold": True, "bg_color": "#F3F6F8"})

    raw_data = payload.get("rawData")
    if isinstance(raw_data, list):
        _write_raw_data_sheet(
            workbook,
            [row for row in raw_data if isinstance(row, dict)],
            header_format,
        )

    table_row = 0
    data_sheet.write(table_row, 0, x_axis_label, header_format)
    for col_index, item in enumerate(series, start=1):
        data_sheet.write(
            table_row,
            col_index,
            str(item.get("name") or ""),
            header_format,
        )

    for row_index, category in enumerate(categories, start=table_row + 1):
        data_sheet.write(row_index, 0, "" if category is None else str(category))
        for col_index, item in enumerate(series, start=1):
            data = item.get("data") or []
            data_index = row_index - table_row - 1
            value = data[data_index] if data_index < len(data) else None
            _write_value(data_sheet, row_index, col_index, value)

    data_sheet.set_column(0, max(0, len(series)), 18)
    data_sheet.freeze_panes(table_row + 1, 1)
    data_sheet.write(table_row + len(categories) + 3, 0, "Ось X", meta_format)
    data_sheet.write(table_row + len(categories) + 3, 1, x_axis_label)
    data_sheet.write(
        table_row + len(categories) + 4,
        0,
        "Разбиение",
        meta_format,
    )
    data_sheet.write(table_row + len(categories) + 4, 1, split_by_label)

    if categories and series:
        _add_native_chart(
            workbook,
            chart_sheet,
            payload,
            table_row,
            line_width,
            bar_gap,
            show_data_labels,
            data_label_font_size,
        )
        chart_sheet.set_zoom(90)
        chart_sheet.set_column(0, 0, 2)
        chart_sheet.set_column(1, 12, 14)
        data_sheet.hide()
        chart_sheet.activate()

    workbook.close()
    output.seek(0)
    return output
