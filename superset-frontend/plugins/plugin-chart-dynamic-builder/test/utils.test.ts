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
import {
  DynamicBuilderChartType,
  DynamicBuilderColorMode,
  DynamicBuilderTimeInterval,
  DynamicBuilderXAxisSort,
} from '../src/types';
import {
  bucketDateValue,
  buildPivotChartData,
  filterRowsBySelectedBreakdownValues,
  filterRowsBySelectedXAxisValues,
  filterXAxisOptionsByRange,
  findNearestSeriesByDataIndex,
  getAvailableIntervals,
  isSameValueSet,
  resolveAxisValue,
  resolveColorKey,
  sanitizeMetricColors,
  sortXAxisCategories,
  valueToLabel,
  valueToNumber,
} from '../src/utils';

test('getAvailableIntervals normalizes invalid interval lists before filtering', () => {
  expect(
    getAvailableIntervals({
      allowedIntervals: ['bad' as DynamicBuilderTimeInterval],
      sourceGrain: DynamicBuilderTimeInterval.Quarter,
    }),
  ).toEqual([DynamicBuilderTimeInterval.Year]);
});

test('getAvailableIntervals hides intervals that are smaller than the source grain', () => {
  expect(
    getAvailableIntervals({
      allowedIntervals: [
        DynamicBuilderTimeInterval.Day,
        DynamicBuilderTimeInterval.Month,
        DynamicBuilderTimeInterval.Year,
      ],
      sourceGrain: DynamicBuilderTimeInterval.Month,
    }),
  ).toEqual([
    DynamicBuilderTimeInterval.Month,
    DynamicBuilderTimeInterval.Year,
  ]);
});

test('bucketDateValue handles invalid and empty date values', () => {
  expect(bucketDateValue(null, DynamicBuilderTimeInterval.Month)).toBe('Пусто');
  expect(bucketDateValue('not-a-date', DynamicBuilderTimeInterval.Month)).toBe(
    'not-a-date',
  );
});

test('bucketDateValue groups dates into Excel-like periods', () => {
  expect(
    bucketDateValue('2026-05-18T10:00:00Z', DynamicBuilderTimeInterval.Day),
  ).toBe('2026-05-18');
  expect(
    bucketDateValue('2026-05-18T10:00:00Z', DynamicBuilderTimeInterval.Week),
  ).toBe('2026-05-18');
  expect(
    bucketDateValue('2026-05-18T10:00:00Z', DynamicBuilderTimeInterval.Month),
  ).toBe('2026-05');
  expect(
    bucketDateValue('2026-05-18T10:00:00Z', DynamicBuilderTimeInterval.Quarter),
  ).toBe('2026 Q2');
});

test('value helpers normalize labels and numbers', () => {
  expect(valueToLabel(null)).toBe('Пусто');
  expect(valueToLabel(false)).toBe('false');
  expect(valueToNumber('42')).toBe(42);
  expect(valueToNumber('bad')).toBe(0);
  expect(valueToNumber(Number.NaN)).toBe(0);
});

test('resolveAxisValue falls back to common timestamp fields', () => {
  expect(resolveAxisValue({ __timestamp: 1 }, 'missing')).toBe(1);
  expect(resolveAxisValue({ timestamp: '2026-01-01' }, 'missing')).toBe(
    '2026-01-01',
  );
  expect(resolveAxisValue({ ds: '2026-01-02' }, 'missing')).toBe('2026-01-02');
  expect(resolveAxisValue({ DS: '2026-01-03' }, 'missing')).toBe('2026-01-03');
});

test('resolveColorKey supports metric, breakdown, series and auto modes', () => {
  const base = {
    dimensionValue: 'US',
    metric: 'revenue',
    seriesName: 'revenue: US',
  };
  expect(
    resolveColorKey({ ...base, colorMode: DynamicBuilderColorMode.Metric }),
  ).toBe('revenue');
  expect(
    resolveColorKey({ ...base, colorMode: DynamicBuilderColorMode.Breakdown }),
  ).toBe('US');
  expect(
    resolveColorKey({ ...base, colorMode: DynamicBuilderColorMode.Series }),
  ).toBe('revenue: US');
  expect(
    resolveColorKey({
      ...base,
      colorMode: DynamicBuilderColorMode.Auto,
      dimensionValue: '',
    }),
  ).toBe('revenue');
});

