import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { chaveParaBytes, desligarAparelho, enviarTeste, estadoPush, ligarAparelho, pedirPermissao, sincronizarAparelho } from "./relatorio-push.js";

function aparelho({ permissao = "default", resposta = "granted", sub = null } = {}) {
  const estado = { sub, chamadas: [], cancelado: false };
  const nova = (endpoint) => ({ endpoint, toJSON: () => ({ endpoint, keys: { p256dh: "a", auth: "b" } }), unsubscribe: async () => { estado.cancelado = true; estado.sub = null; return true; } });
  if (sub) estado.sub = nova(sub);
  globalThis.window = { Notification: {}, PushManager: {} };
  globalThis.Notification = { permission: permissao, requestPermission: async () => (Notification.permission = resposta) };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: async () => estado.sub, subscribe: async (opcoes) => { if (estado.recusa && estado.sub) throw new Error("InvalidStateError"); estado.opcoes = opcoes; return (estado.sub = nova("https://push/novo")); } } }) } } });
  estado.api = async (caminho, opcoes) => { estado.chamadas.push([opcoes.method, caminho, JSON.parse(opcoes.body)]); return { registrado: true }; };
  return estado;
}
afterEach(() => { delete globalThis.window; delete globalThis.Notification; delete globalThis.navigator; });
const chave = "BPub-chave_teste";

test("estado do aviso: cada situação tem o seu nome e nenhuma quebra", async () => {
  aparelho();
  assert.equal(await estadoPush({ chave: null, instalado: true }), "servidor");
  assert.equal(await estadoPush({ chave, instalado: false }), "instalar");
  assert.equal(await estadoPush({ chave, instalado: true }), "desligado");
  aparelho({ permissao: "denied" }); assert.equal(await estadoPush({ chave, instalado: true }), "negado");
  aparelho({ permissao: "granted", sub: "https://push/1" }); assert.equal(await estadoPush({ chave, instalado: true }), "ligado");
  delete globalThis.window; assert.equal(await estadoPush({ chave, instalado: true }), "sem-suporte");
});
test("permissão negada não assina nem chama o servidor", async () => {
  const a = aparelho({ resposta: "denied" });
  assert.equal(await pedirPermissao({ chave, instalado: true }), "denied");
  assert.equal(await ligarAparelho(a.api, chave), false);
  assert.deepEqual(a.chamadas, []);
});
test("sem app instalado ou sem chave no servidor, nem pergunta", async () => {
  aparelho(); assert.equal(await pedirPermissao({ chave, instalado: false }), "indisponivel"); assert.equal(await pedirPermissao({ chave: null, instalado: true }), "indisponivel"); assert.equal(Notification.permission, "default");
});
test("liga, sincroniza ao abrir e desliga o aparelho", async () => {
  const a = aparelho({ permissao: "granted" });
  assert.equal(await ligarAparelho(a.api, chave), true);
  assert.equal(a.opcoes.userVisibleOnly, true);
  await sincronizarAparelho(a.api); await desligarAparelho(a.api);
  assert.deepEqual(a.chamadas.map(([m, c, b]) => [m, c, b.endpoint]), [["POST", "/api/push/devices", "https://push/novo"], ["POST", "/api/push/devices", "https://push/novo"], ["DELETE", "/api/push/devices", "https://push/novo"]]);
  assert.ok(a.cancelado); assert.equal(a.sub, null);
});
test("chave do servidor trocada: refaz a assinatura antiga", async () => {
  const a = aparelho({ permissao: "granted", sub: "https://push/velho" }); a.recusa = true;
  assert.equal(await ligarAparelho(a.api, chave), true); assert.ok(a.cancelado); assert.equal(a.sub.endpoint, "https://push/novo");
});
test("aviso de teste: chama o servidor e diz quantos aparelhos receberam, inclusive nenhum", async () => {
  const chamadas = [], api = (enviados) => async (caminho, opcoes) => { chamadas.push([opcoes.method, caminho, JSON.parse(opcoes.body)]); return { enviados }; };
  assert.equal(await enviarTeste(api(1), "America/Fortaleza"), "Aviso de teste enviado para 1 aparelho.");
  assert.equal(await enviarTeste(api(3), "America/Fortaleza"), "Aviso de teste enviado para 3 aparelhos.");
  assert.match(await enviarTeste(api(0), "America/Fortaleza"), /^Nenhum aparelho recebeu o aviso\. Confira se o aviso está ligado neste aparelho/);
  assert.deepEqual(chamadas[0], ["POST", "/api/push/test", { fuso: "America/Fortaleza" }]);
  await assert.rejects(enviarTeste(async () => { throw new Error("Sem conexão."); }), /Sem conexão/);
});
test("chave pública vira os bytes certos", () => { assert.deepEqual([...chaveParaBytes("_-8A")], [255, 239, 0]); });
