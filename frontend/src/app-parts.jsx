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
import { API_URL, MAX_MONEY, countLabel, currentMonthKey, money, moneyOrWaiting, monthDate, monthLabel, api, today } from "./app-shared.js";
import { accountOptions, defaultAccountId } from "./account-balances.js";
import { flashSaved, useSaved } from "./saved-flash.js";
import { whoLabel } from "./who.js";
import { findSimilarTransaction, parseReceiptText, pdfFirstPageToImage, prepareReceiptImage } from "./receipt-ocr.js";
import balanceWalletIcon from "./assets/financial-icons/balance-wallet.webp";
import incomeWalletIcon from "./assets/financial-icons/income-wallet.webp";
import commitmentsCalendarIcon from "./assets/financial-icons/commitments-calendar.webp";
import safeShieldIcon from "./assets/financial-icons/safe-shield.webp";
export const LazyDebtPlanPage = lazy(() => import("./DebtPlan.jsx"));

export const LazyPlanningGuard = lazy(() => import("./DebtPlan.jsx").then(module => ({ default: module.PlanningGuard })));

export const LazyDebtPlanReport = lazy(() => import("./DebtPlan.jsx").then(module => ({ default: module.DebtPlanReport })));

export function DebtPlanPage(props) { return <Suspense fallback={<p role="status">Carregando planejamento...</p>}><LazyDebtPlanPage {...props} /></Suspense>; }

export function PlanningGuard(props) { return <Suspense fallback={<p role="status">Carregando planejamento...</p>}><LazyPlanningGuard {...props} /></Suspense>; }

export function DebtPlanReport(props) { return <Suspense fallback={<p role="status">Carregando relatório...</p>}><LazyDebtPlanReport {...props} /></Suspense>; }

export function Avatar({ name, photo = "", size = "small" }) {
  const initials = String(name || "F").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return (
    <span className={`user-avatar ${size}`} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials || "F"}
    </span>
  );
}

export function ConfirmationModal({ confirmation, loading, close, confirm }) {
  // Ações destrutivas pedem para digitar uma palavra: confirmação em duas etapas (ler + digitar).
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const done = useSaved("confirm");
  const required = confirmation.typeToConfirm || "";
  const locked = Boolean(required) && typed.trim().toUpperCase() !== required.toUpperCase() || (confirmation.askPassword && !password);
  return (
    <div className="modal-backdrop confirmation-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) close(); }}>
      <section className="modal-card confirmation-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby="confirmation-description">
        <button className="modal-close" type="button" disabled={loading} onClick={close} aria-label="Fechar confirmação" title="Fechar"><X size={20} aria-hidden="true" /></button>
        <span className="confirmation-icon" aria-hidden="true"><ReceiptText size={25} /></span><span className="eyebrow">{confirmation.eyebrow}</span><h2 id="confirmation-title">{confirmation.title}</h2><p id="confirmation-description">{confirmation.description}</p>
        <div className="confirmation-note"><ShieldCheck size={18} aria-hidden="true" /><span>{confirmation.note}</span></div>
        {required && <label className="confirmation-type">Para continuar, digite <strong>{required}</strong><input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters" disabled={loading} /></label>}
        {confirmation.askPassword && <PasswordInput id="confirm-password" label="Sua senha" value={password} onChange={setPassword} visible={visible} toggle={() => setVisible(!visible)} autoComplete="current-password" />}
        {confirmation.error && <p className="aj-status" role="alert">{confirmation.error}</p>}
        <div className="confirmation-actions"><button type="button" className="ghost-button" disabled={loading} onClick={close}>Cancelar</button><button type="button" className={`confirmation-danger${confirmation.ok ? " confirmation-ok" : ""}`} data-acao={done ? "done" : loading ? "working" : undefined} disabled={loading || done || locked} onClick={(event) => confirm(confirmation.askPassword ? password : event)}>{done ? "✓ Pronto" : loading ? "Aguarde..." : confirmation.confirmLabel}</button></div>
      </section>
    </div>
  );
}

export function DashboardSelect({ value, onChange, options, label, icon: Icon, compact = false }) {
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

export function Empty({ title, text }) {
  return <div className="empty-state"><strong>{title}</strong><p>{text}</p></div>;
}

export function PasswordInput({ id, label, value, onChange, visible, toggle, autoComplete }) {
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

// Quem lançou pelo assistente e quem editou por último (dono, parceiro ou assistente).
export function EditedBy({ item }) {
  const edited = item.editedBy;
  const byAssistant = item.origin === "assistente";
  if (!edited && !byAssistant) return null;
  const when = edited?.at ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" }).format(new Date(edited.at)) : "";
  return <small className={`transaction-edited${(edited?.kind || "assistente") === "assistente" ? " is-assistant" : ""}`}>{edited ? `Editado por ${whoLabel(edited)}${when ? ` em ${when}` : ""}` : "Lançado pelo assistente"}</small>;
}
