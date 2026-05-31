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
  ensureIsArray,
  getColumnLabel,
  getXAxisColumn,
  isXAxisSet,
} from '@superset-ui/core';
import type { QueryFormColumn } from '@superset-ui/core';
import type {
  DynamicBuilderChartProps,
  DynamicBuilderDataRecord,
  DynamicBuilderFormData,
  DynamicBuilderTransformedProps,
} from './types';

const getBuilderColumns = (
  formData: DynamicBuilderFormData,
  camelKey: 'builderXAxisColumns' | 'builderBreakdownColumns',
  snakeKey: 'builder_x_axis_columns' | 'builder_breakdown_columns',
): QueryFormColumn[] => ensureIsArray(formData[camelKey] ?? formData[snakeKey]);

const getRuntimeXAxisColumn = (formData: DynamicBuilderFormData) => {
  if (isXAxisSet(formData)) {
    return getXAxisColumn(formData);
  }
  return (formData as DynamicBuilderFormData & { xAxis?: QueryFormColumn })
    .xAxis;
};

export default function transformProps(
  chartProps: DynamicBuilderChartProps,
): DynamicBuilderTransformedProps {
  const { formData, height, queriesData, width } = chartProps;
  const xAxis = getRuntimeXAxisColumn(formData);
  const xAxisColumn = xAxis ? getColumnLabel(xAxis) : undefined;
  const dimensions = ensureIsArray(formData.groupby);
  const xAxisColumns = getBuilderColumns(
    formData,
    'builderXAxisColumns',
    'builder_x_axis_columns',
  );
  const breakdownColumns = getBuilderColumns(
    formData,
    'builderBreakdownColumns',
    'builder_breakdown_columns',
  );

  return {
    breakdownColumns: breakdownColumns.length ? breakdownColumns : dimensions,
    data: (queriesData[0]?.data ?? []) as DynamicBuilderDataRecord[],
    dimensions,
    formData,
    height,
    metrics: ensureIsArray(formData.metrics),
    width,
    xAxisColumns: xAxisColumns.length
      ? xAxisColumns
      : ensureIsArray(xAxis ? [xAxis] : []).concat(dimensions),
    xAxisColumn,
  };
}
