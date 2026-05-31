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
  buildQueryContext,
  ensureIsArray,
  getColumnLabel,
  getMetricLabel,
  getXAxisColumn,
  isXAxisSet,
  QueryFormData,
} from '@superset-ui/core';
import type {
  QueryFormColumn,
  QueryFormMetric,
  QueryFormOrderBy,
} from '@superset-ui/core';
import { DynamicBuilderXAxisSort } from './types';
import type { DynamicBuilderFormData } from './types';

export type DynamicBuilderRuntimeQuery = {
  breakdownFilterActive?: boolean;
  breakdownFilterValues?: string[];
  metrics?: string[];
  splitBy?: string;
  xAxis?: string;
  xAxisFilterActive?: boolean;
  xAxisFilterValues?: string[];
  xSort?: DynamicBuilderXAxisSort;
};

const getBuilderColumns = (
  formData: DynamicBuilderFormData,
  camelKey: 'builderXAxisColumns' | 'builderBreakdownColumns',
  snakeKey: 'builder_x_axis_columns' | 'builder_breakdown_columns',
): QueryFormColumn[] => ensureIsArray(formData[camelKey] ?? formData[snakeKey]);

const appendColumn = (
  columns: QueryFormColumn[],
  nextColumn?: QueryFormColumn,
) => {
  if (!nextColumn) {
    return;
  }
  const label = getColumnLabel(nextColumn);
  if (!columns.some(column => getColumnLabel(column) === label)) {
    columns.push(nextColumn);
  }
};

const findColumnByLabel = (
  columns: QueryFormColumn[],
  label?: string,
): QueryFormColumn | undefined =>
  label ? columns.find(column => getColumnLabel(column) === label) : undefined;

const hasColumnLabel = (columns: QueryFormColumn[], label?: string) =>
  Boolean(label && columns.some(column => getColumnLabel(column) === label));

const getRuntimeColumns = (
  formData: DynamicBuilderFormData,
  runtime?: DynamicBuilderRuntimeQuery,
) => {
  const hasXAxis = isXAxisSet(formData);
  const activeXAxis = hasXAxis
    ? ensureIsArray(getXAxisColumn(formData))[0]
    : undefined;
  const builderXAxisColumns = getBuilderColumns(
    formData,
    'builderXAxisColumns',
    'builder_x_axis_columns',
  );
  const columns: QueryFormColumn[] = [];
  // Mirror transformProps: with no developer X-axis allowlist, dimensions
  // (groupby) double as the X-axis candidates, so the runtime query must
  // accept them as a valid axis.
  const xAxisColumns = builderXAxisColumns.length
    ? [...(activeXAxis ? [activeXAxis] : []), ...builderXAxisColumns]
    : [
        ...(activeXAxis ? [activeXAxis] : []),
        ...ensureIsArray(formData.groupby),
      ];
  const breakdownColumns = [
    ...ensureIsArray(formData.groupby),
    ...getBuilderColumns(
      formData,
      'builderBreakdownColumns',
      'builder_breakdown_columns',
    ),
  ];

  if (runtime) {
    appendColumn(columns, findColumnByLabel(xAxisColumns, runtime.xAxis));
    appendColumn(columns, findColumnByLabel(breakdownColumns, runtime.splitBy));
    return columns;
  }

  [
    activeXAxis,
    ...ensureIsArray(formData.groupby),
    ...getBuilderColumns(
      formData,
      'builderXAxisColumns',
      'builder_x_axis_columns',
    ),
    ...getBuilderColumns(
      formData,
      'builderBreakdownColumns',
      'builder_breakdown_columns',
    ),
  ].forEach(column => appendColumn(columns, column));

  return columns;
};

const getRuntimeMetrics = (
  formData: DynamicBuilderFormData,
  runtime?: DynamicBuilderRuntimeQuery,
): QueryFormMetric[] => {
  const configuredMetrics = ensureIsArray(formData.metrics);
  if (!runtime?.metrics?.length) {
    return configuredMetrics;
  }
  const metricByLabel = new Map(
    configuredMetrics.map(metric => [getMetricLabel(metric), metric]),
  );
  const selectedMetrics = runtime.metrics
    .map(metric => metricByLabel.get(metric))
    .filter((metric): metric is QueryFormMetric => Boolean(metric));
  return selectedMetrics.length ? selectedMetrics : configuredMetrics;
};

