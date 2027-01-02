import { buildSeriesTotals, transactionSeriesKey } from "./transaction-series.js";
import SegurarBotao from "./SegurarBotao.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import MoneyInput from "./MoneyInput.jsx";
import { csvRows } from "./csv.js";
import { comOlho } from "./brl.js";
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ArrowLeft, Copy, Mic, Mail, Plus, Ellipsis, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, BarChart3, CalendarClock, CalendarDays, Camera, ChartPie, Check, ChevronDown, CircleDollarSign, CreditCard, Database, Download, Eye, EyeOff, FileDown, FileText, Fuel, HandCoins, Heart, HeartHandshake, History, House, LockKeyhole, LogOut, Megaphone, MonitorSmartphone, Music2, Printer, ReceiptText, RotateCcw, Server, Settings, ShieldCheck, ShoppingCart, Smartphone, Sparkles, Trash2, TrendingUp, UserRound, Utensils, Wallet, X } from "lucide-react";
import { calculateSummary, calculateReportBalances, isMealTransaction } from "./finance.js";
import { faturasAPagar } from "./fatura-core.js";
import { createTransactionForm, localToday } from "./form-state.js";
import { DEFAULT_REMINDER_DAYS, REMINDER_OPTIONS, digestText, dueNotices, alreadyNotifiedToday, markNotified, weekSummary, weekSummaryText } from "./due-notices.js";
import { duplicateToForm, findLikelyDuplicate, frequentTemplates, lastTransaction, suggestFromHistory, templateToForm } from "./quick-entry.js";
import { getCoupleMenuState } from "./space-menu.js";
import OrionBrand from "./OrionBrand.jsx";
import PurchaseCheck from "./PurchaseCheck.jsx";
import { MentorDividas, MentorLimites, MentorMetas, MentorResumo } from "./Mentor.jsx";
import { lerPlano, noVermelho, reais, retrato, textoDoPlano } from "./mentor.js";
import RelatorioCompleto from "./RelatorioCompleto.jsx";
import Bloqueio from "./Bloqueio.jsx";
import "./planejar-compra.css";
import "./telas-escuras.css";
import "./planejamento-relatorios.css";
import { Avatar, ConfirmationModal, DashboardSelect, Empty, PasswordInput, PlanningGuard, DebtPlanPage, DebtPlanReport } from "./app-parts.jsx";
import { API_URL, MAX_MONEY, countLabel, currentMonthKey, money, moneyOrWaiting, monthDate, monthLabel, api, today, isAnyTransfer } from "./app-shared.js";
import { accountOptions, defaultAccountId } from "./account-balances.js";
import { flashSaved, pause, useSaved } from "./saved-flash.js";
import { findSimilarTransaction, parseReceiptText, pdfFirstPageToImage, prepareReceiptImage } from "./receipt-ocr.js";
import balanceWalletIcon from "./assets/financial-icons/balance-wallet.webp";
import incomeWalletIcon from "./assets/financial-icons/income-wallet.webp";
import commitmentsCalendarIcon from "./assets/financial-icons/commitments-calendar.webp";
import safeShieldIcon from "./assets/financial-icons/safe-shield.webp";
// `bloqueio` (plano sem relatórios completos): só o básico do mês atual, com o cartão que diz como liberar o resto.
export function Relatorios({ bloqueio, spaceId, transactions, selectedMonthKey: mesEscolhido, activeMode, summary, reserve, cards = [], relatorioId, abrirRelatorio, hideValues }) {
  const money = comOlho(hideValues);
  const selectedMonthKey = bloqueio ? currentMonthKey : mesEscolhido;
  const [debtReportState, setDebtReportState] = useState(null);
  const [erroPlanilha, setErroPlanilha] = useState("");
  const [pdfWaited, setPdfWaited] = useState(false);
  useEffect(() => { setPdfWaited(false); const timer = window.setTimeout(() => setPdfWaited(true), 8000); return () => window.clearTimeout(timer); }, [spaceId]);
  const planState = debtReportState?.spaceId === String(spaceId) ? debtReportState : null;
  // O PDF nunca fica preso esperando o plano de dívidas: libera quando ele carrega, falha ou passa de 8 s (o plano sai só se estiver pronto).
  const pdfReady = Boolean(planState?.ready || planState?.failed || pdfWaited);
  const [periodoEscolhido, setPeriodMonths] = useState(1); // abre no mes atual; 3/6 so se a pessoa escolher
  const periodMonths = bloqueio ? 1 : periodoEscolhido;
  const periodOptions = [{ value: "1", label: "Mês atual" }, { value: "3", label: "3 meses" }, { value: "6", label: "6 meses" }];
  const monthNumber = (key) => { const [year, month] = String(key).split("-").map(Number); return (year * 12) + month - 1; };
  const endMonth = monthNumber(selectedMonthKey);
  const startMonth = endMonth - periodMonths + 1;
  const previousStart = startMonth - periodMonths;
  const inRange = (item, start, end) => { const value = monthNumber(String(item.date || "").slice(0, 7)); return value >= start && value <= end; };
  const realized = transactions.filter((item) => item.status === "pago" && item.type !== "meta" && !isAnyTransfer(item) && !isMealTransaction(item) && inRange(item, startMonth, endMonth));
  const previous = transactions.filter((item) => item.status === "pago" && item.type !== "meta" && !isAnyTransfer(item) && !isMealTransaction(item) && inRange(item, previousStart, startMonth - 1));
  const pending = [...transactions.filter((item) => !item.cardId), ...faturasAPagar(cards)].filter((item) => item.status !== "pago" && !isMealTransaction(item) && inRange(item, startMonth, endMonth));
  const totals = (items) => items.reduce((result, item) => {
    const amount = Number(item.amount || 0);
    if (item.type === "receita") result.income += amount;
    if (item.type === "despesa") result.expenses += amount;
    if (item.type === "divida") result.debt += amount;
    return result;
  }, { income: 0, expenses: 0, debt: 0 });
  const currentTotals = totals(realized);
  const previousTotals = totals(previous);
  const net = Math.round((currentTotals.income - currentTotals.expenses - currentTotals.debt) * 100) / 100;
  const previousNet = Math.round((previousTotals.income - previousTotals.expenses - previousTotals.debt) * 100) / 100;
  const change = previousNet === 0 ? null : ((net - previousNet) / Math.abs(previousNet)) * 100;
  const categories = Array.from(realized.reduce((map, item) => {
    if (item.type === "receita") return map;
    const category = item.category || "Outro";
    map.set(category, (map.get(category) || 0) + Number(item.amount || 0));
    return map;
  }, new Map())).map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  const maxCategory = Math.max(1, ...categories.map((item) => item.amount));
  const evolution = Array.from({ length: periodMonths }, (_, index) => {
    const absolute = startMonth + index;
    const year = Math.floor(absolute / 12);
    const month = (absolute % 12) + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const values = totals(realized.filter((item) => String(item.date || "").slice(0, 7) === key));
    return { key, label: monthLabel(key, "short"), income: values.income, outflow: values.expenses + values.debt, net: values.income - values.expenses - values.debt };
  });
  const maxEvolution = Math.max(1, ...evolution.flatMap((item) => [item.income, item.outflow]));
  const largestExpenses = realized.filter((item) => item.type !== "receita").sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0)).slice(0, 5);
  const people = Array.from(realized.reduce((map, item) => {
    const name = String(item.responsibleName || "Casal").trim() || "Casal";
    const current = map.get(name) || { name, income: 0, outflow: 0 };
    if (item.type === "receita") current.income += Number(item.amount || 0); else current.outflow += Number(item.amount || 0);
    map.set(name, current);
    return map;
  }, new Map()).values());
  const periodLabel = periodMonths === 1 ? monthLabel(selectedMonthKey) : `${monthLabel(evolution[0].key, "short")} a ${monthLabel(selectedMonthKey, "short")}`;
  const totalOutflow = currentTotals.expenses + currentTotals.debt;
  const pendingTotal = pending.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const firstReportMonth = evolution[0].key;
  const { initialBalance, finalBalance, safeBalance, mealBalance, savedInPeriod } = calculateReportBalances(summary?.baseBalance || 0, transactions, reserve, firstReportMonth, selectedMonthKey, cards);
  const expenseRatio = currentTotals.income > 0 ? (totalOutflow / currentTotals.income) * 100 : null;
  const topCategory = categories[0] || null;
  const generatedAt = new Date().toLocaleString("pt-BR");
  const categoryColors = ["#079365", "#f3a62b", "#ef6b62", "#3978d4", "#8b61cc", "#36b7a0", "#cf5fa8"];
  let categoryCursor = 0;
  const categoryGradient = categories.length && totalOutflow > 0 ? `conic-gradient(${categories.slice(0, 7).map((item, index) => { const start = categoryCursor; categoryCursor += (item.amount / totalOutflow) * 100; return `${categoryColors[index]} ${start}% ${categoryCursor}%`; }).join(",")})` : "#edf4f0";
  const chartNets = evolution.map((item) => item.net);
  const chartMax = Math.max(0, ...chartNets);
  const chartMin = Math.min(0, ...chartNets);
  const chartRange = Math.max(chartMax - chartMin, 1);
  const chartY = (value) => 108 - ((value - chartMin) / chartRange) * 84;
  const chartX = (index) => (evolution.length === 1 ? 160 : 32 + (index * 256) / (evolution.length - 1));
  const chartZero = chartY(0);
  const chartPath = chartNets.map((value, index) => `${index ? "L" : "M"} ${chartX(index)} ${chartY(value)}`).join(" ");
  const chartCompact = comOlho(hideValues, (value) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value));

  // Os lançamentos da planilha vêm do servidor, que confere o plano.
  async function exportCsv() {
    setErroPlanilha("");
    const { itens } = await api(`/api/spaces/${spaceId}/report-export?de=${firstReportMonth}&ate=${selectedMonthKey}`);
    const rows = [["Data", "Tipo", "Descrição", "Categoria", "Responsável", "Status", "Origem do saldo", "Valor"], ...itens.map((item) => [item.date, item.type, item.description, item.category, item.responsibleName || "", item.status, isMealTransaction(item) ? "Vale-refeição" : "Conta principal", Number(item.amount || 0).toFixed(2).replace(".", ",")])];
    const csv = csvRows(rows);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    link.download = `finanflow-relatorio-${selectedMonthKey}-${periodMonths}m.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  const totaisPagos = <>
        <article className="report-kpi income"><span>Receitas recebidas</span><strong>{money(currentTotals.income)}</strong><small>{countLabel(realized.filter((item) => item.type === "receita").length,"lançamento","lançamentos")}</small></article>
        <article className="report-kpi expense"><span>Despesas pagas</span><strong>{money(currentTotals.expenses)}</strong><small>{countLabel(realized.filter((item) => item.type === "despesa").length,"lançamento","lançamentos")}</small></article>
        {currentTotals.debt > 0 && <article className="report-kpi debt"><span>Dívidas pagas</span><strong>{money(currentTotals.debt)}</strong><small>{countLabel(realized.filter((item) => item.type === "divida").length,"lançamento","lançamentos")}</small></article>}
  </>;
  const cartaoCategorias = <article className="panel report-categories"><div className="report-section-head"><div><span className="eyebrow">Distribuição</span><h2>Gastos por categoria</h2></div><small>{money(totalOutflow)}</small></div>{categories.length ? <div className="report-category-layout"><div className="report-donut" style={{background:categoryGradient}}><span><small>Total</small><strong>{money(totalOutflow)}</strong></span></div><div className="category-report-list">{categories.slice(0, 7).map((item,index) => <div key={item.name}><span><strong><i style={{background:categoryColors[index]}}/>{item.name}</strong><em>{((item.amount/totalOutflow)*100).toFixed(0)}% · {money(item.amount)}</em></span></div>)}</div></div> : <Empty title="Nenhum gasto realizado" text="As categorias aparecerão aqui quando houver despesas pagas." />}</article>;
  if (bloqueio) {
    const verPlanos = () => document.querySelector(".reports-page .bloqueio")?.scrollIntoView({ block: "center", behavior: "smooth" });
    return <section className="reports-page">
      <header className="reports-toolbar">
        <div><span className="eyebrow">Relatório básico</span><h2>Relatórios</h2></div>
        <div className="reports-actions">
          {["Planilha", "PDF"].map((nome) => <button type="button" key={nome} className="report-action secondary com-cadeado" aria-label={`${nome}: disponível nos planos Plus e Premium`} onClick={verPlanos}><LockKeyhole size={16} aria-hidden="true" />{nome}</button>)}
        </div>
      </header>
      <p className="relatorio-basico">Relatório básico de <strong>{periodLabel}</strong>. O completo e a exportação estão nos planos Plus e Premium.</p>
      <section className="report-summary-grid">
        {totaisPagos}
        <article className={`report-kpi balance ${net < 0 ? "negative" : ""}`}><span>Resultado do mês</span><strong>{money(net)}</strong><small>Receitas menos saídas pagas</small></article>
      </section>
      <section className="reports-grid report-secondary-grid">
        {cartaoCategorias}
        <Bloqueio {...bloqueio} onInicio={undefined} recurso="relatorios" />
      </section>
    </section>;
  }

  return (
    <section className="reports-page">
      <header className="report-print-header">
        <div className="report-brand"><span className="report-brand-mark">≋</span><span><strong>FinanFlow</strong><small>Sua vida financeira em equilíbrio</small></span></div>
        <div><strong>RELATÓRIO FINANCEIRO</strong><small>Planejar hoje. Conquistar amanhã.</small></div>
      </header>
      <header className="reports-toolbar">
        <div><span className="eyebrow">Análise financeira</span><h2>Relatórios</h2><p>{activeMode === "couple" ? "Visão compartilhada, com cada lançamento identificado." : "Uma visão clara das suas finanças pessoais."}</p></div>
        <div className="reports-actions">
          <DashboardSelect compact label="Período do relatório" value={String(periodMonths)} onChange={(value) => setPeriodMonths(Number(value))} options={periodOptions} />
          <BotaoAcao className="report-action secondary" fazendo="Baixando..." pronto={<><Check size={16} />Baixada</>} fazer={exportCsv} onErro={setErroPlanilha}><FileDown size={16} />Planilha</BotaoAcao>
          <button type="button" className="report-action" disabled={!pdfReady} onClick={() => window.print()}><Printer size={16} />{pdfReady ? "PDF" : "Preparando PDF..."}</button>
        </div>
      </header>
      {erroPlanilha && <p className="form-error" role="alert">{erroPlanilha}</p>}
      <RelatorioCompleto id={relatorioId} abrir={abrirRelatorio} hideValues={hideValues} />

      <div className="report-meta-grid">
        <div className="report-period"><CalendarDays size={16} /><span>Período analisado</span><strong>{periodLabel}</strong></div>
        <div className="report-period"><CalendarDays size={16} /><span>Gerado em</span><strong>{generatedAt}</strong></div>
        <div className="report-period"><UserRound size={16} /><span>Espaço</span><strong>{activeMode === "couple" ? "Casal" : "Individual"}</strong></div>
      </div>
      <p className="report-funds-note">Fluxo da conta principal. Vale-refeição ao fim do período: <strong>{money(mealBalance)}</strong>. Dinheiro separado em metas no período: <strong>{money(savedInPeriod)}</strong>.</p>
      <div className="report-executive-title"><span><BarChart3 size={18}/></span><div><h2>Resumo executivo</h2><small>Principais números do período</small></div></div>
      <section className="report-summary-grid">
        {totaisPagos}
        <article className={`report-kpi balance ${net < 0 ? "negative" : ""}`}><span>Resultado do período</span><strong>{money(net)}</strong><small>{change === null ? "Sem período anterior para comparar" : `${change >= 0 ? "+" : ""}${change.toFixed(1).replace(".", ",")}% sobre o período anterior`}</small></article>
        <article className="report-kpi neutral"><span>Saldo inicial</span><strong>{money(initialBalance)}</strong><small>No início do período</small></article>
        <article className="report-kpi income"><span>Saldo final</span><strong>{money(finalBalance)}</strong><small>Ao final do período</small></article>
        <article className="report-kpi pending"><span>Compromissos pendentes</span><strong>{money(pendingTotal)}</strong><small>{countLabel(pending.length,"lançamento pendente","lançamentos pendentes")}</small></article>
        <article className={`report-kpi safe ${safeBalance < 0 ? "negative" : ""}`}><span>Disponível após compromissos</span><strong>{money(safeBalance)}</strong><small>Após compromissos e reserva de {money(reserve)}</small></article>
      </section>

      {activeMode === "couple" && <section className="panel report-people"><div className="report-section-head"><div><span className="eyebrow">Modo casal</span><h2>Movimentações por pessoa</h2></div><small>Somas combinadas no resumo acima</small></div>{people.length ? <div className="report-people-grid">{people.map((person) => <article key={person.name}><span className="contributor-avatar">{person.name.slice(0, 1).toUpperCase()}</span><strong>{person.name.split(/\s+/)[0]}</strong><dl><div><dt>Receitas</dt><dd>{money(person.income)}</dd></div><div><dt>Saídas</dt><dd>{money(person.outflow)}</dd></div><div><dt>Resultado líquido</dt><dd className={person.income - person.outflow < 0 ? "negative" : ""}>{money(person.income - person.outflow)}</dd></div><div><dt>Participação nas saídas</dt><dd>{totalOutflow ? `${((person.outflow / totalOutflow) * 100).toFixed(1).replace(".", ",")}%` : "0%"}</dd></div></dl></article>)}</div> : <Empty title="Ainda não há movimentações do casal" text="Os lançamentos de cada pessoa aparecerão separados aqui." />}</section>}

      <section className="reports-grid report-primary-charts">
        <article className="panel report-line-card"><div className="report-section-head"><div><span className="eyebrow">Evolução financeira</span><h2>Resultado ao longo do período</h2></div><small>Receitas menos saídas</small></div>{realized.length ? <svg className="report-line-chart" viewBox="0 0 300 145" role="img" aria-label="Gráfico de evolução do resultado: verde acima de zero, vermelho abaixo"><defs><clipPath id="rptUp"><rect x="0" y="0" width="300" height={chartZero} /></clipPath><clipPath id="rptDown"><rect x="0" y={chartZero} width="300" height="145" /></clipPath></defs><path d="M28 24H292 M28 66H292 M28 108H292" className="report-chart-grid" /><line x1="28" y1={chartZero} x2="292" y2={chartZero} className="report-chart-zero" /><text x="2" y="27" className="report-chart-label">{chartCompact(chartMax)}</text><text x="2" y="111" className="report-chart-label">{chartCompact(chartMin)}</text>{[["up", "rptUp"], ["down", "rptDown"]].map(([tone, clip]) => <g key={tone} clipPath={`url(#${clip})`} className={`report-chart-${tone}`}><path d={chartPath} className="report-chart-trace" />{evolution.map((item, index) => <circle key={item.key} cx={chartX(index)} cy={chartY(item.net)} r="3.6" />)}</g>)}{evolution.map((item, index) => <text key={item.key} x={chartX(index)} y="136" textAnchor="middle" className="report-chart-month">{item.label.split(" ")[0]}</text>)}</svg> : <Empty title="Sem dados para este período" text="A evolução aparecerá conforme houver lançamentos." />}</article>

        <article className="panel report-evolution"><div className="report-section-head"><div><span className="eyebrow">Comparativo mensal</span><h2>Receitas x despesas</h2></div><small>Valores realizados</small></div>{realized.length ? <div className="report-bars">{evolution.map((item) => <div className="report-month" key={item.key}><div className="report-bar-pair"><i className="income" style={{ height: `${Math.max(4, (item.income / maxEvolution) * 100)}%` }} title={`Receitas: ${money(item.income)}`} /><i className="outflow" style={{ height: `${Math.max(4, (item.outflow / maxEvolution) * 100)}%` }} title={`Saídas: ${money(item.outflow)}`} /></div><strong>{item.label.split(" ")[0]}</strong><small className={item.net < 0 ? "negative" : ""}>{money(item.net).replace("\u00a0", " ")}</small></div>)}</div> : <Empty title="Sem dados para este período" text="Os gráficos serão formados conforme você registrar lançamentos." />}</article>
      </section>
      <section className={`report-result-banner ${net < 0 ? "negative" : ""}`}><TrendingUp size={25}/><div><strong>{net < 0 ? "O período fechou negativo" : "O período fechou positivo"}</strong><p>O resultado entre receitas recebidas e saídas pagas foi de {money(net)}.</p></div><span>{money(net)}</span></section>

      <section className="reports-grid report-secondary-grid">

        {cartaoCategorias}

        <article className="panel report-largest"><div className="report-section-head"><div><span className="eyebrow">Destaques</span><h2>Maiores saídas</h2></div><small>Top 5 do período</small></div>{largestExpenses.length ? <div className="largest-expense-list">{largestExpenses.map((item, index) => <div key={item._id || `${item.date}-${index}`}><span className="expense-rank">{index + 1}</span><span><strong>{item.description}</strong><small>{activeMode === "couple" && `${item.responsibleName || "Casal"} · `}{item.category}</small></span><em>{money(item.amount)}</em></div>)}</div> : <Empty title="Nenhuma saída registrada" text="Despesas e dívidas pagas aparecerão nesta lista." />}</article>

        <article className="panel report-comparison"><div className="report-section-head"><div><span className="eyebrow">Comparativo</span><h2>Período anterior</h2></div><small>{periodMonths === 1 ? "mês anterior" : `${periodMonths} meses anteriores`}</small></div>{previous.length ? <div className="comparison-list"><DataRow label="Receitas anteriores" description="Entradas do período anterior" value={money(previousTotals.income)} /><DataRow label="Saídas anteriores" description="Despesas e dívidas anteriores" value={money(previousTotals.expenses + previousTotals.debt)} /><DataRow label="Resultado anterior" description="Balanço do período anterior" value={money(previousNet)} /><DataRow label="Diferença para o período atual" description="Resultado atual menos o anterior" value={money(net - previousNet)} /></div> : <p className="report-empty-line">Sem lançamentos no período anterior para comparar.</p>}</article>
        {pending.length ? <article className="panel report-pending-card"><div className="report-section-head"><div><span className="eyebrow">Situação atual</span><h2>Pendências e compromissos</h2></div><small>{countLabel(pending.length,"item","itens")}</small></div><div className={pendingTotal > 0 ? "pending-summary alert" : "pending-summary"}><ReceiptText size={28}/><strong>{money(pendingTotal)}</strong><p>{pendingTotal > 0 ? "Valor total que ainda aguarda pagamento ou recebimento." : "Parabéns! Você não possui compromissos pendentes no período."}</p></div></article> : <article className="panel report-pending-card"><div className="report-section-head"><div><span className="eyebrow">Situação atual</span><h2>Pendências e compromissos</h2></div></div><p className="report-empty-line">Nada pendente neste período.</p></article>}
      </section>
      <section className="panel report-insights"><div className="report-section-head"><div><span className="eyebrow">Leitura inteligente</span><h2>Insights do período</h2></div><small>Gerados somente com seus dados</small></div><div className="report-insight-grid"><article className={net < 0 ? "negative" : "positive"}><strong>{net < 0 ? "Período negativo" : "Período positivo"}</strong><p>O resultado financeiro foi de {money(net)} no período.</p></article><article className="orange"><strong>Peso das despesas</strong><p>{expenseRatio === null ? "Não houve receitas recebidas para calcular a proporção." : `As saídas representam ${expenseRatio.toFixed(1).replace(".", ",")}% das receitas.`}</p></article><article className="blue"><strong>Maior categoria</strong><p>{topCategory ? `${topCategory.name} concentrou ${((topCategory.amount / totalOutflow) * 100).toFixed(0)}% dos gastos (${money(topCategory.amount)}).` : "Não houve gastos pagos por categoria."}</p></article><article className={pendingTotal > 0 ? "orange" : "positive"}><strong>Pendências</strong><p>{pendingTotal > 0 ? `${money(pendingTotal)} ainda aguardam pagamento ou recebimento.` : "Não há compromissos pendentes no período."}</p></article></div></section>
      <DebtPlanReport hideValues={hideValues} key={spaceId} api={api} spaceId={spaceId} onReady={setDebtReportState} />
      <footer className="report-print-footer"><span>https://vitalflow.ia.br</span><strong>FinanFlow · organização financeira com tranquilidade</strong><span>{generatedAt}</span></footer>
    </section>
  );
}

