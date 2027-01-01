// Cartões de crédito: cadastro, fatura e pagamento.
// O cartão é do espaço individual de quem o criou; no modo casal os dois veem, compram e pagam. A compra fica no espaço do cartão
// (a fatura é uma só para todos) e o pagamento fica no espaço de quem pagou, porque é da conta dessa pessoa que o dinheiro sai.
// Fatura, limite usado e disponível são sempre calculados aqui, na leitura; nenhum total é gravado.
import mongoose from "mongoose";
import { InputError, isoDate, moneyValue, oneOf, optionalText, plainNumber, requiredText } from "./validation.js";
import { ConflictError, MAX_ACCOUNTS_PER_PERSON } from "./accounts.js";
import { compraVale, datasDaFatura, faturasAPagar, mesDaFatura, resumoDoCartao, temNumeroDeCartao, trocarCiclo } from "./fatura-core.js";
import { recursoLiberado, recusaDePlano } from "./planos.js";

export const BANDEIRAS = ["mastercard", "visa", "elo", "amex", "hipercard", "outra"];
export const MODELOS = ["banco", "marinho", "dourado", "azul", "verde", "roxo", "laranja", "vermelho", "grafite"];
export const MAX_CARTOES = MAX_ACCOUNTS_PER_PERSON; // mesmo teto das contas ativas
const NUMERO_COMPLETO = "Não informe o número completo nem o código de segurança do cartão. Use só os 4 últimos dígitos.";

const cicloSchema = new mongoose.Schema({ desde: { type: String, default: "" }, closingDay: Number, dueDay: Number }, { _id: false });
export const Card = mongoose.models.Card || mongoose.model("Card", new mongoose.Schema({
  spaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Space", required: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  name: { type: String, required: true, trim: true, maxlength: 40 },
  banco: { type: String, default: "", maxlength: 60 },
  bankCode: { type: String, default: "", match: /^(\d{3})?$/ },
  limit: { type: Number, default: 0, min: 0, max: 1000000000000 },
  closingDay: { type: Number, required: true, min: 1, max: 31 },
  dueDay: { type: Number, required: true, min: 1, max: 31 },
  ciclos: { type: [cicloSchema], default: [] },
  bandeira: { type: String, enum: BANDEIRAS, default: "outra" },
  modelo: { type: String, enum: MODELOS, default: "banco" },
  last4: { type: String, default: "", match: /^(\d{4})?$/ },
  archived: { type: Boolean, default: false },
  trava: { type: Number, select: false }, // só faz dois pagamentos simultâneos esperarem um pelo outro
}, { timestamps: true }));

const dia = (valor, nome) => {
  const n = typeof valor === "string" && !valor.trim() ? NaN : plainNumber(valor);
  if (!Number.isInteger(n) || n < 1 || n > 31) throw new InputError(`O dia de ${nome} deve ser de 1 a 31.`);
  return n;
};
export function parseCardInput(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("Dados do cartão inválidos.");
  if (["number", "numero", "cardNumber", "cvv", "cvc", "cvv2"].some((campo) => body[campo] !== undefined) || [body.name, body.banco, body.last4].some(temNumeroDeCartao)) throw new InputError(NUMERO_COMPLETO);
  const tem = (campo) => !partial || body[campo] !== undefined;
  const out = {};
  if (tem("name")) out.name = requiredText(body.name, "Nome do cartão", 40);
  if (tem("banco")) out.banco = optionalText(body.banco, "", 60);
  if (tem("bankCode")) { out.bankCode = String(body.bankCode ?? ""); if (!/^(\d{3})?$/.test(out.bankCode)) throw new InputError("Código do banco inválido."); }
  if (tem("limit")) out.limit = Math.round(moneyValue(body.limit === "" || body.limit == null ? NaN : body.limit, { label: "Limite", min: 0 }) * 100) / 100;
  if (tem("closingDay")) out.closingDay = dia(body.closingDay, "fechamento");
  if (tem("dueDay")) out.dueDay = dia(body.dueDay, "vencimento");
  if (tem("bandeira")) out.bandeira = oneOf(body.bandeira ?? "outra", BANDEIRAS, "Bandeira");
  if (tem("modelo")) out.modelo = oneOf(body.modelo ?? "banco", MODELOS, "Modelo");
  if (tem("last4")) { out.last4 = String(body.last4 ?? "").trim(); if (!/^(\d{4})?$/.test(out.last4)) throw new InputError("O final do cartão são só os 4 últimos dígitos."); }
  if (partial && body.archived !== undefined) { if (typeof body.archived !== "boolean") throw new InputError("Arquivado deve ser verdadeiro ou falso."); out.archived = body.archived; }
  if (!Object.keys(out).length) throw new InputError("Nenhum campo para atualizar.");
  return out;
}

