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
import { TimeGranularity } from '@superset-ui/core';
import buildQuery, { buildDynamicBuilderQueryContext } from '../src/buildQuery';
import { DynamicBuilderChartType, DynamicBuilderXAxisSort } from '../src/types';
import type { DynamicBuilderFormData } from '../src/types';

const formData: DynamicBuilderFormData = {
  builderBreakdownColumns: ['country', 'product'],
  builderChartType: DynamicBuilderChartType.Line,
  builderXAxisColumns: ['month', 'year'],
  datasource: '5__table',
  groupby: ['region', 'category'],
  height: 600,
  metrics: ['revenue', 'orders'],
  time_grain_sqla: TimeGranularity.MONTH,
  viz_type: 'dynamic_chart_builder',
  width: 800,
  x_axis: 'ds',
};

beforeEach(() => {
  window.localStorage.clear();
});

test('buildQuery fetches only the default chart view, not every allowed field', () => {
  const queryContext = buildQuery(formData);
  const [query] = queryContext.queries;

  // Default X-axis is the first builder X-axis column, default metric is the
  // first configured metric, and no breakdown is selected on load.
  expect(query.columns).toEqual(['month']);
  expect(query.metrics).toEqual(['revenue']);
  expect(query.orderby).toEqual([['month', true]]);
  expect(query.is_timeseries).toBeFalsy();
});

test('buildQuery falls back to the time axis when no builder X-axis is configured', () => {
  const queryContext = buildQuery({
    ...formData,
    builderXAxisColumns: undefined,
    builder_x_axis_columns: undefined,
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual([
    {
      columnType: 'BASE_AXIS',
      expressionType: 'SQL',
      isColumnReference: true,
      label: 'ds',
      sqlExpression: 'ds',
      timeGrain: TimeGranularity.MONTH,
    },
  ]);
  expect(query.metrics).toEqual(['revenue']);
});

test('buildQuery falls back to the first dimension without a time or builder axis', () => {
  const queryContext = buildQuery({
    ...formData,
    builderXAxisColumns: undefined,
    builder_x_axis_columns: undefined,
    x_axis: undefined,
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['region']);
  expect(query.metrics).toEqual(['revenue']);
});

test('buildQuery uses the first developer allow-list column as the default axis', () => {
  const queryContext = buildQuery({
    ...formData,
    builderBreakdownColumns: undefined,
    builderXAxisColumns: undefined,
    builder_breakdown_columns: ['country'],
    builder_x_axis_columns: ['month'],
    groupby: [],
    x_axis: undefined,
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month']);
});

test('buildQuery ignores persisted runtime selections and uses configured defaults', () => {
  window.localStorage.setItem(
    'dynamic-builder:42',
    JSON.stringify({
      metrics: ['orders'],
      splitBy: 'country',
      xAxis: 'year',
    }),
  );

  const queryContext = buildQuery({
    ...formData,
    sliceId: 42,
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month']);
  expect(query.metrics).toEqual(['revenue']);
  expect(query.is_timeseries).toBeFalsy();
});

test('runtime query includes only selected fields, metrics and split filter', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    breakdownFilterActive: true,
    breakdownFilterValues: ['US', 'DE'],
    metrics: ['orders'],
    splitBy: 'country',
    xAxis: 'month',
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month', 'country']);
  expect(query.metrics).toEqual(['orders']);
  expect(query.orderby).toEqual([['month', true]]);
  expect(query.filters).toEqual([
    {
      col: 'country',
      op: 'IN',
      val: ['US', 'DE'],
    },
  ]);
});

test('runtime query does not send empty split value filters to the backend', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    breakdownFilterActive: true,
    breakdownFilterValues: [],
    metrics: ['revenue'],
    splitBy: 'country',
    xAxis: 'month',
  });
  const [query] = queryContext.queries;

  expect(query.filters).toEqual([]);
});

test('runtime query preserves existing form filters before split filter', () => {
  const queryContext = buildDynamicBuilderQueryContext(
    {
      ...formData,
      adhoc_filters: [
        {
          clause: 'WHERE',
          comparator: 'Retail',
          expressionType: 'SIMPLE',
          operator: '==',
          subject: 'segment',
        },
      ],
    },
    {
      breakdownFilterActive: true,
      breakdownFilterValues: ['US'],
      metrics: ['orders'],
      splitBy: 'country',
      xAxis: 'month',
    },
  );
  const [query] = queryContext.queries;

  expect(query.filters).toEqual([
    {
      col: 'segment',
      op: '==',
      val: 'Retail',
    },
    {
      col: 'country',
      op: 'IN',
      val: ['US'],
    },
  ]);
});

test('runtime query skips split filter until user touches the split values filter', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    breakdownFilterActive: false,
    breakdownFilterValues: ['US'],
    metrics: ['orders'],
    splitBy: 'country',
    xAxis: 'month',
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month', 'country']);
  expect(query.filters).toEqual([]);
});

test('runtime query ignores stale fields that are no longer allowed by the chart', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    breakdownFilterActive: true,
    breakdownFilterValues: ['US'],
    metrics: ['orders'],
    splitBy: 'country_code',
    xAxis: 'month',
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month']);
  expect(query.metrics).toEqual(['orders']);
  expect(query.filters).toEqual([]);
});

test('runtime query applies selected x-axis sort on the server', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    metrics: ['orders'],
    splitBy: 'country',
    xAxis: 'month',
    xSort: DynamicBuilderXAxisSort.Desc,
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month', 'country']);
  expect(query.orderby).toEqual([['month', false]]);
});