test('buildPivotChartData aggregates selected measures by x-axis and split field', () => {
  const result = buildPivotChartData({
    chartType: DynamicBuilderChartType.Bar,
    colorMode: DynamicBuilderColorMode.Breakdown,
    data: [
      { ds: '2026-05-18T10:00:00Z', region: 'East', revenue: 10 },
      { ds: '2026-05-18T12:00:00Z', region: 'East', revenue: 5 },
      { ds: '2026-05-18T13:00:00Z', region: 'West', revenue: 7 },
      { ds: '2026-05-19T10:00:00Z', region: 'East', revenue: 3 },
    ],
    interval: DynamicBuilderTimeInterval.Day,
    isTimeAxis: true,
    metrics: ['revenue'],
    sort: DynamicBuilderXAxisSort.Asc,
    splitBy: 'region',
    xAxis: 'ds',
  });

  expect(result.categories).toEqual(['2026-05-18', '2026-05-19']);
  expect(result.series).toEqual([
    {
      breakdownValue: 'East',
      colorKey: 'East',
      data: [15, 3],
      metric: 'revenue',
      name: 'revenue: East',
      type: 'bar',
      useArea: false,
    },
    {
      breakdownValue: 'West',
      colorKey: 'West',
      data: [7, null],
      metric: 'revenue',
      name: 'revenue: West',
      type: 'bar',
      useArea: false,
    },
  ]);
});

test('buildPivotChartData creates total category when x-axis is empty', () => {
  const result = buildPivotChartData({
    chartType: DynamicBuilderChartType.Area,
    colorMode: DynamicBuilderColorMode.Metric,
    data: [
      { orders: 1, revenue: 10 },
      { orders: 2, revenue: 20 },
    ],
    interval: DynamicBuilderTimeInterval.Month,
    isTimeAxis: false,
    metrics: ['revenue', 'orders'],
    sort: DynamicBuilderXAxisSort.Asc,
    splitBy: '',
    xAxis: '',
  });

  expect(result.categories).toEqual(['Итого']);
  expect(result.series).toEqual([
    {
      breakdownValue: '',
      colorKey: 'revenue',
      data: [30],
      metric: 'revenue',
      name: 'revenue',
      type: 'line',
      useArea: true,
    },
    {
      breakdownValue: '',
      colorKey: 'orders',
      data: [3],
      metric: 'orders',
      name: 'orders',
      type: 'line',
      useArea: true,
    },
  ]);
});

test('buildPivotChartData maps box plot chart type', () => {
  const result = buildPivotChartData({
    chartType: DynamicBuilderChartType.BoxPlot,
    colorMode: DynamicBuilderColorMode.Auto,
    data: [{ month: 'Jan', revenue: 10 }],
    interval: DynamicBuilderTimeInterval.Month,
    isTimeAxis: false,
    metrics: ['revenue'],
    sort: DynamicBuilderXAxisSort.Asc,
    splitBy: '',
    xAxis: 'month',
  });

  expect(result.series[0].type).toBe('boxplot');
});

test('buildPivotChartData sorts numeric x-axis categories as numbers', () => {
  const result = buildPivotChartData({
    chartType: DynamicBuilderChartType.Line,
    colorMode: DynamicBuilderColorMode.Auto,
    data: [
      { month: 10, revenue: 10 },
      { month: 2, revenue: 2 },
      { month: 1, revenue: 1 },
    ],
    interval: DynamicBuilderTimeInterval.Month,
    isTimeAxis: false,
    metrics: ['revenue'],
    sort: DynamicBuilderXAxisSort.Asc,
    splitBy: '',
    xAxis: 'month',
  });

  expect(result.categories).toEqual(['1', '2', '10']);
  expect(result.series[0].data).toEqual([1, 2, 10]);
});

