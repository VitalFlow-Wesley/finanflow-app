import { useMemo, useState } from "react";
import { monthLabel } from "./app-shared.js";
import { comOlho } from "./brl.js";
import { DashboardSelect, Empty } from "./app-parts.jsx";
import { mesAtual } from "./mes-atual.js";
import { pontosDaEvolucao } from "./evolucao.js";
import "./evolucao.css";
const OPCOES = [{ value: "1", label: "Mês atual" }, { value: "3", label: "3 meses" }, { value: "6", label: "6 meses" }];
// Abre sempre no mês do calendário (não no mês escolhido em Lançamentos), como o cartão de saldo.
export default function Evolucao({ transactions, proprias, hideValues }) {
  const [period, setPeriod] = useState("1");
  const periodCount = Number(period), mes = mesAtual();
  const { pontos: points, movimentos } = useMemo(() => pontosDaEvolucao(transactions, periodCount, mes, proprias), [transactions, periodCount, mes, proprias]);
  const min = Math.min(0, ...points.map((item) => item.value));
  const max = Math.max(0, ...points.map((item) => item.value));
  const range = Math.max(max - min, 1);
  const compactMoney = comOlho(hideValues, (value) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value));
  const chartPoints = points.map((item, index) => ({ x: 32 + index * (256 / Math.max(points.length - 1, 1)), y: 112 - ((item.value - min) / range) * 88 }));
  const linePath = chartPoints.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    if (index === chartPoints.length - 1) return `${path} Q ${chartPoints[index - 1].x} ${chartPoints[index - 1].y} ${point.x} ${point.y}`;
    const next = chartPoints[index + 1];
    return `${path} Q ${point.x} ${point.y} ${(point.x + next.x) / 2} ${(point.y + next.y) / 2}`;
  }, "");
  const zeroY = 112 - ((0 - min) / range) * 88;
  const areaPath = `${linePath} L 288 ${min < 0 ? zeroY : 122} L 32 ${min < 0 ? zeroY : 122} Z`;
  const currentValue = points.at(-1).value;
  const titulo = periodCount === 1 ? monthLabel(mes) : `Últimos ${period} meses`;

  return (
    <section className="panel monthly-overview">
      <div className="panel-head dashboard-panel-head">
        <div><span className="eyebrow">{titulo}</span><h2>Evolução financeira</h2></div>
        <DashboardSelect compact label="Período do gráfico" value={period} onChange={setPeriod} options={OPCOES} />
      </div>
      {movimentos ? (
        <div className="balance-chart">
          <span className="chart-current">{comOlho(hideValues)(currentValue)}</span>
          <svg viewBox="0 0 300 145" role="img" aria-label={`Evolução financeira: ${titulo.toLowerCase()}`}>
            <defs><clipPath id="chartUp"><rect x="0" y="0" width="300" height={min >= 0 ? 145 : max <= 0 ? 0 : zeroY} /></clipPath><clipPath id="chartDown"><rect x="0" y={min >= 0 ? 145 : max <= 0 ? 0 : zeroY} width="300" height="145" /></clipPath></defs>
            {[24, 68, 112].map((y) => <line key={y} x1="28" y1={y} x2="290" y2={y} className="chart-grid-line" />)}
            <text x="2" y="28" className="chart-value-label">{compactMoney(max)}</text>
            <text x="2" y="72" className="chart-value-label">{compactMoney((max + min) / 2)}</text>
            <text x="2" y="116" className="chart-value-label">{compactMoney(min)}</text>
            <line x1="28" y1="122" x2="290" y2="122" className="chart-axis" />
            {[["up", "chartUp"], ["down", "chartDown"]].map(([tone, clip]) => <g key={tone} clipPath={`url(#${clip})`} className={`chart-${tone}`}><path d={areaPath} className="chart-area" /><path d={linePath} className="chart-line" /></g>)}
            {chartPoints.map((point, index) => (periodCount > 1 || index === chartPoints.length - 1) && <circle key={points[index].key} cx={point.x} cy={point.y} r={index === chartPoints.length - 1 ? "4.6" : "3.4"} className={`${index === chartPoints.length - 1 ? "chart-point chart-point-current" : "chart-point"} ${points[index].value < 0 || (max <= 0 && min < 0) ? "chart-down" : "chart-up"}`} />)}
            {points.map((item, index) => item.label && <text key={item.key} x={chartPoints[index].x} y="139" textAnchor="middle" className="chart-month-label">{item.label}</text>)}
          </svg>
        </div>
      ) : transactions.length
        ? <Empty title={periodCount === 1 ? "Nenhum lançamento neste mês" : "Nenhum lançamento neste período"} text="Escolha outro período acima para ver os meses anteriores." />
        : <Empty title="A evolução aparecerá aqui" text="Cadastre lançamentos para construir seu histórico financeiro real." />}
    </section>
  );
}