const getSplitByFilter = (
  columns: QueryFormColumn[],
  runtime?: DynamicBuilderRuntimeQuery,
) => {
  const splitBy = runtime?.splitBy;
  if (
    !runtime?.breakdownFilterActive ||
    !runtime.breakdownFilterValues?.length ||
    !splitBy ||
    !hasColumnLabel(columns, splitBy)
  ) {
    return [];
  }
  return [
    {
      col: splitBy,
      op: 'IN' as const,
      val: runtime.breakdownFilterValues ?? [],
    },
  ];
};

const getXAxisFilter = (
  columns: QueryFormColumn[],
  runtime?: DynamicBuilderRuntimeQuery,
) => {
  const xAxis = runtime?.xAxis;
  if (
    !runtime?.xAxisFilterActive ||
    !runtime.xAxisFilterValues?.length ||
    !xAxis ||
    !hasColumnLabel(columns, xAxis)
  ) {
    return [];
  }
  return [
    {
      col: xAxis,
      op: 'IN' as const,
      val: runtime.xAxisFilterValues ?? [],
    },
  ];
};

const getRuntimeOrderBy = (
  columns: QueryFormColumn[],
  runtime?: DynamicBuilderRuntimeQuery,
): QueryFormOrderBy[] => {
  if (!runtime?.xAxis) {
    return [];
  }
  const xAxisColumn = findColumnByLabel(columns, runtime.xAxis);
  if (!xAxisColumn && !columns.some(column => column === runtime.xAxis)) {
    return [];
  }
  return [
    [
      xAxisColumn ?? runtime.xAxis,
      runtime.xSort !== DynamicBuilderXAxisSort.Desc,
    ],
  ];
};

export const buildDynamicBuilderQueryParts = (
  formData: DynamicBuilderFormData,
  runtime?: DynamicBuilderRuntimeQuery,
) => {
  const columns = getRuntimeColumns(formData, runtime);
  return {
    columns,
    filters: [
      ...getXAxisFilter(columns, runtime),
      ...getSplitByFilter(columns, runtime),
    ],
    metrics: getRuntimeMetrics(formData, runtime),
    orderby: runtime ? getRuntimeOrderBy(columns, runtime) : undefined,
  };
};

export const buildDynamicBuilderQueryContext = (
  formData: DynamicBuilderFormData,
  runtime?: DynamicBuilderRuntimeQuery,
) => {
  const { columns, filters, metrics, orderby } = buildDynamicBuilderQueryParts(
    formData,
    runtime,
  );

  return buildQueryContext(formData, baseQueryObject => [
    {
      ...baseQueryObject,
      columns,
      filters: [...(baseQueryObject.filters ?? []), ...filters],
      metrics,
      ...(runtime ? { orderby } : {}),
      is_timeseries: false,
    },
  ]);
};

const getDefaultXAxisLabel = (
  formData: DynamicBuilderFormData,
): string | undefined => {
  const builderXAxis = getBuilderColumns(
    formData,
    'builderXAxisColumns',
    'builder_x_axis_columns',
  );
  if (builderXAxis.length) {
    return getColumnLabel(builderXAxis[0]);
  }
  if (isXAxisSet(formData)) {
    const [activeXAxis] = ensureIsArray(getXAxisColumn(formData));
    if (activeXAxis) {
      return getColumnLabel(activeXAxis);
    }
  }
  const groupby = ensureIsArray(formData.groupby);
  return groupby.length ? getColumnLabel(groupby[0]) : undefined;
};

const getDefaultMetricLabel = (
  formData: DynamicBuilderFormData,
): string | undefined => {
  const metrics = ensureIsArray(formData.metrics);
  return metrics.length ? getMetricLabel(metrics[0]) : undefined;
};

export default function buildQuery(formData: QueryFormData) {
  const dynamicFormData = formData as DynamicBuilderFormData;
  const defaultXAxis = getDefaultXAxisLabel(dynamicFormData);
  const defaultMetric = getDefaultMetricLabel(dynamicFormData);
  return buildDynamicBuilderQueryContext(dynamicFormData, {
    metrics: defaultMetric ? [defaultMetric] : [],
    xAxis: defaultXAxis,
    xSort: DynamicBuilderXAxisSort.Asc,
  });
}
