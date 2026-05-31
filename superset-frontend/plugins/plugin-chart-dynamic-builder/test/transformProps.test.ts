/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import { ChartProps, TimeGranularity } from '@superset-ui/core';
import { supersetTheme } from '@apache-superset/core/theme';
import transformProps from '../src/transformProps';
import { DynamicBuilderChartType } from '../src/types';
import type { DynamicBuilderFormData } from '../src/types';

const formData: DynamicBuilderFormData = {
  builderBreakdownColumns: ['country', 'product'],
  builderChartType: DynamicBuilderChartType.Area,
  builderXAxisColumns: ['month', 'year'],
  datasource: '5__table',
  groupby: ['region'],
  height: 600,
  metrics: ['revenue', 'orders'],
  time_grain_sqla: TimeGranularity.MONTH,
  viz_type: 'dynamic_chart_builder',
  width: 800,
  x_axis: 'ds',
};

test('transformProps passes data, metrics, dimensions and x-axis to the chart', () => {
  const chartProps = new ChartProps<DynamicBuilderFormData>({
    datasource: { columnFormats: {}, verboseMap: {} },
    formData,
    height: 600,
    queriesData: [
      {
        colnames: ['ds', 'region', 'revenue', 'orders'],
        coltypes: [2, 1, 0, 0],
        data: [{ ds: '2026-01-01', orders: 2, region: 'East', revenue: 10 }],
      },
    ],
    theme: supersetTheme,
    width: 800,
  });

  const transformedProps = transformProps(chartProps);

  expect(transformedProps).toEqual({
    breakdownColumns: ['country', 'product'],
    data: [{ ds: '2026-01-01', orders: 2, region: 'East', revenue: 10 }],
    dimensions: ['region'],
    formData: expect.objectContaining({
      builderBreakdownColumns: ['country', 'product'],
      builderChartType: DynamicBuilderChartType.Area,
      builderXAxisColumns: ['month', 'year'],
      timeGrainSqla: TimeGranularity.MONTH,
      vizType: 'dynamic_chart_builder',
      xAxis: 'ds',
    }),
    height: 600,
    metrics: ['revenue', 'orders'],
    width: 800,
    xAxisColumns: ['month', 'year'],
    xAxisColumn: 'ds',
  });
});

test('transformProps reads snake_case custom field controls', () => {
  const snakeFormData = {
    ...formData,
    builderBreakdownColumns: undefined,
    builderXAxisColumns: undefined,
    builder_breakdown_columns: ['country'],
    builder_x_axis_columns: ['month'],
  };
  const chartProps = new ChartProps<DynamicBuilderFormData>({
    datasource: { columnFormats: {}, verboseMap: {} },
    formData: snakeFormData,
    height: 600,
    queriesData: [{ colnames: [], coltypes: [], data: [] }],
    theme: supersetTheme,
    width: 800,
  });

  expect(transformProps(chartProps).xAxisColumns).toEqual(['month']);
  expect(transformProps(chartProps).breakdownColumns).toEqual(['country']);
});

test('transformProps falls back to active x-axis and dimensions without builder pools', () => {
  const chartProps = new ChartProps<DynamicBuilderFormData>({
    datasource: { columnFormats: {}, verboseMap: {} },
    formData: {
      ...formData,
      builderBreakdownColumns: undefined,
      builderXAxisColumns: undefined,
      groupby: ['region', 'category'],
    },
    height: 320,
    queriesData: [],
    theme: supersetTheme,
    width: 480,
  });

  const transformedProps = transformProps(chartProps);

  expect(transformedProps.data).toEqual([]);
  expect(transformedProps.breakdownColumns).toEqual(['region', 'category']);
  expect(transformedProps.xAxisColumns).toEqual(['ds', 'region', 'category']);
  expect(transformedProps.height).toBe(320);
  expect(transformedProps.width).toBe(480);
});