export function Planejamento({ monthKey, onMonth, monthChoices = [], openDebtPlan, api, spaceId, summary, hasData, buyForm, setBuyForm, purchasePlans, savePurchasePlan, deletePurchasePlan, transactions, goalForm, setGoalForm, saveGoal, editGoal, deleteGoal, editingGoalId, cancelGoalEdit, loading, activeMode, currentUserId, reserve, cards = [], hideValues, onToggleHide, proprias, reload, onComprar }) {
  const money = comOlho(hideValues), ouAguardando = comOlho(hideValues, moneyOrWaiting);
  // O mentor usa limites e dívidas na mesma conta: só calcula com os dois carregados, para não prometer a mesma sobra duas vezes.
  const [limits, setLimits] = useState(null), [dividas, setDividas] = useState(null), [erroDividas, setErroDividas] = useState(""), [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let alive = true;
    setLimits(null);
    api(`/api/spaces/${spaceId}/category-limits`).then((data) => { if (alive) setLimits(Array.isArray(data?.limits) ? data.limits : []); }).catch(() => { if (alive) setLimits([]); });
    return () => { alive = false; };
  }, [api, spaceId]);
  useEffect(() => {
    let alive = true;
    setDividas(null); setErroDividas("");
    api(`/api/spaces/${spaceId}/debt-plan`).then((data) => { if (alive) setDividas(data); }).catch((failure) => { if (alive) setErroDividas(failure.message); });
    return () => { alive = false; };
  }, [api, spaceId, tentativa]);
  const r = useMemo(() => (hasData && limits && dividas ? retrato({ transactions, limits, plans: purchasePlans, dividas, balance: summary.balance, free: summary.free, today, fora: proprias }) : null), [hasData, limits, dividas, transactions, purchasePlans, summary.balance, summary.free, proprias]);
  // Dívidas: só no vermelho. Depois de aberta, a parte fica até sair da tela, para a pessoa ver o "Parabéns" ao quitar a última.
  const vermelho = Boolean(dividas) && noVermelho({ balance: summary.balance, dividas });
  const [abertas, setAbertas] = useState("");
  useEffect(() => { if (vermelho) setAbertas(spaceId); }, [vermelho, spaceId]);
  const mostraDividas = Boolean(dividas) && String(dividas.spaceId ?? spaceId) === String(spaceId) && (vermelho || abertas === spaceId);
  const irPara = (alvo) => document.querySelector(alvo)?.scrollIntoView({ block: "start" });
  const [pedidoLimite, setPedidoLimite] = useState(null);

  async function salvarLimite(category, limit) {
    const data = await api(`/api/spaces/${spaceId}/category-limits`, { method: "PUT", body: JSON.stringify({ category, limit }) });
    setLimits((current) => [...(current || []).filter((item) => item.category !== data.limit.category), data.limit]);
  }
  async function aceitarLimites(cortes) { for (const corte of cortes) await salvarLimite(corte.nome, reais(corte.sugerido)); }
  // Plano aceito: fica escrito na meta (existente ou nova) e os cortes viram limites. Repetir o toque depois de uma falha não duplica nada.
  async function aceitarMeta({ meta, nome, alvo, porMes, ate, cortes, separar }) {
    const notes = [textoDoPlano(porMes, ate), String(meta?.notes || "").replace(/Plano do mentor: guardar .*? até \d{2}\/\d{4}\.?/, "").trim()].filter(Boolean).join(" ").slice(0, 300);
    const body = { type: "meta", description: meta?.description || nome, amount: meta ? Number(meta.amount) : reais(separar), goalTarget: reais(alvo), date: meta?.date || today, category: "Planejamento", status: "pago", recurrence: "none", installmentCount: 1, accountId: meta?.accountId || null, notes, ...(meta ? { responsibleName: meta.responsibleName } : {}) };
    await aceitarLimites(cortes);
    await api(`/api/spaces/${spaceId}/transactions${meta ? `/${meta._id}` : ""}`, { method: meta ? "PUT" : "POST", body: JSON.stringify(body) });
    await reload();
  }
  async function aceitarDividas(mutate, plano) {
    await aceitarLimites(plano.cortes);
    if (!(await mutate("/debt-plan", { strategy: plano.estrategia, monthlyPaymentAmount: reais(plano.valor).toFixed(2), generate: true }, "PUT"))) throw new Error("Não foi possível salvar o plano das dívidas. Tente novamente.");
  }
  // "Guardar pra comprar": abre a meta já preenchida. Só vira meta quando a pessoa tocar em Separar dinheiro.
  const [preenchida, setPreenchida] = useState(false);
  function guardarPraComprar({ item, total, porMes, ate }) {
    cancelGoalEdit();
    const agora = Math.min(reais(porMes), Math.max(0, Number(summary.free || 0)));
    setGoalForm({ description: item, target: String(total), amount: agora > 0 ? agora.toFixed(2) : "", notes: textoDoPlano(porMes, ate) });
    setPreenchida(true); setGoalFormOpen(true);
    requestAnimationFrame(() => irPara("#metas-reservas"));
  }
  const goals = transactions.filter((item) => item.type === "meta" && item.status === "pago");
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const savedGoal = useSaved("goal");
  const formVisible = goalFormOpen || Boolean(editingGoalId);
  const receitas = Number(summary.received || 0) + Number(summary.income || 0);
  const despesas = Number(summary.paidExpenses || 0) + Number(summary.expenses || 0) + Number(summary.cardExpenses || 0) + Number(summary.paidDebt || 0) + Number(summary.debt || 0);
  const sobra = receitas - despesas;
  const sobraPct = receitas > 0 ? Math.max(0, Math.min(100, (sobra / receitas) * 100)) : 0;
  return (
    <>
      <div className="plan-month"><button type="button" className="plan-olho" onClick={onToggleHide} aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"} title={hideValues ? "Mostrar valores" : "Ocultar valores"}>{hideValues ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button><DashboardSelect compact label="Mês do planejamento" icon={CalendarDays} value={monthKey} onChange={onMonth} options={monthChoices} /></div>
      <section id="metas-reservas" className="panel planning-wallet">
        <div className="panel-head">
          <div><h2>Metas e reservas</h2><p>Valores separados deixam a conta principal, mas continuam sendo seus.</p></div>
          {!formVisible && <button type="button" className="text-action" onClick={() => setGoalFormOpen(true)}>Nova meta</button>}
        </div>
        {formVisible && <form className="goal-form" onSubmit={async (event) => { if (!(await saveGoal(event))) return; await pause(900); cancelGoalEdit(); setGoalFormOpen(false); setPreenchida(false); }}>
          {preenchida && !editingGoalId && <p className="plan-preview" role="status">Preenchido pelo mentor. Confira e toque em Separar dinheiro.</p>}
          <label>Nome da meta<input value={goalForm.description} onChange={(event) => setGoalForm({ ...goalForm, description: event.target.value })} placeholder="Ex: reserva, viagem, casa" maxLength={160} required /></label>
          <label>Valor da meta<MoneyInput value={goalForm.target ?? ""} onValue={(target) => setGoalForm({ ...goalForm, target })} /></label>
          <label>Valor a separar<MoneyInput value={goalForm.amount} onValue={(amount) => setGoalForm({ ...goalForm, amount })} required /></label>
          <button disabled={loading || savedGoal} data-acao={savedGoal ? "done" : loading ? "working" : undefined}>{savedGoal ? "✓ Pronto" : loading ? "Salvando..." : editingGoalId ? "Salvar alteração" : "Separar dinheiro"}</button>
          <button type="button" className="ghost-button goal-cancel-edit" onClick={() => { cancelGoalEdit(); setGoalFormOpen(false); setPreenchida(false); }}>Cancelar</button>
        </form>}
        <div className="planning-total"><span>Total separado</span><strong>{money(summary.savedGoals)}</strong></div>
        {goals.length ? <div className="goal-wallet-grid">{goals.map((goal) => {
          const isOwner = String(goal.createdBy || "") === String(currentUserId || "");
          const responsible = String(goal.responsibleName || "Responsável").trim().split(/\s+/)[0];
          const target = Number(goal.goalTarget || 0);
          const pct = target > 0 ? Math.min(100, Math.round((Number(goal.amount || 0) / target) * 100)) : null;
          const plano = lerPlano(goal.notes);
          return <article key={goal._id} className="goal-card"><span className="goal-icon"><ShieldCheck size={19} aria-hidden="true" /></span><div className="goal-name"><strong>{goal.description || "Objetivo"}</strong><small>{activeMode === "couple" ? `${responsible} · ` : ""}{target > 0 ? `Meta: ${money(target)}` : "Sem valor da meta. Toque em Editar."}</small>{plano && pct < 100 && <small className="goal-plano">Plano: {money(reais(plano.porMes))} por mês até {plano.ate.split("-").reverse().join("/")}</small>}</div>{pct !== null ? <div className="goal-bar" role="img" aria-label={`${pct}% da meta`}><i style={{ width: `${pct}%` }} /></div> : <div className="goal-bar goal-bar-empty" aria-hidden="true"><i style={{ width: "0%" }} /></div>}<span className="goal-saved"><small>Guardado</small><b>{money(goal.amount)}</b></span><span className="goal-pct">{pct !== null ? `${pct}%` : "—"}</span>{isOwner && <span className="goal-actions"><button type="button" className="ghost-button" disabled={loading} onClick={() => editGoal(goal)}>Editar</button><button type="button" className="danger-button" disabled={loading} onClick={() => deleteGoal(goal)}>Excluir</button></span>}</article>;
        })}</div> : <div className="planning-empty"><ShieldCheck size={26} aria-hidden="true" /><span><strong>Nenhum valor separado ainda</strong><small>Crie uma reserva, um sonho ou outro objetivo.</small></span></div>}
        {r && !formVisible && <MentorMetas key={spaceId} r={r} hideValues={hideValues} currentUserId={currentUserId} onAceitar={aceitarMeta} onNovaMeta={() => setGoalFormOpen(true)} />}
      </section>
      <PurchaseCheck transactions={[...transactions, ...faturasAPagar(cards)]} balance={summary.balance} reserve={reserve} hasData={hasData} retrato={r} hideValues={hideValues} onGuardar={guardarPraComprar} onComprar={onComprar} />

      <div id="planejar-compra"><Decision hideValues={hideValues} buyForm={buyForm} setBuyForm={setBuyForm} ready={hasData} free={summary.free} transactions={transactions} plans={purchasePlans} savePlan={savePurchasePlan} deletePlan={deletePurchasePlan} loading={loading} activeMode={activeMode} currentUserId={currentUserId} reserve={reserve} /></div>
      <CategoryLimits api={api} spaceId={spaceId} transactions={transactions} monthKey={monthKey} hideValues={hideValues} limits={limits || []} setLimits={setLimits} salvarLimite={salvarLimite} pedido={pedidoLimite}>{r && monthKey === currentMonthKey && <MentorLimites r={r} hideValues={hideValues} onLimites={aceitarLimites} onAjustar={(alvo) => setPedidoLimite({ ...alvo })} />}</CategoryLimits>
      <section className="plan-summary" aria-label="Resumo do mês">
        <h2>Resumo do mês</h2>
        <div className="plan-summary-card">
          <div className="plan-summary-cols">
            <span><small>Receitas</small><strong>{ouAguardando(receitas, hasData)}</strong></span>
            <span><small>Despesas previstas</small><strong>{ouAguardando(despesas, hasData)}</strong></span>
            <span><small>Sobra projetada</small><strong className={sobra < 0 ? "neg" : "gold"}>{ouAguardando(sobra, hasData)}</strong></span>
          </div>
          <div className="plan-summary-bar" role="img" aria-label={`Sobra de ${Math.round(sobraPct)}% da renda`}><i style={{ width: `${sobraPct}%` }} /></div>
          <p>{!hasData ? "Aguardando dados." : receitas <= 0 ? "Sem receitas previstas neste mês." : sobra < 0 ? "As despesas previstas passam das receitas deste mês." : `Sobram ${Math.round(sobraPct)}% da sua renda prevista.`}</p>
        </div>
        {r && monthKey === currentMonthKey && <MentorResumo r={r} hideValues={hideValues} irPara={irPara} />}
      </section>
      {erroDividas && <section className="panel" role="alert"><h2>Não deu para conferir suas dívidas</h2><p>{erroDividas} Sem essa conferência, o mentor não calcula a sua sobra.</p><div className="row-actions"><button type="button" onClick={() => setTentativa((n) => n + 1)}>Tentar novamente</button></div></section>}
      {mostraDividas && <div id="plano-dividas"><PlanningGuard resetKey={spaceId} title="Não foi possível mostrar o plano de dívidas"><DebtPlanPage key={spaceId} api={api} spaceId={spaceId} currentUserId={currentUserId} embedded openMonthly={openDebtPlan} hideValues={hideValues} inicial={dividas} onData={setDividas} mentor={({ busy, mutate, adicionar }) => vermelho && r && <MentorDividas r={r} hideValues={hideValues} busy={busy} adicionar={adicionar} onAceitar={(plano) => aceitarDividas(mutate, plano)} />} /></PlanningGuard></div>}
    </>
  );
}

