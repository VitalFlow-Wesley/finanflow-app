import { csvCell } from "./csv.js";
import "./admin.css";
import "./carregando.css";
import "./admin-2b.css";
import { testeValido, Foto, Selo, Linha, Bolinha, Numero, planoNome, funcaoNome, estadoCliente, acaoNome, STATUS_CHAMADO } from "./admin-pecas.jsx";
import LogoOficial from "./LogoOficial.jsx";
import { Carga } from "./Carga.jsx";
import { acao, pause } from "./saved-flash.js";
import BotaoAcao from "./BotaoAcao.jsx";
import { ConfirmationModal } from "./app-parts.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bell,
  CalendarDays,
  Check as CheckIcon,
  ChevronDown,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  HeartHandshake,
  Home,
  Info as InfoIcon,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  Megaphone,
  Menu,
  PackageCheck,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Ticket,
  ToggleRight,
  Trash2,
  UserRound,
  Users,
  WalletCards,
  X,
} from "lucide-react";

const NAV = [
  ["dashboard", "Painel", Home],
  ["clients", "Clientes", Users],
  ["subscriptions", "Assinaturas", WalletCards],
  ["reports", "Relatórios", FileText],
  ["trials", "Testes grátis", ClipboardCheck],
  ["plans", "Planos", PackageCheck],
  ["coupons", "Cupons", Ticket],
  ["analytics", "Uso do app", BarChart3],
  ["communication", "Comunicação", Megaphone],
  ["support", "Suporte", LifeBuoy],
  ["features", "Recursos", ToggleRight],
  ["audit", "Auditoria", ShieldCheck],
  ["status", "Status do sistema", Activity],
  ["settings", "Configurações", Settings],
];
const SUBTITULO = {
  dashboard: "Hoje no FinanFlow",
  clients: "Quem usa o app e como está o acesso",
  subscriptions: "Planos pagos, manuais e testes",
  reports: "Números do período, direto da base",
  trials: "Quem está testando e até quando",
  plans: "O que cada plano oferece",
  coupons: "Benefícios e usos dos cupons",
  analytics: "Como as pessoas usam o app",
  communication: "Avisos para os clientes",
  support: "Chamados dos clientes",
  features: "Libere ou oculte recursos",
  audit: "Tudo o que a equipe fez",
  status: "Saúde do sistema agora",
  settings: "Ajustes gerais do FinanFlow",
};
const MOBILE = [
  ["dashboard", "Painel", Home],
  ["clients", "Clientes", Users],
  ["subscriptions", "Assinaturas", WalletCards],
  ["reports", "Relatórios", BarChart3],
  ["more", "Mais", Menu],
];
const label = {
  active: "Ativo",
  trial: "Em teste",
  blocked: "Bloqueado",
  USER: "Usuário",
  ADMIN: "Administrador",
  SUPER_ADMIN: "Super administrador",
  NOT_STARTED: "Não iniciado",
  ACTIVE: "Ativo",
  EXPIRED: "Expirado",
  CONVERTED: "Convertido",
  CANCELLED: "Cancelado",
  MANUAL: "Manual",
  TRIAL: "Teste",
};
const couponBenefitLabel = {
  EXTRA_TRIAL_DAYS: "Dias extras de teste",
  PLUS_DAYS: "Plus por dias",
  PREMIUM_DAYS: "Premium por dias",
  PERCENT_DISCOUNT: "Desconto percentual",
  AMOUNT_DISCOUNT: "Desconto em valor",
};
const couponStatusLabel = {
  SCHEDULED: "Agendado",
  ACTIVE: "Ativo",
  EXHAUSTED: "Esgotado",
  EXPIRED: "Expirado",
  DISABLED: "Desativado",
};
const date = (v) => {
  if (!v) return "sem data";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 ? "sem data" : new Intl.DateTimeFormat("pt-BR").format(d);
};
const localDateTime = (value) =>
  value ? new Date(value).toISOString().slice(0, 16) : "";
const download = (name, data, type = "json") => {
  const content = type === "csv" ? toCsv(data) : JSON.stringify(data, null, 2);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([content], {
      type: type === "csv" ? "text/csv;charset=utf-8" : "application/json",
    }),
  );
  a.download = `${name}.${type}`;
  a.click();
  URL.revokeObjectURL(a.href);
};
const toCsv = (rows) => {
  if (!rows?.length) return "";
  const keys = Object.keys(rows[0]);
  return [
    keys.map(csvCell).join(","),
    ...rows.map((r) =>
      keys
        .map((k) => csvCell(r[k]))
        .join(","),
    ),
  ].join("\n");
};
const downloadExcel = async (rows) => {
  const ExcelJS = await import("exceljs");
  const Workbook = ExcelJS.Workbook || ExcelJS.default?.Workbook;
  const book = new Workbook();
  const sheet = book.addWorksheet("Clientes", { views: [{ state: "frozen", ySplit: 1 }] });
  const keys = rows?.length ? Object.keys(rows[0]) : ["Mensagem"];
  sheet.columns = keys.map((key, index) => ({ header: key, key, width: [28, 34, 16, 20, 14, 22, 22][index] || 20 }));
  if (rows?.length) rows.forEach((row) => sheet.addRow(row));
  else sheet.addRow({ Mensagem: "Nenhum dado no período selecionado." });
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF087552" } };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: keys.length } };
  const buffer = await book.xlsx.writeBuffer();
  const href = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "finanflow-relatorio-administrativo.xlsx";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
};
const downloadReportPdf = async (data, period) => {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF(),
    periodLabel =
      {
        1: "Hoje",
        7: "Últimos 7 dias",
        30: "Últimos 30 dias",
        month: "Este mês",
        previous: "Mês anterior",
      }[period] || "Período selecionado";
  pdf.setTextColor(7, 117, 82);
  pdf.setFontSize(20);
  pdf.text("FinanFlow - Relatório administrativo", 14, 18);
  pdf.setTextColor(45, 65, 58);
  pdf.setFontSize(10);
  pdf.text(
    `${periodLabel} · Gerado em ${new Date().toLocaleString("pt-BR")}`,
    14,
    26,
  );
  pdf.setFontSize(12);
  pdf.text(
    `Cadastros: ${data.stats.users}    Testes grátis: ${data.stats.trials}    Assinantes pagando: ${data.stats.subscriptionsActive}    Planos ativos (pagando + em teste): ${(data.stats.subscriptionsActive||0)+(data.stats.trials||0)}    Bloqueios: ${data.stats.blocked}`,
    14,
    38,
  );
  pdf.setFontSize(13);
  pdf.text("Clientes", 14, 51);
  pdf.setFontSize(9);
  let y = 59;
  for (const user of data.users) {
    if (y > 280) {
      pdf.addPage();
      y = 18;
    }
    pdf.setFont("helvetica", "bold");
    pdf.text(user.name || "Sem nome", 14, y);
    pdf.setFont("helvetica", "normal");
    pdf.text(
      `${user.email || "—"}  |  ${user.planCode || "—"}  |  ${label[user.accessStatus] || user.accessStatus || "—"}`,
      14,
      y + 5,
    );
    pdf.setDrawColor(225, 235, 231);
    pdf.line(14, y + 8, 196, y + 8);
    y += 14;
  }
  pdf.save("finanflow-relatorio-administrativo.pdf");
};

const levar = (seletor) => requestAnimationFrame(() => document.querySelector(seletor)?.scrollIntoView({ block: "center" }));
function Aviso({ aviso }) {
  return aviso?.texto ? <p role={aviso.erro ? "alert" : "status"} className={`admin-aviso ${aviso.erro ? "erro" : "ok"}`}>{aviso.texto}</p> : null;
}
// Formulário que salva: progresso e "✓ Pronto" no botão, resultado ou erro escrito ao lado e um envio por vez.
function useEnvio() {
  const [estado, setEstado] = useState(""), [aviso, setAviso] = useState(null);
  const ocupado = useRef(false);
  async function enviar(fazer) {
    if (ocupado.current) return;
    ocupado.current = true;
    setAviso(null);
    setEstado("fazendo");
    try {
      setAviso({ texto: await fazer() });
      setEstado("pronto");
      await pause();
    } catch (e) {
      setAviso({ erro: true, texto: e.message || "Não foi possível salvar. Tente novamente." });
    } finally {
      ocupado.current = false;
      setEstado("");
    }
  }
  return {
    enviar, aviso, setAviso,
    botao: { "data-acao": acao(estado === "pronto", estado === "fazendo"), disabled: estado !== "" },
    nome: (texto) => (estado === "pronto" ? "✓ Pronto" : estado === "fazendo" ? "Salvando..." : texto),
  };
}

