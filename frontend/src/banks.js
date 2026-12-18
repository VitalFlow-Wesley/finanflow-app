// Bancos com logo oficial copiado para /public/bancos (fonte: pacote logos-bancos-br, via Banco Central e Open Finance).
// [código COMPE, nome popular]. A conta guarda só o código; o arquivo é /bancos/<código>.png, carregado sob demanda.
export const BANKS = [
  ["246", "ABC Brasil"],
  ["121", "Agibank"],
  ["085", "Ailos"],
  ["461", "Asaas"],
  ["003", "Banco da Amazônia"],
  ["001", "Banco do Brasil"],
  ["004", "Banco do Nordeste"],
  ["212", "Banco Original"],
  ["623", "Banco PAN"],
  ["348", "Banco XP"],
  ["041", "Banrisul"],
  ["318", "BMG"],
  ["237", "Bradesco"],
  ["070", "BRB"],
  ["218", "BS2"],
  ["208", "BTG Pactual"],
  ["336", "C6 Bank"],
  ["104", "Caixa"],
  ["745", "Citibank"],
  ["403", "Cora"],
  ["133", "Cresol"],
  ["707", "Daycoval"],
  ["654", "Digimais"],
  ["335", "Digio"],
  ["364", "Efí"],
  ["224", "Fibra"],
  ["125", "Genial"],
  ["077", "Inter"],
  ["341", "Itaú"],
  ["323", "Mercado Pago"],
  ["389", "Mercantil"],
  ["260", "Nubank"],
  ["290", "PagBank"],
  ["380", "PicPay"],
  ["633", "Rendimento"],
  ["422", "Safra"],
  ["033", "Santander"],
  ["756", "Sicoob"],
  ["748", "Sicredi"],
  ["197", "Stone"],
  ["136", "Unicred"],
  ["655", "Votorantim"],
];
const NAMES = new Map(BANKS);
export const bankName = (code) => NAMES.get(String(code || "")) || "";
export const bankLogoUrl = (code) => (NAMES.has(String(code || "")) ? `/bancos/${code}.png` : "");

// Nome da conta = nome do banco escolhido; se já existe outra conta ativa com esse nome (ex.: PF e CNPJ), vira "Banco 2", "Banco 3"...
export function accountNameFor(code, accounts, exceptId) {
  const base = bankName(code);
  const fold = (text) => String(text || "").trim().toLowerCase();
  const taken = new Set((accounts || []).filter((item) => !item.archived && String(item._id) !== String(exceptId)).map((item) => fold(item.name)));
  let name = base;
  for (let n = 2; taken.has(fold(name)); n += 1) name = `${base} ${n}`;
  return name;
}

// Nome no card: só o primeiro nome, mantendo o número de "Banco 2" para distinguir contas do mesmo banco.
export function cardName(name) {
  const words = String(name || "").trim().split(/\s+/);
  return words.length > 1 && /^\d+$/.test(words[words.length - 1]) ? `${words[0]} ${words[words.length - 1]}` : words[0];
}
