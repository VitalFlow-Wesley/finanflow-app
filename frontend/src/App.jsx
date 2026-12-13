import { buildSeriesTotals, transactionSeriesKey } from "./transaction-series.js";
import { csvRows } from "./csv.js";
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ArrowLeft, Mic, Mail, Plus, Ellipsis, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, BarChart3, CalendarClock, CalendarDays, Camera, ChartPie, Check, ChevronDown, CircleDollarSign, CreditCard, Database, Download, Eye, EyeOff, FileDown, FileText, Fuel, HandCoins, Heart, HeartHandshake, History, House, LockKeyhole, LogOut, Megaphone, MonitorSmartphone, Music2, Printer, ReceiptText, RotateCcw, Server, Settings, ShieldCheck, ShoppingCart, Smartphone, Sparkles, Trash2, TrendingUp, UserRound, Utensils, Wallet, X } from "lucide-react";
import { calculateSummary, calculateReportBalances, isMealTransaction } from "./finance.js";
import { createTransactionForm, localToday } from "./form-state.js";
import { DEFAULT_REMINDER_DAYS, REMINDER_OPTIONS, digestText, dueNotices, alreadyNotifiedToday, markNotified, weekSummary, weekSummaryText } from "./due-notices.js";
import { duplicateToForm, findLikelyDuplicate, frequentTemplates, lastTransaction, suggestFromHistory, templateToForm } from "./quick-entry.js";
import { getCoupleMenuState } from "./space-menu.js";
import OrionBrand from "./OrionBrand.jsx";
import { accountOptions, defaultAccountId } from "./account-balances.js";
import { flashSaved, useSaved } from "./saved-flash.js";
import { findSimilarTransaction, parseReceiptText, pdfFirstPageToImage, prepareReceiptImage } from "./receipt-ocr.js";
import balanceWalletIcon from "./assets/financial-icons/balance-wallet.webp";
import incomeWalletIcon from "./assets/financial-icons/income-wallet.webp";
import commitmentsCalendarIcon from "./assets/financial-icons/commitments-calendar.webp";
import safeShieldIcon from "./assets/financial-icons/safe-shield.webp";
const AdminApp = lazy(() => import("./AdminApp.jsx"));
const MultiAccounts = lazy(() => import("./MultiAccounts.jsx"));
const Assistant = lazy(() => import("./Assistant.jsx"));
const Tour = lazy(() => import("./Tour.jsx"));
const DueReminder = lazy(() => import("./DueReminder.jsx"));
const AssistantAccess = lazy(() => import("./AssistantAccess.jsx"));
const VoiceEntry = lazy(() => import("./VoiceEntry.jsx"));
const LazyDebtPlanPage = lazy(() => import("./DebtPlan.jsx"));
const LazyPlanningGuard = lazy(() => import("./DebtPlan.jsx").then(module => ({ default: module.PlanningGuard })));
const LazyDebtPlanReport = lazy(() => import("./DebtPlan.jsx").then(module => ({ default: module.DebtPlanReport })));
const MfaPanel = lazy(() => import("./MfaPanel.jsx"));
function DebtPlanPage(props) { return <Suspense fallback={<p role="status">Carregando planejamento...</p>}><LazyDebtPlanPage {...props} /></Suspense>; }
function PlanningGuard(props) { return <Suspense fallback={<p role="status">Carregando planejamento...</p>}><LazyPlanningGuard {...props} /></Suspense>; }
function DebtPlanReport(props) { return <Suspense fallback={<p role="status">Carregando relatório...</p>}><LazyDebtPlanReport {...props} /></Suspense>; }

function getApiUrl() {
  return import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "") : "";
}

const API_URL = getApiUrl();
const today = localToday();
const currentMonthKey = today.slice(0, 7);
const MAX_MONEY = 1_000_000_000_000;
const ACTIVE_MODE_KEY = "finanflow_active_mode";
const HIDE_VALUES_KEY = "finanflow_hide_values";
const transactionCategories = {
  receita: ["Salário", "Renda extra", "Benefícios", "Investimentos", "Reembolso", "Presente", "Outras receitas"],
  despesa: ["Alimentação", "Moradia", "Transporte", "Saúde", "Educação", "Lazer", "Assinaturas", "Compras", "Serviços", "Impostos", "Pets", "Família", "Outras despesas"],
  divida: ["Cartão de crédito", "Empréstimo", "Financiamento", "Moradia", "Veículo", "Impostos", "Educação", "Saúde", "Outras dívidas"],
};
const countLabel = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const menu = [
  { label: "Início", shortLabel: "Início", icon: House },
  { label: "Lançamentos", shortLabel: "Lançar", icon: ArrowLeftRight },
  { label: "Contas", shortLabel: "Contas", icon: CreditCard },
  { label: "Planejamento", shortLabel: "Planejar", icon: TrendingUp },
  { label: "Relatórios", shortLabel: "Relatórios", icon: ChartPie },
  { label: "Assistente", shortLabel: "Assistente", icon: Sparkles },
];

function BottomBar({ activeMenu, go, openNew, features, isAdmin, goAdmin }) {
  const [more, setMore] = useState(false);
  const on = (label) => activeMenu === label ? " active" : "";
  const pick = (fn) => () => { setMore(false); fn(); };
  const extra = [["Lançamentos", ArrowLeftRight], ["Contas", CreditCard], ["Casal", HeartHandshake, "Espaço do casal"], ["Configurações", Settings]];
  if (features.assistente === true) extra.splice(2, 0, ["Assistente", Sparkles]);
  return <>
    {more && <div className="more-sheet" role="dialog" aria-label="Mais opções" onClick={() => setMore(false)}><div onClick={(e) => e.stopPropagation()}>
      {extra.map(([label, Icon, text]) => <button key={label} type="button" className={activeMenu === label ? "active" : ""} onClick={pick(() => go(label))}><Icon size={20} aria-hidden="true" />{text || label}</button>)}
      {isAdmin && <button type="button" onClick={pick(goAdmin)}><Server size={20} aria-hidden="true" />Administração</button>}
    </div></div>}
    <nav className="bottom-bar" aria-label="Navegação principal">
      <button type="button" className={"bb" + on("Início")} onClick={pick(() => go("Início"))}><House size={22} aria-hidden="true" /><span>Resumo</span></button>
      {features.planejamento !== false ? <button type="button" className={"bb" + on("Planejamento")} onClick={pick(() => go("Planejamento"))}><TrendingUp size={22} aria-hidden="true" /><span>Planejamento</span></button> : <i />}
      <button type="button" className="bb bb-new" aria-label="Adicionar novo lançamento" onClick={pick(openNew)}><span><Plus size={28} strokeWidth={3} aria-hidden="true" /></span><small>Novo</small></button>
      {features.relatorios !== false ? <button type="button" className={"bb" + on("Relatórios")} onClick={pick(() => go("Relatórios"))}><ChartPie size={22} aria-hidden="true" /><span>Relatórios</span></button> : <i />}
      <button type="button" className={"bb" + (["Lançamentos", "Contas", "Assistente", "Casal", "Configurações"].includes(activeMenu) ? " active" : "")} aria-expanded={more} onClick={() => setMore(!more)}><Ellipsis size={22} aria-hidden="true" /><span>Mais</span></button>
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

function money(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function moneyOrWaiting(value, hasData) {
  return hasData ? money(value) : "Aguardando dados";
}

function monthDate(monthKey) {
  const [year, month] = String(monthKey || currentMonthKey).split("-").map(Number);
  return new Date(year, Math.max(0, (month || 1) - 1), 1, 12);
}

function monthLabel(monthKey, style = "long") {
  return new Intl.DateTimeFormat("pt-BR", { month: style, year: "numeric" }).format(monthDate(monthKey)).replace(".", "");
}

function compactMonthLabel(monthKey) {
  const date = monthDate(monthKey);
  const month = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(date).replace(".", "");
  return `${month.charAt(0).toUpperCase()}${month.slice(1)}/${date.getFullYear()}`;
}

function monthOptions() {
  const offsets = [0, -1, ...Array.from({ length: 12 }, (_, index) => index + 1)];
  return offsets.map((offset) => {
    const date = monthDate(currentMonthKey);
    date.setMonth(date.getMonth() + offset);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return { key, label: compactMonthLabel(key) };
  });
}

function DashboardSelect({ value, onChange, options, label, icon: Icon, compact = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const selected = options.find((option) => option.value === value) || options[0];

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const closeOnEscape = (event) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className={`dashboard-select ${compact ? "compact" : ""} ${open ? "is-open" : ""}`} ref={rootRef}>
      <button type="button" className="dashboard-select-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {Icon && <Icon size={compact ? 15 : 18} aria-hidden="true" />}
        <span>{selected?.label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && <div className="dashboard-select-menu" role="listbox" aria-label={label}>
        {options.map((option) => <button type="button" role="option" aria-selected={option.value === value} className={option.value === value ? "selected" : ""} key={option.value} onClick={() => { onChange(option.value); setOpen(false); }}><span>{option.label}</span>{option.value === value && <Check size={15} aria-hidden="true" />}</button>)}
      </div>}
    </div>
  );
}

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("finanflow_user") || "null");
  } catch {
    localStorage.removeItem("finanflow_token");
    localStorage.removeItem("finanflow_user");
    return null;
  }
}

let leftAt = 0;

// The API host sleeps when idle and can take up to a minute to wake up, so
// read-only requests get a second, longer attempt instead of failing at once.
async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const canRetry = method === "GET" || method === "HEAD";
  try {
    return await apiAttempt(path, options, ["/api/auth/login", "/api/auth/register", "/api/auth/session"].includes(path) ? 75000 : 15000);
  } catch (error) {
    if (!canRetry || !error.retryable) throw error;
    return apiAttempt(path, options, 60000);
  }
}

