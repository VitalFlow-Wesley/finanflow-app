// Lê as mensagens que o servidor de teste "enviou" (provedor local aberto por server.mjs) e completa um cadastro como a pessoa faria.
export async function mensagem(email, assunto = /^Confirme/, quantas = 1) {
  for (let i = 0; i < 200; i += 1) {
    const achadas = (await (await fetch(`http://127.0.0.1:4393/?para=${encodeURIComponent(email.toLowerCase())}`)).json()).filter((m) => assunto.test(m.assunto));
    if (achadas.length >= quantas) return achadas.at(-1);
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`O e-mail para ${email} não chegou.`);
}
export const linkDoEmail = async (...args) => new URL(/href="([^"]+verificar-email[^"]+)"/.exec((await mensagem(...args)).html)[1]);
export async function cadastrar(enviar, dados) {
  const pedido = await enviar("/api/auth/register", dados);
  if (pedido.status !== 202) return pedido;
  return enviar("/api/auth/verify-email", { token: (await linkDoEmail(dados.email)).searchParams.get("token"), password: dados.password });
}
