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
from zipfile import ZipFile

from superset.utils.dynamic_chart_builder_excel import (
    build_dynamic_chart_builder_excel,
)


def test_build_dynamic_chart_builder_excel_creates_native_chart() -> None:
    payload = {
        "categories": ["Jan", "Feb"],
        "rawData": [
            {"country": "US", "month": "Jan", "orders": 2, "revenue": 10},
            {"country": "US", "month": "Feb", "orders": 4, "revenue": 15},
        ],
        "series": [
            {
                "chartType": "line",
                "color": "#1f77b4",
                "data": [10, 15],
                "name": "Sales",
            },
            {
                "chartType": "bar",
                "color": "#ff7f0e",
                "data": [2, 4],
                "name": "Price",
                "secondaryAxis": True,
            },
        ],
        "splitByLabel": "Country",
        "style": {
            "dataLabelFontSize": 14,
            "gridMode": "both",
            "primaryAxisLabel": "Revenue axis",
            "primaryAxisMax": 100,
            "primaryAxisMin": 0,
            "secondaryAxisLabel": "Orders axis",
            "secondaryAxisMax": 10,
            "secondaryAxisMin": 0,
            "seriesWidth": 6,
            "showDataLabels": True,
            "xAxisLabel": "Month axis",
        },
        "title": "Sales, Price",
        "xAxisLabel": "Month",
    }

    with ZipFile(build_dynamic_chart_builder_excel(payload)) as workbook:
        names = set(workbook.namelist())
        assert "xl/charts/chart1.xml" in names
        assert "xl/media/chart.png" not in names
        assert "xl/chartsheets/sheet1.xml" not in names
        assert "xl/worksheets/sheet1.xml" in names
        assert "xl/worksheets/sheet2.xml" in names
        assert "xl/worksheets/sheet3.xml" in names
        workbook_xml = workbook.read("xl/workbook.xml").decode()
        assert 'name="Chart" sheetId="1"' in workbook_xml
        assert 'name="Data" sheetId="2" state="hidden"' in workbook_xml
        assert 'name="Raw Data" sheetId="3"' in workbook_xml
        chart_sheet_xml = workbook.read("xl/worksheets/sheet1.xml").decode()
        assert "<drawing r:id=" in chart_sheet_xml
        chart_sheet_rels = workbook.read("xl/worksheets/_rels/sheet1.xml.rels").decode()
        assert "../drawings/drawing1.xml" in chart_sheet_rels
        drawing_rels = workbook.read("xl/drawings/_rels/drawing1.xml.rels").decode()
        assert "../charts/chart1.xml" in drawing_rels
        chart_xml = workbook.read("xl/charts/chart1.xml").decode()
        assert "<c:lineChart>" in chart_xml
        assert "<c:barChart>" in chart_xml
        assert '<c:gapWidth val="200"/>' in chart_xml
        assert "<a:t>Month axis</a:t>" in chart_xml
        assert "<a:t>Revenue axis</a:t>" in chart_xml
        assert "<a:t>Orders axis</a:t>" in chart_xml
        assert "<c:dLbls>" in chart_xml
        assert '<c:showVal val="1"/>' in chart_xml
        assert '<c:min val="0.0"/>' in chart_xml
        assert '<c:max val="100.0"/>' in chart_xml
        assert "<c:axId" in chart_xml
        raw_data_xml = workbook.read("xl/worksheets/sheet3.xml").decode()
        assert "<v>10</v>" in raw_data_xml
        assert "<v>15</v>" in raw_data_xml

    with ZipFile(build_dynamic_chart_builder_excel(payload)) as workbook:
        assert "xl/charts/chart1.xml" in set(workbook.namelist())


def test_build_dynamic_chart_builder_excel_handles_empty_chart_data() -> None:
    payload = {
        "categories": [],
        "series": [],
        "title": "Empty",
        "xAxisLabel": "Month",
    }

    with ZipFile(build_dynamic_chart_builder_excel(payload)) as workbook:
        names = set(workbook.namelist())
        assert "xl/charts/chart1.xml" not in names
        assert "xl/chartsheets/sheet1.xml" not in names
        assert "xl/worksheets/sheet1.xml" in names
        assert "xl/worksheets/sheet2.xml" in names
        workbook_xml = workbook.read("xl/workbook.xml").decode()
        assert 'name="Chart" sheetId="1"' in workbook_xml
        assert 'name="Data" sheetId="2" state="hidden"' not in workbook_xml


def test_build_dynamic_chart_builder_excel_sanitizes_style_options() -> None:
    payload = {
        "categories": ["Jan"],
        "rawData": [{"month": "Jan", "sales": "12.5"}],
        "series": [
            {
                "chartType": "area",
                "color": "red",
                "data": ["12.5"],
                "name": "Sales",
            },
            {
                "chartType": "unknown",
                "color": "#00ff00",
                "data": [3],
                "name": "Fallback",
            },
        ],
        "style": {
            "dataLabelFontSize": 999,
            "gridMode": "bad",
            "primaryAxisMax": 1,
            "primaryAxisMin": 2,
            "seriesWidth": 999,
            "showDataLabels": True,
        },
        "title": "Styled",
        "xAxisLabel": "Month",
    }

    with ZipFile(build_dynamic_chart_builder_excel(payload)) as workbook:
        chart_xml = workbook.read("xl/charts/chart1.xml").decode()
        data_xml = workbook.read("xl/worksheets/sheet2.xml").decode()
        assert "<c:areaChart>" in chart_xml
        assert "<c:barChart>" in chart_xml
        assert "<c:min val=" not in chart_xml
        assert "<c:max val=" not in chart_xml
        assert '<c:gapWidth val="20"/>' in chart_xml
        assert '<c:showVal val="1"/>' in chart_xml
        assert "FF0000" not in chart_xml
        assert "00FF00" in chart_xml
        assert "<v>12.5</v>" in data_xml
        assert "xl/worksheets/sheet3.xml" in set(workbook.namelist())
