// Consentimento (LGPD) para o assistente, por enviar dados financeiros a um serviço de terceiros.
// RASCUNHO para o dono do produto aprovar; revisão jurídica recomendada antes de liberar a terceiros.
// Mudou o texto? Aumente a versão: todos precisam aceitar de novo.
export const ASSISTANT_CONSENT_VERSION = "2026-12-06";

export const ASSISTANT_CONSENT_TEXT = Object.freeze([
  { title: "O que o assistente faz", body: "Responde perguntas sobre as suas finanças no FinanFlow (saldo, gastos, contas, simulações de compra) usando os dados do espaço que você está vendo. Ele só consulta: não cria, altera nem apaga nada." },
  { title: "O que é enviado", body: "A sua pergunta, as últimas mensagens da conversa e os resultados das consultas necessárias, como totais e uma lista de lançamentos com data, descrição, valor, categoria e nome da conta. Não enviamos sua senha, e-mail, foto, nem as observações dos lançamentos. No modo casal, valem os mesmos dados que o app já mostra para você nessa visão." },
  { title: "Para quem", body: "O texto é processado pela Anthropic, empresa que desenvolve o Claude, em servidores que podem ficar fora do Brasil. A Anthropic atua como prestadora do serviço de inteligência artificial para o FinanFlow." },
  { title: "O que guardamos", body: "Não guardamos o conteúdo das suas conversas. Guardamos apenas um registro técnico de uso (data, quais consultas foram feitas, quantidade de tokens e custo estimado), por até 180 dias, para controle de custo e segurança." },
  { title: "Limites", body: "As respostas são geradas por inteligência artificial e podem conter erros: confira os números importantes na tela do app. Não é aconselhamento financeiro, jurídico ou tributário." },
  { title: "Seus direitos", body: "O uso é opcional. Você pode revogar este consentimento quando quiser, e o assistente deixa de funcionar para você. Como as conversas não ficam guardadas, não há histórico a apagar." }
]);

export function consentState(user) {
  const accepted = Boolean(user?.assistantConsentAt) && user?.assistantConsentVersion === ASSISTANT_CONSENT_VERSION;
  return {
    accepted,
    acceptedAt: accepted ? user.assistantConsentAt : null,
    version: ASSISTANT_CONSENT_VERSION,
    outdated: Boolean(user?.assistantConsentAt) && !accepted
  };
}
