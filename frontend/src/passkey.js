import { platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api, readStoredUser } from "./app-shared.js";
import { marcarAtiva } from "./digital-oferta.js";

// Digital ou Face ID (passkey). Só entra em telas carregadas sob demanda: Entrada, Configurações e a pergunta da primeira entrada.
const send = (path, body) => api(path, { method: "POST", body: JSON.stringify(body) });

export const passkeyAvailable = () => platformAuthenticatorIsAvailable().catch(() => false);

export async function enterWithPasskey(remember) {
  const optionsJSON = await send("/api/auth/passkey/options", {});
  const data = await send("/api/auth/passkey/login", { response: await startAuthentication({ optionsJSON }), remember });
  marcarAtiva(data.user.id, data.passkeyId || true);
  return data;
}

// Sem senha, o servidor só aceita quem entrou há menos de 15 minutos.
export async function addPasskey(password) {
  const pessoa = readStoredUser()?.id;
  const optionsJSON = await send("/api/me/passkeys/options", { password });
  try {
    const { item } = await send("/api/me/passkeys", { response: await startRegistration({ optionsJSON }) });
    marcarAtiva(pessoa, item.id);
    return item;
  } catch (error) {
    if (error.name === "InvalidStateError") marcarAtiva(pessoa, true); // o aparelho já tem uma digital desta conta
    throw error;
  }
}
