import { Component, useEffect, useRef, useState } from "react";
import MoneyInput from "./MoneyInput.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import { ArrowLeft, ArrowRight, ArrowRightLeft, Check, ChevronDown, CircleDollarSign, FileText, HandCoins, Plus, RefreshCw, ShieldCheck, Target, TriangleAlert, WalletCards } from "lucide-react";
import { acao, flashSaved, pause, useSaved } from "./saved-flash.js";
import "./debt-plan.css";
import "./debt-plan-status.css";
import { comOlho, formatBRL } from "./brl.js";

const emReais = cents => formatBRL(Number(cents || 0) / 100);
const dateLabel = month => month ? new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`)) : "Sem previsão";
const strategies = { recommended: "Recomendado pelo FinanFlow", avalanche: "Avalanche", snowball: "Bola de neve" };
const statuses = { ACTIVE: "Em dia", OVERDUE: "Atrasada", NEGATIVE_LISTED: "Negativada", PROTESTED: "Protestada", ACTIVE_DEBT: "Inscrita em dívida ativa", NEGOTIATED: "Negociada", PAID: "Quitada" };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
// `inicial`: plano que a tela de Planejamento já baixou (evita pedir duas vezes).
function usePlan(api, spaceId, inicial = null) {
  const [data, setData] = useState(inicial), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const generation = useRef(0), lock = useRef(false);
  const base = `/api/spaces/${spaceId}`;
  const load = async () => {
    const request = ++generation.current;
    setError("");
    try { const result = await api(`${base}/debt-plan`); if (request === generation.current) setData(result); }
    catch (e) { if (request === generation.current) setError(e.message); }
  };
  useEffect(() => { if (spaceId && !inicial) load(); return () => { generation.current++; }; }, [spaceId]);
  const mutate = async (path, body = {}, method = "POST") => {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError("");
    const request = ++generation.current;
    try {
      const result = await api(`${base}${path}`, { method, body: JSON.stringify({ ...body, revision: data.revision }) });
      if (request === generation.current) setData(result);
      return true;
    } catch (e) { if (request === generation.current) setError(e.message); return false; }
    finally { lock.current = false; if (request === generation.current) setBusy(false); }
  };
  return { data, error, busy, load, mutate };
}
function Progress({ value, label }) {
  return <div className="dp-progress"><progress max="100" value={value} aria-label={label} /><span>{Math.round(value)}%</span></div>;
}
function Kpi({ label, value, tone = "", icon: Icon }) {
  return <article className={`dp-kpi ${tone}`}>{Icon && <span className="dp-kpi-icon"><Icon size={24} /></span>}<div><small>{label}</small><strong>{value}</strong></div></article>;
}
function PlanSelect({ label, value, onChange, options }) {
  const [open, setOpen] = useState(false), root = useRef(null);
  const selected = options.find(option => option.value === value) || options[0];
  useEffect(() => { if (!open) return undefined; const close = event => { if (!root.current?.contains(event.target)) setOpen(false); }; const escape = event => { if (event.key === "Escape") setOpen(false); }; document.addEventListener("pointerdown", close); document.addEventListener("keydown", escape); return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); }; }, [open]);
  return <div className={`dp-select ${open ? "is-open" : ""}`} ref={root}><span>{label}</span><button type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)}>{selected.label}<ChevronDown size={16} /></button>{open && <div className="dp-select-menu" role="listbox" aria-label={label}>{options.map(option => <button key={option.value} type="button" role="option" aria-selected={option.value === value} className={option.value === value ? "selected" : ""} onClick={() => { onChange(option.value); setOpen(false); }}>{option.label}{option.value === value && <Check size={15} />}</button>)}</div>}</div>;
}
// Protege a tela de Planejamento: se algo falhar ao desenhar, mostra um aviso com caminho de volta em vez de página em branco.
// O registro técnico leva só o tipo e o texto curto do erro (nunca valores ou nomes da pessoa).
export class PlanningGuard extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) {
    const frames = String(info?.componentStack || "").split("\n").map(line => line.trim()).filter(Boolean).slice(0, 4);
    console.error("planning_render_failed", { name: error?.name, message: String(error?.message || "").slice(0, 160), frames });
  }
  componentDidUpdate(previous) { if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="panel" role="alert"><h2>{this.props.title || "Não foi possível abrir o Planejamento"}</h2><p>Algo nos dados desta tela veio em um formato inesperado. Seus lançamentos e saldos continuam salvos e nada foi alterado.</p><div className="row-actions"><button type="button" onClick={() => this.setState({ failed: false })}>Tentar novamente</button>{this.props.onBack && <button type="button" className="ghost-button" onClick={this.props.onBack}>Voltar ao início</button>}</div></section>;
  }
}

export function DebtPlanReport({ api, spaceId, onReady, hideValues }) {
  const valor = comOlho(hideValues, emReais);
  const { data, error, load } = usePlan(api, spaceId);
  useEffect(() => { onReady?.({ spaceId: String(spaceId), ready: Boolean(data) && !error, failed: Boolean(error) }); }, [data, error, spaceId, onReady]);
  // Sem divida cadastrada, a secao some dos Relatorios (so ocupava espaco zerada).
  if (data && !error && (data.status === "EMPTY" || (!data.summary?.original && !data.summary?.remaining && !data.summary?.active && !data.summary?.paidCount))) return null;
  return <section className="panel debt-plan dp-report"><h2>Plano de quitação de dívidas</h2>
    {error ? <p role="alert">{error} <button onClick={load}>Tentar novamente</button></p> : !data ? <p role="status">Carregando plano…</p> : <>
      <p>Posição atual · {data.spaceType === "couple" ? "Plano compartilhado do casal" : "Espaço individual"} · {strategies[data.strategy]}</p>
      <div className="dp-grid"><Kpi label="Total inicial" value={valor(data.summary.original)} /><Kpi label="Total restante" value={valor(data.summary.remaining)} /><Kpi label="Valor pago" value={valor(data.summary.paid)} /><Kpi label="Descontos negociados" value={valor(data.summary.negotiatedDiscount)} /><Kpi label="Dívidas quitadas / restantes" value={`${data.summary.paidCount} / ${data.summary.active}`} /><Kpi label="Previsão de término" value={dateLabel(data.simulation.endDate)} /></div>
      <Progress value={data.summary.progress} label="Percentual concluído" />
      {!data.simulation.ratesKnown && <p>Previsão provisória: há dívidas sem taxa de juros informada.</p>}
    </>}
  </section>;
}
export default function DebtPlanPage({ api, spaceId, currentUserId, back, embedded = false, monthlyOnly = false, openMonthly, hideValues, inicial, onData, mentor }) {
  const money = comOlho(hideValues, emReais);
  const { data, error, busy, load, mutate } = usePlan(api, spaceId, inicial);
  useEffect(() => { if (data) onData?.(data); }, [data]);
  const [modal, setModal] = useState(null), [filter, setFilter] = useState("all"), [typeFilter, setTypeFilter] = useState("all"), [payment, setPayment] = useState(""), [monthsVisible, setMonthsVisible] = useState(6);
  const [savingPayment, setSavingPayment] = useState(false), savedPayment = useSaved("debt-payment");
  const [choosing, setChoosing] = useState("");
  // Ação do plano: se falhar, leva a pessoa até o aviso de erro, que fica no topo do plano.
  const agir = async (...args) => {
    const ok = await mutate(...args);
    if (!ok) requestAnimationFrame(() => document.querySelector(".debt-plan > .dp-notice.danger")?.scrollIntoView({ block: "center" }));
    return ok;
  };
  const monthlyView = monthlyOnly;
  const hasOpenDebt = Boolean(data?.debts?.some(debt => debt.currentBalance > 0));
  useEffect(() => { if (data) setPayment(data.userPayment == null ? "" : String(data.userPayment / 100)); }, [data]);
  // Com o mentor na tela só ele sugere valor: dois "valores sugeridos" diferentes confundem.
  const doMentor = !monthlyView && mentor?.({ busy, mutate, adicionar: () => setModal({ type: "add" }) });
  return <section className={`debt-plan ${monthlyView ? "dp-monthly" : "dp-overview"}`}>
    {(monthlyView || !embedded) && <header className="dp-header"><div>{!embedded && <button className="ghost-button" onClick={back}><ArrowLeft size={16} /> Planejamento</button>}<span className="eyebrow">Um passo de cada vez</span><h2>{monthlyView ? "Plano mensal para quitar dívidas" : "Plano para sair das dívidas"}</h2><p>{monthlyView ? "Acompanhe os pagamentos previstos e atualize o plano quando necessário." : "Organize prioridades e acompanhe seu caminho até a quitação."}</p></div><button onClick={() => setModal({ type: "add" })} disabled={!data || busy}><Plus size={18} />Adicionar dívida</button></header>}
    {error && <div className="dp-notice danger" role="alert">{error} <button onClick={load}>Recarregar plano</button></div>}
    {!data ? !error && <div className="panel" role="status">Carregando seu plano…</div> : <>
      {!monthlyView && <section className="panel dp-overview-panel"><div className="dp-overview-title"><div><h2>Plano para sair das dívidas</h2><p>Organize sua saída das dívidas com estratégia, prioridade e previsão de quitação.</p></div><button onClick={() => setModal({ type: "add" })} disabled={busy}><Plus size={18} />Adicionar dívida</button></div><div className="dp-grid dp-overview-grid"><Kpi icon={CircleDollarSign} label="Total em dívidas" value={money(data.summary.remaining)} tone="danger" /><Kpi icon={WalletCards} label="Parcelas mensais" value={money(data.summary.monthlyCommitment)} /><Kpi icon={FileText} label="Dívidas ativas" value={data.summary.active} /><Kpi icon={TriangleAlert} label="Em atraso" value={data.summary.overdue} tone={data.summary.overdue ? "danger" : ""} />{!doMentor && <Kpi icon={Target} label="Valor sugerido pelo FinanFlow" value={money(data.suggestedPayment)} tone="positive" />}<Kpi icon={WalletCards} label="Valor que eu posso pagar" value={data.userPayment == null ? "Não informado" : money(data.userPayment)} /></div></section>}
      {doMentor}
      {data.status === "EMPTY" ? <div className="panel dp-empty"><HandCoins size={38} /><h2>Você ainda não cadastrou dívidas.</h2><p>Registre uma dívida para montar seu plano.</p><button onClick={() => setModal({ type: "add" })}>Adicionar primeira dívida</button></div> : data.status === "COMPLETED" && <div className="dp-notice positive"><Check /><h2>Parabéns! Você está sem dívidas.</h2><p>Seu histórico continua disponível abaixo.</p></div>}
      {!monthlyView && <section className="panel dp-plan-settings"><div className="dp-section-head"><div><span className="eyebrow">Estratégia</span><h2>Escolha a estratégia que melhor se adapta a você.</h2></div><BotaoAcao className="ghost-button" disabled={busy} fazendo="Atualizando..." fazer={() => agir("/debt-plan/recalculate")}><RefreshCw size={16} />Atualizar dados</BotaoAcao></div>
        {!doMentor && <div className="dp-notice"><ShieldCheck size={22} /><div><strong>Você pode direcionar até {money(data.capacity.recommended)} neste mês sem ultrapassar seu limite protegido.</strong><p>A estimativa usa receitas recebidas, obrigações e reserva de {money(data.capacity.protectedAmount)}. Confirme novamente a cada mês.</p></div></div>}
        {data.spaceType === "couple" && <p className="dp-muted">Este plano inclui apenas dívidas deste espaço. Os dados privados individuais não são importados. A capacidade usa somente valores registrados no espaço compartilhado.</p>}
        <details><summary>Como calculamos o valor disponível</summary><dl className="dp-facts"><div><dt>Receitas realizadas no mês</dt><dd>{money(data.capacity.received)}</dd></div><div><dt>Obrigações já pagas no mês</dt><dd>{money(data.capacity.paid)}</dd></div><div><dt>Obrigações pendentes e atrasadas</dt><dd>{money(data.capacity.pending)}</dd></div><div><dt>Compromissos conhecidos do próximo mês</dt><dd>{money(data.capacity.future)}</dd></div><div><dt>Parcelas exclusivas do plano</dt><dd>{money(data.capacity.unlinkedMinimums)}</dd></div><div><dt>Saldo disponível após proteção</dt><dd>{money(data.capacity.safeFree)}</dd></div></dl></details>
        <form className="dp-settings" onSubmit={async e => { e.preventDefault(); setSavingPayment(true); if (await mutate("/debt-plan", { strategy: data.strategy, monthlyPaymentAmount: payment === "" ? null : payment, generate: true }, "PUT")) flashSaved("debt-payment"); setSavingPayment(false); }}>
          <label>Valor que eu posso pagar por mês (R$)<MoneyInput value={payment} onValue={setPayment} placeholder="Ex.: R$ 400,00" /></label><button data-acao={acao(savedPayment, savingPayment)} disabled={busy}>{savedPayment ? "✓ Pronto" : savingPayment ? "Salvando..." : "Salvar valor"}</button>
        </form>
        {data.budgetWarning && <p className="dp-notice warning">Seu valor informado está acima da capacidade protegida atual. O plano simula sua escolha, mas não altera a proteção financeira do FinanFlow.</p>}{data.belowMinimums && <p className="dp-notice danger">O valor informado não cobre todas as parcelas mínimas; o plano distribui o orçamento sem ultrapassar o valor escolhido.</p>}
        <div className="dp-strategies" aria-label="Estratégia">{Object.entries(strategies).map(([key, label]) => <button key={key} className={data.strategy === key ? "selected" : ""} aria-pressed={data.strategy === key} data-acao={choosing === key ? "working" : undefined} disabled={busy} onClick={async () => { setChoosing(key); await agir("/debt-plan", { strategy: key, monthlyPaymentAmount: payment === "" ? null : payment }, "PUT"); setChoosing(""); }}><span className="dp-strategy-icon">{key === "recommended" ? <Target size={23} /> : key === "avalanche" ? <TriangleAlert size={23} /> : <CircleDollarSign size={23} />}</span><span><strong>{label}</strong><small>{choosing === key ? "Aplicando..." : key === "avalanche" ? "Quita primeiro as dívidas com maiores juros." : key === "snowball" ? "Quita primeiro as dívidas de menor valor." : "Equilíbrio entre juros, prazos, atrasos e impacto."}</small></span></button>)}</div>
        <details><summary>Entenda a prioridade recomendada</summary><p>Pesos centralizados: juros, dias e valor em atraso, negativação, protesto, inscrição em dívida ativa, parcela frente ao orçamento protegido e saldo. Dívidas quitadas não entram. Uma dívida antiga sem restrições informadas recebe peso menor, sem qualquer conclusão jurídica.</p></details>
      </section>}
      {monthlyView && hasOpenDebt && <section className="panel dp-monthly-summary">{(() => { const alternativeStrategy = data.strategy === "avalanche" ? "snowball" : "avalanche"; return <><div className="dp-strategy-banner"><span><Target size={27} /></span><div><small>Estratégia sugerida: <b>{strategies[data.strategy]}</b></small><p>{data.strategy === "avalanche" ? "Você quita primeiro as dívidas com maiores juros." : data.strategy === "snowball" ? "Você quita primeiro as dívidas de menor valor." : "A estratégia equilibra juros, prazos e impacto no seu orçamento."}</p></div><BotaoAcao className="dp-alternative-strategy" disabled={busy} fazendo="Trocando..." fazer={() => agir("/debt-plan", { strategy: alternativeStrategy, monthlyPaymentAmount: payment === "" ? null : payment }, "PUT")}><ArrowRightLeft size={16} />Trocar para {strategies[alternativeStrategy]}</BotaoAcao></div><div className="dp-monthly-amounts"><Kpi label="Valor sugerido pelo FinanFlow" value={`${money(data.suggestedPayment)} /mês`} tone="positive" /><Kpi label="Valor que eu posso pagar" value={`${data.userPayment == null ? "Não informado" : money(data.userPayment)}${data.userPayment == null ? "" : " /mês"}`} /></div><BotaoAcao className="dp-recalculate" disabled={busy} fazendo="Recalculando..." fazer={() => agir("/debt-plan/recalculate")}><RefreshCw size={21} />Recalcular plano</BotaoAcao></>})()}</section>}
      {monthlyView && hasOpenDebt && <section className="panel dp-monthly-path"><div className="dp-path-cards"><article><small>Seguindo a sugestão</small><strong>{data.comparison.suggestedMonths == null ? "Sem previsão" : `quita em ${data.comparison.suggestedMonths} meses`}</strong><span>{data.comparison.suggestedEndDate ? dateLabel(data.comparison.suggestedEndDate) : "Informe taxas para calcular juros"}</span></article><article><small>Pagando seu valor</small><strong>{data.comparison.userMonths == null ? "Sem previsão" : `quita em ${data.comparison.userMonths} meses`}</strong><span>{data.comparison.userEndDate ? dateLabel(data.comparison.userEndDate) : "Aguardando valor"}</span></article><article><small>Próxima dívida prioritária</small><strong>{data.debts.find(d=>d.currentBalance>0)?.name || "Nenhuma"}</strong><span>{data.debts.find(d=>d.currentBalance>0)?.interestRateMonthly ? `Juros de ${data.debts.find(d=>d.currentBalance>0).interestRateMonthly}% a.m.` : "Juros não informados"}</span></article></div><Progress value={data.summary.progress} label="Dívidas quitadas" />
        {!data.simulation.ratesKnown && <p className="dp-notice warning">Economia de juros indisponível. Informe as taxas das dívidas para calcular. A previsão considera apenas o saldo informado nas dívidas sem taxa.</p>}
        {data.simulation.ratesKnown && data.savings == null && <p>Economia indisponível: não foi possível concluir a simulação de referência.</p>}
        {!data.simulation.complete && <p className="dp-notice danger">{data.simulation.reason === "insufficient_payment" ? "Os pagamentos não reduzem o saldo. Revise as parcelas ou negocie as dívidas." : "Não foi possível projetar a quitação dentro do limite de 600 meses e dos valores suportados."}</p>}
        <p className="dp-muted">Simulação mensal com juros sobre o saldo inicial, pagamentos ao fim do mês e orçamento constante. Não inclui multas desconhecidas nem novas dívidas. A economia compara o plano com o pagamento apenas das parcelas, sem transferência entre dívidas.</p>
        {data.fasterBy100 > 0 && <p className="dp-notice">Se houver capacidade adicional de R$ 100 por mês, a simulação antecipa a quitação em {data.fasterBy100} mês(es).</p>}
        {data.summary.active === 1 && <p className="dp-notice positive">Falta apenas 1 dívida.</p>}
      </section>}
      {!monthlyView && data.spaceType === "couple" && <section className="panel"><h2>Plano compartilhado</h2><p>Total do casal: {money(data.summary.remaining)} · Compartilhadas: {money(data.debts.filter(d => d.shared).reduce((s, d) => s + d.currentBalance, 0))}</p><div className="dp-grid">{data.members.map(m => { const total = data.debts.filter(d => !d.shared && d.ownerUserId === m.id).reduce((s, d) => s + d.currentBalance, 0); return <Kpi key={m.id} label={`${m.name} · ${data.summary.remaining ? Math.round(total / data.summary.remaining * 100) : 0}% do total`} value={money(total)} />; })}</div><p className="dp-muted">Dívidas compartilhadas são exibidas separadamente, sem atribuir percentuais arbitrários às pessoas.</p></section>}
      {!monthlyView && <section className="panel"><div className="dp-section-head"><div><h2>Ordem de ataque</h2><p className="dp-section-subtitle">Quite primeiro as dívidas que mais pesam no seu futuro.</p></div><PlanSelect label="Situação" value={filter} onChange={setFilter} options={[{ value: "all", label: "Todas" }, { value: "ACTIVE", label: "Em dia" }, { value: "OVERDUE", label: "Atrasadas" }, { value: "NEGATIVE_LISTED", label: "Negativadas" }, { value: "PROTESTED", label: "Protestadas" }, { value: "ACTIVE_DEBT", label: "Dívida ativa" }, { value: "NEGOTIATED", label: "Negociadas" }, { value: "PAID", label: "Quitadas" }, { value: "old", label: "Dívidas antigas" }, ...(data.spaceType === "couple" ? [{ value: "shared", label: "Compartilhadas" }, ...data.members.map(member => ({ value: member.id, label: member.name }))] : [])]} /><PlanSelect label="Tipo" value={typeFilter} onChange={setTypeFilter} options={[{ value: "all", label: "Todos os tipos" }, ...Object.entries(data.catalog.types).map(([value, label]) => ({ value, label }))]} /></div>
        <div className="dp-debts"><div className="dp-table-head" aria-hidden="true"><span>#</span><span>Dívida</span><span>Situação</span><span>Saldo devedor</span><span>Parcela</span><span>Juros (a.m.)</span><span>Previsão de quitação</span><span>Progresso</span></div>{data.debts.filter(d => (filter === "all" || filter === "old" ? filter !== "old" || d.isOldDebt : filter === "shared" ? d.shared : Object.keys(statuses).includes(filter) ? d.status === filter || (filter === "OVERDUE" && d.isOverdue) || (filter === "NEGATIVE_LISTED" && d.isNegativeListed) || (filter === "PROTESTED" && d.isProtested) || (filter === "ACTIVE_DEBT" && d.isActiveDebt) : !d.shared && d.ownerUserId === filter) && (typeFilter === "all" || d.debtType === typeFilter)).map(debt => {
          const canEdit = debt.shared || debt.ownerUserId === String(currentUserId), position = data.debts.indexOf(debt) + 1;
          const dueIn = Math.round((Date.parse(debt.dueDate) - Date.parse(today())) / 86400000);
          const progress = debt.originalBalance ? Math.min(100, Math.max(0, (debt.originalBalance - debt.currentBalance) / debt.originalBalance * 100)) : 0;
          return <article key={debt.id} className={`dp-debt ${debt.status === "OVERDUE" ? "overdue" : ""}`}>
            <div className="dp-section-head"><h3><span className="dp-rank">{debt.status === "PAID" ? "✓" : position}</span>{debt.name}</h3><span className={`dp-badge ${debt.status.toLowerCase()}`}>{statuses[debt.status]}</span></div>
            <strong className="dp-amount">{money(debt.currentBalance)}</strong><p className="dp-installment">{money(debt.minimumPayment)}</p><p className="dp-interest">{debt.interestRateMonthly == null ? "não informado" : `${debt.interestRateMonthly}% a.m.`}</p><p className="dp-forecast">{debt.status === "PAID" ? "Quitada" : dateLabel(debt.payoffDate)}</p><div className="dp-chips">{debt.isOverdue&&<span>Em atraso</span>}{debt.isNegativeListed&&<span>CPF com restrição</span>}{debt.isProtested&&<span>Protesto ativo</span>}{debt.isActiveDebt&&<span>Dívida ativa</span>}{debt.isOldDebt&&<span>Dívida antiga</span>}</div>
            <Progress value={progress} label={`Progresso de ${debt.name}`} />
            {debt.overdueDays > 0 && <p className="dp-critical">Atrasada há {debt.overdueDays} dia(s) · Vencida desde {new Date(`${debt.originalDueDate||debt.dueDate}T12:00:00Z`).toLocaleDateString("pt-BR")}</p>}{debt.isOldDebt&&<p className="dp-muted">Vencida há mais de 5 anos. Verifique as condições atuais de cobrança e negociação.</p>}
            {debt.currentBalance > 0 && dueIn >= 0 && dueIn <= 3 && <p className="dp-critical">{dueIn === 0 ? "Sua parcela vence hoje." : `Sua parcela vence em ${dueIn} dia(s).`}</p>}
            {debt.currentBalance > 0 && debt.interestRateMonthly > 0 && debt.interestRateMonthly === Math.max(...data.debts.filter(d => d.currentBalance > 0).map(d => d.interestRateMonthly ?? 0)) && <p className="dp-maior-juros">Esta dívida tem a maior taxa de juros entre as cadastradas.</p>}
            {debt.sourceRecurring && <p className="dp-notice warning">Lançamento recorrente: confirme se o saldo cadastrado representa toda a dívida.</p>}
            {debt.sourceMissing && <p className="dp-notice warning">Lançamento de origem não encontrado. Confira o saldo salvo antes de usar a previsão.</p>}
            <div className="dp-actions"><button className="ghost-button" onClick={() => setModal({ type: "details", debt, canEdit })}>Ver detalhes</button>{canEdit && debt.status !== "PAID" && <><button className="ghost-button" disabled={busy} onClick={() => setModal({ type: "negotiate", debt })}>Negociar</button><button disabled={busy} onClick={() => setModal({ type: "paid", debt })}>Marcar como quitada</button></>}</div>
          </article>;
        })}</div>
      </section>}
      {!monthlyView && hasOpenDebt && <section className="panel dp-next-step"><div className="dp-next-step-copy"><span className="dp-next-step-icon"><Target size={26} /></span><div><span className="eyebrow">Próximo passo recomendado</span><h2>Confira sua ordem de ataque e gere seu plano mensal.</h2><p>Você poderá acompanhar os pagamentos previstos e recalcular o plano sempre que necessário.</p></div></div><BotaoAcao disabled={busy} fazendo="Abrindo..." fazer={async () => { if (!(await agir("/debt-plan", { strategy: data.strategy, monthlyPaymentAmount: payment === "" ? null : payment, generate: true }, "PUT"))) return false; openMonthly?.(); }}>{data.generated ? "Ver plano mensal" : "Gerar plano mensal"}<ArrowRight size={19} /></BotaoAcao></section>}
      {monthlyView && hasOpenDebt && data.simulation.months.length > 0 && <section className="panel dp-payment-plan">{(() => { const [current, ...upcoming] = data.simulation.months; const total = current.rows.reduce((sum, row) => sum + row.normal + row.extra, 0); return <><div className="dp-payment-plan-head"><div><h2>Plano do mês atual</h2><p>{dateLabel(current.month)}</p></div><strong>Total do mês: {money(total)}</strong></div><div className="dp-current-payments">{current.rows.map(row => <div key={row.debtId}><span><b>{row.name}</b>{row.extra > 0 && <small>Pagamento extra sugerido</small>}</span><strong>{money(row.normal + row.extra)}</strong></div>)}</div>{upcoming.length > 0 && <><h2 className="dp-upcoming-title">Próximos meses</h2><div className="dp-upcoming-months">{upcoming.slice(0, Math.max(3, monthsVisible - 1)).map(month => <article key={month.month}><span>{dateLabel(month.month)}</span><strong>{money(month.rows.reduce((sum, row) => sum + row.normal + row.extra, 0))}</strong></article>)}</div></>}{monthsVisible < data.simulation.months.length && <button className="ghost-button" onClick={() => setMonthsVisible(n => n + 3)}>Mostrar mais meses</button>}<p className="dp-payment-note">Você pode alterar o valor que consegue pagar. O FinanFlow recalcula o prazo automaticamente.</p></>; })()}</section>}
      {modal && <DebtDialog key={`${modal.type}-${modal.debt?.id || "new"}`} modal={modal} hideValues={hideValues} close={() => setModal(null)} data={data} currentUserId={currentUserId} busy={busy} mutate={mutate} setModal={setModal} />}
    </>}
  </section>;
}
function DebtDialog({ modal, close, data, currentUserId, busy, mutate, setModal, hideValues }) {
  const money = comOlho(hideValues, emReais);
  const dialog = useRef(null), debt = modal.debt;
  const [localError, setLocalError] = useState("");
  const saved = useSaved("debt");
  useEffect(() => { dialog.current.showModal(); const previous = document.activeElement; return () => previous?.focus?.(); }, []);
  const submit = async e => {
    e.preventDefault(); setLocalError("");
    const form = new FormData(e.currentTarget), body = Object.fromEntries(form);
    body.shared = body.shared === "on";
    const path = modal.type === "negotiate" ? `/debts/${encodeURIComponent(debt.id)}/negotiate` : modal.type === "edit" ? `/debts/${encodeURIComponent(debt.id)}/update` : "/debts";
    if (await mutate(path, body)) { flashSaved("debt"); await pause(); close(); } else setLocalError("Não foi possível salvar. Confira a mensagem no plano e recarregue se necessário.");
  };
  const field = (name, label, options = {}) => <label key={name}>{label}<input name={name} defaultValue={options.value ?? debt?.[name] ?? ""} {...Object.fromEntries(Object.entries(options).filter(([k]) => k !== "value"))} /></label>;
  const currency = (name, label, value) => <label key={name}>{label}<MoneyInput name={name} defaultValue={value == null ? "" : String(value / 100)} required readOnly={modal.type === "edit" && debt?.sourceKey && !debt.balanceOverride} /></label>;
  return <dialog className="dp-dialog debt-plan" ref={dialog} onCancel={e => { if (busy) e.preventDefault(); else close(); }} aria-labelledby="dp-dialog-title"><div className="dp-section-head"><h2 id="dp-dialog-title">{modal.type === "add" ? "Adicionar dívida" : modal.type === "negotiate" ? "Negociar dívida" : modal.type === "paid" ? "Confirmar quitação" : modal.type === "edit" ? "Editar dívida" : debt.name}</h2><button className="ghost-button" disabled={busy} onClick={close} aria-label="Fechar">×</button></div>
    {localError && <p role="alert" className="dp-critical">{localError}</p>}
    {modal.type === "paid" ? <><p>Confirmar que o saldo de {money(debt.currentBalance)} de {debt.name} foi quitado?</p><p>Isso atualiza o plano e preserva o histórico. Para refletir a saída no saldo da conta, registre o pagamento nos lançamentos.</p><button data-acao={acao(saved, busy)} disabled={busy || saved} onClick={async () => { if (await mutate(`/debts/${encodeURIComponent(debt.id)}/mark-paid`)) { flashSaved("debt"); await pause(); close(); } else setLocalError("Não foi possível confirmar. Recarregue o plano."); }}>{saved ? "✓ Pronto" : busy ? "Salvando…" : "Confirmar quitação"}</button></> : modal.type === "details" ? <>
      <dl className="dp-facts">{[["Tipo", data.catalog.types[debt.debtType]], ["Situação principal", statuses[debt.status]], ["Descrição", debt.description], ["Valor original", money(debt.originalBalance)], ["Saldo atual", money(debt.currentBalance)], ["Parcela", money(debt.minimumPayment)], ["Juros mensais", debt.interestRateMonthly == null ? "Não informados" : `${debt.interestRateMonthly}%`], ["Vencimento original", debt.originalDueDate || debt.dueDate], ["Negativação", debt.negativeListingActive], ["Origem", debt.negativeListingSource], ["Protesto", debt.protestActive], ["Dívida ativa", debt.activeDebtRegistered], ["Credor", debt.creditor], ["Órgão", debt.creditorAgency], ["Cartório", debt.notaryName], ["Responsável", debt.shared ? "Compartilhada" : data.members.find(m => m.id === debt.ownerUserId)?.name], ["Observações", debt.notes]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}</dl>
      {debt.sourceKey && <p>Vinculada a lançamentos existentes. {debt.balanceOverride ? "O saldo do plano segue a negociação ou quitação registrada." : "O saldo acompanha os pagamentos registrados na origem."}</p>}
      <h3>Histórico de negociações</h3>{debt.negotiations?.length ? debt.negotiations.map((n, i) => <div className="dp-notice" key={i}><div><strong>{n.negotiatedAt}</strong><p>{money(n.previousBalance)} → {money(n.negotiatedBalance)} · Desconto: {money(n.discountAmount)}</p><p>Parcela: {money(n.previousInstallment)} → {money(n.newInstallment)} · Juros: {n.newInterestRate == null ? "não informados" : `${n.newInterestRate}% a.m.`}</p><p>{n.notes}</p></div></div>) : <p>Nenhuma negociação registrada.</p>}
      {modal.canEdit && <button onClick={() => setModal({ type: "edit", debt })}>Editar dados</button>}
    </> : <form onSubmit={submit}><fieldset disabled={busy} className="dp-form">
      {modal.type !== "negotiate" && <>{field("name", "Nome", { required: true, maxLength: 160 })}{field("description", "Descrição", { maxLength: 300 })}{currency("originalBalance", "Valor original (R$)", debt?.originalBalance)}</>}
      {modal.type === "negotiate" && <p>Valor atual: {money(debt.currentBalance)}. O desconto será calculado ao salvar.</p>}
      {currency("currentBalance", modal.type === "negotiate" ? "Novo saldo negociado (R$)" : "Saldo devedor atual (R$)", debt?.currentBalance)}
      {currency("minimumPayment", modal.type === "negotiate" ? "Nova parcela (R$)" : "Parcela mensal (R$)", debt?.minimumPayment)}
      {field("interestRateMonthly", "Juros mensais (%) — opcional", { type: "number", min: 0, max: 1000, step: "0.000001" })}
      {modal.type !== "negotiate" && field("interestRateAnnual", "Juros anuais (%) — referência opcional", { type: "number", min: 0, max: 1000, step: "0.000001" })}
      {field("dueDate", modal.type === "negotiate" ? "Novo vencimento" : "Próximo vencimento", { type: "date", required: true })}
      {field("remainingInstallments", modal.type === "negotiate" ? "Novo número de parcelas" : "Parcelas restantes", { type: "number", min: 0, max: 1200, step: 1 })}
      {modal.type === "negotiate" ? field("negotiatedAt", "Data da negociação", { type: "date", required: true, value: today() }) : <>
        {field("totalInstallments", "Total de parcelas", { type: "number", min: 0, max: 1200, step: 1 })}
        <label>Tipo da dívida<select name="debtType" defaultValue={debt?.debtType || "OTHER"}>{Object.entries(data.catalog.types).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label><label>Situação da dívida<select name="status" defaultValue={debt?.status || "ACTIVE"}>{Object.entries(statuses).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
        {field("originalDueDate", "Data de vencimento original", { type: "date", value: debt?.originalDueDate || debt?.dueDate })}{field("firstOverdueDate", "Data do primeiro atraso", { type: "date" })}
        <label>Negativação do CPF<select name="negativeListingActive" defaultValue={debt?.negativeListingActive || "UNKNOWN"}><option value="YES">Sim</option><option value="NO">Não</option><option value="UNKNOWN">Não sei</option></select></label><label>Origem da negativação<select name="negativeListingSource" defaultValue={debt?.negativeListingSource || "UNSPECIFIED"}><option value="UNSPECIFIED">Não informado</option><option value="SERASA">Serasa</option><option value="SPC">SPC</option><option value="BOA_VISTA">Boa Vista</option><option value="OTHER">Outro</option></select></label>
        {field("negativeListingDate", "Data da negativação", { type: "date" })}{field("negativeListingEndDate", "Fim da negativação", { type: "date" })}
        <label>Protesto ativo<select name="protestActive" defaultValue={debt?.protestActive || "UNKNOWN"}><option value="YES">Sim</option><option value="NO">Não</option><option value="UNKNOWN">Não sei</option></select></label><label>Inscrita em dívida ativa<select name="activeDebtRegistered" defaultValue={debt?.activeDebtRegistered || "UNKNOWN"}><option value="YES">Sim</option><option value="NO">Não</option><option value="UNKNOWN">Não sei</option></select></label>
        {field("notaryName", "Cartório", { maxLength: 160 })}{field("notaryCity", "Cidade do cartório", { maxLength: 160 })}{field("notaryState", "UF do cartório", { maxLength: 2 })}{field("protestDate", "Data do protesto", { type: "date" })}{field("creditorAgency", "Órgão credor", { maxLength: 160 })}<label>Esfera da dívida ativa<select name="activeDebtLevel" defaultValue={debt?.activeDebtLevel || "OTHER"}><option value="MUNICIPAL">Municipal</option><option value="STATE">Estadual</option><option value="FEDERAL">Federal</option><option value="OTHER">Outra</option></select></label>{field("registrationNumber", "Número de inscrição", { maxLength: 160 })}{field("processNumber", "Número do processo", { maxLength: 160 })}
        {field("creditor", "Credor", { maxLength: 160 })}{field("category", "Categoria", { maxLength: 50 })}{field("startDate", "Data de início", { type: "date" })}{field("expectedEndDate", "Término previsto no contrato", { type: "date" })}
        {data.spaceType === "couple" && <><label><input type="checkbox" name="shared" defaultChecked={debt?.shared} />Dívida compartilhada</label><label>Responsável<select name="ownerUserId" defaultValue={debt?.ownerUserId || currentUserId} disabled={modal.type === "edit"}>{data.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><p>Esta dívida ficará visível às pessoas deste espaço. Cadastre dívidas privadas no espaço Individual.</p></>}
      </>}
      <label className="dp-full">Observações<textarea name="notes" defaultValue={modal.type === "negotiate" ? "" : debt?.notes || ""} maxLength={1000} /></label>
      <p className="dp-full dp-muted">Taxas desconhecidas podem ficar vazias. A simulação usa apenas a taxa mensal informada. O cadastro do plano não movimenta o saldo das contas.</p>
      <button className="dp-full" data-acao={acao(saved, busy)} disabled={busy || saved}>{saved ? "✓ Pronto" : busy ? "Salvando…" : "Salvar"}</button>
    </fieldset></form>}
  </dialog>;
}