test('runtime query replaces stale form orderby with selected x-axis orderby', () => {
  const queryContext = buildDynamicBuilderQueryContext(
    {
      ...formData,
      orderby: [['year', true]],
    },
    {
      metrics: ['orders'],
      xAxis: 'month',
      xSort: DynamicBuilderXAxisSort.Asc,
    },
  );
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month']);
  expect(query.orderby).toEqual([['month', true]]);
});

test('runtime query clears orderby when no x-axis is selected', () => {
  const queryContext = buildDynamicBuilderQueryContext(
    {
      ...formData,
      orderby: [['year', true]],
    },
    {
      metrics: ['orders'],
    },
  );
  const [query] = queryContext.queries;

  expect(query.columns).toEqual([]);
  expect(query.orderby).toEqual([]);
});

test('runtime query falls back to configured metrics when selected metric is unavailable', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    metrics: ['not_configured'],
    xAxis: 'month',
  });
  const [query] = queryContext.queries;

  expect(query.columns).toEqual(['month']);
  expect(query.metrics).toEqual(['revenue', 'orders']);
});

test('runtime query applies x-axis IN filter when active', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    metrics: ['orders'],
    xAxis: 'month',
    xAxisFilterActive: true,
    xAxisFilterValues: ['2022-01', '2022-02'],
  });
  const [query] = queryContext.queries;

  expect(query.filters).toEqual([
    {
      col: 'month',
      op: 'IN',
      val: ['2022-01', '2022-02'],
    },
  ]);
});

test('runtime query combines x-axis filter with split filter in order', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    breakdownFilterActive: true,
    breakdownFilterValues: ['US'],
    metrics: ['orders'],
    splitBy: 'country',
    xAxis: 'month',
    xAxisFilterActive: true,
    xAxisFilterValues: ['2022-01'],
  });
  const [query] = queryContext.queries;

  expect(query.filters).toEqual([
    {
      col: 'month',
      op: 'IN',
      val: ['2022-01'],
    },
    {
      col: 'country',
      op: 'IN',
      val: ['US'],
    },
  ]);
});

test('runtime query skips x-axis filter when inactive or empty', () => {
  const inactive = buildDynamicBuilderQueryContext(formData, {
    metrics: ['orders'],
    xAxis: 'month',
    xAxisFilterActive: false,
    xAxisFilterValues: ['2022-01'],
  });
  expect(inactive.queries[0].filters).toEqual([]);

  const empty = buildDynamicBuilderQueryContext(formData, {
    metrics: ['orders'],
    xAxis: 'month',
    xAxisFilterActive: true,
    xAxisFilterValues: [],
  });
  expect(empty.queries[0].filters).toEqual([]);
});

test('runtime query drops x-axis filter when xAxis is not in allowlist', () => {
  const queryContext = buildDynamicBuilderQueryContext(formData, {
    metrics: ['orders'],
    xAxis: 'not_a_real_field',
    xAxisFilterActive: true,
    xAxisFilterValues: ['2022-01'],
  });
  const [query] = queryContext.queries;
  expect(query.filters).toEqual([]);
});

test('runtime query preserves form filters before x-axis IN filter', () => {
  const queryContext = buildDynamicBuilderQueryContext(
    {
      ...formData,
      adhoc_filters: [
        {
          clause: 'WHERE',
          comparator: 'Retail',
          expressionType: 'SIMPLE',
          operator: '==',
          subject: 'segment',
        },
      ],
    },
    {
      metrics: ['orders'],
      xAxis: 'month',
      xAxisFilterActive: true,
      xAxisFilterValues: ['2022-01'],
    },
  );
  const [query] = queryContext.queries;
  expect(query.filters).toEqual([
    { col: 'segment', op: '==', val: 'Retail' },
    { col: 'month', op: 'IN', val: ['2022-01'] },
  ]);
});

test('runtime query supports verbose metric objects', () => {
  const metric = {
    aggregate: 'SUM',
    column: {
      column_name: 'revenue',
    },
    expressionType: 'SIMPLE',
    label: 'Revenue total',
  };
  const queryContext = buildDynamicBuilderQueryContext(
    {
      ...formData,
      metrics: [metric],
    },
    {
      metrics: ['Revenue total'],
      xAxis: 'month',
    },
  );
  const [query] = queryContext.queries;

  expect(query.metrics).toEqual([metric]);
});