test('sortXAxisCategories handles comma decimals and dates', () => {
  expect(
    sortXAxisCategories(['2,5', '10', '1'], DynamicBuilderXAxisSort.Asc),
  ).toEqual(['1', '2,5', '10']);
  expect(
    sortXAxisCategories(
      ['2026-02-01', '2026-01-01'],
      DynamicBuilderXAxisSort.Asc,
    ),
  ).toEqual(['2026-01-01', '2026-02-01']);
});

test('buildPivotChartData sorts x-axis categories descending', () => {
  const result = buildPivotChartData({
    chartType: DynamicBuilderChartType.Scatter,
    colorMode: DynamicBuilderColorMode.Auto,
    data: [
      { month: 1, revenue: 1 },
      { month: 10, revenue: 10 },
      { month: 2, revenue: 2 },
    ],
    interval: DynamicBuilderTimeInterval.Month,
    isTimeAxis: false,
    metrics: ['revenue'],
    sort: DynamicBuilderXAxisSort.Desc,
    splitBy: '',
    xAxis: 'month',
  });

  expect(result.categories).toEqual(['10', '2', '1']);
  expect(result.series[0].type).toBe('scatter');
});

test('filterRowsBySelectedBreakdownValues keeps only selected split values', () => {
  expect(
    filterRowsBySelectedBreakdownValues(
      [
        { country: 'US', revenue: 10 },
        { country: 'DE', revenue: 20 },
        { country: 'FR', revenue: 30 },
      ],
      'country',
      ['US', 'FR'],
    ),
  ).toEqual([
    { country: 'US', revenue: 10 },
    { country: 'FR', revenue: 30 },
  ]);
});

test('filterRowsBySelectedBreakdownValues returns all rows without split field', () => {
  const rows = [{ revenue: 10 }, { revenue: 20 }];
  expect(filterRowsBySelectedBreakdownValues(rows, '', ['US'])).toBe(rows);
});

test('filterRowsBySelectedBreakdownValues returns all rows before filter is active', () => {
  const rows = [{ country: 'US' }, { country: 'DE' }];
  expect(filterRowsBySelectedBreakdownValues(rows, 'country', [], false)).toBe(
    rows,
  );
});

test('filterRowsBySelectedBreakdownValues returns no rows for an active empty filter', () => {
  expect(
    filterRowsBySelectedBreakdownValues(
      [{ country: 'US' }, { country: 'DE' }],
      'country',
      [],
      true,
    ),
  ).toEqual([]);
});

test('filterRowsBySelectedXAxisValues keeps only selected x-axis values', () => {
  expect(
    filterRowsBySelectedXAxisValues(
      [
        { month: '2022-01', revenue: 10 },
        { month: '2022-02', revenue: 20 },
        { month: '2022-03', revenue: 30 },
      ],
      'month',
      ['2022-01', '2022-03'],
    ),
  ).toEqual([
    { month: '2022-01', revenue: 10 },
    { month: '2022-03', revenue: 30 },
  ]);
});

test('filterRowsBySelectedXAxisValues returns all rows when inactive', () => {
  const rows = [{ month: '2022-01' }, { month: '2022-02' }];
  expect(filterRowsBySelectedXAxisValues(rows, 'month', [], false)).toBe(rows);
});

test('filterXAxisOptionsByRange returns subset using comparator', () => {
  expect(
    filterXAxisOptionsByRange(
      ['2022-01', '2022-02', '2022-06', '2023-01'],
      '2022-02',
      '2022-12',
    ),
  ).toEqual(['2022-02', '2022-06']);
});

test('filterXAxisOptionsByRange leaves options untouched when range is empty', () => {
  const options = ['2022-01', '2022-02'];
  expect(filterXAxisOptionsByRange(options, '', '')).toBe(options);
});

test('filterXAxisOptionsByRange trims whitespace and accepts numeric strings', () => {
  expect(
    filterXAxisOptionsByRange(['1', '2', '10', '20'], '  2  ', '  10 '),
  ).toEqual(['2', '10']);
});

test('filterXAxisOptionsByRange uses locale-aware comparator for free-form labels', () => {
  expect(
    filterXAxisOptionsByRange(['Alpha', 'Beta', 'Charlie'], 'B', 'C'),
  ).toEqual(['Beta']);
});

