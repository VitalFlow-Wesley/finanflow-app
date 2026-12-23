// O navegador responde em inglês e do mesmo jeito para "cancelou" e "não tem digital": a mensagem cobre os dois.
export function passkeyMessage(error, moment) {
  const login = moment === "login";
  if (error.name === "Error") return error.message; // veio da nossa API, já em português
  if (error.name === "InvalidStateError") return "Este aparelho já está ativado.";
  if (error.name === "SecurityError") return "A digital não funciona neste endereço do site.";
  if (["NotAllowedError", "AbortError"].includes(error.name)) return login ? "Nenhuma digital foi usada. Se ainda não ativou neste aparelho, entre do jeito de sempre e ative em Configurações → Segurança." : "A digital não foi ativada. Toque em Ativar para tentar de novo.";
  return login ? "Não foi possível ler a digital. Entre com e-mail ou Google." : "Não foi possível ativar a digital neste aparelho.";
}