async function apiAttempt(path, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && readStoredUser() && path !== "/api/auth/login") { window.finanflow401 = data.message; window.dispatchEvent(new Event("finanflow:unauthorized")); }
      const failure = new Error(data.message || "A API não conseguiu concluir esta operação.");
      if (data.code) failure.code = data.code;
      throw failure;
    }
    return data;
  } catch (error) {
    if (error.name === "AbortError") throw retryableError("A API demorou para responder. Tente novamente.");
    if (error instanceof TypeError) throw retryableError("Não foi possível conectar à API. Verifique sua internet e tente novamente.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function retryableError(message) {
  const error = new Error(message);
  error.retryable = true;
  return error;
}

export default function App() {
  const [googleAuthResult] = useState(() => consumeGoogleAuthResult());
  const [user, setUser] = useState(null);
  // Enquanto a sessão (cookie) é conferida, mostra um carregamento neutro: a tela de login só aparece sem sessão válida.
  const [meChecked, setMeChecked] = useState(false);
  const [googleChecked, setGoogleChecked] = useState(() => !googleAuthResult.token);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [tourDone, setTourDone] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [tourReplay, setTourReplay] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "", acceptLegal: false });
  const [routeKey, bumpRoute] = useReducer((n) => n + 1, 0);
  const [activeMenu, setActiveMenu] = useState(() => window.location.pathname === "/planejamento/dividas" ? "Planejamento" : "Início");
  const [debtPlanOpen, setDebtPlanOpen] = useState(() => window.location.pathname === "/planejamento/dividas");
  const openDebtPlan = (open) => { setDebtPlanOpen(open); window.history.pushState({}, "", open ? "/planejamento/dividas" : "/"); };
  useEffect(() => { const onPop = () => { bumpRoute(); setDebtPlanOpen(window.location.pathname === "/planejamento/dividas"); setActiveMenu("Planejamento"); }; window.addEventListener("popstate", onPop); return () => window.removeEventListener("popstate", onPop); }, []);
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
  const closeFormTimer = useRef(0);
  const [undoEntry, setUndoEntry] = useState(null);
  const [goalForm, setGoalForm] = useState({ description: "", amount: "" });
  const [editingGoalId, setEditingGoalId] = useState("");
  const [goalToDelete, setGoalToDelete] = useState(null);
  const [editingTransactionId, setEditingTransactionId] = useState("");
  const [transactionToDelete, setTransactionToDelete] = useState(null);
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
  const [selectedMonthKey, setSelectedMonthKey] = useState(currentMonthKey);
  const [dueReminderOpen, setDueReminderOpen] = useState(true);
  const [payConfirm, setPayConfirm] = useState(null);
  const [justPaid, setJustPaid] = useState([]);
  const [hideValues, setHideValues] = useState(() => localStorage.getItem(HIDE_VALUES_KEY) === "true");
  const [platformConfig,setPlatformConfig]=useState(null);
  const [platformFeatures,setPlatformFeatures]=useState({});
  const [announcements,setAnnouncements]=useState([]);
  const spaceRequestId = useRef(0);
  const profileMenuRef = useRef(null);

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
  const hasData = accounts.length > 0 || transactions.length > 0;

  function toggleValuePrivacy() {
    setHideValues((hidden) => {
      localStorage.setItem(HIDE_VALUES_KEY, String(!hidden));
      return !hidden;
    });
  }

  async function loadSpaceData(spaceId) {
    if (!spaceId) return;
    const requestId = ++spaceRequestId.current;
    const [accountData, txData, planData] = await Promise.all([api(`/api/spaces/${spaceId}/accounts`), api(`/api/spaces/${spaceId}/transactions`), api(`/api/spaces/${spaceId}/purchase-plans`)]);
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
    if (selected) await loadSpaceData(selected);
  }

  useEffect(() => { if (user && !user.mfaRequired && window.location.pathname !== "/admin") loadSpaces().catch((error) => { setDataReady(true); setMessage(error.message); }); }, [user, routeKey]);
  useEffect(() => {
    if (!googleAuthResult.token) { if (googleAuthResult.error) setMessage(googleAuthResult.error); return; }
    api("/api/auth/session", { method: "POST", body: JSON.stringify({ code: googleAuthResult.token, remember: takeGoogleRemember() }) }).then((data) => { clearUserState(); localStorage.setItem("finanflow_user", JSON.stringify(data.user)); setUser(data.user); try { localStorage.setItem("finanflow_last_method", "google"); } catch { /* sem armazenamento */ } setMessage("Acesso realizado com Google."); }).catch((error) => { localStorage.removeItem("finanflow_token"); setMessage(error.message); }).finally(() => setGoogleChecked(true));
  }, [googleAuthResult]);


  useEffect(()=>{api("/api/platform/config").then(setPlatformConfig).catch(()=>undefined);},[]);
  useEffect(()=>{if(user && !user.mfaRequired && window.location.pathname !== "/admin")Promise.all([api("/api/platform/features"),api("/api/announcements/current")]).then(([features,notices])=>{setPlatformFeatures(features.features||{});setAnnouncements(notices.announcements||[]);}).catch(()=>undefined);},[user?.id,user?.mfaRequired,routeKey]);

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
    window.addEventListener("finanflow:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("finanflow:unauthorized", handleUnauthorized);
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
  function closeTour(action) {
    setTourDone(true);
    setTourReplay(false);
    if (user && user.tourSeen === false) {
      api("/api/me/tour", { method: "PATCH", body: JSON.stringify({ seen: true }) })
        .then((data) => { localStorage.setItem("finanflow_user", JSON.stringify(data.user)); setUser(data.user); })
        .catch(() => undefined);
    }
    if (action === "account") setActiveMenu("Contas");
    if (action === "launch") { setActiveMenu("Lançamentos"); setTxForm(createTransactionForm()); setEditingTransactionId(""); setTransactionFormOpen(true); }
  }

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setMessage("Instalação iniciada.");
    setInstallPrompt(null);
  }

  async function handleAuth(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const path = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      setMessage("Conectando ao servidor. O primeiro acesso pode levar um minuto...");
      const data = await api(path, { method: "POST", body: JSON.stringify(authMode === "login" ? authForm : { ...authForm, remember: undefined }) });
      clearUserState();
      localStorage.removeItem("finanflow_token");
      localStorage.setItem("finanflow_user", JSON.stringify(data.user));
      setUser(data.user);
      try { localStorage.setItem("finanflow_last_method", "email"); } catch { /* sem armazenamento */ }
      setMessage("Acesso realizado com sucesso.");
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
      setTransactions((current) => [{ ...payload, _id: tempId, spaceId: activeSpaceId, optimistic: true }, ...current]);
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
      await api(path, { method: existing ? "PUT" : "POST", body: JSON.stringify({ type: "meta", description, amount, date: existing?.date || today, category: "Planejamento", status: "pago", recurrence: "none", installmentCount: 1, accountId: existing?.accountId || null, responsibleName: firstName }) });
      setGoalForm({ description: "", amount: "" });
      setEditingGoalId("");
      await loadSpaceData(activeSpaceId);
      setMessage(existing ? "Meta atualizada." : "Dinheiro separado para o planejamento.");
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
    if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0 || monthlyLimit > MAX_MONEY) return setMessage("Informe quanto pode guardar por mês.");
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/purchase-plans`, { method: "POST", body: JSON.stringify({ item, total, monthlyLimit }) });
      setBuyForm({ item: "", total: "", monthlyLimit: "" });
      await loadSpaceData(activeSpaceId);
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
    setGoalForm({ description: goal.description || "", amount: String(goal.amount || "") });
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
      setGoalToDelete(null);
      setMessage("Meta excluída e valor devolvido ao saldo.");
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
      await loadSpaceData(activeSpaceId);
      setMessage(`Lembrete reagendado para ${new Intl.DateTimeFormat("pt-BR").format(new Date(`${reminderDate}T12:00:00`))}.`);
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

  async function confirmDeleteTransaction() {
    const transaction = transactionToDelete;
    if (!transaction) return;
    setLoading(true);
    try {
      await api(`/api/spaces/${activeSpaceId}/transactions/${transaction._id}`, { method: "DELETE" });
      await loadSpaceData(activeSpaceId);
      setTransactionToDelete(null);
      setMessage("Lançamento excluído.");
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
    try {
      if (selected) await loadSpaceData(selected);
    } catch (error) {
      setMessage(error.message);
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
      setMessage("Dados financeiros zerados.");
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
    try { await api("/api/auth/logout-all", { method: "POST", body: JSON.stringify({}) }); } catch (error) { setMessage(error.message); return; }
    localStorage.removeItem("finanflow_token");
    localStorage.removeItem("finanflow_user");
    clearUserState();
    setAuthMode("login");
    setMessage("Você saiu de todos os dispositivos. Entre novamente para continuar.");
    setUser(null);
  }

  async function logout() {
    leftAt = Date.now();
    try { await api("/api/auth/logout", { method: "POST" }); } catch (error) { setMessage(error.message); return; }
    localStorage.removeItem("finanflow_token");
    localStorage.removeItem("finanflow_user");
    clearUserState();
    setAuthMode("login");
    setMessage("");
    setUser(null);
  }

  async function deleteUserAccount() {
    setLoading(true);
    try {
      await api("/api/me", { method: "DELETE" });
      logout();
    } catch (error) {
      setMessage(error.message);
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

  if (["/privacidade", "/termos"].includes(window.location.pathname)) {
    return <LegalPage type={window.location.pathname === "/privacidade" ? "privacy" : "terms"} />;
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

  if (!user && !(meChecked && googleChecked)) {
    return <div className="boot-loading" role="status" aria-live="polite"><span className="boot-spinner" aria-hidden="true" /><span className="boot-sr">Carregando…</span></div>;
  }

  if (!user) {
    return <AuthScreen pendingInvite={pendingInvite} authMode={authMode} setAuthMode={setAuthMode} authForm={authForm} setAuthForm={setAuthForm} handleAuth={handleAuth} loading={loading} message={message} setMessage={setMessage} />;
  }

  if (user.mfaRequired || securityOpen) return <Suspense fallback={<p role="status">Carregando segurança...</p>}><MfaPanel api={api} user={user} challenge={user.mfaRequired} onUser={next => { localStorage.setItem("finanflow_user", JSON.stringify(next)); setUser(next); }} onClose={() => setSecurityOpen(false)} onLogout={logout} /></Suspense>;

  if(platformConfig?.maintenanceMode&&!user.isAdmin)return <main className="maintenance-page"><ShieldCheck size={48}/><span className="eyebrow">Manutenção programada</span><h1>FinanFlow está em manutenção</h1><p>{platformConfig.maintenanceMessage}</p><button onClick={()=>window.location.reload()}>Verificar novamente</button></main>;

  if (window.location.pathname === "/admin") {
    return <Suspense fallback={<p role="status">Carregando administração...</p>}><AdminApp api={api} user={user} onSecurity={() => setSecurityOpen(true)} onExit={() => { window.history.pushState({}, "", "/"); bumpRoute(); }} onLogout={logout} /></Suspense>;
  }

  if (pendingInvite) {
    return <InviteAccept invite={inviteInfo} loading={loading} message={message} acceptInvite={acceptInvite} />;
  }

  return (
    <main className={`finanflow-app ${hideValues ? "values-hidden" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          {document.documentElement.dataset.brand === "orion" ? <OrionBrand /> : (<>
          <div className="brand-icon" aria-hidden="true">
            <svg viewBox="0 0 64 44" role="presentation"><path d="M3 14c12 7 20 7 31 0S51 7 61 10" /><path d="M3 24c12 7 20 7 31 0s17-7 27-4" /><path d="M3 34c12 7 20 7 31 0s17-7 27-4" /></svg>
          </div>
          <div>
            <strong>FinanFlow</strong>
            <span>Sua vida financeira em fluxo.</span>
          </div>
          </>)}
        </div>

        <nav className="sidebar-nav">
          {menu.filter(({label})=>{if(label==="Assistente")return platformFeatures.assistente===true;const key={Planejamento:"planejamento","Relatórios":"relatorios"}[label];return !key||platformFeatures[key]!==false;}).map(({ label, shortLabel, icon: Icon }) => (
            <button key={label} className={activeMenu === label ? "active" : ""} onClick={() => setActiveMenu(label)} aria-label={label}>
              <Icon size={20} strokeWidth={2.4} aria-hidden="true" />
              <span className="nav-label-full">{label}</span>
              <span className="nav-label-short">{shortLabel}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-user-zone">
        <div className={`sidebar-profile-area ${profileMenuOpen ? "is-open" : ""}`} ref={profileMenuRef}>
          {profileMenuOpen && (
            <section className="profile-space-menu" role="menu" aria-label="Alternar espaço financeiro">
              <div className="profile-menu-head"><Avatar name={user.name} photo={user.profilePhoto} /><span><strong>{firstName}</strong><small>Espaço atual</small></span></div>
              <span className="profile-menu-label">Meus espaços</span>
              <button type="button" className={`profile-space-option ${activeMode === "individual" ? "active" : ""}`} role="menuitemradio" aria-checked={activeMode === "individual"} onClick={() => { setProfileMenuOpen(false); goToIndividual(); }}>
                <UserRound size={19} aria-hidden="true" /><span><strong>Individual</strong><small>Dados somente seus</small></span>{activeMode === "individual" && <Check size={18} aria-hidden="true" />}
              </button>
              <button type="button" className={`profile-space-option ${activeMode === "couple" ? "active" : ""}`} role="menuitemradio" aria-checked={activeMode === "couple"} disabled={!coupleMenuState.enabled} onClick={() => { if (!coupleMenuState.enabled) return; setProfileMenuOpen(false); goToCouple(); }}>
                <HeartHandshake size={19} aria-hidden="true" /><span><strong>Casal</strong><small>{coupleMenuState.subtitle}</small></span>{activeMode === "couple" ? <Check size={18} aria-hidden="true" /> : !coupleMenuState.enabled ? <LockKeyhole size={16} aria-hidden="true" /> : null}
              </button>
              {!coupleMenuState.enabled && coupleSpace && <button type="button" className="profile-menu-invite" onClick={() => { setProfileMenuOpen(false); setActiveMenu("Casal"); }}>Ver convite</button>}
              <div className="profile-menu-divider" />
              {user.isAdmin && <button type="button" className="profile-menu-action admin-link" role="menuitem" onClick={() => { window.history.pushState({}, "", "/admin"); bumpRoute(); }}><Server size={18} aria-hidden="true" />Administração</button>}
              <button type="button" className="profile-menu-action" role="menuitem" onClick={() => { setProfileMenuOpen(false); setActiveMenu("Configurações"); }}><Settings size={18} aria-hidden="true" />Configurações</button>
              <button type="button" className="profile-menu-action logout" role="menuitem" onClick={() => { setProfileMenuOpen(false); logout(); }}><LogOut size={18} aria-hidden="true" />Sair da conta</button>
            </section>
          )}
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

        <div className="sidebar-footer">
          <button className="mode-button" aria-label={activeCoupleSpace ? "Ir para individual" : coupleSpace && !coupleReady ? "Ver convite" : "Ir para casal"} onClick={activeCoupleSpace ? goToIndividual : goToCouple}>
            <CoupleHeartsIcon size={24} />
            <span>{activeCoupleSpace ? "Ir para individual" : coupleSpace && !coupleReady ? "Ver convite" : "Ir para casal"}</span>
          </button>
        </div>
        </div>
      </aside>

      <section className="main-content">
        {platformConfig?.globalNoticeEnabled&&platformConfig.globalNotice&&<div className="platform-notice"><Megaphone size={17}/>{platformConfig.globalNotice}</div>}
        {announcements.slice(0,2).map(notice=><div className="platform-notice" key={notice._id}><Megaphone size={17}/><span><strong>{notice.title}</strong> — {notice.message}</span></div>)}
        <Hero firstName={firstName} user={user} coupleSpace={activeCoupleSpace} summary={summary} hasData={hasData} activeMenu={activeMenu} hideValues={hideValues} toggleValuePrivacy={toggleValuePrivacy} />
        {activeMenu === "Início" && <Inicio summary={summary} hasData={hasData} setActiveMenu={setActiveMenu} reserve={reserve} transactions={transactions} selectedMonthKey={selectedMonthKey} activeMode={activeMode} />}
        {activeMenu === "Lançamentos" && <Lancamentos voiceOn={platformFeatures.lancamento_por_voz === true} voiceDraft={voiceDraft} dataReady={dataReady} txForm={txForm} setTxForm={setTxForm} addTransaction={addTransaction} transactions={transactions} accounts={accounts} editingTransactionId={editingTransactionId} setEditingTransactionId={setEditingTransactionId} editTransaction={editTransaction} deleteTransaction={deleteTransaction} loading={loading} formOpen={transactionFormOpen} setFormOpen={setTransactionFormOpen} selectedMonthKey={selectedMonthKey} setSelectedMonthKey={setSelectedMonthKey} activeMode={activeMode} multiAccount={multiAccount} duplicateWarning={duplicateWarning} acknowledgeDuplicate={() => { duplicateAcknowledged.current = true; }} />}
        {activeMenu === "Contas" && (multiAccount
          ? <Suspense fallback={<p role="status">Carregando contas...</p>}><MultiAccounts dataReady={dataReady} accounts={accounts} transactions={transactions} api={api} spaceId={activeSpaceId} reload={() => loadSpaceData(activeSpaceId)} setMessage={setMessage} onNewTransaction={(accountId) => { setActiveMenu("Lançamentos"); setTxForm({ ...createTransactionForm(), accountId: String(accountId) }); setEditingTransactionId(""); setTransactionFormOpen(true); }} /></Suspense>
          : <Contas accounts={accounts} setAccounts={setAccounts} updateAccount={updateAccount} summary={summary} activeMode={activeMode} loading={loading} />)}
        {activeMenu === "Planejamento" && debtPlanOpen && <PlanningGuard resetKey={activeSpaceId} onBack={() => openDebtPlan(false)}><DebtPlanPage key={activeSpaceId} api={api} spaceId={activeSpaceId} currentUserId={user?.id || user?._id} back={() => openDebtPlan(false)} monthlyOnly /></PlanningGuard>}
        {activeMenu === "Planejamento" && !debtPlanOpen && <PlanningGuard resetKey={activeSpaceId} onBack={() => setActiveMenu("Início")}><Planejamento openDebtPlan={() => openDebtPlan(true)} api={api} spaceId={activeSpaceId} summary={summary} hasData={hasData} buyForm={buyForm} setBuyForm={setBuyForm} purchasePlans={purchasePlans} savePurchasePlan={savePurchasePlan} deletePurchasePlan={deletePurchasePlan} transactions={transactions} goalForm={goalForm} setGoalForm={setGoalForm} saveGoal={saveGoal} editGoal={editGoal} deleteGoal={deleteGoal} editingGoalId={editingGoalId} cancelGoalEdit={() => { setEditingGoalId(""); setGoalForm({ description: "", amount: "" }); }} loading={loading} activeMode={activeMode} currentUserId={user?.id || user?._id} reserve={reserve} /></PlanningGuard>}
        {activeMenu === "Relatórios" && <Relatorios spaceId={activeSpaceId} transactions={transactions} selectedMonthKey={selectedMonthKey} activeMode={activeMode} summary={summary} reserve={reserve} />}
        {activeMenu === "Assistente" && platformFeatures.assistente === true && <Suspense fallback={<p role="status">Carregando assistente...</p>}><Assistant key={activeSpaceId} api={api} spaceId={activeSpaceId} /></Suspense>}
        {activeMenu === "Configurações" && <Config logoutEverywhere={logoutEverywhere} reserve={reserve} setReserve={setReserve} saveReserve={saveReserve} user={user} setUser={setUser} firstName={firstName} email={user.email} coupleSpace={coupleSpace} coupleReady={coupleReady} setActiveMenu={setActiveMenu} activeMode={activeMode} activeSpaceId={activeSpaceId} refreshSpaceData={() => loadSpaceData(activeSpaceId)} leaveCoupleSpace={leaveCoupleSpace} logout={logout} resetSpaceData={resetSpaceData} deleteUserAccount={deleteUserAccount} loading={loading} installPrompt={installPrompt} isInstalled={isInstalled} installApp={installApp} accounts={accounts} transactions={transactions} replayTour={() => { setTourReplay(true); }} assistantAccess={platformFeatures.acesso_do_assistente === true} />}
        {activeMenu === "Casal" && <Casal coupleSpace={coupleSpace} coupleReady={coupleReady} coupleInvite={coupleInvite} createCouple={createCouple} goToCouple={goToCouple} refreshCoupleStatus={refreshCoupleStatus} setMessage={setMessage} firstName={firstName} loading={loading} />}
        {(dueTransactions.length > 0 || justPaid.length > 0) && !transactionFormOpen && <Suspense fallback={null}><DueReminder transactions={dueTransactions} open={dueReminderOpen} setOpen={setDueReminderOpen} markPaid={(item) => setPayConfirm(item)} justPaid={justPaid} weekText={weekText} snooze={snoozeTransaction} loading={loading} currentUserId={user?.id || user?._id} activeMode={activeMode} /></Suspense>}
        {payConfirm && <ConfirmationModal confirmation={{ eyebrow: payConfirm.type === "receita" ? "Confirmar recebimento" : "Confirmar pagamento", title: `Marcar “${payConfirm.description}” como ${payConfirm.type === "receita" ? "recebido" : "pago"}?`, description: `${money(payConfirm.amount)} ${payConfirm.type === "receita" ? "entrarão" : "sairão"} do seu saldo agora.`, note: "Você pode corrigir depois editando o lançamento.", confirmLabel: payConfirm.type === "receita" ? "Marcar recebido" : "Marcar pago" }} loading={loading} close={() => setPayConfirm(null)} confirm={async () => { const item = payConfirm; setPayConfirm(null); await markTransactionPaid(item); }} />}
        {transactionToDelete && <ConfirmationModal confirmation={{ eyebrow: "Excluir lançamento", title: `Excluir “${transactionToDelete.description}”?`, description: `${transactionToDelete.type === "receita" ? "A receita de" : "O valor de"} ${money(transactionToDelete.amount)} será removido do seu histórico.`, note: transactionToDelete.seriesId && transactionToDelete.recurrence === "monthly" ? "Esta é uma conta fixa. Todas as repetições, inclusive as dos próximos meses, também serão excluídas." : transactionToDelete.seriesId && Number(transactionToDelete.installmentCount || 1) > 1 ? `Este lançamento faz parte de um parcelamento. Todas as ${transactionToDelete.installmentCount} parcelas serão excluídas.` : "Somente este lançamento será excluído. Essa ação ficará registrada no histórico de segurança.", confirmLabel: "Excluir lançamento" }} loading={loading} close={() => setTransactionToDelete(null)} confirm={confirmDeleteTransaction} />}
        {goalToDelete && <ConfirmationModal confirmation={{ eyebrow: "Dinheiro separado", title: `Excluir “${goalToDelete.description}”?`, description: `${money(goalToDelete.amount)} serão retirados desta meta e voltarão ao seu saldo disponível.`, note: "Os demais objetivos e lançamentos não serão alterados.", confirmLabel: "Excluir meta" }} loading={loading} close={() => setGoalToDelete(null)} confirm={confirmDeleteGoal} />}
        {undoEntry && <div className="undo-bar" role="status"><span>Lançamento criado: {undoEntry.label}</span><button type="button" onClick={undoLastEntry} disabled={loading}>Desfazer</button></div>}
        {message && <div className="floating-message" role="status" aria-live="polite">{message}</div>}
      </section>
      {(tourReplay || (user.tourSeen === false && !tourDone)) && <Suspense fallback={null}><Tour hasAccount={transactions.length > 0 || accounts.some((account) => account.userCreated || Number(account.balance) > 0)} onClose={() => closeTour()} onFinish={closeTour} /></Suspense>}
      <BottomBar activeMenu={activeMenu} go={setActiveMenu} features={platformFeatures} isAdmin={user.isAdmin} goAdmin={() => { window.history.pushState({}, "", "/admin"); bumpRoute(); }} openNew={() => { setActiveMenu("Lançamentos"); setTxForm(createTransactionForm()); setEditingTransactionId(""); setTransactionFormOpen(true); }} />
    </main>
  );
}

function LegalPage({ type }) {
  const privacy = type === "privacy";
  return (
    <main className="legal-page"><article className="legal-document">
      <a className="legal-back" href="/">← Voltar ao FinanFlow</a>
      <span className="eyebrow">FinanFlow · versão 12/12/2026</span>
      <h1>{privacy ? "Política de Privacidade" : "Termos de Uso"}</h1>
      <p className="legal-lead">{privacy ? "Esta política explica, em linguagem simples, como tratamos seus dados pessoais e financeiros conforme a LGPD." : "Estes termos definem as regras para usar o FinanFlow com segurança e transparência."}</p>
      {privacy ? <>
        <h2>1. Dados tratados</h2><p>Tratamos nome, e-mail, foto opcional, credenciais protegidas, lançamentos financeiros, contas, metas, preferências, registros de segurança e dados do espaço compartilhado que você decidir criar. Ao entrar com o Google, recebemos apenas nome, e-mail e foto de perfil; nunca recebemos sua senha do Google nem acesso a outros dados dele.</p>
        <h2>2. Para que usamos</h2><p>Os dados são usados para autenticar seu acesso, prestar as funções do aplicativo, sincronizar dispositivos, gerar relatórios, recuperar sua conta, prevenir fraude e atender solicitações.</p>
        <h2>3. Compartilhamento e operadores</h2><p>Usamos fornecedores de infraestrutura e comunicação, como Vercel (site), Render (servidor), MongoDB (banco de dados) e Resend (e-mails). Eles recebem somente o necessário para operar o serviço. O assistente financeiro está desligado; se for ativado, as perguntas e os resultados das consultas necessárias serão processados pela Anthropic, empresa que desenvolve o Claude, como prestadora do serviço de inteligência artificial, possivelmente em servidores fora do Brasil, somente com o seu consentimento específico, que você pode revogar a qualquer momento. No modo casal, os dados do espaço compartilhado ficam visíveis aos integrantes aceitos.</p>
        <h2>4. Armazenamento e segurança</h2><p>Aplicamos autenticação, senhas com hash, controle de acesso, limitação de tentativas e comunicação HTTPS. Nenhum sistema é infalível; por isso, não compartilhe sua senha e mantenha seu dispositivo protegido.</p>
        <h2>5. Seus direitos</h2><p>Você pode acessar e exportar dados, corrigir o perfil, sair do modo casal e excluir a conta nas Configurações. Também pode solicitar confirmação, revisão, portabilidade ou informação sobre o tratamento.</p>
        <h2>6. Retenção</h2><p>Conservamos dados enquanto a conta estiver ativa ou pelo período necessário ao serviço, à segurança e a obrigações legais. Ao excluir a conta, removemos os dados vinculados, salvo retenção legal indispensável.</p>
        <h2>7. Contato</h2><p>Para dúvidas ou solicitações de privacidade, use o canal de suporte divulgado pelo FinanFlow. Nunca envie sua senha ou dados bancários completos.</p>
      </> : <>
        <h2>1. O serviço</h2><p>O FinanFlow ajuda a registrar receitas, despesas, dívidas, metas, lembretes e informações compartilhadas. Ele é uma ferramenta de organização e não substitui orientação contábil, jurídica ou de investimentos.</p>
        <h2>2. Sua conta</h2><p>O FinanFlow é destinado apenas a maiores de 18 anos; ao criar uma conta, você declara ter 18 anos ou mais. Forneça informações corretas, proteja sua senha e avise sobre uso não autorizado. Você responde pelos lançamentos e pelas decisões tomadas com base neles.</p>
        <h2>3. Modo casal</h2><p>O compartilhamento só começa depois da aceitação do convite. Integrantes podem ver e alterar os dados do espaço comum. Dados individuais permanecem separados.</p>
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

function takeGoogleRemember() {
  try { const value = sessionStorage.getItem("finanflow_remember") === "1"; sessionStorage.removeItem("finanflow_remember"); return value; } catch { return false; }
}

const GOOGLE_SVG = <svg className="google-icon" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.35 12.23c0-.71-.06-1.22-.2-1.75H12v3.49h5.37c-.11.87-.72 2.18-2.08 3.06l-.02.12 3.02 2.29.21.02c1.93-1.74 3.05-4.31 3.05-7.23Z"/><path fill="#34A853" d="M12 21.5c2.63 0 4.84-.85 6.45-2.31l-3.07-2.43c-.82.56-1.92.95-3.38.95a5.86 5.86 0 0 1-5.54-3.97l-.12.01-3.14 2.38-.04.11A9.75 9.75 0 0 0 12 21.5Z"/><path fill="#FBBC05" d="M6.46 13.74A5.72 5.72 0 0 1 6.15 12c0-.61.11-1.2.3-1.74v-.13L3.27 7.71l-.11.05A9.5 9.5 0 0 0 2.5 12c0 1.52.37 2.96.66 4.24l3.3-2.5Z"/><path fill="#EA4335" d="M12 6.29c1.84 0 3.08.78 3.79 1.42l2.76-2.64C16.83 3.5 14.63 2.5 12 2.5a9.75 9.75 0 0 0-8.84 5.26l3.3 2.5A5.86 5.86 0 0 1 12 6.29Z"/></svg>;

function AuthScreen({ pendingInvite, authMode, setAuthMode, authForm, setAuthForm, handleAuth, loading, message, setMessage }) {
  const [view, setView] = useState("home");
  const [showPassword, setShowPassword] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState(authForm.email || "");
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [googleAvailable, setGoogleAvailable] = useState(null);
  let lastMethod = "";
  try { lastMethod = localStorage.getItem("finanflow_last_method") || ""; } catch { /* sem armazenamento */ }

  useEffect(() => { api("/api/auth/providers").then((data) => setGoogleAvailable(Boolean(data.google))).catch(() => setGoogleAvailable(false)); }, []);

  function go(next) {
    setShowPassword(false);
    setMessage("");
    setView(next);
    setAuthMode(next === "register" ? "register" : "login");
    if (next === "register") setAuthForm((form) => ({ ...form, acceptLegal: true }));
  }

  function continueWithGoogle() {
    if (!googleAvailable) { setMessage("O login com Google está sendo configurado. Use e-mail e senha por enquanto."); return; }
    const baseUrl = import.meta.env.DEV ? (API_URL || window.location.origin) : "https://finanflow-api.onrender.com";
    try { sessionStorage.removeItem("finanflow_remember"); } catch { /* sem armazenamento */ }
    // Com intent=register o servidor cria a conta na primeira vez e apenas entra nas seguintes.
    window.location.assign(baseUrl + "/api/auth/google?intent=register");
  }

  function forgotPassword() {
    setRecoveryEmail(authForm.email || "");
    setRecoveryMessage("");
    setShowRecovery(true);
  }

  async function requestPasswordReset(event) {
    event.preventDefault();
    setRecoveryLoading(true);
    setRecoveryMessage("");
    try {
      const data = await api("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email: recoveryEmail }) });
      setRecoveryMessage(data.message);
    } catch (error) {
      setRecoveryMessage(error.message);
    } finally {
      setRecoveryLoading(false);
    }
  }

  const passwordField = (isLogin) => (
    <div className="password-field">
      <label htmlFor="auth-password">Senha</label>
      <span className="password-input">
        <input id="auth-password" aria-label="Senha" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} placeholder={isLogin ? "Sua senha" : "Mínimo 12 caracteres"} type={showPassword ? "text" : "password"} autoComplete={isLogin ? "current-password" : "new-password"} required minLength={isLogin ? 1 : 12} maxLength={128} />
        <button className="password-toggle" type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} title={showPassword ? "Ocultar senha" : "Mostrar senha"}>
          {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>
      </span>
    </div>
  );

  return (
    <main className="login-shell">
      <section className="login-hero">
        <div className="login-logo">
          <svg viewBox="0 0 64 44" aria-hidden="true"><path d="M3 14c12 7 20 7 31 0S51 7 61 10" /><path d="M3 24c12 7 20 7 31 0s17-7 27-4" /><path d="M3 34c12 7 20 7 31 0s17-7 27-4" /></svg>
          <strong>FinanFlow</strong>
        </div>
        <ul>
          <li><Check size={18} aria-hidden="true" />Fale o gasto, ele entra sozinho</li>
          <li><Check size={18} aria-hidden="true" />Contas do casal no mesmo lugar</li>
          <li><Check size={18} aria-hidden="true" />Veja pra onde seu dinheiro vai</li>
        </ul>
      </section>
      <section className="login-sheet">
        {pendingInvite && <div className="invite-warning">Você recebeu um convite para o FinanFlow Casal. Entre ou crie sua conta para aceitar.</div>}
        {view !== "home" && <button type="button" className="login-back" onClick={() => go("home")}><ArrowLeft size={18} aria-hidden="true" />Voltar</button>}
        {view === "home" && <>
          <button type="button" className="login-primary" onClick={continueWithGoogle} disabled={loading || googleAvailable === null}>
            {GOOGLE_SVG}
            <span>{googleAvailable === null ? "Aguarde, conectando..." : "Continuar com Google"}</span>
            {lastMethod === "google" && <em className="login-last">Último usado</em>}
          </button>
          <button type="button" className="login-secondary" onClick={() => go("email")}>
            <Mail size={20} aria-hidden="true" />
            <span>Continuar com e-mail</span>
            {lastMethod === "email" && <em className="login-last">Último usado</em>}
          </button>
          <p className="login-first">Primeira vez aqui? <button type="button" className="login-link" onClick={() => go("register")}>Criar conta</button></p>
        </>}
        {view === "email" && <form className="form login-form" onSubmit={handleAuth}>
          <h2>Entrar com e-mail</h2>
          <label>E-mail<input value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} placeholder="seuemail@exemplo.com" type="email" autoComplete="email" required maxLength={254} /></label>
          {passwordField(true)}
          <label className="remember-me"><input type="checkbox" checked={authForm.remember === true} onChange={(event) => setAuthForm({ ...authForm, remember: event.target.checked })} /><span>Lembrar de mim neste dispositivo por 30 dias</span></label>
          <button className="auth-forgot" type="button" onClick={forgotPassword}>Esqueci minha senha</button>
          <button className="login-primary" disabled={loading}>{loading ? "Aguarde..." : "Entrar"}</button>
        </form>}
        {view === "register" && <form className="form login-form" onSubmit={handleAuth}>
          <h2>Criar conta</h2>
          <label>Nome<input value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} placeholder="Seu nome" autoComplete="name" required maxLength={80} /></label>
          <label>E-mail<input value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} placeholder="seuemail@exemplo.com" type="email" autoComplete="email" required maxLength={254} /></label>
          {passwordField(false)}
          <button className="login-primary" disabled={loading}>{loading ? "Aguarde..." : "Criar conta e entrar"}</button>
          <p className="login-first">Já tem conta? <button type="button" className="login-link" onClick={() => go("email")}>Entrar</button></p>
        </form>}
        {message && <div className="status-box" role="status" aria-live="polite">{message}</div>}
        <p className="login-legal">Ao continuar, você aceita os <a href="/termos" target="_blank" rel="noreferrer">Termos de Uso</a> e a <a href="/privacidade" target="_blank" rel="noreferrer">Política de Privacidade</a>.</p>
      </section>
      {showRecovery && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowRecovery(false); }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
            <button className="modal-close" type="button" onClick={() => setShowRecovery(false)} aria-label="Fechar recuperação" title="Fechar"><X size={20} aria-hidden="true" /></button>
            <span className="eyebrow">Segurança da conta</span>
            <h2 id="recovery-title">Recuperar senha</h2>
            <p>Informe seu e-mail. Se ele estiver cadastrado, enviaremos um link de confirmação válido por 30 minutos.</p><p className="auth-help">Não chegou? Confira a caixa de spam, aguarde alguns minutos e peça um novo link (cada pedido novo invalida o anterior). Se continuar sem receber, fale com o suporte pelo e-mail da conta.</p>
            <form className="form" onSubmit={requestPasswordReset}>
              <label>E-mail da conta<input type="email" value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} placeholder="seuemail@exemplo.com" required maxLength={254} autoComplete="email" /></label>
              <button disabled={recoveryLoading}>{recoveryLoading ? "Enviando..." : "Enviar link de recuperação"}</button>
            </form>
            {recoveryMessage && <div className="status-box" role="status" aria-live="polite">{recoveryMessage}</div>}
          </section>
        </div>
      )}
    </main>
  );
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

