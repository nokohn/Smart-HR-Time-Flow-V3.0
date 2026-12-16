import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { ChartCard, type ChartAccent } from '../ui/EnterpriseUI';
import { translateDomainEnum } from '../../utils/laoLabels';

export const LHSE_CHART_COLORS = [
  '#0755AD',
  '#2196D3',
  '#15966B',
  '#E6A126',
  '#4F46E5',
  '#0D9488',
  '#D64545',
  '#0E7490'
];

export interface ChartDatum {
  name: string;
  value: number;
}

export function aggregateCounts<T>(items: T[], getKey: (item: T) => string | undefined | null): ChartDatum[] {
  const map = new Map<string, number>();
  items.forEach((item) => {
    const raw = (getKey(item) || '').trim();
    const key = raw || 'UNSPECIFIED';
    map.set(key, (map.get(key) || 0) + 1);
  });
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
}

export function aggregateSums<T>(
  items: T[],
  getKey: (item: T) => string | undefined | null,
  getValue: (item: T) => number
): ChartDatum[] {
  const map = new Map<string, number>();
  items.forEach((item) => {
    const raw = (getKey(item) || '').trim();
    const key = raw || 'UNSPECIFIED';
    const val = Number(getValue(item)) || 0;
    map.set(key, (map.get(key) || 0) + val);
  });
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
}

export const ModuleBarChartCard: React.FC<{
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  color?: string;
  colorful?: boolean;
  accent?: ChartAccent;
  valueFormatter?: (v: number) => string;
  allowDecimals?: boolean;
}> = ({
  title,
  subtitle,
  data,
  color = '#0755AD',
  colorful = true,
  accent = 'blue',
  valueFormatter,
  allowDecimals = false
}) => {
  const { t, i18n } = useTranslation();
  const localizedData = React.useMemo(
    () => data.map((d) => ({ ...d, name: translateDomainEnum(d.name, i18n.language) })),
    [data, i18n.language]
  );
  return (
    <ChartCard title={title} subtitle={subtitle} accent={accent}>
      {localizedData.length === 0 || localizedData.every((d) => d.value === 0) ? (
        <div className="h-60 flex items-center justify-center text-xs text-slate-700 dark:text-slate-300">
          {t('common.noData')}
        </div>
      ) : (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={localizedData} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} interval={0} />
              <YAxis
                allowDecimals={allowDecimals}
                tick={{ fontSize: 12 }}
                tickFormatter={valueFormatter ? (v) => valueFormatter(Number(v)) : undefined}
              />
              <Tooltip
                formatter={(val) =>
                  valueFormatter ? valueFormatter(Number(val ?? 0)) : String(val ?? '')
                }
              />
              <Bar
                dataKey="value"
                name={i18n.language === 'en' ? 'Count' : 'ຈຳນວນ'}
                fill={color}
                radius={[5, 5, 0, 0]}
              >
                {colorful &&
                  localizedData.map((entry, idx) => (
                    <Cell
                      key={`${entry.name}-${idx}`}
                      fill={LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length]}
                    />
                  ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
};

export const ModulePieChartCard: React.FC<{
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  accent?: ChartAccent;
  valueFormatter?: (v: number) => string;
}> = ({ title, subtitle, data, accent = 'emerald', valueFormatter }) => {
  const { t, i18n } = useTranslation();
  const localizedData = React.useMemo(
    () => data.map((d) => ({ ...d, name: translateDomainEnum(d.name, i18n.language) })),
    [data, i18n.language]
  );
  return (
    <ChartCard title={title} subtitle={subtitle} accent={accent}>
      {localizedData.length === 0 || localizedData.every((d) => d.value === 0) ? (
        <div className="h-60 flex items-center justify-center text-xs text-slate-700 dark:text-slate-300">
          {t('common.noData')}
        </div>
      ) : (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={localizedData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="48%"
                outerRadius={76}
                label
              >
                {localizedData.map((entry, idx) => (
                  <Cell key={`${entry.name}-${idx}`} fill={LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(val) =>
                  valueFormatter ? valueFormatter(Number(val ?? 0)) : String(val ?? '')
                }
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
};
