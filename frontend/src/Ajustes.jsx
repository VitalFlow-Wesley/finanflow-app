import { TituloComSimbolo } from "./Simbolo.jsx";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bell, BookOpen, Camera, Check, ChevronRight, Copy, Crown, Database, Download, Eye, EyeOff, FileDown, FileText, Gift, Headphones, History, Heart, HeartHandshake, LockKeyhole, LogOut, MonitorSmartphone, Pencil, Play, Send, ShieldCheck, ShieldHalf, Trash2, UserPlus, UserRound, Wallet, BarChart3 } from "lucide-react";
import { Avatar, ConfirmationModal, PasswordInput } from "./app-parts.jsx";
import { api, money } from "./app-shared.js";
import { acao, flashSaved, useSaved } from "./saved-flash.js";
import { WHO } from "./who.js";
import MoneyInput from "./MoneyInput.jsx";
import PasskeyCard from "./PasskeyCard.jsx";
import BotaoAcao from "./BotaoAcao.jsx";
import Bloqueio from "./Bloqueio.jsx";
import { travado } from "./plano.js";
import "./ajustes.css";
import "./carregando.css";

// Etapa 4 do layout: Configurações (lista), Perfil, páginas de cada assunto e Espaço do casal.
// Tudo claro, marinho/dourado, botões redondos. As regras de negócio são as mesmas de antes.
const AssistantAccess = lazy(() => import("./AssistantAccess.jsx"));
const RelatoriosConfig = lazy(() => import("./RelatoriosConfig.jsx"));
const Manual = lazy(() => import("./Manual.jsx")); // manual só baixa ao tocar em "Manual" (fora do carregamento inicial)
const today = new Date().toISOString().slice(0, 10);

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
        const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
        canvas.getContext("2d").drawImage(image, (image.naturalWidth - sourceSize) / 2, (image.naturalHeight - sourceSize) / 2, sourceSize, sourceSize, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", .78));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const TONES = { navy: "aj-i-navy", gold: "aj-i-gold", blue: "aj-i-blue", lilac: "aj-i-lilac", green: "aj-i-green", grey: "aj-i-grey", red: "aj-i-red" };

function Row({ icon: Icon, tone = "navy", title, text, badge, onClick, href, switchOn }) {
  const body = <>
    <span className={`aj-icon ${TONES[tone]}`} aria-hidden="true"><Icon size={22} /></span>
    <span className="aj-row-text"><strong>{title}</strong><small>{text}</small></span>
    {badge && <em className="aj-badge">{badge}</em>}
    {switchOn !== undefined && <span className={`aj-switch${switchOn ? " is-on" : ""}`} aria-hidden="true"><i /></span>}
    <ChevronRight size={20} className="aj-chev" aria-hidden="true" />
  </>;
  return href ? <a className="aj-row" href={href}>{body}</a> : <button type="button" className="aj-row" onClick={onClick} aria-label={switchOn !== undefined ? `${title}: ${switchOn ? "ligado" : "desligado"}. ${text}` : undefined}>{body}</button>;
}

function Head({ title, sub, onBack }) {
  return <header className="aj-head">
    {onBack && <button type="button" className="aj-back" onClick={onBack} aria-label="Voltar"><ArrowLeft size={22} aria-hidden="true" /></button>}
    <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
  </header>;
}

function Group({ title, children }) {
  return <section className="aj-group"><h2>{title}</h2><div className="aj-list">{children}</div></section>;
}

function PublicId({ user }) {
  const [id, setId] = useState(user?.publicId || "");
  const [shown, setShown] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (id) return undefined;
    let alive = true;
    api("/api/me").then((data) => { if (alive && data?.user?.publicId) setId(data.user.publicId); }).catch(() => undefined);
    return () => { alive = false; };
  }, [id]);
  async function copy() {
    try { await navigator.clipboard.writeText(id); setNote("ID copiado."); }
    catch { setShown(true); setNote("Não foi possível copiar; selecione e copie o ID."); }
    window.setTimeout(() => setNote(""), 2500);
  }
  return (
    <section className="aj-card aj-id">
      <span className="aj-id-label">Seu ID único</span>
      <div className="aj-id-row">
        <output className="aj-id-value" aria-label="Seu ID">{id ? (shown ? id : "FF-••••••••") : "Carregando..."}</output>
        <button type="button" className="aj-pill" disabled={!id} aria-pressed={shown} onClick={() => setShown((value) => !value)}>{shown ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}{shown ? "Ocultar" : "Mostrar"}</button>
        <button type="button" className={`aj-pill${note.startsWith("ID copiado") ? " is-ok" : ""}`} disabled={!id} onClick={copy}>{note.startsWith("ID copiado") ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}{note.startsWith("ID copiado") ? "Copiado" : "Copiar"}</button>
      </div>
      <small>Use para receber transferências. Não é senha e não dá acesso à sua conta.</small>
      {note && !note.startsWith("ID copiado") && <small role="status">{note}</small>}
    </section>
  );
}

