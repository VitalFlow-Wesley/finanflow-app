import { buildSeriesTotals, transactionSeriesKey } from "./transaction-series.js";
import SegurarBotao from "./SegurarBotao.jsx";
import MoneyInput from "./MoneyInput.jsx";
import { csvRows } from "./csv.js";
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ArrowLeft, Copy, Mic, Mail, Plus, Ellipsis, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, BarChart3, CalendarClock, CalendarDays, Camera, ChartPie, Check, ChevronDown, CircleDollarSign, CreditCard, Database, Download, Eye, EyeOff, FileDown, FileText, Fuel, HandCoins, Heart, HeartHandshake, History, House, LockKeyhole, LogOut, Megaphone, MonitorSmartphone, Music2, Printer, ReceiptText, RotateCcw, Server, Settings, ShieldCheck, ShoppingCart, Smartphone, Sparkles, Trash2, TrendingUp, UserRound, Utensils, Wallet, X } from "lucide-react";
import { calculateSummary, calculateReportBalances, isMealTransaction } from "./finance.js";
import { createTransactionForm, localToday } from "./form-state.js";
import { DEFAULT_REMINDER_DAYS, REMINDER_OPTIONS, digestText, dueNotices, alreadyNotifiedToday, markNotified, weekSummary, weekSummaryText } from "./due-notices.js";
import { duplicateToForm, findLikelyDuplicate, frequentTemplates, lastTransaction, suggestFromHistory, templateToForm } from "./quick-entry.js";
import { getCoupleMenuState } from "./space-menu.js";
import OrionBrand from "./OrionBrand.jsx";
import PurchaseCheck from "./PurchaseCheck.jsx";
import "./planejar-compra.css";
import "./telas-escuras.css";
import "./planejamento-relatorios.css";
import { Avatar, ConfirmationModal, DashboardSelect, Empty, PasswordInput, PlanningGuard, DebtPlanPage, DebtPlanReport } from "./app-parts.jsx";
import { API_URL, MAX_MONEY, countLabel, currentMonthKey, money, moneyOrWaiting, monthDate, monthLabel, api, today, isAnyTransfer } from "./app-shared.js";
import { accountOptions, defaultAccountId } from "./account-balances.js";
import { flashSaved, useSaved } from "./saved-flash.js";
import { findSimilarTransaction, parseReceiptText, pdfFirstPageToImage, prepareReceiptImage } from "./receipt-ocr.js";
import balanceWalletIcon from "./assets/financial-icons/balance-wallet.webp";
import incomeWalletIcon from "./assets/financial-icons/income-wallet.webp";
import commitmentsCalendarIcon from "./assets/financial-icons/commitments-calendar.webp";
import safeShieldIcon from "./assets/financial-icons/safe-shield.webp";
export function Relatorios({ spaceId, transactions, selectedMonthKey, activeMode, summary, reserve }) {
  const [debtReportState, setDebtReportState] = useState(null);
  const [pdfWaited, setPdfWaited] = useState(false);
  useEffect(() => { setPdfWaited(false); const timer = window.setTimeout(() => setPdfWaited(true), 8000); return () => window.clearTimeout(timer); }, [spaceId]);
  const planState = debtReportState?.spaceId === String(spaceId) ? debtReportState : null;
  // O PDF nunca fica preso esperando o plano de dívidas: libera quando ele carrega, falha ou passa de 8 s (o plano sai só se estiver pronto).
  const pdfReady = Boolean(planState?.ready || planState?.failed || pdfWaited);
  const [periodMonths, setPeriodMonths] = useState(6);
  const periodOptions = [{ value: "1", label: "Mês atual" }, { value: "3", label: "3 meses" }, { value: "6", label: "6 meses" }, { value: "12", label: "1 ano" }];
  const monthNumber = (key) => { const [year, month] = String(key).split("-").map(Number); return (year * 12) + month - 1; };
  const endMonth = monthNumber(selectedMonthKey);
  const startMonth = endMonth - periodMonths + 1;
  const previousStart = startMonth - periodMonths;
  const inRange = (item, start, end) => { const value = monthNumber(String(item.date || "").slice(0, 7)); return value >= start && value <= end; };
  const realized = transactions.filter((item) => item.status === "pago" && item.type !== "meta" && !isAnyTransfer(item) && !isMealTransaction(item) && inRange(item, startMonth, endMonth));
  const previous = transactions.filter((item) => item.status === "pago" && item.type !== "meta" && !isAnyTransfer(item) && !isMealTransaction(item) && inRange(item, previousStart, startMonth - 1));
  const pending = transactions.filter((item) => item.status !== "pago" && !isMealTransaction(item) && inRange(item, startMonth, endMonth));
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
  const { initialBalance, finalBalance, safeBalance, mealBalance, savedInPeriod } = calculateReportBalances(summary?.baseBalance || 0, transactions, reserve, firstReportMonth, selectedMonthKey);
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
  const chartCompact = (value) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value);

  function exportCsv() {
    const rows = [["Data", "Tipo", "Descrição", "Categoria", "Responsável", "Status", "Origem do saldo", "Valor"], ...transactions.filter((item) => inRange(item, startMonth, endMonth)).map((item) => [item.date, item.type, item.description, item.category, item.responsibleName || "", item.status, isMealTransaction(item) ? "Vale-refeição" : "Conta principal", Number(item.amount || 0).toFixed(2).replace(".", ",")])];
    const csv = csvRows(rows);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    link.download = `finanflow-relatorio-${selectedMonthKey}-${periodMonths}m.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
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
          <button type="button" className="report-action secondary" onClick={exportCsv}><FileDown size={16} />Planilha</button>
          <button type="button" className="report-action" disabled={!pdfReady} onClick={() => window.print()}><Printer size={16} />{pdfReady ? "PDF" : "Preparando PDF..."}</button>
        </div>
      </header>

      <div className="report-meta-grid">
        <div className="report-period"><CalendarDays size={16} /><span>Período analisado</span><strong>{periodLabel}</strong></div>
        <div className="report-period"><CalendarDays size={16} /><span>Gerado em</span><strong>{generatedAt}</strong></div>
        <div className="report-period"><UserRound size={16} /><span>Espaço</span><strong>{activeMode === "couple" ? "Casal" : "Individual"}</strong></div>
      </div>
      <p className="report-funds-note">Fluxo da conta principal. Vale-refeição ao fim do período: <strong>{money(mealBalance)}</strong>. Dinheiro separado em metas no período: <strong>{money(savedInPeriod)}</strong>.</p>
      <div className="report-executive-title"><span><BarChart3 size={18}/></span><div><h2>Resumo executivo</h2><small>Principais números do período</small></div></div>
      <section className="report-summary-grid">
        <article className="report-kpi income"><span>Receitas recebidas</span><strong>{money(currentTotals.income)}</strong><small>{countLabel(realized.filter((item) => item.type === "receita").length,"lançamento","lançamentos")}</small></article>
        <article className="report-kpi expense"><span>Despesas pagas</span><strong>{money(currentTotals.expenses)}</strong><small>{countLabel(realized.filter((item) => item.type === "despesa").length,"lançamento","lançamentos")}</small></article>
        <article className="report-kpi debt"><span>Dívidas pagas</span><strong>{money(currentTotals.debt)}</strong><small>{countLabel(realized.filter((item) => item.type === "divida").length,"lançamento","lançamentos")}</small></article>
        <article className={`report-kpi balance ${net < 0 ? "negative" : ""}`}><span>Resultado do período</span><strong>{money(net)}</strong><small>{change === null ? "Sem período anterior para comparar" : `${change >= 0 ? "+" : ""}${change.toFixed(1).replace(".", ",")}% sobre o período anterior`}</small></article>
        <article className="report-kpi neutral"><span>Saldo inicial</span><strong>{money(initialBalance)}</strong><small>No início do período</small></article>
        <article className="report-kpi income"><span>Saldo final</span><strong>{money(finalBalance)}</strong><small>Ao final do período</small></article>
        <article className="report-kpi pending"><span>Compromissos pendentes</span><strong>{money(pendingTotal)}</strong><small>{countLabel(pending.length,"lançamento pendente","lançamentos pendentes")}</small></article>
        <article className={`report-kpi safe ${safeBalance < 0 ? "negative" : ""}`}><span>Disponível após compromissos</span><strong>{money(safeBalance)}</strong><small>Após compromissos e reserva de {money(reserve)}</small></article>
      </section>

      {activeMode === "couple" && <section className="panel report-people"><div className="report-section-head"><div><span className="eyebrow">Modo casal</span><h2>Movimentações por pessoa</h2></div><small>Somas combinadas no resumo acima</small></div>{people.length ? <div className="report-people-grid">{people.map((person) => <article key={person.name}><span className="contributor-avatar">{person.name.slice(0, 1).toUpperCase()}</span><strong>{person.name.split(/\s+/)[0]}</strong><dl><div><dt>Receitas</dt><dd>{money(person.income)}</dd></div><div><dt>Saídas</dt><dd>{money(person.outflow)}</dd></div><div><dt>Resultado líquido</dt><dd className={person.income - person.outflow < 0 ? "negative" : ""}>{money(person.income - person.outflow)}</dd></div><div><dt>Participação nas saídas</dt><dd>{totalOutflow ? `${((person.outflow / totalOutflow) * 100).toFixed(1).replace(".", ",")}%` : "0%"}</dd></div></dl></article>)}</div> : <Empty title="Ainda não há movimentações do casal" text="Os lançamentos de cada pessoa aparecerão separados aqui." />}</section>}

      <section className="reports-grid report-primary-charts">
        <article className="panel report-line-card"><div className="report-section-head"><div><span className="eyebrow">Evolução financeira</span><h2>Resultado ao longo do período</h2></div><small>Receitas menos saídas</small></div>{realized.length ? <svg className="report-line-chart" viewBox="0 0 300 145" role="img" aria-label="Gráfico de evolução do resultado: verde acima de zero, vermelho abaixo"><defs><clipPath id="rptUp"><rect x="0" y="0" width="300" height={chartZero} /></clipPath><clipPath id="rptDown"><rect x="0" y={chartZero} width="300" height="145" /></clipPath></defs><path d="M28 24H292 M28 66H292 M28 108H292" className="report-chart-grid" /><line x1="28" y1={chartZero} x2="292" y2={chartZero} className="report-chart-zero" /><text x="2" y="27" className="report-chart-label">{chartCompact(chartMax)}</text><text x="2" y="111" className="report-chart-label">{chartCompact(chartMin)}</text>{[["up", "rptUp"], ["down", "rptDown"]].map(([tone, clip]) => <g key={tone} clipPath={`url(#${clip})`} className={`report-chart-${tone}`}><path d={chartPath} className="report-chart-trace" />{evolution.map((item, index) => <circle key={item.key} cx={chartX(index)} cy={chartY(item.net)} r="3.6" />)}</g>)}{evolution.map((item, index) => <text key={item.key} x={chartX(index)} y="136" textAnchor="middle" className="report-chart-month">{item.label.split(" ")[0]}</text>)}</svg> : <Empty title="Sem dados para este período" text="A evolução aparecerá conforme houver lançamentos." />}</article>

        <article className="panel report-evolution"><div className="report-section-head"><div><span className="eyebrow">Comparativo mensal</span><h2>Receitas x despesas</h2></div><small>Valores realizados</small></div>{realized.length ? <div className="report-bars">{evolution.map((item) => <div className="report-month" key={item.key}><div className="report-bar-pair"><i className="income" style={{ height: `${Math.max(4, (item.income / maxEvolution) * 100)}%` }} title={`Receitas: ${money(item.income)}`} /><i className="outflow" style={{ height: `${Math.max(4, (item.outflow / maxEvolution) * 100)}%` }} title={`Saídas: ${money(item.outflow)}`} /></div><strong>{item.label.split(" ")[0]}</strong><small className={item.net < 0 ? "negative" : ""}>{money(item.net)}</small></div>)}</div> : <Empty title="Sem dados para este período" text="Os gráficos serão formados conforme você registrar lançamentos." />}</article>
      </section>
      <section className={`report-result-banner ${net < 0 ? "negative" : ""}`}><TrendingUp size={25}/><div><strong>{net < 0 ? "O período fechou negativo" : "O período fechou positivo"}</strong><p>O resultado entre receitas recebidas e saídas pagas foi de {money(net)}.</p></div><span>{money(net)}</span></section>

      <section className="reports-grid report-secondary-grid">

        <article className="panel report-categories"><div className="report-section-head"><div><span className="eyebrow">Distribuição</span><h2>Gastos por categoria</h2></div><small>{money(totalOutflow)}</small></div>{categories.length ? <div className="report-category-layout"><div className="report-donut" style={{background:categoryGradient}}><span><small>Total</small><strong>{money(totalOutflow)}</strong></span></div><div className="category-report-list">{categories.slice(0, 7).map((item,index) => <div key={item.name}><span><strong><i style={{background:categoryColors[index]}}/>{item.name}</strong><em>{((item.amount/totalOutflow)*100).toFixed(0)}% · {money(item.amount)}</em></span></div>)}</div></div> : <Empty title="Nenhum gasto realizado" text="As categorias aparecerão aqui quando houver despesas pagas." />}</article>

        <article className="panel report-largest"><div className="report-section-head"><div><span className="eyebrow">Destaques</span><h2>Maiores saídas</h2></div><small>Top 5 do período</small></div>{largestExpenses.length ? <div className="largest-expense-list">{largestExpenses.map((item, index) => <div key={item._id || `${item.date}-${index}`}><span className="expense-rank">{index + 1}</span><span><strong>{item.description}</strong><small>{activeMode === "couple" && `${item.responsibleName || "Casal"} · `}{item.category}</small></span><em>{money(item.amount)}</em></div>)}</div> : <Empty title="Nenhuma saída registrada" text="Despesas e dívidas pagas aparecerão nesta lista." />}</article>

        <article className="panel report-comparison"><div className="report-section-head"><div><span className="eyebrow">Comparativo</span><h2>Período anterior</h2></div><small>{periodMonths} {periodMonths === 1 ? "mês" : "meses"}</small></div><div className="comparison-list"><DataRow label="Receitas anteriores" description="Entradas do período anterior" value={money(previousTotals.income)} /><DataRow label="Saídas anteriores" description="Despesas e dívidas anteriores" value={money(previousTotals.expenses + previousTotals.debt)} /><DataRow label="Resultado anterior" description="Balanço do período anterior" value={money(previousNet)} /></div></article>
        <article className="panel report-pending-card"><div className="report-section-head"><div><span className="eyebrow">Situação atual</span><h2>Pendências e compromissos</h2></div><small>{countLabel(pending.length,"item","itens")}</small></div><div className={pendingTotal > 0 ? "pending-summary alert" : "pending-summary"}><ReceiptText size={28}/><strong>{money(pendingTotal)}</strong><p>{pendingTotal > 0 ? "Valor total que ainda aguarda pagamento ou recebimento." : "Parabéns! Você não possui compromissos pendentes no período."}</p></div></article>
      </section>
      <section className="panel report-insights"><div className="report-section-head"><div><span className="eyebrow">Leitura inteligente</span><h2>Insights do período</h2></div><small>Gerados somente com seus dados</small></div><div className="report-insight-grid"><article className={net < 0 ? "negative" : "positive"}><strong>{net < 0 ? "Período negativo" : "Período positivo"}</strong><p>O resultado financeiro foi de {money(net)} no período.</p></article><article className="orange"><strong>Peso das despesas</strong><p>{expenseRatio === null ? "Não houve receitas recebidas para calcular a proporção." : `As saídas representam ${expenseRatio.toFixed(1).replace(".", ",")}% das receitas.`}</p></article><article className="blue"><strong>Maior categoria</strong><p>{topCategory ? `${topCategory.name} concentrou ${((topCategory.amount / totalOutflow) * 100).toFixed(0)}% dos gastos (${money(topCategory.amount)}).` : "Não houve gastos pagos por categoria."}</p></article><article className={pendingTotal > 0 ? "orange" : "positive"}><strong>Pendências</strong><p>{pendingTotal > 0 ? `${money(pendingTotal)} ainda aguardam pagamento ou recebimento.` : "Não há compromissos pendentes no período."}</p></article></div></section>
      <DebtPlanReport key={spaceId} api={api} spaceId={spaceId} onReady={setDebtReportState} />
      <footer className="report-print-footer"><span>https://vitalflow.ia.br</span><strong>FinanFlow · organização financeira com tranquilidade</strong><span>{generatedAt}</span></footer>
    </section>
  );
}