export default function AdminApp({ api, user, onExit, onLogout }) {
  const initial = location.hash.replace("#", "") || "dashboard";
  const [tab, setTabState] = useState(
      NAV.some((x) => x[0] === initial) ? initial : "dashboard",
    ),
    [page, setPage] = useState(1),
    [search,setSearch]=useState(""),
    [data, setData] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [more, setMore] = useState(false),
    [profileOpen, setProfileOpen] = useState(false),
    [sairConfirm, setSairConfirm] = useState(false),
    refreshingRef = useRef(0);
  const setTab = (next) => {
    setTabState(next);
    setPage(1);
    location.hash = next;
    setMore(false);
  };
  async function refresh({ silent = false } = {}) {
    const requestId=++refreshingRef.current;
    if (!silent) setLoading(true);
    try {
      const next=await api(`/api/admin/bootstrap?page=${page}&section=${encodeURIComponent(tab)}&${tab==="clients"?search:""}`);
      if(requestId!==refreshingRef.current)return;
      // A mesma foto do perfil em todas as listas: se a linha do próprio administrador vier sem foto, usa a da conta dele.
      const meuId = String(next.me?.id ?? user?.id ?? user?._id ?? ""), minhaFoto = next.me?.profilePhoto || user?.profilePhoto || "";
      setData(minhaFoto && meuId ? { ...next, users: (next.users || []).map((u) => (String(u._id) === meuId && !u.profilePhoto ? { ...u, profilePhoto: minhaFoto } : u)) } : next);
      setError("");
    } catch (e) {
      if(requestId===refreshingRef.current)setError(e.message);
    } finally {
      if (!silent && requestId===refreshingRef.current) setLoading(false);
    }
  }
  // Mostra na hora o que o servidor acabou de gravar, sem esperar a lista inteira recarregar.
  const atualizaUsuario = ({ _id, accessStatus, accessOrigin, planCode, trialStatus, trialStartedAt, trialEndsAt }) =>
    setData((d) => ({ ...d, users: d.users.map((u) => (u._id === _id ? { ...u, accessStatus, accessOrigin, planCode, trialStatus, trialStartedAt, trialEndsAt } : u)) }));
  useEffect(() => {
    refresh();
    const update = () => refresh({ silent: true });
    const timer = window.setInterval(update, 30000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") update();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", update);
    };
  }, [page,search,tab]);
  useEffect(()=>{setPage(1);},[search]);
  if (error && !data)
    return (
      <main className="admin-denied">
        <LockKeyhole size={42} />
        <h1>Acesso administrativo negado</h1>
        <p>{error}</p>
        <button onClick={onExit}>Voltar ao FinanFlow</button>
      </main>
    );
  // O aviso fica no topo da página: fecha o menu, que o cobriria, e leva até lá.
  const erroAoSair = (texto) => { setProfileOpen(false); setError(texto); window.scrollTo({ top: 0 }); };
  const sair = async () => { const erro = await onLogout(); if (erro) throw Error(erro); };
  const pagination=data?.listPagination || data?.pagination;
  const title = NAV.find((x) => x[0] === tab)?.[1] || "Administração";
  return (
    <main className="admin-shell">
      {sairConfirm && <ConfirmationModal confirmation={{ eyebrow: "Sessão neste aparelho", title: "Sair da conta?", description: "Você será desconectado neste aparelho e terá de entrar de novo.", note: "Isso não apaga nenhum dado.", confirmLabel: "Sair" }} loading={false} close={() => setSairConfirm(false)} confirm={async () => { setSairConfirm(false); try { await sair(); } catch (e) { erroAoSair(e.message); } }} />}

      <header className="admin-mobile-header">
        <div className="admin-mobile-brand">
          <LogoOficial size={38} />
        </div>
        <button
          className="admin-mobile-profile"
          aria-label="Abrir menu do perfil"
          aria-expanded={profileOpen}
          onClick={() => setProfileOpen(!profileOpen)}
        >
          <AdminAvatar user={user} />
        </button>
        {profileOpen && (
          <section className="admin-mobile-profile-menu admin-profile-menu">
            <header>
              <AdminAvatar user={user} />
              <span>
                <strong>{user.name.split(" ")[0]}</strong>
                <small>Área administrativa</small>
              </span>
            </header>
            <em>Minha conta</em>
            <button className="admin-plain" onClick={onExit}>
              <Home size={18} />
              <span>
                <strong>Meu espaço</strong>
                <small>Voltar às minhas finanças</small>
              </span>
            </button>
            <button
              className="admin-plain"
              onClick={() => {
                setTab("settings");
                setProfileOpen(false);
              }}
            >
              <Settings size={18} />
              <span>
                <strong>Configurações</strong>
                <small>Ajustes da Administração</small>
              </span>
            </button>
            <div className="admin-profile-divider" />
            <button type="button"
              className="admin-plain admin-profile-logout"
              onClick={() => { setProfileOpen(false); setSairConfirm(true); }}
            >
              <LogOut size={18} />
              <span>
                <strong>Sair da conta</strong>
                <small>Encerrar esta sessão</small>
              </span>
            </button>
          </section>
        )}
      </header>
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <LogoOficial size={40} />
        </div>
        <nav>
          {NAV.map(
            ([key, name, Icon]) => (
              <button
                key={key}
                title={name}
                aria-label={name}
                data-group={
                  key === "analytics" || key === "features"
                    ? "start"
                    : undefined
                }
                className={`admin-plain ${tab === key ? "active" : ""}`}
                onClick={() => setTab(key)}
              >
                <Icon size={18} />
                <span>{name}</span>
              </button>
            ),
          )}
        </nav>
        <footer>
          {profileOpen && (
            <section className="admin-profile-menu">
              <header>
                <AdminAvatar user={user} />
                <span>
                  <strong>{user.name.split(" ")[0]}</strong>
                  <small>Área administrativa</small>
                </span>
              </header>
              <em>Minha conta</em>
              <button className="admin-plain" onClick={onExit}>
                <Home size={18} />
                <span>
                  <strong>Meu espaço</strong>
                  <small>Voltar às minhas finanças</small>
                </span>
              </button>
              <button
                className="admin-plain"
                onClick={() => {
                  setTab("settings");
                  setProfileOpen(false);
                }}
              >
                <Settings size={18} />
                <span>
                  <strong>Configurações</strong>
                  <small>Ajustes da Administração</small>
                </span>
              </button>
              <div className="admin-profile-divider" />
              <button type="button"
                className="admin-plain admin-profile-logout"
                onClick={() => { setProfileOpen(false); setSairConfirm(true); }}
              >
                <LogOut size={18} />
                <span>
                  <strong>Sair da conta</strong>
                  <small>Encerrar esta sessão</small>
                </span>
              </button>
            </section>
          )}
          <button
            className="admin-profile-trigger admin-plain"
            aria-label="Abrir menu do perfil"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen(!profileOpen)}
          >
            <AdminAvatar user={user} />
            <i>
              <strong>{user.name.split(" ")[0]}</strong>
            </i>
            <ChevronDown size={15} />
          </button>
        </footer>
      </aside>
      <section className="admin-workspace">
        <header className="admin-top">
          <div className="admin-top-texto">
            <h1>{tab === "dashboard" ? "Painel administrativo" : title}</h1>
            <p>{SUBTITULO[tab] || "Administração do FinanFlow"}</p>
          </div>
          <button
            className="admin-atualiza"
            onClick={refresh}
            disabled={loading}
            title="Atualizar dados"
          >
            <RefreshCw size={16} />
            <span>{loading ? "Atualizando..." : "Atualizar"}</span>
          </button>
        </header>
      {pagination?.pages > 1 && <section className="admin-card admin-pagination" aria-label="Paginação dos clientes">
        <button disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Página anterior</button>
        <span>Registros: página {page} de {pagination.pages}. {pagination.total} registros encontrados.</span>
        <button disabled={loading || page >= pagination.pages} onClick={() => setPage(page + 1)}>Próxima página</button>
      </section>}
        {error&&<p role="alert">{error}</p>}
        {!data && !error && <Carga tipo="admin" />}
        {data && (
          <AdminContent
            tab={tab}
            data={data}
            api={api}
            refresh={refresh}
            atualizaUsuario={atualizaUsuario}
            setTab={setTab}
            search={search} setSearch={setSearch}
          />
        )}
      </section>
      <nav className="admin-mobile-nav">
        {MOBILE.map(([key, name, Icon]) => (
          <button
            key={key}
            className={tab === key ? "active" : ""}
            onClick={() => (key === "more" ? setMore(!more) : setTab(key))}
          >
            <Icon />
            <span>{name}</span>
          </button>
        ))}
      </nav>
      {more && (
        <div className="admin-more-menu">
          {NAV.filter(
            (x) =>
              !["dashboard", "clients", "subscriptions", "reports"].includes(
                x[0],
              ),
          ).map(([key, name, Icon]) => (
            <button key={key} onClick={() => setTab(key)}>
              <Icon size={18} />
              {name}
            </button>
          ))}
          <button className="admin-return-mobile" onClick={onExit}>
            <ArrowLeft size={18} />
            Voltar ao FinanFlow
          </button>
        </div>
      )}
    </main>
  );
}

function AdminAvatar({ user, large = false }) {
  return <Foto user={user} grande={large} />;
}

function AdminContent({ tab, data, api, refresh, atualizaUsuario, setTab, search, setSearch }) {
  if (tab === "dashboard") return <Dashboard data={data} setTab={setTab} />;
  if (tab === "clients")
    return <Clients data={data} api={api} refresh={refresh} search={search} setSearch={setSearch} />;
  if (tab === "trials")
    return <Trials data={data} api={api} refresh={refresh} atualizaUsuario={atualizaUsuario} />;
  if (tab === "subscriptions")
    return <Subscriptions data={data} api={api} refresh={refresh} />;
  if (tab === "plans") return <Plans data={data} api={api} refresh={refresh} />;
  if (tab === "coupons")
    return <Coupons data={data} api={api} refresh={refresh} />;
  if (tab === "analytics") return <Analytics data={data} />;
  if (tab === "reports") return <Reports data={data} />;
  if (tab === "communication")
    return <Communication data={data} api={api} refresh={refresh} />;
  if (tab === "support")
    return <Support data={data} api={api} refresh={refresh} />;
  if (tab === "features")
    return <Features data={data} api={api} refresh={refresh} />;
  if (tab === "audit") return <Audit data={data} />;
  if (tab === "status") return <SystemStatus api={api} stats={data.stats} />;
  return <AdminSettings data={data} api={api} refresh={refresh} />;
}
const TOM = { blue: "azul", green: "verde", yellow: "amarelo", orange: "amarelo", red: "vermelho", purple: "azul" };
function Stat({ name, value, hint, tone = "blue" }) {
  return (
    <article className={`admin-stat ${TOM[tone] || "azul"}${String(value ?? "").length > 6 ? " longo" : ""}`} data-num={name}>
      <small>{name}</small>
      <strong>{value ?? 0}</strong>
      {hint && <em>{hint}</em>}
    </article>
  );
}
function Dashboard({ data, setTab }) {
  const s = data.stats;
  const pct = (n) => (s.users ? Math.round((n / s.users) * 100) : 0);
  const pagando = s.subscriptionsActive || 0;
  return (
    <div className="admin-stack">
      <div className="admin-stats dashboard-primary">
        <Stat name="USUÁRIOS" value={s.users} hint={`▲ ${s.new7} novos na semana`} tone="blue" />
        <Stat name="ATIVOS" value={s.active} hint={`${pct(s.active)}% do total`} tone="green" />
        <Stat name="EM TESTE" value={s.trials} hint={s.trialsToday ? `${s.trialsToday} vencem hoje` : "nenhum vence hoje"} tone="yellow" />
        <Stat name="PAGANDO" value={pagando} hint={pagando ? "planos pagos em vigor" : "sem integração ainda"} tone={pagando ? "green" : "red"} />
      </div>
      <Chart title="Crescimento de usuários" points={data.monthly} />
      <section className="admin-card">
        <div className="admin-section-head">
          <div>
            <h2>Últimos cadastros</h2>
            <p>Com foto aparece a foto; sem foto, as iniciais coloridas.</p>
          </div>
          <button onClick={() => setTab("clients")}>Ver todos</button>
        </div>
        <MiniUsers users={data.users.slice(0, 5)} />
      </section>
      <section className="admin-card">
        <h2>Resumo do FinanFlow</h2>
        <div className="admin-rows">
          <Numero nome="PLANOS ATIVOS" valor={pagando + (s.trials || 0)} dica="Pagando + em teste" />
          <Numero nome="LANÇAMENTOS" valor={s.transactions} dica="Receitas, despesas e dívidas" />
          <Numero nome="RECEITA DO MÊS" valor="Sem integração" dica="Pagamento ainda não integrado" />
          <Numero nome="ESPAÇOS INDIVIDUAIS" valor={s.individualSpaces} />
          <Numero nome="ESPAÇOS CASAL" valor={s.coupleSpaces} />
          <Numero nome="CONTAS" valor={s.accounts} />
          <Numero nome="METAS" valor={s.goals} />
          <Numero nome="CONVITES PENDENTES" valor={s.pendingInvites} />
        </div>
      </section>
      <section className="admin-dashboard-grid">
        <article className="admin-card">
          <div className="admin-section-head">
            <h2>Testes grátis</h2>
            <button onClick={() => setTab("trials")}>Gerenciar</button>
          </div>
          <Rows
            rows={[
              ["Em teste agora", s.trials],
              ["Vencem hoje", s.trialsToday],
              ["Vencem em 3 dias", s.trials3],
              ["Vencem em 7 dias", s.trials7],
              ["Expirados", s.trialsExpired],
            ]}
          />
        </article>
        <article className="admin-card">
          <h2>Assinaturas</h2>
          <Rows
            rows={[
              ["Pagando", pagando],
              ["Em teste", s.trials],
              ["Manuais", s.subscriptionsManual],
              ["Expiradas", s.subscriptionsExpired],
              ["Canceladas", s.subscriptionsCancelled],
            ]}
          />
        </article>
      </section>
      <section className="admin-card">
        <div className="admin-section-head">
          <h2>Últimas atividades</h2>
          <button onClick={() => setTab("audit")}>Ver todas</button>
        </div>
        <div className="ad-lista">
          {data.audits.slice(0, 5).map((a) => (
            <Linha
              key={a._id}
              lead={<Bolinha tom="azul"><ShieldCheck size={16} /></Bolinha>}
              titulo={acaoNome(a.action)}
              sub={`${a.adminName || "Sistema"}${a.targetName ? ` · ${a.targetName}` : ""} · ${date(a.createdAt)}`}
            />
          ))}
          {!data.audits.length && <p>Nenhuma atividade administrativa ainda.</p>}
        </div>
      </section>
    </div>
  );
}
function Rows({ rows }) {
  return (
    <div className="admin-rows">
      {rows.map(([a, b]) => (
        <div key={a}>
          <span>{a}</span>
          <strong>{b ?? 0}</strong>
        </div>
      ))}
    </div>
  );
}
function Chart({ title, points = [] }) {
  const source = new Map(points.map((p) => [p._id, p.users]));
  const now = new Date(),
    series = Array.from({ length: 6 }, (_, index) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1),
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return {
        _id: key,
        users: source.get(key) || 0,
        atual: index === 5,
        label: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
      };
    });
  const max = Math.max(1, ...series.map((p) => p.users));
  return (
    <article className="admin-card admin-chart">
      <header>
        <div>
          <h2>{title}</h2>
          <small>Novos usuários por mês · últimos 6 meses</small>
        </div>
      </header>
      <div className="admin-bar-chart" role="img" aria-label={`${title}: ${series.map((p) => `${p.label} ${p.users}`).join(", ")}`}>
        {series.map((p) => (
          <div key={p._id} className={`admin-bar-col${p.atual ? " atual" : ""}${p.users ? "" : " zero"}`} style={{ "--h": p.users ? Math.max(0.06, p.users / max) : 0 }}>
            <div className="admin-bar-plot">
              <b>{p.users}</b>
              <i />
            </div>
            <span>{p.label}</span>
          </div>
        ))}
      </div>
      <p className="admin-legenda"><i className="azul" /><span>Meses anteriores</span><i className="verde" /><span>Mês atual</span></p>
    </article>
  );
}
function MiniUsers({ users }) {
  return (
    <div className="ad-lista">
      {users.map((u) => {
        const [estado, tom] = estadoCliente(u);
        return (
          <Linha
            key={u._id}
            lead={<AdminAvatar user={u} />}
            titulo={u.name}
            sub={`${planoNome(u.planCode)} · ${estado.toLowerCase()}`}
            selo={estado.toLowerCase()}
            tom={tom}
          />
        );
      })}
      {!users.length && <p>Nenhum cadastro ainda.</p>}
    </div>
  );
}