function PasswordPage({ logout, onLogoutAll }) {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmation: "" });
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const saved = useSaved("password");
  const [message, setMessage] = useState("");
  const [hasPassword, setHasPassword] = useState(true); // conta só do Google (sem senha): "Criar senha", sem pedir a atual
  useEffect(() => { api("/api/me/password-status").then((data) => setHasPassword(data.hasPassword !== false)).catch(() => undefined); }, []);
  const toggle = () => setVisible((current) => !current);
  async function submit(event) {
    event.preventDefault();
    if (form.newPassword !== form.confirmation) return setMessage("As senhas não coincidem.");
    setLoading(true);
    setMessage("");
    try {
      const data = await api("/api/me/password", { method: "PATCH", body: JSON.stringify(hasPassword ? { currentPassword: form.currentPassword, newPassword: form.newPassword } : { newPassword: form.newPassword }) });
      setMessage(data.message);
      flashSaved("password", 1200);
      window.setTimeout(logout, 1200);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <section className="aj-card password-settings">
        <h2 className="aj-card-title"><LockKeyhole size={20} aria-hidden="true" />Senha</h2>
        {!hasPassword && <p>Sua conta entra pelo Google e ainda não tem senha. Crie uma para poder acessar a Administração e confirmar sua identidade.</p>}
        <form className="aj-form" onSubmit={submit}>
          {hasPassword && <PasswordInput id="current-password" label="Senha atual" value={form.currentPassword} onChange={(value) => setForm({ ...form, currentPassword: value })} visible={visible} toggle={toggle} autoComplete="current-password" />}
          <PasswordInput id="new-password-settings" label="Nova senha" value={form.newPassword} onChange={(value) => setForm({ ...form, newPassword: value })} visible={visible} toggle={toggle} autoComplete="new-password" />
          <PasswordInput id="confirm-password-settings" label="Confirmar nova senha" value={form.confirmation} onChange={(value) => setForm({ ...form, confirmation: value })} visible={visible} toggle={toggle} autoComplete="new-password" />
          <button className="aj-main" data-acao={acao(saved, loading)} disabled={loading || saved}>{saved ? "✓ Pronto" : loading ? (hasPassword ? "Alterando..." : "Criando...") : (hasPassword ? "Alterar senha" : "Criar senha")}</button>
        </form>
        {message && <div className="aj-status" role="status" aria-live="polite">{message}</div>}
      </section>
      <PasskeyCard hasPassword={hasPassword} />
      <section className="aj-card">
        <h2 className="aj-card-title"><MonitorSmartphone size={20} aria-hidden="true" />Sessões ativas</h2>
        <p>Encerra todas as sessões abertas, em qualquer aparelho.</p>
        <button type="button" className="aj-outline" onClick={onLogoutAll}><LogOut size={18} aria-hidden="true" />Sair de todos os dispositivos</button>
      </section>
    </>
  );
}

const pedidoDe = (plano) => ({ subject: `Quero o plano ${plano}`, message: `Olá! Quero passar para o plano ${plano}. Como faço?`, category: "QUESTION" });