export function Config({ assistantAccess = false, logoutEverywhere, reserve, setReserve, saveReserve, user, setUser, firstName, email, coupleSpace, coupleReady, setActiveMenu, activeMode, activeSpaceId, refreshSpaceData, leaveCoupleSpace, logout, resetSpaceData, deleteUserAccount, loading, installPrompt, isInstalled, installApp, accounts, transactions, replayTour }) {
  const savedReserve = useSaved("reserve");
  const savedProfile = useSaved("profile");
  const [confirmation, setConfirmation] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(() => user?.profilePhoto || "");
  const [pendingPhoto, setPendingPhoto] = useState("");
  const [profileMessage, setProfileMessage] = useState("");
  const [profileName, setProfileName] = useState(user?.name || firstName);
  const [history, setHistory] = useState([]);
  const [historyMessage, setHistoryMessage] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verificationLoading, setVerificationLoading] = useState(false);
  const photoInputRef = useRef(null);

  async function loadHistory() {
    if (!activeSpaceId) return;
    try {
      const data = await api(`/api/spaces/${activeSpaceId}/history`);
      setHistory(data.history || []);
    } catch (error) {
      setHistoryMessage(error.message);
    }
  }

  useEffect(() => { loadHistory(); }, [activeSpaceId]);


  async function restoreHistoryItem(item) {
    setHistoryMessage("Restaurando...");
    try {
      await api(`/api/spaces/${activeSpaceId}/history/${item._id}/restore`, { method: "POST" });
      await Promise.all([loadHistory(), refreshSpaceData()]);
      setHistoryMessage("Lançamento restaurado com sucesso.");
    } catch (error) {
      setHistoryMessage(error.message);
    }
  }

  async function confirmDestructiveAction() {
    const action = confirmation?.action;
    setConfirmation(null);
    if (action) await action();
  }

  async function selectPhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 2_000_000) return setProfileMessage("Escolha uma imagem de até 2 MB.");
    try {
      const nextPhoto = await resizeProfilePhoto(file);
      setPendingPhoto(nextPhoto);
      setProfileMessage("");
    } catch {
      setProfileMessage("Não foi possível preparar esta imagem.");
    }
  }

  async function saveProfile() {
    const nextPhoto = pendingPhoto || photoPreview;
    setProfileMessage("Salvando...");
    try {
      const data = await api("/api/me/profile", { method: "PATCH", body: JSON.stringify({ name: profileName.trim(), profilePhoto: nextPhoto }) });
      localStorage.removeItem("finanflow_profile_photo");
      localStorage.setItem("finanflow_user", JSON.stringify(data.user));
      setUser(data.user);
      setPhotoPreview(data.user.profilePhoto || "");
      setPendingPhoto("");
      flashSaved("profile");
      setProfileMessage("Perfil salvo e compartilhado com seu espaço do casal.");
    } catch (error) {
      setProfileMessage(error.message);
    }
  }

  async function resendVerification() {
    setVerificationLoading(true);
    setVerificationMessage("");
    try {
      const data = await api("/api/auth/resend-verification", { method: "POST" });
      setVerificationMessage(data.message);
    } catch (error) {
      setVerificationMessage(error.message);
    } finally {
      setVerificationLoading(false);
    }
  }

  function exportData() {
    const payload = { exportedAt: new Date().toISOString(), space: activeMode, accounts, transactions, protectedAmount: reserve };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `finanflow-${today}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const visiblePhoto = pendingPhoto || photoPreview;
  return (
    <section className="settings-premium-grid">
      <section className="settings-card settings-profile">
        <SettingsTitle number="1" icon={UserRound} title="Perfil" />
        <div className="settings-profile-layout">
          <div className="profile-photo-actions">
            <span className="settings-avatar">{visiblePhoto ? <img src={visiblePhoto} alt="Foto de perfil" /> : <Avatar name={firstName} size="large" />}</span>
            <input ref={photoInputRef} className="visually-hidden" type="file" accept="image/*" onChange={selectPhoto} />
            <button type="button" className="settings-outline" onClick={() => photoInputRef.current?.click()}><Camera size={16} />{visiblePhoto ? "Trocar foto" : "Adicionar foto"}</button>
            {visiblePhoto && <button type="button" className="settings-remove" onClick={() => { setPendingPhoto(""); setPhotoPreview(""); setProfileMessage("Clique em Salvar perfil para confirmar."); }}><Trash2 size={16} />Remover foto</button>}
          </div>
          <div className="profile-fields">
            <label>Seu nome<input value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={80} required /></label>
            <label>E-mail<input value={email || ""} readOnly /></label>
            <PublicIdField user={user} api={api} />
            <div className={`email-verification ${user.emailVerified ? "is-verified" : ""}`}><strong>{user.emailVerified ? "E-mail confirmado" : "Confirme seu e-mail"}</strong><small>{user.emailVerified ? "Sua conta está protegida por um e-mail verificado." : "Enviaremos um link seguro para este endereço."}</small>{!user.emailVerified && <button type="button" className="settings-outline" disabled={verificationLoading} onClick={resendVerification}>{verificationLoading ? "Enviando..." : "Enviar link de confirmação"}</button>}{verificationMessage && <small className="settings-inline-message">{verificationMessage}</small>}</div>
            <p>Use uma foto sua para personalizar a conta. Nome e e-mail permanecem vinculados ao seu acesso.</p>
            <button type="button" className={savedProfile ? "saved-pulse" : undefined} onClick={saveProfile}>{savedProfile ? "✓ Salvo" : "Salvar perfil"}</button>
            {profileMessage && <small className="settings-inline-message">{profileMessage}</small>}
          </div>
        </div>
      </section>

      <PasswordSettings logout={logout} onLogoutAll={() => setConfirmation({ eyebrow: "Segurança da conta", title: "Sair de todos os dispositivos?", description: "Sua conta será desconectada em todos os aparelhos e navegadores, inclusive neste. Você terá de entrar de novo com e-mail e senha.", note: "Isso não apaga nenhum dado. Use se perdeu um aparelho ou entrou em um computador de outra pessoa.", confirmLabel: "Sair de todos", action: logoutEverywhere })} />

      {assistantAccess && <Suspense fallback={null}><AssistantAccess api={api} hasCouple={Boolean(coupleSpace)} /></Suspense>}

      <section className="settings-card settings-protection">
        <SettingsTitle number="4" icon={ShieldCheck} title="Proteção financeira" />
        {activeMode === "couple" ? <>
          <h3>Proteção total do casal: {money(reserve)}</h3>
          <p>Este valor é a soma da proteção individual das duas pessoas. Para alterar a sua parte, volte ao Meu espaço e ajuste o limite individual.</p>
        </> : <>
          <h3>Limite mínimo protegido</h3>
          <p>Defina um valor mínimo que deve ficar livre para garantir sua segurança financeira.</p>
          <label>Valor mínimo que deve ficar livre<MoneyInput value={reserve} onValue={(v) => setReserve(Number(v || 0))} /></label>
          <button type="button" disabled={loading} className={savedReserve ? "saved-pulse" : undefined} onClick={saveReserve}>{savedReserve ? "✓ Salvo" : loading ? "Salvando..." : "Salvar proteção"}</button>
        </>}
      </section>

      <section className="settings-card settings-couple">
        <SettingsTitle number="5" icon={HeartHandshake} title="Modo casal" />
        <div className="couple-settings-box">
          <span className="couple-settings-icon"><HeartHandshake size={25} /></span>
          <div><h3>{coupleReady ? "Espaço do casal ativo" : coupleSpace ? "Convite do casal pendente" : "Modo casal ainda não criado"}</h3><p>{coupleReady ? "O espaço compartilhado está disponível para as duas pessoas." : "O modo casal só libera lançamentos compartilhados depois que a outra pessoa aceitar."}</p></div>
          <div className="couple-settings-actions"><button type="button" onClick={() => setActiveMenu("Casal")}>{coupleReady ? "Entrar no casal" : coupleSpace ? "Ver convite" : "Criar convite"}</button>{coupleSpace && <button type="button" className="settings-remove" onClick={() => setConfirmation({ eyebrow: "Espaço compartilhado", title: "Sair do modo casal?", description: "Você perderá o acesso aos dados compartilhados, mas seus dados individuais continuarão preservados.", note: "Os lançamentos do casal permanecerão com a outra pessoa. Se o convite ainda estiver pendente, o espaço vazio será removido.", confirmLabel: "Sair do casal", action: leaveCoupleSpace })}><LogOut size={16} />Sair do casal</button>}</div>
          <small><LockKeyhole size={14} />Seus dados continuam privados até a aceitação do convite.</small>
        </div>
      </section>

      <section className="settings-card settings-app-card">
        <SettingsTitle number="6" icon={Download} title="Aplicativo" />
        <div className="settings-app-content"><div><h3>{isInstalled ? "FinanFlow instalado" : "Instalar FinanFlow"}</h3><p>Tenha o FinanFlow sempre à mão e gerencie suas finanças de qualquer lugar.</p><button type="button" disabled={isInstalled || !installPrompt} onClick={installApp}><Download size={17} />{isInstalled ? "Aplicativo instalado" : "Instalar aplicativo"}</button></div><span className="phone-illustration" aria-hidden="true"><Smartphone size={70} /><i>≈</i></span></div>
      </section>

      <section className="settings-card settings-app-card">
        <SettingsTitle icon={Sparkles} title="Tour do FinanFlow" />
        <div className="settings-app-content"><div><h3>Conheça o FinanFlow de novo</h3><p>Reveja em 4 passos como lançar gastos e organizar suas contas.</p><button type="button" onClick={replayTour}><Sparkles size={17} aria-hidden="true" />Ver tour de novo</button></div></div>
      </section>

      <section className="settings-card settings-history-card">
        <SettingsTitle icon={History} title="Histórico e recuperação" />
        <p>Veja quem alterou os dados. Lançamentos apagados podem ser recuperados por aqui.</p>
        <div className="settings-history-list">
          {history.slice(0, 10).map((item) => <div className="settings-history-item" key={item._id}><span><strong>{item.summary}</strong><small>{item.userName} • {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}</small></span>{item.canRestore && <button type="button" className="settings-outline" onClick={() => restoreHistoryItem(item)}><RotateCcw size={15} />Restaurar</button>}</div>)}
          {!history.length && <small>Nenhuma alteração registrada ainda.</small>}
        </div>
        {historyMessage && <small className="settings-inline-message">{historyMessage}</small>}
      </section>

      <section className="settings-card settings-data-card">
        <SettingsTitle number="7" icon={Database} title="Dados e conta" danger />
        <div className="data-action-grid">
          <button type="button" className="data-action" onClick={exportData}><FileDown size={24} /><span><strong>Exportar dados</strong><small>Baixe seus dados financeiros.</small></span></button>
          <button type="button" className="data-action" onClick={logout}><LogOut size={24} /><span><strong>Sair da conta</strong><small>Encerre sua sessão neste dispositivo.</small></span></button>
          <button type="button" className="data-action danger" disabled={loading} onClick={() => setConfirmation({ eyebrow: "Recomeçar este espaço", title: "Zerar dados financeiros?", description: "Todos os lançamentos e saldos cadastrados neste espaço serão apagados.", note: "Seu acesso, configurações e outros espaços continuarão preservados.", confirmLabel: "Zerar dados", typeToConfirm: "ZERAR", action: resetSpaceData })}><Database size={24} /><span><strong>Zerar dados financeiros</strong><small>Remove lançamentos e saldos.</small></span></button>
          <button type="button" className="data-action danger" disabled={loading} onClick={() => setConfirmation({ eyebrow: "Exclusão definitiva", title: "Apagar sua conta?", description: "Seus dados individuais serão removidos e você sairá dos espaços compartilhados.", note: "Esta ação não pode ser desfeita.", confirmLabel: "Apagar minha conta", typeToConfirm: "APAGAR", action: deleteUserAccount })}><Trash2 size={24} /><span><strong>Apagar conta</strong><small>Ação irreversível.</small></span></button>
        </div>
      </section>
      <UserSupport />

      {confirmation && <ConfirmationModal confirmation={confirmation} loading={loading} close={() => setConfirmation(null)} confirm={confirmDestructiveAction} />}
    </section>
  );
}

function UserSupport(){
  const [enabled,setEnabled]=useState(null);
  useEffect(()=>{api("/api/platform/config").then(c=>setEnabled(c.supportEnabled!==false)).catch(()=>setEnabled(false));},[]);
  const [form,setForm]=useState({subject:"",message:"",category:"QUESTION"}),[tickets,setTickets]=useState([]),[status,setStatus]=useState("");
  const load=()=>api("/api/support/me").then(data=>setTickets(data.tickets||[])).catch(()=>undefined);
  useEffect(()=>{load();},[]);
  async function send(event){event.preventDefault();setStatus("Enviando...");try{await api("/api/support",{method:"POST",body:JSON.stringify(form)});setForm({subject:"",message:"",category:"QUESTION"});setStatus("Chamado enviado.");load();}catch(error){setStatus(error.message);}}
  return <section className="settings-card settings-support-card"><SettingsTitle icon={HeartHandshake} title="Suporte"/><p>Envie uma dúvida, problema ou sugestão diretamente para a equipe do FinanFlow.</p>{enabled===false&&<p role="status">O envio de novos chamados está temporariamente desativado. Seus chamados anteriores continuam disponíveis.</p>}<form className="support-user-form" onSubmit={send}><fieldset disabled={!enabled}><select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}><option value="QUESTION">Dúvida</option><option value="PROBLEM">Problema</option><option value="SUGGESTION">Sugestão</option></select><input required maxLength={160} value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})} placeholder="Assunto"/><textarea required maxLength={3000} value={form.message} onChange={e=>setForm({...form,message:e.target.value})} placeholder="Conte o que aconteceu"/><button>Enviar chamado</button></fieldset></form>{status&&<small>{status}</small>}<div className="support-user-list">{tickets.slice(0,5).map(t=><span key={t._id}><strong>{t.subject}</strong><small>{t.status} · {new Date(t.createdAt).toLocaleDateString("pt-BR")}</small></span>)}</div></section>;
}

function PasswordSettings({ logout, onLogoutAll }) {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmation: "" });
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [hasPassword, setHasPassword] = useState(true); // conta só do Google (sem senha): "Criar senha", sem pedir a atual
  useEffect(() => { api("/api/me/password-status").then((data) => setHasPassword(data.hasPassword !== false)).catch(() => undefined); }, []);

  async function submit(event) {
    event.preventDefault();
    if (form.newPassword !== form.confirmation) return setMessage("As senhas não coincidem.");
    setLoading(true);
    setMessage("");
    try {
      const data = await api("/api/me/password", { method: "PATCH", body: JSON.stringify(hasPassword ? { currentPassword: form.currentPassword, newPassword: form.newPassword } : { newPassword: form.newPassword }) });
      setMessage(data.message);
      window.setTimeout(logout, 1200);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="settings-card settings-security password-settings">
      <SettingsTitle number="2" icon={LockKeyhole} title="Segurança" />
      {!hasPassword && <p>Sua conta entra pelo Google e ainda não tem senha. Crie uma para poder acessar a Administração e confirmar sua identidade.</p>}
      <form className="password-settings-form" onSubmit={submit}>
        {hasPassword && <PasswordInput id="current-password" label="Senha atual" value={form.currentPassword} onChange={(value) => setForm({ ...form, currentPassword: value })} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="current-password" />}
        <PasswordInput id="new-password-settings" label="Nova senha" value={form.newPassword} onChange={(value) => setForm({ ...form, newPassword: value })} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="new-password" />
        <PasswordInput id="confirm-password-settings" label="Confirmar nova senha" value={form.confirmation} onChange={(value) => setForm({ ...form, confirmation: value })} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="new-password" />
        <button disabled={loading}>{loading ? (hasPassword ? "Alterando..." : "Criando...") : (hasPassword ? "Alterar senha" : "Criar senha")}</button>
      </form>
      {message && <div className="status-box" role="status" aria-live="polite">{message}</div>}
      <div className="active-sessions"><span className="session-icon"><MonitorSmartphone size={23} /></span><div><strong>Sessões ativas</strong><small>Encerra todas as sessões abertas, em qualquer aparelho.</small></div><button type="button" className="settings-outline" onClick={onLogoutAll}><LogOut size={17} />Sair de todos os dispositivos</button></div>
    </section>
  );
}

export function Casal({ coupleSpace, coupleReady, coupleInvite, createCouple, goToCouple, refreshCoupleStatus, setMessage, firstName, loading }) {
  const [partnerName, setPartnerName] = useState("");
  const [copied, setCopied] = useState(false);
  const code = coupleInvite?.code || "";
  const link = code ? `${window.location.origin}/convite-casal?code=${code}&from=${encodeURIComponent(firstName)}` : "";
  const whatsappText = encodeURIComponent(`Entre no nosso FinanFlow Casal: ${link}`);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <section className="panel invite-panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Modo casal</span>
          <h2>{coupleReady ? "Espaço do casal ativo" : coupleSpace ? "Convite do casal pendente" : "Modo casal ainda não criado"}</h2>
        </div>
      </div>

      {!coupleSpace && (
        <div className="invite-placeholder">
          <h3>Crie um convite para iniciar o modo casal</h3>
          <p>O espaço compartilhado só será usado depois que você criar ou aceitar um convite e entrar no modo casal.</p>
          <label>Nome da outra pessoa<input value={partnerName} onChange={(event) => setPartnerName(event.target.value)} placeholder="Ex: Ana" maxLength={80} /></label>
          <button disabled={loading || !partnerName.trim()} onClick={() => createCouple(partnerName)}>{loading ? "Criando..." : "Criar convite do casal"}</button>
        </div>
      )}

      {coupleSpace && !coupleInvite && !coupleReady && (
        <div className="invite-placeholder">
          <h3>Convite pendente</h3>
          <p>Gere um novo link para a outra pessoa aceitar. O modo casal permanece inativo até o aceite.</p>
          <button disabled={loading} onClick={() => createCouple(partnerName)}>Gerar novo link</button>
          <button className="ghost-button" disabled={loading} onClick={() => refreshCoupleStatus()}>{loading ? "Verificando..." : "Verificar aceite"}</button>
        </div>
      )}

      {coupleReady && !coupleInvite && (
        <div className="invite-placeholder">
          <h3>Modo casal ativo</h3>
          <p>O espaço compartilhado já está liberado para as duas pessoas.</p>
          <button onClick={goToCouple}>Entrar no modo casal</button>
        </div>
      )}

      {coupleSpace && coupleInvite && (
        <div className="invite-grid">
          <div className="qr-card">
            <div className="invite-code-mark">FF</div>
            <small>Código: {code}</small>
          </div>
          <div className="invite-content">
            <p>Compartilhe este convite para a outra pessoa entrar no mesmo espaço financeiro do casal. Seus dados individuais continuam separados.</p>
            <div className="invite-link-box">{link}</div>
            <div className="invite-actions">
              <button type="button" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                } catch {
                  setMessage("Não foi possível copiar automaticamente. Selecione o link acima.");
                }
              }}>{copied ? "Link copiado" : "Copiar link"}</button>
              <button type="button" className="ghost-button" onClick={() => window.open(`https://wa.me/?text=${whatsappText}`, "_blank", "noopener,noreferrer")}>Enviar WhatsApp</button>
              <button type="button" className="ghost-button" disabled={loading} onClick={() => refreshCoupleStatus()}>{loading ? "Verificando..." : "Verificar aceite"}</button>
              <button type="button" disabled={!coupleReady} onClick={goToCouple}>{coupleReady ? "Entrar no modo casal" : "Aguardando aceite"}</button>
            </div>
            <div className="invite-warning">Seus dados individuais continuam separados. O modo casal só fica ativo depois que a outra pessoa aceitar este convite.</div>
          </div>
        </div>
      )}
    </section>
  );
}

