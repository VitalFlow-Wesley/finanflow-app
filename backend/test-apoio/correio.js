// Apoio dos testes: um provedor de e-mail local no lugar do Resend. Guarda o que o servidor mandou e nada sai da máquina.
// O produto não sabe que está em teste: a conta é criada e confirmada pelo caminho de verdade, com o link do e-mail e a senha.
import { createServer } from "node:http";
import { once } from "node:events";

export async function criarCorreio(porta = 0) {
  const mensagens = [], correio = { mensagens, falhar: false, demora: 0 };
  const servidor = createServer(async (req, res) => {
    // Para os testes de navegador, que rodam em outro processo: as mensagens de um endereço.
    if (req.method === "GET") return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(correio.de(new URL(req.url, "http://x").searchParams.get("para"))));
    let corpo = "";
    for await (const parte of req) corpo += parte;
    const { to, subject, html } = JSON.parse(corpo);
    mensagens.push({ para: to[0], assunto: subject, html, rota: `${req.method} ${req.url}` });
    if (correio.demora) await new Promise((r) => setTimeout(r, correio.demora));
    res.writeHead(correio.falhar ? 500 : 200, { "Content-Type": "application/json" }).end("{}");
  }).listen(porta, "127.0.0.1");
  await once(servidor, "listening");
  servidor.unref();
  // Espalhar por último no env do servidor de teste.
  correio.env = { RESEND_API_KEY: "so-de-teste", RESEND_BASE_URL: `http://127.0.0.1:${servidor.address().port}`, EMAIL_FROM: "" };
  correio.de = (email, assunto = /./) => mensagens.filter((m) => m.para === email && assunto.test(m.assunto));
  // Espera chegar a mensagem de número `quantas` (o servidor envia depois de responder).
  correio.esperar = async (email, assunto = /./, quantas = 1) => {
    for (let i = 0; i < 400; i += 1) {
      const achadas = correio.de(email, assunto);
      if (achadas.length >= quantas) return achadas.at(-1);
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`O e-mail para ${email} não chegou ao provedor de teste.`);
  };
  correio.token = async (email, quantas = 1) => decodeURIComponent(/verificar-email\?token=([^"]+)"/.exec((await correio.esperar(email, /^Confirme/, quantas)).html)[1]);
  return correio;
}

export const correio = await criarCorreio();

// Cadastro completo de uma conta de teste: cadastra, pega o link que chegou e confirma com a senha. Devolve a resposta da confirmação,
// com a pessoa e a sessão. `enviar(caminho, corpo)` é o POST do próprio teste.
export async function cadastrar(enviar, dados) {
  const email = dados.email.trim().toLowerCase(), antes = correio.de(email, /^Confirme/).length;
  const pedido = await enviar("/api/auth/register", dados);
  if (pedido.status !== 202) return pedido;
  return enviar("/api/auth/verify-email", { token: await correio.token(email, antes + 1), password: dados.password });
}