function PasswordInput({ id, label, value, onChange, visible, toggle, autoComplete }) {
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <span className="password-input">
        <input id={id} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} type={visible ? "text" : "password"} required minLength={autoComplete === "current-password" ? 1 : 12} maxLength={128} autoComplete={autoComplete} />
        <button className="password-toggle" type="button" onClick={toggle} aria-label={visible ? "Ocultar senha" : "Mostrar senha"} title={visible ? "Ocultar senha" : "Mostrar senha"}>{visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button>
      </span>
    </div>
  );
}

function Hero({ firstName, user, coupleSpace, summary, hasData, activeMenu, hideValues, toggleValuePrivacy }) {
  const isCouple = Boolean(coupleSpace);
  const hasNegativeFreeBalance = hasData && summary.free < 0;
  const coupleMembers = (coupleSpace?.members?.slice(0, 2) || []).map((member) => String(member.id) === String(user?.id || user?._id) ? { ...member, profilePhoto: user?.profilePhoto || member.profilePhoto } : member);
  const coupleName = coupleMembers.length
    ? coupleMembers.map((member) => member.firstName || String(member.name || "Pessoa").split(/\s+/)[0]).join(" e ")
    : String(coupleSpace?.name || "Casal").split("&").map((name) => name.trim().split(/\s+/)[0]).join(" e ");
  return (
    <section className={`hero ${activeMenu === "Configurações" ? "settings-hero" : ""}`}>
      <div className="hero-copy">
        {isCouple && coupleMembers.length ? <span className="couple-avatars" aria-label={`Participantes: ${coupleName}`}>{coupleMembers.map((member) => <Avatar key={member.id || member.name} name={member.firstName || member.name} photo={member.profilePhoto} size="large" />)}</span> : <Avatar name={firstName} photo={user?.profilePhoto} size="large" />}
        <div>
        <span className="eyebrow">{isCouple ? "Controle financeiro compartilhado" : "Controle financeiro individual"}</span>
        <h1>{isCouple ? coupleName : `Olá, ${firstName}!`}</h1>
        <p>
          {activeMenu === "Configurações"
            ? <><span>Gerencie suas configurações e mantenha tudo</span><span>sob controle com segurança e tranquilidade.</span></>
            : isCouple
            ? <><span>Você está no espaço do casal.</span><span>Organize as finanças compartilhadas com tranquilidade.</span></>
            : <><span>Você está no modo individual.</span><span>Gerencie suas finanças com foco e tranquilidade.</span></>}
        </p>
        </div>
      </div>
      <div className={`balance-focus ${hasNegativeFreeBalance ? "negative" : ""}`}>
        <div className="balance-label"><span>Saldo livre seguro</span></div>
        <div className="balance-value"><button type="button" className="privacy-toggle" onClick={toggleValuePrivacy} aria-label={hideValues ? "Mostrar valores" : "Ocultar valores"} title={hideValues ? "Mostrar valores" : "Ocultar valores"}>{hideValues ? <EyeOff size={17} /> : <Eye size={17} />}</button><strong>{hasData ? money(summary.free) : "Aguardando dados"}</strong></div>
        <small>{hasNegativeFreeBalance ? "Atenção: compromissos acima do saldo disponível." : "Protegido pela sua reserva financeira."}</small>
      </div>
    </section>
  );
}