export function Planejamento({ monthKey, onMonth, monthChoices = [], openDebtPlan, api, spaceId, summary, hasData, buyForm, setBuyForm, purchasePlans, savePurchasePlan, deletePurchasePlan, transactions, goalForm, setGoalForm, saveGoal, editGoal, deleteGoal, editingGoalId, cancelGoalEdit, loading, activeMode, currentUserId, reserve }) {
  const goals = transactions.filter((item) => item.type === "meta" && item.status === "pago");
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const formVisible = goalFormOpen || Boolean(editingGoalId);
  const receitas = Number(summary.received || 0) + Number(summary.income || 0);
  const despesas = Number(summary.paidExpenses || 0) + Number(summary.expenses || 0) + Number(summary.paidDebt || 0) + Number(summary.debt || 0);
  const sobra = receitas - despesas;
  const sobraPct = receitas > 0 ? Math.max(0, Math.min(100, (sobra / receitas) * 100)) : 0;
  return (
    <>
      <div className="plan-month"><DashboardSelect compact label="Mês do planejamento" icon={CalendarDays} value={monthKey} onChange={onMonth} options={monthChoices} /></div>
      <section id="metas-reservas" className="panel planning-wallet">
        <div className="panel-head">
          <div><h2>Metas e reservas</h2><p>Valores separados deixam a conta principal, mas continuam sendo seus.</p></div>
          {!formVisible && <button type="button" className="text-action" onClick={() => setGoalFormOpen(true)}>Nova meta</button>}
        </div>
        {formVisible && <form className="goal-form" onSubmit={async (event) => { await saveGoal(event); setGoalFormOpen(false); }}>
          <label>Nome da meta<input value={goalForm.description} onChange={(event) => setGoalForm({ ...goalForm, description: event.target.value })} placeholder="Ex: reserva, viagem, casa" maxLength={160} required /></label>
          <label>Valor da meta<MoneyInput value={goalForm.target ?? ""} onValue={(target) => setGoalForm({ ...goalForm, target })} /></label>
          <label>Valor a separar<MoneyInput value={goalForm.amount} onValue={(amount) => setGoalForm({ ...goalForm, amount })} required /></label>
          <button disabled={loading}>{loading ? "Salvando..." : editingGoalId ? "Salvar alteração" : "Separar dinheiro"}</button>
          <button type="button" className="ghost-button goal-cancel-edit" onClick={() => { cancelGoalEdit(); setGoalFormOpen(false); }}>Cancelar</button>
        </form>}
        <div className="planning-total"><span>Total separado</span><strong>{money(summary.savedGoals)}</strong></div>
        {goals.length ? <div className="goal-wallet-grid">{goals.map((goal) => {
          const isOwner = String(goal.createdBy || "") === String(currentUserId || "");
          const responsible = String(goal.responsibleName || "Responsável").trim().split(/\s+/)[0];
          const target = Number(goal.goalTarget || 0);
          const pct = target > 0 ? Math.min(100, Math.round((Number(goal.amount || 0) / target) * 100)) : null;
          return <article key={goal._id} className="goal-card"><span className="goal-icon"><ShieldCheck size={19} aria-hidden="true" /></span><div className="goal-name"><strong>{goal.description || "Objetivo"}</strong><small>{activeMode === "couple" ? `${responsible} · ` : ""}{target > 0 ? `Meta: ${money(target)}` : "Sem valor da meta. Toque em Editar."}</small></div>{pct !== null ? <div className="goal-bar" role="img" aria-label={`${pct}% da meta`}><i style={{ width: `${pct}%` }} /></div> : <div className="goal-bar goal-bar-empty" aria-hidden="true"><i style={{ width: "0%" }} /></div>}<span className="goal-saved"><small>Guardado</small><b>{money(goal.amount)}</b></span><span className="goal-pct">{pct !== null ? `${pct}%` : "—"}</span>{isOwner && <span className="goal-actions"><button type="button" className="ghost-button" disabled={loading} onClick={() => editGoal(goal)}>Editar</button><button type="button" className="danger-button" disabled={loading} onClick={() => deleteGoal(goal)}>Excluir</button></span>}</article>;
        })}</div> : <div className="planning-empty"><ShieldCheck size={26} aria-hidden="true" /><span><strong>Nenhum valor separado ainda</strong><small>Crie uma reserva, um sonho ou outro objetivo.</small></span></div>}
      </section>
      <PurchaseCheck transactions={transactions} balance={summary.balance} reserve={reserve} hasData={hasData} onPlan={(plan) => { setBuyForm({ ...buyForm, ...plan, months: String(Math.max(1, Math.ceil(Number(plan.total) / Math.max(0.01, Number(plan.monthlyLimit))))) }); document.getElementById("planejar-compra")?.scrollIntoView?.({ block: "start" }); }} />
      <div id="planejar-compra"><Decision buyForm={buyForm} setBuyForm={setBuyForm} ready={hasData} free={summary.free} transactions={transactions} plans={purchasePlans} savePlan={savePurchasePlan} deletePlan={deletePurchasePlan} loading={loading} activeMode={activeMode} currentUserId={currentUserId} reserve={reserve} /></div>
      <CategoryLimits api={api} spaceId={spaceId} transactions={transactions} monthKey={monthKey} />
      <section className="plan-summary" aria-label="Resumo do mês">
        <h2>Resumo do mês</h2>
        <div className="plan-summary-card">
          <div className="plan-summary-cols">
            <span><small>Receitas</small><strong>{moneyOrWaiting(receitas, hasData)}</strong></span>
            <span><small>Despesas previstas</small><strong>{moneyOrWaiting(despesas, hasData)}</strong></span>
            <span><small>Sobra projetada</small><strong className={sobra < 0 ? "neg" : "gold"}>{moneyOrWaiting(sobra, hasData)}</strong></span>
          </div>
          <div className="plan-summary-bar" role="img" aria-label={`Sobra de ${Math.round(sobraPct)}% da renda`}><i style={{ width: `${sobraPct}%` }} /></div>
          <p>{!hasData ? "Aguardando dados." : receitas <= 0 ? "Sem receitas previstas neste mês." : sobra < 0 ? "As despesas previstas passam das receitas deste mês." : `Sobram ${Math.round(sobraPct)}% da sua renda prevista.`}</p>
        </div>
      </section>
      <PlanningGuard resetKey={spaceId} title="Não foi possível mostrar o plano de dívidas"><DebtPlanPage api={api} spaceId={spaceId} currentUserId={currentUserId} embedded openMonthly={openDebtPlan} /></PlanningGuard>
    </>
  );
}

