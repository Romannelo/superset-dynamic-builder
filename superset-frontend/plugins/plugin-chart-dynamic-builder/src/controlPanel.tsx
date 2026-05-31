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
import { t } from '@apache-superset/core/translation';
import {
  ColumnMeta,
  ColumnOption,
  ControlPanelConfig,
  ControlPanelState,
  getStandardizedControls,
  sections,
  sharedControls,
} from '@superset-ui/chart-controls';
import {
  DynamicBuilderChartType,
  DynamicBuilderColorMode,
  DynamicBuilderTimeInterval,
} from './types';

const intervalChoices = [
  [DynamicBuilderTimeInterval.Day, t('День')],
  [DynamicBuilderTimeInterval.Week, t('Неделя')],
  [DynamicBuilderTimeInterval.Month, t('Месяц')],
  [DynamicBuilderTimeInterval.Quarter, t('Квартал')],
  [DynamicBuilderTimeInterval.Year, t('Год')],
];

const columnPickerControl = {
  ...sharedControls.groupby,
  multi: true,
  clearable: true,
  renderTrigger: true,
  optionRenderer: (column: ColumnMeta) => (
    <ColumnOption showType column={column as ColumnMeta} />
  ),
  valueRenderer: (column: ColumnMeta) => (
    <ColumnOption column={column as ColumnMeta} />
  ),
  valueKey: 'column_name',
  mapStateToProps: ({ datasource }: ControlPanelState) => ({
    options: datasource?.columns || [],
  }),
};

const config: ControlPanelConfig = {
  controlPanelSections: [
    sections.echartsTimeSeriesQueryWithXAxisSort,
    {
      label: t('Кастомайз для разработчика'),
      expanded: true,
      description: t(
        'Настройки по умолчанию для пользовательского Excel-like ' +
          'конструктора внутри визуализации.',
      ),
      controlSetRows: [
        [
          {
            name: 'builder_chart_type',
            config: {
              type: 'SelectControl',
              label: t('Тип графика по умолчанию'),
              default: DynamicBuilderChartType.Line,
              renderTrigger: true,
              clearable: false,
              choices: [
                [DynamicBuilderChartType.Line, t('Линия')],
                [DynamicBuilderChartType.Bar, t('Столбцы')],
                [DynamicBuilderChartType.Area, t('Область')],
                [DynamicBuilderChartType.Scatter, t('Рассеивание')],
                [DynamicBuilderChartType.BoxPlot, t('Box plot')],
              ],
              description: t('Начальный тип графика для пользователя.'),
            },
          },
        ],
        [
          {
            name: 'builder_enable_breakdown',
            config: {
              type: 'CheckboxControl',
              label: t('Показывать блок "Ось Y / разделить по"'),
              default: true,
              renderTrigger: true,
              description: t(
                'Если выключено, пользователь не сможет разбивать серии ' +
                  'по авиакомпаниям, SKU, группам и другим измерениям.',
              ),
            },
          },
        ],
        [
          {
            name: 'builder_x_axis_columns',
            config: {
              ...columnPickerControl,
              label: t('Поля для оси X'),
              description: t(
                'Только эти поля пользователь увидит в блоке Ось X. ' +
                  'Например: месяц, год или дата заказа.',
              ),
            },
          },
        ],
        [
          {
            name: 'builder_breakdown_columns',
            config: {
              ...columnPickerControl,
              label: t('Поля для разбиения'),
              description: t(
                'Только эти поля пользователь увидит в блоке ' +
                  'Ось Y / разделить по. Например: страна, город, продукт.',
              ),
            },
          },
        ],
        [
          {
            name: 'builder_show_field_hints',
            config: {
              type: 'CheckboxControl',
              label: t('Показывать подсказки по полям'),
              default: true,
              renderTrigger: true,
              description: t(
                'Включает короткие пояснения под блоками ' +
                  'Ось X, Ось Y и Меры.',
              ),
            },
          },
        ],
      ],
    },
    {
      label: t('Гранулярность времени'),
      expanded: true,
      description: t(
        'Опции разработчика: ограничивают, как пользователь может ' +
          'укрупнять временную ось внутри визуализации.',
      ),
      controlSetRows: [
        [
          {
            name: 'builder_enable_interval',
            config: {
              type: 'CheckboxControl',
              label: t('Показывать блок "Гранулярность времени"'),
              default: true,
              renderTrigger: true,
              description: t(
                'Если выключено, пользователь не увидит выбор ' +
                  'День/Неделя/Месяц/Квартал/Год внутри чарта. ' +
                  'График будет использовать интервал по умолчанию.',
              ),
            },
          },
        ],
        [
          {
            name: 'builder_source_grain',
            config: {
              type: 'SelectControl',
              label: t('Исходная детализация данных'),
              default: DynamicBuilderTimeInterval.Day,
              clearable: false,
              renderTrigger: true,
              choices: intervalChoices,
              description: t(
                'Минимальная детализация данных, которые приходят ' +
                  'из источника. Пользователь не сможет выбрать ' +
                  'более мелкий интервал.',
              ),
            },
          },
        ],
        [
          {
            name: 'builder_allowed_intervals',
            config: {
              type: 'SelectControl',
              label: t('Разрешенные интервалы'),
              default: [
                DynamicBuilderTimeInterval.Day,
                DynamicBuilderTimeInterval.Month,
                DynamicBuilderTimeInterval.Year,
              ],
              multi: true,
              clearable: false,
              renderTrigger: true,
              choices: intervalChoices,
              description: t(
                'Какие интервалы пользователь увидит в панели графика.',
              ),
            },
          },
        ],
        [
          {
            name: 'builder_default_interval',
            config: {
              type: 'SelectControl',
              label: t('Интервал по умолчанию'),
              default: DynamicBuilderTimeInterval.Day,
              clearable: false,
              renderTrigger: true,
              choices: intervalChoices,
              description: t('Начальный интервал в пользовательской панели.'),
            },
          },
        ],
      ],
    },
    {
      label: t('Цвета'),
      expanded: true,
      controlSetRows: [
        [
          {
            name: 'builder_color_mode',
            config: {
              type: 'SelectControl',
              label: t('Как красить серии'),
              default: DynamicBuilderColorMode.Auto,
              clearable: false,
              renderTrigger: true,
              choices: [
                [DynamicBuilderColorMode.Auto, t('Автоматически')],
                [DynamicBuilderColorMode.Metric, t('По метрике')],
                [DynamicBuilderColorMode.Breakdown, t('По разбиению')],
                [DynamicBuilderColorMode.Series, t('По каждой серии')],
              ],
              description: t(
                'Например, для рейсов можно красить линии ' +
                  'по авиакомпаниям или по выбранным метрикам.',
              ),
            },
          },
        ],
        ['color_scheme'],
        ['show_legend'],
        ['rich_tooltip'],
        ['row_limit'],
      ],
    },
  ],
  formDataOverrides: formData => ({
    ...formData,
    metrics: getStandardizedControls().popAllMetrics(),
    groupby: getStandardizedControls().popAllColumns(),
  }),
};

export default config;