function SupportPage({ user, pedido = "" }) {
  const [enabled, setEnabled] = useState(null);
  const [form, setForm] = useState(() => (pedido ? pedidoDe(pedido) : { subject: "", message: "", category: "QUESTION" }));
  const [tickets, setTickets] = useState([]);
  const PEDIDO = "Pedido preenchido. Confira e toque em Enviar chamado.";
  const [status, setStatus] = useState(pedido ? PEDIDO : "");
  const [sending, setSending] = useState(false);
  const sent = useSaved("support");
  const load = () => api("/api/support/me").then((data) => setTickets(data.tickets || [])).catch(() => undefined);
  useEffect(() => { api("/api/platform/config").then((c) => setEnabled(c.supportEnabled !== false)).catch(() => setEnabled(false)); load(); }, []);
  async function send(event) {
    event.preventDefault();
    setStatus("");
    setSending(true);
    try { await api("/api/support", { method: "POST", body: JSON.stringify(form) }); setForm({ subject: "", message: "", category: "QUESTION" }); flashSaved("support"); setStatus("Chamado enviado."); load(); }
    catch (error) { setStatus(error.message); }
    finally { setSending(false); }
  }
  return (
    <section className="aj-card">
      <h2 className="aj-card-title"><Headphones size={20} aria-hidden="true" />Fale conosco</h2>
      <p>Envie uma dúvida, problema ou sugestão diretamente para a equipe do FinanFlow.</p>
      {travado(user, "suporte")
        ? <div className="suporte-prioridade"><span><LockKeyhole size={18} aria-hidden="true" />Suporte prioritário: só no plano Premium</span><button type="button" disabled={!enabled} onClick={() => { setForm(pedidoDe("Premium")); setStatus(PEDIDO); }}>Quero o Premium</button></div>
        : user?.recursos?.suporte && <div className="suporte-prioridade is-on"><span><Check size={18} aria-hidden="true" />Suporte prioritário ativo: seu chamado entra na frente da fila</span></div>}
      {enabled === false && <p role="status">O envio de novos chamados está temporariamente desativado. Seus chamados anteriores continuam disponíveis.</p>}
      {status === PEDIDO && <p role="status"><strong>{status}</strong></p>}
      <form className="aj-form" onSubmit={send}>
        <fieldset disabled={!enabled}>
          <div className="aj-tipo" role="group" aria-label="Tipo do chamado">{[["QUESTION", "Dúvida"], ["PROBLEM", "Problema"], ["SUGGESTION", "Sugestão"]].map(([valor, rotulo]) => <button key={valor} type="button" aria-pressed={form.category === valor} className={form.category === valor ? "is-on" : ""} onClick={() => setForm({ ...form, category: valor })}>{rotulo}</button>)}</div>
          <input required maxLength={160} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Assunto" />
          <textarea required maxLength={3000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Conte o que aconteceu" />
          <button className="aj-main" data-acao={acao(sent, sending)} disabled={sending || sent}>{sent ? "✓ Pronto" : sending ? "Enviando..." : <><Send size={18} aria-hidden="true" />Enviar chamado</>}</button>
        </fieldset>
      </form>
      {status && status !== PEDIDO && <small role="status">{status}</small>}
      {tickets.length > 0 && <div className="aj-tickets">{tickets.slice(0, 5).map((t) => <span key={t._id}><strong>{t.subject}</strong><small>{t.status} · {new Date(t.createdAt).toLocaleDateString("pt-BR")}</small></span>)}</div>}
    </section>
  );
}

export function Config({ bloqueio, pedido, limparPedido, view = "hub", assistantAccess = false, onSecurity, logoutEverywhere, reserve, setReserve, saveReserve, user, setUser, firstName, email, coupleSpace, coupleReady, setActiveMenu, activeMode, activeSpaceId, notify, refreshSpaceData, leaveCoupleSpace, logout, resetSpaceData, deleteUserAccount, loading, installPrompt, isInstalled, installApp, accounts, transactions, replayTour, abrirRelatorio }) {
  const savedReserve = useSaved("reserve");
  const savedProfile = useSaved("profile");
  const root = view === "perfil" ? "perfil" : "hub";
  const [pedidoAberto] = useState(pedido);
  const [stack, setStack] = useState(pedido ? [root, "suporte"] : [root]);
  useEffect(() => { limparPedido?.(""); }, []); // o pedido vale uma vez: voltar aqui depois abre a lista normal
  const page = stack[stack.length - 1];
  const go = (next) => setStack((current) => [...current, next]);
  const back = () => (stack.length > 1 ? setStack((current) => current.slice(0, -1)) : setActiveMenu("Início"));
  const [confirmation, setConfirmation] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(() => user?.profilePhoto || "");
  const [pendingPhoto, setPendingPhoto] = useState("");
  const [profileMessage, setProfileMessage] = useState("");
  const [profileName, setProfileName] = useState(user?.name || firstName);
  const [history, setHistory] = useState([]);
  const [historyMessage, setHistoryMessage] = useState("");
  const [historyRow, setHistoryRow] = useState({ id: "", text: "" }); // resultado na linha tocada, não no fim da lista
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verificationLoading, setVerificationLoading] = useState(false);
  const photoInputRef = useRef(null);

  async function loadHistory() {
    if (!activeSpaceId) return;
    try { setHistory((await api(`/api/spaces/${activeSpaceId}/history`)).history || []); }
    catch (error) { setHistoryMessage(error.message); }
  }
  useEffect(() => { if (page === "historico") loadHistory(); }, [activeSpaceId, page]);

  // Lixeira: lançamentos excluídos (por você ou pelo assistente). Restaurar devolve o lançamento à lista.
  const [trash, setTrash] = useState(null);
  const [trashMessage, setTrashMessage] = useState("");
  const [restoring, setRestoring] = useState("");
  const [restoredId, setRestoredId] = useState("");
  async function loadTrash() {
    if (!activeSpaceId) return;
    try { setTrash((await api(`/api/spaces/${activeSpaceId}/trash`)).items || []); }
    catch (error) { setTrashMessage(error.message); setTrash([]); }
  }
  useEffect(() => { if (page === "lixeira") loadTrash(); }, [activeSpaceId, page]);
  async function restoreTrashItem(item) {
    setRestoring(item.id); setTrashMessage("");
    try {
      await api(`/api/spaces/${activeSpaceId}/history/${item.id}/restore`, { method: "POST" });
      setRestoredId(item.id);
      await new Promise((resolve) => setTimeout(resolve, 900));
      await Promise.all([loadTrash(), refreshSpaceData()]);
      notify("Lançamento restaurado. Ele voltou para a lista.");
    } catch (error) { notify(error.message); } // aviso flutuante: a lista pode ser longa
    finally { setRestoring(""); setRestoredId(""); }
  }

  async function restoreHistoryItem(item) {
    setHistoryRow({ id: "", text: "" });
    await api(`/api/spaces/${activeSpaceId}/history/${item._id}/restore`, { method: "POST" });
    setHistoryRow({ id: item._id, text: "Lançamento restaurado com sucesso." });
    await refreshSpaceData();
    window.setTimeout(loadHistory, 900); // o "✓ Pronto" aparece antes de a linha mudar
  }

  const [abrindo, setAbrindo] = useState(false);
  async function askDeleteAccount() {
    setAbrindo(true);
    // Conta só do Google não tem senha: o servidor confere se a pessoa entrou há pouco.
    const { hasPassword } = await api("/api/me/password-status").catch(() => ({}));
    setConfirmation({ eyebrow: "Exclusão definitiva", title: "Apagar sua conta?", description: "Seus dados individuais serão removidos e você sairá dos espaços compartilhados.", note: "Esta ação não pode ser desfeita.", confirmLabel: "Apagar minha conta", typeToConfirm: "APAGAR", askPassword: hasPassword !== false, action: deleteUserAccount });
    setAbrindo(false);
  }

  async function confirmDestructiveAction(password) {
    // A janela fica aberta enquanto trabalha: mostra "Aguarde...", o "✓ Pronto" e, se falhar, o erro.
    try { if (await confirmation.action(confirmation.askPassword ? password : undefined)) setConfirmation(null); }
    catch (error) { setConfirmation({ ...confirmation, error: error.message }); }
  }

  async function selectPhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 2_000_000) return setProfileMessage("Escolha uma imagem de até 2 MB.");
    try { setPendingPhoto(await resizeProfilePhoto(file)); setProfileMessage("Clique em Salvar para confirmar a foto."); }
    catch { setProfileMessage("Não foi possível preparar esta imagem."); }
  }

  async function saveProfile() {
    const nextPhoto = pendingPhoto || photoPreview;
    setProfileMessage("Salvando...");
    try {
      const data = await api("/api/me/profile", { method: "PATCH", body: JSON.stringify({ name: profileName.trim(), profilePhoto: nextPhoto }) });
      localStorage.removeItem("finanflow_profile_photo");
      localStorage.setItem("finanflow_user", JSON.stringify(data.user));
      // A resposta traz só nome e foto: o resto (plano, ID, tour visto) continua o que já estava.
      const novo = { ...user, name: data.user.name, profilePhoto: data.user.profilePhoto };
      setUser(novo);
      setPhotoPreview(data.user.profilePhoto || "");
      setPendingPhoto("");
      flashSaved("profile");
      setProfileMessage("Perfil salvo e compartilhado com seu espaço do casal.");
    } catch (error) { setProfileMessage(error.message); }
  }
  const savingProfile = profileMessage === "Salvando...";

  async function resendVerification() {
    setVerificationLoading(true);
    setVerificationMessage("");
    try { setVerificationMessage((await api("/api/auth/resend-verification", { method: "POST" })).message); }
    catch (error) { setVerificationMessage(error.message); }
    finally { setVerificationLoading(false); }
  }

  const [exportado, setExportado] = useState("");
  function exportData() {
    const payload = { exportedAt: new Date().toISOString(), space: activeMode, accounts, transactions, protectedAmount: reserve };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `finanflow-${today}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setExportado(`Arquivo ${anchor.download} baixado.`);
  }

  const visiblePhoto = pendingPhoto || photoPreview;
  const plan = { PREMIUM: "Conta Premium", PLUS: "Conta Plus" }[user?.planCode] || "";
  const coupleText = coupleReady ? "Espaço do casal ativo" : coupleSpace ? "Convite pendente" : "Compartilhe metas e gastos";
  const Face = ({ size = "large" }) => visiblePhoto ? <span className={`aj-avatar ${size}`}><img src={visiblePhoto} alt="Foto de perfil" /></span> : <span className={`aj-avatar ${size}`}><Avatar name={firstName} size="large" /></span>;
  const ProfileCard = ({ pencil = false }) => (
    <div className="aj-profile">
      <span className="aj-avatar-wrap">
        <Face />
        {pencil && <button type="button" className="aj-pencil" aria-label="Trocar foto" onClick={() => photoInputRef.current?.click()}><Pencil size={15} aria-hidden="true" /></button>}
      </span>
      <span className="aj-profile-text"><strong>{user?.name || firstName}</strong><small>{email}</small>{plan && <em className="aj-plan"><Crown size={14} aria-hidden="true" />{plan}</em>}</span>
    </div>
  );
  const input = <input ref={photoInputRef} className="visually-hidden" type="file" accept="image/*" onChange={selectPhoto} />;

  let content;
  if (page === "hub") {
    content = <>
      <Head title="Configurações" onBack={back} />
      <button type="button" className="aj-card aj-profile-card" onClick={() => setActiveMenu("Perfil")} aria-label="Abrir perfil"><ProfileCard /><ChevronRight size={20} className="aj-chev" aria-hidden="true" /></button>
      <Group title="Conta">
        <Row icon={UserRound} tone="navy" title="Perfil" text="Dados pessoais e foto" onClick={() => setActiveMenu("Perfil")} />
        <Row icon={ShieldCheck} tone="grey" title="Segurança" text="Senha, digital e dispositivos" onClick={() => go("seguranca")} />
        <Row icon={ShieldHalf} tone="gold" title="Proteção financeira" text="Valor mínimo que deve ficar livre" onClick={() => go("protecao")} />
        <Row icon={HeartHandshake} tone="lilac" title="Modo casal" text={coupleText} switchOn={Boolean(coupleReady)} onClick={() => setActiveMenu("Casal")} />
      </Group>
      <Group title="Preferências">
        <Row icon={BarChart3} tone="green" title="Relatórios inteligentes" text="Diário, semanal ou mensal, no seu horário" onClick={() => go("relatorios")} />
        <Row icon={Download} tone="blue" title="Aplicativo" text={isInstalled ? "FinanFlow instalado" : "Instalar na tela inicial"} onClick={() => go("app")} />
        <Row icon={Play} tone="gold" title="Tour" text="Conheça os recursos do app" badge="Novo" onClick={replayTour} />
        <Row icon={BookOpen} tone="navy" title="Manual" text="Passo a passo de cada tela do app" badge="Novo" onClick={() => go("manual")} />
        <Row icon={History} tone="grey" title="Histórico" text="Alterações e recuperação" onClick={() => go("historico")} />
        <Row icon={Trash2} tone="red" title="Lixeira" text="Lançamentos excluídos, com opção de restaurar" onClick={() => go("lixeira")} />
        {assistantAccess && <Row icon={LockKeyhole} tone="blue" title="Acesso do assistente" text="Chaves de leitura" onClick={() => go("assistente")} />}
      </Group>
      <Group title="Geral">
        <Row icon={Database} tone="green" title="Dados e conta" text="Exportar, privacidade e excluir" onClick={() => go("dados")} />
        <Row icon={Headphones} tone="blue" title="Suporte" text="Fale com a equipe" onClick={() => go("suporte")} />
      </Group>
      <p className="aj-foot">FinanFlow · Feito para você cuidar melhor do seu dinheiro</p>
    </>;
  } else if (page === "perfil") {
    content = <>
      <Head title="Perfil" sub="Gerencie seus dados e preferências" onBack={stack.length > 1 ? back : () => setActiveMenu("Configurações")} />
      <section className="aj-card aj-profile-card is-static">
        <ProfileCard pencil />
        {input}
      </section>
      {pendingPhoto && <div className="aj-card aj-photo-bar"><span>Nova foto escolhida.</span><button type="button" className="aj-main" data-acao={acao(false, savingProfile)} disabled={savingProfile} onClick={saveProfile}>{savingProfile ? "Salvando..." : "Salvar foto"}</button></div>}
      {profileMessage && <small className="aj-note" role="status">{profileMessage}</small>}
      <button type="button" className="aj-outline aj-edit" onClick={() => go("editar")}><Pencil size={18} aria-hidden="true" />Editar perfil</button>
      <Group title="Segurança">
        <Row icon={UserRound} tone="navy" title="Dados pessoais" text="Nome, e-mail e foto" onClick={() => go("editar")} />
        <Row icon={LockKeyhole} tone="gold" title="Senha e biometria" text="Altere sua senha e proteja o acesso" onClick={() => go("seguranca")} />
        {user?.isAdmin && onSecurity && <Row icon={ShieldCheck} tone="navy" title="Segundo fator" text={user.mfaEnabled ? "Ativo: gerencie seu autenticador" : "Proteja sua conta com um código extra"} onClick={onSecurity} />}
        <Row icon={EyeOff} tone="grey" title="Privacidade" text="Controle de dados e permissões" onClick={() => go("dados")} />
        <Row icon={Bell} tone="gold" title="Notificações" text="Lembretes de vencimento" onClick={() => go("notificacoes")} />
      </Group>
      <Group title="Suporte">
        <Row icon={Headphones} tone="gold" title="Fale conosco" text="Dúvidas, problemas e sugestões" onClick={() => go("suporte")} />
        <Row icon={FileText} tone="grey" title="Termos de uso e privacidade" text="Leia nossos termos e políticas" href="/termos" />
      </Group>
      <PublicId user={user} />
      <button type="button" className="aj-logout" onClick={() => setConfirmation({ eyebrow: "Sessão neste aparelho", title: "Sair da conta?", description: "Você será desconectado neste aparelho e terá de entrar de novo.", note: "Isso não apaga nenhum dado.", confirmLabel: "Sair", action: logout })}><LogOut size={20} aria-hidden="true" />Sair da conta</button>
      <p className="aj-foot">FinanFlow · Feito para você cuidar melhor do seu dinheiro</p>
    </>;
  } else if (page === "editar") {
    content = <>
      <Head title="Editar perfil" sub="Nome, foto e e-mail" onBack={back} />
      <section className="aj-card">
        <div className="aj-edit-photo"><Face />{input}<button type="button" className="aj-outline" onClick={() => photoInputRef.current?.click()}><Camera size={18} aria-hidden="true" />{visiblePhoto ? "Trocar foto" : "Adicionar foto"}</button>{visiblePhoto && <button type="button" className="aj-link-danger" onClick={() => { setPendingPhoto(""); setPhotoPreview(""); setProfileMessage("Clique em Salvar perfil para confirmar."); }}><Trash2 size={16} aria-hidden="true" />Remover foto</button>}</div>
        <div className="aj-form">
          <label>Seu nome<input value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={80} required /></label>
          <label>E-mail<input value={email || ""} readOnly /></label>
          <div className={`aj-verify ${user.emailVerified ? "is-ok" : ""}`}>{user.emailVerified ? <><Check size={18} aria-hidden="true" /><span><strong>E-mail confirmado</strong><small>Sua conta está protegida por um e-mail verificado.</small></span></> : <><ShieldCheck size={18} aria-hidden="true" /><span><strong>Confirme seu e-mail</strong><small>Você precisa confirmar o e-mail para liberar todos os recursos.</small></span><button type="button" className="aj-pill" disabled={verificationLoading} onClick={resendVerification}>{verificationLoading ? "Enviando..." : "Reenviar"}</button></>}</div>
          {verificationMessage && <small role="status">{verificationMessage}</small>}
          <p>Use uma foto sua para personalizar a conta. Nome e e-mail permanecem vinculados ao seu acesso.</p>
          <button type="button" className="aj-main" data-acao={acao(savedProfile, profileMessage === "Salvando...")} disabled={profileMessage === "Salvando..."} onClick={saveProfile}>{savedProfile ? "✓ Pronto" : profileMessage === "Salvando..." ? "Salvando..." : "Salvar perfil"}</button>
          {profileMessage && <small className="aj-note" role="status">{profileMessage}</small>}
        </div>
      </section>
    </>;
  } else if (page === "seguranca") {
    content = <>
      <Head title="Segurança" sub="Senha, digital e dispositivos conectados" onBack={back} />
      <PasswordPage logout={logout} onLogoutAll={() => setConfirmation({ eyebrow: "Segurança da conta", title: "Sair de todos os dispositivos?", description: "Sua conta será desconectada em todos os aparelhos e navegadores, inclusive neste. Você terá de entrar de novo com e-mail e senha.", note: "Isso não apaga nenhum dado. Use se perdeu um aparelho ou entrou em um computador de outra pessoa.", confirmLabel: "Sair de todos", action: logoutEverywhere })} />
    </>;
  } else if (page === "protecao") {
    content = <>
      <Head title="Proteção financeira" sub="Seu colchão de segurança" onBack={back} />
      <section className="aj-card aj-protect">
        {activeMode === "couple" ? <>
          <h2 className="aj-card-title"><ShieldHalf size={20} aria-hidden="true" />Proteção total do casal: {money(reserve)}</h2>
          <p>Este valor é a soma da proteção individual das duas pessoas. Para alterar a sua parte, volte ao Meu espaço e ajuste o limite individual.</p>
        </> : <>
          <h2 className="aj-card-title"><ShieldHalf size={20} aria-hidden="true" />Limite mínimo protegido</h2>
          <p>Defina um valor mínimo que deve ficar livre para garantir sua segurança financeira.</p>
          <label className="aj-field">Valor mínimo que deve ficar livre<MoneyInput value={reserve} onValue={(v) => setReserve(Number(v || 0))} /></label>
          <button type="button" disabled={loading} className="aj-main" data-acao={acao(savedReserve, loading)} onClick={saveReserve}>{savedReserve ? "✓ Pronto" : loading ? "Salvando..." : "Salvar proteção"}</button>
        </>}
      </section>
    </>;
  } else if (page === "app") {
    content = <>
      <Head title="Aplicativo" sub="Use o FinanFlow como um app" onBack={back} />
      <section className="aj-card">
        <h2 className="aj-card-title"><Download size={20} aria-hidden="true" />{isInstalled ? "FinanFlow instalado" : "Instalar FinanFlow"}</h2>
        <p>Tenha o FinanFlow sempre à mão e gerencie suas finanças de qualquer lugar.</p>
        <button type="button" className="aj-main" disabled={isInstalled || !installPrompt} onClick={installApp}><Download size={18} aria-hidden="true" />{isInstalled ? "Aplicativo instalado" : "Instalar aplicativo"}</button>
        {!isInstalled && !installPrompt && <small className="aj-note">Este navegador não instala pelo botão. Abra o menu do navegador e toque em “Adicionar à tela inicial”.</small>}
      </section>
    </>;
  } else if (page === "historico") {
    content = <>
      <Head title="Histórico" sub="Quem alterou os dados e recuperação" onBack={back} />
      <section className="aj-card">
        <p>Veja quem alterou os dados. Lançamentos apagados podem ser recuperados por aqui.</p>
        <div className="aj-history">
          {history.slice(0, 10).map((item) => <div key={item._id}><span><strong>{item.summary}</strong><small>{item.actor ? WHO[item.actor.kind] : item.userName} • {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}</small></span>{item.canRestore && <BotaoAcao className="aj-pill" fazendo="Restaurando..." fazer={() => restoreHistoryItem(item)} onErro={(text) => setHistoryRow({ id: item._id, text })}>Restaurar</BotaoAcao>}{historyRow.id === item._id && <small className="aj-note" role="status">{historyRow.text}</small>}</div>)}
          {!history.length && <small>Nenhuma alteração registrada ainda.</small>}
        </div>
        {historyMessage && <small className="aj-note" role="status">{historyMessage}</small>}
      </section>
    </>;
  } else if (page === "lixeira") {
    content = <>
      <Head title="Lixeira" sub="Nada some de vez: restaure o que precisar" onBack={back} />
      <section className="aj-card">
        <p>Lançamentos excluídos ficam aqui. Você vê quem excluiu: você, a outra pessoa do casal ou o assistente.</p>
        <div className="aj-trash">
          {trash === null && <small>Carregando...</small>}
          {trash?.map((item) => <div key={item.id} className="aj-trash-item">
            <span><TituloComSimbolo item={item}>{item.count > 1 ? ` (+${item.count - 1})` : ""}</TituloComSimbolo><small>{item.amount !== undefined ? `${money(item.amount)} · ` : ""}{item.date ? `${item.date.split("-").reverse().join("/")} · ` : ""}{item.category || ""}</small><small className={`aj-who is-${item.deletedBy.kind}`}>Excluído por {WHO[item.deletedBy.kind]}{item.deletedBy.kind === "assistente" && item.deletedBy.name ? ` (${item.deletedBy.name})` : ""} · {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.deletedAt))}</small></span>
            <button type="button" className="aj-pill" disabled={Boolean(restoring)} data-acao={restoredId === item.id ? "done" : restoring === item.id ? "working" : undefined} onClick={() => restoreTrashItem(item)}>{restoredId === item.id ? "✓ Pronto" : restoring === item.id ? "Restaurando..." : "Restaurar"}</button>
          </div>)}
          {trash?.length === 0 && <small>A lixeira está vazia.</small>}
        </div>
        {trashMessage && <small className="aj-note" role="status">{trashMessage}</small>}
      </section>
    </>;
  } else if (page === "relatorios") {
    content = <>
      <Head title="Relatórios inteligentes" sub="O fechamento das suas contas, sem você pedir" onBack={back} />
      {travado(user, "relatorios") ? <Bloqueio {...bloqueio} onInicio={undefined} recurso="relatorios" /> : <Suspense fallback={null}><RelatoriosConfig api={api} admin={Boolean(user?.isAdmin)} isInstalled={isInstalled} onInstalar={() => go("app")} abrirRelatorio={abrirRelatorio} /></Suspense>}
    </>;
  } else if (page === "assistente") {
    content = <>
      <Head title="Acesso do assistente" sub="Chaves de leitura para o seu assistente" onBack={back} />
      {travado(user, "assistente") ? <Bloqueio {...bloqueio} onInicio={undefined} recurso="assistente" /> : <Suspense fallback={null}><AssistantAccess api={api} hasCouple={Boolean(coupleSpace)} /></Suspense>}
    </>;
  } else if (page === "dados") {
    content = <>
      <Head title="Dados e privacidade" sub="Seus dados são seus" onBack={back} />
      {exportado && <div className="aj-status" role="status">{exportado}</div>}
      <div className="aj-list aj-actions">
        <Row icon={FileDown} tone="green" title="Exportar dados" text="Baixe seus dados financeiros" onClick={exportData} />
        <Row icon={FileText} tone="grey" title="Política de Privacidade" text="Como tratamos seus dados" href="/privacidade" />
        <Row icon={LogOut} tone="blue" title="Sair da conta" text="Encerre sua sessão neste dispositivo" onClick={() => setConfirmation({ eyebrow: "Sessão neste aparelho", title: "Sair da conta?", description: "Você será desconectado neste aparelho e terá de entrar de novo.", note: "Isso não apaga nenhum dado.", confirmLabel: "Sair", action: logout })} />
        <button type="button" className="aj-row is-danger" disabled={loading} onClick={() => setConfirmation({ eyebrow: "Recomeçar este espaço", title: "Zerar dados financeiros?", description: "Todos os lançamentos e saldos cadastrados neste espaço serão apagados.", note: "Seu acesso, configurações e outros espaços continuarão preservados.", confirmLabel: "Zerar dados", typeToConfirm: "ZERAR", action: resetSpaceData })}><span className="aj-icon aj-i-red" aria-hidden="true"><Database size={22} /></span><span className="aj-row-text"><strong>Zerar dados financeiros</strong><small>Remove lançamentos e saldos.</small></span><ChevronRight size={20} className="aj-chev" aria-hidden="true" /></button>
        <button type="button" className="aj-row is-danger" disabled={loading || abrindo} onClick={askDeleteAccount}><span className="aj-icon aj-i-red" aria-hidden="true"><Trash2 size={22} /></span><span className="aj-row-text"><strong>Apagar conta</strong><small>{abrindo ? "Abrindo..." : "Ação irreversível."}</small></span><ChevronRight size={20} className="aj-chev" aria-hidden="true" /></button>
      </div>
    </>;
  } else if (page === "notificacoes") {
    content = <>
      <Head title="Notificações" sub="Lembretes de vencimento" onBack={back} />
      <section className="aj-card">
        <h2 className="aj-card-title"><Bell size={20} aria-hidden="true" />Como os avisos funcionam</h2>
        <p>Ao criar uma despesa pendente você escolhe quantos dias antes quer ser lembrado. Ao abrir o app, o resumo dos vencimentos do dia aparece na tela.</p>
        <button type="button" className="aj-main" onClick={() => setActiveMenu("Lançamentos")}>Ver lançamentos<ArrowRight size={18} aria-hidden="true" /></button>
      </section>
    </>;
  } else if (page === "manual") {
    content = <>
      <Head title="Manual" sub="Passo a passo de cada tela, sem sair do app" onBack={back} />
      <Suspense fallback={null}><Manual onFechar={back} /></Suspense>
    </>;
  } else if (page === "suporte") {
    content = <>
      <Head title="Suporte" sub="Estamos aqui para ajudar" onBack={back} />
      <SupportPage user={user} pedido={pedidoAberto} />
    </>;
  }

  return (
    <section className="aj" aria-label={view === "perfil" ? "Perfil" : "Configurações"}>
      <div className="aj-page" key={page}>{content}</div>
      {confirmation && <ConfirmationModal confirmation={confirmation} loading={loading} close={() => setConfirmation(null)} confirm={confirmDestructiveAction} />}
    </section>
  );
}

// Conferido com o servidor (spaceViewIds): no modo casal os dois espaços individuais aparecem inteiros para os dois.
const AVISO_CASAL = "Depois do aceite, cada um vê os lançamentos individuais, inclusive os antigos, as contas e saldos, as metas e os planos do outro.";
const SHARE_FEATURES = [
  { icon: Wallet, tone: "gold", title: "Saldo compartilhado", text: "Vejam o financeiro de vocês juntos" },
  { icon: BarChart3, tone: "blue", title: "Metas em comum", text: "Definam objetivos e acompanhem o progresso" },
  { icon: ShieldCheck, tone: "lilac", title: "Mais transparência", text: "Transações e gastos sempre visíveis" },
];

export function Casal({ user, coupleSpace, coupleReady, coupleInvite, createCouple, leaveCoupleSpace, refreshCoupleStatus, setMessage, firstName, loading, setActiveMenu }) {
  const [partnerName, setPartnerName] = useState("");
  const [asking, setAsking] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [copied, setCopied] = useState(false);
  const code = coupleInvite?.code || "";
  const link = code ? `${window.location.origin}/convite-casal?code=${code}&from=${encodeURIComponent(firstName)}` : "";
  const whatsappText = encodeURIComponent(`Entre no nosso FinanFlow Casal: ${link}`);
  const mine = Avatar({ name: user?.name || firstName, photo: user?.profilePhoto });
  const partner = (coupleSpace?.members || []).find((member) => String(member.id) !== String(user?.id || user?._id));

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyLink() {
    try { await navigator.clipboard.writeText(link); setCopied(true); }
    catch { setMessage("Não foi possível copiar automaticamente. Selecione o link acima."); }
  }

  const title = coupleReady ? "Espaço do casal ativo" : coupleSpace ? "Convite do casal pendente" : "Modo casal ainda não criado";
  return (
    <section className="aj aj-casal" aria-label="Espaço do casal">
      <div className="aj-page">
        <header className="aj-head aj-head-big">
          {setActiveMenu && <button type="button" className="aj-back" onClick={() => setActiveMenu("Início")} aria-label="Voltar"><ArrowLeft size={22} aria-hidden="true" /></button>}
          <div><h1>Espaço do casal <Heart size={26} className="aj-heart" aria-hidden="true" /></h1><p>Planejem juntos, conquistem juntos.<br />Suas finanças em sintonia, em um só lugar.</p></div>
        </header>
        <div className="aj-hero">
          <span className="aj-pair" aria-hidden="true">
            <span className="aj-ring">{mine}</span>
            <span className={`aj-ring is-partner${partner ? "" : " is-empty"}`}>{partner ? <Avatar name={partner.name || partner.firstName} photo={partner.profilePhoto} /> : "--"}</span>
            <span className="aj-heart-badge"><Heart size={16} fill="currentColor" /></span>
          </span>
          {partner && <span className="aj-names">{user?.name || firstName} <Heart size={12} aria-hidden="true" /> {partner.name || partner.firstName}</span>}
          <h2>{coupleReady ? "Vocês estão juntos" : "Juntos é mais fácil"}</h2>
          <p>{title === "Modo casal ainda não criado" ? "Compartilhe saldos, acompanhe gastos e avance nas metas do casal em tempo real." : coupleReady ? "O espaço compartilhado está disponível para as duas pessoas." : "O espaço só libera lançamentos compartilhados depois que a outra pessoa aceitar."}</p>
        </div>
        <div className="aj-list">{SHARE_FEATURES.map(({ icon, tone, title: t, text }) => <div className="aj-row is-static" key={t}><span className={`aj-icon ${TONES[tone]}`} aria-hidden="true">{(() => { const I = icon; return <I size={22} />; })()}</span><span className="aj-row-text"><strong>{t}</strong><small>{text}</small></span><ChevronRight size={20} className="aj-chev" aria-hidden="true" /></div>)}</div>

        {coupleSpace && <button type="button" className="aj-logout" disabled={loading} onClick={() => setConfirmation(coupleReady ? { eyebrow: "Espaço do casal", title: "Sair do espaço compartilhado?", description: "O vínculo termina para as duas pessoas: vocês deixam de ver e alterar os dados compartilhados. Seus dados individuais continuam preservados.", note: "Se quiserem voltar a compartilhar, é só criar um novo convite.", confirmLabel: "Sair do espaço", action: leaveCoupleSpace } : { eyebrow: "Espaço do casal", title: "Sair do espaço compartilhado?", description: "O convite pendente será cancelado e o espaço compartilhado será encerrado. Seus dados individuais continuam preservados.", note: "Depois você pode criar um novo convite quando quiser.", confirmLabel: "Sair do espaço", action: leaveCoupleSpace })}><LogOut size={18} aria-hidden="true" />Sair do espaço compartilhado</button>}
        {coupleSpace && !coupleReady && <button type="button" className="aj-cta is-wait" disabled><span><span className="cg-mini" aria-hidden="true" />Aguardando aceite</span><i><ArrowRight size={20} aria-hidden="true" /></i></button>}
        {!coupleSpace && !asking && <button type="button" className="aj-cta" onClick={() => setAsking(true)}><span>Criar convite do casal</span><i><ArrowRight size={20} aria-hidden="true" /></i></button>}

        {(asking || (coupleSpace && !coupleInvite && !coupleReady)) && !coupleReady && (
          <section className="aj-card aj-invite-form">
            <h2 className="aj-card-title"><UserPlus size={20} aria-hidden="true" />{coupleSpace ? "Gerar novo link" : "Convidar parceiro(a)"}</h2>
            {!coupleSpace && <label className="aj-field">Nome da outra pessoa<input value={partnerName} onChange={(event) => setPartnerName(event.target.value)} placeholder="Ex: Ana" maxLength={80} /></label>}
            <p>{AVISO_CASAL}</p>
            <button type="button" className="aj-main" disabled={loading || (!coupleSpace && !partnerName.trim())} onClick={() => createCouple(partnerName)}>{loading ? "Criando..." : coupleSpace ? "Gerar novo link" : "Criar convite do casal"}</button>
          </section>
        )}

        {coupleSpace && !coupleReady && (
          <button type="button" className="aj-outline" disabled={loading} onClick={() => refreshCoupleStatus()}><UserPlus size={18} aria-hidden="true" />{loading ? "Verificando..." : "Verificar aceite"}</button>
        )}

        {coupleSpace && coupleInvite && !coupleReady && (
          <section className="aj-card aj-invite">
            <h2 className="aj-card-title"><Gift size={20} aria-hidden="true" />Convide seu parceiro(a)</h2>
            <p>Compartilhe este convite com a outra pessoa. {AVISO_CASAL}</p>
            <div className="aj-link"><span>{link}</span><button type="button" onClick={copyLink} aria-label="Copiar link">{copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}</button></div>
            <small>Código: {code}</small>
            <button type="button" className="aj-main" onClick={copyLink}><Send size={18} aria-hidden="true" />{copied ? "Link copiado" : "Copiar link de convite"}</button>
            <button type="button" className="aj-outline" onClick={() => window.open(`https://wa.me/?text=${whatsappText}`, "_blank", "noopener,noreferrer")}>Enviar WhatsApp</button>
          </section>
        )}
        <p className="aj-foot">Só quem criou um lançamento pode editar, confirmar o pagamento ou excluir.</p>
      </div>
      {confirmation && <ConfirmationModal confirmation={confirmation} loading={loading} close={() => setConfirmation(null)} confirm={async () => { await confirmation.action(); setConfirmation(null); }} />}
    </section>
  );
}