// Limites mensais por categoria: o limite fica no servidor (por espaço); o gasto é o que já foi pago no mês escolhido.
function CategoryLimits({ api, spaceId, transactions, monthKey }) {
  const [limits, setLimits] = useState([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ category: "", limit: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    api(`/api/spaces/${spaceId}/category-limits`).then((data) => { if (alive) setLimits(Array.isArray(data?.limits) ? data.limits : []); }).catch(() => { if (alive) setLimits([]); });
    return () => { alive = false; };
  }, [api, spaceId]);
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
      const data = await api(`/api/spaces/${spaceId}/category-limits`, { method: "PUT", body: JSON.stringify({ category: category.trim(), limit: value }) });
      setLimits((current) => [...current.filter((item) => item.category !== data.limit.category), data.limit]);
      setDraft({ category: "", limit: "" });
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  async function remove(category) {
    setBusy(true); setError("");
    try { await api(`/api/spaces/${spaceId}/category-limits/${encodeURIComponent(category)}`, { method: "DELETE" }); setLimits((current) => current.filter((item) => item.category !== category)); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return (
    <section className="panel category-limits" aria-labelledby="category-limits-title">
      <div className="panel-head"><div><h2 id="category-limits-title">Limites por categoria</h2><p>Quanto já foi gasto no mês em cada categoria.</p></div><button type="button" className="text-action" onClick={() => { setEditing(!editing); setError(""); }}>{editing ? "Concluir" : "Ajustar"}</button></div>
      {rows.length ? <ul className="limit-list">{rows.map((row) => {
        const pct = row.limit > 0 ? Math.round((row.spent / row.limit) * 100) : null;
        const tone = pct === null ? "" : pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok";
        return <li key={row.name} className={`limit-row ${tone}`}><span className="limit-name">{row.name}</span><span className="limit-values">{row.limit > 0 ? <>{money(row.spent)} de {money(row.limit)}</> : <>{money(row.spent)} · sem limite</>}</span>{pct !== null && <><div className="goal-bar" role="img" aria-label={`${pct}% do limite`}><i style={{ width: `${Math.min(100, pct)}%` }} /></div><span className="limit-pct">{pct}%</span></>}</li>;
      })}</ul> : <div className="planning-empty"><ChartPie size={26} aria-hidden="true" /><span><strong>Nenhum gasto neste mês</strong><small>Use Ajustar para definir um limite.</small></span></div>}
      {editing && <form className="limit-form" onSubmit={(event) => { event.preventDefault(); save(draft.category, draft.limit); }}>
        <label>Categoria<input list="limit-categories" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} placeholder="Ex: Alimentação" maxLength={50} required /></label>
        <datalist id="limit-categories">{known.map((name) => <option key={name} value={name} />)}</datalist>
        <label>Limite do mês<MoneyInput value={draft.limit} onValue={(limit) => setDraft({ ...draft, limit })} required /></label>
        <button disabled={busy}>{busy ? "Salvando..." : "Salvar limite"}</button>
        {limits.length > 0 && <ul className="limit-saved">{limits.map((item) => <li key={item.category}><span>{item.category}: {money(item.limit)}</span><button type="button" className="ghost-button" disabled={busy} onClick={() => setDraft({ category: item.category, limit: String(item.limit) })}>Editar</button><button type="button" className="danger-button" disabled={busy} onClick={() => remove(item.category)}>Remover</button></li>)}</ul>}
      </form>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}

function Decision({ buyForm, setBuyForm, ready, free, transactions, plans, savePlan, deletePlan, loading, activeMode, currentUserId, reserve }) {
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
        <button disabled={loading}>{loading ? "Salvando..." : "Adicionar ao planejamento"}</button>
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
          {owner && <SegurarBotao className="purchase-plan-delete" disabled={loading} onConfirm={() => deletePlan(plan)} aria-label={`Excluir planejamento ${plan.item} (segure para confirmar)`}><Trash2 size={17} /></SegurarBotao>}
        </article>;
      })}</div> : <div className="decision-box ok">Adicione a primeira compra para ver o prazo estimado.</div>}
    </section>
  );
}

function resizeProfilePhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const image = new Image();
      image.onerror = reject;
      image.onload = () => {
        const size = 180;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
        const sourceX = (image.naturalWidth - sourceSize) / 2;
        const sourceY = (image.naturalHeight - sourceSize) / 2;
        context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", .78));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function DataRow({ label, description, value, className = "" }) {
  return (
    <div className={`data-row ${className}`}>
      <span className="data-row-copy"><span className="data-row-icon"><ReceiptText size={17} aria-hidden="true" /></span><span>{label}{description && <small>{description}</small>}</span></span>
      <strong>{value}</strong>
    </div>
  );
}

function PublicIdField({ user, api }) {
  const [id, setId] = useState(user?.publicId || "");
  const [shown, setShown] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (id) return undefined;
    let alive = true;
    api("/api/me").then((data) => { if (alive && data?.user?.publicId) setId(data.user.publicId); }).catch(() => undefined);
    return () => { alive = false; };
  }, [id, api]);
  async function copy() {
    try { await navigator.clipboard.writeText(id); setNote("ID copiado."); }
    catch { setShown(true); setNote("Não foi possível copiar; selecione e copie o ID."); }
    window.setTimeout(() => setNote(""), 2500);
  }
  return (
    <div className="public-id-field">
      <span className="public-id-label">Seu ID para receber transferências</span>
      <div className="public-id-row">
        <output className="public-id-value" aria-label="Seu ID">{id ? (shown ? id : "FF-••••••••") : "Carregando..."}</output>
        <button type="button" className="settings-outline" disabled={!id} aria-pressed={shown} onClick={() => setShown((value) => !value)}>{shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}{shown ? "Ocultar" : "Mostrar"}</button>
        <button type="button" className="settings-outline" disabled={!id} onClick={copy}><Copy size={16} aria-hidden="true" />Copiar</button>
      </div>
      <small>É só um identificador para você receber transferências: não é senha e não dá acesso à sua conta.</small>
      {note && <small className="settings-inline-message" role="status">{note}</small>}
    </div>
  );
}

function SettingsTitle({ icon: Icon, title, danger = false }) {
  return <div className={`settings-title ${danger ? "danger" : ""}`}><span><Icon size={20} /></span><h2>{title}</h2></div>;
}

const AssistantAccess = lazy(() => import("./AssistantAccess.jsx"));