function Clients({ data, api, refresh, search, setSearch }) {
  const [q, setQ] = useState(""),
    [status, setStatus] = useState("all"),
    [plan, setPlan] = useState("all"),
    [role, setRole] = useState("all"),
    [sort, setSort] = useState("recent"),
    [selected, setSelected] = useState(null),
    [notice,setNotice]=useState(null);
  useEffect(()=>{setSearch(new URLSearchParams({q,status,plan,role,sort}).toString());},[q,status,plan,role,sort]);
  const users=data.users;
  const s = data.stats;
  const pct = (n) => (s.users ? Math.round((n / s.users) * 100) : 0);
  async function block(u) {
    setNotice(null);
    const bloquear = u.accessStatus !== "blocked";
    await api(`/api/admin/users/${u._id}`, {
      method: "PATCH",
      body: JSON.stringify({
        action: u.accessStatus === "blocked" ? "unblock" : "block",
      }),
    });
    setNotice({ id: u._id, texto: bloquear ? "Acesso bloqueado." : "Acesso desbloqueado." });
    await refresh({ silent: true });
  }
  // O resultado aparece na linha da pessoa; se ela saiu da lista (filtro, exclusão), aparece no topo.
  const naLinha = notice && users.some((u) => u._id === notice.id);
  return (
    <div className="admin-stack clients-page">
      {!naLinha && <Aviso aviso={notice} />}
      <div className="admin-stats client-stats">
        <Stat name="TOTAL" value={s.users} hint={`▲ ${s.new7} novos na semana`} tone="blue" />
        <Stat name="ATIVOS" value={s.active} hint={`${pct(s.active)}% do total`} tone="green" />
        <Stat name="EM TESTE" value={s.trials} hint={s.trialsToday ? `${s.trialsToday} vencem hoje` : "nenhum vence hoje"} tone="yellow" />
        <Stat name="BLOQUEADOS" value={s.blocked} hint={`${pct(s.blocked)}% do total`} tone="red" />
      </div>
      <section className="admin-card client-directory">
        <Filters
          q={q}
          setQ={setQ}
          status={status}
          setStatus={setStatus}
          plan={plan}
          setPlan={setPlan}
          role={role}
          setRole={setRole}
          sort={sort}
          setSort={setSort}
          onErro={(texto) => setNotice({ erro: true, texto })}
          onExport={async () => { setNotice(null); const result = await api(`/api/admin/export/users?${search}`); download("finanflow-clientes", result.data, "csv"); setNotice({ texto: "Arquivo finanflow-clientes.csv baixado." }); }}
        />
        <div className="admin-client-list ad-lista">
          {users.map((u) => {
            const [estado, tom] = estadoCliente(u);
            return (
              <article key={u._id} className="ad-linha" onClick={() => setSelected(u)}>
                <span className="ad-linha-lead"><AdminAvatar user={u} /></span>
                <span className="ad-linha-texto">
                  <strong>{u.name}</strong>
                  <small>{u.email}</small>
                  <small>
                    {planoNome(u.planCode)} · {funcaoNome(u.role)}
                    {u.trialStatus === "ACTIVE" ? ` · teste até ${date(u.trialEndsAt)}` : ""}
                    {` · ${u.spaces || 0} ${u.spaces === 1 ? "espaço" : "espaços"} · último acesso ${date(u.lastLoginAt)}`}
                  </small>
                </span>
                <Selo tom={tom}>{estado}</Selo>
                <span className="client-row-actions">
                  <button
                    className="admin-plain ad-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(u);
                    }}
                  >
                    Ver cliente
                  </button>
                  <BotaoAcao
                    className={`admin-plain ad-link ${u.accessStatus === "blocked" ? "" : "perigo"}`}
                    disabled={u.canManage === false}
                    fazer={() => block(u)}
                    onErro={(texto) => setNotice({ id: u._id, erro: true, texto })}
                  >
                    {u.accessStatus === "blocked" ? "Desbloquear" : "Bloquear"}
                  </BotaoAcao>
                </span>
                {notice?.id === u._id && <Aviso aviso={notice} />}
              </article>
            );
          })}
          {!users.length && <p>Nenhum cliente encontrado.</p>}
        </div>
        <footer className="client-list-footer">
          Mostrando {users.length} de {data.pagination?.total ?? data.users.length} clientes encontrados
        </footer>
      </section>
      {selected && (
        <ClientModal
          user={selected}
          close={() => setSelected(null)}
          api={api}
          refresh={() => refresh({ silent: true })}
          onExcluido={() => setNotice({ texto: `Conta de ${selected.name} excluída.` })}
        />
      )}
    </div>
  );
}
function Filters({
  q,
  setQ,
  status,
  setStatus,
  plan,
  setPlan,
  role,
  setRole,
  sort,
  setSort,
  onExport,
  onErro,
}) {
  return (
    <div className="admin-filters client-filters">
      <label className="client-search">
        <Search size={17} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar nome ou e-mail"
        />
      </label>
      <FilterSelect
        className="status-filter"
        label="Status"
        value={status}
        change={setStatus}
        options={[
          ["all", "Todos"],
          ["active", "Ativos"],
          ["blocked", "Bloqueados"],
          ["trial", "Em teste"],
        ]}
      />
      <FilterSelect
        className="plan-filter"
        label="Plano"
        value={plan}
        change={setPlan}
        options={[
          ["all", "Todos"],
          ["FREE", "Gratuito"],
          ["PLUS", "Plus"],
          ["PREMIUM", "Premium"],
        ]}
      />
      <FilterSelect
        className="role-filter"
        label="Tipo de acesso"
        value={role}
        change={setRole}
        options={[
          ["all", "Todos"],
          ["USER", "Usuários"],
          ["ADMIN", "Administradores"],
          ["SUPER_ADMIN", "Super administradores"],
        ]}
      />
      <FilterSelect
        className="sort-filter"
        label="Ordenar"
        value={sort}
        change={setSort}
        options={[
          ["recent", "Mais recentes"],
          ["old", "Mais antigos"],
          ["access", "Último acesso"],
          ["name", "Nome"],
        ]}
      />
      <BotaoAcao
        className="admin-plain export-clients"
        fazendo="Exportando..."
        fazer={onExport}
        onErro={onErro}
        title="Exportar clientes em CSV"
      >
        <Download size={15} />
        <span>Exportar</span>
      </BotaoAcao>
    </div>
  );
}
function FilterSelect({ label, value, change, options, className = "" }) {
  const [open, setOpen] = useState(false),
    current = options.find(([key]) => key === value)?.[1];
  return (
    <div className={`filter-select ${className}`}>
      <button
        type="button"
        className="admin-plain"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>
          <small>{label}</small>
          <strong>{current}</strong>
        </span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="filter-options">
          {options.map(([key, name]) => (
            <button
              type="button"
              className={`admin-plain ${key === value ? "selected" : ""}`}
              key={key}
              onClick={() => {
                change(key);
                setOpen(false);
              }}
            >
              <span>{name}</span>
              {key === value && <CheckIcon size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
function ClientModal({ user, close, api, refresh, onExcluido }) {
  const [full, setFull] = useState(null),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [confirm, setConfirm] = useState(false),
    [error,setError]=useState(""),[message,setMessage]=useState("");
  const dialogRef=useRef(null);
  useEffect(()=>{const previous=document.activeElement;dialogRef.current?.focus();const onKey=(e)=>{if(e.key==="Escape"&&!busy)close();if(e.key==="Tab"){const nodes=[...dialogRef.current.querySelectorAll("button:not(:disabled),input,select,textarea,[tabindex='0']")];if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};document.addEventListener("keydown",onKey);return()=>{document.removeEventListener("keydown",onKey);previous?.focus();};},[busy]);
  useEffect(() => {
    api(`/api/admin/users/${user._id}`).then(setFull).catch(e=>setError(e.message));
  }, [user._id]);
  async function action(payload) {
    setBusy(true);setError("");setMessage("");
    try {
      await api(`/api/admin/users/${user._id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setFull(await api(`/api/admin/users/${user._id}`));setMessage("Acesso atualizado com sucesso.");
      await refresh();
    } catch(e){setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function addNote() {
    if(!note.trim()||busy)return;setBusy(true);setError("");
    try{await api(`/api/admin/users/${user._id}/notes`,{method:"POST",body:JSON.stringify({text:note})});setNote("");setFull(await api(`/api/admin/users/${user._id}`));setMessage("Nota adicionada.");}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function remove() {
    setError(""); setMessage("");
    await api(`/api/admin/users/${user._id}`, { method: "DELETE" });
    window.setTimeout(() => { close(); onExcluido(); refresh(); }, 900);
  }
  const atual = full?.user || user;
  const [estado, tom] = estadoCliente(atual);
  const cortesia = (full?.user?.accessOrigin || user.accessOrigin) === "COURTESY";
  return (
    <div className="admin-modal-bg">
      <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="client-detail-title" aria-busy={busy} className="admin-modal client-detail">
        <button className="close" aria-label="Fechar detalhes do cliente" disabled={busy} onClick={close}>
          <X />
        </button>
        <header className="detalhe-topo">
          <AdminAvatar user={atual} large />
          <div>
            <h2 id="client-detail-title">{user.name}</h2>
            <p>{user.email}</p>
            <Selo tom={tom}>{estado}</Selo>
          </div>
        </header>
        {error&&<p role="alert" className="admin-aviso erro">{error}</p>}{message&&<p role="status" className="admin-aviso">{message}</p>}
        {full ? (
          <>
            <Secao titulo="Perfil">
              <Item nome="Cadastro" valor={date(user.createdAt)} />
              <Item nome="Último acesso" valor={date(user.lastLoginAt)} />
              <Item nome="Função" valor={funcaoNome(full.user.role || user.role).toLowerCase()} />
              <Item nome="Código do cliente" valor={user._id} pequeno />
            </Secao>
            <Secao titulo="Uso do app">
              <Item nome="Espaços" valor={full.user.spaces} />
              <Item nome="Lançamentos" valor={full.user.transactions} />
              <Item nome="Metas" valor={full.user.goals} />
              <Item nome="Convites pendentes" valor={full.user.pendingInvites} />
            </Secao>
            <Secao titulo="Plano e teste">
              <Item nome="Plano" valor={planoNome(full.user.planCode)} />
              <Item nome="Situação" valor={cortesia ? "Cortesia sem vencimento" : label[(full.user || user).trialStatus]} />
              <Item nome="Fim" valor={cortesia ? "Sem vencimento" : date(full.user.trialEndsAt)} />
            </Secao>
            <Secao titulo="Acesso">
              <fieldset className="action-grid" disabled={busy || user.canManage === false}>
                <button
                  onClick={() =>
                    action({
                      action:
                        (full?.user || user).accessStatus === "blocked" ? "unblock" : "block",
                    })
                  }
                >
                  {(full?.user || user).accessStatus === "blocked" ? "Desbloquear" : "Bloquear"}
                </button>
                <button onClick={() => action({ action: "sessions" })}>
                  Encerrar sessões
                </button>
                <BotaoAcao
                  fazendo="Enviando..."
                  fazer={async () => { setError(""); setMessage(""); await api(`/api/admin/users/${user._id}/recovery`, { method: "POST" }); setMessage("Recuperação enviada."); }}
                  onErro={setError}
                >
                  Enviar recuperação
                </BotaoAcao>
              </fieldset>
              <label className="detalhe-campo">
                <span>Função do cliente</span>
                <select
                  disabled={busy || user.canManage === false}
                  onChange={(e) =>
                    action({ action: "role", role: e.target.value })
                  }
                  value={full.user.role || user.role}
                >
                  <option value="USER">Usuário</option>
                  <option value="ADMIN">Administrador</option>
                  <option value="SUPER_ADMIN">Super administrador</option>
                </select>
              </label>
            </Secao>
            <Secao titulo="Teste grátis">
              <fieldset className="action-grid" disabled={busy || user.canManage === false}>
                {[3, 7, 15, 30].map((d) => (
                  <button
                    key={d}
                    onClick={() => action({ action: "trial", days: d })}
                  >
                    +{d} dias
                  </button>
                ))}
                <button
                  className="danger"
                  onClick={() => action({ action: "end_trial" })}
                >
                  Encerrar teste
                </button>
              </fieldset>
              <label className="detalhe-campo">
                <span>Ou escolha a data final do teste</span>
                <input
                  type="date"
                  disabled={busy || user.canManage === false}
                  onChange={(e) =>
                    e.target.value &&
                    action({ action: "trial", endsAt: e.target.value })
                  }
                />
              </label>
            </Secao>
            <Secao titulo="Plano de cortesia — sem vencimento" texto="Libera os recursos do plano sem cobrança. O usuário continua sem permissões administrativas.">
              <fieldset className="action-grid" disabled={busy || user.canManage === false}>
                {["FREE", "PLUS", "PREMIUM"].map((p) => (
                  <button
                    key={p}
                    onClick={() => action({ action: "plan", planCode: p })}
                  >
                    {planoNome(p)}
                  </button>
                ))}
              </fieldset>
            </Secao>
            <Secao titulo="Notas internas">
              <div className="note-form">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Nota privada para administradores"
                />
                <button disabled={busy || !note.trim()} onClick={addNote}>Adicionar nota</button>
              </div>
              <div className="notes">
                {full.notes.map((n) => (
                  <p key={n._id}>
                    {n.text}
                    <small>
                      {n.authorName} · {date(n.createdAt)}
                    </small>
                  </p>
                ))}
              </div>
            </Secao>
            <Secao titulo="Conta">
              <button
                className="danger account-delete" disabled={busy || user.canManage === false}
                onClick={() => { setError(""); setConfirm(true); }}
              >
                Excluir conta e dados vinculados
              </button>
            </Secao>
          </>
        ) : (
          <p>Carregando dados agregados...</p>
        )}
        {confirm && (
          <div className="admin-confirm">
            <div>
              <h3>Excluir definitivamente?</h3>
              <p>
                A conta de {user.name} e seus dados vinculados serão removidos.
                Esta ação não pode ser desfeita.
              </p>
              {error && <p role="alert" className="admin-aviso erro">{error}</p>}
              <span>
                <button onClick={() => setConfirm(false)}>Cancelar</button>
                <BotaoAcao className="danger" fazendo="Excluindo..." fazer={remove} onErro={setError}>
                  Excluir conta
                </BotaoAcao>
              </span>
            </div>
          </div>
        )}
        {busy && <div className="busy">Aplicando alteração...</div>}
      </section>
    </div>
  );
}
function Secao({ titulo, texto, children }) {
  return (
    <section className="detalhe-secao">
      <h3>{titulo}</h3>
      {texto && <p>{texto}</p>}
      {children}
    </section>
  );
}
function Item({ nome, valor, pequeno = false }) {
  return (
    <p className={`detalhe-item${pequeno ? " pequeno" : ""}`}>
      <span>{nome}</span>
      <strong>{valor ?? 0}</strong>
    </p>
  );
}

const emTeste = (u) => u.accessStatus === "trial" && ["ACTIVE", "EXPIRED"].includes(u.trialStatus);
function Trials({ data, api, refresh, atualizaUsuario }) {
  // Quem foi encerrado nesta visita continua na lista, com a confirmação; sem isso a linha sumia sem dizer nada.
  const [encerrados, setEncerrados] = useState([]);
  const list = data.users.filter((u) => emTeste(u) || encerrados.includes(u._id));
  async function salvar(u, days) {
    try {
      const { user } = await api(`/api/admin/users/${u._id}`, {
        method: "PATCH",
        body: JSON.stringify(days ? { action: "trial", days } : { action: "end_trial" }),
      });
      if (!days) setEncerrados((ids) => [...ids, u._id]);
      atualizaUsuario(user);
      return days ? `Teste estendido até ${date(user.trialEndsAt)}` : "Teste encerrado";
    } finally {
      // Também depois de erro: se a resposta se perdeu, a data mostrada volta a ser a do servidor.
      refresh({ silent: true });
    }
  }
  return (
    <div className="admin-stack">
      <div className="admin-stats compact">
        <Stat name="EM TESTE AGORA" value={data.stats.trials} hint="testando o Premium" tone="blue" />
        <Stat name="VENCEM HOJE" value={data.stats.trialsToday} hint="pedem atenção" tone="yellow" />
        <Stat name="VENCEM EM 3 DIAS" value={data.stats.trials3} hint="chegando ao fim" tone="yellow" />
        <Stat name="EXPIRADOS" value={data.stats.trialsExpired} hint="teste já acabou" tone="red" />
      </div>
      <section className="admin-card">
        <h2>Usuários em teste grátis</h2>
        <p className="admin-nota">Vencem em 7 dias: {data.stats.trials7}</p>
        <div className="ad-lista trials">
          {list.map((u) => <TrialRow key={u._id} u={u} salvar={salvar} />)}
          {!list.length && <p>Ninguém está em teste grátis agora.</p>}
        </div>
      </section>
    </div>
  );
}
function TrialRow({ u, salvar }) {
  const [salvando, setSalvando] = useState(null), [pronto, setPronto] = useState(null), [aviso, setAviso] = useState(null);
  const ocupado = useRef(false);
  const ativo = emTeste(u);
  async function tocar(days) {
    if (ocupado.current) return;
    ocupado.current = true;
    setAviso(null);
    setSalvando(days);
    try {
      const texto = await salvar(u, days);
      setAviso({ texto });
      setPronto(days);
      setSalvando(null);
      await pause();
    } catch (e) {
      setAviso({ erro: true, texto: e.message || "Não foi possível salvar. Tente novamente." });
    } finally {
      setSalvando(null);
      setPronto(null);
      ocupado.current = false;
    }
  }
  const botao = (days, nome) => (
    <button type="button" key={days} className={days ? undefined : "danger"} data-acao={acao(pronto === days, salvando === days)} disabled={salvando !== null || pronto !== null} onClick={() => tocar(days)}>
      {pronto === days ? "✓ Pronto" : salvando === days ? "Salvando..." : nome}
    </button>
  );
  return (
    <article className="ad-linha ad-linha-acoes">
      <span className="ad-linha-lead"><AdminAvatar user={u} /></span>
      <span className="ad-linha-texto">
        <strong>{u.name}</strong>
        <small>{u.email}</small>
        <small>{planoNome(u.planCode)}{ativo && date(u.trialStartedAt) !== "sem data" && ` · desde ${date(u.trialStartedAt)}`}</small>
        {ativo && <small className="teste-fim">{date(u.trialEndsAt) === "sem data" ? "Teste sem data de fim" : `Teste até ${date(u.trialEndsAt)}`}</small>}
      </span>
      {ativo ? <Selo tom={testeValido(u) ? "amarelo" : "vermelho"}>{testeValido(u) ? "Em teste" : "Expirado"}</Selo> : <Selo tom="cinza">Encerrado</Selo>}
      {(ativo || pronto !== null) && (
        <span className="inline-actions">
          {[3, 7, 15, 30].map((d) => botao(d, `+${d} dias`))}
          {botao(0, "Encerrar")}
        </span>
      )}
      {aviso && <p role={aviso.erro ? "alert" : "status"} className={`admin-aviso ${aviso.erro ? "erro" : "ok"}`}>{aviso.texto}</p>}
    </article>
  );
}
function Subscriptions({ data, api, refresh }) {
  const [form, setForm] = useState({
    userId: "",
    planCode: "PREMIUM",
    status: "MANUAL",
    origin: "ADMIN",
    startsAt: new Date().toISOString().slice(0, 10),
    endsAt: "",
  });
  const { enviar, aviso, botao, nome } = useEnvio();
  function save(e) {
    e.preventDefault();
    enviar(async () => {
      await api("/api/admin/subscriptions", {
        method: "POST",
        body: JSON.stringify(form),
      });
      await refresh({ silent: true });
      return "Assinatura ativada.";
    });
  }
  return (
    <div className="admin-stack">
      <div className="admin-stats">
        <Stat name="PAGANDO" value={data.stats.subscriptionsActive} hint={data.stats.subscriptionsActive ? "planos pagos em vigor" : "sem integração ainda"} tone={data.stats.subscriptionsActive ? "green" : "red"} />
        <Stat name="EM TESTE" value={data.stats.trials} hint="testando o Premium" tone="yellow" />
        <Stat
          name="MANUAIS"
          value={data.stats.subscriptionsManual}
          hint="liberadas pela equipe"
          tone="blue"
        />
        <Stat
          name="EXPIRADAS"
          value={data.stats.subscriptionsExpired}
          hint="já passaram do fim"
          tone="red"
        />
      </div>
      <section className="admin-card">
        <h2>Nova assinatura manual</h2>
        <form className="admin-inline-form" onSubmit={save}>
          <select
            required
            value={form.userId}
            onChange={(e) => setForm({ ...form, userId: e.target.value })}
          >
            <option value="">Escolha o cliente</option>
            {data.users.map((u) => (
              <option key={u._id} value={u._id}>
                {u.name} — {u.email}
              </option>
            ))}
          </select>
          <select
            value={form.planCode}
            onChange={(e) => setForm({ ...form, planCode: e.target.value })}
          >
            {data.plans.map((p) => (
              <option key={p.code} value={p.code}>{planoNome(p.code)}</option>
            ))}
          </select>
          <label className="admin-date-field">
            <span>Data de início</span>
            <input
              type="date"
              value={form.startsAt}
              onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            />
          </label>
          <label className="admin-date-field">
            <span>Data de término</span>
            <input
              type="date"
              value={form.endsAt}
              onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            />
          </label>
          <button {...botao}>{nome("Ativar manualmente")}</button>
        </form>
        <Aviso aviso={aviso} />
      </section>
      <section className="admin-card">
        <h2>Registros</h2>
        <SubscriptionList items={data.subscriptions} users={data.users} />
      </section>
    </div>
  );
}
const SUB_STATUS = { TRIAL: "Em teste", ACTIVE: "Ativa", MANUAL: "Manual", EXPIRED: "Expirada", CANCELLED: "Cancelada" };
const SUB_ORIGIN = { TRIAL: "Teste grátis", ADMIN: "Manual (admin)", FUTURE_PAYMENT_GATEWAY: "Pagamento" };
const SUB_TOM = { TRIAL: "amarelo", ACTIVE: "verde", MANUAL: "azul", EXPIRED: "vermelho", CANCELLED: "cinza" };
function SubscriptionList({ items, users }) {
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const now = Date.now();
  return (
    <div className="ad-lista subs-lista">
      {items.map((x) => {
        const raw = x.userId && typeof x.userId === "object" ? x.userId : byId.get(String(x.userId));
        const u = (raw && byId.get(String(raw._id))) || raw;
        const ended = x.endsAt && new Date(x.endsAt).getTime() <= now && ["TRIAL", "ACTIVE", "MANUAL"].includes(x.status);
        const st = ended ? "EXPIRED" : x.status;
        return (
          <Linha
            key={x._id}
            lead={<Foto user={u} nome={u?.name || "Cliente removido"} />}
            titulo={u?.name || "Cliente removido"}
            sub={`${planoNome(x.planCode)} · ${SUB_ORIGIN[x.origin] || x.origin} · ${date(x.startsAt)} até ${x.endsAt ? date(x.endsAt) : "sem fim"}`}
            selo={SUB_STATUS[st] || st}
            tom={SUB_TOM[st] || "azul"}
          />
        );
      })}
      {!items.length && <p>Nenhuma assinatura registrada.</p>}
    </div>
  );
}
function Plans({ data, api, refresh }) {
  const [edit, setEdit] = useState(null);
  const { enviar, aviso, setAviso, botao, nome } = useEnvio();
  function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget)), formulario = e.currentTarget;
    body.referencePrice = Number(body.referencePrice);
    body.features = body.features
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    body.active = true;
    enviar(async () => {
      await api(edit ? `/api/admin/plans/${edit._id}` : "/api/admin/plans", {
        method: edit ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      await refresh({ silent: true });
      if (edit) setEdit(null);
      else formulario.reset();
      return "Plano salvo.";
    });
  }
  return (
    <div className="admin-stack">
      <div className="plan-grid">
        {data.plans.map((p) => (
          <article className="admin-plan" key={p._id}>
            <span className="pill active">
              {p.active ? "Ativo" : "Inativo"}
            </span>
            <h2>{p.name}</h2>
            <strong>
              {Number(p.referencePrice).toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
              /mês
            </strong>
            <p>{p.description}</p>
            <ul>
              {p.features.map((f) => (
                <li key={f}>✓ {f}</li>
              ))}
            </ul>
            <button onClick={() => { setAviso(null); setEdit(p); levar(".plan-form"); }}>Editar plano</button>
          </article>
        ))}
      </div>
      <section className="admin-card">
        <h2>{edit ? "Editar plano" : "Criar plano"}</h2>
        <form className="admin-form plan-form" key={edit?._id || "novo"} onSubmit={save}>
          <input name="code" placeholder="Código" defaultValue={edit?.code} />
          <input name="name" placeholder="Nome" defaultValue={edit?.name} />
          <input
            name="referencePrice"
            type="number"
            step=".01"
            placeholder="Preço de referência"
            defaultValue={edit?.referencePrice}
          />
          <input
            name="description"
            placeholder="Descrição"
            defaultValue={edit?.description}
          />
          <textarea
            name="features"
            placeholder="Recursos separados por vírgula"
            defaultValue={edit?.features?.join(", ")}
          />
          <button {...botao}>{nome("Salvar plano")}</button>
        </form>
        <Aviso aviso={aviso} />
      </section>
    </div>
  );
}
function Coupons({ data, api, refresh }) {
  const empty = {
    code: "",
    description: "",
    benefitType: "EXTRA_TRIAL_DAYS",
    benefitValue: 7,
    maxUses: 0,
    maxUsesPerUser: 1,
    startsAt: new Date().toISOString().slice(0, 10),
    endsAt: "",
    active: true,
    allowedPlan: "ALL",
    allowedAudience: "ALL",
    stackable: false,
    dailyLimit: 0,
    autoExpireAtLimit: true,
    newUsersOnly: false,
    trialUsersOnly: false,
    allowAfterTrialExpired: false,
  };
  const [form, setForm] = useState(empty),
    [editing, setEditing] = useState(null),
    [open, setOpen] = useState(false),
    [usageView, setUsageView] = useState(null),
    [message, setMessage] = useState(null),
    trava = useState(false);
  const { enviar, aviso, setAviso, botao, nome } = useEnvio();
  const naLinha = message && data.coupons.some((c) => c._id === message.id);
  const change = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  const begin = (coupon = null) => {
    setEditing(coupon?._id || null);
    setForm(
      coupon
        ? {
            ...empty,
            ...coupon,
            startsAt: coupon.startsAt?.slice(0, 10) || "",
            endsAt: coupon.endsAt?.slice(0, 10) || "",
          }
        : empty,
    );
    setOpen(true);
    setMessage(null);
    setAviso(null);
    if (coupon) levar(".coupon-form input");
  };
  function save(e) {
    e.preventDefault();
    enviar(async () => {
      await api(
        editing ? `/api/admin/coupons/${editing}` : "/api/admin/coupons",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify({
            ...form,
            benefitValue: Number(form.benefitValue),
            maxUses: Number(form.maxUses),
            maxUsesPerUser: Number(form.maxUsesPerUser),
            dailyLimit: Number(form.dailyLimit),
          }),
        },
      );
      await refresh({ silent: true });
      window.setTimeout(() => { setOpen(false); setEditing(null); }, 900);
      return "Cupom salvo com sucesso.";
    });
  }
  async function action(coupon, kind) {
    if (
      kind === "delete" &&
      !window.confirm(
        `Excluir o cupom ${coupon.code} e seu histórico de utilizações?`,
      )
    )
      return false;
    setMessage(null);
    setAviso(null);
    await api(
      `/api/admin/coupons/${coupon._id}${kind === "toggle" ? "/toggle" : kind === "duplicate" ? "/duplicate" : ""}`,
      { method: kind === "delete" ? "DELETE" : "POST" },
    );
    setMessage({
      id: coupon._id,
      texto:
        kind === "duplicate"
          ? "Cópia criada como desativada."
          : kind === "delete"
            ? `Cupom ${coupon.code} excluído.`
            : coupon.active ? "Cupom desativado." : "Cupom ativado.",
    });
    if (kind === "delete") window.setTimeout(() => refresh({ silent: true }), 900);
    else { await refresh({ silent: true }); levar(".coupon-list-card .admin-aviso"); } // a cópia entra na lista e empurra a linha
  }
  async function showUsages(coupon) {
    setMessage(null);
    setUsageView(await api(`/api/admin/coupons/${coupon._id}/usages`));
    return false;
  }
  return (
    <div className="admin-stack coupons-page">
      <section className="admin-card">
        <div className="admin-section-head">
          <div>
            <h2>Cupons e promoções</h2>
            <p>
              Benefícios controlados pelo FinanFlow, sem cobrança automática.
            </p>
          </div>
          <button onClick={() => (open ? setOpen(false) : begin())}>
            + Novo cupom
          </button>
        </div>
        {!open && <Aviso aviso={aviso} />}
        {!naLinha && <Aviso aviso={message} />}
        {open && (
          <form className="coupon-form" onSubmit={save}>
            <label>
              Código
              <input
                required
                maxLength="40"
                value={form.code}
                onChange={(e) => change("code", e.target.value.toUpperCase())}
              />
            </label>
            <label>
              Descrição
              <input
                maxLength="300"
                value={form.description}
                onChange={(e) => change("description", e.target.value)}
              />
            </label>
            <label>
              Tipo de benefício
              <select
                value={form.benefitType}
                onChange={(e) => change("benefitType", e.target.value)}
              >
                {Object.entries(couponBenefitLabel).map(([value, name]) => (
                  <option value={value} key={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Valor do benefício
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={form.benefitValue}
                onChange={(e) => change("benefitValue", e.target.value)}
              />
            </label>
            <label>
              Quantidade máxima de usos
              <input
                type="number"
                min="0"
                value={form.maxUses}
                onChange={(e) => change("maxUses", e.target.value)}
              />
              <small>Use 0 para ilimitado</small>
            </label>
            <label>
              Máximo por usuário
              <input
                type="number"
                min="0"
                value={form.maxUsesPerUser}
                onChange={(e) => change("maxUsesPerUser", e.target.value)}
              />
              <small>Use 0 para permitir reutilização</small>
            </label>
            <label>
              Data de início
              <input
                required
                type="date"
                value={form.startsAt}
                onChange={(e) => change("startsAt", e.target.value)}
              />
            </label>
            <label>
              Data de término
              <input
                type="date"
                value={form.endsAt || ""}
                onChange={(e) => change("endsAt", e.target.value)}
              />
            </label>
            <label>
              Plano permitido
              <select
                value={form.allowedPlan}
                onChange={(e) => change("allowedPlan", e.target.value)}
              >
                <option value="ALL">Todos os planos</option>
                <option value="FREE">Gratuito</option>
                <option value="PLUS">Plus</option>
                <option value="PREMIUM">Premium</option>
              </select>
            </label>
            <label>
              Público permitido
              <select
                value={form.allowedAudience}
                onChange={(e) => change("allowedAudience", e.target.value)}
              >
                <option value="ALL">Todos</option>
                <option value="USERS">Usuários</option>
                <option value="ADMINS">Administradores</option>
              </select>
            </label>
            <label>
              Limite diário opcional
              <input
                type="number"
                min="0"
                value={form.dailyLimit}
                onChange={(e) => change("dailyLimit", e.target.value)}
              />
              <small>Use 0 para não limitar</small>
            </label>
            <div className="coupon-checks">
              <CouponCheck
                text="Cupom ativo"
                value={form.active}
                change={(v) => change("active", v)}
              />
              <CouponCheck
                text="Acumulativo com outros cupons"
                value={form.stackable}
                change={(v) => change("stackable", v)}
              />
              <CouponCheck
                text="Expirar ao atingir o limite"
                value={form.autoExpireAtLimit}
                change={(v) => change("autoExpireAtLimit", v)}
              />
              <CouponCheck
                text="Somente novos usuários (até 7 dias)"
                value={form.newUsersOnly}
                change={(v) => change("newUsersOnly", v)}
              />
              <CouponCheck
                text="Somente usuários em teste"
                value={form.trialUsersOnly}
                change={(v) => change("trialUsersOnly", v)}
              />
              <CouponCheck
                text="Permitir após teste expirado"
                value={form.allowAfterTrialExpired}
                change={(v) => change("allowAfterTrialExpired", v)}
              />
            </div>
            <div className="coupon-form-actions">
              <button type="button" onClick={() => setOpen(false)}>
                Cancelar
              </button>
              <button type="submit" {...botao}>
                {nome(editing ? "Salvar alterações" : "Criar cupom")}
              </button>
            </div>
            <Aviso aviso={aviso} />
          </form>
        )}
      </section>
      <section className="admin-card coupon-list-card">
        <div className="coupon-table coupon-head">
          <span>Código</span>
          <span>Benefício</span>
          <span>Validade</span>
          <span>Limite</span>
          <span>Usos</span>
          <span>Restantes</span>
          <span>Status</span>
          <span>Ações</span>
        </div>
        {data.coupons.map((coupon) => (
          <article className="coupon-table" key={coupon._id}>
            <strong>
              {coupon.code}
              <small>{coupon.description}</small>
            </strong>
            <span>
              {couponBenefitLabel[coupon.benefitType] || coupon.benefitType}
              <small>{coupon.benefitValue}</small>
            </span>
            <span>
              {date(coupon.startsAt)}
              <small>até {date(coupon.endsAt)}</small>
            </span>
            <span>{coupon.maxUses || "Ilimitado"}</span>
            <span>{coupon.usageCount || 0}</span>
            <span>
              {coupon.remainingUses === null ? "∞" : coupon.remainingUses}
            </span>
            <em
              className={`coupon-status ${String(coupon.status).toLowerCase()}`}
            >
              {couponStatusLabel[coupon.status] || coupon.status}
            </em>
            <span className="coupon-actions">
              <button disabled={trava[0]} onClick={() => begin(coupon)}>Editar</button>
              <BotaoAcao trava={trava} fazer={() => action(coupon, "toggle")} onErro={(texto) => setMessage({ id: coupon._id, erro: true, texto })}>
                {coupon.active ? "Desativar" : "Ativar"}
              </BotaoAcao>
              <BotaoAcao trava={trava} fazendo="Duplicando..." fazer={() => action(coupon, "duplicate")} onErro={(texto) => setMessage({ id: coupon._id, erro: true, texto })}>
                Duplicar
              </BotaoAcao>
              <BotaoAcao trava={trava} fazendo="Abrindo..." fazer={() => showUsages(coupon)} onErro={(texto) => setMessage({ id: coupon._id, erro: true, texto })}>Utilizações</BotaoAcao>
              <BotaoAcao
                trava={trava}
                className="danger"
                fazendo="Excluindo..."
                fazer={() => action(coupon, "delete")}
                onErro={(texto) => setMessage({ id: coupon._id, erro: true, texto })}
              >
                Excluir
              </BotaoAcao>
            </span>
            {message?.id === coupon._id && <Aviso aviso={message} />}
          </article>
        ))}
        {!data.coupons.length && <p>Nenhum cupom cadastrado.</p>}
      </section>
      {usageView && (
        <div className="admin-modal-bg">
          <section className="admin-modal coupon-usage-modal">
            <button className="close" aria-label="Fechar utilizações" onClick={() => setUsageView(null)}>
              <X />
            </button>
            <h2>Utilizações de {usageView.coupon.code}</h2>
            <p>{usageView.coupon.usageCount || 0} usos registrados</p>
            <div className="coupon-usage-list">
              <div>
                <strong>Usuário</strong>
                <strong>Data/hora</strong>
                <strong>Benefício aplicado</strong>
                <strong>Status</strong>
              </div>
              {usageView.usages.map((use) => (
                <article key={use._id}>
                  <span>
                    <strong>{use.userName}</strong>
                    <small>{use.userEmail}</small>
                  </span>
                  <time>{new Date(use.usedAt).toLocaleString("pt-BR")}</time>
                  <span>{use.benefitApplied}</span>
                  <em className={use.status.toLowerCase()}>
                    {use.status === "SUCCESS" ? "Aplicado" : "Recusado"}
                    {use.reason && <small>{use.reason}</small>}
                  </em>
                </article>
              ))}
              {!usageView.usages.length && (
                <p>Este cupom ainda não foi utilizado.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
function CouponCheck({ text, value, change }) {
  return (
    <label>
      <input
        type="checkbox"
        checked={Boolean(value)}
        onChange={(e) => change(e.target.checked)}
      />
      <span>{text}</span>
    </label>
  );
}
function Analytics({ data }) {
  const s = data.stats;
  const pct = (n) => (s.users ? `${Math.round((n / s.users) * 100)}%` : "0%");
  return (
    <div className="admin-stack">
      <div className="admin-stats">
        <Stat name="ATIVOS HOJE" value={s.activeToday} hint="usaram o app hoje" tone="green" />
        <Stat name="ATIVOS EM 7 DIAS" value={s.active7} hint="na última semana" tone="green" />
        <Stat name="ATIVOS EM 30 DIAS" value={s.active30} hint="no último mês" tone="blue" />
        <Stat
          name="MÉDIA DE LANÇAMENTOS"
          value={s.users ? (s.transactions / s.users).toFixed(1) : 0}
          hint="por usuário"
          tone="blue"
        />
      </div>
      <section className="admin-dashboard-grid">
        <Chart title="Crescimento de usuários" points={data.monthly} />
        <article className="admin-card">
          <h2>Uso da plataforma</h2>
          <Rows
            rows={[
              [
                "Média de espaços",
                s.users ? (s.spaces / s.users).toFixed(1) : 0,
              ],
              ["Com metas", pct(data.users.filter((u) => u.goals > 0).length)],
              ["Usando modo casal", pct(s.activeCouples * 2)],
              ["Com atividade em 30 dias", pct(s.active30)],
            ]}
          />
        </article>
        <article className="admin-card">
          <h2>Funcionalidades mais usadas</h2>
          <Rows
            rows={[
              ["Lançamentos", s.transactions],
              ["Contas", s.accounts],
              ["Planejamento", s.goals],
              ["Modo casal", s.activeCouples],
              ["Relatórios", "Uso disponível no app"],
            ]}
          />
        </article>
      </section>
    </div>
  );
}
function Reports({ data }) {
  const [aviso, setAviso] = useState(null);
  const [period, setPeriod] = useState("30"),
    now = new Date(),
    start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === "7" || period === "30")
    start.setDate(now.getDate() - Number(period) + 1);
  else if (period === "month") start.setDate(1);
  else if (period === "previous") {
    start.setMonth(now.getMonth() - 1, 1);
  }
  const end =
    period === "previous"
      ? new Date(now.getFullYear(), now.getMonth(), 1)
      : now;
  const users = data.users.filter((u) => {
    const created = new Date(u.createdAt);
    return created >= start && created <= end;
  });
  const reportData = {
    ...data,
    users,
    stats: {
      ...data.stats,
      users: users.length,
      trials: users.filter((u) => u.trialStatus === "ACTIVE").length,
      blocked: users.filter((u) => u.accessStatus === "blocked").length,
    },
  };
  const exportRows = users.map((u) => ({
    nome: u.name,
    email: u.email,
    status: u.accessStatus,
    role: u.role,
    plano: u.planCode,
    cadastro: u.createdAt,
    ultimo_acesso: u.lastLoginAt,
  }));
  return (
    <div className="admin-stack">
      <section className="admin-card admin-report-bar">
        <select value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="1">Hoje</option>
          <option value="7">7 dias</option>
          <option value="30">30 dias</option>
          <option value="month">Este mês</option>
          <option value="previous">Mês anterior</option>
        </select>
        <span />
        <BotaoAcao
          fazendo="Gerando..."
          fazer={async () => { setAviso(null); await downloadExcel(exportRows); setAviso({ texto: "Planilha baixada." }); }}
          onErro={(texto) => setAviso({ erro: true, texto })}
          title="Baixar planilha do Excel"
        >
          <Download />
          Excel
        </BotaoAcao>
        <BotaoAcao
          fazendo="Gerando..."
          fazer={async () => { setAviso(null); await downloadReportPdf(reportData, period); setAviso({ texto: "PDF baixado." }); }}
          onErro={(texto) => setAviso({ erro: true, texto })}
          title="Baixar relatório em PDF"
        >
          <Download />
          PDF
        </BotaoAcao>
      </section>
      <Aviso aviso={aviso} />
      <div className="admin-stats">
        <Stat name="CADASTROS" value={reportData.stats.users} hint="no período" tone="blue" />
        <Stat
          name="EM TESTE"
          value={data.stats.trials}
          hint="agora, todos os clientes"
          tone="yellow"
        />
        <Stat
          name="PAGANDO"
          value={data.stats.subscriptionsActive}
          hint="agora, todos os clientes"
          tone={data.stats.subscriptionsActive ? "green" : "red"}
        />
        <Stat name="BLOQUEIOS" value={reportData.stats.blocked} hint="no período" tone="red" />
      </div>
      <section className="admin-dashboard-grid">
        <Chart title="Visão geral de cadastros" points={data.monthly} />
        <article className="admin-card">
          <h2>Distribuição de planos</h2>
          <Rows
            rows={["FREE", "PLUS", "PREMIUM"].map((p) => [
              planoNome(p),
              users.filter((u) => u.planCode === p).length,
            ])}
          />
          <div className="admin-rows">
            <Numero nome="PLANOS ATIVOS" valor={(data.stats.subscriptionsActive||0)+(data.stats.trials||0)} dica="Pagando + em teste, agora" />
          </div>
        </article>
      </section>
    </div>
  );
}
function Communication({ data, api, refresh }) {
  const initial = {
    title: "",
    message: "",
    audience: "ALL",
    startsAt: "",
    endsAt: "",
    active: true,
  };
  const [form, setForm] = useState(initial),
    [editing, setEditing] = useState(null),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("ALL"),
    [notice, setNotice] = useState(null);
  const { enviar, aviso, setAviso, botao, nome } = useEnvio();
  const trava = useState(false);
  const audienceLabel = {
    ALL: "Todos",
    FREE: "Gratuito",
    PLUS: "Plus",
    PREMIUM: "Premium",
    TRIAL: "Teste grátis",
    ADMINS: "Admins",
  };
  const statusOf = (item) =>
    !item.active
      ? "Desativado"
      : new Date(item.startsAt) > new Date()
        ? "Agendado"
        : new Date(item.endsAt) < new Date()
          ? "Expirado"
          : "Ativo";
  const visible = data.announcements.filter(
    (item) =>
      (filter === "ALL" || statusOf(item) === filter) &&
      `${item.title} ${item.message}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const change = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  function edit(item) {
    setAviso(null);
    setEditing(item._id);
    setForm({
      ...item,
      startsAt: localDateTime(item.startsAt),
      endsAt: localDateTime(item.endsAt),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function save(e) {
    e.preventDefault();
    enviar(async () => {
      await api(
        editing
          ? `/api/admin/announcements/${editing}`
          : "/api/admin/announcements",
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(form) },
      );
      setForm(initial);
      setEditing(null);
      await refresh({ silent: true });
      return editing ? "Aviso atualizado." : "Aviso publicado.";
    });
  }
  async function action(item, type) {
    if (type === "delete" && !window.confirm(`Excluir o aviso ${item.title}?`))
      return false;
    setNotice(null);
    await api(`/api/admin/announcements/${item._id}`, {
      method: type === "delete" ? "DELETE" : "PATCH",
      body:
        type === "toggle"
          ? JSON.stringify({ active: !item.active })
          : undefined,
    });
    setNotice({ id: item._id, texto: type === "delete" ? "Aviso excluído." : item.active ? "Aviso desativado." : "Aviso ativado." });
    if (type === "delete") window.setTimeout(() => refresh({ silent: true }), 900);
    else await refresh({ silent: true });
  }
  const icone = { fazendo: <span className="cg-mini" aria-hidden="true" />, pronto: <CheckIcon /> };
  return (
    <div className="admin-stack communication-page">
      <section className="communication-compose">
        <section className="admin-card communication-form-card">
          <div className="communication-title">
            <span>
              <Megaphone size={20} />
            </span>
            <div>
              <h2>{editing ? "Editar aviso" : "Novo aviso"}</h2>
              <p>Crie avisos internos para públicos específicos.</p>
            </div>
          </div>
          <form onSubmit={save}>
            <label>
              Título
              <input
                required
                maxLength="160"
                value={form.title}
                onChange={(e) => change("title", e.target.value)}
                placeholder="Ex.: Manutenção programada no sistema"
              />
            </label>
            <label>
              Mensagem
              <textarea
                required
                maxLength="500"
                value={form.message}
                onChange={(e) => change("message", e.target.value)}
                placeholder="Digite a mensagem exibida para o público selecionado..."
              />
              <small>{form.message.length}/500 caracteres</small>
            </label>
            <fieldset>
              <legend>Público</legend>
              <div className="audience-options">
                {Object.entries(audienceLabel).map(([value, name]) => (
                  <button
                    type="button"
                    className={form.audience === value ? "active" : ""}
                    key={value}
                    onClick={() => change("audience", value)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="communication-dates">
              <label>
                Data inicial
                <input
                  required
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={(e) => change("startsAt", e.target.value)}
                />
              </label>
              <label>
                Data final
                <input
                  required
                  type="datetime-local"
                  value={form.endsAt}
                  onChange={(e) => change("endsAt", e.target.value)}
                />
              </label>
            </div>
            <CouponCheck
              text="Aviso ativo"
              value={form.active}
              change={(value) => change("active", value)}
            />
            <Aviso aviso={aviso} />
            <div className="communication-actions">
              <button
                type="button"
                onClick={() => {
                  setForm(initial);
                  setEditing(null);
                }}
              >
                Cancelar
              </button>
              <button type="submit" {...botao}>
                <Send size={16} />
                {nome(editing ? "Salvar alterações" : "Publicar aviso")}
              </button>
            </div>
          </form>
        </section>
        <section className="admin-card communication-preview">
          <div>
            <h2>Prévia do aviso no sistema</h2>
            <p>Veja como será exibido aos usuários.</p>
          </div>
          <span>Banner no topo</span>
          <article>
            <InfoIcon size={18} />
            <div>
              <strong>{form.title || "Título do seu aviso"}</strong>
              <p>
                {form.message ||
                  "A mensagem aparecerá aqui enquanto você digita."}
              </p>
              <small>
                {audienceLabel[form.audience]}
                {form.endsAt && ` · até ${date(form.endsAt)}`}
              </small>
            </div>
            <X size={17} />
          </article>
          <div className="preview-skeleton">
            <i />
            <i />
            <i />
          </div>
        </section>
      </section>
      <section className="admin-card announcements-card">
        <div className="announcements-toolbar">
          <div>
            <h2>Avisos publicados</h2>
            <p>{data.announcements.length} comunicados cadastrados</p>
          </div>
          <label>
            <Search size={17} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar avisos..."
            />
          </label>
          <details className="announcement-filter">
            <summary>
              <span>{filter === "ALL" ? "Todos os status" : filter}</span>
              <ChevronDown size={16} />
            </summary>
            <div>
              {[
                ["ALL", "Todos os status"],
                ["Ativo", "Ativo"],
                ["Agendado", "Agendado"],
                ["Expirado", "Expirado"],
                ["Desativado", "Desativado"],
              ].map(([value, name]) => (
                <button
                  type="button"
                  className={filter === value ? "selected" : ""}
                  key={value}
                  onClick={(event) => {
                    setFilter(value);
                    event.currentTarget.closest("details").removeAttribute("open");
                  }}
                >
                  <i className={`filter-dot ${value.toLowerCase()}`} />
                  {name}
                  {filter === value && <CheckIcon size={15} />}
                </button>
              ))}
            </div>
          </details>
        </div>
        {!data.announcements.some((item) => item._id === notice?.id) && <Aviso aviso={notice} />}
        <div className="announcements-list">
          {!!visible.length && <div className="announcements-head">
            <span>Aviso</span>
            <span>Público</span>
            <span>Período</span>
            <span>Status</span>
            <span>Ações</span>
          </div>}
          {visible.map((item) => {
            const status = statusOf(item);
            return (
              <article key={item._id}>
                <span>
                  <i>
                    <Megaphone size={16} />
                  </i>
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.message}</small>
                  </span>
                </span>
                <em>{audienceLabel[item.audience] || item.audience}</em>
                <span>
                  <time>{new Date(item.startsAt).toLocaleString("pt-BR")}</time>
                  <small>
                    até {new Date(item.endsAt).toLocaleString("pt-BR")}
                  </small>
                </span>
                <b className={`announcement-status ${status.toLowerCase()}`}>
                  {status}
                </b>
                <span className="announcement-actions">
                  <button title="Visualizar" disabled={trava[0]} onClick={() => edit(item)}>
                    <Eye />
                  </button>
                  <button title="Editar" disabled={trava[0]} onClick={() => edit(item)}>
                    <Pencil />
                  </button>
                  <BotaoAcao
                    {...icone}
                    trava={trava}
                    title={item.active ? "Desativar" : "Ativar"}
                    fazer={() => action(item, "toggle")}
                    onErro={(texto) => setNotice({ id: item._id, erro: true, texto })}
                  >
                    <ToggleRight />
                  </BotaoAcao>
                  <BotaoAcao
                    {...icone}
                    trava={trava}
                    title="Excluir"
                    className="danger"
                    fazer={() => action(item, "delete")}
                    onErro={(texto) => setNotice({ id: item._id, erro: true, texto })}
                  >
                    <Trash2 />
                  </BotaoAcao>
                </span>
                {notice?.id === item._id && <Aviso aviso={notice} />}
              </article>
            );
          })}
          {!visible.length && (
            <p className="announcement-empty">Nenhum aviso encontrado.</p>
          )}
        </div>
      </section>
    </div>
  );
}
function Support({ data, api, refresh }) {
  const [selected, setSelected] = useState(data.tickets[0] || null);
  const [aviso, setAviso] = useState(null);
  async function update(status, texto) {
    setAviso(null);
    await api(`/api/admin/tickets/${selected._id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await refresh({ silent: true });
    setAviso({ texto });
    window.setTimeout(() => setSelected(null), 900);
  }
  const erro = (texto) => setAviso({ erro: true, texto });
  return (
    <div className="admin-stack">
      <div className="admin-stats">
        <Stat
          name="ABERTOS"
          value={data.tickets.filter((t) => t.status === "OPEN").length}
          hint="esperando resposta"
          tone="yellow"
        />
        <Stat
          name="EM ATENDIMENTO"
          value={data.tickets.filter((t) => t.status === "IN_PROGRESS").length}
          hint="alguém cuidando"
          tone="blue"
        />
        <Stat
          name="RESOLVIDOS"
          value={data.tickets.filter((t) => t.status === "RESOLVED").length}
          hint="problema resolvido"
          tone="green"
        />
        <Stat
          name="FECHADOS"
          value={data.tickets.filter((t) => t.status === "CLOSED").length}
          hint="encerrados"
          tone="blue"
        />
      </div>
      <div className="support-grid">
        <section className="admin-card ticket-list">
          <h2>Caixa de entrada</h2>
          {data.tickets.map((t) => (
            <button
              className={selected?._id === t._id ? "active" : ""}
              key={t._id}
              onClick={() => { setAviso(null); setSelected(t); levar(".ticket-detail"); }}
            >
              <span>
                <strong>{t.subject}</strong>
                <small>{t.userId?.name || "Usuário"}</small>
              </span>
              {t.priority && <Selo tom="amarelo">Prioritário</Selo>}
              <Selo tom={(STATUS_CHAMADO[t.status] || [])[1] || "azul"}>{(STATUS_CHAMADO[t.status] || [t.status])[0]}</Selo>
            </button>
          ))}
        </section>
        <section className="admin-card ticket-detail">
          {selected ? (
            <>
              <small>Ticket #{selected._id.slice(-6)}</small>
              <h2>{selected.subject}</h2>
              <p>{selected.message}</p>
              <div className="action-grid">
                <BotaoAcao fazer={() => update("IN_PROGRESS", "Chamado em atendimento.")} onErro={erro}>Assumir</BotaoAcao>
                <BotaoAcao fazer={() => update("RESOLVED", "Chamado resolvido.")} onErro={erro}>Resolver</BotaoAcao>
                <BotaoAcao fazer={() => update("CLOSED", "Chamado fechado.")} onErro={erro}>Fechar</BotaoAcao>
              </div>
            </>
          ) : (
            <p>Selecione um chamado.</p>
          )}
          <Aviso aviso={aviso} />
        </section>
      </div>
    </div>
  );
}
function Features({ data, api, refresh }) {
  const [saving, setSaving] = useState("");
  const [aviso, setAviso] = useState(null);
  async function salvar(f, mudanca, texto) {
    if (saving) return;
    setSaving(f._id);
    setAviso(null);
    try {
      await api(`/api/admin/features/${f._id}`, {
        method: "PATCH",
        body: JSON.stringify(mudanca),
      });
      await refresh({ silent: true });
      setAviso({ id: f._id, texto });
    } catch (e) {
      setAviso({ id: f._id, erro: true, texto: e.message });
    } finally {
      setSaving("");
    }
  }
  const toggle = (f) => salvar(f, { active: !f.active }, f.active ? "Recurso desativado." : "Recurso ativado.");
  const audience = (f, v) => salvar(f, { audience: v }, "Público atualizado.");
  const active = data.flags.filter((f) => f.active).length;
  return (
    <div className="admin-stack features-page">
      <section className="admin-stats feature-stats">
        <Stat
          name="RECURSOS"
          value={data.flags.length}
          hint="cadastrados"
          tone="blue"
        />
        <Stat
          name="ATIVOS"
          value={active}
          hint="disponíveis agora"
          tone="green"
        />
        <Stat
          name="DESATIVADOS"
          value={data.flags.length - active}
          hint="ocultos dos usuários"
          tone="red"
        />
      </section>
      <section className="admin-card feature-panel">
        <div className="admin-section-head">
          <div>
            <h2>Controle de recursos</h2>
            <p>
              Libere funções por público. As alterações são aplicadas
              automaticamente, sem nova publicação.
            </p>
          </div>
          <span className="feature-live">
            <Activity size={15} />
            Configuração em tempo real
          </span>
        </div>
        <div className="feature-list">
          {data.flags.map((f, index) => {
            const Icon = [
              Download,
              HeartHandshake,
              ToggleRight,
              ClipboardCheck,
              BarChart3,
            ][index % 5];
            return (
              <article className={f.active ? "active" : "disabled"} key={f._id}>
                <span className="feature-icon">
                  <Icon size={21} />
                </span>
                <span className="feature-copy">
                  <strong>{f.name}</strong>
                  <small>{f.description}</small>
                  <em className={`feature-state ${f.active ? "on" : "off"}`}>
                    {f.active ? "Disponível" : "Indisponível"}
                  </em>
                </span>
                <label>
                  <small>Público permitido</small>
                  <select
                    disabled={saving === f._id}
                    value={f.audience}
                    onChange={(e) => audience(f, e.target.value)}
                  >
                    <option value="ALL">Todos os usuários</option>
                    <option value="PREMIUM">Apenas Premium</option>
                    <option value="ADMINS">Apenas administradores</option>
                    <option value="TEST_GROUP">Grupo de teste</option>
                  </select>
                </label>
                <button
                  disabled={saving === f._id}
                  aria-label={`${f.active ? "Desativar" : "Ativar"} ${f.name}`}
                  className={f.active ? "toggle on" : "toggle"}
                  onClick={() => toggle(f)}
                >
                  <i />
                </button>
                <strong className="feature-status-text">
                  {saving === f._id
                    ? "Salvando..."
                    : f.active
                      ? "Ativo"
                      : "Desativado"}
                </strong>
                {aviso?.id === f._id && <Aviso aviso={aviso} />}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
function Audit({ data }) {
  const [q, setQ] = useState("");
  const items = data.audits.filter((a) =>
    `${a.adminName} ${a.targetName} ${acaoNome(a.action)}`
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  return (
    <section className="admin-card">
      <div className="admin-section-head">
        <div>
          <h2>Auditoria administrativa</h2>
          <p>Registros permanentes das ações realizadas.</p>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar na auditoria"
        />
      </div>
      <div className="audit-list ad-lista">
        {items.map((a) => (
          <Linha
            key={a._id}
            as="article"
            lead={<Bolinha tom="azul"><ShieldCheck size={16} /></Bolinha>}
            titulo={acaoNome(a.action)}
            sub={`${a.adminName || "Sistema"} · cliente afetado: ${a.targetName || "Sistema"}`}
          >
            <time>
              {new Intl.DateTimeFormat("pt-BR", {
                dateStyle: "short",
                timeStyle: "short",
              }).format(new Date(a.createdAt))}
            </time>
          </Linha>
        ))}
        {!items.length && <p>Nenhum registro encontrado.</p>}
      </div>
    </section>
  );
}
function SystemStatus({ api, stats = {} }) {
  const [status, setStatus] = useState(null);
  async function check() {
    const start = performance.now();
    try {
      const r = await api("/api/ready");
      setStatus({
        ...r,
        response: Math.round(performance.now() - start),
        frontend: "online",
      });
    } catch (e) {
      setStatus({
        ok: false,
        error: e.message,
        response: Math.round(performance.now() - start),
        frontend: "online",
      });
    }
  }
  useEffect(() => {
    check();
  }, []);
  return (
    <div className="admin-stack">
      <div className="admin-section-head admin-solto">
        <p>Verificação real dos componentes disponíveis.</p>
        <BotaoAcao fazendo="Verificando..." fazer={check}>Atualizar status</BotaoAcao>
      </div>
      <div className="system-grid">
          <Stat
            name="API"
            value={status ? (status.ok ? "No ar" : "Indisponível") : "…"}
            hint={`${status?.response || 0} ms`}
            tone={status && !status.ok ? "red" : "green"}
          />
          <Stat name="BANCO DE DADOS" value={{ connected: "Conectado", disconnected: "Desconectado" }[status?.database] || status?.database || "—"} hint={`${status?.response || 0} ms`} tone={status?.database === "connected" ? "green" : status ? "red" : "blue"} />
          <Stat name="USUÁRIOS" value={stats.users} hint="cadastrados" tone="blue" />
          <Stat name="LANÇAMENTOS" value={stats.transactions} hint="mesmo número do Painel" tone="blue" />
        </div>
      <section className="admin-card">
        <div className="admin-rows">
          <Numero nome="REGISTROS DE AUDITORIA" valor={stats.auditRecords} />
          <Numero nome="TELA DO APLICATIVO" valor="No ar" dica={location.host} />
          <Numero nome="AUTENTICAÇÃO" valor={status?.ok ? "No ar" : "Não verificada"} />
        </div>
        <p>
          Última verificação:{" "}
          {status?.timestamp
            ? new Date(status.timestamp).toLocaleString("pt-BR")
            : "—"}
        </p>
      </section>
    </div>
  );
}
function AdminSettings({ data, api, refresh }) {
  const c = data.config || {};
  const [form, setForm] = useState(c);
  const { enviar, aviso, botao, nome } = useEnvio();
  const [copia, setCopia] = useState(null);
  function save(e) {
    e.preventDefault();
    const risks = [];
    if (form.maintenanceMode && !c.maintenanceMode) risks.push("ligar o modo manutenção (o app fica fora do ar para os clientes)");
    if (form.registrationsOpen === false && c.registrationsOpen !== false) risks.push("fechar novos cadastros");
    if (risks.length && !window.confirm(`Você vai ${risks.join(" e ")}. Confirmar?`)) return;
    enviar(async () => {
      await api("/api/admin/config", {
        method: "PATCH",
        body: JSON.stringify(form),
      });
      await refresh({ silent: true });
      return "Configurações salvas.";
    });
  }
  return (
    <section className="admin-card">
      <h2>Configurações globais</h2>
      <form className="settings-global" onSubmit={save}>
        <label>
          Nome do produto
          <input
            value={form.productName || ""}
            onChange={(e) => setForm({ ...form, productName: e.target.value })}
          />
        </label>
        <label>
          Duração padrão do teste
          <input
            type="number"
            value={form.defaultTrialDays || 30}
            onChange={(e) =>
              setForm({ ...form, defaultTrialDays: Number(e.target.value) })
            }
          />
        </label>
        <Check
          name="Teste grátis ativo"
          value={form.trialEnabled}
          change={(v) => setForm({ ...form, trialEnabled: v })}
        />
        <label>
          Plano liberado no teste
          <select
            value={form.trialPlanCode || "PREMIUM"}
            onChange={(e) =>
              setForm({ ...form, trialPlanCode: e.target.value })
            }
          >
            <option value="FREE">Gratuito</option>
            <option value="PLUS">Plus</option>
            <option value="PREMIUM">Premium</option>
          </select>
        </label>
        <label>
          Plano padrão
          <select
            value={form.defaultPlanCode || "FREE"}
            onChange={(e) =>
              setForm({ ...form, defaultPlanCode: e.target.value })
            }
          >
            <option value="FREE">Gratuito</option>
            <option value="PLUS">Plus</option>
            <option value="PREMIUM">Premium</option>
          </select>
        </label>
        <Check
          name="Permitir novos cadastros"
          value={form.registrationsOpen}
          change={(v) => setForm({ ...form, registrationsOpen: v })}
        />
        <Check
          name="Suporte habilitado"
          value={form.supportEnabled}
          change={(v) => setForm({ ...form, supportEnabled: v })}
        />
        <Check
          name="Cupons habilitados"
          value={form.couponsEnabled}
          change={(v) => setForm({ ...form, couponsEnabled: v })}
        />
        <Check
          name="Modo manutenção"
          value={form.maintenanceMode}
          change={(v) => setForm({ ...form, maintenanceMode: v })}
        />
        <label>
          Mensagem de manutenção
          <textarea
            value={form.maintenanceMessage || ""}
            onChange={(e) =>
              setForm({ ...form, maintenanceMessage: e.target.value })
            }
          />
        </label>
        <Check
          name="Aviso global"
          value={form.globalNoticeEnabled}
          change={(v) => setForm({ ...form, globalNoticeEnabled: v })}
        />
        <label>
          Mensagem global
          <input
            value={form.globalNotice || ""}
            onChange={(e) => setForm({ ...form, globalNotice: e.target.value })}
          />
        </label>
        <button {...botao}>{nome("Salvar configurações")}</button>
      </form>
      <Aviso aviso={aviso} />
      <h2>Backup administrativo</h2>
      <div className="action-grid">
        {[
          ["users", "clientes"],
          ["plans", "planos"],
          ["subscriptions", "assinaturas"],
          ["coupons", "cupons"],
          ["audit", "auditoria"],
          ["config", "configurações"],
        ].map(
          ([k, nomePt]) => (
            <BotaoAcao
              key={k}
              fazendo="Exportando..."
              fazer={async () => {
                setCopia(null);
                download(`finanflow-${k}`, await api(`/api/admin/export/${k}`));
                setCopia({ texto: `Arquivo finanflow-${k}.json baixado.` });
              }}
              onErro={(texto) => setCopia({ erro: true, texto })}
            >
              Exportar {nomePt}
            </BotaoAcao>
          ),
        )}
      </div>
      <Aviso aviso={copia} />
    </section>
  );
}
function Check({ name, value, change }) {
  return (
    <label className="admin-check">
      <span>{name}</span>
      <button
        type="button"
        className={value ? "toggle on" : "toggle"}
        onClick={() => change(!value)}
      >
        <i />
      </button>
    </label>
  );
}
function GenericTable({ items, columns }) {
  return (
    <div className="admin-table generic">
      <div className="thead">
        {columns.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      {items.map((x) => (
        <div key={x._id}>
          {columns.map((c) => (
            <span key={c}>
              {/At$/.test(c)
                ? date(x[c])
                : String(x[c] ?? "—")}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