const hojeAqui = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
// Quem está num fuso à frente do Brasil já vive o dia seguinte: só é futuro a data que não chegou em lugar nenhum (UTC+14). A tela confere pelo relógio do aparelho.
export const dataAindaNaoChegou = (date, agora = Date.now()) => date > new Date(agora + 14 * 3600000).toISOString().slice(0, 10);
const mesmoId = (a, b) => String(a) === String(b);
const mesmoNome = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const reais = (valor) => `R$ ${Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBr = (iso) => iso.split("-").reverse().join("/");
const COMPRA = { type: "despesa", cardId: { $exists: true, $ne: null } };

// O que as outras rotas precisam saber de cartão (lançamentos, agente, relatórios, API do assistente).
export function criarCartoes({ User, Space, Transaction }) {
  // Conta mensal no cartão: o mês que chega entra na fatura sozinho.
  const confirmarCompras = (spaceIds) => Transaction.updateMany({ ...COMPRA, spaceId: { $in: spaceIds }, status: "pendente", date: { $lte: hojeAqui() } }, { $set: { status: "pago" } });
  async function comFaturas(cards, viewerId, session = null) {
    if (!cards.length) return [];
    const hoje = hojeAqui();
    const [linhas, espacos] = [
      await Transaction.find({ cardId: { $in: cards.map((card) => card._id) } }).select("type amount date status installmentCount cardId cardInvoice").session(session).lean(),
      await Space.find({ _id: { $in: cards.map((card) => card.spaceId) } }).select("ownerId").session(session).lean(),
    ];
    const donos = new Map((await User.find({ _id: { $in: espacos.map((espaco) => espaco.ownerId) } }).select("name").session(session).lean()).map((pessoa) => [String(pessoa._id), String(pessoa.name || "Pessoa").trim().split(/\s+/)[0]]));
    return cards.map((card) => {
      const { __v, trava, createdBy, ...plano } = typeof card.toObject === "function" ? card.toObject() : card;
      const dono = String(espacos.find((espaco) => mesmoId(espaco._id, card.spaceId))?.ownerId || createdBy);
      return { ...plano, dono: donos.get(dono) || "", meu: dono === String(viewerId), ...resumoDoCartao(card, linhas, hoje) };
    });
  }
  async function carregar(spaceIds, viewerId) {
    await confirmarCompras(spaceIds);
    return comFaturas(await Card.find({ spaceId: { $in: spaceIds } }).sort({ createdAt: 1 }).lean(), viewerId);
  }
  // Cartão de um lançamento. Sem id = não é compra no cartão. Arquivado só vale para o lançamento que já estava nele.
  async function paraCompra(cardId, spaceIds, atual) {
    if (cardId === undefined || cardId === null || cardId === "") return null;
    const card = mongoose.isValidObjectId(cardId) ? await Card.findOne({ _id: String(cardId), spaceId: { $in: spaceIds } }).lean() : null;
    if (!card) throw new InputError("Cartão não encontrado neste espaço.");
    if (card.archived && !mesmoId(card._id, atual || "")) throw new InputError("Este cartão está arquivado. Reative-o para lançar nele.");
    return card;
  }
  // Campos já validados de uma despesa → compra no cartão: sem conta, sem lembrete, fora do vale-refeição.
  function camposDaCompra(input, card) {
    if (input.type !== "despesa") throw new InputError("No cartão de crédito só dá para lançar despesa.");
    if (temNumeroDeCartao(input.description) || temNumeroDeCartao(input.notes)) throw new InputError(NUMERO_COMPLETO);
    return { ...input, accountId: undefined, cardId: card._id, status: "pago", fundingSource: "cash", paymentMethod: "Cartão de crédito", reminderDays: undefined };
  }
  const situacao = (data, indice = 0) => (indice === 0 || data <= hojeAqui() ? "pago" : "pendente");
  // Lixeira: compra só volta se o cartão existir; pagamento, só se ainda couber na fatura.
  async function conferirVolta(documentos) {
    const doCartao = documentos.filter((item) => item.cardId);
    if (!doCartao.length) return;
    const cards = await comFaturas(await Card.find({ _id: { $in: doCartao.map((item) => item.cardId) } }).lean());
    if (doCartao.some((item) => !cards.some((card) => mesmoId(card._id, item.cardId)))) throw new ConflictError("O cartão deste lançamento foi excluído. Não dá para restaurar.");
    for (const item of doCartao.filter((x) => x.type === "pagamento_fatura")) {
      const fatura = cards.find((card) => mesmoId(card._id, item.cardId)).faturas.find((x) => x.mes === item.cardInvoice);
      if (item.amount > (fatura?.aberto || 0) + 0.001) throw new ConflictError("Esta fatura já foi paga de outra forma. Restaurar este pagamento passaria do valor aberto.");
    }
  }
  return { Card, carregar, comFaturas, confirmarCompras, paraCompra, camposDaCompra, situacao, conferirVolta, pendencias: async (spaceIds) => faturasAPagar(await carregar(spaceIds)) };
}

export function registerCardRoutes(app, { auth, cartoes, Transaction, userCanAccessSpace, userWriteSpaceId, spaceViewIds, normalizeAccountIdForSpace, multiAccountOn, recordAudit, transactionForViewer }) {
  const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  const recusa = (status, message) => Object.assign(new Error(message), { status });
  const contexto = async (req) => {
    if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) throw recusa(403, "Sem acesso ao espaço.");
    return { viewIds: await spaceViewIds(req.params.spaceId), meuEspaco: await userWriteSpaceId(req.params.spaceId, req.user._id) };
  };
  const achar = async (req, ids, session = null) => {
    const card = mongoose.isValidObjectId(req.params.cardId) ? await Card.findOne({ _id: req.params.cardId, spaceId: { $in: ids } }).session(session) : null;
    if (!card) throw recusa(404, "Cartão não encontrado.");
    return card;
  };
  const meuCartao = async (req) => {
    const { viewIds, meuEspaco } = await contexto(req), card = await achar(req, viewIds);
    if (!mesmoId(card.spaceId, meuEspaco)) throw recusa(403, "Só o dono do cartão pode alterar o cadastro. Você pode comprar e pagar normalmente.");
    return { card, meuEspaco };
  };
  const pronto = async (card, req) => (await cartoes.comFaturas([card], req.user._id))[0];
  // Nome repetido e teto entre os cartões ativos da pessoa; no plano gratuito, um cartão ativo.
  async function podeFicarAtivo(req, spaceId, nome, id) {
    const outros = await Card.find({ spaceId, archived: { $ne: true }, ...(id ? { _id: { $ne: id } } : {}) }).lean();
    return { outros, conferir() {
      if (outros.length >= MAX_CARTOES) throw new ConflictError(`Limite de ${MAX_CARTOES} cartões ativos. Arquive um para criar outro.`);
      if (outros.some((card) => mesmoNome(card.name, nome))) throw new ConflictError("Já existe um cartão com esse nome.");
    } };
  }

  app.get("/api/spaces/:spaceId/cards", auth, wrap(async (req, res) => {
    const { viewIds } = await contexto(req);
    res.json({ cards: await cartoes.carregar(viewIds, req.user._id) });
  }));

  app.post("/api/spaces/:spaceId/cards", auth, wrap(async (req, res) => {
    const { meuEspaco } = await contexto(req);
    const input = parseCardInput(req.body), { outros, conferir } = await podeFicarAtivo(req, meuEspaco, input.name);
    if (outros.length && !recursoLiberado(req.user, "cartoes")) return res.status(403).json(recusaDePlano("cartoes"));
    conferir();
    const card = await Card.create({ ...input, ciclos: [{ desde: "", closingDay: input.closingDay, dueDay: input.dueDay }], spaceId: meuEspaco, createdBy: req.user._id });
    await recordAudit({ spaceId: meuEspaco, user: req.user, action: "create", entityType: "card", entityId: card._id, summary: `Cartão criado: ${card.name}`, after: card });
    res.status(201).json({ card: await pronto(card, req) });
  }));

  app.put("/api/spaces/:spaceId/cards/:cardId", auth, wrap(async (req, res) => {
    const { card, meuEspaco } = await meuCartao(req), patch = parseCardInput(req.body, { partial: true });
    const volta = patch.archived === false && card.archived, fica = patch.archived === undefined ? !card.archived : !patch.archived;
    if (volta || (fica && patch.name !== undefined && !mesmoNome(patch.name, card.name))) {
      const { outros, conferir } = await podeFicarAtivo(req, meuEspaco, patch.name ?? card.name, card._id);
      if (volta && outros.length && !recursoLiberado(req.user, "cartoes")) return res.status(403).json(recusaDePlano("cartoes"));
      if (volta) conferir();
      else if (outros.some((outro) => mesmoNome(outro.name, patch.name))) throw new ConflictError("Já existe um cartão com esse nome.");
    }
    const antes = card.toObject(), closingDay = patch.closingDay ?? card.closingDay, dueDay = patch.dueDay ?? card.dueDay;
    let valeDesde = null;
    if (closingDay !== card.closingDay || dueDay !== card.dueDay) {
      // Fatura que já teve pagamento fica como está: as datas novas valem da seguinte em diante.
      const ultima = (await Transaction.findOne({ cardId: card._id, type: "pagamento_fatura" }).sort({ cardInvoice: -1 }).select("cardInvoice").lean())?.cardInvoice;
      card.ciclos = trocarCiclo(antes, { closingDay, dueDay }, ultima);
      valeDesde = card.ciclos.at(-1).desde || null;
    }
    Object.assign(card, patch);
    await card.save();
    const verbo = patch.archived === true ? "arquivado" : patch.archived === false ? "reativado" : "atualizado";
    await recordAudit({ spaceId: meuEspaco, user: req.user, action: "update", entityType: "card", entityId: card._id, summary: `Cartão ${verbo}: ${card.name}`, before: antes, after: card });
    res.json({ card: await pronto(card, req), valeDesde });
  }));

  app.delete("/api/spaces/:spaceId/cards/:cardId", auth, wrap(async (req, res) => {
    const { card, meuEspaco } = await meuCartao(req);
    const usos = await Transaction.countDocuments({ cardId: card._id });
    if (usos) throw new ConflictError(`Este cartão tem ${usos} ${usos === 1 ? "lançamento" : "lançamentos"}. Só dá para excluir cartão vazio: arquive.`);
    await recordAudit({ spaceId: meuEspaco, user: req.user, action: "delete", entityType: "card", entityId: card._id, summary: `Cartão excluído: ${card.name}`, before: card });
    await Card.deleteOne({ _id: card._id });
    res.json({ ok: true });
  }));

  // Uma fatura aberta por dentro: datas, compras, previstas e pagamentos (inclusive os que o parceiro fez da conta dele).
  app.get("/api/spaces/:spaceId/cards/:cardId/faturas/:mes", auth, wrap(async (req, res) => {
    const { viewIds } = await contexto(req);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(req.params.mes)) throw new InputError("Fatura inválida.");
    const card = await achar(req, viewIds), completo = await pronto(card, req), hoje = hojeAqui();
    const fatura = completo.faturas.find((item) => item.mes === req.params.mes) || { ...datasDaFatura(completo, req.params.mes), total: 0, pago: 0, aberto: 0, aMais: 0, previsto: 0, compras: 0, estado: "vazia" };
    const linhas = (await Transaction.find({ cardId: card._id }).sort({ date: -1, createdAt: -1 })).filter((item) => (item.type === "pagamento_fatura" ? item.cardInvoice : mesDaFatura(completo, item.date)) === req.params.mes);
    const ver = (item) => { const { accountId, spaceId, ...linha } = transactionForViewer(item, req.user._id), meu = mesmoId(item.createdBy, req.user._id); return { ...linha, meu, ...(meu ? { accountId, spaceId } : {}) }; };
    const compras = linhas.filter((item) => item.type === "despesa");
    res.json({ card: completo, fatura, compras: compras.filter((item) => compraVale(item, hoje)).map(ver), previstas: compras.filter((item) => !compraVale(item, hoje)).map(ver), pagamentos: linhas.filter((item) => item.type === "pagamento_fatura").map(ver) });
  }));

  // Pagar (ou corrigir um pagamento). Tudo numa transação com trava no cartão: dois pagamentos ao mesmo tempo não passam do valor aberto.
  async function pagar(req, pagamentoId) {
    const { viewIds, meuEspaco } = await contexto(req);
    const requestId = pagamentoId ? "" : optionalText(req.body?.requestId, "", 80);
    if (requestId) { const igual = await Transaction.findOne({ spaceId: meuEspaco, requestId }); if (igual) return { transaction: igual, card: await achar(req, viewIds), duplicate: true }; }
    const amount = Math.round(moneyValue(req.body?.amount === "" ? NaN : req.body?.amount, { label: "Valor", min: 0.01 }) * 100) / 100;
    const date = isoDate(req.body?.date ?? hojeAqui());
    if (dataAindaNaoChegou(date)) throw new InputError("A data do pagamento não pode ser no futuro.");
    const antigo = pagamentoId ? (mongoose.isValidObjectId(pagamentoId) ? await Transaction.findOne({ _id: pagamentoId, cardId: req.params.cardId, type: "pagamento_fatura" }) : null) : null;
    if (pagamentoId && !antigo) throw recusa(404, "Pagamento não encontrado.");
    if (antigo && !mesmoId(antigo.createdBy, req.user._id)) throw recusa(403, "Somente quem pagou pode corrigir o pagamento.");
    const accountId = await normalizeAccountIdForSpace(req.body?.accountId ?? antigo?.accountId, antigo?.spaceId || meuEspaco, req.user.name, { multi: await multiAccountOn(req.user), currentAccountId: antigo?.accountId });
    let transaction, card;
    await mongoose.connection.transaction(async (session) => {
      card = await achar(req, viewIds, session);
      await Card.updateOne({ _id: card._id }, { $inc: { trava: 1 } }, { session, timestamps: false });
      const [completo] = await cartoes.comFaturas([card], req.user._id, session);
      const mes = antigo?.cardInvoice || String(req.body?.mes || ""), fatura = completo.faturas.find((item) => item.mes === mes);
      const cabe = Math.round((antigo ? (fatura?.total || 0) - (fatura?.pago || 0) + antigo.amount : fatura?.aberto || 0) * 100) / 100;
      if (cabe <= 0) throw new ConflictError("Esta fatura não tem valor em aberto.");
      if (amount > cabe) throw new InputError(`O pagamento passa do valor aberto da fatura (${reais(cabe)}).`);
      if (antigo) transaction = await Transaction.findOneAndUpdate({ _id: antigo._id }, { $set: { amount, date, accountId, totalAmount: amount } }, { new: true, runValidators: true, session });
      else [transaction] = await Transaction.create([{ spaceId: meuEspaco, accountId, cardId: card._id, cardInvoice: mes, type: "pagamento_fatura", description: `Pagamento da fatura ${card.name} (vence ${dataBr(fatura.vence).slice(0, 5)})`, amount, date, status: "pago", category: "Pagamento de fatura", paymentMethod: "Pagamento de fatura", recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: amount, createdBy: req.user._id, responsibleName: req.user.name, ...(requestId ? { requestId } : {}) }], { session });
      await recordAudit({ spaceId: transaction.spaceId, user: req.user, action: antigo ? "update" : "create", entityType: "transaction", entityId: transaction._id, summary: `${antigo ? "Pagamento de fatura corrigido" : "Fatura paga"}: ${card.name} (${reais(amount)})`, before: antigo, after: antigo ? transaction : [transaction], session });
    });
    return { transaction, card };
  }
  const responder = async (req, res, status, { transaction, card, duplicate = false }) => res.status(status).json({ transaction, card: await pronto(card, req), duplicate });
  app.post("/api/spaces/:spaceId/cards/:cardId/payments", auth, wrap(async (req, res) => { const feito = await pagar(req); await responder(req, res, feito.duplicate ? 200 : 201, feito); }));
  app.put("/api/spaces/:spaceId/cards/:cardId/payments/:paymentId", auth, wrap(async (req, res) => responder(req, res, 200, await pagar(req, req.params.paymentId))));
}
