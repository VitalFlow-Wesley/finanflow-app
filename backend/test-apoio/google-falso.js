// Apoio dos testes (node --import): troca só a conversa com o Google. O "code" do retorno é o próprio perfil, em base64url.
// O resto do caminho (estado no cookie, conta, sessão) é o do servidor de verdade.
import { OAuth2Client } from "google-auth-library";

OAuth2Client.prototype.getToken = async ({ code }) => ({ tokens: { id_token: code } });
OAuth2Client.prototype.verifyIdToken = async ({ idToken }) => ({ getPayload: () => JSON.parse(Buffer.from(idToken, "base64url").toString("utf8")) });
