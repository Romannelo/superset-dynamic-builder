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
import type { DataRecordValue } from '@superset-ui/core';
import {
  DynamicBuilderChartType,
  DynamicBuilderColorMode,
  DynamicBuilderTimeInterval,
  DynamicBuilderXAxisSort,
} from './types';

export type TimeInterval = DynamicBuilderTimeInterval;
export type DynamicBuilderDataRecord = Record<string, DataRecordValue>;

export const intervalWeight: Record<TimeInterval, number> = {
  [DynamicBuilderTimeInterval.Day]: 1,
  [DynamicBuilderTimeInterval.Week]: 2,
  [DynamicBuilderTimeInterval.Month]: 3,
  [DynamicBuilderTimeInterval.Quarter]: 4,
  [DynamicBuilderTimeInterval.Year]: 5,
};

export const isTimeInterval = (value: unknown): value is TimeInterval =>
  Object.values(DynamicBuilderTimeInterval).includes(
    value as DynamicBuilderTimeInterval,
  );

export const normalizeIntervals = (values?: TimeInterval[]) => {
  const normalized = (values ?? [])
    .filter(isTimeInterval)
    .filter((value, index, array) => array.indexOf(value) === index);
  return normalized.length > 0
    ? normalized
    : [
        DynamicBuilderTimeInterval.Day,
        DynamicBuilderTimeInterval.Month,
        DynamicBuilderTimeInterval.Year,
      ];
};

export const getAvailableIntervals = ({
  allowedIntervals,
  sourceGrain,
}: {
  allowedIntervals?: TimeInterval[];
  sourceGrain: TimeInterval;
}) => {
  const sourceWeight = intervalWeight[sourceGrain];
  const filtered = normalizeIntervals(allowedIntervals).filter(
    interval => intervalWeight[interval] >= sourceWeight,
  );
  return filtered.length > 0 ? filtered : [sourceGrain];
};

export const valueToLabel = (value?: DataRecordValue): string => {
  if (value === null || value === undefined) {
    return 'Пусто';
  }
  return String(value);
};

export const valueToNumber = (value?: DataRecordValue): number => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

export const resolveAxisValue = (
  row: DynamicBuilderDataRecord,
  axisKey: string,
) => {
  if (!axisKey) {
    return undefined;
  }
  return (
    row[axisKey] ??
    row.__timestamp ??
    row.__timestamp__ ??
    row.timestamp ??
    row.ds ??
    row.DS
  );
};

