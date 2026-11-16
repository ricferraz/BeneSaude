import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Invoice } from '../types';
import {
  calculateMonthlyReceivedRevenueSeries,
  formatCurrency,
  MonthlyReceivedRevenuePoint,
} from '../utils/formatters';
import { BarChart3, AlertCircle } from 'lucide-react';

interface MonthlyRevenueChartWidgetProps {
  invoices: Invoice[];
}

const formatCompactBRL = (value: number): string => {
  if (value === 0) return 'R$ 0';
  if (value >= 1000) {
    const k = value / 1000;
    return `R$ ${k.toLocaleString('pt-BR', {
      minimumFractionDigits: k % 1 === 0 ? 0 : 1,
      maximumFractionDigits: 1,
    })} mil`;
  }
  return `R$ ${value.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyReceivedRevenuePoint }>;
}

const CustomRevenueTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg bg-slate-900 text-white px-3.5 py-2.5 shadow-lg border border-slate-700 text-xs min-w-[240px]">
      <div className="font-bold text-slate-100 border-b border-slate-700 pb-1.5 mb-2">
        {point.fullMonthLabel}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" />
            Mensalidades:
          </span>
          <span className="font-mono font-bold tabular-nums text-sky-300">
            {formatCurrency(point.mensalidadesAmount)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
            Guias Médicas:
          </span>
          <span className="font-mono font-bold tabular-nums text-emerald-300">
            {formatCurrency(point.guidesAmount)}
          </span>
        </div>

        <div className="pt-1.5 mt-1.5 border-t border-slate-700/80 flex items-center justify-between gap-4">
          <span className="text-slate-200 font-semibold">Total Recebido:</span>
          <span className="font-mono font-bold tabular-nums text-white">
            {formatCurrency(point.totalAmount)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-400">Faturas quitadas:</span>
          <span className="font-mono tabular-nums text-slate-200">
            {point.paidCount} ({point.mensalidadesCount} mens. · {point.guidesCount} guias)
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-400">Var. vs. mês anterior:</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              point.variationPercent === null
                ? 'text-slate-400'
                : point.variationPercent > 0
                ? 'text-emerald-400'
                : point.variationPercent < 0
                ? 'text-rose-400'
                : 'text-slate-300'
            }`}
          >
            {point.variationPercent === null
              ? '—'
              : `${point.variationPercent > 0 ? '+' : ''}${point.variationPercent.toLocaleString('pt-BR', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}%`}
          </span>
        </div>
      </div>
    </div>
  );
};

export const MonthlyRevenueChartWidget: React.FC<MonthlyRevenueChartWidgetProps> = ({
  invoices,
}) => {
  const series = useMemo(
    () => calculateMonthlyReceivedRevenueSeries(invoices, 6),
    [invoices]
  );

  const hasPaidRevenue = series.totalPaidCount > 0;

  return (
    <section
      aria-label="Comparativo de Receitas Mensais Recebidas nos Últimos 6 Meses"
      className="p-5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-4"
    >
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-600 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Receitas Recebidas — Comparativo dos Últimos 6 Meses
            </h4>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Faturas efetivamente quitadas (status pago), agrupadas pela data da baixa e separadas entre mensalidades e guias médicas
          </p>
        </div>

        <div className="text-[11px] text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
          Janela: {series.points[0]?.shortLabel} — {series.points[series.points.length - 1]?.shortLabel}
        </div>
      </div>

      {/* Resumo Tabular Horizontal (Elevação Única com Divisores Sutis) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-slate-50/50">
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Total Recebido (6 meses)
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatCurrency(series.totalReceivedAmount)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Mensalidades Pagas
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-sky-700 mt-0.5">
            {formatCurrency(series.totalMensalidadesAmount)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Guias Médicas Pagas
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
            {formatCurrency(series.totalGuidesAmount)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Média Mensal (6 meses)
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatCurrency(series.averageMonthlyAmount)}
          </div>
        </div>
      </div>

      {/* Área do Gráfico Recharts ou Estado Vazio */}
      {!hasPaidRevenue ? (
        <div className="flex flex-col items-center justify-center py-10 px-4 border border-dashed border-slate-200 rounded-lg bg-slate-50/40 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Nenhuma fatura paga registrada nos últimos 6 meses
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Assim que as primeiras mensalidades ou guias médicas tiverem baixa confirmada, o gráfico comparativo exibirá automaticamente a evolução mensal dos recebimentos.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Legenda Discreta e Alinhada */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <div className="flex items-center gap-5">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-sky-600 inline-block" />
                <span className="font-medium text-slate-700">Mensalidades (R$)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                <span className="font-medium text-slate-700">Guias Médicas (R$)</span>
              </div>
            </div>
            <span className="text-slate-500 font-mono tabular-nums">
              {series.totalPaidCount} fatura(s) quitada(s) no período
            </span>
          </div>

          <div className="w-full h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={series.points}
                margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
                barGap={6}
                barCategoryGap="24%"
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactBRL}
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  content={<CustomRevenueTooltip />}
                  cursor={{ fill: '#F1F5F9' }}
                />
                <Bar
                  dataKey="mensalidadesAmount"
                  name="Mensalidades"
                  fill="#0284C7"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="guidesAmount"
                  name="Guias Médicas"
                  fill="#059669"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Rodapé Técnico Discreto */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
        <span>
          Regime de caixa: considera apenas faturas liquidadas (status pago), excluindo cobranças pendentes, vencidas ou canceladas.
        </span>
        {series.fallbackDueDateCount > 0 && (
          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {series.fallbackDueDateCount} registro(s) legado(s) sem data de baixa utilizam o vencimento como referência.
            </span>
          </span>
        )}
      </div>
    </section>
  );
};
