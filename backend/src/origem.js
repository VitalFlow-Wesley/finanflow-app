// De onde vem o pedido, para os limites de tentativas, e a recusa de operadores do banco no corpo.
import { isIP } from "node:net";

// Só estes podem dizer "quem chegou foi fulano": a rede interna do Render e a Cloudflare, que fica na frente dele e acrescenta ao
// X-Forwarded-For o endereço que de fato se conectou. Lista: https://www.cloudflare.com/ips/ . A faixa 2a06:98c0::/29 fica de fora de
// propósito: é a dos Workers, que qualquer pessoa pode usar para mandar pedidos.
export const PROXIES = ["loopback", "linklocal", "uniquelocal", "100.64.0.0/10",
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
  "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2c0f:f248::/32"];

// Uma casa com IPv6 recebe uma faixa /64 inteira: conta como um endereço só.
function endereco(ip) {
  const limpo = String(ip || "").trim().replace(/^::ffff:(?=\d+\.)/i, "");
  if (isIP(limpo) !== 6) return isIP(limpo) ? limpo : "";
  const [inicio, fim] = limpo.split("::");
  const partes = inicio ? inicio.split(":") : [];
  if (fim !== undefined) { const resto = fim ? fim.split(":") : []; while (partes.length + resto.length < 8) partes.push("0"); partes.push(...resto); }
  return partes.slice(0, 4).map((p) => parseInt(p, 16).toString(16)).join(":") + "::/64";
}

// "rede" é quem se conectou de verdade (não dá para inventar). Pelo site é um servidor da Vercel, dividido por muita gente; por isso o
// contador usa também o endereço que a Vercel informa. Esse segundo, quem chama a API direto pode inventar: daí o teto por rede.
export function origemDe(req) {
  const rede = endereco(req.ip) || "?";
  return { rede, pessoa: `${rede}|${endereco(String(req.headers["x-forwarded-for"] || "").split(",")[0]) || rede}` };
}
export const TETO_DA_REDE = 10; // vezes o limite de uma pessoa

// Nome de campo que o banco leria como operador ("$ne") ou que troca o comportamento do objeto. O texto do usuário pode ter "$" à vontade.
const PROIBIDOS = new Set(["__proto__", "constructor", "prototype", "toString", "valueOf"]);
export function temCampoProibido(valor) {
  const fila = [valor];
  while (fila.length) {
    const item = fila.pop();
    if (!item || typeof item !== "object") continue;
    for (const nome of Object.keys(item)) {
      if (nome.startsWith("$") || PROIBIDOS.has(nome)) return true;
      fila.push(item[nome]);
    }
  }
  return false;
}
