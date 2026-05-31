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
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CSSProperties, Dispatch, SetStateAction } from 'react';
import { styled } from '@apache-superset/core/theme';
import { t } from '@apache-superset/core/translation';
import {
  CategoricalColorNamespace,
  getColumnLabel,
  getMetricLabel,
  SupersetClient,
} from '@superset-ui/core';
import { Icons } from '@superset-ui/core/components';
import { init, use } from 'echarts/core';
import {
  BarChart,
  BoxplotChart,
  LineChart,
  ScatterChart,
} from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type {
  ECElementEvent,
  EChartsCoreOption,
  EChartsType,
} from 'echarts/core';
import {
  DynamicBuilderChartType,
  DynamicBuilderColorMode,
  DynamicBuilderTimeInterval,
  DynamicBuilderXAxisSort,
} from './types';
import type { DynamicBuilderTransformedProps } from './types';
import { buildDynamicBuilderQueryContext } from './buildQuery';
import {
  buildPivotChartData,
  filterRowsBySelectedBreakdownValues,
  filterRowsBySelectedXAxisValues,
  filterXAxisOptionsByRange,
  findNearestSeriesByDataIndex,
  getAvailableIntervals,
  isHexColor,
  isSameValueSet,
  isTimeInterval,
  sanitizeMetricColors,
  valueToLabel,
} from './utils';
import type { DynamicBuilderDataRecord, TimeInterval } from './utils';

// eslint-disable-next-line react-hooks/rules-of-hooks -- This is ECharts' use function, not a React hook.
use([
  CanvasRenderer,
  BarChart,
  BoxplotChart,
  LineChart,
  ScatterChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
]);

const PANEL_WIDTH = 248;
const PANEL_WIDTH_COMPACT = 188;
const CHART_HEADER_HEIGHT = 46;
const CANVAS_PADDING = 8;
const EMPTY_STRING_ARRAY: string[] = [];

const Root = styled.div<{ $height: number }>`
  display: flex;
  flex-direction: row;
  width: 100%;
  height: ${({ $height }) => $height}px;
  max-height: ${({ $height }) => $height}px;
  min-height: 0;
  background: ${({ theme }) => theme.colorBgContainer};
  overflow: hidden;
`;

const BuilderPanel = styled.div`
  height: 100%;
  max-height: 100%;
  min-height: 0;
  width: ${PANEL_WIDTH}px;
  flex: 0 0 ${PANEL_WIDTH}px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.sizeSM}px;
  box-sizing: border-box;
  padding: ${({ theme }) => theme.sizeMD}px 0 ${({ theme }) => theme.sizeSM}px
    ${({ theme }) => theme.sizeSM}px;
  border-right: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  background: ${({ theme }) => theme.colorFillQuaternary};
  overflow: hidden;
  scrollbar-gutter: stable;
  scrollbar-width: thin;

  @media (max-width: 720px) {
    width: ${PANEL_WIDTH_COMPACT}px;
    flex-basis: ${PANEL_WIDTH_COMPACT}px;
    padding: ${({ theme }) => theme.sizeXS}px 0 ${({ theme }) => theme.sizeXS}px
      ${({ theme }) => theme.sizeXS}px;
  }
`;

const PanelBody = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.sizeSM}px;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  padding-right: ${({ theme }) => theme.sizeSM}px;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
`;

const PanelHeader = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const PanelTitle = styled.div`
  color: ${({ theme }) => theme.colorText};
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.01em;
`;

const PanelSubtitle = styled.div`
  color: ${({ theme }) => theme.colorTextSecondary};
  font-size: 11px;
  line-height: 1.35;
`;

const PanelSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.sizeXXS}px;
`;

const SectionTitle = styled.div`
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colorTextSecondary};
`;

const Segmented = styled.div`
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgContainer};
`;

const SegmentButton = styled.button<{ $selected: boolean }>`
  flex: 1 1 0;
  min-width: 0;
  min-height: 28px;
  border: 0;
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryBg : 'transparent'};
  color: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryText : theme.colorTextSecondary};
  cursor: pointer;
  font-size: 11px;
  font-weight: ${({ $selected }) => ($selected ? 700 : 500)};
  padding: 0 ${({ theme }) => theme.sizeXXS}px;

  &:disabled {
    cursor: not-allowed;
    color: ${({ theme }) => theme.colorTextDisabled};
    background: transparent;
  }
`;

const DimensionSelect = styled.select`
  min-height: 30px;
  border: 1px solid ${({ theme }) => theme.colorBorder};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgContainer};
  color: ${({ theme }) => theme.colorText};
  padding: 0 ${({ theme }) => theme.sizeXS}px;
  font-size: 12px;
`;

const DropdownWrap = styled.div`
  position: relative;
`;

const DropdownButton = styled.button`
  width: 100%;
  min-height: 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.sizeXS}px;
  border: 1px solid ${({ theme }) => theme.colorBorder};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgContainer};
  color: ${({ theme }) => theme.colorText};
  cursor: pointer;
  font-size: 12px;
  padding: 0 ${({ theme }) => theme.sizeXS}px;
  text-align: left;
`;

const SecondaryButton = styled.button`
  width: 100%;
  min-height: 30px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgContainer};
  color: ${({ theme }) => theme.colorText};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  padding: 0 ${({ theme }) => theme.sizeXS}px;

  &:hover {
    border-color: ${({ theme }) => theme.colorPrimaryBorder};
    color: ${({ theme }) => theme.colorPrimaryText};
  }
`;

const DropdownButtonLabel = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const DropdownCaret = styled.span<{ $open: boolean }>`
  flex: 0 0 auto;
  color: ${({ theme }) => theme.colorTextSecondary};
  transform: rotate(${({ $open }) => ($open ? 180 : 0)}deg);
  transition: transform 0.12s ease;
`;

const DropdownMenu = styled.div`
  position: absolute;
  z-index: 2;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  max-height: 240px;
  overflow: auto;
  scrollbar-gutter: stable;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.sizeXS}px;
  padding: ${({ theme }) => theme.sizeXXS}px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  box-shadow: ${({ theme }) => theme.boxShadowSecondary};
  background: ${({ theme }) => theme.colorBgElevated};
`;

const MetricMenuItem = styled.div<{ $selected: boolean }>`
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: ${({ theme }) => theme.sizeXXS}px;
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? theme.colorPrimaryBorder : theme.colorBorderSecondary};
  background: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryBg : theme.colorBgContainer};
  color: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryText : theme.colorText};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  font-size: 12px;
  line-height: 1.2;
  min-height: 30px;
  padding: ${({ theme }) => theme.sizeXXS}px;
  text-align: left;
`;

const MetricMenuRow = styled.div`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.sizeXS}px;
`;

const MetricCheckbox = styled.input`
  flex: 0 0 auto;
  appearance: none;
  width: 15px;
  height: 15px;
  margin: 0;
  border: 1px solid ${({ theme }) => theme.colorBorder};
  border-radius: 50%;
  background: ${({ theme }) => theme.colorBgContainer};
  box-shadow: inset 0 0 0 3px ${({ theme }) => theme.colorBgContainer};
  cursor: pointer;

  &:checked {
    border-color: ${({ theme }) => theme.colorPrimary};
    background: ${({ theme }) => theme.colorPrimary};
    box-shadow:
      inset 0 0 0 3px ${({ theme }) => theme.colorBgContainer},
      0 0 0 2px ${({ theme }) => theme.colorPrimaryBg},
      0 0 8px ${({ theme }) => theme.colorPrimaryBorder};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colorPrimaryBorder};
    outline-offset: 2px;
  }
`;

const MetricSettingsButton = styled.button<{ $open: boolean }>`
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid
    ${({ theme, $open }) =>
      $open ? theme.colorPrimaryBorder : theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme, $open }) =>
    $open ? theme.colorPrimaryBg : theme.colorBgContainer};
  color: ${({ theme, $open }) =>
    $open ? theme.colorPrimaryText : theme.colorTextSecondary};
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  padding: 0;

  &:hover {
    color: ${({ theme }) => theme.colorPrimaryText};
    border-color: ${({ theme }) => theme.colorPrimaryBorder};
  }
`;

const MetricSettingsPanel = styled.div`
  margin-left: 20px;
  display: grid;
  gap: ${({ theme }) => theme.sizeXXS}px;
  padding: ${({ theme }) => theme.sizeXXS}px 0 0;
  border-top: 1px solid ${({ theme }) => theme.colorBorderSecondary};
`;

const MetricSettingsRow = styled.div`
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  align-items: center;
  gap: ${({ theme }) => theme.sizeXXS}px;
  min-height: 26px;
`;

const MetricSettingsLabel = styled.span`
  color: ${({ theme }) => theme.colorTextSecondary};
  font-size: 10px;
`;

const MetricSettingsActions = styled.div`
  min-width: 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.sizeXXS}px;
`;

const ColorList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.sizeXXS}px;
`;

const ColorRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.sizeXS}px;
  min-height: 28px;
`;

const MetricColorInput = styled.input`
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  padding: 0;
  overflow: hidden;

  &::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  &::-webkit-color-swatch {
    border: 0;
    border-radius: 50%;
  }

  &::-moz-color-swatch {
    border: 0;
    border-radius: 50%;
  }
`;

const MetricTypeSelect = styled.select`
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  height: 26px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgContainer};
  color: ${({ theme }) => theme.colorTextSecondary};
  font-size: 11px;
  padding: 0 ${({ theme }) => theme.sizeXXS}px;
`;

const MetricAxisButton = styled.button<{ $selected: boolean }>`
  flex: 0 0 auto;
  width: 100%;
  min-width: 24px;
  height: 26px;
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? theme.colorPrimaryBorder : theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryBg : theme.colorBgContainer};
  color: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryText : theme.colorTextSecondary};
  cursor: pointer;
  font-size: 11px;
  font-weight: 700;
  padding: 0 ${({ theme }) => theme.sizeXXS}px;
`;

const BreakdownFilterButton = styled.button<{ $open: boolean }>`
  width: 100%;
  min-height: 30px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.sizeXS}px;
  border: 1px solid
    ${({ theme, $open }) =>
      $open ? theme.colorPrimaryBorder : theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme, $open }) =>
    $open ? theme.colorPrimaryBg : theme.colorBgContainer};
  color: ${({ theme, $open }) =>
    $open ? theme.colorPrimaryText : theme.colorText};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  padding: 0 ${({ theme }) => theme.sizeXS}px;
  text-align: left;
`;

const BreakdownFilterPanel = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.sizeXXS}px;
  padding: ${({ theme }) => theme.sizeXXS}px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgContainer};
`;

const BreakdownFilterActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.sizeXXS}px;
`;

const BreakdownFilterSearch = styled.input`
  width: 100%;
  min-height: 28px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background: ${({ theme }) => theme.colorBgContainer};
  color: ${({ theme }) => theme.colorText};
  font-size: 11px;
  padding: 0 ${({ theme }) => theme.sizeXS}px;
`;

const BreakdownFilterAction = styled.button`
  flex: 1 1 0;
  min-height: 26px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background: ${({ theme }) => theme.colorFillQuaternary};
  color: ${({ theme }) => theme.colorTextSecondary};
  cursor: pointer;
  font-size: 11px;
  padding: 0 ${({ theme }) => theme.sizeXXS}px;
`;

const BreakdownFilterList = styled.div`
  max-height: 140px;
  overflow: auto;
  scrollbar-gutter: stable;
  display: grid;
  gap: 4px;
  padding-right: ${({ theme }) => theme.sizeXXS}px;
  scrollbar-width: thin;
`;

const BreakdownFilterItem = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.sizeXS}px;
  min-height: 24px;
  color: ${({ theme }) => theme.colorText};
  font-size: 12px;
`;

const BreakdownFilterCheckbox = styled.input`
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  margin: 0;
`;

const AxisRangeGrid = styled.div`
  display: grid;
  grid-template-columns: 70px minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: ${({ theme }) => theme.sizeXXS}px;
`;

const AxisRangeLabel = styled.span`
  color: ${({ theme }) => theme.colorTextSecondary};
  font-size: 11px;
`;

const AxisRangeInput = styled.input`
  width: 100%;
  min-width: 0;
  height: 26px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background: ${({ theme }) => theme.colorBgContainer};
  color: ${({ theme }) => theme.colorText};
  font-size: 11px;
  padding: 0 ${({ theme }) => theme.sizeXXS}px;

  &::placeholder {
    color: ${({ theme }) => theme.colorTextDisabled};
  }
`;

const AxisLabelGrid = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.sizeXXS}px;
`;

const AxisLabelRow = styled.label`
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  align-items: center;
  gap: ${({ theme }) => theme.sizeXXS}px;
  min-height: 28px;
`;

const AxisLabelInput = styled.input`
  width: 100%;
  min-width: 0;
  height: 28px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background: ${({ theme }) => theme.colorBgContainer};
  color: ${({ theme }) => theme.colorText};
  font-size: 11px;
  padding: 0 ${({ theme }) => theme.sizeXXS}px;
`;

const GridModeRow = styled.div`
  display: flex;
  width: max-content;
  gap: 2px;
  padding: 2px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgContainer};
`;

const GridModeScroll = styled.div`
  width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-gutter: stable;
  padding-bottom: 2px;
  scrollbar-width: thin;
`;

const GridModeButton = styled.button<{ $selected: boolean }>`
  flex: 0 0 92px;
  min-height: 28px;
  border: 0;
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryBg : 'transparent'};
  color: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimaryText : theme.colorTextSecondary};
  cursor: pointer;
  font-size: 11px;
  font-weight: ${({ $selected }) => ($selected ? 700 : 500)};
  padding: 0 ${({ theme }) => theme.sizeXXS}px;
`;

