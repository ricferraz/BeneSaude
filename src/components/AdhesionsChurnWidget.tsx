import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Client } from '../types';
import {
  calculateMonthlyAdhesionsAndChurn,
  MonthlyAdhesionChurnPoint,
} from '../utils/formatters';
import { TrendingUp, UserPlus, AlertCircle } from 'lucide-react';

interface AdhesionsChurnWidgetProps {
  clients: Client[];
  onOpenNewClient: () => void;
  canCreateClient?: boolean;
}

const formatPercentPTBR = (value: number): string => {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyAdhesionChurnPoint }>;
}

const CustomChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg bg-slate-900 text-white px-3.5 py-2.5 shadow-lg border border-slate-700 text-xs min-w-[215px]">
      <div className="font-bold text-slate-100 border-b border-slate-700 pb-1.5 mb-2">
        {point.fullMonthLabel}
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" />
            Novas Adesões:
          </span>
          <span className="font-mono font-bold tabular-nums text-sky-300">
            {point.newAdhesions}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
            Cancelamentos:
          </span>
          <span className="font-mono font-bold tabular-nums text-rose-300">
            {point.cancellations}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Taxa de Churn:</span>
          <span className="font-mono font-bold tabular-nums text-rose-400">
            {formatPercentPTBR(point.churnRate)}
          </span>
        </div>

        <div className="pt-1.5 mt-1.5 border-t border-slate-700/80 flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-400">Base ativa inicial:</span>
          <span className="font-mono tabular-nums text-slate-200">
            {point.startingActiveBase}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-400">Saldo líquido no mês:</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              point.netGrowth > 0
                ? 'text-emerald-400'
                : point.netGrowth < 0
                ? 'text-rose-400'
                : 'text-slate-300'
            }`}
          >
            {point.netGrowth > 0 ? `+${point.netGrowth}` : point.netGrowth}
          </span>
        </div>
      </div>
    </div>
  );
};

export const AdhesionsChurnWidget: React.FC<AdhesionsChurnWidgetProps> = ({
  clients,
  onOpenNewClient,
  canCreateClient = true,
}) => {
  const [monthsRange, setMonthsRange] = useState<6 | 12>(6);

  const series = useMemo(
    () => calculateMonthlyAdhesionsAndChurn(clients, monthsRange),
    [clients, monthsRange]
  );

  const hasConveniados = series.totalConveniadosCount > 0;

  return (
    <section
      aria-label="Evolução Mensal de Adesões e Taxa de Cancelamento"
      className="p-5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-4"
    >
      {/* Cabeçalho com Título e Seletor 6M / 12M */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-sky-600 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Evolução Mensal de Adesões & Churn Rate
            </h4>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Novas adesões de clientes conveniados vs. taxa mensal de cancelamento sobre a base ativa inicial
          </p>
        </div>

        <div
          role="group"
          aria-label="Período do gráfico"
          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            onClick={() => setMonthsRange(6)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              monthsRange === 6
                ? 'bg-white text-sky-700 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Últimos 6 meses
          </button>
          <button
            type="button"
            onClick={() => setMonthsRange(12)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              monthsRange === 12
                ? 'bg-white text-sky-700 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Últimos 12 meses
          </button>
        </div>
      </div>

      {/* Resumo Tabular Horizontal (Elevação Única com Divisores Sutis) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-slate-50/50">
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Adesões ({monthsRange} meses)
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-sky-700 mt-0.5">
            {series.totalAdhesions}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Cancelamentos ({monthsRange} meses)
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-rose-700 mt-0.5">
            {series.totalCancellations}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Saldo Líquido
          </div>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              series.totalNetGrowth > 0
                ? 'text-emerald-700'
                : series.totalNetGrowth < 0
                ? 'text-rose-700'
                : 'text-slate-700'
            }`}
          >
            {series.totalNetGrowth > 0
              ? `+${series.totalNetGrowth}`
              : series.totalNetGrowth}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Churn Médio Mensal
          </div>
          <div
            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
              series.averageChurnRate > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {formatPercentPTBR(series.averageChurnRate)}
          </div>
        </div>
      </div>

      {/* Área do Gráfico Recharts ou Estado Vazio */}
      {!hasConveniados ? (
        <div className="flex flex-col items-center justify-center py-10 px-4 border border-dashed border-slate-200 rounded-lg bg-slate-50/40 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Nenhum cliente conveniado cadastrado para compor a série histórica
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            As barras de novas adesões e a curva de taxa de cancelamento são exibidas automaticamente conforme novos contratos conveniados forem registrados.
          </p>
          {canCreateClient && (
            <button
              type="button"
              onClick={onOpenNewClient}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Cadastrar Primeiro Conveniado</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Legenda Discreta e Alinhada */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <div className="flex items-center gap-5">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-sky-600 inline-block" />
                <span className="font-medium text-slate-700">Novas Adesões (qtd.)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-red-600 inline-block relative">
                  <span className="w-2 h-2 rounded-full bg-red-600 absolute -top-[3px] left-1" />
                </span>
                <span className="font-medium text-slate-700">Taxa de Churn (%)</span>
              </div>
            </div>
            <span className="text-slate-400 font-mono tabular-nums">
              Base monitorada: {series.totalConveniadosCount} conveniado(s)
            </span>
          </div>

          <div className="w-full h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={series.points}
                margin={{ top: 10, right: 8, left: -14, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  allowDecimals={false}
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={42}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, (dataMax: number) => Math.max(5, Math.ceil(dataMax * 1.25))]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: '#DC2626', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={46}
                />
                <Tooltip
                  content={<CustomChartTooltip />}
                  cursor={{ fill: '#F1F5F9' }}
                />
                <Bar
                  yAxisId="left"
                  dataKey="newAdhesions"
                  name="Novas Adesões"
                  fill="#0284C7"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="churnRate"
                  name="Taxa de Churn (%)"
                  stroke="#DC2626"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#DC2626', stroke: '#FFFFFF', strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: '#DC2626', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Rodapé Técnico Discreto */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
        <span>
          Churn (%) = (Cancelamentos no mês ÷ Base ativa no início do mês) × 100 · Exclui atendimentos particulares.
        </span>
        {series.legacyCancelledWithoutDate > 0 && (
          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {series.legacyCancelledWithoutDate} cancelamento(s) anterior(es) sem data registrada não entram na curva histórica.
            </span>
          </span>
        )}
      </div>
    </section>
  );
};