// Limites mensais por categoria: o limite fica no servidor (por espaço); o gasto é o que já foi pago no mês escolhido.
function CategoryLimits({ api, spaceId, transactions, monthKey, hideValues, limits, setLimits, salvarLimite, pedido, children }) {
  const money = comOlho(hideValues);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ category: "", limit: "" });
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState("");
  const [notice, setNotice] = useState("");
  const savedLimit = useSaved("limit");
  const savedList = useRef(null);
  // A linha do limite salvo nasce no fim da lista, abaixo do botão: sem rolar, ficava atrás da barra de baixo.
  useEffect(() => { if (savedLimit) savedList.current?.lastElementChild?.scrollIntoView?.({ block: "nearest" }); }, [savedLimit]);
  const [error, setError] = useState("");
  // O mentor pede para ajustar uma categoria: abre o formulário já preenchido.
  const formulario = useRef(null);
  useEffect(() => { if (pedido) { setDraft({ category: pedido.nome, limit: String(reais(pedido.limite)) }); setEditing(true); setError(""); } }, [pedido]);
  useEffect(() => { if (pedido && editing) { formulario.current?.scrollIntoView({ block: "center" }); formulario.current?.querySelector("[data-money-input]")?.focus({ preventScroll: true }); } }, [pedido, editing]);
  const spent = new Map();
  transactions.forEach((item) => { if ((item.type === "despesa" || item.type === "divida") && item.status === "pago" && !isAnyTransfer(item) && String(item.date || "").slice(0, 7) === monthKey) spent.set(item.category || "Outro", (spent.get(item.category || "Outro") || 0) + Number(item.amount || 0)); });
  const limitOf = new Map(limits.map((item) => [item.category, Number(item.limit)]));
  const names = Array.from(new Set([...limitOf.keys(), ...spent.keys()]));
  const rows = names.map((name) => ({ name, spent: spent.get(name) || 0, limit: limitOf.get(name) || 0 })).sort((a, b) => (b.limit > 0) - (a.limit > 0) || b.spent - a.spent);
  const known = Array.from(new Set(transactions.filter((item) => item.type === "despesa" || item.type === "divida").map((item) => item.category).filter(Boolean)));
  async function save(category, limit) {
    const value = Number(limit);
    if (!category.trim()) return setError("Escolha a categoria.");
    if (!Number.isFinite(value) || value <= 0) return setError("Informe um limite maior que zero.");
    setBusy(true); setError("");
    try {
      await salvarLimite(category.trim(), value);
      setDraft({ category: "", limit: "" });
      flashSaved("limit");
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  // O primeiro toque só pergunta; o segundo remove.
  async function remove(category) {
    setError(""); setNotice("");
    await api(`/api/spaces/${spaceId}/category-limits/${encodeURIComponent(category)}`, { method: "DELETE" });
    setNotice(`Limite de ${category} removido.`);
    window.setTimeout(() => { setLimits((current) => current.filter((item) => item.category !== category)); setRemoving(""); }, 900);
  }
  return (
    <section className="panel category-limits" aria-labelledby="category-limits-title">
      <div className="panel-head"><div><h2 id="category-limits-title">Limites por categoria</h2><p>Quanto já foi gasto no mês em cada categoria.</p></div><button type="button" className="text-action" onClick={() => { setEditing(!editing); setError(""); }}>{editing ? "Concluir" : "Ajustar"}</button></div>
      {rows.length ? <ul className="limit-list">{rows.map((row) => {
        const pct = row.limit > 0 ? Math.round((row.spent / row.limit) * 100) : null;
        const tone = pct === null ? "" : pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok";
        return <li key={row.name} className={`limit-row ${tone}`}><span className="limit-name">{row.name}</span><span className="limit-values">{row.limit > 0 ? <>{money(row.spent)} de {money(row.limit)}</> : <>{money(row.spent)} · sem limite</>}</span>{pct !== null && <><div className="goal-bar" role="img" aria-label={`${pct}% do limite`}><i style={{ width: `${Math.min(100, pct)}%` }} /></div><span className="limit-pct">{pct}%</span></>}</li>;
      })}</ul> : <div className="planning-empty"><ChartPie size={26} aria-hidden="true" /><span><strong>Nenhum gasto neste mês</strong><small>Use Ajustar para definir um limite.</small></span></div>}
      {editing && <form className="limit-form" ref={formulario} onSubmit={(event) => { event.preventDefault(); save(draft.category, draft.limit); }}>
        <label>Categoria<input list="limit-categories" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} placeholder="Ex: Alimentação" maxLength={50} required /></label>
        <datalist id="limit-categories">{known.map((name) => <option key={name} value={name} />)}</datalist>
        <label>Limite do mês<MoneyInput value={draft.limit} onValue={(limit) => setDraft({ ...draft, limit })} required /></label>
        <button disabled={busy} data-acao={savedLimit ? "done" : busy ? "working" : undefined}>{savedLimit ? "✓ Pronto" : busy ? "Salvando..." : "Salvar limite"}</button>
        {limits.length > 0 && <ul className="limit-saved" ref={savedList}>{limits.map((item) => <li key={item.category}><span>{item.category}: {money(item.limit)}</span><button type="button" className="ghost-button" disabled={busy} onClick={() => setDraft({ category: item.category, limit: String(item.limit) })}>Editar</button>{removing === item.category ? <BotaoAcao className="danger-button" fazendo="Removendo..." fazer={() => remove(item.category)} onErro={setError}>Confirmar</BotaoAcao> : <button type="button" className="danger-button" disabled={busy} onClick={() => { setNotice(""); setRemoving(item.category); }}>Remover</button>}</li>)}</ul>}
      </form>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {children}
    </section>
  );
}

function Decision({ hideValues, buyForm, setBuyForm, ready, free, transactions, plans, savePlan, deletePlan, loading, activeMode, currentUserId, reserve }) {
  const money = comOlho(hideValues);
  const savedPlan = useSaved("plan");
  const [aviso, setAviso] = useState({ id: "", texto: "" });
  async function excluir(plan) {
    setAviso({ id: plan._id, texto: "Excluindo..." });
    await deletePlan(plan);
    setAviso({ id: "", texto: "" });
  }
  const setBuy = (patch) => {
    const next = { ...buyForm, ...patch };
    const total = Number(next.total);
    const months = Math.floor(Number(next.months));
    next.monthlyLimit = total > 0 && months > 0 ? String(Math.ceil((total / months) * 100) / 100) : "";
    setBuyForm(next);
  };
  const previewMonthly = Number(buyForm.monthlyLimit) > 0 ? Number(buyForm.monthlyLimit) : 0;
  const forecast = (months) => new Date(new Date().getFullYear(), new Date().getMonth() + months, 1).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(" de ", "/").replace(".", "");
  return (
    <section className="panel purchase-planner">
      <div className="panel-head"><div><h2>Planejar compra</h2><p>Descubra quanto guardar por mês e quando poderá comprar.</p></div></div>
      <form className="buy-grid purchase-plan-form" onSubmit={savePlan}>
        <label>Compra<input value={buyForm.item} onChange={(e) => setBuy({ item: e.target.value })} placeholder="Ex: geladeira" /></label>
        <label>Valor total<MoneyInput value={buyForm.total} onValue={(total) => setBuy({ total })} /></label>
        <label>Prazo (meses)<input type="number" min="1" max="120" step="1" inputMode="numeric" value={buyForm.months ?? ""} onChange={(e) => setBuy({ months: e.target.value })} placeholder="Ex: 6" /></label>
        <button disabled={loading || savedPlan} data-acao={savedPlan ? "done" : loading ? "working" : undefined}>{savedPlan ? "✓ Pronto" : loading ? "Salvando..." : "Adicionar ao planejamento"}</button>
      </form>
      {previewMonthly > 0 && <p className="plan-preview" role="note">Valor por mês: <strong>{money(previewMonthly)}</strong> · Previsão: <strong>{forecast(Math.floor(Number(buyForm.months)))}</strong></p>}
      {plans.length > 0 ? <div className="purchase-plan-list">{plans.map((plan) => {
        const monthly = Number(plan.monthlyLimit || 0);
        const months = monthly > 0 ? Math.ceil(Number(plan.total || 0) / monthly) : null;
        const owner = String(plan.createdBy || "") === String(currentUserId || "");
        return <article className="purchase-plan-card" key={plan._id}>
          <span className="purchase-plan-icon"><ShoppingCart size={20} aria-hidden="true" /></span>
          <div className="purchase-plan-copy"><strong>{plan.item}</strong><small>{activeMode === "couple" ? `${String(plan.responsibleName || "Responsável").split(/\s+/)[0]} · ` : ""}{money(plan.total)}{months ? ` • em ${months} ${months === 1 ? "mês" : "meses"}` : ""}</small></div>
          <div className="purchase-plan-result"><span className="plan-chip">{money(monthly)} <small>por mês</small></span><small>{months ? `Previsão: ${forecast(months)}` : "Sem previsão"}</small></div>
          {owner && <SegurarBotao className="purchase-plan-delete" disabled={loading} onCurto={() => setAviso({ id: plan._id, texto: "Para excluir, segure a lixeira." })} onConfirm={() => excluir(plan)} aria-label={`Excluir planejamento ${plan.item} (segure para confirmar)`}><Trash2 size={17} /></SegurarBotao>}
          {aviso.id === plan._id && <small className="purchase-plan-aviso" role="status">{aviso.texto}</small>}
        </article>;
      })}</div> : <div className="decision-box ok">Adicione a primeira compra para ver o prazo estimado.</div>}
    </section>
  );
}

function DataRow({ label, description, value, className = "" }) {
  return (
    <div className={`data-row ${className}`}>
      <span className="data-row-copy"><span className="data-row-icon"><ReceiptText size={17} aria-hidden="true" /></span><span>{label}{description && <small>{description}</small>}</span></span>
      <strong>{value}</strong>
    </div>
  );
}

function SettingsTitle({ icon: Icon, title, danger = false }) {
  return <div className={`settings-title ${danger ? "danger" : ""}`}><span><Icon size={20} /></span><h2>{title}</h2></div>;
}