function Inicio({ summary, hasData, setActiveMenu, reserve, transactions, selectedMonthKey, activeMode }) {
  const hasNegativeFreeBalance = hasData && summary.free < 0;
  return (
    <>
      <section className="stats-grid">
        <StatCard title="Saldo atual" value={hasData ? money(summary.balance) : "Aguardando dados"} text="Contas cadastradas no espaço atual" tone="cyan" />
        <StatCard title="Vale-refeição" value={hasData ? money(summary.mealBalance) : "Aguardando dados"} text="Uso exclusivo em alimentação" tone="green" />
        <StatCard title="Receitas previstas" value={hasData ? money(summary.income) : "Aguardando dados"} text="Entradas pendentes no mês" tone="green" />
        <StatCard title="Compromissos" value={hasData ? money(summary.commitments) : "Aguardando dados"} text="Despesas, dívidas e metas pendentes" tone="yellow" />
        <StatCard title="Total já pago" value={hasData ? money(summary.paidExpenses + summary.paidDebt) : "Aguardando dados"} text="Despesas e dívidas quitadas no mês" tone="spent" />
        <StatCard title="Livre seguro" value={hasData ? money(summary.free) : "Aguardando dados"} text={hasNegativeFreeBalance ? `Faltam ${money(Math.abs(summary.free))} após proteger ${money(reserve)}` : `Limite protegido: ${money(reserve)}`} tone={hasNegativeFreeBalance ? "red" : "blue"} />
      </section>

      {activeMode === "couple" && <CoupleContributions transactions={transactions} selectedMonthKey={selectedMonthKey} />}

      <section className="dashboard-grid">
        <MonthlyOverview transactions={transactions} selectedMonthKey={selectedMonthKey} />
        <RecentTransactions transactions={transactions} setActiveMenu={setActiveMenu} selectedMonthKey={selectedMonthKey} activeMode={activeMode} />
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

function QuickEntry({ transactions, onPick, onVoice }) {
  const favorites = useMemo(() => frequentTemplates(transactions), [transactions]);
  const last = useMemo(() => lastTransaction(transactions), [transactions]);
  if (!favorites.length && !last && !onVoice) return null;
  return (
    <section className="panel quick-entry" aria-label="Lançamento rápido">
      <div><span className="eyebrow">Lançamento rápido</span><p>Toque, digite só o valor e salve. Nada é salvo sem o seu toque em Salvar.</p></div>
      <div className="quick-chips">
        {favorites.map((template) => <button type="button" key={`${template.type}-${template.description}`} onClick={() => onPick(templateToForm(template, today))}>{template.description}</button>)}
        {last && <button type="button" className="quick-repeat" onClick={() => onPick(duplicateToForm(last, today))}>Repetir último: {last.description}</button>}
        {onVoice && <button type="button" className="quick-voice" onClick={onVoice}><Mic size={15} aria-hidden="true" /> Falar gasto</button>}
      </div>
    </section>
  );
}

function Lancamentos({ voiceOn = false, voiceDraft, dataReady = true, txForm, setTxForm, addTransaction, transactions, accounts, editingTransactionId, setEditingTransactionId, editTransaction, deleteTransaction, loading, formOpen, setFormOpen, selectedMonthKey, setSelectedMonthKey, activeMode, multiAccount = false, duplicateWarning = null, acknowledgeDuplicate = () => {} }) {
  const savedTransaction = useSaved("transaction");
  const [voiceNote, setVoiceNote] = useState("");
  const [entryMode, setEntryMode] = useState("choice");
  const [receiptPreview, setReceiptPreview] = useState("");
  const [receiptNotice, setReceiptNotice] = useState("");
  useEffect(()=>{ if(editingTransactionId) setEntryMode("manual"); },[editingTransactionId]);
  useEffect(() => { if (!formOpen) setVoiceNote(""); }, [formOpen]);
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
    window.setTimeout(() => document.querySelector(".transaction-form-panel input[inputmode='decimal']")?.focus(), 60);
  };
  const monthTransactions = transactions.filter((item) => String(item.date || "").slice(0, 7) === selectedMonthKey && item.type !== "meta");
  const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || ""));
  const pendingTransactions = monthTransactions.filter((item) => item.status !== "pago").sort(byDate);
  const completedTransactions = monthTransactions.filter((item) => item.status === "pago").sort((a, b) => byDate(b, a));
  const categories = Array.from(new Set([...(transactionCategories[txForm.type] || transactionCategories.despesa), ...transactions.filter((item) => item.type === txForm.type).map((item) => item.category).filter(Boolean)]));
  const seriesTotals = useMemo(()=>buildSeriesTotals(transactions),[transactions]);
  const isInstallment = txForm.recurrence !== "monthly" && Number(txForm.installmentCount || 1) > 1;

  return (
    <section className={`transactions-layout ${formOpen ? "with-form" : ""}`}>
      <div className="transactions-toolbar">
        <div className="transactions-period"><span className="eyebrow">Movimentações</span><DashboardSelect compact label="Mês do extrato" icon={CalendarDays} value={selectedMonthKey} onChange={setSelectedMonthKey} options={monthOptions().map((item) => ({ value: item.key, label: item.label }))} /></div>
        {!formOpen && <button type="button" onClick={() => { setTxForm(createTransactionForm()); setEditingTransactionId(""); setEntryMode("choice"); setFormOpen(true); }}>Novo lançamento</button>}
      </div>
      {!formOpen && <QuickEntry transactions={transactions} onVoice={voiceOn ? () => { setTxForm(createTransactionForm()); setEditingTransactionId(""); setEntryMode("voice"); setFormOpen(true); } : undefined} onPick={(form) => { setEditingTransactionId(""); setTxForm(form); setEntryMode("manual"); setFormOpen(true); window.setTimeout(() => document.querySelector(".transaction-form-panel input[inputmode='decimal']")?.focus(), 60); }} />}
      {formOpen && !editingTransactionId && entryMode === "choice" && <section className="panel launch-choice"><div className="panel-head"><div><span className="eyebrow">Lançar movimentação</span><h2>Como você quer registrar?</h2></div><button type="button" className="icon-close" aria-label="Fechar lançamento" onClick={resetForm}><X size={18}/></button></div><div className="launch-choice-grid"><button type="button" className="featured" onClick={()=>setEntryMode("photo")}><Camera size={27}/><span><strong>Enviar comprovante</strong><small>Tire uma foto ou escolha uma imagem ou PDF</small></span><b>›</b></button><button type="button" onClick={()=>setEntryMode("manual")}><FileText size={27}/><span><strong>Lançamento manual</strong><small>Preencha os dados manualmente</small></span><b>›</b></button>{voiceOn && <button type="button" onClick={()=>setEntryMode("voice")}><Mic size={27}/><span><strong>Falar gasto</strong><small>Diga o lançamento e confira antes de salvar</small></span><b>›</b></button>}</div></section>}
      {formOpen && !editingTransactionId && entryMode === "photo" && <ReceiptPhotoFlow onBack={()=>setEntryMode("choice")} onReady={(data, preview, notice="")=>{setReceiptPreview(preview);setReceiptNotice(notice);setTxForm({...createTransactionForm("despesa",data.date||today),type:data.type||"despesa",description:data.description||"",amount:data.amount?String(data.amount):"",date:data.date||today,time:data.time||"",category:data.category||"",paymentMethod:data.paymentMethod||"Não informado",notes:"",status:"pago",origin:"photo",ocrMerchant:data.description||"",ocrConfidence:data.confidence});setEntryMode("manual");}}/>}
      {formOpen && !editingTransactionId && entryMode === "voice" && <Suspense fallback={<p role="status">Carregando voz...</p>}><VoiceEntry categories={voiceCategories} defaultAccountId={lastTransaction(transactions)?.accountId || defaultAccountId(accounts)} today={today} onClose={resetForm} onReady={(form, note, draft) => { voiceDraft.current = draft; setVoiceNote(note); setEditingTransactionId(""); setTxForm(form); setEntryMode("manual"); }} /></Suspense>}
      {formOpen && entryMode === "manual" && <form className="panel transaction-form-panel" onSubmit={addTransaction}>
        {voiceNote && <p className="voice-from" role="note">{voiceNote}</p>}
        <div className="panel-head">
          <div>
            <span className="eyebrow">{editingTransactionId ? "Editar lançamento" : "Novo lançamento"}</span>
            <h2>{editingTransactionId ? "Salvar movimentação" : "Adicionar à conta principal"}</h2>
          </div>
          <button type="button" className="icon-close" aria-label="Fechar formulário" onClick={resetForm}><X size={18} /></button>
        </div>
        {receiptPreview&&<div className="receipt-detected"><img src={receiptPreview} alt="Miniatura do comprovante"/><span><strong>Dados identificados</strong><small>Confira e ajuste as informações antes de salvar.</small>{receiptNotice&&<em>{receiptNotice}</em>}</span></div>}
        <div className="field-grid">
          <label>Tipo<select value={txForm.type} onChange={(e) => setTxForm({ ...txForm, type: e.target.value, category: e.target.value === "receita" ? "Salário" : "" })}><option value="receita">Receita</option><option value="despesa">Despesa</option><option value="divida">Dívida</option></select></label>
          <label className={txForm.origin==="photo"&&txForm.ocrConfidence?.description==="low"?"ocr-low":""}>Descrição<input value={txForm.description} onChange={(e) => { const description = e.target.value; const hint = !editingTransactionId && !txForm.category && !txForm.accountId ? suggestFromHistory(transactions, description, txForm.type) : null; setTxForm({ ...txForm, description, ...(hint ? { category: hint.category || txForm.category, accountId: hint.accountId || txForm.accountId } : {}) }); }} placeholder="Ex: mercado, salário" required maxLength={160} />{txForm.origin==="photo"&&txForm.ocrConfidence?.description==="low"&&<small>Confira este dado</small>}</label>
          <label className={txForm.origin==="photo"&&txForm.ocrConfidence?.amount==="low"?"ocr-low":""}>{txForm.editScope ? "Valor por parcela pendente" : isInstallment ? "Valor de cada parcela" : "Valor"}<input type="number" value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} placeholder="0,00" required min="0.01" max={MAX_MONEY} step="0.01" inputMode="decimal" />{txForm.origin==="photo"&&txForm.ocrConfidence?.amount==="low"&&<small>Confira este dado</small>}</label>
          <label className={txForm.origin==="photo"&&txForm.ocrConfidence?.date==="low"?"ocr-low":""}>Data / vencimento<input type="date" value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} required />{txForm.origin==="photo"&&txForm.ocrConfidence?.date==="low"&&<small>Confira este dado</small>}</label>
          {["despesa", "divida"].includes(txForm.type) && txForm.status === "pendente" && <fieldset className="reminder-days"><legend>Avisar antes do vencimento</legend>{REMINDER_OPTIONS.map((option) => { const chosen = txForm.reminderDays ?? DEFAULT_REMINDER_DAYS; return <label key={option.days} className="reminder-check"><input type="checkbox" checked={chosen.includes(option.days)} onChange={(e) => setTxForm({ ...txForm, reminderDays: e.target.checked ? [...chosen, option.days] : chosen.filter((day) => day !== option.days) })} />{option.label}</label>; })}</fieldset>}
          <label>Hora<input type="time" value={txForm.time||""} onChange={(e) => setTxForm({ ...txForm, time: e.target.value })} /></label>
          <label className={txForm.origin==="photo"&&txForm.ocrConfidence?.category==="low"?"ocr-low":""}>Categoria<select value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} required><option value="" disabled>Selecione uma categoria</option>{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select>{txForm.origin==="photo"&&txForm.ocrConfidence?.category==="low"&&<small>Confira este dado</small>}</label>
          <label>Status<select value={txForm.status} onChange={(e) => setTxForm({ ...txForm, status: e.target.value })}><option value="pendente">Pendente</option><option value="pago">{txForm.type === "receita" ? "Recebido" : txForm.type === "meta" ? "Separado" : "Pago"}</option></select></label>
          <label>Forma de pagamento<select value={txForm.paymentMethod||"Não informado"} onChange={(e)=>setTxForm({...txForm,paymentMethod:e.target.value})}><option>Não informado</option><option>Pix</option><option>Cartão de débito</option><option>Cartão de crédito</option><option>Dinheiro</option><option>Boleto</option><option>Transferência bancária</option></select></label>
          <label className="field-wide">Observação (opcional)<input value={txForm.notes||""} onChange={(e)=>setTxForm({...txForm,notes:e.target.value})} maxLength={300} placeholder="Ex: compra do mês, medicamentos..." /></label>
          <label>{txForm.type === "receita" ? "Destino do valor" : "Pagar com"}<select value={txForm.fundingSource || "cash"} onChange={(e) => setTxForm({ ...txForm, fundingSource: e.target.value })}><option value="cash">Dinheiro da conta principal</option><option value="meal">Vale-refeição</option></select></label>
          <label>Frequência<select disabled={Boolean(txForm.editScope)} value={txForm.recurrence} onChange={(e) => setTxForm({ ...txForm, recurrence: e.target.value, installmentCount: e.target.value === "monthly" ? "1" : txForm.installmentCount })}><option value="none">Uma vez ou parcelado</option><option value="monthly">Conta fixa todo mês</option></select></label>
          {txForm.recurrence !== "monthly" && <label>Parcelamento<select disabled={Boolean(txForm.editScope)} value={txForm.installmentCount} onChange={(e) => setTxForm({ ...txForm, installmentCount: e.target.value })}>{Array.from({ length: 24 }, (_, index) => index + 1).map((count) => <option value={count} key={count}>{count === 1 ? "Somente uma vez" : `${count} parcelas`}</option>)}</select></label>}
          {txForm.editScope && <div className="installment-preview" role="note"><ReceiptText size={18}/><span><strong>Esta parcela e as pendentes seguintes</strong><small>Pagamentos concluídos e parcelas anteriores ficam iguais. A quantidade da série é mantida. O status escolhido vale apenas para esta parcela.</small></span></div>}
          {isInstallment && !txForm.editScope && <div className="installment-preview"><ReceiptText size={18} /><span><strong>{txForm.installmentCount}x de {money(Number(txForm.amount || 0))}</strong><small>Total: {money(Number(txForm.amount || 0) * Number(txForm.installmentCount || 1))}. Ao salvar, as parcelas serão atualizadas nos próximos meses.</small></span></div>}
          {multiAccount && txForm.fundingSource !== "meal" ? (
            <div className="account-select-note">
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
        </div>
        {duplicateWarning && <div className="duplicate-warning" role="alert"><strong>Parece duplicado</strong><span>Já existe “{duplicateWarning.description}” com o mesmo valor nesta data. Quer salvar outro igual?</span></div>}
        <div className="action-row">
          <button disabled={loading} className={savedTransaction ? "saved-pulse" : undefined} onClick={() => { if (duplicateWarning) acknowledgeDuplicate(); }}>{savedTransaction ? "✓ Salvo" : duplicateWarning ? "Salvar mesmo assim" : loading ? "Salvando..." : editingTransactionId ? "Salvar edição" : txForm.origin === "photo" ? "Confirmar lançamento" : "Salvar lançamento"}</button>
          {editingTransactionId && <button type="button" className="ghost-button" onClick={resetForm}>Cancelar edição</button>}
        </div>
      </form>}

      <section className="panel transaction-statement">
        <div className="panel-head">
          <div>
            <span className="eyebrow">Extrato do mês</span>
            <h2>{monthTransactions.length} {monthTransactions.length === 1 ? "lançamento" : "lançamentos"}</h2>
          </div>
        </div>
        <div className="transaction-list">
          {!dataReady && !transactions.length ? <div className="skeleton-list" aria-busy="true" aria-label="Carregando lançamentos">{[0, 1, 2, 3].map((item) => <div key={item} className="skeleton-row" aria-hidden="true" />)}</div> : monthTransactions.length ? <>
            {!!pendingTransactions.length && <div className="transaction-group-title"><span>Pendentes</span><small>Por data de vencimento</small></div>}
            {pendingTransactions.map((item) => (
            <article className={`transaction-row ${item.type} pending-item${item.optimistic ? " optimistic-item" : ""}`} key={item._id}>
              <div className="transaction-main">
                <strong>{item.description}</strong>
                {activeMode === "couple" && <span className="transaction-owner"><UserRound size={12} aria-hidden="true" />{item.responsibleName || "Casal"}</span>}
                <span>{item.category}{item.fundingSource === "meal" ? " · vale-refeição" : ""}{item.recurrence === "monthly" ? " · fixa mensal" : ""}{Number(item.installmentCount || 1) > 1 ? ` · parcela ${item.installmentNumber}/${item.installmentCount}` : ""}</span>
                <span className="transaction-date">Vence em {new Intl.DateTimeFormat("pt-BR").format(new Date(`${item.date}T12:00:00`))}</span>
              </div>
              <div className="transaction-value"><b className="transaction-status pending">Pendente</b><em>{item.type === "receita" ? "+" : "−"}{money(item.amount)}</em>{Number(item.installmentCount || 1) > 1 && <small>Total {money(seriesTotals.get(transactionSeriesKey(item)) ?? item.totalAmount)}</small>}</div>
              <div className="row-actions">
                <button type="button" className="ghost-button" disabled={loading} onClick={() => editTransaction(item)}>Editar</button>
                <button type="button" className="ghost-button" disabled={loading} onClick={() => duplicateTransaction(item)}>Duplicar</button>
                <button type="button" className="danger-button inline-danger" disabled={loading} onClick={() => deleteTransaction(item)}>Excluir</button>
              </div>
            </article>
            ))}
            {!!completedTransactions.length && <div className="transaction-group-title completed-title"><span>Pagos e recebidos</span><small>Concluídos</small></div>}
            {completedTransactions.map((item) => (
            <article className={`transaction-row ${item.type} completed-item${item.optimistic ? " optimistic-item" : ""}`} key={item._id}>
              <div className="transaction-main"><strong>{item.description}</strong>{activeMode === "couple" && <span className="transaction-owner"><UserRound size={12} aria-hidden="true" />{item.responsibleName || "Casal"}</span>}<span>{item.category}{item.fundingSource === "meal" ? " · vale-refeição" : ""}{item.recurrence === "monthly" ? " · fixa mensal" : ""}{Number(item.installmentCount || 1) > 1 ? ` · parcela ${item.installmentNumber}/${item.installmentCount}` : ""}</span><span className="transaction-date">{item.type === "receita" ? "Recebido" : "Pago"} em {new Intl.DateTimeFormat("pt-BR").format(new Date(`${item.date}T12:00:00`))}</span></div>
              <div className="transaction-value"><b className={`transaction-status completed ${item.type === "receita" ? "received" : "paid"}`}>{item.type === "receita" ? "Recebido" : "Pago"}</b><em>{item.type === "receita" ? "+" : "−"}{money(item.amount)}</em>{Number(item.installmentCount || 1) > 1 && <small>Total {money(seriesTotals.get(transactionSeriesKey(item)) ?? item.totalAmount)}</small>}</div>
              <div className="row-actions"><button type="button" className="ghost-button" disabled={loading} onClick={() => editTransaction(item)}>Editar</button><button type="button" className="ghost-button" disabled={loading} onClick={() => duplicateTransaction(item)}>Duplicar</button><button type="button" className="danger-button inline-danger" disabled={loading} onClick={() => deleteTransaction(item)}>Excluir</button></div>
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
      <section className="panel primary-account-card">
        <div className="panel-head">
          <div><span className="eyebrow">Conta automática</span><h2>{activeMode === "couple" ? "Conta conjunta" : "Conta principal"}</h2></div>
          <span className="automatic-badge"><span />Atualização automática</span>
        </div>
        <div className="primary-balance">
          <span>Saldo disponível agora</span>
          <strong>{money(summary.balance)}</strong>
          <small>Receitas recebidas entram; despesas, dívidas e valores separados saem automaticamente.</small>
        </div>
        {account && (
          <div className="initial-balance-form">
            <label>Saldo inicial<input type="number" value={account.balance} onChange={(event) => updateInitialBalance(event.target.value)} min={-MAX_MONEY} max={MAX_MONEY} step="0.01" inputMode="decimal" /></label>
            <button type="button" disabled={loading} className={savedBalance ? "saved-pulse" : undefined} onClick={() => updateAccount(account)}>{savedBalance ? "✓ Salvo" : loading ? "Salvando..." : "Salvar saldo inicial"}</button>
          </div>
        )}
      </section>
      <section className="panel account-flow-panel">
        <div className="panel-head"><div><span className="eyebrow">Movimentação da conta</span><h2>Como o saldo foi formado</h2></div></div>
        <div className="account-flow-list">
          <div><span>Saldo inicial</span><strong>{money(summary.baseBalance)}</strong></div>
          <div className="positive"><span>Receitas recebidas</span><strong>+ {money(summary.totalReceived)}</strong></div>
          <div className="negative"><span>Despesas pagas</span><strong>− {money(summary.totalPaidExpenses)}</strong></div>
          <div className="negative"><span>Dívidas pagas</span><strong>− {money(summary.totalPaidDebt)}</strong></div>
          <div className="reserved"><span>Separado para objetivos</span><strong>− {money(summary.savedGoals)}</strong></div>
          <div className="flow-total"><span>Saldo atual</span><strong>{money(summary.balance)}</strong></div>
        </div>
      </section>
    </section>
  );
}

function Planejamento({ openDebtPlan, api, spaceId, summary, hasData, buyForm, setBuyForm, purchasePlans, savePurchasePlan, deletePurchasePlan, transactions, goalForm, setGoalForm, saveGoal, editGoal, deleteGoal, editingGoalId, cancelGoalEdit, loading, activeMode, currentUserId, reserve }) {
  const goals = transactions.filter((item) => item.type === "meta" && item.status === "pago");
  return (
    <>
      <section id="metas-reservas" className="panel planning-wallet">
        <div className="panel-head">
          <div><span className="eyebrow">Dinheiro separado</span><h2>Metas, reservas e sonhos</h2><p>Valores separados deixam a conta principal, mas continuam sendo seus.</p></div>
        </div>
        <form className="goal-form" onSubmit={saveGoal}>
          <label>Nome da meta<input value={goalForm.description} onChange={(event) => setGoalForm({ ...goalForm, description: event.target.value })} placeholder="Ex: reserva, viagem, casa" maxLength={160} required /></label>
          <label>Valor a separar<input type="number" value={goalForm.amount} onChange={(event) => setGoalForm({ ...goalForm, amount: event.target.value })} placeholder="0,00" min="0.01" max={MAX_MONEY} step="0.01" required /></label>
          <button disabled={loading}>{loading ? "Salvando..." : editingGoalId ? "Salvar alteração" : "Separar dinheiro"}</button>
          {editingGoalId && <button type="button" className="ghost-button goal-cancel-edit" onClick={cancelGoalEdit}>Cancelar edição</button>}
        </form>
        <div className="planning-total"><span>Total separado</span><strong>{money(summary.savedGoals)}</strong></div>
        {goals.length ? <div className="goal-wallet-grid">{goals.map((goal) => {
          const isOwner = String(goal.createdBy || "") === String(currentUserId || "");
          const responsible = String(goal.responsibleName || "Responsável").trim().split(/\s+/)[0];
          return <article key={goal._id}><span className="goal-icon"><ShieldCheck size={19} aria-hidden="true" /></span><div><strong>{goal.description || "Objetivo"}</strong><small>{activeMode === "couple" ? `${responsible} · ` : ""}Objetivo protegido</small></div><em>{money(goal.amount)}</em>{isOwner && <span className="goal-actions"><button type="button" className="ghost-button" disabled={loading} onClick={() => editGoal(goal)}>Editar</button><button type="button" className="danger-button" disabled={loading} onClick={() => deleteGoal(goal)}>Excluir</button></span>}</article>;
        })}</div> : <div className="planning-empty"><ShieldCheck size={26} aria-hidden="true" /><span><strong>Nenhum valor separado ainda</strong><small>Crie uma reserva, um sonho ou outro objetivo.</small></span></div>}
      </section>
      <section className="grid-two">
        <div id="planejar-compra"><Decision buyForm={buyForm} setBuyForm={setBuyForm} ready={hasData} free={summary.free} transactions={transactions} plans={purchasePlans} savePlan={savePurchasePlan} deletePlan={deletePurchasePlan} loading={loading} activeMode={activeMode} currentUserId={currentUserId} reserve={reserve} /></div>
        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Resumo do mês</span>
              <h2>Para entender o que pode fazer</h2>
            </div>
          </div>
          <div className="summary-list">
            <DataRow label="Receitas pendentes" description="Ainda não recebidas" value={moneyOrWaiting(summary.income, hasData)} />
            <DataRow label="Receitas já recebidas" description="Entradas confirmadas" value={moneyOrWaiting(summary.received, hasData)} />
            <DataRow label="Despesas pendentes" description="Ainda não pagas" value={moneyOrWaiting(summary.expenses, hasData)} />
            <DataRow label="Despesas já pagas" description="Saídas confirmadas" value={moneyOrWaiting(summary.paidExpenses, hasData)} />
            <DataRow label="Dívidas pendentes" description="Ainda não quitadas" value={moneyOrWaiting(summary.debt, hasData)} />
            <DataRow label="Objetivos pendentes" description="Valores ainda planejados" value={moneyOrWaiting(summary.goals, hasData)} />
            <DataRow className="highlight-row" label="Saldo livre seguro" description="Após compromissos e reserva" value={moneyOrWaiting(summary.free, hasData)} />
          </div>
        </section>
      </section>
      <PlanningGuard resetKey={spaceId} title="Não foi possível mostrar o plano de dívidas"><DebtPlanPage api={api} spaceId={spaceId} currentUserId={currentUserId} embedded openMonthly={openDebtPlan} /></PlanningGuard>
    </>
  );
}

function Relatorios({ spaceId, transactions, selectedMonthKey, activeMode, summary, reserve }) {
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
  const realized = transactions.filter((item) => item.status === "pago" && item.type !== "meta" && !isMealTransaction(item) && inRange(item, startMonth, endMonth));
  const previous = transactions.filter((item) => item.status === "pago" && item.type !== "meta" && !isMealTransaction(item) && inRange(item, previousStart, startMonth - 1));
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
  const linePoints = evolution.map((item, index) => {
    const x = evolution.length === 1 ? 150 : 18 + (index * 264) / (evolution.length - 1);
    const y = 112 - (Math.max(0, item.net) / Math.max(1, ...evolution.map((row) => Math.max(0, row.net)))) * 88;
    return `${x},${y}`;
  }).join(" ");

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
        <article className={`report-kpi safe ${safeBalance < 0 ? "negative" : ""}`}><span>Saldo livre seguro</span><strong>{money(safeBalance)}</strong><small>Após compromissos e reserva de {money(reserve)}</small></article>
      </section>

      {activeMode === "couple" && <section className="panel report-people"><div className="report-section-head"><div><span className="eyebrow">Modo casal</span><h2>Movimentações por pessoa</h2></div><small>Somas combinadas no resumo acima</small></div>{people.length ? <div className="report-people-grid">{people.map((person) => <article key={person.name}><span className="contributor-avatar">{person.name.slice(0, 1).toUpperCase()}</span><strong>{person.name.split(/\s+/)[0]}</strong><dl><div><dt>Receitas</dt><dd>{money(person.income)}</dd></div><div><dt>Saídas</dt><dd>{money(person.outflow)}</dd></div><div><dt>Resultado líquido</dt><dd className={person.income - person.outflow < 0 ? "negative" : ""}>{money(person.income - person.outflow)}</dd></div><div><dt>Participação nas saídas</dt><dd>{totalOutflow ? `${((person.outflow / totalOutflow) * 100).toFixed(1).replace(".", ",")}%` : "0%"}</dd></div></dl></article>)}</div> : <Empty title="Ainda não há movimentações do casal" text="Os lançamentos de cada pessoa aparecerão separados aqui." />}</section>}

      <section className="reports-grid report-primary-charts">
        <article className="panel report-line-card"><div className="report-section-head"><div><span className="eyebrow">Evolução financeira</span><h2>Resultado ao longo do período</h2></div><small>Receitas menos saídas</small></div>{realized.length ? <svg className="report-line-chart" viewBox="0 0 300 140" role="img" aria-label="Gráfico de evolução do resultado"><path d="M18 112H282 M18 68H282 M18 24H282" className="report-chart-grid"/><polyline points={linePoints} className="report-chart-area"/><polyline points={linePoints} className="report-chart-line"/>{evolution.map((item,index)=>{const [x,y]=linePoints.split(" ")[index].split(",");return <g key={item.key}><circle cx={x} cy={y} r="3.5"/><text x={x} y="132" textAnchor="middle">{item.label.split(" ")[0]}</text></g>})}</svg> : <Empty title="Sem dados para este período" text="A evolução aparecerá conforme houver lançamentos." />}</article>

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

function Config({ assistantAccess = false, logoutEverywhere, reserve, setReserve, saveReserve, user, setUser, firstName, email, coupleSpace, coupleReady, setActiveMenu, activeMode, activeSpaceId, refreshSpaceData, leaveCoupleSpace, logout, resetSpaceData, deleteUserAccount, loading, installPrompt, isInstalled, installApp, accounts, transactions, replayTour }) {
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
            <div className={`email-verification ${user.emailVerified ? "is-verified" : ""}`}><strong>{user.emailVerified ? "E-mail confirmado" : "Confirme seu e-mail"}</strong><small>{user.emailVerified ? "Sua conta está protegida por um e-mail verificado." : "Enviaremos um link seguro para este endereço."}</small>{!user.emailVerified && <button type="button" className="settings-outline" disabled={verificationLoading} onClick={resendVerification}>{verificationLoading ? "Enviando..." : "Enviar link de confirmação"}</button>}{verificationMessage && <small className="settings-inline-message">{verificationMessage}</small>}</div>
            <p>Use uma foto sua para personalizar a conta. Nome e e-mail permanecem vinculados ao seu acesso.</p>
            <button type="button" className={savedProfile ? "saved-pulse" : undefined} onClick={saveProfile}>{savedProfile ? "✓ Salvo" : "Salvar perfil"}</button>
            {profileMessage && <small className="settings-inline-message">{profileMessage}</small>}
          </div>
        </div>
      </section>

      <PasswordSettings logout={logout} onLogoutAll={() => setConfirmation({ eyebrow: "Segurança da conta", title: "Sair de todos os dispositivos?", description: "Sua conta será desconectada em todos os aparelhos e navegadores, inclusive neste. Você terá de entrar de novo com e-mail e senha.", note: "Isso não apaga nenhum dado. Use se perdeu um aparelho ou entrou em um computador de outra pessoa.", confirmLabel: "Sair de todos", action: logoutEverywhere })} />

      {assistantAccess && <Suspense fallback={null}><AssistantAccess api={api} /></Suspense>}

      <section className="settings-card settings-protection">
        <SettingsTitle number="4" icon={ShieldCheck} title="Proteção financeira" />
        {activeMode === "couple" ? <>
          <h3>Proteção total do casal: {money(reserve)}</h3>
          <p>Este valor é a soma da proteção individual das duas pessoas. Para alterar a sua parte, volte ao Meu espaço e ajuste o limite individual.</p>
        </> : <>
          <h3>Limite mínimo protegido</h3>
          <p>Defina um valor mínimo que deve ficar livre para garantir sua segurança financeira.</p>
          <label>Valor mínimo que deve ficar livre<input type="number" min="0" step="0.01" value={reserve} onChange={(e) => setReserve(Number(e.target.value || 0))} /></label>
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

function SettingsTitle({ icon: Icon, title, danger = false }) {
  return <div className={`settings-title ${danger ? "danger" : ""}`}><span><Icon size={20} /></span><h2>{title}</h2></div>;
}

function ConfirmationModal({ confirmation, loading, close, confirm }) {
  // Ações destrutivas pedem para digitar uma palavra: confirmação em duas etapas (ler + digitar).
  const [typed, setTyped] = useState("");
  const required = confirmation.typeToConfirm || "";
  const locked = Boolean(required) && typed.trim().toUpperCase() !== required.toUpperCase();
  return (
    <div className="modal-backdrop confirmation-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) close(); }}>
      <section className="modal-card confirmation-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby="confirmation-description">
        <button className="modal-close" type="button" disabled={loading} onClick={close} aria-label="Fechar confirmação" title="Fechar"><X size={20} aria-hidden="true" /></button>
        <span className="confirmation-icon" aria-hidden="true"><ReceiptText size={25} /></span><span className="eyebrow">{confirmation.eyebrow}</span><h2 id="confirmation-title">{confirmation.title}</h2><p id="confirmation-description">{confirmation.description}</p>
        <div className="confirmation-note"><ShieldCheck size={18} aria-hidden="true" /><span>{confirmation.note}</span></div>
        {required && <label className="confirmation-type">Para continuar, digite <strong>{required}</strong><input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters" disabled={loading} /></label>}
        <div className="confirmation-actions"><button type="button" className="ghost-button" disabled={loading} onClick={close}>Cancelar</button><button type="button" className="confirmation-danger" disabled={loading || locked} onClick={confirm}>{loading ? "Aguarde..." : confirmation.confirmLabel}</button></div>
      </section>
    </div>
  );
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
    transactions.filter((item) => item.type !== "meta" && String(item.date || "").slice(0, 7) === selectedMonthKey).forEach((item) => {
      const day = Number(String(item.date || "").slice(8, 10));
      const amount = (item.type === "receita" ? 1 : -1) * Number(item.amount || 0);
      points.forEach((point) => { if (day <= point.day) point.value += amount; });
    });
  } else {
    const byMonth = new Map(points.map((item) => [item.key, item]));
    transactions.forEach((item) => {
      if (item.type === "meta") return;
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
  const areaPath = `${linePath} L 288 122 L 32 122 Z`;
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
            <defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#36b979" stopOpacity=".28" /><stop offset="1" stopColor="#36b979" stopOpacity="0" /></linearGradient></defs>
            {[24, 68, 112].map((y) => <line key={y} x1="28" y1={y} x2="290" y2={y} className="chart-grid-line" />)}
            <text x="2" y="28" className="chart-value-label">{compactMoney(max)}</text>
            <text x="2" y="72" className="chart-value-label">{compactMoney((max + min) / 2)}</text>
            <text x="2" y="116" className="chart-value-label">{compactMoney(min)}</text>
            <line x1="28" y1="122" x2="290" y2="122" className="chart-axis" />
            <path d={areaPath} fill="url(#chartFill)" />
            <path d={linePath} className="chart-line" />
            {chartPoints.map((point, index) => <circle key={points[index].key} cx={point.x} cy={point.y} r={index === chartPoints.length - 1 ? "4.6" : "3.4"} className={index === chartPoints.length - 1 ? "chart-point chart-point-current" : "chart-point"} />)}
            {points.map((item, index) => <text key={item.key} x={32 + index * (256 / Math.max(points.length - 1, 1))} y="139" textAnchor="middle" className="chart-month-label">{item.label}</text>)}
          </svg>
        </div>
      ) : <Empty title="A evolução aparecerá aqui" text="Cadastre lançamentos para construir seu histórico financeiro real." />}
    </section>
  );
}

function CoupleContributions({ transactions, selectedMonthKey }) {
  const contributors = Array.from(transactions
    .filter((item) => String(item.date || "").slice(0, 7) === selectedMonthKey && item.type !== "meta")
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
            <dl><div><dt>Entradas</dt><dd>+{money(person.income)}</dd></div><div><dt>Saídas</dt><dd>−{money(person.outflow)}</dd></div></dl>
          </article>
        ))}
      </div>
    </section>
  );
}

function RecentTransactions({ transactions, setActiveMenu, selectedMonthKey, activeMode }) {
  const recent = transactions
    .filter((item) => item.type !== "meta" && String(item.date || "").slice(0, 7) === selectedMonthKey)
    .sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")) || String(right.date || "").localeCompare(String(left.date || "")))
    .slice(0, 5);
  const icons = { receita: ArrowDownLeft, despesa: ArrowUpRight, divida: ReceiptText, meta: TrendingUp };
  const categoryIcons = { renda: Banknote, alimentação: ShoppingCart, alimentacao: ShoppingCart, transporte: Fuel, assinaturas: Music2, lazer: Music2, restaurante: Utensils };
  return (
    <section className={`panel recent-panel ${recent.length <= 1 ? "is-sparse" : ""}`}>
      <div className="panel-head dashboard-panel-head">
        <div><span className="eyebrow">Movimentações</span><h2>Lançamentos recentes</h2></div>
        {recent.length > 0 && <button type="button" className="text-action" onClick={() => setActiveMenu("Lançamentos")}>Ver todos</button>}
      </div>
      {recent.length ? (
        <div className="recent-list">
          {recent.map((item) => {
            const categoryKey = String(item.category || "").trim().toLocaleLowerCase("pt-BR");
            const Icon = categoryIcons[categoryKey] || icons[item.type] || CircleDollarSign;
            return (
              <article className={`recent-item ${item.type}`} key={item._id}>
                <span className="recent-icon"><Icon size={18} aria-hidden="true" /></span>
                <span className="recent-copy"><strong>{item.description}</strong><small>{activeMode === "couple" && <b>{item.responsibleName || "Casal"} · </b>}{item.category} · {item.status === "pago" ? item.type === "receita" ? "recebido" : item.type === "meta" ? "separado" : "pago" : "pendente"} · {new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(`${item.date}T12:00:00`)).replace(".", "")}</small></span>
                <strong className="recent-value">{item.type === "receita" ? "+" : "−"}{money(item.amount)}</strong>
              </article>
            );
          })}
          <div className="recent-summary"><span>{recent.length} {recent.length === 1 ? "movimentação" : "movimentações"} no período</span><strong>{money(recent.reduce((total, item) => total + (item.type === "receita" ? Number(item.amount || 0) : -Number(item.amount || 0)), 0))}</strong></div>
        </div>
      ) : <Empty title="Nenhum lançamento recente" text="Suas receitas e despesas mais recentes aparecerão nesta lista." />}
    </section>
  );
}

function PasswordSettings({ logout, onLogoutAll }) {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmation: "" });
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (form.newPassword !== form.confirmation) return setMessage("As senhas não coincidem.");
    setLoading(true);
    setMessage("");
    try {
      const data = await api("/api/me/password", { method: "PATCH", body: JSON.stringify({ currentPassword: form.currentPassword, newPassword: form.newPassword }) });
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
      <form className="password-settings-form" onSubmit={submit}>
        <PasswordInput id="current-password" label="Senha atual" value={form.currentPassword} onChange={(value) => setForm({ ...form, currentPassword: value })} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="current-password" />
        <PasswordInput id="new-password-settings" label="Nova senha" value={form.newPassword} onChange={(value) => setForm({ ...form, newPassword: value })} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="new-password" />
        <PasswordInput id="confirm-password-settings" label="Confirmar nova senha" value={form.confirmation} onChange={(value) => setForm({ ...form, confirmation: value })} visible={visible} toggle={() => setVisible((current) => !current)} autoComplete="new-password" />
        <button disabled={loading}>{loading ? "Alterando..." : "Alterar senha"}</button>
      </form>
      {message && <div className="status-box" role="status" aria-live="polite">{message}</div>}
      <div className="active-sessions"><span className="session-icon"><MonitorSmartphone size={23} /></span><div><strong>Sessões ativas</strong><small>Encerra todas as sessões abertas, em qualquer aparelho.</small></div><button type="button" className="settings-outline" onClick={onLogoutAll}><LogOut size={17} />Sair de todos os dispositivos</button></div>
    </section>
  );
}

function Casal({ coupleSpace, coupleReady, coupleInvite, createCouple, goToCouple, refreshCoupleStatus, setMessage, firstName, loading }) {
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

function InviteAccept({ invite, loading, message, acceptInvite }) {
  const unavailable = invite?.used || invite?.expired || Number(invite?.memberCount || 0) >= 2;
  return (
    <main className="finanflow-app invite-shell">
      <section className="main-content">
        <section className="panel invite-accept-card">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Convite recebido</span>
              <h2>Entrar no FinanFlow Casal</h2>
            </div>
          </div>
          <p>{invite ? `${invite.ownerName} convidou você para o espaço ${invite.spaceName}.` : "Carregando dados do convite..."}</p>
          {invite && unavailable && <div className="invite-warning">Este convite não está disponível. Ele pode ter expirado, já ter sido usado ou o casal já estar completo.</div>}
          {message && <div className="status-box" role="status" aria-live="polite">{message}</div>}
          <div className="invite-actions">
            <button type="button" disabled={!invite || unavailable || loading} onClick={acceptInvite}>{loading ? "Aceitando..." : "Aceitar convite"}</button>
            <button type="button" className="ghost-button" onClick={() => { window.history.replaceState({}, "", "/"); window.location.reload(); }}>Voltar ao FinanFlow</button>
          </div>
          <div className="invite-warning">Ao aceitar, será criado um espaço financeiro compartilhado. Seus dados individuais continuam separados.</div>
        </section>
      </section>
    </main>
  );
}

function StatCard({ title, value, text, tone }) {
  const icons = { cyan: balanceWalletIcon, green: incomeWalletIcon, yellow: commitmentsCalendarIcon, spent: commitmentsCalendarIcon, blue: safeShieldIcon, red: safeShieldIcon };
  return (
    <article className={`stat-card ${tone}`}>
      <span className="stat-icon"><img src={icons[tone] || balanceWalletIcon} alt="" aria-hidden="true" /></span>
      <div className="stat-card-copy">
        <span className="stat-card-label">{title}</span>
        <strong>{value}</strong>
        <p>{text}</p>
      </div>
    </article>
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

function Avatar({ name, photo = "", size = "small" }) {
  const initials = String(name || "F").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return (
    <span className={`user-avatar ${size}`} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials || "F"}
    </span>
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

function Empty({ title, text }) {
  return <div className="empty-state"><strong>{title}</strong><p>{text}</p></div>;
}

function Decision({ buyForm, setBuyForm, ready, free, transactions, plans, savePlan, deletePlan, loading, activeMode, currentUserId, reserve }) {
  const monthlyHistory = Array.from(transactions.reduce((map, item) => {
    if (item.type === "meta") return map;
    const month = String(item.date || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) return map;
    const row = map.get(month) || { income: 0, commitments: 0 };
    const amount = Number(item.amount || 0);
    if (item.type === "receita") row.income += amount;
    if (item.type === "despesa" || item.type === "divida") row.commitments += amount;
    map.set(month, row);
    return map;
  }, new Map()).entries()).filter(([month]) => month <= currentMonthKey).sort(([left], [right]) => right.localeCompare(left)).slice(0, 3);
  const availableHistory = monthlyHistory.map(([, row]) => Math.max(0, row.income - row.commitments - Number(reserve || 0)));
  const fallback = Math.max(0, Number(free || 0));
  const safeMinimum = availableHistory.length ? Math.min(...availableHistory) : fallback;
  const safeMaximum = availableHistory.length ? availableHistory.reduce((sum, value) => sum + value, 0) / availableHistory.length : fallback;
  const planCount = Math.max(1, plans.length);
  const minimumPerPlan = safeMinimum / planCount;
  const maximumPerPlan = safeMaximum / planCount;
  return (
    <section className="panel purchase-planner">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Decisão financeira</span>
          <h2>Planejar uma compra</h2>
          <p>Descubra quanto guardar por mês e quando poderá comprar.</p>
        </div>
      </div>
      <form className="buy-grid purchase-plan-form" onSubmit={savePlan}>
        <label>Compra<input value={buyForm.item} onChange={(e) => setBuyForm({ ...buyForm, item: e.target.value })} placeholder="Ex: geladeira" /></label>
        <label>Valor total<input type="number" value={buyForm.total} onChange={(e) => setBuyForm({ ...buyForm, total: e.target.value })} placeholder="0,00" min="0" max={MAX_MONEY} step="0.01" inputMode="decimal" /></label>
        <label>Quanto posso guardar por mês<input type="number" value={buyForm.monthlyLimit} onChange={(e) => setBuyForm({ ...buyForm, monthlyLimit: e.target.value })} placeholder="0,00" min="0.01" max={MAX_MONEY} step="0.01" inputMode="decimal" /></label>
        <button disabled={loading}>{loading ? "Salvando..." : "Adicionar ao planejamento"}</button>
      </form>
      <div className="purchase-capacity">
        {ready && monthlyHistory.length < 2 ? (
          <>
            <span><small>Estimativa por compra</small><strong>{money(maximumPerPlan)}</strong></span>
            <p role="note">Base insuficiente: com {monthlyHistory.length || 0} {monthlyHistory.length === 1 ? "mês" : "meses"} de histórico ainda não dá para separar um mínimo seguro de um máximo recomendado. Use este valor só como referência; com pelo menos 2 meses de lançamentos mostramos os dois limites.</p>
          </>
        ) : (
          <>
            <span><small>Mínimo seguro por compra</small><strong>{ready ? money(minimumPerPlan) : "Aguardando dados"}</strong></span>
            <span><small>Máximo recomendado</small><strong>{ready ? money(maximumPerPlan) : "Aguardando dados"}</strong></span>
            <p>Baseado em {monthlyHistory.length || 0} {monthlyHistory.length === 1 ? "mês" : "meses"} do seu histórico. Com mais objetivos, o valor disponível é dividido entre todos.</p>
          </>
        )}
      </div>
      {plans.length > 0 ? <div className="purchase-plan-list">{plans.map((plan) => {
        const fairShare = Math.max(0, maximumPerPlan);
        const monthly = Math.min(Number(plan.monthlyLimit || 0), fairShare || Number(plan.monthlyLimit || 0));
        const months = monthly > 0 ? Math.ceil(Number(plan.total || 0) / monthly) : null;
        const target = months ? new Date(new Date().getFullYear(), new Date().getMonth() + months, 1).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(" de ", "/") : "Sem previsão";
        const owner = String(plan.createdBy || "") === String(currentUserId || "");
        return <article className="purchase-plan-card" key={plan._id}>
          <span className="purchase-plan-icon"><ShoppingCart size={20} aria-hidden="true" /></span>
          <div className="purchase-plan-copy"><strong>{plan.item}</strong><small>{activeMode === "couple" ? `${String(plan.responsibleName || "Responsável").split(/\s+/)[0]} · ` : ""}Meta de {money(plan.total)}</small><div className="purchase-plan-progress"><i style={{ width: `${Math.min(100, (monthly / Number(plan.total || 1)) * 100)}%` }} /></div></div>
          <div className="purchase-plan-result"><strong>{months ? `${months} ${months === 1 ? "mês" : "meses"}` : "—"}</strong><small>{money(monthly)}/mês · previsão {target}</small></div>
          {owner && <button type="button" className="purchase-plan-delete" disabled={loading} onClick={() => deletePlan(plan)} aria-label={`Excluir planejamento ${plan.item}`}><Trash2 size={17} /></button>}
        </article>;
      })}</div> : <div className="decision-box ok">Adicione a primeira compra para ver o prazo estimado.</div>}
    </section>
  );
}