test('filterXAxisOptionsByRange accepts open-ended ranges', () => {
  const options = ['2022-01', '2022-02', '2023-01'];
  expect(filterXAxisOptionsByRange(options, '2022-02', '')).toEqual([
    '2022-02',
    '2023-01',
  ]);
  expect(filterXAxisOptionsByRange(options, '', '2022-02')).toEqual([
    '2022-01',
    '2022-02',
  ]);
});

test('filterRowsBySelectedXAxisValues returns no rows when active and empty', () => {
  expect(
    filterRowsBySelectedXAxisValues(
      [{ month: '2022-01' }, { month: '2022-02' }],
      'month',
      [],
      true,
    ),
  ).toEqual([]);
});

test('findNearestSeriesByDataIndex returns the closest series within radius', () => {
  const series = [
    { name: 'a', data: [10, 20, 30] },
    { name: 'b', data: [50, 60, 70] },
  ];
  const result = findNearestSeriesByDataIndex({
    dataIndex: 1,
    maxDistance: 40,
    pointer: [100, 200],
    series,
    toPixel: (seriesIndex, dataIndex, value) =>
      [dataIndex * 100, value * 3] as [number, number],
  });
  // a at index 1 -> (100, 60) -> dist=140; b at (100, 180) -> dist=20 -> b
  expect(result).toBe('b');
});

test('findNearestSeriesByDataIndex returns undefined when nothing is within radius', () => {
  const result = findNearestSeriesByDataIndex({
    dataIndex: 0,
    maxDistance: 10,
    pointer: [0, 0],
    series: [{ name: 'far', data: [100] }],
    toPixel: () => [500, 500],
  });
  expect(result).toBeUndefined();
});

test('findNearestSeriesByDataIndex skips null and non-finite series values', () => {
  const series = [
    { name: 'gap', data: [null, null] },
    { name: 'real', data: [10, 20] },
  ];
  const result = findNearestSeriesByDataIndex({
    dataIndex: 0,
    maxDistance: 100,
    pointer: [0, 0],
    series,
    toPixel: (_seriesIndex, _dataIndex, value) =>
      [10, value] as [number, number],
  });
  expect(result).toBe('real');
});

test('findNearestSeriesByDataIndex returns undefined for negative or non-finite index', () => {
  const series = [{ name: 'x', data: [1, 2, 3] }];
  expect(
    findNearestSeriesByDataIndex({
      dataIndex: -1,
      maxDistance: 100,
      pointer: [0, 0],
      series,
      toPixel: () => [0, 0],
    }),
  ).toBeUndefined();
  expect(
    findNearestSeriesByDataIndex({
      dataIndex: Number.NaN,
      maxDistance: 100,
      pointer: [0, 0],
      series,
      toPixel: () => [0, 0],
    }),
  ).toBeUndefined();
});

test('findNearestSeriesByDataIndex respects toPixel returning undefined', () => {
  const series = [
    { name: 'unmappable', data: [10] },
    { name: 'mappable', data: [10] },
  ];
  const result = findNearestSeriesByDataIndex({
    dataIndex: 0,
    maxDistance: 100,
    pointer: [50, 50],
    series,
    toPixel: seriesIndex =>
      seriesIndex === 1 ? ([60, 60] as [number, number]) : undefined,
  });
  expect(result).toBe('mappable');
});

test('sanitizeMetricColors keeps only valid hex colors', () => {
  expect(
    sanitizeMetricColors({
      orders: 'red',
      quantity: '#123abc',
      revenue: '#00ff00',
    }),
  ).toEqual({
    quantity: '#123abc',
    revenue: '#00ff00',
  });
});

test('isSameValueSet ignores ordering but respects membership and length', () => {
  expect(isSameValueSet(['a', 'b', 'c'], ['c', 'b', 'a'])).toBe(true);
  expect(isSameValueSet([], [])).toBe(true);
  expect(isSameValueSet(['a', 'b'], ['a', 'b', 'c'])).toBe(false);
  expect(isSameValueSet(['a', 'b', 'c'], ['a', 'b'])).toBe(false);
  expect(isSameValueSet(['a', 'x'], ['a', 'b'])).toBe(false);
});