export const bucketDateValue = (
  value: DataRecordValue | undefined,
  interval: TimeInterval,
) => {
  if (value === null || value === undefined) {
    return 'Пусто';
  }
  const date = new Date(typeof value === 'number' ? value : String(value));
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  if (interval === DynamicBuilderTimeInterval.Year) {
    return String(year);
  }
  if (interval === DynamicBuilderTimeInterval.Quarter) {
    return `${year} Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
  }
  if (interval === DynamicBuilderTimeInterval.Month) {
    return `${year}-${month}`;
  }
  if (interval === DynamicBuilderTimeInterval.Week) {
    const weekStart = new Date(
      Date.UTC(year, date.getUTCMonth(), date.getUTCDate()),
    );
    const dayOfWeek = weekStart.getUTCDay() || 7;
    weekStart.setUTCDate(weekStart.getUTCDate() - dayOfWeek + 1);
    return `${weekStart.getUTCFullYear()}-${String(
      weekStart.getUTCMonth() + 1,
    ).padStart(2, '0')}-${String(weekStart.getUTCDate()).padStart(2, '0')}`;
  }
  return `${year}-${month}-${day}`;
};

export const resolveColorKey = ({
  colorMode,
  dimensionValue,
  metric,
  seriesName,
}: {
  colorMode: DynamicBuilderColorMode;
  dimensionValue: string;
  metric: string;
  seriesName: string;
}) => {
  if (colorMode === DynamicBuilderColorMode.Metric) {
    return metric;
  }
  if (colorMode === DynamicBuilderColorMode.Breakdown && dimensionValue) {
    return dimensionValue;
  }
  if (colorMode === DynamicBuilderColorMode.Series) {
    return seriesName;
  }
  return dimensionValue || metric || seriesName;
};

const getComparableNumber = (value: string) => {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) {
    return undefined;
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const getComparableDate = (value: string) => {
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const compareXAxisCategories = (left: string, right: string) => {
  const leftNumber = getComparableNumber(left);
  const rightNumber = getComparableNumber(right);
  if (leftNumber !== undefined && rightNumber !== undefined) {
    return leftNumber - rightNumber;
  }

  const leftDate = getComparableDate(left);
  const rightDate = getComparableDate(right);
  if (leftDate !== undefined && rightDate !== undefined) {
    return leftDate - rightDate;
  }

  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
};

export const sortXAxisCategories = (
  categories: string[],
  sort: DynamicBuilderXAxisSort,
) => {
  const sorted = [...categories].sort(compareXAxisCategories);
  return sort === DynamicBuilderXAxisSort.Desc ? sorted.reverse() : sorted;
};

export type DynamicBuilderSeries = {
  breakdownValue: string;
  colorKey: string;
  data: (number | null)[];
  metric: string;
  name: string;
  type: 'bar' | 'boxplot' | 'line' | 'scatter';
  useArea: boolean;
};

export const buildPivotChartData = ({
  chartType,
  colorMode,
  data,
  interval,
  isTimeAxis,
  metrics,
  sort,
  splitBy,
  xAxis,
}: {
  chartType: DynamicBuilderChartType;
  colorMode: DynamicBuilderColorMode;
  data: DynamicBuilderDataRecord[];
  interval: TimeInterval;
  isTimeAxis: boolean;
  metrics: string[];
  sort: DynamicBuilderXAxisSort;
  splitBy: string;
  xAxis: string;
}) => {
  const categories = new Set<string>();
  const grouped = new Map<string, Map<string, number>>();
  const breakdownValues = new Map<string, string>();
  const colorKeys = new Map<string, string>();
  const seriesMetrics = new Map<string, string>();

  data.forEach(row => {
    const xLabel = xAxis
      ? isTimeAxis
        ? bucketDateValue(resolveAxisValue(row, xAxis), interval)
        : valueToLabel(resolveAxisValue(row, xAxis))
      : 'Итого';
    categories.add(xLabel);

    metrics.forEach(metric => {
      const dimensionValue = splitBy ? valueToLabel(row[splitBy]) : '';
      const seriesName = dimensionValue
        ? `${metric}: ${dimensionValue}`
        : metric;
      breakdownValues.set(seriesName, dimensionValue);
      seriesMetrics.set(seriesName, metric);
      colorKeys.set(
        seriesName,
        resolveColorKey({
          colorMode,
          dimensionValue,
          metric,
          seriesName,
        }),
      );
      const byCategory = grouped.get(seriesName) ?? new Map<string, number>();
      byCategory.set(
        xLabel,
        (byCategory.get(xLabel) ?? 0) + valueToNumber(row[metric]),
      );
      grouped.set(seriesName, byCategory);
    });
  });

  const categoryList = sortXAxisCategories(Array.from(categories), sort);
  const series = Array.from(grouped.entries()).map(([name, byCategory]) => ({
    breakdownValue: breakdownValues.get(name) ?? '',
    colorKey: colorKeys.get(name) ?? name,
    data: categoryList.map(category => byCategory.get(category) ?? null),
    metric: seriesMetrics.get(name) ?? name,
    name,
    type:
      chartType === DynamicBuilderChartType.Bar
        ? 'bar'
        : chartType === DynamicBuilderChartType.Scatter
          ? 'scatter'
          : chartType === DynamicBuilderChartType.BoxPlot
            ? 'boxplot'
            : 'line',
    useArea: chartType === DynamicBuilderChartType.Area,
  }));

  return {
    categories: categoryList,
    series,
  };
};

export const filterRowsBySelectedBreakdownValues = (
  data: DynamicBuilderDataRecord[],
  splitBy: string,
  selectedValues: string[],
  filterActive = true,
) => {
  if (!splitBy || !filterActive) {
    return data;
  }
  if (selectedValues.length === 0) {
    return [];
  }
  const allowed = new Set(selectedValues);
  return data.filter(row => allowed.has(valueToLabel(row[splitBy])));
};

export const filterXAxisOptionsByRange = (
  options: string[],
  from: string,
  to: string,
) => {
  const trimmedFrom = from.trim();
  const trimmedTo = to.trim();
  if (!trimmedFrom && !trimmedTo) {
    return options;
  }
  return options.filter(value => {
    if (trimmedFrom && compareXAxisCategories(value, trimmedFrom) < 0) {
      return false;
    }
    if (trimmedTo && compareXAxisCategories(value, trimmedTo) > 0) {
      return false;
    }
    return true;
  });
};

export const filterRowsBySelectedXAxisValues = (
  data: DynamicBuilderDataRecord[],
  xAxis: string,
  selectedValues: string[],
  filterActive = true,
) => {
  if (!xAxis || !filterActive) {
    return data;
  }
  if (selectedValues.length === 0) {
    return [];
  }
  const allowed = new Set(selectedValues);
  return data.filter(row => allowed.has(valueToLabel(row[xAxis])));
};

export type NearestSeriesSample = {
  name: string;
  data: (number | null)[];
};

export const findNearestSeriesByDataIndex = ({
  dataIndex,
  maxDistance,
  pointer,
  series,
  toPixel,
}: {
  dataIndex: number;
  maxDistance: number;
  pointer: [number, number];
  series: NearestSeriesSample[];
  toPixel: (
    seriesIndex: number,
    dataIndex: number,
    value: number,
  ) => [number, number] | undefined;
}): string | undefined => {
  if (!Number.isFinite(dataIndex) || dataIndex < 0) {
    return undefined;
  }
  let bestDist = Number.POSITIVE_INFINITY;
  let bestName: string | undefined;
  series.forEach((sample, seriesIndex) => {
    const value = sample.data[dataIndex];
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return;
    }
    const pixel = toPixel(seriesIndex, dataIndex, value);
    if (!pixel) {
      return;
    }
    const dist = Math.hypot(pixel[0] - pointer[0], pixel[1] - pointer[1]);
    if (dist < bestDist) {
      bestDist = dist;
      bestName = sample.name;
    }
  });
  return bestDist <= maxDistance ? bestName : undefined;
};

export const isSameValueSet = (left: string[], right: string[]): boolean => {
  if (left.length !== right.length) {
    return false;
  }
  const rightSet = new Set(right);
  return left.every(value => rightSet.has(value));
};

export const isHexColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export const sanitizeMetricColors = (value: unknown) => {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] =>
      isHexColor(entry[1]),
    ),
  );
};
