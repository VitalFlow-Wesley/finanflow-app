// Dinheiro fora do banco (carteira ou cofre): conta comum do tipo "dinheiro", sem código de banco. O ícone diz qual das duas é.
export const LUGARES = { carteira: "Carteira", cofre: "Cofre" };
export const ehDinheiro = (conta) => conta?.kind === "dinheiro" && !conta?.bankCode;
export const lugarDe = (conta) => (!ehDinheiro(conta) ? "banco" : conta.icon === "cofre" ? "cofre" : "carteira");

const dobra = (texto) => String(texto || "").trim().toLowerCase();
const automatico = (nome) => /^(carteira|cofre)( \d+)?$/i.test(String(nome || "").trim());

// Troca entre banco, carteira e cofre. Nome digitado pela pessoa fica; nome automático ou de banco sai do campo.
export function mudarLugar(form, lugar) {
  if (lugar === lugarDe(form)) return form;
  if (lugar === "banco") return { ...form, kind: "corrente", icon: "", bankCode: form.origBank || "", name: form.origName || "", principal: true };
  const manter = ehDinheiro(form) && !automatico(form.name);
  // Dinheiro em mãos não vira a conta padrão dos lançamentos sem a pessoa pedir.
  return { ...form, kind: "dinheiro", icon: lugar, bankCode: "", name: manter ? form.name : "", principal: ehDinheiro(form) ? form.principal : false };
}

// Nome digitado ou, sem nome, "Carteira"/"Cofre". Repetido vira "Carteira 2", como nos bancos.
export function nomeDoLugar(form, contas, menosId) {
  const base = String(form.name || "").trim() || LUGARES[lugarDe(form)];
  const usados = new Set((contas || []).filter((conta) => !conta.archived && String(conta._id) !== String(menosId)).map((conta) => dobra(conta.name)));
  let nome = base;
  for (let n = 2; usados.has(dobra(nome)); n += 1) nome = `${base} ${n}`;
  return nome;
}
