import { platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api } from "./app-shared.js";

// Digital ou Face ID (passkey). Só entra em telas carregadas sob demanda: Entrada e Configurações.
const send = (path, body) => api(path, { method: "POST", body: JSON.stringify(body) });

export const passkeyAvailable = () => platformAuthenticatorIsAvailable().catch(() => false);

export async function enterWithPasskey(remember) {
  const optionsJSON = await send("/api/auth/passkey/options", {});
  return send("/api/auth/passkey/login", { response: await startAuthentication({ optionsJSON }), remember });
}

export async function addPasskey(password) {
  const optionsJSON = await send("/api/me/passkeys/options", { password });
  return (await send("/api/me/passkeys", { response: await startRegistration({ optionsJSON }) })).item;
}
