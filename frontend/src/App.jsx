import { assistantCanAdd, voiceSupported } from "./voice-access.js";
import MoneyInput from "./MoneyInput.jsx";
import DateInput from "./DateInput.jsx";
import { buildSeriesTotals, transactionSeriesKey } from "./transaction-series.js";
import { csvRows } from "./csv.js";
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { lequeState } from "./leque-state.js";
import { KeyRound, ArrowLeft, Mic, Mail, Plus, Ellipsis, ArrowDown, ArrowDownLeft, ArrowLeftRight, ArrowUp, ArrowUpRight, Banknote, BarChart3, Bell, CalendarClock, CalendarDays, Camera, ChartPie, Check, ChevronDown, CircleDollarSign, CreditCard, Database, Download, Eye, EyeOff, FileDown, FileText, Fuel, HandCoins, Heart, HeartHandshake, History, House, LockKeyhole, LogOut, Megaphone, MonitorSmartphone, Music2, Printer, ReceiptText, RotateCcw, Search, Server, Settings, ShieldCheck, ShoppingCart, Smartphone, Sparkles, Trash2, TrendingDown, TrendingUp, ListChecks, UserRound, Utensils, Wallet, X } from "lucide-react";
import { calculateSummary, calculateReportBalances, isMealTransaction } from "./finance.js";
import { changeForm, createTransactionForm, formSummary, localToday } from "./form-state.js";
import { DEFAULT_REMINDER_DAYS, REMINDER_OPTIONS, digestText, dueNotices, alreadyNotifiedToday, markNotified, weekSummary, weekSummaryText } from "./due-notices.js";
import { duplicateToForm, findLikelyDuplicate, lastTransaction, suggestFromHistory } from "./quick-entry.js";
import { getCoupleMenuState } from "./space-menu.js";
import { API_URL, MAX_MONEY, countLabel, currentMonthKey, getApiUrl, money, moneyNegative, moneyOrWaiting, monthDate, monthLabel, readStoredUser, api, today, isAnyTransfer, isPersonTransfer } from "./app-shared.js";
import FinanFlowMark from "./FinanFlowMark.jsx";
import { abertura } from "./abertura.js";
import { TELAS, travado } from "./plano.js";
import OrionBrand from "./OrionBrand.jsx";
import { EditedBy, Avatar, ConfirmationModal, DashboardSelect, Empty, PasswordInput, PlanningGuard, DebtPlanPage } from "./app-parts.jsx";
import { mesAtual, nomeDoMes, totaisDoMes } from "./mes-atual.js";
import { accountOptions, calculateAccountBalances, defaultAccountId, calculatePrincipalSummary } from "./account-balances.js";
import { flashSaved, pause, useSaved } from "./saved-flash.js";
import { Carga } from "./Carga.jsx";
import { findSimilarTransaction, parseReceiptText, pdfFirstPageToImage, prepareReceiptImage } from "./receipt-ocr.js";
import balanceWalletIcon from "./assets/financial-icons/balance-wallet.webp";
import incomeWalletIcon from "./assets/financial-icons/income-wallet.webp";
import commitmentsCalendarIcon from "./assets/financial-icons/commitments-calendar.webp";
import safeShieldIcon from "./assets/financial-icons/safe-shield.webp";
let acharProprias; // transferencia-propria.js, baixado junto com os dados; sem ele, tudo conta
// Telas pesadas e fora da abertura do app: carregam sob demanda para manter o bundle inicial leve.
const Esqueleto = ({ rotulo = "Carregando…", tipo = "lista" }) => <Carga tipo={tipo} rotulo={rotulo} />;
const screen = (name, load = () => import("./Screens.jsx")) => { const Lazy = lazy(() => load().then((module) => ({ default: module[name] }))); return (props) => <Suspense fallback={<Esqueleto />}><Lazy {...props} /></Suspense>; };
const Relatorios = screen("Relatorios");
const Config = screen("Config", () => import("./Ajustes.jsx"));
const Casal = screen("Casal", () => import("./Ajustes.jsx"));
const Planejamento = screen("Planejamento");
const AuthScreen = lazy(() => import("./Entrada.jsx"));
const FormScreen = lazy(() => import("./FormScreen.jsx"));
const RecentTransactions = lazy(() => import("./RecentTransactions.jsx"));
const TituloComSimbolo = lazy(() => import("./Simbolo.jsx").then((m) => ({ default: m.TituloComSimbolo })));
const Titulo = ({ item }) => <Suspense fallback={<strong>{item.description}</strong>}><TituloComSimbolo item={item} /></Suspense>;
const MetaDoMes = lazy(() => import("./MetaDoMes.jsx"));
const Avisos = lazy(() => import("./Avisos.jsx"));
const RelatoriosApp = lazy(() => import("./RelatoriosApp.jsx"));
const AdminApp = lazy(() => import("./AdminGate.jsx"));
const InviteAccept = lazy(() => import("./InviteAccept.jsx"));
const TrialEnded = lazy(() => import("./TrialEnded.jsx"));
const FirstAccount = lazy(() => import("./FirstAccount.jsx"));
const Leque = lazy(() => import("./Leque.jsx"));
const TransferModal = lazy(() => import("./TransferModal.jsx"));
const MultiAccounts = lazy(() => import("./MultiAccounts.jsx"));
const TransferChoice = lazy(() => import("./TransferChoice.jsx"));
const Assistant = lazy(() => import("./Assistant.jsx"));
const Agente = lazy(() => import("./Agente.jsx"));
const Extrato = lazy(() => import("./Extrato.jsx"));
const Conectar = lazy(() => import("./Conectar.jsx"));
const Tour = lazy(() => import("./Tour.jsx"));
const OfertaDigital = lazy(() => import("./OfertaDigital.jsx"));
const Busca = lazy(() => import("./Busca.jsx"));
const Bloqueio = lazy(() => import("./Bloqueio.jsx"));
const Lote = lazy(() => import("./Lote.jsx"));
// Na abertura do app a espera é da própria abertura (sem rodinha nem esqueleto); depois dela, vale a regra do Carga.
function BootLoading({ cover = false, tipo = "spinner" }) {
  const [naAbertura] = useState(abertura.ativa);
  useEffect(() => abertura.segurar(), []);
  return <div className={cover ? "boot-loading boot-cover" : "boot-loading"} data-tipo={tipo}>{!naAbertura && <Carga tipo={tipo} />}</div>;
}
const DueReminder = lazy(() => import("./DueReminder.jsx"));
const VoiceEntry = lazy(() => import("./VoiceEntry.jsx"));
const MfaPanel = lazy(() => import("./MfaPanel.jsx"));
const ACTIVE_MODE_KEY = "finanflow_active_mode";
const HIDE_VALUES_KEY = "finanflow_hide_values";
const OFERTA_KEY = "finanflow_oferta_digital";
const MASK = "••••";
const transactionCategories = {
  receita: ["Salário", "Renda extra", "Benefícios", "Investimentos", "Reembolso", "Presente", "Outras receitas"],
  despesa: ["Alimentação", "Moradia", "Transporte", "Saúde", "Educação", "Lazer", "Assinaturas", "Compras", "Serviços", "Impostos", "Pets", "Família", "Outras despesas"],
  divida: ["Cartão de crédito", "Empréstimo", "Financiamento", "Moradia", "Veículo", "Impostos", "Educação", "Saúde", "Outras dívidas"],
};
const menu = [
  { label: "Início", shortLabel: "Início", icon: House },
  { label: "Lançamentos", shortLabel: "Lançar", icon: ListChecks },
  { label: "Contas", shortLabel: "Contas", icon: CreditCard },
  { label: "Planejamento", shortLabel: "Planejar", icon: TrendingUp },
  { label: "Relatórios", shortLabel: "Relatórios", icon: ChartPie },
  { label: "Assistente", shortLabel: "Assistente", icon: Sparkles },
  { label: "Importar extrato", shortLabel: "Extrato", icon: FileDown },
  { label: "Conectar assistente", shortLabel: "Conectar", icon: KeyRound },
];

function BottomBar({ activeMenu, go, openNew, openTransfer, disponiveis }) {
  const on = (label) => activeMenu === label ? " active" : "";
  const slot = { "Início": 0, "Lançamentos": 1, "Contas": 3, "Configurações": 4, "Perfil": 4 }[activeMenu];
  const [aberto, setAberto] = useState(false);
  const [usado, setUsado] = useState(false);
  useEffect(() => { setAberto(false); }, [activeMenu]);
  useEffect(() => { const t = setTimeout(() => { import("./Leque.jsx").catch(() => undefined); }, 2500); return () => clearTimeout(t); }, []);
  const alternar = () => { setUsado(true); setAberto((valor) => !valor); };
  const escolher = (key) => {
    setAberto(false);
    const destinos = { lancamento: openNew, transferir: openTransfer, planejamento: () => go("Planejamento"), relatorios: () => go("Relatórios"), assistente: () => go("Assistente"), casal: () => go("Casal"), extrato: () => go("Importar extrato"), conectar: () => go("Conectar assistente") };
    destinos[key]?.();
  };
  return <>
    {usado && <Suspense fallback={null}><Leque open={aberto} onClose={() => setAberto(false)} onPick={escolher} disponiveis={disponiveis} /></Suspense>}
    <nav className="bottom-bar" aria-label="Navegação principal">
      {slot !== undefined && <i className="bb-slide" aria-hidden="true" style={{ transform: `translateX(${slot * 100}%)` }} />}
      <button type="button" className={"bb" + on("Início")} onClick={() => go("Início")}><House size={22} aria-hidden="true" /><span>Início</span></button>
      <button type="button" className={"bb" + on("Lançamentos")} onClick={() => go("Lançamentos")}><ListChecks size={22} aria-hidden="true" /><span>Lançamentos</span></button>
      <button type="button" className="bb bb-new" aria-label={aberto ? "Fechar atalhos do Novo" : "Novo: abrir atalhos"} aria-haspopup="menu" aria-expanded={aberto} onClick={alternar}><span>{aberto ? <X size={28} strokeWidth={3} aria-hidden="true" /> : <Plus size={28} strokeWidth={3} aria-hidden="true" />}</span><small>Novo</small></button>
      <button type="button" className={"bb" + on("Contas")} onClick={() => go("Contas")}><Wallet size={22} aria-hidden="true" /><span>Contas</span></button>
      <button type="button" className={"bb" + (activeMenu === "Configurações" || activeMenu === "Perfil" ? " active" : "")} onClick={() => go("Configurações")}><Settings size={22} aria-hidden="true" /><span>Configurações</span></button>
    </nav>
  </>;
}

function CoupleHeartsIcon({ size = 22, ...props }) {
  return <span className="couple-hearts-icon" style={{ width: size, height: size }} {...props}><Heart /><Heart /></span>;
}

function getInviteFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  if (!code || window.location.pathname !== "/convite-casal") return null;
  return { code, from: params.get("from") || "" };
}

function getPasswordResetFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token");
  return window.location.pathname === "/recuperar-senha" && token ? token : "";
}

function getEmailVerificationFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token");
  return window.location.pathname === "/verificar-email" && token ? token : "";
}

function consumeGoogleAuthResult() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get("google_auth_code");
  const error = params.get("google_auth_error");
  if (!token && !error) return { token: "", error: "" };
  window.history.replaceState({}, "", window.location.pathname + window.location.search);
  return { token: token || "", error: error || "" };
}

function compactMonthLabel(monthKey) {
  const date = monthDate(monthKey);
  const month = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(date).replace(".", "");
  return `${month.charAt(0).toUpperCase()}${month.slice(1)}/${date.getFullYear()}`;
}

// `atual`: mês aberto pela busca que está fora da lista curta; entra nela para o seletor não mostrar outro mês.
function monthOptions(atual = currentMonthKey) {
  const offsets = [0, -1, ...Array.from({ length: 12 }, (_, index) => index + 1)];
  const lista = offsets.map((offset) => {
    const date = monthDate(currentMonthKey);
    date.setMonth(date.getMonth() + offset);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return { key, label: compactMonthLabel(key) };
  });
  return lista.some((item) => item.key === atual) ? lista : [...lista, { key: atual, label: compactMonthLabel(atual) }];
}

let leftAt = 0;