const RangeControl = styled.input`
  width: 100%;
  height: 18px;
  accent-color: ${({ theme }) => theme.colorTextTertiary};
  cursor: pointer;

  &[type='range'] {
    appearance: none;
    background: transparent;
  }

  &[type='range']::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 999px;
    background: linear-gradient(
      to right,
      ${({ theme }) => theme.colorTextTertiary} 0%,
      ${({ theme }) => theme.colorTextTertiary} var(--range-progress),
      ${({ theme }) => theme.colorFillSecondary} var(--range-progress),
      ${({ theme }) => theme.colorFillSecondary} 100%
    );
  }

  &[type='range']::-webkit-slider-thumb {
    appearance: none;
    width: 12px;
    height: 12px;
    margin-top: -4px;
    border: 1px solid ${({ theme }) => theme.colorBorder};
    border-radius: 50%;
    background: ${({ theme }) => theme.colorBgContainer};
    box-shadow: ${({ theme }) => theme.boxShadowTertiary};
  }

  &[type='range']::-moz-range-track {
    height: 4px;
    border-radius: 999px;
    background: ${({ theme }) => theme.colorFillSecondary};
  }

  &[type='range']::-moz-range-progress {
    height: 4px;
    border-radius: 999px;
    background: ${({ theme }) => theme.colorTextTertiary};
  }

  &[type='range']::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border: 1px solid ${({ theme }) => theme.colorBorder};
    border-radius: 50%;
    background: ${({ theme }) => theme.colorBgContainer};
  }
`;

const ControlValue = styled.div`
  color: ${({ theme }) => theme.colorTextSecondary};
  font-size: 11px;
  text-align: right;
`;

const ResetColorButton = styled.button`
  flex: 0 0 auto;
  border: 0;
  background: transparent;
  color: ${({ theme }) => theme.colorTextSecondary};
  cursor: pointer;
  font-size: 11px;
  padding: 0;

  &:hover {
    color: ${({ theme }) => theme.colorPrimaryText};
  }
`;

const ColorLabel = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${({ theme }) => theme.colorText};
  font-size: 12px;
`;

const MetricName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const MetricOrder = styled.span<{ $selected: boolean }>`
  flex: 0 0 auto;
  min-width: 18px;
  height: 18px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme, $selected }) =>
    $selected ? theme.colorPrimary : theme.colorFillSecondary};
  color: ${({ theme, $selected }) =>
    $selected ? theme.colorTextLightSolid : theme.colorTextDisabled};
  font-size: 10px;
  font-weight: 700;
`;

const PanelHint = styled.div`
  padding: ${({ theme }) => theme.sizeXS}px;
  border: 1px dashed ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  color: ${({ theme }) => theme.colorTextSecondary};
  background: ${({ theme }) => theme.colorBgContainer};
  font-size: 11px;
  line-height: 1.35;
`;

const ChartWrap = styled.div`
  flex: 1 1 auto;
  height: 100%;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colorBgContainer};
`;

const ChartHeader = styled.div`
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.sizeSM}px;
  padding: ${({ theme }) => theme.sizeXS}px ${({ theme }) => theme.sizeMD}px;
  border-bottom: 1px solid ${({ theme }) => theme.colorBorderSecondary};
`;

const ChartTitleBlock = styled.div`
  min-width: 0;
`;

const ChartTitle = styled.div`
  color: ${({ theme }) => theme.colorText};
  font-weight: 700;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ChartSubtitle = styled.div`
  color: ${({ theme }) => theme.colorTextSecondary};
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const CanvasWrap = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  box-sizing: border-box;
  padding: ${CANVAS_PADDING}px;
  position: relative;
`;

const ChartMenuRoot = styled.div<{ $x: number; $y: number }>`
  position: absolute;
  z-index: 5;
  top: ${({ $y }) => $y}px;
  left: ${({ $x }) => $x}px;
  min-width: 244px;
  max-width: 288px;
  padding: ${({ theme }) => theme.sizeSM}px;
  border: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  border-radius: ${({ theme }) => theme.borderRadiusLG}px;
  background: ${({ theme }) => theme.colorBgElevated};
  box-shadow: ${({ theme }) => theme.boxShadowSecondary};
  display: grid;
  gap: ${({ theme }) => theme.sizeXS}px;
  font-size: 13px;
`;

const ChartMenuHeader = styled.div`
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colorTextSecondary};
  padding-bottom: ${({ theme }) => theme.sizeXXS}px;
  border-bottom: 1px solid ${({ theme }) => theme.colorBorderSecondary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ChartMenuRow = styled.div`
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  align-items: center;
  gap: ${({ theme }) => theme.sizeXXS}px;
  min-height: 30px;
`;

const ChartMenuLabel = styled.span`
  color: ${({ theme }) => theme.colorTextSecondary};
  font-size: 12px;
`;

const ChartMenuActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.sizeXXS}px;
  min-width: 0;
`;

const ChartCanvas = styled.div<{ $height: number; $width: number }>`
  height: ${({ $height }) => $height}px;
  width: ${({ $width }) => $width}px;
`;

const EmptyState = styled.div`
  height: 100%;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.sizeLG}px;
  color: ${({ theme }) => theme.colorTextSecondary};
  text-align: center;
`;

type RuntimeState = {
  chartType: DynamicBuilderChartType;
  dimensionColors: Record<string, string>;
  breakdownFilterActive: boolean;
  breakdownValues: string[];
  dataLabelFontSize: number;
  gridBottom: number;
  gridLeft: number;
  gridRight: number;
  gridTop: number;
  gridMode: GridMode;
  interval: TimeInterval;
  lineSmooth: number;
  metricColors: Record<string, string>;
  metricChartTypes: Record<string, DynamicBuilderChartType>;
  metricDataLabelFontSizes: Record<string, number>;
  metricLineSmooth: Record<string, number>;
  metricOpacity: Record<string, number>;
  metricSecondaryAxis: Record<string, boolean>;
  metricSeriesWidth: Record<string, number>;
  metricShowDataLabels: Record<string, boolean>;
  metrics: string[];
  opacity: number;
  primaryAxisLabel: string;
  primaryAxisMax: string;
  primaryAxisMin: string;
  secondaryAxisLabel: string;
  secondaryAxisMax: string;
  secondaryAxisMin: string;
  seriesColors: Record<string, string>;
  seriesWidth: number;
  showDataLabels: boolean;
  splitBy: string;
  xAxisFilterActive: boolean;
  xAxisLabel: string;
  xAxisRangeFrom: string;
  xAxisRangeTo: string;
  xAxisValues: string[];
  xSort: DynamicBuilderXAxisSort;
  xAxis: string;
};

type ActivePanel = 'settings' | 'customization';

const chartTypeOptions: {
  key: DynamicBuilderChartType;
  label: string;
  shortLabel: string;
}[] = [
  { key: DynamicBuilderChartType.Line, label: t('Линия'), shortLabel: 'L' },
  { key: DynamicBuilderChartType.Bar, label: t('Столбцы'), shortLabel: 'B' },
  { key: DynamicBuilderChartType.Area, label: t('Область'), shortLabel: 'A' },
  { key: DynamicBuilderChartType.Scatter, label: t('Точки'), shortLabel: 'S' },
  { key: DynamicBuilderChartType.BoxPlot, label: t('Box'), shortLabel: 'Box' },
];

const intervalOptions: { key: TimeInterval; label: string }[] = [
  { key: DynamicBuilderTimeInterval.Day, label: t('День') },
  { key: DynamicBuilderTimeInterval.Week, label: t('Неделя') },
  { key: DynamicBuilderTimeInterval.Month, label: t('Месяц') },
  { key: DynamicBuilderTimeInterval.Quarter, label: t('Квартал') },
  { key: DynamicBuilderTimeInterval.Year, label: t('Год') },
];

const xSortOptions: { key: DynamicBuilderXAxisSort; label: string }[] = [
  { key: DynamicBuilderXAxisSort.Asc, label: '↑' },
  { key: DynamicBuilderXAxisSort.Desc, label: '↓' },
];

type GridMode = 'none' | 'horizontal' | 'vertical' | 'both';

const gridModeOptions: { key: GridMode; label: string }[] = [
  { key: 'none', label: t('Без сетки') },
  { key: 'horizontal', label: t('Горизонтальная') },
  { key: 'vertical', label: t('Вертикальная') },
  { key: 'both', label: t('Обе') },
];

const isXAxisSort = (value: unknown): value is DynamicBuilderXAxisSort =>
  Object.values(DynamicBuilderXAxisSort).includes(
    value as DynamicBuilderXAxisSort,
  );

const isChartType = (value: unknown): value is DynamicBuilderChartType =>
  Object.values(DynamicBuilderChartType).includes(
    value as DynamicBuilderChartType,
  );

const sanitizeMetricChartTypes = (value: unknown) => {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, DynamicBuilderChartType] =>
        isChartType(entry[1]),
    ),
  );
};

const sanitizeMetricSecondaryAxis = (value: unknown) => {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, boolean] => entry[1] === true,
    ),
  );
};

const sanitizeMetricNumberMap = ({
  max,
  min,
  value,
}: {
  max: number;
  min: number;
  value: unknown;
}) => {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value)
      .map(([metric, rawValue]) => [metric, Number(rawValue)] as const)
      .filter((entry): entry is [string, number] => Number.isFinite(entry[1]))
      .map(([metric, numberValue]) => [
        metric,
        Math.max(min, Math.min(max, numberValue)),
      ]),
  );
};

const sanitizeMetricBooleanMap = (value: unknown) => {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
    ),
  );
};

const sanitizeBreakdownValues = (value: unknown) => {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(
    new Set(value.filter((item): item is string => typeof item === 'string')),
  );
};

const sanitizeGridMode = (value: unknown): GridMode => {
  if (
    value === 'none' ||
    value === 'horizontal' ||
    value === 'vertical' ||
    value === 'both'
  ) {
    return value;
  }
  return 'none';
};

const sanitizeTextValue = (value: unknown) =>
  typeof value === 'string' ? value : '';

const sanitizeAxisLimit = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  return trimmed === '' || Number.isFinite(Number(trimmed)) ? trimmed : '';
};

const parseAxisLimit = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const getAxisRangeConfig = (minValue: string, maxValue: string) => {
  const min = parseAxisLimit(minValue);
  const max = parseAxisLimit(maxValue);
  if (min !== undefined && max !== undefined && min >= max) {
    return {};
  }
  return {
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
  };
};

const getRangeStyle = (value: number, min: number, max: number) =>
  ({
    '--range-progress': `${((value - min) / (max - min)) * 100}%`,
  }) as CSSProperties;

const buildStorageKey = (
  formData: DynamicBuilderTransformedProps['formData'],
) =>
  `dynamic-builder:${
    formData.sliceId ?? formData.dashboardId ?? formData.datasource ?? 'chart'
  }`;

const readPersistedState = (key: string): Partial<RuntimeState> => {
  if (typeof window === 'undefined') {
    return {};
  }
  try {
    return JSON.parse(
      window.localStorage.getItem(key) ?? '{}',
    ) as Partial<RuntimeState>;
  } catch {
    return {};
  }
};

const persistState = (key: string, state: RuntimeState) => {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(key, JSON.stringify(state));
};

const triggerDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const DynamicEchart = ({
  echartOptions,
  height,
  onChartReady,
  width,
}: {
  echartOptions: EChartsCoreOption;
  height: number;
  onChartReady: (chart?: EChartsType) => void;
  width: number;
}) => {
  const divRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsType>();

  useEffect(() => {
    if (!divRef.current) {
      return undefined;
    }
    chartRef.current = init(divRef.current);
    onChartReady(chartRef.current);
    return () => {
      chartRef.current?.dispose();
      chartRef.current = undefined;
      onChartReady(undefined);
    };
  }, [onChartReady]);

  useEffect(() => {
    chartRef.current?.setOption(echartOptions, { notMerge: true });
  }, [echartOptions]);

  useEffect(() => {
    chartRef.current?.resize({ height, width });
  }, [height, width]);

  return <ChartCanvas ref={divRef} $height={height} $width={width} />;
};

