// "Entrar com digital?" na primeira entrada: o que este aparelho lembra de cada pessoa.
// { ativa: id da digital criada ou usada aqui (true quando o aparelho não diz qual) } ou { dispensa: quando tocou em "Agora não" }.
export const DISPENSA_MS = 30 * 86400000;
const MAX_DIGITAIS = 10; // o mesmo limite do servidor
const chave = (pessoa) => `finanflow_digital_${pessoa}`;

export function lerMarca(pessoa, caixa = localStorage) {
  try {
    const marca = JSON.parse(caixa.getItem(chave(pessoa)));
    return marca && typeof marca === "object" ? marca : {};
  } catch { return {}; }
}
function gravar(pessoa, marca, caixa) {
  try { caixa.setItem(chave(pessoa), JSON.stringify(marca)); } catch { /* sem armazenamento: pergunta de novo na próxima entrada */ }
}
export const marcarAtiva = (pessoa, id, caixa = localStorage) => gravar(pessoa, { ativa: id }, caixa);
export const marcarDispensa = (pessoa, agora = Date.now(), caixa = localStorage) => gravar(pessoa, { dispensa: agora }, caixa);

// A tela de entrada ainda não sabe quem é a pessoa: basta alguém ter cadastrado a digital neste aparelho.
export function digitalNesteAparelho(caixa = localStorage) {
  try {
    const inicio = chave("");
    return Array.from({ length: caixa.length }, (_, n) => caixa.key(n)).some((nome) => nome?.startsWith(inicio) && Boolean(lerMarca(nome.slice(inicio.length), caixa).ativa));
  } catch { return false; }
}

export function deveOferecer(marca, digitais, agora = Date.now()) {
  if (digitais.length >= MAX_DIGITAIS) return false;
  if (marca.ativa === true ? digitais.length : digitais.some((item) => item.id === marca.ativa)) return false;
  const passou = agora - marca.dispensa;
  return !(passou >= 0 && passou < DISPENSA_MS);
}
