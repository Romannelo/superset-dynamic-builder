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
import type {
  ChartDataResponseResult,
  ChartProps,
  DataRecordValue,
  QueryFormColumn,
  QueryFormMetric,
} from '@superset-ui/core';
import type { EchartsTimeseriesFormData } from '@superset-ui/plugin-chart-echarts';

export enum DynamicBuilderChartType {
  Area = 'area',
  Bar = 'bar',
  BoxPlot = 'boxplot',
  Line = 'line',
  Scatter = 'scatter',
}

export enum DynamicBuilderTimeInterval {
  Day = 'day',
  Week = 'week',
  Month = 'month',
  Quarter = 'quarter',
  Year = 'year',
}

export enum DynamicBuilderColorMode {
  Auto = 'auto',
  Metric = 'metric',
  Breakdown = 'breakdown',
  Series = 'series',
}

export enum DynamicBuilderXAxisSort {
  Asc = 'asc',
  Desc = 'desc',
}

export type DynamicBuilderFormData = EchartsTimeseriesFormData & {
  builderAllowedIntervals?: DynamicBuilderTimeInterval[];
  builderBreakdownColumns?: QueryFormColumn[];
  builder_breakdown_columns?: QueryFormColumn[];
  builderChartType: DynamicBuilderChartType;
  builderColorMode?: DynamicBuilderColorMode;
  builderDefaultInterval?: DynamicBuilderTimeInterval;
  builderEnableBreakdown?: boolean;
  builderEnableInterval?: boolean;
  builderShowFieldHints?: boolean;
  builderSourceGrain?: DynamicBuilderTimeInterval;
  builderXAxisColumns?: QueryFormColumn[];
  builder_x_axis_columns?: QueryFormColumn[];
};

export interface DynamicBuilderChartProps extends ChartProps<DynamicBuilderFormData> {
  formData: DynamicBuilderFormData;
  queriesData: ChartDataResponseResult[];
}

export type DynamicBuilderDataRecord = Record<string, DataRecordValue>;

export type DynamicBuilderTransformedProps = {
  data: DynamicBuilderDataRecord[];
  breakdownColumns: QueryFormColumn[];
  dimensions: QueryFormColumn[];
  formData: DynamicBuilderFormData;
  height: number;
  metrics: QueryFormMetric[];
  width: number;
  xAxisColumns: QueryFormColumn[];
  xAxisColumn?: string;
};