// The API host sleeps when idle and can take up to a minute to wake up, so
// read-only requests get a second, longer attempt instead of failing at once.
export default function App() {
  const [googleAuthResult] = useState(() => consumeGoogleAuthResult());
  const [user, setUser] = useState(null);
  // Enquanto a sessão (cookie) é conferida, mostra um carregamento neutro: a tela de login só aparece sem sessão válida.
  const [meChecked, setMeChecked] = useState(false);
  const [googleChecked, setGoogleChecked] = useState(() => !googleAuthResult.token);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [tourDone, setTourDone] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [switchingSpace, setSwitchingSpace] = useState(false);
  const [tourReplay, setTourReplay] = useState(false);
  // Acabou de entrar por e-mail ou Google: falta perguntar da digital. Na sessão da aba, para sobreviver a um recarregamento.
  const [ofertaDe, setOfertaDe] = useState(() => { try { return sessionStorage.getItem(OFERTA_KEY); } catch { return ""; } });
  const marcaOferta = (id) => { setOfertaDe(id); try { sessionStorage.setItem(OFERTA_KEY, id); } catch { /* sem armazenamento */ } };
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "", acceptLegal: false });
  const [routeKey, bumpRoute] = useReducer((n) => n + 1, 0);
  const [activeMenu, setActiveMenu] = useState(() => window.location.pathname === "/planejamento/dividas" ? "Planejamento" : "Início");
  const [debtPlanOpen, setDebtPlanOpen] = useState(() => window.location.pathname === "/planejamento/dividas");
  const openDebtPlan = (open) => { setDebtPlanOpen(open); window.history.pushState({}, "", open ? "/planejamento/dividas" : "/"); };
  // Menu tocado: volta sempre à primeira tela da aba, mesmo que a pessoa já esteja numa tela de dentro dela.
  const [menuTap, setMenuTap] = useState(0);
  const [pedido, setPedido] = useState(""); // plano pedido na tela de bloqueio: abre o Suporte já preenchido
  const goToMenu = (menu) => { if (debtPlanOpen) openDebtPlan(false); setPedido(""); setMenuTap((n) => n + 1); setActiveMenu(menu); };
  // Termos e Privacidade abrem dentro do app (sem recarregar): voltar é instantâneo e o app segue no mesmo ponto.
  const legalOpen = useRef(false);
  useEffect(() => {
    const isLegal = (path) => path === "/termos" || path === "/privacidade";
    const onPop = () => {
      if (legalOpen.current || isLegal(window.location.pathname)) { legalOpen.current = isLegal(window.location.pathname); bumpRoute(); return; }
      if (lequeState.open) return; // voltar com o leque aberto: o leque fecha e a tela continua
      if (lequeState.popPending) { lequeState.popPending = false; return; } // volta feita pelo próprio leque ao fechar
      bumpRoute(); setDebtPlanOpen(window.location.pathname === "/planejamento/dividas"); setActiveMenu("Planejamento");
    };
    const onClick = (event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || !isLegal(url.pathname)) return;
      event.preventDefault();
      if (legalOpen.current) window.history.replaceState(window.history.state, "", url.pathname); else window.history.pushState({ legalPushed: true }, "", url.pathname);
      legalOpen.current = true; window.scrollTo(0, 0); bumpRoute();
    };
    window.addEventListener("popstate", onPop); document.addEventListener("click", onClick);
    return () => { window.removeEventListener("popstate", onPop); document.removeEventListener("click", onClick); };
  }, []);
  const closeLegal = () => {
    if (legalOpen.current && window.history.state?.legalPushed) { window.history.back(); return; }
    legalOpen.current = false; window.history.replaceState({}, "", "/"); window.scrollTo(0, 0); bumpRoute();
  };
  const [activeMode, setActiveMode] = useState(() => localStorage.getItem(ACTIVE_MODE_KEY) === "couple" ? "couple" : "individual");
  const [spaces, setSpaces] = useState([]);
  const [activeSpaceId, setActiveSpaceId] = useState("");
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [txForm, setTxForm] = useState(() => createTransactionForm());
  const [transactionFormOpen, setTransactionFormOpen] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const duplicateAcknowledged = useRef(false);
  const savingTransaction = useRef(false);
  const voiceDraft = useRef(null);
  const autoVoice = useRef(false);
  const closeFormTimer = useRef(0);
  const [undoEntry, setUndoEntry] = useState(null);
  const [goalForm, setGoalForm] = useState({ description: "", amount: "" });
  const [editingGoalId, setEditingGoalId] = useState("");
  const [goalToDelete, setGoalToDelete] = useState(null);
  const [recurrenceToCancel, setRecurrenceToCancel] = useState("");
  const [editingTransactionId, setEditingTransactionId] = useState("");
  const [transactionToDelete, setTransactionToDelete] = useState(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferChoiceOpen, setTransferChoiceOpen] = useState(false);
  const [buyForm, setBuyForm] = useState({ item: "", total: "", monthlyLimit: "" });
  const [purchasePlans, setPurchasePlans] = useState([]);
  const [reserve, setReserve] = useState(0);
  const [coupleInvite, setCoupleInvite] = useState(null);
  const [pendingInvite, setPendingInvite] = useState(() => getInviteFromUrl());
  const [inviteInfo, setInviteInfo] = useState(null);
  const [passwordResetToken, setPasswordResetToken] = useState(() => getPasswordResetFromUrl());
  const [emailVerificationToken, setEmailVerificationToken] = useState(() => getEmailVerificationFromUrl());
  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [sairConfirm, setSairConfirm] = useState(false);
  const [selectedMonthKey, setSelectedMonthKey] = useState(currentMonthKey);
  const [dueReminderOpen, setDueReminderOpen] = useState(true);
  const [payConfirm, setPayConfirm] = useState(null);
  const [justPaid, setJustPaid] = useState([]);
  const [hideValues, setHideValues] = useState(() => localStorage.getItem(HIDE_VALUES_KEY) === "true");
  const [platformConfig,setPlatformConfig]=useState(null);
  const [platformFeatures,setPlatformFeatures]=useState({});
  const [assistantAdds,setAssistantAdds]=useState(false);
  const [announcements,setAnnouncements]=useState([]);
  const spaceRequestId = useRef(0);
  const profileMenuRef = useRef(null);
  const [avisosAbertos, setAvisosAbertos] = useState(false);
  const [relatorioId, setRelatorioId] = useState(""); // relatório inteligente aberto
  const [relatorioCompleto, setRelatorioCompleto] = useState(""); // o mesmo, inteiro, na área de Relatórios
  useEffect(() => { if (activeMenu !== "Relatórios") setRelatorioCompleto(""); }, [activeMenu]);
  const [naoLidos, setNaoLidos] = useState(0);
  // Ctrl+K (ou Cmd+K): abre e fecha a busca. Com outra janela aberta, não faz nada.
  const [buscaAberta, setBuscaAberta] = useState(false);
  useEffect(() => {
    const atalho = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || !/^k$/i.test(event.key) || !document.querySelector("main.finanflow-app")) return;
      event.preventDefault();
      setBuscaAberta((aberta) => !aberta && !document.querySelector('[aria-modal="true"],.boot-cover'));
    };
    document.addEventListener("keydown", atalho);
    return () => document.removeEventListener("keydown", atalho);
  }, []);

  const firstName = user?.name?.split(" ")?.[0] || "Wesley";
  const individualSpace = spaces.find((space) => space.type === "individual");
  const coupleSpace = spaces.find((space) => space.type === "couple");
  const coupleReady = Boolean(coupleSpace && Number(coupleSpace.memberCount || 0) > 1);
  const coupleMenuState = getCoupleMenuState(coupleSpace);
  const activeCoupleSpace = activeMode === "couple" && coupleReady ? coupleSpace : null;

  const summary = useMemo(() => calculateSummary(accounts, transactions, reserve, selectedMonthKey), [accounts, transactions, reserve, selectedMonthKey]);
  const dueEntries = useMemo(() => dueNotices(transactions, today)
    .filter(({ item }) => activeMode === "couple" || String(item.createdBy || "") === String(user?.id || user?._id || "")), [transactions, user, activeMode]);
  const dueTransactions = useMemo(() => dueEntries.map((entry) => entry.item), [dueEntries]);
  const weekText = useMemo(() => weekSummaryText(weekSummary(transactions.filter((item) => activeMode === "couple" || String(item.createdBy || "") === String(user?.id || user?._id || "")), today), money), [transactions, user, activeMode]);
  // Notificação do aparelho: no máximo uma por dia, agrupada, e só se a pessoa já permitiu.
  useEffect(() => {
    if (!dueEntries.length || alreadyNotifiedToday(localStorage, today)) return;
    let live = true;
    import("./device-notice.js").then(async (module) => {
      if (!live || module.deviceNoticeState() !== "granted") return;
      if (await module.showDigest(digestText(dueEntries))) markNotified(localStorage, today);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [dueEntries]);

  // Multiconta: chave do painel admin (padrão desligada); no modo casal a tela antiga continua valendo.
  const multiAccount = platformFeatures.multiconta === true && activeMode !== "couple";
  const activeAccountCount = accounts.filter((account) => !account.archived).length;
  const principalSummary = useMemo(() => (multiAccount ? calculatePrincipalSummary(accounts, transactions, reserve, selectedMonthKey) : null), [multiAccount, accounts, transactions, reserve, selectedMonthKey]);
  const balanceViewKey = `finanflow_home_balance_${user?.id || user?._id || "anon"}`;
  const [balanceViewChoice, setBalanceViewChoice] = useState(() => { try { return localStorage.getItem(balanceViewKey) === "total" ? "total" : "principal"; } catch { return "principal"; } });
  useEffect(() => { try { setBalanceViewChoice(localStorage.getItem(balanceViewKey) === "total" ? "total" : "principal"); } catch { /* sem armazenamento: mantém o padrão */ } }, [balanceViewKey]);
  const hasChoice = Boolean(principalSummary) && activeAccountCount > 1;
  const saldoComBotao = activeMenu === "Início" || activeMenu === "Lançamentos";
  const balanceView = principalSummary ? (hasChoice ? balanceViewChoice : "principal") : "total";
  const chooseBalanceView = (view) => { setBalanceViewChoice(view); try { localStorage.setItem(balanceViewKey, view); } catch { /* sem armazenamento: vale só nesta sessão */ } };
  // Tour: só na primeira entrada (marca "visto" fica na conta, vale em qualquer aparelho) e só para quem ainda não tem conta/lançamento de verdade.
  const hasRealAccount = transactions.length > 0 || accounts.some((account) => account.userCreated || Number(account.balance) > 0);
  const tourOpen = tourReplay || (Boolean(user) && (dataReady || !activeSpaceId) && !tourDone && !hasRealAccount && user.tourSeen === false);
  const needsFirstAccount = Boolean(user) && multiAccount && dataReady && !switchingSpace && accounts.length === 0 && !tourOpen && Boolean(activeSpaceId);
  const hasData = accounts.length > 0 || transactions.length > 0;
  const proprias = useMemo(() => acharProprias?.(transactions, accounts, activeCoupleSpace?.members || [{ id: user?.id || user?._id, name: user?.name }]), [transactions, accounts, activeCoupleSpace, user]);
  // Uma coisa por vez: tour → primeira conta → pergunta da digital, já no Início. Sem conta nenhuma ainda, espera.
  const ofertaOpen = Boolean(user?.emailVerified) && ofertaDe === user.id && dataReady && hasData && !tourOpen && !needsFirstAccount && !switchingSpace && activeMenu === "Início";

  function toggleValuePrivacy() {
    setHideValues((hidden) => {
      localStorage.setItem(HIDE_VALUES_KEY, String(!hidden));
      return !hidden;
    });
  }

  async function loadSpaceData(spaceId) {
    if (!spaceId) return;
    const requestId = ++spaceRequestId.current;
    const [accountData, txData, planData] = await Promise.all([api(`/api/spaces/${spaceId}/accounts`), api(`/api/spaces/${spaceId}/transactions`), travado(user, "planejamento") ? {} : api(`/api/spaces/${spaceId}/purchase-plans`).catch((error) => { if (error.code !== "PLAN_REQUIRED") throw error; return {}; }), import("./transferencia-propria.js").then((m) => { acharProprias = m.transferenciasProprias; }, () => {})]);
    if (requestId !== spaceRequestId.current) return;
    setAccounts(accountData.accounts || []);
    setTransactions(txData.transactions || []);
    setPurchasePlans(planData.plans || []);
    setDataReady(true);
  }

  async function loadSpaces(mode = localStorage.getItem(ACTIVE_MODE_KEY) === "couple" ? "couple" : "individual") {
    const data = await api("/api/spaces");
    const loaded = data.spaces || [];
    setSpaces(loaded);
    const individual = loaded.find((space) => space.type === "individual");
    const couple = loaded.find((space) => space.type === "couple");
    const readyCouple = couple && Number(couple.memberCount || 0) > 1;
    const selectedSpace = mode === "couple" && readyCouple ? couple : individual || loaded[0] || null;
    const selected = selectedSpace?._id || "";
    setActiveMode(mode === "couple" && readyCouple ? "couple" : "individual");
    localStorage.setItem(ACTIVE_MODE_KEY, mode === "couple" && readyCouple ? "couple" : "individual");
    setActiveSpaceId(selected);
    setReserve(Number(selectedSpace?.reserve ?? 0));
    if (selected) await loadSpaceData(selected); else setDataReady(true);
  }

  useEffect(() => { if (user && !user.mfaRequired && !user.accessExpired && window.location.pathname !== "/admin") loadSpaces().catch((error) => { setDataReady(true); setMessage(error.message); }); }, [user, routeKey]);
  useEffect(() => {
    if (!googleAuthResult.token) { if (googleAuthResult.error) setMessage(googleAuthResult.error); return; }
    api("/api/auth/session", { method: "POST", body: JSON.stringify({ code: googleAuthResult.token, remember: true }) }).then((data) => finishLogin(data, "google", "Acesso realizado com Google.")).catch((error) => { localStorage.removeItem("finanflow_token"); setMessage(error.message); }).finally(() => setGoogleChecked(true));
  }, [googleAuthResult]);


  useEffect(()=>{if(!user||platformFeatures.acesso_do_assistente!==true||travado(user,"assistente")){setAssistantAdds(false);return;}api("/api/assistant-keys").then((data)=>setAssistantAdds(data?.available===true&&assistantCanAdd(data.keys))).catch(()=>setAssistantAdds(false));},[user?.id,user?.recursos?.assistente,platformFeatures.acesso_do_assistente,routeKey]);
  const voiceAllowed = (platformFeatures.lancamento_por_voz === true || assistantAdds) && voiceSupported();
  useEffect(()=>{api("/api/platform/config").then(setPlatformConfig).catch(()=>undefined);},[]);
  useEffect(()=>{if(user && !user.mfaRequired && !user.accessExpired && window.location.pathname !== "/admin")Promise.all([api("/api/platform/features"),api("/api/announcements/current")]).then(([features,notices])=>{setPlatformFeatures(features.features||{});setAnnouncements(notices.announcements||[]);}).catch(()=>undefined);},[user?.id,user?.mfaRequired,routeKey]);

  useEffect(() => {
    localStorage.removeItem("finanflow_token");
    api("/api/me").then((data) => {
      localStorage.setItem("finanflow_user", JSON.stringify(data.user));
      setUser(data.user);
    }).catch(() => undefined).finally(() => setMeChecked(true));
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      if (Date.now() - leftAt < 20000) return; // saída voluntária: nenhum 401 atrasado pode virar "sessão expirou"
      localStorage.removeItem("finanflow_token");
      localStorage.removeItem("finanflow_user");
      clearUserState();
      if (window.location.pathname === "/planejamento/dividas") {
        setDebtPlanOpen(true);
        setActiveMenu("Planejamento");
      }
      setAuthMode("login");
      setUser(null);
      setMessage(window.finanflow401 === "Token não informado." ? "" : "Sua sessão expirou. Entre novamente.");
    };
    // O teste venceu com o app aberto: troca para a tela que explica, sem mandar para o login.
    const handleExpired = () => setUser((current) => (current && !current.accessExpired ? { ...current, accessExpired: true } : current));
    window.addEventListener("finanflow:unauthorized", handleUnauthorized);
    window.addEventListener("finanflow:expired", handleExpired);
    // O plano mudou com o app aberto: busca o usuário de novo e a tela passa a mostrar o bloqueio.
    const handlePlan = () => api("/api/me").then(({ user: novo }) => setUser((atual) => (atual && JSON.stringify(atual.recursos) !== JSON.stringify(novo.recursos) ? novo : atual))).catch(() => undefined);
    window.addEventListener("finanflow:plan", handlePlan);
    return () => { window.removeEventListener("finanflow:unauthorized", handleUnauthorized); window.removeEventListener("finanflow:expired", handleExpired); window.removeEventListener("finanflow:plan", handlePlan); };
  }, []);

  useEffect(() => {
    if (!pendingInvite?.code) return;
    api(`/api/invites/${pendingInvite.code}`)
      .then((data) => setInviteInfo(data.invite))
      .catch((error) => setMessage(error.message));
  }, [pendingInvite?.code]);

  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => setMessage(""), 8000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (activeMenu !== "Casal" || !coupleSpace || coupleReady) return undefined;
    const timer = window.setInterval(() => refreshCoupleStatus({ silent: true }), 15000);
    return () => window.clearInterval(timer);
  }, [activeMenu, coupleSpace?._id, coupleReady]);

  // Se a outra pessoa sair, o espaço do casal deixa de existir: este lado volta sozinho ao individual.
  useEffect(() => {
    if (!user || !coupleReady || !coupleSpace?._id) return undefined;
    let stopped = false;
    const check = async () => {
      try {
        const data = await api("/api/spaces");
        if (stopped || (data.spaces || []).some((space) => space.type === "couple")) return;
        setCoupleInvite(null);
        await loadSpaces("individual");
        setMessage("A outra pessoa saiu do espaço do casal. Você já pode aceitar um novo convite.");
      } catch { /* tenta de novo no próximo ciclo */ }
    };
    const timer = window.setInterval(check, 15000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [user?.id, coupleReady, coupleSpace?._id]);

  useEffect(() => {
    const handleInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      setMessage("FinanFlow instalado com sucesso.");
    };
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  // Tour do primeiro acesso: a marca "visto" fica na conta; "Ver tour de novo" só reabre, sem apagar a marca.
  function closeTour() {
    setTourDone(true);
    setTourReplay(false);
    if (user && user.tourSeen === false) {
      api("/api/me/tour", { method: "PATCH", body: JSON.stringify({ seen: true }) })
        .then((data) => { localStorage.setItem("finanflow_user", JSON.stringify(data.user)); setUser(data.user); })
        .catch(() => undefined);
    }
  }

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setMessage("Instalação iniciada.");
    setInstallPrompt(null);
  }

  // Fim comum de todo login (e-mail, Google e digital).
  function finishLogin(data, method, text = "Acesso realizado com sucesso.") {
    clearUserState();
    localStorage.removeItem("finanflow_token");
    localStorage.setItem("finanflow_user", JSON.stringify(data.user));
    setUser(data.user);
    marcaOferta(method === "digital" ? "" : data.user.id);
    try { localStorage.setItem("finanflow_last_method", method); } catch { /* sem armazenamento */ }
    setMessage(text);
  }

  async function handleAuth(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const path = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      setMessage("Conectando ao servidor. O primeiro acesso pode levar um minuto...");
      const data = await api(path, { method: "POST", body: JSON.stringify(authMode === "login" ? { ...authForm, remember: authForm.remember !== false } : { ...authForm, remember: undefined }) });
      finishLogin(data, "email");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function updateAccount(account) {
    if (!activeSpaceId) return setMessage("Espaço financeiro ainda não carregado.");
    if (!account.name.trim()) return setMessage("Informe o nome da conta.");
    if (account.name.trim().length > 80) return setMessage("O nome da conta deve ter até 80 caracteres.");
    const balance = Number(account.balance || 0);
    if (!Number.isFinite(balance) || Math.abs(balance) > MAX_MONEY) return setMessage("Informe um saldo válido.");
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/accounts/${account._id}`, { method: "PUT", body: JSON.stringify({ name: account.name.trim(), ownerName: account.ownerName || firstName, balance }) });
      await loadSpaceData(activeSpaceId);
      flashSaved("balance");
      setMessage("Saldo inicial atualizado.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function addTransaction(event) {
    event.preventDefault();
    if (!activeSpaceId) return setMessage("Espaço financeiro ainda não carregado.");
    if (!txForm.description.trim()) return setMessage("Informe a descrição.");
    if (txForm.description.trim().length > 160) return setMessage("A descrição deve ter até 160 caracteres.");
    const amount = Number(txForm.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY) return setMessage("Informe um valor maior que zero.");
    if (!txForm.editScope && Number(txForm.installmentCount || 1) > 1 && amount * Number(txForm.installmentCount) > MAX_MONEY) return setMessage("O valor total do parcelamento ultrapassa o limite permitido.");
    if (!txForm.date) return setMessage("Informe a data do lançamento.");
    if (!txForm.category.trim()) return setMessage("Selecione uma categoria.");
    if (!editingTransactionId && txForm.origin === "photo") {
      const similar = findSimilarTransaction(transactions, txForm, activeMode);
      if (similar && !window.confirm(`Encontramos um lançamento parecido: ${similar.description}, ${money(similar.amount)} em ${new Intl.DateTimeFormat("pt-BR").format(new Date(`${similar.date}T12:00:00`))}. Deseja continuar mesmo assim?`)) return;
    }
    if (!editingTransactionId && txForm.origin !== "photo" && !duplicateAcknowledged.current) {
      const likely = findLikelyDuplicate(transactions, txForm);
      if (likely) { setDuplicateWarning(likely); return; }
    }
    duplicateAcknowledged.current = false;
    setDuplicateWarning(null);
    const requestId = txForm.requestId || crypto.randomUUID();
    if (!editingTransactionId && !txForm.requestId) setTxForm((current) => ({ ...current, requestId }));
    const payload = { ...txForm, reminderDays: ["despesa", "divida"].includes(txForm.type) ? (txForm.reminderDays ?? [...DEFAULT_REMINDER_DAYS]) : undefined, requestId: editingTransactionId ? undefined : requestId, description: txForm.description.trim(), category: txForm.category.trim() || "Outro", amount, installmentCount: Number(txForm.installmentCount || 1), accountId: txForm.accountId || null, responsibleName: firstName };
    const path = editingTransactionId ? `/api/spaces/${activeSpaceId}/transactions/${editingTransactionId}${txForm.editScope ? "/pending-series" : ""}` : `/api/spaces/${activeSpaceId}/transactions`;
    if (savingTransaction.current) return;
    // Lançamento simples novo aparece na lista na hora e é confirmado com o servidor depois; os demais (edição, parcelas, recorrência) esperam a resposta.
    const optimistic = !editingTransactionId && !txForm.editScope && Number(txForm.installmentCount || 1) <= 1 && (!txForm.recurrence || txForm.recurrence === "none");
    const draft = { ...txForm, requestId };
    const tempId = `tmp-${requestId}`;
    const finishForm = () => {
      window.clearTimeout(closeFormTimer.current);
      closeFormTimer.current = window.setTimeout(() => { setEditingTransactionId(""); setTxForm(createTransactionForm()); setTransactionFormOpen(false); }, 900);
    };
    savingTransaction.current = true;
    if (optimistic) {
      setTransactions((current) => [{ ...payload, accountId: payload.accountId || defaultAccountId(accounts) || null, _id: tempId, spaceId: activeSpaceId, optimistic: true }, ...current]);
      flashSaved("transaction");
      finishForm();
    } else {
      setLoading(true);
    }
    try {
      const saved = await api(path, { method: editingTransactionId ? (txForm.editScope ? "PATCH" : "PUT") : "POST", body: JSON.stringify(payload) });
      if (!editingTransactionId && txForm.origin === "photo" && txForm.ocrMerchant && txForm.category) {
        api("/api/merchant-category-map", { method: "POST", body: JSON.stringify({ displayName: txForm.ocrMerchant, category: txForm.category }) }).catch(() => {});
      }
      if (!optimistic) { flashSaved("transaction"); finishForm(); }
      const voice = voiceDraft.current;
      voiceDraft.current = null;
      // Voz: se a pessoa corrigiu categoria ou conta, lembra dessa palavra (só neste aparelho) para as próximas vezes.
      if (voice && txForm.description === voice.description && String(txForm.amount) === voice.amount && (txForm.category !== voice.category || String(txForm.accountId || "") !== String(voice.accountId || ""))) {
        import("./voice-parse.js").then((module) => module.rememberPreference(voice.keyword, txForm.category, txForm.accountId)).catch(() => undefined);
      }
      await loadSpaceData(activeSpaceId);
      const createdId = !editingTransactionId ? (saved?.transaction?._id || saved?.transactions?.[0]?._id) : null;
      if (createdId) setUndoEntry({ id: createdId, label: payload.description });
      setMessage(txForm.editScope ? "Parcela escolhida e pendentes seguintes atualizadas. Pagamentos concluídos preservados." : editingTransactionId ? "Lançamento atualizado." : "Lançamento salvo.");
    } catch (error) {
      // O servidor recusou: desfaz o item otimista e devolve o formulário com tudo o que a pessoa digitou.
      window.clearTimeout(closeFormTimer.current);
      if (optimistic) {
        setTransactions((current) => current.filter((item) => item._id !== tempId));
        setTxForm(draft);
        setEditingTransactionId("");
        setActiveMenu("Lançamentos");
        setTransactionFormOpen(true);
      }
      setMessage(`Não foi possível salvar. ${error.message} Seus dados continuam no formulário.`);
      if (error.retryable) loadSpaceData(activeSpaceId).catch(() => undefined);
    } finally {
      savingTransaction.current = false;
      if (!optimistic) setLoading(false);
    }
  }

  useEffect(() => { if (!undoEntry) return undefined; const timer = window.setTimeout(() => setUndoEntry(null), 10000); return () => window.clearTimeout(timer); }, [undoEntry]);
  useEffect(() => { duplicateAcknowledged.current = false; setDuplicateWarning(null); }, [txForm.amount, txForm.description, txForm.date]);

  async function undoLastEntry() {
    const entry = undoEntry;
    if (!entry || !activeSpaceId) return;
    setUndoEntry(null);
    setLoading(true);
    setMessage("Desfazendo...");
    try {
      await api(`/api/spaces/${activeSpaceId}/transactions/${entry.id}`, { method: "DELETE" });
      await loadSpaceData(activeSpaceId);
      setMessage(`Lançamento desfeito: ${entry.label}.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function editTransaction(transaction) {
    if(transaction.seriesId && transaction.status !== "pendente")return setMessage("Pagamentos concluídos são preservados. Escolha uma parcela pendente da série para editar.");
    setEditingTransactionId(transaction._id);
    setTxForm({
      editScope: transaction.seriesId ? "pending_following" : undefined,
      seriesSnapshot: transaction.seriesId ? transactions.filter(item=>item.seriesId===transaction.seriesId && String(item.spaceId)===String(transaction.spaceId)).map(item=>({id:item._id,updatedAt:item.updatedAt||null,revision:Number(item.__v||0)})) : undefined,
      type: transaction.type,
      description: transaction.description,
      amount: String(transaction.amount || ""),
      date: transaction.date || today,
      category: transaction.category || "Moradia",
      status: transaction.status || "pendente",
      fundingSource: transaction.fundingSource || (transaction.type === "receita" && /vale[-\s]?(refei|alimenta)/i.test(transaction.description || "") ? "meal" : "cash"),
      accountId: transaction.accountId || "",
      recurrence: transaction.recurrence || "none",
      installmentCount: String(transaction.installmentCount || 1),
      time: transaction.time || "",
      paymentMethod: transaction.paymentMethod || "Não informado",
      notes: transaction.notes || "",
      reminderDays: Array.isArray(transaction.reminderDays) ? transaction.reminderDays : [0],
      origin: "manual",
    });
    setTransactionFormOpen(true);
    setActiveMenu("Lançamentos");
  }

  async function saveGoal(event) {
    event.preventDefault();
    const description = goalForm.description.trim();
    const amount = Number(goalForm.amount);
    if (!description) return setMessage("Informe o nome da meta ou reserva.");
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY) return setMessage("Informe um valor maior que zero.");
    setLoading(true);
    try {
      const existing = editingGoalId ? transactions.find((item) => item._id === editingGoalId) : null;
      const path = existing ? `/api/spaces/${activeSpaceId}/transactions/${existing._id}` : `/api/spaces/${activeSpaceId}/transactions`;
      await api(path, { method: existing ? "PUT" : "POST", body: JSON.stringify({ type: "meta", description, amount, goalTarget: Number(goalForm.target) > 0 ? Number(goalForm.target) : undefined, date: existing?.date || today, category: "Planejamento", status: "pago", recurrence: "none", installmentCount: 1, accountId: existing?.accountId || null, responsibleName: firstName }) });
      await loadSpaceData(activeSpaceId);
      flashSaved("goal");
      setMessage(existing ? "Meta atualizada." : "Dinheiro separado para o planejamento.");
      return true;
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function savePurchasePlan(event) {
    event.preventDefault();
    const item = buyForm.item.trim();
    const total = Number(buyForm.total);
    const monthlyLimit = Number(buyForm.monthlyLimit);
    if (!item) return setMessage("Informe o que deseja comprar.");
    if (!Number.isFinite(total) || total <= 0 || total > MAX_MONEY) return setMessage("Informe o valor total da compra.");
    if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0 || monthlyLimit > MAX_MONEY) return setMessage("Informe o prazo em meses.");
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/purchase-plans`, { method: "POST", body: JSON.stringify({ item, total, monthlyLimit }) });
      setBuyForm({ item: "", total: "", monthlyLimit: "" });
      await loadSpaceData(activeSpaceId);
      flashSaved("plan");
      setMessage("Objetivo de compra adicionado ao planejamento.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function deletePurchasePlan(plan) {
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/purchase-plans/${plan._id}`, { method: "DELETE" });
      await loadSpaceData(activeSpaceId);
      setMessage("Planejamento de compra removido.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function editGoal(goal) {
    setEditingGoalId(goal._id);
    setGoalForm({ description: goal.description || "", amount: String(goal.amount || ""), target: goal.goalTarget ? String(goal.goalTarget) : "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function deleteGoal(goal) {
    setGoalToDelete(goal);
  }

  async function confirmDeleteGoal() {
    const goal = goalToDelete;
    if (!goal) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/transactions/${goal._id}`, { method: "DELETE" });
      if (editingGoalId === goal._id) { setEditingGoalId(""); setGoalForm({ description: "", amount: "" }); }
      await loadSpaceData(activeSpaceId);
      flashSaved("confirm", 900); await pause(900);
      setGoalToDelete(null);
      setMessage("Meta excluída e valor devolvido ao saldo. Está na Lixeira, em Configurações.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function markTransactionPaid(transaction) {
    if (!activeSpaceId) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/transactions/${transaction._id}/status`, { method: "PATCH", body: JSON.stringify({ status: "pago" }) });
      await loadSpaceData(activeSpaceId);
      if (dueTransactions.some((item) => item._id === transaction._id)) {
        setJustPaid((list) => [...list, transaction]);
        setTimeout(() => setJustPaid((list) => list.filter((item) => item._id !== transaction._id)), 1600);
      }
      setMessage(transaction.type === "receita" ? "Recebimento confirmado." : "Pagamento confirmado.");
      flashSaved("confirm", 900); await pause();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function snoozeTransaction(transaction, reminderDate) {
    if (!activeSpaceId) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/transactions/${transaction._id}/reminder`, { method: "PATCH", body: JSON.stringify({ reminderDate }) });
      flashSaved("snooze"); await pause();
      await loadSpaceData(activeSpaceId);
      setMessage(`Lembrete reagendado para ${new Intl.DateTimeFormat("pt-BR").format(new Date(`${reminderDate}T12:00:00`))}.`);
      return true;
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function deleteTransaction(transaction) {
    if (!activeSpaceId) return setMessage("Selecione um espaço antes de excluir o lançamento.");
    setTransactionToDelete(transaction);
  }

  function openTransfer() {
    if (!multiAccount) { setActiveMenu("Contas"); return setMessage("Para transferir entre contas, ative a função Múltiplas contas."); }
    setTransferChoiceOpen(true);
  }

  async function saveTransfer(payload) {
    if (!activeSpaceId) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/transfers`, { method: "POST", body: JSON.stringify(payload) });
      await loadSpaceData(activeSpaceId);
      flashSaved("transfer"); await pause();
      setTransferOpen(false);
      setMessage("Transferência registrada. O saldo total não mudou.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function cancelRecurrence() {
    const transactionId = recurrenceToCancel;
    setLoading(true);
    try {
      const result = await api(`/api/spaces/${activeSpaceId}/transactions/${transactionId}/cancel-recurrence`, { method: "POST" });
      await loadSpaceData(activeSpaceId);
      flashSaved("confirm", 900); await pause();
      setRecurrenceToCancel("");
      setEditingTransactionId(""); setTxForm(createTransactionForm()); setTransactionFormOpen(false);
      setMessage(`Recorrência cancelada. ${result.removed} mês(es) pendente(s) removido(s); os pagos foram mantidos.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function confirmDeleteTransaction() {
    const transaction = transactionToDelete;
    if (!transaction) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/transactions/${transaction._id}`, { method: "DELETE" });
      await loadSpaceData(activeSpaceId);
      flashSaved("confirm", 900); await pause(900);
      setTransactionToDelete(null);
      setMessage("Lançamento excluído. Está na Lixeira, em Configurações, caso precise restaurar.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function createCouple(partnerName) {
    const normalizedPartnerName = partnerName?.trim() || "Parceiro(a)";
    if (normalizedPartnerName.length > 80) return setMessage("O nome da outra pessoa deve ter até 80 caracteres.");
    setLoading(true);
    try {
      const data = await api("/api/spaces/couple", { method: "POST", body: JSON.stringify({ partnerName: normalizedPartnerName }) });
      setCoupleInvite(data.invite || null);
      await loadSpaces("individual");
      setActiveMenu("Casal");
      setMessage(data.invite ? "Convite do casal criado. O modo casal será liberado quando a outra pessoa aceitar." : "O espaço do casal já está ativo.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function refreshCoupleStatus({ silent = false } = {}) {
    if (!silent) setLoading(true);
    try {
      const data = await api("/api/spaces");
      const loaded = data.spaces || [];
      const updatedCouple = loaded.find((space) => space.type === "couple");
      setSpaces(loaded);
      if (updatedCouple && Number(updatedCouple.memberCount || 0) > 1) {
        setCoupleInvite(null);
        if (!silent) setMessage("Convite aceito. O modo casal está ativo.");
      } else if (!silent) {
        setMessage("O convite ainda está aguardando aceite.");
      }
    } catch (error) {
      if (!silent) setMessage(error.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  async function goToCouple() {
    if (!coupleSpace) {
      setActiveMenu("Casal");
      return;
    }
    if (!coupleReady) {
      setActiveMenu("Casal");
      return;
    }
    setSwitchingSpace(true);
    try {
      const data = await api("/api/spaces");
      const loaded = data.spaces || [];
      const refreshedCouple = loaded.find((space) => space.type === "couple") || coupleSpace;
      setSpaces(loaded);
      setActiveMode("couple");
      localStorage.setItem(ACTIVE_MODE_KEY, "couple");
      setActiveSpaceId(refreshedCouple._id);
      setReserve(Number(refreshedCouple.reserve ?? 0));
      setAccounts([]);
      setTransactions([]);
      setActiveMenu("Início");
      await loadSpaceData(refreshedCouple._id);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSwitchingSpace(false);
    }
  }

  async function goToIndividual() {
    const selected = individualSpace?._id || spaces.find((space) => space.type !== "couple")?._id || "";
    setActiveMode("individual");
    localStorage.setItem(ACTIVE_MODE_KEY, "individual");
    setActiveSpaceId(selected);
    setReserve(Number(individualSpace?.reserve ?? 0));
    setAccounts([]);
    setTransactions([]);
    setActiveMenu("Início");
    setSwitchingSpace(true);
    try {
      if (selected) await loadSpaceData(selected);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSwitchingSpace(false);
    }
  }

  async function resetSpaceData() {
    if (!activeSpaceId) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/reset`, { method: "DELETE" });
      setEditingTransactionId("");
      setTxForm(createTransactionForm());
      setTransactionFormOpen(false);
      setGoalForm({ description: "", amount: "" });
      await loadSpaceData(activeSpaceId);
      flashSaved("confirm", 900); await pause();
      setMessage("Dados financeiros zerados.");
      return true;
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveReserve() {
    if (!activeSpaceId) return setMessage("Selecione um espaço antes de salvar a reserva.");
    const normalizedReserve = Number(reserve);
    if (!Number.isFinite(normalizedReserve) || normalizedReserve < 0 || normalizedReserve > MAX_MONEY) return setMessage("Informe uma reserva válida.");
    setLoading(true);
    try {
      const data = await api(`/api/spaces/${activeSpaceId}/settings`, { method: "PATCH", body: JSON.stringify({ reserve: normalizedReserve }) });
      setSpaces((current) => current.map((space) => space._id === data.space._id ? data.space : space));
      setReserve(Number(data.space.reserve ?? 0));
      flashSaved("reserve");
      setMessage("Limite protegido salvo neste espaço.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function clearUserState() {
    setSpaces([]);
    setActiveSpaceId("");
    setAccounts([]);
    setTransactions([]);
    setDataReady(false);
    setSwitchingSpace(false);
    setBuscaAberta(false);
    setTourDone(false);
    setTourReplay(false);
    setActiveMode("individual");
    localStorage.removeItem(ACTIVE_MODE_KEY);
    setActiveMenu("Início");
    setTxForm(createTransactionForm());
    setTransactionFormOpen(false);
    setGoalForm({ description: "", amount: "" });
    setEditingTransactionId("");
    setBuyForm({ item: "", total: "", installments: "1" });
    setReserve(0);
    setCoupleInvite(null);
    setAuthForm({ name: "", email: "", password: "" });
    spaceRequestId.current += 1;
  }

  async function logoutEverywhere() {
    leftAt = Date.now();
    setLoading(true);
    try { await api("/api/auth/logout-all", { method: "POST", body: JSON.stringify({}) }); } catch (error) { setMessage(error.message); return; } finally { setLoading(false); }
    localStorage.removeItem("finanflow_token");
    localStorage.removeItem("finanflow_user");
    clearUserState();
    setAuthMode("login");
    setMessage("Você saiu de todos os dispositivos. Entre novamente para continuar.");
    setUser(null);
  }

  async function logout() {
    leftAt = Date.now();
    setMessage("Saindo...");
    try { await api("/api/auth/logout", { method: "POST" }); } catch (error) { setMessage(error.message); return error.message; }
    localStorage.removeItem("finanflow_token");
    localStorage.removeItem("finanflow_user");
    clearUserState();
    setAuthMode("login");
    setMessage("");
    setUser(null);
  }

  // O erro (senha errada, por exemplo) volta para a janela de confirmação, que continua aberta.
  async function deleteUserAccount(password) {
    setLoading(true);
    try {
      await api("/api/me", { method: "DELETE", body: JSON.stringify({ password }) });
      logout();
    } finally {
      setLoading(false);
    }
  }

  async function acceptInvite() {
    if (!pendingInvite?.code) return;
    setLoading(true);
    setMessage("");
    try {
      await api(`/api/invites/${pendingInvite.code}/accept`, { method: "POST" });
      setPendingInvite(null);
      setInviteInfo(null);
      window.history.replaceState({}, "", "/");
      await loadSpaces("couple");
      setMessage("Convite aceito. O modo casal está ativo.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }


  if (window.location.pathname === "/status") return <StatusPage />;

  if (emailVerificationToken) {
    return <VerifyEmailScreen token={emailVerificationToken} onComplete={() => {
      window.history.replaceState({}, "", "/");
      setEmailVerificationToken("");
      if (user) api("/api/me").then((data) => { localStorage.setItem("finanflow_user", JSON.stringify(data.user)); setUser(data.user); }).catch(() => undefined);
    }} />;
  }

  if (passwordResetToken) {
    return <ResetPasswordScreen token={passwordResetToken} onComplete={() => {
      window.history.replaceState({}, "", "/");
      setPasswordResetToken("");
      setAuthMode("login");
    }} />;
  }

  async function leaveCoupleSpace() {
    if (!coupleSpace?._id) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${coupleSpace._id}/members/me`, { method: "DELETE" });
      flashSaved("confirm", 900); await pause();
      setCoupleInvite(null);
      await loadSpaces("individual");
      setActiveMenu("Início");
      setMessage("Você saiu do espaço do casal. Seus dados individuais continuam preservados.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }


  // Depois de todos os hooks: o app pode abrir e fechar Termos/Privacidade sem remontar.
  if (["/privacidade", "/termos"].includes(window.location.pathname)) {
    return <LegalPage type={window.location.pathname === "/privacidade" ? "privacy" : "terms"} onBack={closeLegal} />;
  }

  if (!user && !(meChecked && googleChecked)) {
    return <BootLoading />;
  }

  if (user?.accessExpired && !user.mfaRequired) return <Suspense fallback={<BootLoading />}><TrialEnded api={api} user={user} loading={loading} deleteAccount={deleteUserAccount} onLogout={logout} /></Suspense>;

  // Logado, mas ainda sem saber se há conta: tela neutra (nunca o Início por trás do tour ou do card de primeira conta).
  if (user && !user.mfaRequired && !dataReady && window.location.pathname !== "/admin") return <BootLoading tipo={activeMenu === "Lançamentos" ? "lancamentos" : activeMenu === "Contas" ? "contas" : "inicio"} />;

  if (!user) {
    return <Suspense fallback={<BootLoading />}><AuthScreen pendingInvite={pendingInvite} authMode={authMode} setAuthMode={setAuthMode} authForm={authForm} setAuthForm={setAuthForm} handleAuth={handleAuth} finishLogin={finishLogin} loading={loading} message={message} setMessage={setMessage} /></Suspense>;
  }

  if (user.mfaRequired || securityOpen) return <Suspense fallback={<p role="status">Carregando segurança...</p>}><MfaPanel api={api} user={user} challenge={user.mfaRequired} onUser={next => { localStorage.setItem("finanflow_user", JSON.stringify(next)); setUser(next); }} onClose={() => setSecurityOpen(false)} onLogout={logout} /></Suspense>;

  if(platformConfig?.maintenanceMode&&!user.isAdmin)return <main className="maintenance-page"><ShieldCheck size={48}/><span className="eyebrow">Manutenção programada</span><h1>FinanFlow está em manutenção</h1><p>{platformConfig.maintenanceMessage}</p><button onClick={()=>window.location.reload()}>Verificar novamente</button></main>;

  if (window.location.pathname === "/admin") {
    return <Suspense fallback={<p role="status">Carregando administração...</p>}><AdminApp api={api} user={user} onExit={() => { window.history.pushState({}, "", "/"); bumpRoute(); }} onLogout={logout} /></Suspense>;
  }

  if (pendingInvite) {
    return <Suspense fallback={<BootLoading />}><InviteAccept invite={inviteInfo} loading={loading} message={message} acceptInvite={acceptInvite} /></Suspense>;
  }

  const avisoGeral = platformConfig?.globalNoticeEnabled ? platformConfig.globalNotice : "";
  const temAviso = Boolean(avisoGeral || announcements.length || dueEntries.length || naoLidos); // a bolinha só acende com aviso de verdade
  const openNew = () => { setActiveMenu("Lançamentos"); setTxForm(createTransactionForm()); setEditingTransactionId(""); setTransactionFormOpen(true); };
  const bloqueio = { api, user, onUser: setUser, onInicio: () => goToMenu("Início"), onPedir: (plano) => { goToMenu("Configurações"); setPedido(plano); } };
  const telaTravada = travado(user, TELAS[activeMenu]) && TELAS[activeMenu];
  const ligados = { transferir: multiAccount, planejamento: platformFeatures.planejamento !== false, relatorios: platformFeatures.relatorios !== false };
  return (
    <main className={`finanflow-app ${hideValues ? "values-hidden" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          {document.documentElement.dataset.brand === "orion" ? <OrionBrand /> : (<>
          <div className="brand-icon" aria-hidden="true"><FinanFlowMark size={40} /></div>
          <div>
            <strong>Finan<b>Flow</b></strong>
            <span>Suas finanças em fluxo</span>
          </div>
          </>)}
        </div>

        <nav className="sidebar-nav">
          {menu.filter(({label})=>{const key={Planejamento:"planejamento","Relatórios":"relatorios"}[label];return !key||platformFeatures[key]!==false;}).map(({ label, shortLabel, icon: Icon }) => (
            <button key={label} className={activeMenu === label ? "active" : ""} onClick={() => goToMenu(label)} aria-label={label}>
              <Icon size={20} strokeWidth={2.4} aria-hidden="true" />
              <span className="nav-label-full">{label}</span>
              <span className="nav-label-short">{shortLabel}</span>
            </button>
          ))}
          {multiAccount && <button className="nav-transferir" onClick={openTransfer} aria-label="Transferir">
            <ArrowLeftRight size={20} strokeWidth={2.4} aria-hidden="true" />
            <span className="nav-label-full">Transferir</span>
            <span className="nav-label-short">Transferir</span>
          </button>}
          {[["Configurações", Settings, ["Configurações"]], ["Perfil", UserRound, ["Perfil"]], ["Espaço do casal", HeartHandshake, ["Casal"]]].filter(([label, , menus]) => label === "Configurações" || label === "Espaço do casal" || menus.includes(activeMenu)).map(([label, Icon, menus]) => (
            <button key={label} className={menus.includes(activeMenu) ? "active" : ""} onClick={() => goToMenu(menus[0])} aria-label={label} aria-current={menus.includes(activeMenu) ? "page" : undefined}>
              <Icon size={20} strokeWidth={2.4} aria-hidden="true" />
              <span className="nav-label-full">{label}</span>
              <span className="nav-label-short">{label === "Configurações" ? "Config." : label === "Espaço do casal" ? "Casal" : label}</span>
            </button>
          ))}
        </nav>

        <SidebarAccounts accounts={accounts} transactions={transactions} onOpen={() => setActiveMenu("Contas")} />

        <div className="sidebar-user-zone">
        <div className={`sidebar-profile-area ${profileMenuOpen ? "is-open" : ""}`} ref={profileMenuRef}>
          {profileMenuOpen && (
            <section className="profile-space-menu" role="menu" aria-label="Alternar espaço financeiro">
              <div className="profile-menu-head"><Avatar name={user.name} photo={user.profilePhoto} /><span><strong>{firstName}</strong><small>Espaço atual</small></span></div>
              <button type="button" className="profile-menu-action" role="menuitem" onClick={() => { setProfileMenuOpen(false); goToMenu("Perfil"); }}><UserRound size={18} aria-hidden="true" />Perfil</button>
              <button type="button" className="profile-menu-action" role="menuitem" onClick={() => { setProfileMenuOpen(false); goToMenu("Configurações"); }}><Settings size={18} aria-hidden="true" />Configurações</button>
              {coupleMenuState.enabled && <>
                <span className="profile-menu-label">Meus espaços</span>
                <button type="button" className={`profile-space-option ${activeMode === "individual" ? "active" : ""}`} role="menuitemradio" aria-checked={activeMode === "individual"} onClick={() => { setProfileMenuOpen(false); goToIndividual(); }}>
                  <UserRound size={19} aria-hidden="true" /><span><strong>Individual</strong><small>Só os seus lançamentos</small></span>{activeMode === "individual" && <Check size={18} aria-hidden="true" />}
                </button>
                <button type="button" className={`profile-space-option ${activeMode === "couple" ? "active" : ""}`} role="menuitemradio" aria-checked={activeMode === "couple"} onClick={() => { setProfileMenuOpen(false); goToCouple(); }}>
                  <HeartHandshake size={19} aria-hidden="true" /><span><strong>Casal</strong><small>{coupleMenuState.subtitle}</small></span>{activeMode === "couple" && <Check size={18} aria-hidden="true" />}
                </button>
              </>}
              <div className="profile-menu-divider" />
              {user.isAdmin && <button type="button" className="profile-menu-action admin-link" role="menuitem" onClick={() => { window.history.pushState({}, "", "/admin"); bumpRoute(); }}><Server size={18} aria-hidden="true" />Administração</button>}
              <button type="button" className="profile-menu-action logout" role="menuitem" onClick={() => { setProfileMenuOpen(false); setSairConfirm(true); }}><LogOut size={18} aria-hidden="true" />Sair da conta</button>
            </section>
          )}
          <button type="button" className="busca-abrir" aria-label="Pesquisar" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title="Pesquisar (Ctrl+K)" onClick={() => { setProfileMenuOpen(false); setBuscaAberta(true); }}><Search size={20} aria-hidden="true" /><span>Pesquisar</span><kbd>Ctrl K</kbd></button>
          <button type="button" className="sino" aria-label={temAviso ? "Avisos: há aviso para ver" : "Avisos"} aria-haspopup="dialog" onClick={() => { setProfileMenuOpen(false); setAvisosAbertos(true); }}><Bell size={20} aria-hidden="true" />{temAviso && <i aria-hidden="true" />}</button>
          <button type="button" className="sidebar-profile profile-menu-trigger" aria-label="Abrir menu do perfil" aria-haspopup="menu" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}>
            {activeCoupleSpace?.members?.length ? (
              <span className="sidebar-couple-avatars" aria-label="Perfis do casal">
                {activeCoupleSpace.members.slice(0, 2).map((member) => {
                  const isCurrentUser = String(member.id) === String(user?.id || user?._id);
                  return <Avatar key={member.id || member.name} name={member.firstName || member.name} photo={isCurrentUser ? (user.profilePhoto || member.profilePhoto) : member.profilePhoto} />;
                })}
              </span>
            ) : <Avatar name={user.name} photo={user.profilePhoto} />}
            <span className="profile-trigger-copy"><strong>{firstName}</strong><span>{activeCoupleSpace ? "Modo casal" : "Modo individual"}</span></span>
            <ChevronDown className="profile-chevron" size={16} aria-hidden="true" />
          </button>
        </div>

        </div>
      </aside>

      <section className="main-content">
        {platformConfig?.globalNoticeEnabled&&platformConfig.globalNotice&&<div className="platform-notice"><Megaphone size={17}/>{platformConfig.globalNotice}</div>}
        {announcements.slice(0,2).map(notice=><div className="platform-notice" key={notice._id}><Megaphone size={17}/><span><strong>{notice.title}</strong> — {notice.message}</span></div>)}
        {(activeMenu === "Contas" && multiAccount) || ["Configurações", "Perfil", "Casal", "Assistente", "Importar extrato", "Conectar assistente"].includes(activeMenu) ? <i className="hero-home" hidden /> : <Hero firstName={firstName} user={user} coupleSpace={activeCoupleSpace} summary={hasChoice && saldoComBotao && balanceView === "principal" ? principalSummary : summary} balanceView={hasChoice && saldoComBotao ? balanceView : ""} onBalanceView={chooseBalanceView} hasData={hasData} activeMenu={activeMenu} hideValues={hideValues} toggleValuePrivacy={toggleValuePrivacy} proprias={proprias} transactions={transactions} onNew={(type) => { setActiveMenu("Lançamentos"); setTxForm(createTransactionForm(type)); setEditingTransactionId(""); setTransactionFormOpen(true); }} onTransfer={openTransfer} onReports={platformFeatures.relatorios !== false ? () => setActiveMenu("Relatórios") : undefined} onPlanning={platformFeatures.planejamento !== false ? () => setActiveMenu("Planejamento") : undefined} onAssistant={() => setActiveMenu("Assistente")} onCoupleSpace={() => setActiveMenu("Casal")} />}
        {/* Na página (não flutua): nunca cobre o menu Novo, o Enviar nem outro botão. */}
        {(dueTransactions.length > 0 || justPaid.length > 0) && !transactionFormOpen && <Suspense fallback={null}><DueReminder transactions={dueTransactions} open={dueReminderOpen} setOpen={setDueReminderOpen} markPaid={(item) => setPayConfirm(item)} justPaid={justPaid} weekText={weekText} snooze={snoozeTransaction} loading={loading} currentUserId={user?.id || user?._id} activeMode={activeMode} /></Suspense>}
        {activeMenu === "Início" && <Inicio proprias={proprias} hideValues={hideValues} onPlanning={platformFeatures.planejamento !== false ? () => setActiveMenu("Planejamento") : undefined} summary={summary} hasData={hasData} setActiveMenu={setActiveMenu} reserve={reserve} transactions={transactions} selectedMonthKey={selectedMonthKey} activeMode={activeMode} />}
        {activeMenu === "Lançamentos" && <Lancamentos spaceId={activeSpaceId} reload={() => loadSpaceData(activeSpaceId)} onSettle={setPayConfirm} cancelRecurrence={setRecurrenceToCancel} voiceOn={voiceAllowed} autoVoice={autoVoice} voiceDraft={voiceDraft} dataReady={dataReady} txForm={txForm} setTxForm={setTxForm} addTransaction={addTransaction} transactions={transactions} accounts={accounts} editingTransactionId={editingTransactionId} setEditingTransactionId={setEditingTransactionId} editTransaction={editTransaction} deleteTransaction={deleteTransaction} loading={loading} formOpen={transactionFormOpen} setFormOpen={setTransactionFormOpen} selectedMonthKey={selectedMonthKey} setSelectedMonthKey={setSelectedMonthKey} activeMode={activeMode} multiAccount={multiAccount} duplicateWarning={duplicateWarning} acknowledgeDuplicate={() => { duplicateAcknowledged.current = true; }} />}
        {activeMenu === "Contas" && (multiAccount
          ? <Suspense fallback={<Esqueleto tipo="contas" rotulo="Carregando contas…" />}><MultiAccounts key={menuTap} bloqueio={travado(user, "multiconta") && bloqueio} userId={user?.id || user?._id} hideValues={hideValues} onToggleHide={toggleValuePrivacy} onTransfer={openTransfer} dataReady={dataReady} accounts={accounts} transactions={transactions} api={api} spaceId={activeSpaceId} reload={() => loadSpaceData(activeSpaceId)} setMessage={setMessage} onNewTransaction={(accountId) => { setActiveMenu("Lançamentos"); setTxForm({ ...createTransactionForm(), accountId: String(accountId) }); setEditingTransactionId(""); setTransactionFormOpen(true); }} /></Suspense>
          : <Contas accounts={accounts} setAccounts={setAccounts} updateAccount={updateAccount} summary={summary} activeMode={activeMode} loading={loading} />)}
        {telaTravada && <Suspense fallback={<Esqueleto />}><Bloqueio key={activeMenu} {...bloqueio} recurso={telaTravada} titulo="h1" metas={telaTravada === "planejamento" ? transactions.filter((item) => item.type === "meta" && String(item.createdBy) === String(user.id)) : []} onDevolver={deleteGoal} /></Suspense>}
        {!telaTravada && activeMenu === "Planejamento" && debtPlanOpen && <PlanningGuard resetKey={activeSpaceId} onBack={() => openDebtPlan(false)}><DebtPlanPage key={activeSpaceId} api={api} spaceId={activeSpaceId} currentUserId={user?.id || user?._id} back={() => openDebtPlan(false)} monthlyOnly /></PlanningGuard>}
        {!telaTravada && activeMenu === "Planejamento" && !debtPlanOpen && <PlanningGuard resetKey={activeSpaceId} onBack={() => setActiveMenu("Início")}><Planejamento monthKey={selectedMonthKey} onMonth={setSelectedMonthKey} monthChoices={monthOptions(selectedMonthKey).map((item) => ({ value: item.key, label: item.label }))} openDebtPlan={() => openDebtPlan(true)} api={api} spaceId={activeSpaceId} summary={summary} hasData={hasData} buyForm={buyForm} setBuyForm={setBuyForm} purchasePlans={purchasePlans} savePurchasePlan={savePurchasePlan} deletePurchasePlan={deletePurchasePlan} transactions={transactions} goalForm={goalForm} setGoalForm={setGoalForm} saveGoal={saveGoal} editGoal={editGoal} deleteGoal={deleteGoal} editingGoalId={editingGoalId} cancelGoalEdit={() => { setEditingGoalId(""); setGoalForm({ description: "", amount: "" }); }} loading={loading} activeMode={activeMode} currentUserId={user?.id || user?._id} reserve={reserve} /></PlanningGuard>}
        {activeMenu === "Relatórios" && <Relatorios bloqueio={travado(user, "relatorios") && bloqueio} spaceId={activeSpaceId} transactions={transactions} selectedMonthKey={selectedMonthKey} activeMode={activeMode} summary={summary} reserve={reserve} relatorioId={relatorioCompleto} abrirRelatorio={setRelatorioCompleto} hideValues={hideValues} />}
        {!telaTravada && activeMenu === "Assistente" && <Suspense fallback={<Esqueleto rotulo="Carregando assistente..." />}><Agente key={activeSpaceId} api={api} spaceId={activeSpaceId} onChanged={() => loadSpaceData(activeSpaceId).catch(() => undefined)} onExtrato={() => setActiveMenu("Importar extrato")} onConectar={() => setActiveMenu("Conectar assistente")} ia={platformFeatures.assistente === true ? <Assistant api={api} spaceId={activeSpaceId} /> : null} /></Suspense>}
        {!telaTravada && activeMenu === "Importar extrato" && <Suspense fallback={<Esqueleto rotulo="Carregando extrato..." />}><Extrato key={activeSpaceId} api={api} spaceId={activeSpaceId} onChanged={() => loadSpaceData(activeSpaceId).catch(() => undefined)} /></Suspense>}
        {!telaTravada && activeMenu === "Conectar assistente" && <Suspense fallback={<Esqueleto rotulo="Carregando..." />}><Conectar api={api} hasCouple={Boolean(coupleSpace)} /></Suspense>}
        {(activeMenu === "Configurações" || activeMenu === "Perfil") && <Config key={`${activeMenu}-${menuTap}`} bloqueio={bloqueio} pedido={pedido} limparPedido={setPedido} notify={setMessage} view={activeMenu === "Perfil" ? "perfil" : "hub"} logoutEverywhere={logoutEverywhere} reserve={reserve} setReserve={setReserve} saveReserve={saveReserve} user={user} setUser={setUser} firstName={firstName} email={user.email} coupleSpace={coupleSpace} coupleReady={coupleReady} setActiveMenu={setActiveMenu} activeMode={activeMode} activeSpaceId={activeSpaceId} refreshSpaceData={() => loadSpaceData(activeSpaceId)} leaveCoupleSpace={leaveCoupleSpace} logout={logout} resetSpaceData={resetSpaceData} deleteUserAccount={deleteUserAccount} loading={loading} installPrompt={installPrompt} isInstalled={isInstalled} installApp={installApp} accounts={accounts} transactions={transactions} replayTour={() => { setTourReplay(true); }} assistantAccess={platformFeatures.acesso_do_assistente === true} onSecurity={() => setSecurityOpen(true)} abrirRelatorio={setRelatorioId} />}
        {sairConfirm && <ConfirmationModal confirmation={{ eyebrow: "Sessão neste aparelho", title: "Sair da conta?", description: "Você será desconectado neste aparelho e terá de entrar de novo.", note: "Isso não apaga nenhum dado.", confirmLabel: "Sair" }} loading={loading} close={() => setSairConfirm(false)} confirm={async () => { setSairConfirm(false); await logout(); }} />}
      
        {activeMenu === "Casal" && <Casal user={user} setActiveMenu={setActiveMenu} coupleSpace={coupleSpace} coupleReady={coupleReady} coupleInvite={coupleInvite} createCouple={createCouple} leaveCoupleSpace={leaveCoupleSpace} refreshCoupleStatus={refreshCoupleStatus} setMessage={setMessage} firstName={firstName} loading={loading} />}
        {payConfirm && <ConfirmationModal confirmation={{ eyebrow: payConfirm.type === "receita" ? "Confirmar recebimento" : "Confirmar pagamento", title: `Marcar “${payConfirm.description}” como ${payConfirm.type === "receita" ? "recebido" : "pago"}?`, description: `${money(payConfirm.amount)} ${payConfirm.type === "receita" ? "entrarão" : "sairão"} do seu saldo agora.`, note: "Você pode corrigir depois editando o lançamento.", confirmLabel: payConfirm.type === "receita" ? "Marcar recebido" : "Marcar pago", ok: true }} loading={loading} close={() => setPayConfirm(null)} confirm={async () => { await markTransactionPaid(payConfirm); setPayConfirm(null); }} />}
        {transferChoiceOpen && <Suspense fallback={null}><TransferChoice accounts={accounts} api={api} setMessage={setMessage} onChanged={() => loadSpaceData(activeSpaceId)} onClose={() => setTransferChoiceOpen(false)} onOwn={() => { setTransferChoiceOpen(false); setTransferOpen(true); }} /></Suspense>}
        {transferOpen && <Suspense fallback={null}><TransferModal accounts={accounts} transactions={transactions} loading={loading} onClose={() => setTransferOpen(false)} onSave={saveTransfer} /></Suspense>}
        {transactionToDelete && <ConfirmationModal confirmation={{ eyebrow: "Excluir lançamento", title: `Excluir “${transactionToDelete.description}”?`, description: transactionToDelete.type === "transferencia" ? `A transferência de ${money(transactionToDelete.amount)} será desfeita: o valor volta para a conta de origem e sai da conta de destino.` : `${transactionToDelete.type === "receita" ? "A receita de" : "O valor de"} ${money(transactionToDelete.amount)} será removido do seu histórico.`, note: transactionToDelete.seriesId && transactionToDelete.recurrence === "monthly" ? "Esta é uma conta fixa. Os meses pendentes, inclusive os próximos, serão excluídos; os meses já pagos ficam no histórico." : transactionToDelete.seriesId && Number(transactionToDelete.installmentCount || 1) > 1 ? `Este lançamento faz parte de um parcelamento. Todas as ${transactionToDelete.installmentCount} parcelas serão excluídas.` : "Somente este lançamento será excluído. Ele vai para a Lixeira (Configurações), onde dá para restaurar.", confirmLabel: "Excluir lançamento" }} loading={loading} close={() => setTransactionToDelete(null)} confirm={confirmDeleteTransaction} />}
        {recurrenceToCancel && <ConfirmationModal confirmation={{ eyebrow: "Conta fixa", title: "Cancelar a recorrência?", description: "Os meses pendentes desta conta serão excluídos.", note: "Os meses já pagos continuam no histórico.", confirmLabel: "Cancelar recorrência" }} loading={loading} close={() => setRecurrenceToCancel("")} confirm={cancelRecurrence} />}
        {goalToDelete && <ConfirmationModal confirmation={{ eyebrow: "Dinheiro separado", title: `Excluir “${goalToDelete.description}”?`, description: `${money(goalToDelete.amount)} serão retirados desta meta e voltarão ao seu saldo disponível.`, note: "Os demais objetivos e lançamentos não serão alterados.", confirmLabel: "Excluir meta" }} loading={loading} close={() => setGoalToDelete(null)} confirm={confirmDeleteGoal} />}
        {undoEntry && ["Início", "Lançamentos"].includes(activeMenu) && <div className="undo-bar" role="status"><span>Lançamento criado: {undoEntry.label}</span><button type="button" onClick={undoLastEntry} disabled={loading}>Desfazer</button></div>}
        {message && <div className="floating-message" role="status" aria-live="polite">{message}</div>}
      </section>
      {switchingSpace && !tourOpen && <BootLoading cover />}
      {tourOpen && <Suspense fallback={<BootLoading cover />}><Tour onClose={() => closeTour()} onFinish={() => closeTour()} /></Suspense>}
      {needsFirstAccount && <Suspense fallback={<BootLoading cover />}><FirstAccount api={api} spaceId={activeSpaceId} reload={async () => { await loadSpaceData(activeSpaceId); setActiveMenu("Início"); }} setMessage={setMessage} onLogout={logout} /></Suspense>}
      {ofertaOpen && <Suspense fallback={null}><OfertaDigital userId={user.id} onClose={(text) => { marcaOferta(""); if (text) setMessage(text); }} /></Suspense>}
      {avisosAbertos && <Suspense fallback={null}><Avisos api={api} onRelatorio={(id) => { setAvisosAbertos(false); setRelatorioId(id); }} geral={avisoGeral} comunicados={announcements} vencimentos={dueEntries} onClose={() => setAvisosAbertos(false)} onVencimentos={() => { setAvisosAbertos(false); setActiveMenu("Lançamentos"); }} /></Suspense>}
      <Suspense fallback={null}><RelatoriosApp key={user.id} api={api} id={relatorioId} abrir={setRelatorioId} onNaoLidos={setNaoLidos} hideValues={hideValues} onAdicionar={() => { setRelatorioId(""); openNew(); }} onCompleto={platformFeatures.relatorios !== false && ((r) => { setRelatorioId(""); setRelatorioCompleto(r.id); setSelectedMonthKey(r.fim.slice(0, 7)); setActiveMenu("Relatórios"); })} /></Suspense>
      {buscaAberta && <Suspense fallback={null}><Busca semLimites={travado(user, "planejamento")} onClose={() => setBuscaAberta(false)} spaceId={activeSpaceId} transactions={transactions} accounts={accounts} plans={purchasePlans} ligados={ligados} hideValues={hideValues} go={goToMenu} setMonth={setSelectedMonthKey} openNew={openNew} openTransfer={openTransfer} /></Suspense>}
      <BottomBar activeMenu={activeMenu} go={goToMenu} openTransfer={openTransfer} disponiveis={ligados} openNew={openNew} />
    </main>
  );
}

function LegalPage({ type, onBack }) {
  const privacy = type === "privacy";
  return (
    <main className="legal-page"><article className="legal-document">
      <a className="legal-back" href="/" onClick={(event) => { if (onBack) { event.preventDefault(); onBack(); } }}>← Voltar ao FinanFlow</a>
      <span className="eyebrow">FinanFlow · versão 23/12/2026</span>
      <h1>{privacy ? "Política de Privacidade" : "Termos de Uso"}</h1>
      <p className="legal-lead">{privacy ? "Esta política explica, em linguagem simples, como tratamos seus dados pessoais e financeiros conforme a LGPD." : "Estes termos definem as regras para usar o FinanFlow com segurança e transparência."}</p>
      {privacy ? <>
        <h2>1. Dados tratados</h2><p>Tratamos nome, e-mail, foto opcional, credenciais protegidas, lançamentos financeiros, contas, metas, preferências, registros de segurança e dados do espaço compartilhado que você decidir criar. Ao entrar com o Google, recebemos apenas nome, e-mail e foto de perfil; nunca recebemos sua senha do Google nem acesso a outros dados dele.</p>
        <h2>2. Para que usamos</h2><p>Os dados são usados para autenticar seu acesso, prestar as funções do aplicativo, sincronizar dispositivos, gerar relatórios, recuperar sua conta, prevenir fraude e atender solicitações.</p>
        <h2>3. Compartilhamento e operadores</h2><p>Usamos fornecedores de infraestrutura e comunicação, como Vercel (site), Render (servidor), MongoDB (banco de dados) e Resend (e-mails). Eles recebem somente o necessário para operar o serviço. O Assistente financeiro, que aparece na tela Assistente do app, só consulta seus dados e não altera nada. Ele só fica disponível quando liberado para a sua conta e só funciona depois do seu consentimento específico, que você pode revogar a qualquer momento na própria tela. Quando você o usa, as suas perguntas e os resultados das consultas necessárias são processados pela Anthropic, empresa que desenvolve o Claude, como prestadora do serviço de inteligência artificial, possivelmente em servidores fora do Brasil. Sem o seu consentimento, as suas perguntas não são enviadas.</p>
        <p style={{ marginTop: 12 }}><strong>No modo casal</strong>, depois do aceite, a outra pessoa passa a ver seu nome, sua foto e os seus dados individuais: todos os lançamentos, inclusive os antigos (descrição, valor, data, categoria e observação), contas e saldos, metas, planos de compra, limites por categoria e o histórico de alterações. Você também vê os dela. Hoje não dá para esconder um lançamento. Se um de vocês usar o Assistente financeiro ou conectar um assistente próprio com acesso à visão do casal, ele também pode consultar os dados do outro. O compartilhamento termina para os dois quando um sai do espaço do casal.</p>
        <h2>4. Armazenamento e segurança</h2><p>Aplicamos autenticação, senhas com hash, controle de acesso, limitação de tentativas e comunicação HTTPS. Nenhum sistema é infalível; por isso, não compartilhe sua senha e mantenha seu dispositivo protegido.</p>
        <h2>5. Seus direitos</h2><p>Você pode acessar e exportar dados, corrigir o perfil, sair do modo casal e excluir a conta nas Configurações. Também pode solicitar confirmação, revisão, portabilidade ou informação sobre o tratamento.</p>
        <h2>6. Retenção</h2><p>Conservamos dados enquanto a conta estiver ativa ou pelo período necessário ao serviço, à segurança e a obrigações legais. Ao excluir a conta, removemos os dados vinculados, salvo retenção legal indispensável.</p>
        <h2>7. Contato</h2><p>Para dúvidas ou solicitações de privacidade, use a tela Suporte do app (Configurações → Suporte → Fale conosco). Nunca envie sua senha ou dados bancários completos.</p>
      </> : <>
        <h2>1. O serviço</h2><p>O FinanFlow ajuda a registrar receitas, despesas, dívidas, metas, lembretes e informações compartilhadas. Ele é uma ferramenta de organização e não substitui orientação contábil, jurídica ou de investimentos.</p>
        <h2>2. Sua conta</h2><p>O FinanFlow é destinado apenas a maiores de 18 anos; ao criar uma conta, você declara ter 18 anos ou mais. Forneça informações corretas, proteja sua senha e avise sobre uso não autorizado. Você responde pelos lançamentos e pelas decisões tomadas com base neles.</p>
        <h2>3. Modo casal</h2><p>O compartilhamento só começa depois da aceitação do convite. A partir daí, cada um vê os dados individuais do outro: todos os lançamentos, inclusive os antigos, contas e saldos, metas, planos de compra, limites por categoria e o histórico de alterações. Hoje não dá para esconder um lançamento.</p>
        <p style={{ marginTop: 12 }}>Só quem criou um lançamento pode editar, confirmar o pagamento ou excluir. Já os limites por categoria podem ser removidos por qualquer um dos dois, e a remoção vale para ambos. Se um sair do espaço do casal, o compartilhamento termina para os dois e os dados individuais de cada um continuam preservados.</p>
        <h2>4. Disponibilidade</h2><p>Buscamos manter o aplicativo disponível e os cálculos corretos, mas podem ocorrer manutenções ou falhas de terceiros. Faça conferências antes de decisões financeiras importantes e mantenha exportações periódicas.</p>
        <h2>5. Uso permitido</h2><p>Não tente invadir, automatizar abusivamente, prejudicar outros usuários ou usar o serviço para atividade ilegal. O acesso pode ser limitado em caso de risco à segurança.</p>
        <h2>6. Encerramento e mudanças</h2><p>Você pode excluir sua conta nas Configurações. Estes termos podem ser atualizados; mudanças relevantes serão informadas e terão uma nova versão.</p>
      </>}
      <footer><a href={privacy ? "/termos" : "/privacidade"}>{privacy ? "Ler os Termos de Uso" : "Ler a Política de Privacidade"}</a></footer>
    </article></main>
  );
}

function StatusPage() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api("/api/status").then(setStatus).catch((requestError) => setError(requestError.message)); }, []);
  const services = status?.services || {};
  const serviceNames = { api: "Aplicativo", database: "Banco de dados", email: "E-mail" };
  return <main className="legal-page"><article className="legal-document status-document">
    <a className="legal-back" href="/">← Voltar ao FinanFlow</a><span className="eyebrow">Status do serviço</span><h1>FinanFlow está {status?.ok ? "operando normalmente" : "com instabilidade"}</h1><p className="legal-lead">Acompanhe em tempo real os serviços essenciais do FinanFlow.</p>
    {error ? <div className="status-box">Não foi possível consultar o status agora. {error}</div> : !status ? <p>Consultando serviços…</p> : <section className="service-status-list">{Object.entries(services).map(([name, value]) => <div key={name}><span className={value === "operational" ? "service-ok" : "service-alert"} /><strong>{serviceNames[name]}</strong><small>{value === "operational" ? "Operacional" : "Indisponível"}</small></div>)}<p>Última atualização: {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" }).format(new Date(status.checkedAt))}</p></section>}
  </article></main>;
}

function VerifyEmailScreen({ token, onComplete }) {
  const [state, setState] = useState("confirming");
  const [message, setMessage] = useState("");
  useEffect(() => { api("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) }).then((data) => { setState("success"); setMessage(data.message); }).catch((error) => { setState("error"); setMessage(error.message); }); }, [token]);
  return <main className="auth-page"><section className="auth-card"><span className="eyebrow">Segurança da conta</span><h1>{state === "confirming" ? "Confirmando…" : state === "success" ? "E-mail confirmado" : "Não foi possível confirmar"}</h1><p>{message || "Validando seu link de segurança."}</p><a className="auth-submit verify-return" href="/" onClick={onComplete}>{state === "success" ? "Continuar para o FinanFlow" : "Voltar ao FinanFlow"}</a></section></main>;
}

function ResetPasswordScreen({ token, onComplete }) {
  const [form, setForm] = useState({ password: "", confirmation: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (form.password !== form.confirmation) return setMessage("As senhas não coincidem.");
    setLoading(true);
    try {
      const data = await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password: form.password }) });
      setMessage(data.message);
      window.setTimeout(onComplete, 1200);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <span className="eyebrow">Segurança da conta</span>
        <h1>Crie uma nova senha</h1>
        <p>O link só pode ser usado uma vez.</p>
        <form className="form" onSubmit={submit}>
          <PasswordInput id="reset-password" label="Nova senha" value={form.password} onChange={(value) => setForm({ ...form, password: value })} visible={showPassword} toggle={() => setShowPassword((current) => !current)} autoComplete="new-password" />
          <label>Confirmar nova senha<input type={showPassword ? "text" : "password"} value={form.confirmation} onChange={(event) => setForm({ ...form, confirmation: event.target.value })} required minLength={12} maxLength={128} autoComplete="new-password" /></label>
          <button disabled={loading}>{loading ? "Salvando..." : "Redefinir senha"}</button>
        </form>
        {message && <div className="status-box" role="status" aria-live="polite">{message}</div>}
      </section>
    </main>
  );
}

function SidebarAccounts({ accounts, transactions, onOpen }) {
  const balances = useMemo(() => calculateAccountBalances(accounts, transactions), [accounts, transactions]);
  const archivedIds = new Set((accounts || []).filter((account) => account.archived).map((account) => String(account._id)));
  const listed = balances.accounts.filter((account) => !archivedIds.has(String(account.id)));
  const listedTotal = listed.reduce((sum, account) => sum + account.balance, 0);
  const rest = balances.total - listedTotal;
  if (!listed.length) return null;
  return (
    <section className="sidebar-accounts" aria-label="Resumo das contas">
      <div className="sidebar-accounts-head"><span>Minhas contas</span><button type="button" onClick={onOpen}>Ver</button></div>
      <ul>
        {listed.map((account) => <li key={account.id}><span title={account.name}>{account.name}</span><strong data-money className={account.balance < 0 ? "neg" : ""}>{money(account.balance)}</strong></li>)}
        {Math.abs(rest) >= 0.005 && <li className="sidebar-accounts-rest"><span>Arquivadas e sem conta</span><strong data-money className={rest < 0 ? "neg" : ""}>{money(rest)}</strong></li>}
      </ul>
      <div className="sidebar-accounts-total"><span>Total</span><strong data-money className={balances.total < 0 ? "neg" : ""}>{money(balances.total)}</strong></div>
    </section>
  );
}

function Hero({ firstName, user, coupleSpace, summary, balanceView = "", onBalanceView = () => {}, hasData, activeMenu, hideValues, toggleValuePrivacy, proprias, transactions = [], onNew, onTransfer, onReports, onPlanning, onAssistant, onCoupleSpace }) {
  const mes = mesAtual(), { receitas, despesas } = totaisDoMes(transactions, mes, proprias);
  const isCouple = Boolean(coupleSpace);
  const hasNegativeBalance = hasData && summary.balance < 0;
  const coupleMembers = (coupleSpace?.members?.slice(0, 2) || []).map((member) => String(member.id) === String(user?.id || user?._id) ? { ...member, profilePhoto: user?.profilePhoto || member.profilePhoto } : member);
  const coupleName = coupleMembers.length
    ? coupleMembers.map((member) => member.firstName || String(member.name || "Pessoa").split(/\s+/)[0]).join(" e ")
    : String(coupleSpace?.name || "Casal").split("&").map((name) => name.trim().split(/\s+/)[0]).join(" e ");
  return (
    <section className={`hero${["Início", "Lançamentos", "Contas", "Planejamento", "Relatórios"].includes(activeMenu) ? " hero-home" : ""}`}>
      <div className="hero-copy">
        {isCouple && coupleMembers.length ? <span className="couple-avatars" aria-label={`Participantes: ${coupleName}`}>{coupleMembers.map((member) => <Avatar key={member.id || member.name} name={member.firstName || member.name} photo={member.profilePhoto} size="large" />)}</span> : <Avatar name={firstName} photo={user?.profilePhoto} size="large" />}
        <div>
        <span className="eyebrow">{isCouple ? "Controle financeiro compartilhado" : "Controle financeiro individual"}</span>
        <h1>{["Lançamentos", "Contas", "Planejamento", "Relatórios"].includes(activeMenu) ? activeMenu : isCouple ? coupleName : <>Olá, {firstName}!{activeMenu === "Início" && <span aria-hidden="true"> 👋</span>}</>}</h1>
        <p>
          {isCouple
            ? <><span>Você está no espaço do casal.</span><span>Organize as finanças compartilhadas com tranquilidade.</span></>
            : activeMenu === "Planejamento" ? <><span>Metas e reservas</span><span>Organize seus objetivos e cuide do seu futuro</span></> : activeMenu === "Início" ? <span>Vamos cuidar do seu dinheiro hoje?</span> : activeMenu === "Lançamentos" ? <span>Seu extrato do mês</span> : activeMenu === "Contas" ? <span>Saldo de cada conta</span> : <><span>Você está no modo individual.</span><span>Gerencie suas finanças com foco e tranquilidade.</span></>}
        </p>
        </div>
      </div>
      <div className={`balance-focus ${hasNegativeBalance ? "negative" : ""}`}>
        <div className="saldo-card">
          <div className="saldo-label"><span>{balanceView === "principal" ? "Saldo da conta principal" : "Saldo total"}</span><button type="button" className="saldo-eye" onClick={toggleValuePrivacy} aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"} title={hideValues ? "Mostrar valores" : "Ocultar valores"}>{hideValues ? <EyeOff size={14} /> : <Eye size={14} />}</button></div>
          <strong className={`saldo-value${hasData ? "" : " no-data"}${hasData && !hideValues && money(summary.balance).length > 13 ? " is-long" : ""}${hasData && !hideValues && money(summary.balance).length > 15 ? " is-longer" : ""}`} data-money>{!hasData ? "Aguardando dados" : hideValues ? MASK : money(summary.balance)}</strong>
          {balanceView && <div className="saldo-trend"><button type="button" className="balance-view-toggle" onClick={() => onBalanceView(balanceView === "total" ? "principal" : "total")}>{balanceView === "total" ? "Principal" : "Total"}</button></div>}
          {activeMenu === "Início" && <div className="saldo-split">
            <div className="saldo-item income"><span className="saldo-arrow" aria-hidden="true"><ArrowUp size={22} /></span><span>Receitas de {nomeDoMes(mes)}<strong data-money>{hasData ? (hideValues ? MASK : money(receitas)) : "—"}</strong></span></div>
            <div className="saldo-item expense"><span className="saldo-arrow" aria-hidden="true"><ArrowDown size={22} /></span><span>Despesas de {nomeDoMes(mes)}<strong data-money>{hasData ? (hideValues ? MASK : money(despesas)) : "—"}</strong></span></div>
          </div>}
        </div>
      </div>
      {activeMenu === "Início" && <div className="desk-kpis" hidden />}
      {activeMenu === "Início" && <div className="home-actionrow">
        <div className="hero-quick" aria-label="Atalhos">
          <button type="button" className="ghost-button round-action primary" onClick={() => onNew()}><span className="round-icon"><Plus size={20} aria-hidden="true" /></span><span className="round-label">Nova transação</span></button>
          <button type="button" className="ghost-button round-action" aria-label="Transferir (só controle)" onClick={onTransfer}><span className="round-icon"><ArrowLeftRight size={20} aria-hidden="true" /></span><span className="round-label" aria-hidden="true">Transferir</span></button>
          {onReports && <button type="button" className="ghost-button round-action" onClick={onReports}><span className="round-icon"><BarChart3 size={20} aria-hidden="true" /></span><span className="round-label">Relatórios</span></button>}
          {onPlanning && <button type="button" className="ghost-button round-action" onClick={onPlanning}><span className="round-icon"><TrendingUp size={20} aria-hidden="true" /></span><span className="round-label">Planejamento</span></button>}
          <button type="button" className="ghost-button round-action" onClick={onAssistant}><span className="round-icon"><Sparkles size={20} aria-hidden="true" /></span><span className="round-label">Assistente</span></button>
          <button type="button" className="ghost-button round-action" onClick={onCoupleSpace}><span className="round-icon"><HeartHandshake size={20} aria-hidden="true" /></span><span className="round-label">Espaço do casal</span></button>
        </div>
      </div>}
    </section>
  );
}

function dueSoon(transactions) {
  const base = new Date(`${today}T12:00:00`);
  const tomorrow = new Date(base.getTime() + 86_400_000).toLocaleDateString("en-CA");
  return transactions
    .filter((item) => (item.type === "despesa" || item.type === "divida") && item.status === "pendente" && (item.date === today || item.date === tomorrow))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((item) => ({ ...item, when: item.date === today ? "Hoje" : "Amanhã" }));
}

function HomeHero({ transactions }) {
  const dues = dueSoon(transactions);
  if (!dues.length) return null;
  return (
    <section className="home-hero">
      {dues.length > 0 && <div className="hero-dues">
        <h2><CalendarClock size={18} aria-hidden="true" />Vencimentos de hoje e amanhã</h2>
        <ul>{dues.map((item) => <li key={item._id}><span className="due-when">{item.when}</span><strong>{item.description}</strong><b>{money(item.amount)}</b></li>)}</ul>
      </div>}
    </section>
  );
}

function HomeSide({ proprias, transactions, selectedMonthKey, setActiveMenu }) {
  const base = new Date(`${today}T12:00:00`);
  const limit = new Date(base.getTime() + 14 * 86_400_000).toLocaleDateString("en-CA");
  const due = transactions
    .filter((item) => (item.type === "despesa" || item.type === "divida") && item.status === "pendente" && String(item.date || "") <= limit)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 5);
  const spent = new Map();
  transactions
    .filter((item) => (item.type === "despesa" || item.type === "divida") && String(item.date || "").slice(0, 7) === selectedMonthKey && !proprias?.has(String(item._id)))
    .forEach((item) => { const key = String(item.category || "Outros"); spent.set(key, (spent.get(key) || 0) + Number(item.amount || 0)); });
  const categories = [...spent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = categories[0]?.[1] || 1;
  return (
    <aside className="home-side" aria-label="Contas a vencer e gastos por categoria">
      <section className="panel side-panel">
        <div className="panel-head"><div><span className="eyebrow">Próximos 14 dias</span><h2>Contas vencendo</h2></div><button type="button" className="text-action" onClick={() => setActiveMenu("Lançamentos")}>Ver todas</button></div>
        {due.length ? <ul className="side-list">{due.map((item) => <li key={item._id}><span className="side-date">{new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(`${item.date}T12:00:00`)).replace(".", "")}</span><span className="side-name">{item.description}</span><strong data-money>{money(item.amount)}</strong></li>)}</ul> : <p className="home-empty">Nada vencendo nos próximos 14 dias.</p>}
      </section>
      <section className="panel side-panel">
        <div className="panel-head"><div><span className="eyebrow">Neste mês</span><h2>Gastos por categoria</h2></div></div>
        {categories.length ? <ul className="side-bars">{categories.map(([name, value]) => <li key={name}><div><span className="side-name">{name}</span><strong data-money>{money(value)}</strong></div><i style={{ width: `${Math.max(4, Math.round((value / max) * 100))}%` }} aria-hidden="true" /></li>)}</ul> : <p className="home-empty">Sem despesas neste mês.</p>}
      </section>
    </aside>
  );
}

function Inicio({ proprias, hideValues, onPlanning, summary, hasData, setActiveMenu, reserve, transactions, selectedMonthKey, activeMode }) {
  const hasNegativeFreeBalance = hasData && summary.free < 0;
  return (
    <>
      <HomeHero transactions={transactions} />
      <Suspense fallback={<section className="panel recent-panel" aria-busy="true"><div className="skeleton-row" aria-hidden="true" /></section>}><RecentTransactions transactions={transactions} setActiveMenu={setActiveMenu} selectedMonthKey={selectedMonthKey} activeMode={activeMode} /></Suspense>
      <HomeSide proprias={proprias} transactions={transactions} selectedMonthKey={selectedMonthKey} setActiveMenu={setActiveMenu} />
      <Suspense fallback={null}><MetaDoMes transactions={transactions} hideValues={hideValues} onOpen={onPlanning} /></Suspense>
      <section className="stats-grid">
        <StatCard title="Saldo atual" value={hasData ? money(summary.balance) : "Aguardando dados"} text="Contas cadastradas no espaço atual" tone={hasData && summary.balance < 0 ? "red" : "cyan"} />
        <StatCard title="Vale-refeição" value={hasData ? money(summary.mealBalance) : "Aguardando dados"} text="Uso exclusivo em alimentação" tone="green" />
        <StatCard title="Receitas previstas" value={hasData ? money(summary.income) : "Aguardando dados"} text="Entradas pendentes no mês" tone="green" />
        <StatCard title="Compromissos" value={hasData ? money(summary.commitments) : "Aguardando dados"} text="Despesas, dívidas e metas pendentes" tone="yellow" />
        <StatCard title="Total já pago" value={hasData ? money(summary.paidExpenses + summary.paidDebt) : "Aguardando dados"} text="Despesas e dívidas quitadas no mês" tone="spent" />
        <StatCard title="Livre após reserva" value={hasData ? money(summary.free) : "Aguardando dados"} text={hasNegativeFreeBalance ? `Faltam ${money(Math.abs(summary.free))} após proteger ${money(reserve)}` : `Limite protegido: ${money(reserve)}`} tone={hasNegativeFreeBalance ? "red" : "blue"} />
      </section>

      {activeMode === "couple" && <CoupleContributions transactions={transactions} selectedMonthKey={selectedMonthKey} />}

      <section className="dashboard-grid">
        <MonthlyOverview transactions={transactions} selectedMonthKey={selectedMonthKey} />
      </section>

      <section className="quick-start panel">
        <div>
          <span className="eyebrow">Dica para suas finanças</span>
          <h2>{hasData ? "Planeje hoje para ter mais tranquilidade amanhã" : "Comece seu planejamento financeiro"}</h2>
          <p>{hasData ? "Acompanhe metas e proteja sua reserva para tomar decisões com mais segurança." : "Cadastre seus primeiros dados e organize seus próximos objetivos."}</p>
        </div>
        <span className="tip-plant" aria-hidden="true">
          <svg viewBox="0 0 64 64" role="presentation">
            <defs><linearGradient id="leafGradient" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#80d49a" /><stop offset="1" stopColor="#23955d" /></linearGradient><linearGradient id="potGradient" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#c89572" /><stop offset="1" stopColor="#825642" /></linearGradient></defs>
            <path d="M32 40V20M32 28c-8-10-17-8-21-10 2 11 9 17 21 14M32 25c7-11 17-11 22-12-2 11-9 18-22 16" fill="none" stroke="#277b50" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M31 31C19 32 12 26 11 18c10-1 18 2 21 11M33 28c3-9 11-14 21-15-1 9-8 16-21 17" fill="url(#leafGradient)" opacity=".96" />
            <path d="M20 39h25l-4 18H24z" fill="url(#potGradient)" /><path d="M18 37h29v6H18z" rx="2" fill="#a66e51" /><path d="M26 47h13" stroke="#d8aa87" strokeWidth="2" strokeLinecap="round" opacity=".7" />
          </svg>
        </span>
        <button type="button" className="planning-cta" onClick={() => setActiveMenu("Planejamento")}>Ir para Planejamento <span aria-hidden="true">→</span></button>
      </section>
    </>
  );
}

function ReceiptPhotoFlow({ onReady, onBack }) {
  const cameraRef = useRef(null), galleryRef = useRef(null), pdfRef = useRef(null);
  const [stage, setStage] = useState("select"), [progress, setProgress] = useState(0), [error, setError] = useState("");
  async function readFile(file) {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name?.toLowerCase().endsWith(".pdf");
    if (!isPdf && !['image/jpeg','image/png','image/webp'].includes(file.type)) return setError("Use JPG, PNG, WEBP ou PDF.");
    if (file.size > 10 * 1024 * 1024) return setError("O arquivo deve ter no máximo 10 MB.");
    setError(""); setStage("analyzing"); setProgress(5);
    let worker, preview = "";
    try {
      const source = isPdf ? await pdfFirstPageToImage(file) : file;
      preview = URL.createObjectURL(source);
      const image = await prepareReceiptImage(source);
      const { createWorker, OEM } = await import("tesseract.js");
      worker = await createWorker("por", OEM.LSTM_ONLY, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/tessdata", logger: ({ status, progress: value }) => { if (status === "recognizing text") setProgress(35 + Math.round(value * 60)); } });
      const result = await worker.recognize(image);
      const learnedResponse = await api("/api/merchant-category-map").catch(() => ({ items: [] }));
      const learnedCategories = Object.fromEntries((learnedResponse.items || []).map((item) => [item.normalizedName, item.category]));
      const parsed = parseReceiptText(result.data.text, learnedCategories);
      onReady(parsed, preview);
    } catch (reason) {
      if (preview) onReady(parseReceiptText(""), preview, "Não conseguimos identificar todas as informações. Você pode preencher os dados manualmente.");
      else { setStage("select"); setError(reason?.message || "Não foi possível ler este arquivo."); }
    } finally { await worker?.terminate(); }
  }
  if (stage === "analyzing") return <section className="panel receipt-analyzing"><span className="receipt-scan-icon"><FileText size={42}/></span><h2>Analisando comprovante...</h2><p>Isso pode levar alguns segundos. A imagem é processada neste aparelho e não é enviada a serviços externos.</p><div className="receipt-progress"><i style={{width:`${progress}%`}}/></div><ul><li className={progress>10?"done":""}>Identificando texto</li><li className={progress>35?"done":""}>Extraindo informações</li><li className={progress>70?"done":""}>Reconhecendo estabelecimento</li><li className={progress>90?"done":""}>Sugerindo categoria</li></ul></section>;
  return <section className="panel receipt-source"><div className="panel-head receipt-source-head"><h2>Enviar comprovante</h2><button type="button" className="icon-close" aria-label="Fechar envio de comprovante" onClick={onBack}><X size={20}/></button></div><div className="receipt-source-grid"><button type="button" onClick={()=>cameraRef.current?.click()}><Camera size={27}/><span><strong>Tirar foto</strong><small>Abra a câmera do celular</small></span></button><button type="button" onClick={()=>galleryRef.current?.click()}><FileText size={27}/><span><strong>Escolher imagem</strong><small>Abra a galeria do celular</small></span></button><button type="button" onClick={()=>pdfRef.current?.click()}><FileDown size={27}/><span><strong>Escolher PDF</strong><small>Abra os arquivos do celular</small></span></button></div>{error&&<div className="status-box">{error}</div>}<input ref={cameraRef} hidden type="file" accept="image/*" capture="environment" onChange={e=>readFile(e.target.files?.[0])}/><input ref={galleryRef} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>readFile(e.target.files?.[0])}/><input ref={pdfRef} hidden type="file" accept="application/pdf,.pdf" onChange={e=>readFile(e.target.files?.[0])}/></section>;
}

function Lancamentos({ spaceId, reload, onSettle, cancelRecurrence = () => {}, voiceOn = false, autoVoice, voiceDraft, dataReady = true, txForm, setTxForm, addTransaction, transactions, accounts, editingTransactionId, setEditingTransactionId, editTransaction, deleteTransaction, loading, formOpen, setFormOpen, selectedMonthKey, setSelectedMonthKey, activeMode, multiAccount = false, duplicateWarning = null, acknowledgeDuplicate = () => {} }) {
  const savedTransaction = useSaved("transaction");
  const [voiceNote, setVoiceNote] = useState("");
  const [entryMode, setEntryMode] = useState("choice");
  const [mais, setMais] = useState(false);
  // Marcar vários: null = desligado; lista = ids marcados.
  const [marcados, setMarcados] = useState(null);
  useEffect(() => setMarcados(null), [selectedMonthKey]);
  const caixinha = (item) => marcados && <label className="lote-caixa"><input type="checkbox" aria-label={`Marcar ${item.description}`} checked={marcados.includes(item._id)} disabled={item.optimistic} onChange={() => setMarcados((atual) => atual.includes(item._id) ? atual.filter((id) => id !== item._id) : [...atual, item._id])} /></label>;
  useEffect(() => { if (autoVoice?.current && voiceOn) { autoVoice.current = false; setTxForm(createTransactionForm()); setEditingTransactionId(""); setEntryMode("voice"); setFormOpen(true); } }, []); // atalho "Falar gasto" da tela inicial
  const [receiptPreview, setReceiptPreview] = useState("");
  const [receiptNotice, setReceiptNotice] = useState("");
  useEffect(()=>{ if(editingTransactionId) setEntryMode("manual"); },[editingTransactionId]);
  useEffect(() => { if (!formOpen) { setVoiceNote(""); setMais(false); } }, [formOpen]);
  const voiceCategories = useMemo(() => Object.fromEntries(["despesa", "receita"].map((kind) => [kind, Array.from(new Set([...(transactionCategories[kind] || []), ...transactions.filter((item) => item.type === kind).map((item) => item.category).filter(Boolean)]))])), [transactions]);
  const resetForm = () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptPreview(""); setReceiptNotice(""); setEntryMode("choice"); setVoiceNote("");
    setEditingTransactionId("");
    setTxForm(createTransactionForm());
    setFormOpen(false);
  };
  const duplicateTransaction = (item) => {
    setEditingTransactionId(""); setTxForm(duplicateToForm(item, today)); setEntryMode("manual"); setFormOpen(true);
    window.setTimeout(() => document.querySelector(".transaction-form-panel input[data-money-input]")?.focus(), 60);
  };
  const monthTransactions = transactions.filter((item) => String(item.date || "").slice(0, 7) === selectedMonthKey && item.type !== "meta");
  const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || ""));
  const accountNameOf = (item) => (accounts || []).find((account) => String(account._id) === String(item.accountId))?.name || "—";
  const pendingTransactions = monthTransactions.filter((item) => item.status !== "pago").sort(byDate);
  const completedTransactions = monthTransactions.filter((item) => item.status === "pago").sort((a, b) => byDate(b, a));
  const categories = Array.from(new Set([...(transactionCategories[txForm.type] || transactionCategories.despesa), ...transactions.filter((item) => item.type === txForm.type).map((item) => item.category).filter(Boolean)]));
  const seriesTotals = useMemo(()=>buildSeriesTotals(transactions),[transactions]);
  const patchForm = (patch) => setTxForm(editingTransactionId ? { ...txForm, ...patch } : changeForm(txForm, patch));
  // Lançamento novo é curto; editar (ou não ter conta ativa, que mostra o aviso) abre tudo.
  const curto = !editingTransactionId && !(multiAccount && !accounts.some((account) => !account.archived));
  const isInstallment = txForm.recurrence !== "monthly" && Number(txForm.installmentCount || 1) > 1;

  return (
    <section className={`transactions-layout ${formOpen ? "with-form" : ""}`}>
      <div className="transactions-toolbar">
        <div className="transactions-period"><span className="eyebrow">Movimentações</span><DashboardSelect compact label="Mês do extrato" icon={CalendarDays} value={selectedMonthKey} onChange={setSelectedMonthKey} options={monthOptions(selectedMonthKey).map((item) => ({ value: item.key, label: item.label }))} /></div>
        {!formOpen && <button type="button" onClick={() => { setTxForm(createTransactionForm()); setEditingTransactionId(""); setEntryMode("choice"); setFormOpen(true); }}>Novo lançamento</button>}
      </div>
      {formOpen && <Suspense fallback={null}><FormScreen title={editingTransactionId ? "Editar lançamento" : entryMode === "photo" ? "Enviar comprovante" : entryMode === "voice" ? "Adicionar falando" : "Novo lançamento"} onClose={resetForm} label="Fechar lançamento">
      {formOpen && !editingTransactionId && entryMode === "choice" && <section className="panel launch-choice"><h2>Como você quer registrar?</h2><div className="launch-choice-grid"><button type="button" className="featured" onClick={()=>setEntryMode("photo")}><Camera size={27}/><span><strong>Enviar comprovante</strong><small>Tire uma foto ou escolha uma imagem ou PDF</small></span><b>›</b></button><button type="button" onClick={()=>setEntryMode("manual")}><FileText size={27}/><span><strong>Lançamento manual</strong><small>Preencha os dados manualmente</small></span><b>›</b></button>{voiceOn && <button type="button" onClick={()=>setEntryMode("voice")}><Mic size={27}/><span><strong>Adicionar falando</strong><small>Fale o lançamento e confira antes de salvar</small></span><b>›</b></button>}</div></section>}
      {formOpen && !editingTransactionId && entryMode === "photo" && <ReceiptPhotoFlow onBack={()=>setEntryMode("choice")} onReady={(data, preview, notice="")=>{setReceiptPreview(preview);setReceiptNotice(notice);setMais(data.confidence?.date==="low");setTxForm({...createTransactionForm("despesa",data.date||today),type:data.type||"despesa",description:data.description||"",amount:data.amount?String(data.amount):"",date:data.date||today,time:data.time||"",category:data.category||"",paymentMethod:data.paymentMethod||"Não informado",notes:"",status:"pago",origin:"photo",ocrMerchant:data.description||"",ocrConfidence:data.confidence});setEntryMode("manual");}}/>}
      {formOpen && !editingTransactionId && entryMode === "voice" && <Suspense fallback={<p role="status">Carregando voz...</p>}><VoiceEntry categories={voiceCategories} defaultAccountId={lastTransaction(transactions)?.accountId || defaultAccountId(accounts)} today={today} onClose={resetForm} onReady={(form, note, draft) => { voiceDraft.current = draft; setVoiceNote(note); setEditingTransactionId(""); setTxForm(form); setEntryMode("manual"); }} /></Suspense>}
      {formOpen && !editingTransactionId && entryMode === "manual" && <div className="mode-tabs"><button type="button" onClick={() => setEntryMode("photo")}><Camera size={22} aria-hidden="true" />Enviar comprovante</button><button type="button" className="on" aria-current="true" onClick={() => setEntryMode("manual")}><FileText size={22} aria-hidden="true" />Lançamento manual</button>{voiceOn && <button type="button" onClick={() => setEntryMode("voice")}><Mic size={22} aria-hidden="true" />Adicionar falando</button>}</div>}
      {formOpen && entryMode === "manual" && <form className="panel transaction-form-panel" onSubmit={addTransaction}>
        {voiceNote && <p className="voice-from" role="note">{voiceNote}</p>}
        {receiptPreview&&<div className="receipt-detected"><img src={receiptPreview} alt="Miniatura do comprovante"/><span><strong>Dados identificados</strong><small>Confira e ajuste as informações antes de salvar.</small>{receiptNotice&&<em>{receiptNotice}</em>}</span></div>}
        <div className="field-grid">
          <label data-f="valor" className={txForm.origin==="photo"&&txForm.ocrConfidence?.amount==="low"?"ocr-low":""}>{txForm.editScope ? "Valor por parcela pendente" : isInstallment ? "Valor de cada parcela" : "Valor"}<MoneyInput value={txForm.amount} onValue={(amount) => setTxForm({ ...txForm, amount })} required />{txForm.origin==="photo"&&txForm.ocrConfidence?.amount==="low"&&<small>Confira este dado</small>}</label>
          <label data-f="desc" className={txForm.origin==="photo"&&txForm.ocrConfidence?.description==="low"?"ocr-low":""}>Descrição<input value={txForm.description} onChange={(e) => { const description = e.target.value; const hint = !editingTransactionId && !txForm.category && !txForm.accountId ? suggestFromHistory(transactions, description, txForm.type) : null; setTxForm({ ...txForm, description, ...(hint ? { category: hint.category || txForm.category, accountId: hint.accountId || txForm.accountId } : {}) }); }} placeholder="Ex: mercado, salário" required maxLength={160} />{txForm.origin==="photo"&&txForm.ocrConfidence?.description==="low"&&<small>Confira este dado</small>}</label>
          <label data-f="cat" className={txForm.origin==="photo"&&txForm.ocrConfidence?.category==="low"?"ocr-low":""}>Categoria<select value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} required><option value="" disabled>Selecione uma categoria</option>{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select>{txForm.origin==="photo"&&txForm.ocrConfidence?.category==="low"&&<small>Confira este dado</small>}</label>
          {curto && <button type="button" className="ghost-button mais-campos" data-f="mais" aria-expanded={mais} onClick={() => setMais(!mais)}><strong>Mais</strong> <small>{formSummary(txForm)}</small><ChevronDown size={18} aria-hidden="true" /></button>}
          {(!curto || mais) && <>
          <label data-f="tipo">Tipo<select value={txForm.type} onChange={(e) => patchForm({ type: e.target.value, category: e.target.value === "receita" ? "Salário" : "" })}><option value="receita">Receita</option><option value="despesa">Despesa</option><option value="divida">Dívida</option></select></label>
          <label data-f="data" className={txForm.origin==="photo"&&txForm.ocrConfidence?.date==="low"?"ocr-low":""}>Data / vencimento<DateInput value={txForm.date} onValue={(date) => patchForm({ date })} required />{txForm.origin==="photo"&&txForm.ocrConfidence?.date==="low"&&<small>Confira este dado</small>}</label>
          {["despesa", "divida"].includes(txForm.type) && txForm.status === "pendente" && <fieldset className="reminder-days"><legend>Avisar antes do vencimento</legend>{REMINDER_OPTIONS.map((option) => { const chosen = txForm.reminderDays ?? DEFAULT_REMINDER_DAYS; return <label key={option.days} className="reminder-check"><input type="checkbox" checked={chosen.includes(option.days)} onChange={(e) => setTxForm({ ...txForm, reminderDays: e.target.checked ? [...chosen, option.days] : chosen.filter((day) => day !== option.days) })} />{option.label}</label>; })}</fieldset>}
          <label data-f="hora">Hora<input type="time" value={txForm.time||""} onChange={(e) => setTxForm({ ...txForm, time: e.target.value })} /></label>
          <label>Status<select value={txForm.status} onChange={(e) => setTxForm({ ...txForm, status: e.target.value })}><option value="pendente">Pendente</option><option value="pago">{txForm.type === "receita" ? "Recebido" : txForm.type === "meta" ? "Separado" : "Pago"}</option></select></label>
          <label>Forma de pagamento<select value={txForm.paymentMethod||"Não informado"} onChange={(e)=>setTxForm({...txForm,paymentMethod:e.target.value})}><option>Não informado</option><option>Pix</option><option>Cartão de débito</option><option>Cartão de crédito</option><option>Dinheiro</option><option>Boleto</option><option>Transferência bancária</option></select></label>
          <label className="field-wide">Observação (opcional)<input value={txForm.notes||""} onChange={(e)=>setTxForm({...txForm,notes:e.target.value})} maxLength={300} placeholder="Ex: compra do mês, medicamentos..." /></label>
          <label>{txForm.type === "receita" ? "Destino do valor" : "Pagar com"}<select value={txForm.fundingSource || "cash"} onChange={(e) => setTxForm({ ...txForm, fundingSource: e.target.value })}><option value="cash">Dinheiro da conta principal</option><option value="meal">Vale-refeição</option></select></label>
          <div className="repeat-monthly field-wide">
            <label className="repeat-toggle"><input type="checkbox" disabled={Boolean(txForm.editScope)} checked={txForm.recurrence === "monthly"} onChange={(e) => setTxForm({ ...txForm, recurrence: e.target.checked ? "monthly" : "none", installmentCount: e.target.checked ? "1" : txForm.installmentCount })} /> Repetir todo mês</label>
            {txForm.recurrence === "monthly" && <label>Dia do mês<select value={Number((txForm.date || today).slice(8, 10))} onChange={(e) => { const [y, m] = (txForm.date || today).split("-").map(Number); const day = Math.min(Number(e.target.value), new Date(y, m, 0).getDate()); setTxForm({ ...txForm, date: `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}` }); }}>{Array.from({ length: 31 }, (_, k) => k + 1).map((day) => <option value={day} key={day}>Dia {day}</option>)}</select></label>}
            {txForm.recurrence === "monthly" && <small>{txForm.editScope ? "Alterações valem para este mês e os próximos pendentes; meses pagos ficam como estão." : "Ao salvar, o app cria os próximos meses como pendentes, sem duplicar."}</small>}
            {txForm.recurrence === "monthly" && editingTransactionId && <button type="button" className="ghost-button" disabled={loading} onClick={() => cancelRecurrence(editingTransactionId)}>Cancelar recorrência</button>}
          </div>
          {txForm.recurrence !== "monthly" && <label>Parcelamento<select disabled={Boolean(txForm.editScope)} value={txForm.installmentCount} onChange={(e) => setTxForm({ ...txForm, installmentCount: e.target.value })}>{Array.from({ length: 24 }, (_, index) => index + 1).map((count) => <option value={count} key={count}>{count === 1 ? "Somente uma vez" : `${count} parcelas`}</option>)}</select></label>}
          {txForm.editScope && <div className="installment-preview" role="note"><ReceiptText size={18}/><span><strong>Esta parcela e as pendentes seguintes</strong><small>Pagamentos concluídos e parcelas anteriores ficam iguais. A quantidade da série é mantida. O status escolhido vale apenas para esta parcela.</small></span></div>}
          {isInstallment && !txForm.editScope && <div className="installment-preview"><ReceiptText size={18} /><span><strong>{txForm.installmentCount}x de {money(Number(txForm.amount || 0))}</strong><small>Total: {money(Number(txForm.amount || 0) * Number(txForm.installmentCount || 1))}. Ao salvar, as parcelas serão atualizadas nos próximos meses.</small></span></div>}
          {multiAccount && txForm.fundingSource !== "meal" ? (
            <div className="account-select-note">
              {!accounts.some((account) => !account.archived) && <small className="field-error" role="alert">Crie uma conta em Contas (com o nome do seu banco) antes de lançar.</small>}
              <label>Conta
                <select value={txForm.accountId || defaultAccountId(accounts)} onChange={(e) => setTxForm({ ...txForm, accountId: e.target.value })}>
                  {accountOptions(accounts, txForm.accountId).map((option) => <option key={option.id} value={option.id}>{option.name}{option.archived ? " (arquivada)" : ""}</option>)}
                </select>
              </label>
              <small>Este lançamento movimentará esta conta quando for concluído.</small>
            </div>
          ) : (
          <div className="automatic-account-note"><Wallet size={18} aria-hidden="true" /><span><strong>{txForm.fundingSource === "meal" ? "Saldo do vale-refeição" : accounts[0]?.name || "Conta principal"}</strong><small>{txForm.fundingSource === "meal" ? "Quando concluído, este lançamento movimentará somente o vale-refeição." : "Este lançamento movimentará automaticamente a conta principal quando for concluído."}</small></span></div>
          )}
          </>}
        </div>
        {duplicateWarning && <div className="duplicate-warning" role="alert"><strong>Parece duplicado</strong><span>Já existe “{duplicateWarning.description}” com o mesmo valor nesta data. Quer salvar outro igual?</span></div>}
        <div className="action-row">
          <button disabled={loading} data-acao={savedTransaction ? "done" : loading ? "working" : undefined} onClick={() => { if (duplicateWarning) acknowledgeDuplicate(); }}>{savedTransaction ? "✓ Pronto" : duplicateWarning ? "Salvar mesmo assim" : loading ? "Salvando..." : editingTransactionId ? "Salvar edição" : txForm.origin === "photo" ? "Confirmar lançamento" : "Salvar lançamento"}</button>
          {editingTransactionId && <button type="button" className="ghost-button" onClick={resetForm}>Cancelar edição</button>}
        </div>
      </form>}
      </FormScreen></Suspense>}

      <section className={`panel transaction-statement${marcados ? " selecionando" : ""}`}>
        <div className="panel-head">
          <div>
            <span className="eyebrow">Extrato do mês</span>
            <h2>{monthTransactions.length} {monthTransactions.length === 1 ? "lançamento" : "lançamentos"}</h2>
          </div>
          {monthTransactions.length > 0 && !marcados && <button type="button" className="ghost-button selecionar" onClick={() => setMarcados([])}>Selecionar</button>}
        </div>
        {marcados && <Suspense fallback={null}><Lote spaceId={spaceId} reload={reload} itens={monthTransactions.filter((item) => !item.optimistic)} marcados={marcados} setMarcados={setMarcados} /></Suspense>}
        <div className="transaction-list">
          {monthTransactions.length > 0 && <div className="transaction-table-head" aria-hidden="true"><span>Data</span><span>Descrição</span><span>Categoria</span><span>Conta</span><span>Valor</span><span>Ações</span></div>}
          {!dataReady && !transactions.length ? <Carga tipo="lancamentos" rotulo="Carregando lançamentos…" /> : monthTransactions.length ? <>
            {!!pendingTransactions.length && <div className="transaction-group-title"><span>Pendentes</span><small>Por data de vencimento</small></div>}
            {pendingTransactions.map((item) => (
            <article className={`transaction-row ${item.type} pending-item${item.optimistic ? " optimistic-item" : ""}`} key={item._id} data-achar={item._id}>
              {caixinha(item)}
              <div className="transaction-main">
                <Titulo item={item} />
                <EditedBy item={item} />
                {activeMode === "couple" && <span className="transaction-owner"><UserRound size={12} aria-hidden="true" />{item.responsibleName || "Casal"}</span>}
                <span className="transaction-category">{item.type === "transferencia" ? `Transferência · ${accountNameOf(item)} → ${accountNameOf({ accountId: item.toAccountId })}` : isPersonTransfer(item) ? `Transferência entre pessoas · ${accountNameOf(item)}` : item.category}{item.fundingSource === "meal" ? " · vale-refeição" : ""}{item.recurrence === "monthly" ? " · fixa mensal" : ""}{Number(item.installmentCount || 1) > 1 ? ` · parcela ${item.installmentNumber}/${item.installmentCount}` : ""}</span>
                <span className="transaction-date">Vence em {new Intl.DateTimeFormat("pt-BR").format(new Date(`${item.date}T12:00:00`))}</span>
              </div>
              <span className="transaction-account">{accountNameOf(item)}</span>
              <div className="transaction-value"><b className="transaction-status pending">Pendente</b><em>{item.type === "receita" ? `+${money(item.amount)}` : moneyNegative(item.amount)}</em>{Number(item.installmentCount || 1) > 1 && <small>Total {money(seriesTotals.get(transactionSeriesKey(item)) ?? item.totalAmount)}</small>}</div>
              <div className="row-actions">
                {item.type !== "transferencia" && !isPersonTransfer(item) && <button type="button" className={`quick-settle${item.type === "receita" ? "" : " pagar"}`} disabled={loading} onClick={() => onSettle(item)}>{item.type === "receita" ? "Receber" : "Pagar"}</button>}
                <button type="button" className="ghost-button" disabled={loading} onClick={() => editTransaction(item)}>Editar</button>
                <button type="button" className="ghost-button" disabled={loading} onClick={() => duplicateTransaction(item)}>Duplicar</button>
                <button type="button" className="danger-button inline-danger" disabled={loading} onClick={() => deleteTransaction(item)}>Excluir</button>
              </div>
            </article>
            ))}
            {!!completedTransactions.length && <div className="transaction-group-title completed-title"><span>Pagos e recebidos</span><small>Concluídos</small></div>}
            {completedTransactions.map((item) => (
            <article className={`transaction-row ${item.type} completed-item${item.optimistic ? " optimistic-item" : ""}`} key={item._id} data-achar={item._id}>
              {caixinha(item)}
              <div className="transaction-main"><Titulo item={item} /><EditedBy item={item} />{activeMode === "couple" && <span className="transaction-owner"><UserRound size={12} aria-hidden="true" />{item.responsibleName || "Casal"}</span>}<span className="transaction-category">{item.type === "transferencia" ? `Transferência · ${accountNameOf(item)} → ${accountNameOf({ accountId: item.toAccountId })}` : isPersonTransfer(item) ? `Transferência entre pessoas · ${accountNameOf(item)}` : item.category}{item.fundingSource === "meal" ? " · vale-refeição" : ""}{item.recurrence === "monthly" ? " · fixa mensal" : ""}{Number(item.installmentCount || 1) > 1 ? ` · parcela ${item.installmentNumber}/${item.installmentCount}` : ""}</span><span className="transaction-date">{item.type === "receita" ? "Recebido" : "Pago"} em {new Intl.DateTimeFormat("pt-BR").format(new Date(`${item.date}T12:00:00`))}</span></div>
              <span className="transaction-account">{item.type === "transferencia" ? `${accountNameOf(item)} → ${accountNameOf({ accountId: item.toAccountId })}` : accountNameOf(item)}</span>
              <div className="transaction-value"><b className={`transaction-status completed ${item.type === "transferencia" || isPersonTransfer(item) ? "transfer" : item.type === "receita" ? "received" : "paid"}`}>{item.type === "transferencia" ? "Transferido" : item.type === "transferencia_recebida" ? "Recebida" : item.type === "transferencia_enviada" ? "Enviada" : item.type === "receita" ? "Recebido" : "Pago"}</b><em>{item.type === "transferencia" ? "⇄ " : item.type === "receita" || item.type === "transferencia_recebida" ? "+" : ""}{item.type === "receita" || item.type === "transferencia_recebida" || item.type === "transferencia" ? money(item.amount) : moneyNegative(item.amount)}</em>{Number(item.installmentCount || 1) > 1 && <small>Total {money(seriesTotals.get(transactionSeriesKey(item)) ?? item.totalAmount)}</small>}</div>
              <div className="row-actions">{item.type !== "transferencia" && !isPersonTransfer(item) && <><button type="button" className="ghost-button" disabled={loading} onClick={() => editTransaction(item)}>Editar</button><button type="button" className="ghost-button" disabled={loading} onClick={() => duplicateTransaction(item)}>Duplicar</button></>}{!isPersonTransfer(item) && <button type="button" className="danger-button inline-danger" disabled={loading} onClick={() => deleteTransaction(item)}>Excluir</button>}</div>
            </article>))}
          </> : <Empty title="Nenhum lançamento neste mês" text="Use Novo lançamento para cadastrar receitas, despesas ou dívidas." />}
        </div>
      </section>
    </section>
  );
}

function Contas({ accounts, setAccounts, updateAccount, summary, activeMode, loading }) {
  const savedBalance = useSaved("balance");
  const account = accounts[0];
  const updateInitialBalance = (value) => setAccounts(accounts.map((item, index) => index === 0 ? { ...item, balance: value } : item));

  return (
    <section className="primary-account-layout">
      <section className="panel primary-account-card" data-achar={account?._id}>
        <div className="panel-head">
          <div><span className="eyebrow">Conta automática</span><h2>{activeMode === "couple" ? "Conta conjunta" : "Conta principal"}</h2></div>
          <span className="automatic-badge"><span />Atualização automática</span>
        </div>
        <div className={`primary-balance ${summary.balance < 0 ? "negative" : ""}`}>
          <span>Saldo disponível agora</span>
          <strong>{money(summary.balance)}</strong>
          <small>Receitas recebidas entram; despesas, dívidas e valores separados saem automaticamente.</small>
        </div>
        {account && (
          <div className="initial-balance-form">
            <label>Saldo inicial<MoneyInput value={account.balance} onValue={updateInitialBalance} allowNegative /></label>
            <button type="button" disabled={loading} data-acao={savedBalance ? "done" : loading ? "working" : undefined} onClick={() => updateAccount(account)}>{savedBalance ? "✓ Pronto" : loading ? "Salvando..." : "Salvar saldo inicial"}</button>
          </div>
        )}
      </section>
      <section className="panel account-flow-panel">
        <div className="panel-head"><div><span className="eyebrow">Movimentação da conta</span><h2>Como o saldo foi formado</h2></div></div>
        <div className="account-flow-list">
          <div><span>Saldo inicial</span><strong>{money(summary.baseBalance)}</strong></div>
          <div className="positive"><span>Receitas recebidas</span><strong>+ {money(summary.totalReceived)}</strong></div>
          <div className="negative"><span>Despesas pagas</span><strong>{moneyNegative(summary.totalPaidExpenses)}</strong></div>
          <div className="negative"><span>Dívidas pagas</span><strong>{moneyNegative(summary.totalPaidDebt)}</strong></div>
          <div className="reserved"><span>Separado para objetivos</span><strong>{moneyNegative(summary.savedGoals)}</strong></div>
          <div className="flow-total"><span>Saldo atual</span><strong>{money(summary.balance)}</strong></div>
        </div>
      </section>
    </section>
  );
}

function AdminPanel() {
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [workingId, setWorkingId] = useState("");
  const [pendingAction, setPendingAction] = useState(null);

  async function loadAdmin() {
    try {
      const [overviewData, usersData] = await Promise.all([api("/api/admin/overview"), api("/api/admin/users")]);
      setOverview(overviewData); setUsers(usersData.users || []); setMessage("");
    } catch (error) { setMessage(error.message); }
  }
  useEffect(() => { loadAdmin(); }, []);

  async function changeAccess() {
    if (!pendingAction) return;
    const { user, action, months } = pendingAction;
    setWorkingId(user._id); setMessage(""); setPendingAction(null);
    try {
      const data = await api(`/api/admin/users/${user._id}/access`, { method: "PATCH", body: JSON.stringify({ action, months }) });
      setMessage(data.message); await loadAdmin();
    } catch (error) { setMessage(error.message); } finally { setWorkingId(""); }
  }

  const visibleUsers = users.filter((item) => `${item.name} ${item.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  const statusLabel = (user) => user.isAdmin ? "Administrador" : user.accessStatus === "blocked" ? "Bloqueado" : user.accessStatus === "trial" ? "Teste grátis" : "Ativo";
  return <section className="admin-page">
    <header className="admin-header"><div><span className="eyebrow">Central de controle</span><h1>Administração</h1><p>Gerencie clientes, testes e acessos usando dados reais do FinanFlow.</p></div><button type="button" className="settings-outline" onClick={loadAdmin}><RotateCcw size={17} />Atualizar</button></header>
    {overview && <div className="admin-metrics admin-overview">
      <span><strong>{overview.users}</strong><small>Usuários</small></span><span><strong>{overview.newUsers}</strong><small>Novos em 7 dias</small></span><span><strong>{overview.spaces}</strong><small>Espaços</small></span><span><strong>{overview.transactions}</strong><small>Lançamentos</small></span><span><strong>{overview.pendingInvites}</strong><small>Convites ativos</small></span><span className={overview.database === "online" ? "is-online" : "is-offline"}><strong>{overview.database}</strong><small>Banco de dados</small></span>
    </div>}
    <article className="panel admin-users-panel"><div className="admin-users-head"><div><span className="eyebrow">Clientes cadastrados</span><h2>Usuários e acessos</h2></div><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar nome ou e-mail" /></div>
      {message && <div className="status-box" role="status">{message}</div>}
      <div className="admin-user-list">{visibleUsers.map((item) => <section className="admin-user-card" key={item._id}>
        <div className="admin-user-identity"><Avatar name={item.name} /><span><strong>{item.name}</strong><small>{item.email}</small><em>Cadastro: {new Intl.DateTimeFormat("pt-BR").format(new Date(item.createdAt))} · {item.spaces} espaço(s)</em></span></div>
        <div className="admin-access-info"><span className={`admin-status status-${item.isAdmin ? "admin" : item.accessStatus}`}>{statusLabel(item)}</span>{item.accessStatus === "trial" && item.trialEndsAt && <small>Até {new Intl.DateTimeFormat("pt-BR").format(new Date(item.trialEndsAt))}</small>}</div>
        <div className="admin-user-actions">
          {[1,2,3].map((months) => <button type="button" disabled={workingId === item._id || item.isAdmin} key={months} onClick={() => setPendingAction({ user:item, action:"trial", months, title:`Dar ${months} ${months === 1 ? "mês" : "meses"} grátis?`, description:`O acesso de ${item.name} ficará liberado em modo de teste pelo período escolhido.`, confirmLabel:"Confirmar teste" })}>{months} {months === 1 ? "mês" : "meses"}</button>)}
          {item.accessStatus === "blocked" ? <button type="button" className="admin-release" disabled={workingId === item._id} onClick={() => setPendingAction({ user:item, action:"unblock", title:"Desbloquear usuário?", description:`${item.name} poderá entrar no aplicativo novamente.`, confirmLabel:"Desbloquear" })}>Desbloquear</button> : <button type="button" className="admin-block" disabled={workingId === item._id || item.isAdmin} onClick={() => setPendingAction({ user:item, action:"block", title:"Bloquear usuário?", description:`${item.name} perderá o acesso e as sessões abertas serão encerradas. Os dados serão preservados.`, confirmLabel:"Bloquear" })}>Bloquear</button>}
          {!item.isAdmin && item.accessStatus !== "active" && <button type="button" className="admin-release" disabled={workingId === item._id} onClick={() => setPendingAction({ user:item, action:"activate", title:"Liberar acesso sem prazo?", description:`O acesso de ${item.name} ficará ativo sem data de vencimento.`, confirmLabel:"Liberar acesso" })}>Ativar</button>}
        </div>
      </section>)}{!visibleUsers.length && <Empty title="Nenhum usuário encontrado" text="Tente outro nome ou e-mail." />}</div>
    </article>
    {pendingAction && <ConfirmationModal confirmation={{ eyebrow:"Gerenciamento de acesso", title:pendingAction.title, description:pendingAction.description, note:"A alteração será aplicada imediatamente e ficará protegida pelo acesso administrativo.", confirmLabel:pendingAction.confirmLabel }} loading={Boolean(workingId)} close={() => setPendingAction(null)} confirm={changeAccess} />}
  </section>;
}

function MonthlyOverview({ transactions, selectedMonthKey }) {
  const [period, setPeriod] = useState("6");
  const periodCount = Number(period);
  const selectedDate = monthDate(selectedMonthKey);
  const points = periodCount === 1
    ? Array.from({ length: 6 }, (_, index) => {
        const lastDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0).getDate();
        const day = Math.round(1 + (lastDay - 1) * (index / 5));
        return { key: `${selectedMonthKey}-${String(day).padStart(2, "0")}`, label: String(day).padStart(2, "0"), value: 0, day };
      })
    : Array.from({ length: periodCount }, (_, index) => {
        const date = monthDate(selectedMonthKey);
        date.setMonth(date.getMonth() - (periodCount - 1 - index));
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        return { key, label: new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(date).replace(".", ""), value: 0 };
      });
  if (periodCount === 1) {
    transactions.filter((item) => item.type !== "meta" && !isAnyTransfer(item) && String(item.date || "").slice(0, 7) === selectedMonthKey).forEach((item) => {
      const day = Number(String(item.date || "").slice(8, 10));
      const amount = (item.type === "receita" ? 1 : -1) * Number(item.amount || 0);
      points.forEach((point) => { if (day <= point.day) point.value += amount; });
    });
  } else {
    const byMonth = new Map(points.map((item) => [item.key, item]));
    transactions.forEach((item) => {
      if (item.type === "meta" || isAnyTransfer(item)) return;
      const month = byMonth.get(String(item.date || "").slice(0, 7));
      if (!month) return;
      month.value += (item.type === "receita" ? 1 : -1) * Number(item.amount || 0);
    });
  }
  const hasMovement = points.some((item) => item.value !== 0);
  const min = Math.min(0, ...points.map((item) => item.value));
  const max = Math.max(0, ...points.map((item) => item.value));
  const range = Math.max(max - min, 1);
  const compactMoney = (value) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  const chartPoints = points.map((item, index) => ({ x: 32 + index * (256 / Math.max(points.length - 1, 1)), y: 112 - ((item.value - min) / range) * 88 }));
  const linePath = chartPoints.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    if (index === chartPoints.length - 1) return `${path} Q ${chartPoints[index - 1].x} ${chartPoints[index - 1].y} ${point.x} ${point.y}`;
    const next = chartPoints[index + 1];
    return `${path} Q ${point.x} ${point.y} ${(point.x + next.x) / 2} ${(point.y + next.y) / 2}`;
  }, "");
  const zeroY = 112 - ((0 - min) / range) * 88;
  const areaPath = `${linePath} L 288 ${min < 0 ? zeroY : 122} L 32 ${min < 0 ? zeroY : 122} Z`;
  const currentValue = points.at(-1)?.value || 0;
  const periodLabels = { 1: "Mês selecionado", 3: "Últimos 3 meses", 6: "Últimos 6 meses", 12: "Último ano" };

  return (
    <section className="panel monthly-overview">
      <div className="panel-head dashboard-panel-head">
        <div><span className="eyebrow">{periodLabels[period]}</span><h2>Evolução financeira</h2></div>
        <DashboardSelect compact label="Período do gráfico" value={period} onChange={setPeriod} options={[{ value: "1", label: "Mês atual" }, { value: "3", label: "3 meses" }, { value: "6", label: "6 meses" }, { value: "12", label: "1 ano" }]} />
      </div>
      {hasMovement ? (
        <div className="balance-chart">
          <span className="chart-current">{money(currentValue)}</span>
          <svg viewBox="0 0 300 145" role="img" aria-label={`Evolução financeira: ${periodLabels[period].toLowerCase()}`}>
            <defs><clipPath id="chartUp"><rect x="0" y="0" width="300" height={min >= 0 ? 145 : max <= 0 ? 0 : zeroY} /></clipPath><clipPath id="chartDown"><rect x="0" y={min >= 0 ? 145 : max <= 0 ? 0 : zeroY} width="300" height="145" /></clipPath></defs>
            {[24, 68, 112].map((y) => <line key={y} x1="28" y1={y} x2="290" y2={y} className="chart-grid-line" />)}
            <text x="2" y="28" className="chart-value-label">{compactMoney(max)}</text>
            <text x="2" y="72" className="chart-value-label">{compactMoney((max + min) / 2)}</text>
            <text x="2" y="116" className="chart-value-label">{compactMoney(min)}</text>
            <line x1="28" y1="122" x2="290" y2="122" className="chart-axis" />
            {[["up", "chartUp"], ["down", "chartDown"]].map(([tone, clip]) => <g key={tone} clipPath={`url(#${clip})`} className={`chart-${tone}`}><path d={areaPath} className="chart-area" /><path d={linePath} className="chart-line" /></g>)}
            {chartPoints.map((point, index) => <circle key={points[index].key} cx={point.x} cy={point.y} r={index === chartPoints.length - 1 ? "4.6" : "3.4"} className={`${index === chartPoints.length - 1 ? "chart-point chart-point-current" : "chart-point"} ${points[index].value < 0 || (max <= 0 && min < 0) ? "chart-down" : "chart-up"}`} />)}
            {points.map((item, index) => <text key={item.key} x={32 + index * (256 / Math.max(points.length - 1, 1))} y="139" textAnchor="middle" className="chart-month-label">{item.label}</text>)}
          </svg>
        </div>
      ) : <Empty title="A evolução aparecerá aqui" text="Cadastre lançamentos para construir seu histórico financeiro real." />}
    </section>
  );
}

function CoupleContributions({ transactions, selectedMonthKey }) {
  const contributors = Array.from(transactions
    .filter((item) => String(item.date || "").slice(0, 7) === selectedMonthKey && item.type !== "meta" && !isAnyTransfer(item))
    .reduce((map, item) => {
      const name = String(item.responsibleName || "Casal").trim() || "Casal";
      const current = map.get(name) || { name, income: 0, outflow: 0, count: 0 };
      current.count += 1;
      if (item.type === "receita") current.income += Number(item.amount || 0);
      else current.outflow += Number(item.amount || 0);
      map.set(name, current);
      return map;
    }, new Map()).values());

  if (!contributors.length) return null;

  return (
    <section className="couple-contributions" aria-label="Movimentações por pessoa no modo casal">
      <div className="couple-contributions-head">
        <div><span className="eyebrow">Espaço compartilhado</span><h2>Movimentações por pessoa</h2></div>
        <small>Os totais acima representam o casal</small>
      </div>
      <div className="couple-contribution-list">
        {contributors.map((person) => (
          <article key={person.name}>
            <span className="contributor-avatar"><UserRound size={17} aria-hidden="true" /></span>
            <div><strong>{person.name}</strong><small>{person.count} {person.count === 1 ? "lançamento" : "lançamentos"} neste mês</small></div>
            <dl><div><dt>Entradas</dt><dd>+{money(person.income)}</dd></div><div><dt>Saídas</dt><dd>{moneyNegative(person.outflow)}</dd></div></dl>
          </article>
        ))}
      </div>
    </section>
  );
}

function StatCard({ title, value, text, tone }) {
  const icons = { cyan: Wallet, green: TrendingUp, yellow: CalendarClock, spent: Check, blue: ShieldCheck, red: ShieldCheck };
  const Icon = icons[tone] || Wallet;
  return (
    <article className={`stat-card ${tone}`}>
      <span className="stat-icon"><Icon size={22} aria-hidden="true" /></span>
      <div className="stat-card-copy">
        <span className="stat-card-label">{title}</span>
        <strong>{value}</strong>
        <p>{text}</p>
      </div>
    </article>
  );
}
