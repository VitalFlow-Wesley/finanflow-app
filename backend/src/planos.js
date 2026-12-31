// Travas por plano: fonte única da tabela aprovada em 31/12/2026. O servidor barra por aqui e a tela recebe o mesmo mapa em user.recursos.
// Lançamentos, contas e casal são de todos os planos e por isso não aparecem na lista.
import { canAccessAdmin, effectiveRole, trialExpired } from "./admin-policy.js";

const ORDEM = ["FREE", "PLUS", "PREMIUM"];
export const RECURSOS = {
  relatorios: { minimo: "PLUS", nome: "Relatórios completos e exportação" },
  planejamento: { minimo: "PLUS", nome: "Planejamento e “Posso comprar?”" },
  assistente: { minimo: "PLUS", nome: "Assistente" },
  extrato: { minimo: "PLUS", nome: "Importar extrato" },
  multiconta: { minimo: "PLUS", nome: "Mais de uma conta" },
  cartoes: { minimo: "PLUS", nome: "Vários cartões" },
  suporte: { minimo: "PREMIUM", nome: "Suporte prioritário" },
};

// Plano que vale agora. Administrador e teste vigente não têm trava; cortesia e assinatura valem pelo plano concedido.
export function planoEfetivo(user, adminEmails = new Set(), now = new Date()) {
  if (canAccessAdmin(effectiveRole(user, adminEmails))) return "PREMIUM";
  const emTeste = user?.accessStatus === "trial" || user?.trialStatus === "ACTIVE";
  if (emTeste && user.trialEndsAt && new Date(user.trialEndsAt) > now) return "PREMIUM";
  // Teste que acabou não deixa o plano do teste para trás (ex.: conta bloqueada durante o teste e desbloqueada depois).
  if (user?.accessStatus === "trial" && user.trialEndsAt || trialExpired(user, now) && !["COURTESY", "SUBSCRIPTION"].includes(user.accessOrigin)) return "FREE";
  return ORDEM.includes(user?.planCode) ? user.planCode : "FREE";
}

export const recursoLiberado = (user, recurso, adminEmails, now) => ORDEM.indexOf(planoEfetivo(user, adminEmails, now)) >= ORDEM.indexOf(RECURSOS[recurso].minimo);
export const recursosDe = (user, adminEmails, now) => Object.fromEntries(Object.keys(RECURSOS).map((recurso) => [recurso, recursoLiberado(user, recurso, adminEmails, now)]));

// Resposta 403 de toda trava: o código não muda; a frase diz o que está travado e em qual plano libera.
export function recusaDePlano(recurso) {
  const { minimo, nome } = RECURSOS[recurso];
  return { code: "PLAN_REQUIRED", recurso, planoMinimo: minimo, message: `${nome}: disponível ${minimo === "PLUS" ? "nos planos Plus e Premium" : "no plano Premium"}.` };
}

// Vem depois do auth (que já traz o papel efetivo). Excluir continua aberto: ninguém fica preso com um dado que é seu.
export const exigirPlano = (recurso) => (req, res, next) => (req.method === "DELETE" || recursoLiberado(req.user, recurso) ? next() : res.status(403).json(recusaDePlano(recurso)));
