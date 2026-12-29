// Reconhece a loja pela descrição do lançamento, inclusive nos nomes curtos que vêm no extrato (IFD*, AMZN, SHPS…).
export const normalizar = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9+]+/g, " ").trim();
const LOJAS = [
  ["shopee", /\b(shopee|shps)/],
  ["mercadolivre", /\bmercado ?livre/],
  ["amazon", /\b(amazon(?!as|i)|amzn)/],
  ["magalu", /\b(magalu|magazine ?luiza)/],
  ["aliexpress", /\bali ?express/],
  ["ifood", /\b(i ?food|ifd)\b/],
  ["uber", /\buber(trip|eats)?\b/],
  ["99", /\b99 ?(app|pop|taxi|food|moto|corrida|tecnologia)/],
  ["rappi", /\brappi/],
  ["shein", /\bshein\b/],
  ["temu", /\btemu\b/],
  ["americanas", /\blojas americanas\b|^americanas\b/],
  ["netflix", /\bnetflix/],
  ["spotify", /\bspotify/],
];
export const lojaDe = (descricao) => { const texto = normalizar(descricao); return LOJAS.find(([, regra]) => regra.test(texto))?.[0] || ""; };
