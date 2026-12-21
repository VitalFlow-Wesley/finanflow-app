import { useState } from "react";

// Peças do visual da Administração (Modelo 2B): foto/iniciais, selo, linha de lista e textos em português.
const CORES = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#0d9488", "#4f46e5", "#0891b2", "#be123c"];
export const corDe = (texto = "") => {
  let h = 0;
  for (const c of String(texto)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length];
};
export const iniciais = (nome = "") => {
  const p = String(nome).trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "F";
  return ((p[0][0] || "") + (p.length > 1 ? p[p.length - 1][0] : p[0][1] || "")).toUpperCase();
};

// Foto de perfil redonda; sem foto (ou foto que falhou) cai para as iniciais coloridas, nunca imagem quebrada.
export function Foto({ user, nome, grande = false }) {
  const src = user?.profilePhoto || "";
  const quem = nome ?? user?.name ?? "";
  const [falhou, setFalhou] = useState("");
  const mostra = Boolean(src) && falhou !== src;
  return (
    <span className={`ad-foto${grande ? " grande" : ""}`} style={{ "--cor": corDe(quem || user?.email) }} data-foto={mostra ? "sim" : "nao"}>
      {mostra ? <img src={src} alt={`Foto de ${quem || "usuário"}`} onError={() => setFalhou(src)} /> : <b aria-hidden="true">{iniciais(quem)}</b>}
    </span>
  );
}

export const Selo = ({ tom = "azul", children }) => <em className={`ad-selo ${tom}`}>{children}</em>;

// Uma linha limpa de lista: bolinha (foto, iniciais ou ícone), título, explicação curta e selo à direita.
export function Linha({ lead, titulo, sub, selo, tom, onClick, children, as: Tag = "div", ...resto }) {
  return (
    <Tag className="ad-linha" onClick={onClick} {...resto}>
      <span className="ad-linha-lead">{lead}</span>
      <span className="ad-linha-texto">
        <strong>{titulo}</strong>
        {sub && <small>{sub}</small>}
      </span>
      {selo && <Selo tom={tom}>{selo}</Selo>}
      {children}
    </Tag>
  );
}

// Bolinha com ícone próprio do item.
export const Bolinha = ({ tom = "azul", children }) => <span className={`ad-bolinha ${tom}`}>{children}</span>;

const rotulo = (t) => String(t).charAt(0) + String(t).slice(1).toLowerCase();
// Número de apoio em linha (não vira cartão colorido).
export const Numero = ({ nome, valor, dica }) => (
  <div className="ad-num" data-num={nome}>
    <span>{dica ? <>{rotulo(nome)}<small>{dica}</small></> : rotulo(nome)}</span>
    <strong>{valor ?? 0}</strong>
  </div>
);

export const PLANO = { FREE: "Gratuito", PLUS: "Plus", PREMIUM: "Premium" };
export const planoNome = (codigo) => PLANO[codigo] || codigo || "—";
export const FUNCAO = { USER: "Usuário", ADMIN: "Administrador", SUPER_ADMIN: "Super administrador" };
export const funcaoNome = (r) => FUNCAO[r] || "Usuário";

// mesma regra do servidor (admin-dashboard.js): teste ativo e ainda não vencido
export const testeValido = (u) => u.accessStatus === "trial" && u.trialStatus === "ACTIVE" && !!u.trialEndsAt && new Date(u.trialEndsAt).getTime() > Date.now();

export const estadoCliente = (u) => {
  if (u.accessStatus === "blocked") return ["Bloqueado", "vermelho"];
  if (u.accessStatus === "trial") return testeValido(u) ? ["Em teste", "amarelo"] : ["Teste vencido", "vermelho"];
  return ["Ativo", "verde"];
};

const ACOES = {
  block: "Cliente bloqueado",
  unblock: "Cliente desbloqueado",
  sessions: "Sessões encerradas",
  role: "Função alterada",
  trial: "Teste grátis ajustado",
  end_trial: "Teste grátis encerrado",
  plan: "Plano de cortesia liberado",
  password_recovery: "Recuperação de senha enviada",
  note_created: "Nota interna criada",
  user_deleted: "Conta excluída",
  coupon_created: "Cupom criado",
  coupon_updated: "Cupom atualizado",
  coupon_activated: "Cupom ativado",
  coupon_disabled: "Cupom desativado",
  coupon_duplicated: "Cupom duplicado",
  coupon_deleted: "Cupom excluído",
  coupon_redeemed: "Cupom resgatado",
  subscription_created: "Assinatura criada",
  subscription_updated: "Assinatura atualizada",
  ticket_updated: "Chamado atualizado",
  config_updated: "Configuração atualizada",
};
const OBJETOS = { Plan: "Plano", Announcement: "Aviso", FeatureFlag: "Recurso" };
const VERBOS = { created: "criado", updated: "atualizado", deleted: "excluído" };
export function acaoNome(acao = "") {
  if (ACOES[acao]) return ACOES[acao];
  const m = /^([A-Za-z]+)_(created|updated|deleted)$/.exec(acao);
  if (m && OBJETOS[m[1]]) return `${OBJETOS[m[1]]} ${VERBOS[m[2]]}`;
  return "Ação administrativa";
}

export const STATUS_CHAMADO = { OPEN: ["Aberto", "amarelo"], IN_PROGRESS: ["Em atendimento", "azul"], RESOLVED: ["Resolvido", "verde"], CLOSED: ["Fechado", "cinza"] };