export default function DynamicBuilderChart({
  breakdownColumns,
  data,
  formData,
  height,
  width,
  metrics,
  xAxisColumns,
  xAxisColumn,
}: DynamicBuilderTransformedProps) {
  const metricOptions = useMemo(
    () =>
      metrics.map(metric => ({
        key: getMetricLabel(metric),
        label: getMetricLabel(metric),
      })),
    [metrics],
  );
  const xAxisFieldOptions = useMemo(
    () =>
      xAxisColumns.map(column => ({
        key: getColumnLabel(column),
        label: getColumnLabel(column),
      })),
    [xAxisColumns],
  );
  const breakdownOptions = useMemo(
    () =>
      breakdownColumns.map(column => ({
        key: getColumnLabel(column),
        label: getColumnLabel(column),
      })),
    [breakdownColumns],
  );
  const storageKey = useMemo(() => buildStorageKey(formData), [formData]);
  const defaultMetric = metricOptions[0]?.key;
  const isBreakdownEnabled = formData.builderEnableBreakdown !== false;
  const isIntervalEnabled = formData.builderEnableInterval !== false;
  const showFieldHints = formData.builderShowFieldHints !== false;
  const sourceGrain = isTimeInterval(formData.builderSourceGrain)
    ? formData.builderSourceGrain
    : DynamicBuilderTimeInterval.Day;
  const allowedIntervals = useMemo(
    () =>
      getAvailableIntervals({
        allowedIntervals: formData.builderAllowedIntervals,
        sourceGrain,
      }),
    [formData.builderAllowedIntervals, sourceGrain],
  );
  const defaultInterval =
    isTimeInterval(formData.builderDefaultInterval) &&
    allowedIntervals.includes(formData.builderDefaultInterval)
      ? formData.builderDefaultInterval
      : (allowedIntervals[0] ?? sourceGrain);
  const colorMode =
    formData.builderColorMode &&
    Object.values(DynamicBuilderColorMode).includes(formData.builderColorMode)
      ? formData.builderColorMode
      : DynamicBuilderColorMode.Auto;
  const colorScale = useMemo(
    () => CategoricalColorNamespace.getScale(formData.colorScheme as string),
    [formData.colorScheme],
  );
  const persisted = useMemo(() => readPersistedState(storageKey), [storageKey]);
  const [chartType] = useState<DynamicBuilderChartType>(
    persisted.chartType ??
      formData.builderChartType ??
      DynamicBuilderChartType.Line,
  );
  const [activePanel, setActivePanel] = useState<ActivePanel>('settings');
  const [isMetricMenuOpen, setIsMetricMenuOpen] = useState(false);
  const [expandedMetric, setExpandedMetric] = useState<string>();
  const [chartInstance, setChartInstance] = useState<EChartsType>();
  const xAxisOptions = useMemo(() => {
    const options = xAxisFieldOptions.length
      ? [...xAxisFieldOptions]
      : xAxisColumn
        ? [{ key: xAxisColumn, label: t('Время: %s', xAxisColumn) }]
        : [];
    xAxisFieldOptions.forEach(option => {
      if (!options.some(item => item.key === option.key)) {
        options.push(option);
      }
    });
    return options;
  }, [xAxisColumn, xAxisFieldOptions]);
  const defaultXAxis = xAxisOptions[0]?.key ?? '';
  const initialXAxis =
    persisted.xAxis &&
    xAxisOptions.some(option => option.key === persisted.xAxis)
      ? persisted.xAxis
      : defaultXAxis;
  const [selectedXAxis, setSelectedXAxis] = useState<string>(initialXAxis);
  const persistedLegacySplitBy = (persisted as { dimension?: string })
    .dimension;
  const persistedSplitBy = persisted.splitBy ?? persistedLegacySplitBy ?? '';
  const [selectedSplitBy, setSelectedSplitBy] = useState<string>(
    isBreakdownEnabled &&
      persistedSplitBy &&
      breakdownOptions.some(option => option.key === persistedSplitBy)
      ? persistedSplitBy
      : '',
  );
  const [selectedInterval, setSelectedInterval] = useState<TimeInterval>(
    isIntervalEnabled &&
      isTimeInterval(persisted.interval) &&
      allowedIntervals.includes(persisted.interval)
      ? persisted.interval
      : defaultInterval,
  );
  const [xSort, setXSort] = useState<DynamicBuilderXAxisSort>(
    isXAxisSort(persisted.xSort)
      ? persisted.xSort
      : DynamicBuilderXAxisSort.Asc,
  );
  const [seriesWidth] = useState(persisted.seriesWidth ?? 2);
  const [opacity] = useState(persisted.opacity ?? 100);
  const [lineSmooth] = useState(persisted.lineSmooth ?? 35);
  const [showDataLabels] = useState(persisted.showDataLabels ?? false);
  const [dataLabelFontSize] = useState(persisted.dataLabelFontSize ?? 11);
  const [gridTop, setGridTop] = useState(Math.max(persisted.gridTop ?? 48, 44));
  const [gridRight, setGridRight] = useState(persisted.gridRight ?? 20);
  const [gridBottom, setGridBottom] = useState(
    Math.max(persisted.gridBottom ?? 44, 40),
  );
  const [gridLeft, setGridLeft] = useState(
    Math.max(persisted.gridLeft ?? 60, 56),
  );
  const [gridMode, setGridMode] = useState<GridMode>(
    sanitizeGridMode(persisted.gridMode),
  );
  const [xAxisLabel, setXAxisLabel] = useState(
    sanitizeTextValue(persisted.xAxisLabel),
  );
  const [primaryAxisLabel, setPrimaryAxisLabel] = useState(
    sanitizeTextValue(persisted.primaryAxisLabel),
  );
  const [secondaryAxisLabel, setSecondaryAxisLabel] = useState(
    sanitizeTextValue(persisted.secondaryAxisLabel),
  );
  const [primaryAxisMin, setPrimaryAxisMin] = useState(
    sanitizeAxisLimit(persisted.primaryAxisMin),
  );
  const [primaryAxisMax, setPrimaryAxisMax] = useState(
    sanitizeAxisLimit(persisted.primaryAxisMax),
  );
  const [secondaryAxisMin, setSecondaryAxisMin] = useState(
    sanitizeAxisLimit(persisted.secondaryAxisMin),
  );
  const [secondaryAxisMax, setSecondaryAxisMax] = useState(
    sanitizeAxisLimit(persisted.secondaryAxisMax),
  );
  const [metricColors, setMetricColors] = useState<Record<string, string>>(() =>
    sanitizeMetricColors(persisted.metricColors),
  );
  const [metricChartTypes, setMetricChartTypes] = useState<
    Record<string, DynamicBuilderChartType>
  >(() => sanitizeMetricChartTypes(persisted.metricChartTypes));
  const [metricSeriesWidth, setMetricSeriesWidth] = useState<
    Record<string, number>
  >(() =>
    sanitizeMetricNumberMap({
      max: 12,
      min: 1,
      value: persisted.metricSeriesWidth,
    }),
  );
  const [metricOpacity, setMetricOpacity] = useState<Record<string, number>>(
    () =>
      sanitizeMetricNumberMap({
        max: 100,
        min: 10,
        value: persisted.metricOpacity,
      }),
  );
  const [metricLineSmooth, setMetricLineSmooth] = useState<
    Record<string, number>
  >(() =>
    sanitizeMetricNumberMap({
      max: 100,
      min: 0,
      value: persisted.metricLineSmooth,
    }),
  );
  const [metricShowDataLabels, setMetricShowDataLabels] = useState<
    Record<string, boolean>
  >(() => sanitizeMetricBooleanMap(persisted.metricShowDataLabels));
  const [metricDataLabelFontSizes, setMetricDataLabelFontSizes] = useState<
    Record<string, number>
  >(() =>
    sanitizeMetricNumberMap({
      max: 24,
      min: 8,
      value: persisted.metricDataLabelFontSizes,
    }),
  );
  const [metricSecondaryAxis, setMetricSecondaryAxis] = useState<
    Record<string, boolean>
  >(() => sanitizeMetricSecondaryAxis(persisted.metricSecondaryAxis));
  const [dimensionColors] = useState<Record<string, string>>(() =>
    sanitizeMetricColors(persisted.dimensionColors),
  );
  const [seriesColors, setSeriesColors] = useState<Record<string, string>>(() =>
    sanitizeMetricColors(persisted.seriesColors),
  );
  const hasPersistedBreakdownSelection = Object.prototype.hasOwnProperty.call(
    persisted,
    'breakdownValues',
  );
  const [selectedBreakdownValues, setSelectedBreakdownValues] = useState<
    string[]
  >(() =>
    hasPersistedBreakdownSelection
      ? sanitizeBreakdownValues(persisted.breakdownValues)
      : [],
  );
  const [isBreakdownFilterTouched, setIsBreakdownFilterTouched] = useState(
    hasPersistedBreakdownSelection,
  );
  const [isBreakdownFilterOpen, setIsBreakdownFilterOpen] = useState(false);
  const [breakdownFilterSearch, setBreakdownFilterSearch] = useState('');
  const persistedXAxisFilterActive =
    persisted.xAxisFilterActive === true && persisted.xAxis === initialXAxis;
  const [selectedXAxisValues, setSelectedXAxisValues] = useState<string[]>(
    () =>
      persistedXAxisFilterActive
        ? sanitizeBreakdownValues(persisted.xAxisValues)
        : [],
  );
  const [isXAxisFilterTouched, setIsXAxisFilterTouched] = useState(
    persistedXAxisFilterActive,
  );
  const [isXAxisFilterOpen, setIsXAxisFilterOpen] = useState(false);
  const [xAxisFilterSearch, setXAxisFilterSearch] = useState('');
  const [xAxisRangeFrom, setXAxisRangeFrom] = useState(
    sanitizeTextValue(persisted.xAxisRangeFrom),
  );
  const [xAxisRangeTo, setXAxisRangeTo] = useState(
    sanitizeTextValue(persisted.xAxisRangeTo),
  );
  const previousXAxisFilterFieldRef = useRef(
    persistedXAxisFilterActive ? initialXAxis : '',
  );
  const [xAxisValueOptionsCache, setXAxisValueOptionsCache] = useState<
    Record<string, string[]>
  >({});
  const [chartMenu, setChartMenu] = useState<
    | { kind: 'series'; seriesName: string; x: number; y: number }
    | { kind: 'background'; x: number; y: number }
    | null
  >(null);
  const chartMenuRef = useRef<HTMLDivElement>(null);
  const [chartMenuSize, setChartMenuSize] = useState({
    width: 260,
    height: 320,
  });
  const seriesHitRef = useRef<
    { name: string; data: (number | null)[]; yAxisIndex: number }[]
  >([]);
  const chartInstanceRef = useRef<EChartsType>();
  const [runtimeData, setRuntimeData] = useState<DynamicBuilderDataRecord[]>(
    () => data as DynamicBuilderDataRecord[],
  );
  const [isRuntimeLoading, setIsRuntimeLoading] = useState(false);
  const runtimeRequestId = useRef(0);
  const [breakdownValueOptionsCache, setBreakdownValueOptionsCache] = useState<
    Record<string, string[]>
  >({});
  const [selectedMetrics, setSelectedMetrics] = useState<string[]>(() => {
    const persistedMetrics = persisted.metrics?.filter(metric =>
      metricOptions.some(option => option.key === metric),
    );
    if (persistedMetrics?.length) {
      return persistedMetrics;
    }
    return defaultMetric ? [defaultMetric] : [];
  });

  useEffect(() => {
    setRuntimeData(data as DynamicBuilderDataRecord[]);
  }, [data]);

  useEffect(() => {
    const allowedMetrics = new Set(metricOptions.map(option => option.key));
    setSelectedMetrics(current => {
      const next = current.filter(metric => allowedMetrics.has(metric));
      if (next.length > 0 || !defaultMetric) {
        return next;
      }
      return [defaultMetric];
    });
    setMetricChartTypes(current =>
      Object.fromEntries(
        Object.entries(current).filter(([metric]) =>
          allowedMetrics.has(metric),
        ),
      ),
    );
    setMetricSeriesWidth(current =>
      Object.fromEntries(
        Object.entries(current).filter(([metric]) =>
          allowedMetrics.has(metric),
        ),
      ),
    );
    setMetricOpacity(current =>
      Object.fromEntries(
        Object.entries(current).filter(([metric]) =>
          allowedMetrics.has(metric),
        ),
      ),
    );
    setMetricLineSmooth(current =>
      Object.fromEntries(
        Object.entries(current).filter(([metric]) =>
          allowedMetrics.has(metric),
        ),
      ),
    );
    setMetricShowDataLabels(current =>
      Object.fromEntries(
        Object.entries(current).filter(([metric]) =>
          allowedMetrics.has(metric),
        ),
      ),
    );
    setMetricDataLabelFontSizes(current =>
      Object.fromEntries(
        Object.entries(current).filter(([metric]) =>
          allowedMetrics.has(metric),
        ),
      ),
    );
    setMetricSecondaryAxis(current =>
      Object.fromEntries(
        Object.entries(current).filter(([metric]) =>
          allowedMetrics.has(metric),
        ),
      ),
    );
    setExpandedMetric(current =>
      current && allowedMetrics.has(current) ? current : undefined,
    );
  }, [defaultMetric, metricOptions]);

  useEffect(() => {
    if (expandedMetric && !selectedMetrics.includes(expandedMetric)) {
      setExpandedMetric(undefined);
    }
  }, [expandedMetric, selectedMetrics]);

  useEffect(() => {
    if (!selectedXAxis && defaultXAxis) {
      setSelectedXAxis(defaultXAxis);
      return;
    }
    if (
      selectedXAxis &&
      !xAxisOptions.some(option => option.key === selectedXAxis)
    ) {
      setSelectedXAxis(defaultXAxis);
    }
  }, [defaultXAxis, selectedXAxis, xAxisOptions]);

  useEffect(() => {
    if (!isBreakdownEnabled) {
      setSelectedSplitBy('');
      setSelectedBreakdownValues([]);
      setIsBreakdownFilterTouched(false);
      setIsBreakdownFilterOpen(false);
      return;
    }
    if (selectedSplitBy === selectedXAxis) {
      setSelectedSplitBy('');
      setSelectedBreakdownValues([]);
      setIsBreakdownFilterTouched(false);
      setIsBreakdownFilterOpen(false);
      return;
    }
    if (
      selectedSplitBy &&
      !breakdownOptions.some(option => option.key === selectedSplitBy)
    ) {
      setSelectedSplitBy('');
      setSelectedBreakdownValues([]);
      setIsBreakdownFilterTouched(false);
      setIsBreakdownFilterOpen(false);
    }
  }, [breakdownOptions, isBreakdownEnabled, selectedSplitBy, selectedXAxis]);

  const breakdownValueOptions = useMemo(() => {
    if (!isBreakdownEnabled || !selectedSplitBy) {
      return [];
    }
    return (
      breakdownValueOptionsCache[selectedSplitBy] ??
      Array.from(
        new Set(runtimeData.map(row => valueToLabel(row[selectedSplitBy]))),
      )
    );
  }, [
    breakdownValueOptionsCache,
    isBreakdownEnabled,
    runtimeData,
    selectedSplitBy,
  ]);

  useEffect(() => {
    if (!isBreakdownEnabled || !selectedSplitBy || isBreakdownFilterTouched) {
      return;
    }
    const nextOptions = Array.from(
      new Set(runtimeData.map(row => valueToLabel(row[selectedSplitBy]))),
    );
    setBreakdownValueOptionsCache(current =>
      current[selectedSplitBy]?.join('\u0000') === nextOptions.join('\u0000')
        ? current
        : { ...current, [selectedSplitBy]: nextOptions },
    );
  }, [
    isBreakdownEnabled,
    isBreakdownFilterTouched,
    runtimeData,
    selectedSplitBy,
  ]);
  const filteredBreakdownValueOptions = useMemo(() => {
    const normalizedSearch = breakdownFilterSearch.trim().toLowerCase();
    if (!normalizedSearch) {
      return breakdownValueOptions;
    }
    return breakdownValueOptions.filter(value =>
      value.toLowerCase().includes(normalizedSearch),
    );
  }, [breakdownFilterSearch, breakdownValueOptions]);

  const previousSplitByRef = useRef('');
  const hasInitializedBreakdownSelectionRef = useRef(false);
  const hasBreakdownFilterInteractionRef = useRef(false);

  useEffect(() => {
    if (!isBreakdownEnabled || !selectedSplitBy) {
      previousSplitByRef.current = selectedSplitBy;
      hasInitializedBreakdownSelectionRef.current = false;
      hasBreakdownFilterInteractionRef.current = false;
      setIsBreakdownFilterTouched(false);
      setBreakdownFilterSearch('');
      return;
    }
    if (!hasInitializedBreakdownSelectionRef.current) {
      if (!hasPersistedBreakdownSelection) {
        setSelectedBreakdownValues(breakdownValueOptions);
      } else {
        const allowed = new Set(breakdownValueOptions);
        setSelectedBreakdownValues(current =>
          current.filter(value => allowed.has(value)),
        );
      }
      hasInitializedBreakdownSelectionRef.current = true;
      previousSplitByRef.current = selectedSplitBy;
      return;
    }
    if (previousSplitByRef.current !== selectedSplitBy) {
      setSelectedBreakdownValues(breakdownValueOptions);
      setIsBreakdownFilterOpen(false);
      hasBreakdownFilterInteractionRef.current = false;
      setIsBreakdownFilterTouched(false);
      setBreakdownFilterSearch('');
      previousSplitByRef.current = selectedSplitBy;
      return;
    }
    if (
      !hasPersistedBreakdownSelection &&
      selectedBreakdownValues.length === 0 &&
      !hasBreakdownFilterInteractionRef.current
    ) {
      setSelectedBreakdownValues(breakdownValueOptions);
      return;
    }
    const allowed = new Set(breakdownValueOptions);
    setSelectedBreakdownValues(current =>
      current.length > 0
        ? current.filter(value => allowed.has(value))
        : current,
    );
  }, [
    breakdownValueOptions,
    hasPersistedBreakdownSelection,
    isBreakdownEnabled,
    selectedBreakdownValues.length,
    selectedSplitBy,
  ]);

  useEffect(() => {
    if (!isIntervalEnabled) {
      setSelectedInterval(defaultInterval);
      return;
    }
    if (!allowedIntervals.includes(selectedInterval)) {
      setSelectedInterval(defaultInterval);
    }
  }, [allowedIntervals, defaultInterval, isIntervalEnabled, selectedInterval]);

  const isSelectedAxisTimeForFilter = Boolean(
    xAxisColumn && selectedXAxis === xAxisColumn,
  );
  const isXAxisFilterAvailable = Boolean(
    selectedXAxis && !isSelectedAxisTimeForFilter,
  );

  // The option universe is read cache-first so an active filter keeps showing
  // every value (even those the filter currently excludes from the data). Live
  // rows are only consulted when no cache entry exists yet, and only when they
  // actually contain the selected column — while a query is in flight
  // `runtimeData` is empty or still holds the previous field's rows, which would
  // otherwise yield an empty set or "Пусто" placeholders and collapse the
  // selection.
  const runtimeDataHasXAxisColumn =
    runtimeData.length > 0 &&
    Object.prototype.hasOwnProperty.call(runtimeData[0], selectedXAxis);
  const xAxisValueOptions = useMemo(() => {
    if (!isXAxisFilterAvailable) {
      return EMPTY_STRING_ARRAY;
    }
    const cached = xAxisValueOptionsCache[selectedXAxis];
    if (cached) {
      return cached;
    }
    if (runtimeDataHasXAxisColumn) {
      return Array.from(
        new Set(runtimeData.map(row => valueToLabel(row[selectedXAxis]))),
      );
    }
    return EMPTY_STRING_ARRAY;
  }, [
    isXAxisFilterAvailable,
    runtimeData,
    runtimeDataHasXAxisColumn,
    selectedXAxis,
    xAxisValueOptionsCache,
  ]);

  // Refresh the cached option universe only from an unfiltered response. Once
  // the user narrows the filter the cache is frozen so the excluded values stay
  // available to re-select.
  useEffect(() => {
    if (
      !isXAxisFilterAvailable ||
      isXAxisFilterTouched ||
      !runtimeDataHasXAxisColumn
    ) {
      return;
    }
    const nextOptions = Array.from(
      new Set(runtimeData.map(row => valueToLabel(row[selectedXAxis]))),
    );
    setXAxisValueOptionsCache(current =>
      current[selectedXAxis]?.join(' ') === nextOptions.join(' ')
        ? current
        : { ...current, [selectedXAxis]: nextOptions },
    );
  }, [
    isXAxisFilterAvailable,
    isXAxisFilterTouched,
    runtimeDataHasXAxisColumn,
    runtimeData,
    selectedXAxis,
  ]);

  const rangeFilteredXAxisOptions = useMemo(
    () =>
      filterXAxisOptionsByRange(
        xAxisValueOptions,
        xAxisRangeFrom,
        xAxisRangeTo,
      ),
    [xAxisRangeFrom, xAxisRangeTo, xAxisValueOptions],
  );
  const filteredXAxisValueOptions = useMemo(() => {
    const normalizedSearch = xAxisFilterSearch.trim().toLowerCase();
    if (!normalizedSearch) {
      return rangeFilteredXAxisOptions;
    }
    return rangeFilteredXAxisOptions.filter(value =>
      value.toLowerCase().includes(normalizedSearch),
    );
  }, [rangeFilteredXAxisOptions, xAxisFilterSearch]);

  const applyXAxisRange = useCallback(
    (from: string, to: string) => {
      setXAxisRangeFrom(from);
      setXAxisRangeTo(to);
      if (!from.trim() && !to.trim()) {
        return;
      }
      setIsXAxisFilterTouched(true);
      setSelectedXAxisValues(
        filterXAxisOptionsByRange(xAxisValueOptions, from, to),
      );
    },
    [xAxisValueOptions],
  );

  // Keep the X-axis value filter coherent with the available options. Until the
  // user explicitly narrows the filter (`isXAxisFilterTouched`) the selection
  // mirrors every available value, so a freshly picked axis always renders.
  useEffect(() => {
    if (!isXAxisFilterAvailable) {
      previousXAxisFilterFieldRef.current = selectedXAxis;
      setIsXAxisFilterTouched(false);
      setIsXAxisFilterOpen(false);
      setXAxisFilterSearch('');
      setXAxisRangeFrom('');
      setXAxisRangeTo('');
      return;
    }
    let touched = isXAxisFilterTouched;
    if (previousXAxisFilterFieldRef.current !== selectedXAxis) {
      previousXAxisFilterFieldRef.current = selectedXAxis;
      touched = false;
      setIsXAxisFilterTouched(false);
      setIsXAxisFilterOpen(false);
      setXAxisFilterSearch('');
      setXAxisRangeFrom('');
      setXAxisRangeTo('');
    }
    if (!touched) {
      setSelectedXAxisValues(current =>
        isSameValueSet(current, xAxisValueOptions)
          ? current
          : xAxisValueOptions,
      );
      return;
    }
    // Options are unknown while a query is in flight; keep the user's narrowed
    // selection intact instead of clearing it against an empty option set.
    if (xAxisValueOptions.length === 0) {
      return;
    }
    const allowed = new Set(xAxisValueOptions);
    setSelectedXAxisValues(current => {
      const next = current.filter(value => allowed.has(value));
      return next.length === current.length ? current : next;
    });
  }, [
    isXAxisFilterAvailable,
    isXAxisFilterTouched,
    selectedXAxis,
    xAxisValueOptions,
  ]);

  // A filter only constrains the query when the user touched it AND the
  // selection is an actual subset. Selecting every value is equivalent to no
  // filter, so the runtime SQL stays free of redundant `IN (...)` clauses.
  const isXAxisFilterConstrained =
    isXAxisFilterAvailable &&
    isXAxisFilterTouched &&
    !isSameValueSet(selectedXAxisValues, xAxisValueOptions);
  const isBreakdownFilterConstrained =
    isBreakdownEnabled &&
    Boolean(selectedSplitBy) &&
    isBreakdownFilterTouched &&
    !isSameValueSet(selectedBreakdownValues, breakdownValueOptions);
  const xAxisFilterValuesForQuery = useMemo(
    () => (isXAxisFilterConstrained ? selectedXAxisValues : EMPTY_STRING_ARRAY),
    [isXAxisFilterConstrained, selectedXAxisValues],
  );
  const breakdownFilterValuesForQuery = useMemo(
    () =>
      isBreakdownFilterConstrained
        ? selectedBreakdownValues
        : EMPTY_STRING_ARRAY,
    [isBreakdownFilterConstrained, selectedBreakdownValues],
  );

  useEffect(() => {
    const persistedState: RuntimeState = {
      chartType,
      dataLabelFontSize,
      dimensionColors,
      breakdownFilterActive: isBreakdownFilterConstrained,
      breakdownValues: selectedBreakdownValues,
      gridBottom,
      gridLeft,
      gridRight,
      gridTop,
      gridMode,
      interval: selectedInterval,
      lineSmooth,
      metricColors,
      metricChartTypes,
      metricDataLabelFontSizes,
      metricLineSmooth,
      metricOpacity,
      metricSecondaryAxis,
      metricSeriesWidth,
      metricShowDataLabels,
      metrics: selectedMetrics,
      opacity,
      primaryAxisLabel,
      primaryAxisMax,
      primaryAxisMin,
      secondaryAxisLabel,
      secondaryAxisMax,
      secondaryAxisMin,
      seriesColors,
      seriesWidth,
      showDataLabels,
      splitBy: selectedSplitBy,
      xAxisFilterActive: isXAxisFilterConstrained,
      xAxisLabel,
      xAxisRangeFrom,
      xAxisRangeTo,
      xAxisValues: selectedXAxisValues,
      xSort,
      xAxis: selectedXAxis,
    };
    persistState(storageKey, persistedState);
  }, [
    chartType,
    dataLabelFontSize,
    selectedBreakdownValues,
    dimensionColors,
    gridBottom,
    gridLeft,
    gridRight,
    gridTop,
    gridMode,
    lineSmooth,
    metricColors,
    metricChartTypes,
    metricDataLabelFontSizes,
    metricLineSmooth,
    metricOpacity,
    metricSecondaryAxis,
    metricSeriesWidth,
    metricShowDataLabels,
    isBreakdownFilterConstrained,
    opacity,
    primaryAxisLabel,
    primaryAxisMax,
    primaryAxisMin,
    secondaryAxisLabel,
    secondaryAxisMax,
    secondaryAxisMin,
    seriesColors,
    selectedInterval,
    selectedMetrics,
    selectedSplitBy,
    selectedXAxisValues,
    showDataLabels,
    seriesWidth,
    isXAxisFilterConstrained,
    xAxisLabel,
    xAxisRangeFrom,
    xAxisRangeTo,
    xSort,
    selectedXAxis,
    storageKey,
  ]);

  const isSelectedAxisTime = Boolean(
    xAxisColumn && selectedXAxis === xAxisColumn,
  );
  const splitBy = isBreakdownEnabled ? selectedSplitBy : '';

  useEffect(() => {
    if (!selectedMetrics.length) {
      runtimeRequestId.current += 1;
      setIsRuntimeLoading(false);
      setRuntimeData([]);
      return undefined;
    }

    runtimeRequestId.current += 1;
    const requestId = runtimeRequestId.current;
    setIsRuntimeLoading(true);
    setRuntimeData([]);
    const queryContext = buildDynamicBuilderQueryContext(formData, {
      breakdownFilterActive: isBreakdownFilterConstrained,
      breakdownFilterValues: breakdownFilterValuesForQuery,
      metrics: selectedMetrics,
      splitBy,
      xAxis: selectedXAxis,
      xAxisFilterActive: isXAxisFilterConstrained,
      xAxisFilterValues: xAxisFilterValuesForQuery,
      xSort,
    });

    SupersetClient.post({
      endpoint: '/api/v1/chart/data',
      jsonPayload: queryContext,
      parseMethod: 'json-bigint',
    })
      .then(response => {
        if (requestId !== runtimeRequestId.current) {
          return;
        }
        const responseData = Array.isArray(response.json)
          ? response.json
          : [response.json];
        const result = responseData[0]?.result ?? responseData;
        setRuntimeData((result[0]?.data ?? []) as DynamicBuilderDataRecord[]);
        setIsRuntimeLoading(false);
      })
      .catch(() => {
        if (requestId === runtimeRequestId.current) {
          setRuntimeData([]);
          setIsRuntimeLoading(false);
        }
      });

    return () => {
      runtimeRequestId.current += 1;
    };
  }, [
    formData,
    breakdownFilterValuesForQuery,
    isBreakdownFilterConstrained,
    isXAxisFilterConstrained,
    selectedMetrics,
    selectedXAxis,
    splitBy,
    xAxisFilterValuesForQuery,
    xSort,
  ]);

  const filteredData = useMemo(() => {
    const xFiltered = filterRowsBySelectedXAxisValues(
      runtimeData,
      selectedXAxis,
      selectedXAxisValues,
      isXAxisFilterConstrained,
    );
    return filterRowsBySelectedBreakdownValues(
      xFiltered,
      splitBy,
      selectedBreakdownValues,
      isBreakdownFilterConstrained,
    );
  }, [
    isBreakdownFilterConstrained,
    isXAxisFilterConstrained,
    runtimeData,
    selectedBreakdownValues,
    selectedXAxis,
    selectedXAxisValues,
    splitBy,
  ]);
  const hasData = filteredData.length > 0;
  const pivotChartData = useMemo(
    () =>
      buildPivotChartData({
        chartType,
        colorMode,
        data: filteredData,
        interval: selectedInterval,
        isTimeAxis: isSelectedAxisTime,
        metrics: selectedMetrics,
        sort: xSort,
        splitBy,
        xAxis: selectedXAxis,
      }),
    [
      chartType,
      colorMode,
      filteredData,
      isSelectedAxisTime,
      selectedInterval,
      selectedMetrics,
      selectedXAxis,
      splitBy,
      xSort,
    ],
  );
  const seriesColorMap = useMemo(() => {
    const next = new Map<string, string>();
    pivotChartData.series.forEach(series => {
      const color =
        seriesColors[series.name] ??
        (series.breakdownValue
          ? dimensionColors[series.breakdownValue]
          : undefined) ??
        metricColors[series.metric] ??
        colorScale(series.colorKey);
      next.set(series.name, color);
    });
    return next;
  }, [
    colorScale,
    dimensionColors,
    metricColors,
    pivotChartData.series,
    seriesColors,
  ]);
  const hasSecondaryAxis = useMemo(
    () =>
      pivotChartData.series.some(series => metricSecondaryAxis[series.metric]),
    [metricSecondaryAxis, pivotChartData.series],
  );
  const getMetricSeriesWidth = useCallback(
    (metric: string) => metricSeriesWidth[metric] ?? seriesWidth,
    [metricSeriesWidth, seriesWidth],
  );
  const getMetricOpacity = useCallback(
    (metric: string) => metricOpacity[metric] ?? opacity,
    [metricOpacity, opacity],
  );
  const getMetricLineSmooth = useCallback(
    (metric: string) => metricLineSmooth[metric] ?? lineSmooth,
    [lineSmooth, metricLineSmooth],
  );
  const getMetricShowDataLabels = useCallback(
    (metric: string) => metricShowDataLabels[metric] ?? showDataLabels,
    [metricShowDataLabels, showDataLabels],
  );
  const getMetricDataLabelFontSize = useCallback(
    (metric: string) => metricDataLabelFontSizes[metric] ?? dataLabelFontSize,
    [dataLabelFontSize, metricDataLabelFontSizes],
  );

  const echartOptions = useMemo<EChartsCoreOption>(() => {
    const primaryAxisRange = getAxisRangeConfig(primaryAxisMin, primaryAxisMax);
    const secondaryAxisRange = getAxisRangeConfig(
      secondaryAxisMin,
      secondaryAxisMax,
    );
    const showHorizontalGrid = gridMode === 'horizontal' || gridMode === 'both';
    const showVerticalGrid = gridMode === 'vertical' || gridMode === 'both';
    const xAxisName = xAxisLabel.trim();
    const primaryAxisName = primaryAxisLabel.trim();
    const secondaryAxisName = secondaryAxisLabel.trim();

    return {
      grid: {
        top: Math.max(gridTop, 44),
        right: hasSecondaryAxis
          ? Math.max(gridRight, secondaryAxisName ? 88 : 64)
          : gridRight,
        bottom: Math.max(gridBottom, xAxisName ? 60 : 40),
        left: Math.max(gridLeft, primaryAxisName ? 78 : 56),
        containLabel: true,
      },
      legend: { type: 'scroll', top: 4, right: 8, left: 8 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: pivotChartData.categories,
        name: xAxisName || undefined,
        nameLocation: 'middle',
        nameGap: 32,
        splitLine: { show: showVerticalGrid },
      },
      yAxis: hasSecondaryAxis
        ? [
            {
              type: 'value',
              name: primaryAxisName || undefined,
              nameLocation: 'middle',
              nameGap: 58,
              nameRotate: 90,
              splitLine: { show: showHorizontalGrid },
              ...primaryAxisRange,
            },
            {
              type: 'value',
              name: secondaryAxisName || undefined,
              position: 'right',
              nameLocation: 'middle',
              nameGap: 58,
              nameRotate: 90,
              splitLine: { show: false },
              ...secondaryAxisRange,
            },
          ]
        : {
            type: 'value',
            name: primaryAxisName || undefined,
            nameLocation: 'middle',
            nameGap: 58,
            nameRotate: 90,
            splitLine: { show: showHorizontalGrid },
            ...primaryAxisRange,
          },
      series: pivotChartData.series.map(series => {
        const color =
          seriesColorMap.get(series.name) ?? colorScale(series.name);
        const normalizedOpacity =
          Math.max(0, Math.min(100, getMetricOpacity(series.metric))) / 100;
        const normalizedWidth = Math.max(
          1,
          Math.min(24, getMetricSeriesWidth(series.metric)),
        );
        const normalizedDataLabelFontSize = Math.max(
          8,
          Math.min(24, getMetricDataLabelFontSize(series.metric)),
        );
        const normalizedSmooth =
          Math.max(0, Math.min(100, getMetricLineSmooth(series.metric))) / 100;
        const effectiveChartType = metricChartTypes[series.metric] ?? chartType;
        const effectiveSeriesType =
          effectiveChartType === DynamicBuilderChartType.Bar
            ? 'bar'
            : effectiveChartType === DynamicBuilderChartType.Scatter
              ? 'scatter'
              : effectiveChartType === DynamicBuilderChartType.BoxPlot
                ? 'boxplot'
                : 'line';
        const useArea = effectiveChartType === DynamicBuilderChartType.Area;

        return {
          name: series.name,
          type: effectiveSeriesType,
          yAxisIndex: metricSecondaryAxis[series.metric] ? 1 : 0,
          areaStyle: useArea
            ? { color, opacity: normalizedOpacity }
            : undefined,
          barWidth:
            effectiveSeriesType === 'bar'
              ? `${normalizedWidth * 4}%`
              : undefined,
          emphasis: { focus: 'series' },
          itemStyle: {
            borderRadius:
              effectiveSeriesType === 'bar'
                ? Math.round(normalizedSmooth * 12)
                : 0,
            color,
            opacity: normalizedOpacity,
          },
          lineStyle: {
            color,
            opacity: normalizedOpacity,
            width: normalizedWidth,
          },
          label: {
            show: getMetricShowDataLabels(series.metric),
            position: 'top',
            fontSize: normalizedDataLabelFontSize,
          },
          smooth:
            effectiveSeriesType === 'line' || useArea
              ? normalizedSmooth
              : undefined,
          symbolSize:
            effectiveSeriesType === 'scatter' ? normalizedWidth * 3 : undefined,
          data:
            effectiveSeriesType === 'boxplot'
              ? series.data.map(value => {
                  const numberValue = value ?? 0;
                  return [
                    numberValue,
                    numberValue,
                    numberValue,
                    numberValue,
                    numberValue,
                  ];
                })
              : series.data,
        };
      }),
    };
  }, [
    gridBottom,
    getMetricDataLabelFontSize,
    getMetricLineSmooth,
    getMetricOpacity,
    getMetricSeriesWidth,
    getMetricShowDataLabels,
    gridLeft,
    gridRight,
    gridTop,
    gridMode,
    hasSecondaryAxis,
    metricChartTypes,
    metricSecondaryAxis,
    pivotChartData,
    primaryAxisLabel,
    primaryAxisMax,
    primaryAxisMin,
    secondaryAxisLabel,
    secondaryAxisMax,
    secondaryAxisMin,
    seriesColorMap,
    chartType,
    colorScale,
    xAxisLabel,
  ]);

  useEffect(() => {
    if (!chartInstance) {
      return undefined;
    }
    chartInstanceRef.current = chartInstance;
    const seriesHandledRef = { current: 0 };
    const handleSeries = (params: ECElementEvent) => {
      seriesHandledRef.current = Date.now();
      const elementEvent = params.event;
      const native = elementEvent?.event as
        | (Event & {
            preventDefault?: () => void;
            stopPropagation?: () => void;
          })
        | undefined;
      native?.preventDefault?.();
      native?.stopPropagation?.();
      setChartMenu({
        kind: 'series',
        seriesName: String(params.seriesName ?? ''),
        x: elementEvent?.offsetX ?? 0,
        y: elementEvent?.offsetY ?? 0,
      });
    };
    const handleBackground = (event: {
      target?: unknown;
      offsetX?: number;
      offsetY?: number;
      event?: Event & {
        preventDefault?: () => void;
        stopPropagation?: () => void;
      };
    }) => {
      event.event?.preventDefault?.();
      event.event?.stopPropagation?.();
      if (Date.now() - seriesHandledRef.current < 80) {
        return;
      }
      const offsetX = event.offsetX ?? 0;
      const offsetY = event.offsetY ?? 0;
      const instance = chartInstanceRef.current;
      const seriesList = seriesHitRef.current;
      let snappedSeries: string | undefined;
      if (
        instance &&
        !instance.isDisposed?.() &&
        seriesList.length &&
        instance.containPixel?.('grid', [offsetX, offsetY])
      ) {
        try {
          const xValueRaw = instance.convertFromPixel(
            { xAxisIndex: 0 },
            offsetX,
          );
          const xIndex =
            typeof xValueRaw === 'number' ? Math.round(xValueRaw) : Number.NaN;
          if (Number.isFinite(xIndex)) {
            snappedSeries = findNearestSeriesByDataIndex({
              dataIndex: xIndex,
              maxDistance: 40,
              pointer: [offsetX, offsetY],
              series: seriesList,
              toPixel: (seriesIndex, idx, value) => {
                const sample = seriesList[seriesIndex];
                const pixel = instance.convertToPixel(
                  { xAxisIndex: 0, yAxisIndex: sample.yAxisIndex },
                  [idx, value],
                );
                return Array.isArray(pixel)
                  ? ([pixel[0], pixel[1]] as [number, number])
                  : undefined;
              },
            });
          }
        } catch {
          snappedSeries = undefined;
        }
      }
      if (snappedSeries) {
        setChartMenu({
          kind: 'series',
          seriesName: snappedSeries,
          x: offsetX,
          y: offsetY,
        });
        return;
      }
      setChartMenu({
        kind: 'background',
        x: offsetX,
        y: offsetY,
      });
    };
    if (chartInstance.isDisposed?.()) {
      return undefined;
    }
    chartInstance.on('contextmenu', 'series', handleSeries);
    const zr = chartInstance.getZr();
    zr?.on('contextmenu', handleBackground);
    return () => {
      if (chartInstance.isDisposed?.()) {
        return;
      }
      chartInstance.off('contextmenu', handleSeries);
      zr?.off('contextmenu', handleBackground);
    };
  }, [chartInstance]);

  useEffect(() => {
    seriesHitRef.current = pivotChartData.series.map(series => ({
      data: series.data,
      name: series.name,
      yAxisIndex: metricSecondaryAxis[series.metric] ? 1 : 0,
    }));
  }, [metricSecondaryAxis, pivotChartData.series]);

  useLayoutEffect(() => {
    if (!chartMenu || !chartMenuRef.current) {
      return;
    }
    const { offsetWidth, offsetHeight } = chartMenuRef.current;
    setChartMenuSize(current =>
      current.width === offsetWidth && current.height === offsetHeight
        ? current
        : { width: offsetWidth, height: offsetHeight },
    );
  }, [chartMenu]);

  useEffect(() => {
    if (!chartMenu) {
      return undefined;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setChartMenu(null);
      }
    };
    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('[data-chart-menu="true"]')) {
        return;
      }
      setChartMenu(null);
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleClick, true);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleClick, true);
    };
  }, [chartMenu]);

  const toggleMetric = (metric: string) => {
    setSelectedMetrics(current => {
      if (current.includes(metric)) {
        return current.length === 1
          ? current
          : current.filter(item => item !== metric);
      }
      return [...current, metric];
    });
  };

  const setMetricColor = (metric: string, color: string) => {
    if (!isHexColor(color)) {
      return;
    }
    setMetricColors(current => ({ ...current, [metric]: color }));
  };

  const resetMetricColor = (metric: string) => {
    setMetricColors(current => {
      const next = { ...current };
      delete next[metric];
      return next;
    });
  };

  const setMetricNumberOverride = (
    metric: string,
    value: number,
    setter: Dispatch<SetStateAction<Record<string, number>>>,
  ) => {
    setter(current => ({ ...current, [metric]: value }));
  };

  const resetMetricNumberOverride = (
    metric: string,
    setter: Dispatch<SetStateAction<Record<string, number>>>,
  ) => {
    setter(current => {
      const next = { ...current };
      delete next[metric];
      return next;
    });
  };

  const setMetricDataLabels = (metric: string, nextValue: boolean) => {
    setMetricShowDataLabels(current => ({
      ...current,
      [metric]: nextValue,
    }));
  };

  const resetMetricDataLabels = (metric: string) => {
    setMetricShowDataLabels(current => {
      const next = { ...current };
      delete next[metric];
      return next;
    });
    setMetricDataLabelFontSizes(current => {
      const next = { ...current };
      delete next[metric];
      return next;
    });
  };

  const setMetricChartType = (
    metric: string,
    nextChartType: DynamicBuilderChartType,
  ) => {
    setMetricChartTypes(current => {
      if (nextChartType === chartType) {
        const next = { ...current };
        delete next[metric];
        return next;
      }
      return { ...current, [metric]: nextChartType };
    });
  };

  const toggleMetricSecondaryAxis = (metric: string) => {
    setMetricSecondaryAxis(current => {
      if (current[metric]) {
        const next = { ...current };
        delete next[metric];
        return next;
      }
      return { ...current, [metric]: true };
    });
  };

  const setSeriesColor = (seriesName: string, color: string) => {
    if (!isHexColor(color)) {
      return;
    }
    setSeriesColors(current => ({ ...current, [seriesName]: color }));
  };

  const resetSeriesColor = (seriesName: string) => {
    setSeriesColors(current => {
      const next = { ...current };
      delete next[seriesName];
      return next;
    });
  };

  const chartWidth = Math.max(160, width - PANEL_WIDTH - CANVAS_PADDING * 2);
  const chartHeight = Math.max(
    140,
    height - CHART_HEADER_HEIGHT - CANVAS_PADDING * 2,
  );
  const intervalLabel = intervalOptions.find(
    option => option.key === selectedInterval,
  )?.label;
  const sourceGrainLabel = intervalOptions.find(
    option => option.key === sourceGrain,
  )?.label;
  const xAxisFieldLabel =
    xAxisOptions.find(option => option.key === selectedXAxis)?.label ??
    t('Итого');
  const splitByLabel =
    breakdownOptions.find(option => option.key === selectedSplitBy)?.label ??
    t('Без разбиения');
  const selectedMetricSummary = selectedMetrics.length
    ? selectedMetrics.join(', ')
    : t('Нет метрик');
  const metricDropdownLabel = selectedMetrics.length
    ? selectedMetrics.length === 1
      ? selectedMetrics[0]
      : t('%s выбрано', selectedMetrics.length)
    : t('Нет метрик');
  const exportExcel = useCallback(async () => {
    if (!pivotChartData.categories.length || !pivotChartData.series.length) {
      return;
    }
    const response = (await SupersetClient.post({
      endpoint: '/api/v1/chart/dynamic_builder/excel/',
      jsonPayload: {
        categories: pivotChartData.categories,
        rawData: filteredData,
        series: pivotChartData.series.map(series => ({
          chartType: metricChartTypes[series.metric] ?? chartType,
          color: seriesColorMap.get(series.name) ?? colorScale(series.name),
          data: series.data,
          dataLabelFontSize: getMetricDataLabelFontSize(series.metric),
          metric: series.metric,
          name: series.name,
          opacity: getMetricOpacity(series.metric),
          secondaryAxis: Boolean(metricSecondaryAxis[series.metric]),
          seriesWidth: getMetricSeriesWidth(series.metric),
          showDataLabels: getMetricShowDataLabels(series.metric),
        })),
        splitByLabel,
        style: {
          dataLabelFontSize,
          gridMode,
          primaryAxisLabel: primaryAxisLabel.trim(),
          primaryAxisMax: parseAxisLimit(primaryAxisMax),
          primaryAxisMin: parseAxisLimit(primaryAxisMin),
          secondaryAxisLabel: secondaryAxisLabel.trim(),
          secondaryAxisMax: parseAxisLimit(secondaryAxisMax),
          secondaryAxisMin: parseAxisLimit(secondaryAxisMin),
          seriesWidth,
          showDataLabels,
          xAxisLabel: xAxisLabel.trim(),
        },
        title: selectedMetricSummary,
        xAxisLabel: xAxisLabel.trim() || xAxisFieldLabel,
      },
      parseMethod: 'raw',
    })) as Response;
    const blob = await response.blob();
    const disposition = response.headers.get('Content-Disposition');
    const filenameMatch = disposition?.match(/filename="?([^"]+)"?/);
    triggerDownload(
      blob,
      filenameMatch?.[1] ?? `dynamic-chart-${Date.now()}.xlsx`,
    );
  }, [
    chartType,
    colorScale,
    dataLabelFontSize,
    filteredData,
    getMetricDataLabelFontSize,
    getMetricOpacity,
    getMetricSeriesWidth,
    getMetricShowDataLabels,
    metricChartTypes,
    metricSecondaryAxis,
    pivotChartData,
    primaryAxisLabel,
    primaryAxisMax,
    primaryAxisMin,
    secondaryAxisLabel,
    secondaryAxisMax,
    secondaryAxisMin,
    selectedMetricSummary,
    seriesColorMap,
    seriesWidth,
    showDataLabels,
    splitByLabel,
    gridMode,
    xAxisLabel,
    xAxisFieldLabel,
  ]);

  return (
    <Root $height={height}>
      <BuilderPanel>
        <PanelHeader>
          <PanelTitle>{t('Сводная диаграмма')}</PanelTitle>
          <PanelSubtitle>
            {t('Соберите график из полей как в сводной таблице Excel.')}
          </PanelSubtitle>
        </PanelHeader>

        <Segmented>
          <SegmentButton
            type="button"
            $selected={activePanel === 'settings'}
            onClick={() => setActivePanel('settings')}
          >
            {t('Настройка')}
          </SegmentButton>
          <SegmentButton
            type="button"
            $selected={activePanel === 'customization'}
            onClick={() => setActivePanel('customization')}
          >
            {t('Кастомизация')}
          </SegmentButton>
        </Segmented>

        <PanelBody key={activePanel}>
          {activePanel === 'settings' ? (
            <>
              {isIntervalEnabled ? (
                <PanelSection>
                  <SectionTitle>{t('Гранулярность времени')}</SectionTitle>
                  <Segmented>
                    {allowedIntervals.map(interval => {
                      const option = intervalOptions.find(
                        item => item.key === interval,
                      );
                      return option ? (
                        <SegmentButton
                          key={option.key}
                          type="button"
                          $selected={selectedInterval === option.key}
                          disabled={!isSelectedAxisTime}
                          onClick={() => setSelectedInterval(option.key)}
                        >
                          {option.label}
                        </SegmentButton>
                      ) : null;
                    })}
                  </Segmented>
                  {!isSelectedAxisTime && showFieldHints ? (
                    <PanelHint>
                      {t(
                        'Выберите временное поле в ось X, чтобы менять интервал.',
                      )}
                    </PanelHint>
                  ) : showFieldHints ? (
                    <PanelHint>
                      {t(
                        'Источник: %s. Более мелкие интервалы скрыты.',
                        sourceGrainLabel,
                      )}
                    </PanelHint>
                  ) : null}
                </PanelSection>
              ) : null}

              <PanelSection>
                <SectionTitle>{t('Ось X')}</SectionTitle>
                <DimensionSelect
                  value={selectedXAxis}
                  onChange={event => setSelectedXAxis(event.target.value)}
                >
                  {xAxisOptions.length ? null : (
                    <option value="">{t('Итого')}</option>
                  )}
                  {xAxisOptions.map(option => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </DimensionSelect>
                {isXAxisFilterAvailable && xAxisValueOptions.length ? (
                  <>
                    <BreakdownFilterButton
                      type="button"
                      $open={isXAxisFilterOpen}
                      onClick={() => setIsXAxisFilterOpen(current => !current)}
                    >
                      <span>
                        {t('Фильтр значений')}{' '}
                        {selectedXAxisValues.length
                          ? t(
                              '(%s из %s)',
                              selectedXAxisValues.length,
                              xAxisValueOptions.length,
                            )
                          : t('(0 из %s)', xAxisValueOptions.length)}
                      </span>
                      <DropdownCaret $open={isXAxisFilterOpen}>⌄</DropdownCaret>
                    </BreakdownFilterButton>
                    {isXAxisFilterOpen ? (
                      <BreakdownFilterPanel>
                        <BreakdownFilterActions>
                          <BreakdownFilterSearch
                            type="text"
                            value={xAxisRangeFrom}
                            placeholder={t('От')}
                            aria-label={t('Диапазон оси X: от')}
                            onChange={event =>
                              applyXAxisRange(event.target.value, xAxisRangeTo)
                            }
                          />
                          <BreakdownFilterSearch
                            type="text"
                            value={xAxisRangeTo}
                            placeholder={t('До')}
                            aria-label={t('Диапазон оси X: до')}
                            onChange={event =>
                              applyXAxisRange(
                                xAxisRangeFrom,
                                event.target.value,
                              )
                            }
                          />
                        </BreakdownFilterActions>
                        <BreakdownFilterSearch
                          type="search"
                          value={xAxisFilterSearch}
                          placeholder={t('Поиск')}
                          aria-label={t('Поиск значений оси X')}
                          onChange={event =>
                            setXAxisFilterSearch(event.target.value)
                          }
                        />
                        <BreakdownFilterActions>
                          <BreakdownFilterAction
                            type="button"
                            onClick={() => {
                              setIsXAxisFilterTouched(true);
                              setXAxisRangeFrom('');
                              setXAxisRangeTo('');
                              setSelectedXAxisValues(xAxisValueOptions);
                            }}
                          >
                            {t('Все')}
                          </BreakdownFilterAction>
                          <BreakdownFilterAction
                            type="button"
                            onClick={() => {
                              setIsXAxisFilterTouched(true);
                              setXAxisRangeFrom('');
                              setXAxisRangeTo('');
                              setSelectedXAxisValues([]);
                            }}
                          >
                            {t('Очистить')}
                          </BreakdownFilterAction>
                        </BreakdownFilterActions>
                        <BreakdownFilterList>
                          {filteredXAxisValueOptions.map(value => (
                            <BreakdownFilterItem key={value}>
                              <BreakdownFilterCheckbox
                                type="checkbox"
                                checked={selectedXAxisValues.includes(value)}
                                onChange={() => {
                                  setIsXAxisFilterTouched(true);
                                  setSelectedXAxisValues(current =>
                                    current.includes(value)
                                      ? current.filter(item => item !== value)
                                      : [...current, value],
                                  );
                                }}
                              />
                              <span>{value}</span>
                            </BreakdownFilterItem>
                          ))}
                          {!filteredXAxisValueOptions.length ? (
                            <PanelHint>{t('Ничего не найдено')}</PanelHint>
                          ) : null}
                        </BreakdownFilterList>
                      </BreakdownFilterPanel>
                    ) : null}
                  </>
                ) : null}
                {showFieldHints ? (
                  <PanelHint>
                    {t(
                      'Поле, по которому строятся категории или временная шкала.',
                    )}
                  </PanelHint>
                ) : null}
              </PanelSection>

              <PanelSection>
                <SectionTitle>{t('Порядок X')}</SectionTitle>
                <Segmented>
                  {xSortOptions.map(option => (
                    <SegmentButton
                      key={option.key}
                      type="button"
                      $selected={xSort === option.key}
                      onClick={() => setXSort(option.key)}
                    >
                      {option.label}
                    </SegmentButton>
                  ))}
                </Segmented>
              </PanelSection>

              {isBreakdownEnabled ? (
                <PanelSection>
                  <SectionTitle>{t('Ось Y / разделить по')}</SectionTitle>
                  <DimensionSelect
                    value={selectedSplitBy}
                    onChange={event => setSelectedSplitBy(event.target.value)}
                  >
                    <option value="">{t('Без разбиения')}</option>
                    {breakdownOptions
                      .filter(option => option.key !== selectedXAxis)
                      .map(option => (
                        <option key={option.key} value={option.key}>
                          {option.label}
                        </option>
                      ))}
                  </DimensionSelect>
                  {selectedSplitBy && breakdownValueOptions.length ? (
                    <>
                      <BreakdownFilterButton
                        type="button"
                        $open={isBreakdownFilterOpen}
                        onClick={() =>
                          setIsBreakdownFilterOpen(current => !current)
                        }
                      >
                        <span>
                          {t('Фильтр значений')}{' '}
                          {selectedBreakdownValues.length
                            ? t(
                                '(%s из %s)',
                                selectedBreakdownValues.length,
                                breakdownValueOptions.length,
                              )
                            : t('(0 из %s)', breakdownValueOptions.length)}
                        </span>
                        <DropdownCaret $open={isBreakdownFilterOpen}>
                          ⌄
                        </DropdownCaret>
                      </BreakdownFilterButton>
                      {isBreakdownFilterOpen ? (
                        <BreakdownFilterPanel>
                          <BreakdownFilterSearch
                            type="search"
                            value={breakdownFilterSearch}
                            placeholder={t('Поиск')}
                            aria-label={t('Поиск значений')}
                            onChange={event =>
                              setBreakdownFilterSearch(event.target.value)
                            }
                          />
                          <BreakdownFilterActions>
                            <BreakdownFilterAction
                              type="button"
                              onClick={() => {
                                hasBreakdownFilterInteractionRef.current = true;
                                setIsBreakdownFilterTouched(true);
                                setSelectedBreakdownValues(
                                  breakdownValueOptions,
                                );
                              }}
                            >
                              {t('Все')}
                            </BreakdownFilterAction>
                            <BreakdownFilterAction
                              type="button"
                              onClick={() => {
                                hasBreakdownFilterInteractionRef.current = true;
                                setIsBreakdownFilterTouched(true);
                                setSelectedBreakdownValues([]);
                              }}
                            >
                              {t('Очистить')}
                            </BreakdownFilterAction>
                          </BreakdownFilterActions>
                          <BreakdownFilterList>
                            {filteredBreakdownValueOptions.map(value => (
                              <BreakdownFilterItem key={value}>
                                <BreakdownFilterCheckbox
                                  type="checkbox"
                                  checked={selectedBreakdownValues.includes(
                                    value,
                                  )}
                                  onChange={() => {
                                    hasBreakdownFilterInteractionRef.current = true;
                                    setIsBreakdownFilterTouched(true);
                                    setSelectedBreakdownValues(current =>
                                      current.includes(value)
                                        ? current.filter(item => item !== value)
                                        : [...current, value],
                                    );
                                  }}
                                />
                                <span>{value}</span>
                              </BreakdownFilterItem>
                            ))}
                            {!filteredBreakdownValueOptions.length ? (
                              <PanelHint>{t('Ничего не найдено')}</PanelHint>
                            ) : null}
                          </BreakdownFilterList>
                        </BreakdownFilterPanel>
                      ) : null}
                    </>
                  ) : null}
                  {showFieldHints ? (
                    <PanelHint>
                      {t(
                        'Разрез добавляет отдельные серии внутри выбранных мер.',
                      )}
                    </PanelHint>
                  ) : null}
                </PanelSection>
              ) : null}
            </>
          ) : (
            <>
              {selectedMetrics.length ? (
                <PanelSection>
                  <SectionTitle>{t('Настройки мер')}</SectionTitle>
                  <ColorList>
                    {selectedMetrics.map(metric => {
                      const settingsOpen = expandedMetric === metric;
                      const metricLabel =
                        metricOptions.find(option => option.key === metric)
                          ?.label ?? metric;
                      const metricWidth = getMetricSeriesWidth(metric);
                      const metricAlpha = getMetricOpacity(metric);
                      const metricSmooth = getMetricLineSmooth(metric);
                      const metricLabels = getMetricShowDataLabels(metric);
                      const metricLabelSize =
                        getMetricDataLabelFontSize(metric);
                      return (
                        <MetricMenuItem key={metric} $selected={settingsOpen}>
                          <MetricMenuRow>
                            <MetricName>{metricLabel}</MetricName>
                            <MetricSettingsButton
                              type="button"
                              $open={settingsOpen}
                              title={t('Настройки меры %s', metricLabel)}
                              aria-label={t('Настройки меры %s', metricLabel)}
                              onClick={event => {
                                event.preventDefault();
                                setExpandedMetric(current =>
                                  current === metric ? undefined : metric,
                                );
                              }}
                            >
                              <Icons.SettingOutlined iconSize="s" />
                            </MetricSettingsButton>
                          </MetricMenuRow>
                          {settingsOpen ? (
                            <MetricSettingsPanel>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Тип')}
                                </MetricSettingsLabel>
                                <MetricTypeSelect
                                  aria-label={t(
                                    'Тип графика для меры %s',
                                    metricLabel,
                                  )}
                                  value={metricChartTypes[metric] ?? chartType}
                                  onChange={event =>
                                    setMetricChartType(
                                      metric,
                                      event.target
                                        .value as DynamicBuilderChartType,
                                    )
                                  }
                                >
                                  {chartTypeOptions.map(chartOption => (
                                    <option
                                      key={chartOption.key}
                                      value={chartOption.key}
                                    >
                                      {chartOption.label}
                                    </option>
                                  ))}
                                </MetricTypeSelect>
                              </MetricSettingsRow>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Ось')}
                                </MetricSettingsLabel>
                                <MetricAxisButton
                                  type="button"
                                  $selected={Boolean(
                                    metricSecondaryAxis[metric],
                                  )}
                                  title={t(
                                    'Показать меру %s на вторичной оси',
                                    metricLabel,
                                  )}
                                  onClick={event => {
                                    event.preventDefault();
                                    toggleMetricSecondaryAxis(metric);
                                  }}
                                >
                                  {metricSecondaryAxis[metric]
                                    ? t('Вторичная')
                                    : t('Первичная')}
                                </MetricAxisButton>
                              </MetricSettingsRow>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Цвет')}
                                </MetricSettingsLabel>
                                <MetricSettingsActions>
                                  <MetricColorInput
                                    type="color"
                                    value={
                                      metricColors[metric] ?? colorScale(metric)
                                    }
                                    aria-label={t('Цвет меры %s', metricLabel)}
                                    onChange={event =>
                                      setMetricColor(metric, event.target.value)
                                    }
                                    onDoubleClick={() =>
                                      resetMetricColor(metric)
                                    }
                                  />
                                  {metricColors[metric] ? (
                                    <ResetColorButton
                                      type="button"
                                      onClick={() => resetMetricColor(metric)}
                                    >
                                      {t('Сброс')}
                                    </ResetColorButton>
                                  ) : null}
                                </MetricSettingsActions>
                              </MetricSettingsRow>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Толщина')}
                                </MetricSettingsLabel>
                                <MetricSettingsActions>
                                  <RangeControl
                                    type="range"
                                    min={1}
                                    max={12}
                                    value={metricWidth}
                                    style={getRangeStyle(metricWidth, 1, 12)}
                                    onChange={event =>
                                      setMetricNumberOverride(
                                        metric,
                                        Number(event.target.value),
                                        setMetricSeriesWidth,
                                      )
                                    }
                                  />
                                  <ControlValue>{metricWidth}</ControlValue>
                                  {metricSeriesWidth[metric] !== undefined ? (
                                    <ResetColorButton
                                      type="button"
                                      onClick={() =>
                                        resetMetricNumberOverride(
                                          metric,
                                          setMetricSeriesWidth,
                                        )
                                      }
                                    >
                                      {t('Сброс')}
                                    </ResetColorButton>
                                  ) : null}
                                </MetricSettingsActions>
                              </MetricSettingsRow>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Прозр.')}
                                </MetricSettingsLabel>
                                <MetricSettingsActions>
                                  <RangeControl
                                    type="range"
                                    min={10}
                                    max={100}
                                    value={metricAlpha}
                                    style={getRangeStyle(metricAlpha, 10, 100)}
                                    onChange={event =>
                                      setMetricNumberOverride(
                                        metric,
                                        Number(event.target.value),
                                        setMetricOpacity,
                                      )
                                    }
                                  />
                                  <ControlValue>{metricAlpha}%</ControlValue>
                                  {metricOpacity[metric] !== undefined ? (
                                    <ResetColorButton
                                      type="button"
                                      onClick={() =>
                                        resetMetricNumberOverride(
                                          metric,
                                          setMetricOpacity,
                                        )
                                      }
                                    >
                                      {t('Сброс')}
                                    </ResetColorButton>
                                  ) : null}
                                </MetricSettingsActions>
                              </MetricSettingsRow>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Сглаж.')}
                                </MetricSettingsLabel>
                                <MetricSettingsActions>
                                  <RangeControl
                                    type="range"
                                    min={0}
                                    max={100}
                                    value={metricSmooth}
                                    style={getRangeStyle(metricSmooth, 0, 100)}
                                    onChange={event =>
                                      setMetricNumberOverride(
                                        metric,
                                        Number(event.target.value),
                                        setMetricLineSmooth,
                                      )
                                    }
                                  />
                                  <ControlValue>{metricSmooth}%</ControlValue>
                                  {metricLineSmooth[metric] !== undefined ? (
                                    <ResetColorButton
                                      type="button"
                                      onClick={() =>
                                        resetMetricNumberOverride(
                                          metric,
                                          setMetricLineSmooth,
                                        )
                                      }
                                    >
                                      {t('Сброс')}
                                    </ResetColorButton>
                                  ) : null}
                                </MetricSettingsActions>
                              </MetricSettingsRow>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Цифры')}
                                </MetricSettingsLabel>
                                <MetricSettingsActions>
                                  <MetricAxisButton
                                    type="button"
                                    $selected={metricLabels}
                                    onClick={event => {
                                      event.preventDefault();
                                      setMetricDataLabels(
                                        metric,
                                        !metricLabels,
                                      );
                                    }}
                                  >
                                    {metricLabels ? t('Вкл') : t('Выкл')}
                                  </MetricAxisButton>
                                  {metricShowDataLabels[metric] !==
                                  undefined ? (
                                    <ResetColorButton
                                      type="button"
                                      onClick={() =>
                                        resetMetricDataLabels(metric)
                                      }
                                    >
                                      {t('Сброс')}
                                    </ResetColorButton>
                                  ) : null}
                                </MetricSettingsActions>
                              </MetricSettingsRow>
                              <MetricSettingsRow>
                                <MetricSettingsLabel>
                                  {t('Размер')}
                                </MetricSettingsLabel>
                                <MetricSettingsActions>
                                  <RangeControl
                                    type="range"
                                    min={8}
                                    max={24}
                                    value={metricLabelSize}
                                    style={getRangeStyle(
                                      metricLabelSize,
                                      8,
                                      24,
                                    )}
                                    onChange={event =>
                                      setMetricNumberOverride(
                                        metric,
                                        Number(event.target.value),
                                        setMetricDataLabelFontSizes,
                                      )
                                    }
                                  />
                                  <ControlValue>
                                    {metricLabelSize}px
                                  </ControlValue>
                                  {metricDataLabelFontSizes[metric] !==
                                  undefined ? (
                                    <ResetColorButton
                                      type="button"
                                      onClick={() =>
                                        resetMetricNumberOverride(
                                          metric,
                                          setMetricDataLabelFontSizes,
                                        )
                                      }
                                    >
                                      {t('Сброс')}
                                    </ResetColorButton>
                                  ) : null}
                                </MetricSettingsActions>
                              </MetricSettingsRow>
                            </MetricSettingsPanel>
                          ) : null}
                        </MetricMenuItem>
                      );
                    })}
                  </ColorList>
                </PanelSection>
              ) : null}

              <PanelSection>
                <SectionTitle>{t('Сдвиг осей')}</SectionTitle>
                <ControlValue>{t('Сверху')}</ControlValue>
                <RangeControl
                  type="range"
                  min={8}
                  max={96}
                  value={gridTop}
                  style={getRangeStyle(gridTop, 8, 96)}
                  onChange={event => setGridTop(Number(event.target.value))}
                />
                <ControlValue>{t('Справа')}</ControlValue>
                <RangeControl
                  type="range"
                  min={8}
                  max={96}
                  value={gridRight}
                  style={getRangeStyle(gridRight, 8, 96)}
                  onChange={event => setGridRight(Number(event.target.value))}
                />
                <ControlValue>{t('Снизу')}</ControlValue>
                <RangeControl
                  type="range"
                  min={16}
                  max={120}
                  value={gridBottom}
                  style={getRangeStyle(gridBottom, 16, 120)}
                  onChange={event => setGridBottom(Number(event.target.value))}
                />
                <ControlValue>{t('Слева')}</ControlValue>
                <RangeControl
                  type="range"
                  min={24}
                  max={140}
                  value={gridLeft}
                  style={getRangeStyle(gridLeft, 24, 140)}
                  onChange={event => setGridLeft(Number(event.target.value))}
                />
              </PanelSection>

              <PanelSection>
                <SectionTitle>{t('Сетка')}</SectionTitle>
                <GridModeScroll>
                  <GridModeRow>
                    {gridModeOptions.map(option => (
                      <GridModeButton
                        key={option.key}
                        type="button"
                        $selected={gridMode === option.key}
                        onClick={() => setGridMode(option.key)}
                      >
                        {option.label}
                      </GridModeButton>
                    ))}
                  </GridModeRow>
                </GridModeScroll>
              </PanelSection>

              <PanelSection>
                <SectionTitle>{t('Подписи осей')}</SectionTitle>
                <AxisLabelGrid>
                  <AxisLabelRow>
                    <AxisRangeLabel>{t('Ось X')}</AxisRangeLabel>
                    <AxisLabelInput
                      type="text"
                      value={xAxisLabel}
                      placeholder={t('Авто')}
                      onChange={event => setXAxisLabel(event.target.value)}
                    />
                  </AxisLabelRow>
                  <AxisLabelRow>
                    <AxisRangeLabel>{t('Первичная')}</AxisRangeLabel>
                    <AxisLabelInput
                      type="text"
                      value={primaryAxisLabel}
                      placeholder={t('Авто')}
                      onChange={event =>
                        setPrimaryAxisLabel(event.target.value)
                      }
                    />
                  </AxisLabelRow>
                  <AxisLabelRow>
                    <AxisRangeLabel>{t('Вторичная')}</AxisRangeLabel>
                    <AxisLabelInput
                      type="text"
                      value={secondaryAxisLabel}
                      placeholder={t('Авто')}
                      onChange={event =>
                        setSecondaryAxisLabel(event.target.value)
                      }
                    />
                  </AxisLabelRow>
                </AxisLabelGrid>
              </PanelSection>

              {hasSecondaryAxis ? (
                <PanelSection>
                  <SectionTitle>{t('Диапазон осей')}</SectionTitle>
                  <AxisRangeGrid>
                    <AxisRangeLabel />
                    <AxisRangeLabel>{t('Мин')}</AxisRangeLabel>
                    <AxisRangeLabel>{t('Макс')}</AxisRangeLabel>
                    <AxisRangeLabel>{t('Первичная')}</AxisRangeLabel>
                    <AxisRangeInput
                      type="number"
                      value={primaryAxisMin}
                      placeholder={t('Авто')}
                      aria-label={t('Минимум первичной оси')}
                      onChange={event => setPrimaryAxisMin(event.target.value)}
                    />
                    <AxisRangeInput
                      type="number"
                      value={primaryAxisMax}
                      placeholder={t('Авто')}
                      aria-label={t('Максимум первичной оси')}
                      onChange={event => setPrimaryAxisMax(event.target.value)}
                    />
                    <AxisRangeLabel>{t('Вторичная')}</AxisRangeLabel>
                    <AxisRangeInput
                      type="number"
                      value={secondaryAxisMin}
                      placeholder={t('Авто')}
                      aria-label={t('Минимум вторичной оси')}
                      onChange={event =>
                        setSecondaryAxisMin(event.target.value)
                      }
                    />
                    <AxisRangeInput
                      type="number"
                      value={secondaryAxisMax}
                      placeholder={t('Авто')}
                      aria-label={t('Максимум вторичной оси')}
                      onChange={event =>
                        setSecondaryAxisMax(event.target.value)
                      }
                    />
                  </AxisRangeGrid>
                </PanelSection>
              ) : null}

              {selectedSplitBy && pivotChartData.series.length ? (
                <PanelSection>
                  <SectionTitle>{t('Цвета серий')}</SectionTitle>
                  <ColorList>
                    {pivotChartData.series.map(series => (
                      <ColorRow key={series.name}>
                        <MetricColorInput
                          type="color"
                          value={
                            seriesColors[series.name] ??
                            seriesColorMap.get(series.name) ??
                            colorScale(series.name)
                          }
                          aria-label={t('Цвет серии %s', series.name)}
                          onChange={event =>
                            setSeriesColor(series.name, event.target.value)
                          }
                        />
                        <ColorLabel>{series.name}</ColorLabel>
                        {seriesColors[series.name] ? (
                          <ResetColorButton
                            type="button"
                            onClick={() => resetSeriesColor(series.name)}
                          >
                            {t('Сброс')}
                          </ResetColorButton>
                        ) : null}
                      </ColorRow>
                    ))}
                  </ColorList>
                </PanelSection>
              ) : null}
            </>
          )}

          {activePanel === 'settings' ? (
            <>
              <PanelSection>
                <SectionTitle>{t('Меры')}</SectionTitle>
                <DropdownWrap>
                  <DropdownButton
                    type="button"
                    onClick={() => setIsMetricMenuOpen(current => !current)}
                  >
                    <DropdownButtonLabel>
                      {t('Меры')}: {metricDropdownLabel}
                    </DropdownButtonLabel>
                    <DropdownCaret $open={isMetricMenuOpen}>⌄</DropdownCaret>
                  </DropdownButton>
                  {isMetricMenuOpen ? (
                    <DropdownMenu>
                      {metricOptions.map(option => {
                        const orderIndex = selectedMetrics.indexOf(option.key);
                        const selected = orderIndex >= 0;
                        return (
                          <MetricMenuItem key={option.key} $selected={selected}>
                            <MetricMenuRow>
                              <MetricCheckbox
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleMetric(option.key)}
                              />
                              <MetricName>{option.label}</MetricName>
                              <MetricOrder $selected={selected}>
                                {selected ? orderIndex + 1 : '+'}
                              </MetricOrder>
                            </MetricMenuRow>
                          </MetricMenuItem>
                        );
                      })}
                    </DropdownMenu>
                  ) : null}
                </DropdownWrap>
              </PanelSection>

              {showFieldHints ? (
                <PanelHint>
                  {selectedXAxis
                    ? t(
                        'Ось X: %s. Разбиение: %s. ' +
                          'Порядок мер задает порядок серий.',
                        xAxisFieldLabel,
                        splitByLabel,
                      )
                    : t(
                        'Ось X не выбрана. ' +
                          'График покажет итог по выбранным мерам.',
                      )}
                </PanelHint>
              ) : null}

              <PanelSection>
                <SectionTitle>{t('Экспорт')}</SectionTitle>
                <SecondaryButton
                  type="button"
                  disabled={!chartInstance}
                  onClick={exportExcel}
                >
                  {t('Скачать в Excel')}
                </SecondaryButton>
              </PanelSection>
            </>
          ) : null}
        </PanelBody>
      </BuilderPanel>
      <ChartWrap>
        <ChartHeader>
          <ChartTitleBlock>
            <ChartTitle>{selectedMetricSummary}</ChartTitle>
            <ChartSubtitle>
              {isSelectedAxisTime
                ? t(
                    '%s по %s, разрез: %s',
                    intervalLabel,
                    xAxisFieldLabel,
                    splitByLabel,
                  )
                : t('Ось X: %s, разрез: %s', xAxisFieldLabel, splitByLabel)}
            </ChartSubtitle>
          </ChartTitleBlock>
        </ChartHeader>
        <CanvasWrap
          onContextMenu={event => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {!metricOptions.length ? (
            <EmptyState>
              {t('Выберите хотя бы одну метрику в настройках чарта.')}
            </EmptyState>
          ) : isRuntimeLoading ? (
            <EmptyState>{t('Загрузка данных...')}</EmptyState>
          ) : !hasData ? (
            <EmptyState>
              {t('Запрос не вернул данные для текущих настроек.')}
            </EmptyState>
          ) : (
            <DynamicEchart
              width={chartWidth}
              height={chartHeight}
              echartOptions={echartOptions}
              onChartReady={setChartInstance}
            />
          )}
          {chartMenu ? (
            <ChartMenuRoot
              ref={chartMenuRef}
              data-chart-menu="true"
              $x={Math.max(
                4,
                Math.min(
                  chartMenu.x,
                  Math.max(4, chartWidth - chartMenuSize.width - 4),
                ),
              )}
              $y={Math.max(
                4,
                Math.min(
                  chartMenu.y,
                  Math.max(4, chartHeight - chartMenuSize.height - 4),
                ),
              )}
              onContextMenu={event => event.preventDefault()}
            >
              {chartMenu.kind === 'series' ? (
                (() => {
                  const series = pivotChartData.series.find(
                    item => item.name === chartMenu.seriesName,
                  );
                  if (!series) {
                    return (
                      <ChartMenuHeader>{t('Серия не найдена')}</ChartMenuHeader>
                    );
                  }
                  const { metric } = series;
                  const currentColor =
                    seriesColors[series.name] ??
                    seriesColorMap.get(series.name) ??
                    metricColors[metric] ??
                    colorScale(series.colorKey);
                  const seriesWidthValue = getMetricSeriesWidth(metric);
                  const seriesOpacityValue = getMetricOpacity(metric);
                  const seriesSmoothValue = getMetricLineSmooth(metric);
                  const seriesLabels = getMetricShowDataLabels(metric);
                  const seriesLabelSize = getMetricDataLabelFontSize(metric);
                  return (
                    <>
                      <ChartMenuHeader>{series.name}</ChartMenuHeader>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Цвет')}</ChartMenuLabel>
                        <ChartMenuActions>
                          <MetricColorInput
                            type="color"
                            value={currentColor}
                            aria-label={t('Цвет серии %s', series.name)}
                            onChange={event => {
                              if (series.breakdownValue) {
                                setSeriesColor(series.name, event.target.value);
                              } else {
                                setMetricColor(metric, event.target.value);
                              }
                            }}
                          />
                          <ResetColorButton
                            type="button"
                            onClick={() => {
                              if (series.breakdownValue) {
                                resetSeriesColor(series.name);
                              } else {
                                resetMetricColor(metric);
                              }
                            }}
                          >
                            {t('Сброс')}
                          </ResetColorButton>
                        </ChartMenuActions>
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Тип')}</ChartMenuLabel>
                        <MetricTypeSelect
                          value={metricChartTypes[metric] ?? chartType}
                          onChange={event =>
                            setMetricChartType(
                              metric,
                              event.target.value as DynamicBuilderChartType,
                            )
                          }
                        >
                          {chartTypeOptions.map(option => (
                            <option key={option.key} value={option.key}>
                              {option.label}
                            </option>
                          ))}
                        </MetricTypeSelect>
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Ось')}</ChartMenuLabel>
                        <MetricAxisButton
                          type="button"
                          $selected={Boolean(metricSecondaryAxis[metric])}
                          onClick={event => {
                            event.preventDefault();
                            toggleMetricSecondaryAxis(metric);
                          }}
                        >
                          {metricSecondaryAxis[metric]
                            ? t('Вторичная')
                            : t('Первичная')}
                        </MetricAxisButton>
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Толщина')}</ChartMenuLabel>
                        <ChartMenuActions>
                          <RangeControl
                            type="range"
                            min={1}
                            max={12}
                            value={seriesWidthValue}
                            style={getRangeStyle(seriesWidthValue, 1, 12)}
                            onChange={event =>
                              setMetricNumberOverride(
                                metric,
                                Number(event.target.value),
                                setMetricSeriesWidth,
                              )
                            }
                          />
                          <ControlValue>{seriesWidthValue}</ControlValue>
                        </ChartMenuActions>
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Прозр.')}</ChartMenuLabel>
                        <ChartMenuActions>
                          <RangeControl
                            type="range"
                            min={10}
                            max={100}
                            value={seriesOpacityValue}
                            style={getRangeStyle(seriesOpacityValue, 10, 100)}
                            onChange={event =>
                              setMetricNumberOverride(
                                metric,
                                Number(event.target.value),
                                setMetricOpacity,
                              )
                            }
                          />
                          <ControlValue>{seriesOpacityValue}%</ControlValue>
                        </ChartMenuActions>
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Сглаж.')}</ChartMenuLabel>
                        <ChartMenuActions>
                          <RangeControl
                            type="range"
                            min={0}
                            max={100}
                            value={seriesSmoothValue}
                            style={getRangeStyle(seriesSmoothValue, 0, 100)}
                            onChange={event =>
                              setMetricNumberOverride(
                                metric,
                                Number(event.target.value),
                                setMetricLineSmooth,
                              )
                            }
                          />
                          <ControlValue>{seriesSmoothValue}%</ControlValue>
                        </ChartMenuActions>
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Цифры')}</ChartMenuLabel>
                        <MetricAxisButton
                          type="button"
                          $selected={seriesLabels}
                          onClick={event => {
                            event.preventDefault();
                            setMetricDataLabels(metric, !seriesLabels);
                          }}
                        >
                          {seriesLabels ? t('Вкл') : t('Выкл')}
                        </MetricAxisButton>
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Размер')}</ChartMenuLabel>
                        <ChartMenuActions>
                          <RangeControl
                            type="range"
                            min={8}
                            max={24}
                            value={seriesLabelSize}
                            style={getRangeStyle(seriesLabelSize, 8, 24)}
                            onChange={event =>
                              setMetricNumberOverride(
                                metric,
                                Number(event.target.value),
                                setMetricDataLabelFontSizes,
                              )
                            }
                          />
                          <ControlValue>{seriesLabelSize}px</ControlValue>
                        </ChartMenuActions>
                      </ChartMenuRow>
                    </>
                  );
                })()
              ) : (
                <>
                  <ChartMenuHeader>{t('График')}</ChartMenuHeader>
                  <ChartMenuRow>
                    <ChartMenuLabel>{t('Сетка')}</ChartMenuLabel>
                    <MetricTypeSelect
                      value={gridMode}
                      onChange={event =>
                        setGridMode(event.target.value as GridMode)
                      }
                    >
                      {gridModeOptions.map(option => (
                        <option key={option.key} value={option.key}>
                          {option.label}
                        </option>
                      ))}
                    </MetricTypeSelect>
                  </ChartMenuRow>
                  <ChartMenuRow>
                    <ChartMenuLabel>{t('Ось X')}</ChartMenuLabel>
                    <AxisLabelInput
                      type="text"
                      value={xAxisLabel}
                      placeholder={t('Авто')}
                      onChange={event => setXAxisLabel(event.target.value)}
                    />
                  </ChartMenuRow>
                  <ChartMenuRow>
                    <ChartMenuLabel>{t('Первичная')}</ChartMenuLabel>
                    <AxisLabelInput
                      type="text"
                      value={primaryAxisLabel}
                      placeholder={t('Авто')}
                      onChange={event =>
                        setPrimaryAxisLabel(event.target.value)
                      }
                    />
                  </ChartMenuRow>
                  {hasSecondaryAxis ? (
                    <ChartMenuRow>
                      <ChartMenuLabel>{t('Вторичная')}</ChartMenuLabel>
                      <AxisLabelInput
                        type="text"
                        value={secondaryAxisLabel}
                        placeholder={t('Авто')}
                        onChange={event =>
                          setSecondaryAxisLabel(event.target.value)
                        }
                      />
                    </ChartMenuRow>
                  ) : null}
                  <ChartMenuRow>
                    <ChartMenuLabel>{t('Y1 мин')}</ChartMenuLabel>
                    <AxisRangeInput
                      type="number"
                      value={primaryAxisMin}
                      placeholder={t('Авто')}
                      aria-label={t('Минимум первичной оси')}
                      onChange={event => setPrimaryAxisMin(event.target.value)}
                    />
                  </ChartMenuRow>
                  <ChartMenuRow>
                    <ChartMenuLabel>{t('Y1 макс')}</ChartMenuLabel>
                    <AxisRangeInput
                      type="number"
                      value={primaryAxisMax}
                      placeholder={t('Авто')}
                      aria-label={t('Максимум первичной оси')}
                      onChange={event => setPrimaryAxisMax(event.target.value)}
                    />
                  </ChartMenuRow>
                  {hasSecondaryAxis ? (
                    <>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Y2 мин')}</ChartMenuLabel>
                        <AxisRangeInput
                          type="number"
                          value={secondaryAxisMin}
                          placeholder={t('Авто')}
                          aria-label={t('Минимум вторичной оси')}
                          onChange={event =>
                            setSecondaryAxisMin(event.target.value)
                          }
                        />
                      </ChartMenuRow>
                      <ChartMenuRow>
                        <ChartMenuLabel>{t('Y2 макс')}</ChartMenuLabel>
                        <AxisRangeInput
                          type="number"
                          value={secondaryAxisMax}
                          placeholder={t('Авто')}
                          aria-label={t('Максимум вторичной оси')}
                          onChange={event =>
                            setSecondaryAxisMax(event.target.value)
                          }
                        />
                      </ChartMenuRow>
                    </>
                  ) : null}
                </>
              )}
            </ChartMenuRoot>
          ) : null}
        </CanvasWrap>
      </ChartWrap>
    </Root>
  );
}
