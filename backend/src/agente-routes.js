// Agente de regras e importação de extrato. Tudo por regras nossas (regras.js e extrato.js): sem IA externa, custo zero.
// O usuário e o espaço vêm SEMPRE da sessão. O que muda dados só acontece em /confirm (e na confirmação da importação).
import crypto from "node:crypto";
import mongoose from "mongoose";
import { InputError } from "./validation.js";
import { calculateAccountBalances } from "./finance-core.js";
import { executeAssistantTool } from "./assistant-tools.js";
import { dueItems } from "./assistant-key.js";
import { CATEGORIAS_DESPESA, CATEGORIAS_RECEITA, COMANDOS, acharData, acharValor, anonimizar, categoriaPorNome, categorizar, interpretar, ehParcelado, lerValor, norm } from "./regras.js";
import { exigirPlano } from "./planos.js";
import { idLinha, lerExtrato, marcaDuplicado, MAX_LINHAS } from "./extrato.js";

const AGENTE = "Agente FinanFlow";
const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const hojeFortaleza = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
const reais = (valor) => `R$ ${Number(valor || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBr = (iso) => String(iso).split("-").reverse().join("/");

// Frases que o agente não entendeu: só com a permissão da pessoa, sem nome e sem valor, apagadas em 90 dias.
const AgentPhrase = mongoose.models.AgentPhrase || mongoose.model("AgentPhrase", new mongoose.Schema({
  texto: { type: String, maxlength: 160 },
  createdAt: { type: Date, default: Date.now, expires: 90 * 86400 }
}, { versionKey: false }));

export function registerAgentRoutes(app, { auth, User, Account, Transaction, userCanAccessSpace, userWriteSpaceId, spaceViewIds, normalizeAccountIdForSpace, multiAccountOn, transactionInput, recordAudit }) {
  async function contexto(req) {
    if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) { const e = new Error("Sem acesso ao espaço."); e.status = 403; throw e; }
    const writeSpaceId = await userWriteSpaceId(req.params.spaceId, req.user._id);
    const viewIds = await spaceViewIds(req.params.spaceId);
    return { writeSpaceId, viewIds };
  }
  const carregar = async (viewIds) => {
    const [accounts, transactions] = await Promise.all([
      Account.find({ spaceId: { $in: viewIds } }).select("name balance archived isPrimary").lean(),
      Transaction.find({ spaceId: { $in: viewIds } }).select("type description amount date status fundingSource category accountId toAccountId createdBy createdAt seriesId goalTarget requestId").lean()
    ]);
    return { accounts, transactions, reserve: 0, today: hojeFortaleza() };
  };
  const ultimo = (transactions, userId) => transactions.filter((t) => String(t.createdBy) === String(userId) && !t.seriesId && ["receita", "despesa", "divida"].includes(t.type)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;
  const resumoTx = (t) => [["Descrição", t.description], ["Valor", reais(t.amount)], ["Data", dataBr(t.date)], ["Categoria", t.category || "Outro"]];

  // ---------- preferência: guardar frases não entendidas ----------
  app.get("/api/agent/prefs", auth, wrap(async (req, res) => {
    const fresh = await User.findById(req.user._id).select("agentLearnAt").lean();
    res.json({ learn: Boolean(fresh?.agentLearnAt) });
  }));
  app.post("/api/agent/prefs", auth, wrap(async (req, res) => {
    if (typeof req.body?.learn !== "boolean") throw new InputError("Informe se permite ou não.");
    await User.updateOne({ _id: req.user._id }, req.body.learn ? { $set: { agentLearnAt: new Date() } } : { $unset: { agentLearnAt: 1 } });
    res.json({ learn: req.body.learn });
  }));

  // ---------- conversa: entende e propõe; NADA é salvo aqui ----------
  app.post("/api/spaces/:spaceId/agent/message", auth, exigirPlano("assistente"), wrap(async (req, res) => {
    const { writeSpaceId, viewIds } = await contexto(req);
    const hoje = hojeFortaleza();
    let lido;
    const rascunho = req.body?.rascunho && typeof req.body.rascunho === "object" ? req.body.rascunho : null;
    const texto = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 300) : "";
    if (rascunho) {
      // Resposta a uma pergunta do agente: completa só o campo perguntado.
      lido = { ...rascunho };
      const campo = String(req.body?.campo || "");
      const resposta = String(req.body?.resposta ?? "").trim().slice(0, 120);
      if (campo !== "descricao" && /^(cancel|deixa (pra|para) la|esquec|desist)/.test(norm(resposta))) return res.json({ tipo: "resposta", reply: "Tudo bem, não salvei nada." });
      if (campo === "categoria") { const c = categoriaPorNome(resposta); if (!c) throw new InputError("Escolha uma das categorias da lista."); lido.categoria = c; }
      else if (campo === "valor") { const l = lerValor(resposta); const v = l?.centavos ? acharValor(resposta) : l; if (v?.valor == null) return res.json({ tipo: "pergunta", reply: "Não achei o valor. Diga só o valor, por exemplo: 120 ou 45,90.", campo: "valor", rascunho: lido }); lido.valor = v.valor; delete lido.conta; if (v.conta) lido.conta = v.conta; }
      else if (campo === "data") { const d = acharData(resposta, hoje); if (!d.explicita) return res.json({ tipo: "pergunta", reply: "Não entendi a data. Diga, por exemplo: dia 10, amanhã ou hoje.", campo: "data", rascunho: lido }); lido.data = d.data; }
      else if (campo === "descricao") { if (!resposta) return res.json({ tipo: "pergunta", reply: "O que foi? Diga o lugar ou o nome, por exemplo: Luz.", campo: "descricao", rascunho: lido }); lido.descricao = resposta.charAt(0).toUpperCase() + resposta.slice(1); }
      else throw new InputError("Resposta inválida.");
    } else {
      if (!texto) throw new InputError("Escreva ou fale o que você quer.");
      lido = interpretar(texto, { hoje });
    }

    // Nunca lançar o valor inteiro de uma compra parcelada: só pelo formulário, que cria as parcelas certas.
    if (["lancar", "lembrete"].includes(lido.intencao) && texto && ehParcelado(texto)) return res.json({ tipo: "resposta", reply: "Compra parcelada eu ainda não lanço por aqui, para não registrar o valor errado. Use Novo lançamento → Lançamento manual → Mais → Parcelamento." });

    const data = await carregar(viewIds);
    switch (lido.intencao) {
      case "separar": {
        return res.json({ tipo: "resposta", reply: `Achei mais de um lançamento na mesma frase (${lido.partes.map(reais).join(" e ")}). Para não misturar, me diga um de cada vez.` });
      }
      case "lancar": {
        if (lido.valor == null) {
          const achados = Array.isArray(lido.valores) ? lido.valores.map(reais) : [];
          if (!achados.length) return res.json({ tipo: "pergunta", reply: lido.descricao ? `${lido.descricao}: quanto foi?` : "Quanto foi?", campo: "valor", rascunho: lido });
          if (lido.centavos && achados.length === 2) {
            const [a, b] = lido.valores.map(Number);
            return res.json({ tipo: "pergunta", reply: `Fiquei na dúvida: foi ${reais(a + b / 100)} ou ${achados.join(" + ")} = ${reais(a + b)}? Qual foi o valor total?`, campo: "valor", rascunho: lido });
          }
          return res.json({ tipo: "pergunta", reply: lido.cada ? `Achei ${achados.join(" e ")} cada, mas não tenho certeza da quantidade. Qual foi o valor total?` : `Achei mais de um valor (${achados.join(" e ")}). Qual foi o valor total?`, campo: "valor", rascunho: lido });
        }
        if (!lido.data) return res.json({ tipo: "pergunta", reply: "Para qual dia? Diga, por exemplo: dia 10.", campo: "data", rascunho: lido });
        if (!lido.categoria) return res.json({ tipo: "pergunta", reply: `Entendi ${lido.tipo === "receita" ? "uma receita" : "uma despesa"} de ${reais(lido.valor)}${lido.descricao ? ` (${lido.descricao})` : ""}, mas não sei a categoria. Qual é?`, campo: "categoria", opcoes: lido.tipo === "receita" ? CATEGORIAS_RECEITA : CATEGORIAS_DESPESA, rascunho: lido });
        const descricao = lido.descricao || lido.categoria;
        const dados = { tipo: lido.tipo, valor: lido.valor, descricao, categoria: lido.categoria, formaPagamento: lido.formaPagamento || "Não informado", data: lido.data, status: lido.data > hoje ? "pendente" : lido.status || "pago" }; // futuro nunca é pago
        return res.json({ tipo: "confirmar", reply: "Entendi assim. Confirma?", proposta: { acao: "lancar", dados, resumo: [["Tipo", dados.tipo === "receita" ? "Receita" : "Despesa"], ["Descrição", dados.descricao], ["Valor", `${reais(dados.valor)}${lido.conta ? ` (${String(lido.conta).slice(0, 120)})` : ""}`], ["Categoria", dados.categoria], ["Forma de pagamento", dados.formaPagamento], ["Data", dataBr(dados.data)], ["Situação", dados.status === "pago" ? (dados.tipo === "receita" ? "Recebido" : "Pago") : dados.tipo === "receita" ? "A receber" : "Pendente"]] } });
      }
      case "lembrete": {
        for (const [campo, falta, pergunta] of [["valor", lido.valor == null, "Qual é o valor da conta?"], ["data", !lido.data, "Para qual dia é o lembrete? Diga, por exemplo: dia 10."], ["descricao", !lido.descricao && !lido.categoria, "De que é o lembrete? Diga, por exemplo: Luz."]]) {
          if (falta) return res.json({ tipo: "pergunta", reply: pergunta, campo, rascunho: lido });
        }
        const descricao = lido.descricao || lido.categoria;
        const categoria = lido.categoria || categorizar(descricao) || null;
        if (!categoria) return res.json({ tipo: "pergunta", reply: `Lembrete de ${descricao} (${reais(lido.valor)}, dia ${dataBr(lido.data)}). Qual é a categoria?`, campo: "categoria", opcoes: CATEGORIAS_DESPESA, rascunho: { ...lido, descricao } });
        const dados = { tipo: "despesa", valor: lido.valor, descricao, categoria, formaPagamento: lido.formaPagamento || "Não informado", data: lido.data, status: "pendente", lembrete: true };
        return res.json({ tipo: "confirmar", reply: "Vou criar uma conta a pagar com aviso. Confirma?", proposta: { acao: "lancar", dados, resumo: [["Conta a pagar", dados.descricao], ["Valor", `${reais(dados.valor)}${lido.conta ? ` (${String(lido.conta).slice(0, 120)})` : ""}`], ["Vence em", dataBr(dados.data)], ["Categoria", categoria], ["Aviso", "1 dia antes e no dia"]] } });
      }
      case "gasto_categoria": {
        const p = lido.periodo;
        const r = executeAssistantTool("spending_by_category", p ? { from: p.de, to: p.ate } : { month: hoje.slice(0, 7) }, data);
        if (!r.ok) return res.json({ tipo: "resposta", reply: "Não consegui calcular agora." });
        const quando = !p ? "neste mês" : p.de === p.ate ? `em ${dataBr(p.de)}` : `de ${dataBr(p.de)} a ${dataBr(p.ate)}`;
        const linhas = r.data.porCategoria;
        if (lido.geral) return res.json({ tipo: "resposta", reply: linhas.length ? `Gastos ${p ? quando : `de ${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`} por categoria:\n${linhas.map((l) => `• ${l.categoria}: ${reais(l.pago + l.pendente)}`).join("\n")}\nTotal pago: ${reais(r.data.totalPago)}; a pagar: ${reais(r.data.totalPendente)}.` : p ? `Não achei despesas ${quando}.` : "Você ainda não tem despesas neste mês." });
        const l = linhas.find((x) => norm(x.categoria) === norm(lido.categoria));
        return res.json({ tipo: "resposta", reply: l ? `Em ${lido.categoria} ${quando}: ${reais(l.pago)} pagos${l.pendente ? ` e ${reais(l.pendente)} a pagar` : ""}.` : p ? `Não achei despesas em ${lido.categoria} ${quando}.` : `Você ainda não tem despesas em ${lido.categoria} neste mês.` });
      }
      case "saldo": {
        const b = calculateAccountBalances(data.accounts, data.transactions);
        const contas = b.accounts.filter((c) => !data.accounts.find((a) => String(a._id) === String(c.id))?.archived);
        return res.json({ tipo: "resposta", reply: `Seu saldo total é ${reais(b.total)}.${contas.length > 1 ? `\n${contas.map((c) => `• ${c.name}: ${reais(c.balance)}`).join("\n")}` : ""}` });
      }
      case "vencimentos": {
        const itens = dueItems(data.transactions, hoje, lido.dias);
        if (!itens.length) return res.json({ tipo: "resposta", reply: lido.dias === 0 ? "Nada vence hoje." : lido.ate ? `Nada vence até ${dataBr(lido.ate)}.` : "Nada vence nos próximos 7 dias." });
        const total = itens.reduce((s, i) => s + i.valor, 0);
        return res.json({ tipo: "resposta", reply: `${lido.dias === 0 ? "Vence hoje" : lido.ate ? `Vence até ${dataBr(lido.ate)} (e atrasados)` : "Vence nos próximos 7 dias (e atrasados)"}:\n${itens.slice(0, 10).map((i) => `• ${dataBr(i.data)} ${i.descricao}: ${reais(i.valor)}${i.atrasado ? " (atrasado)" : ""}`).join("\n")}\nTotal: ${reais(total)}.` });
      }
      case "meta": {
        const metas = data.transactions.filter((t) => t.type === "meta");
        const procurada = norm(lido.nome || "");
        const achadas = procurada ? metas.filter((m) => norm(m.description).includes(procurada) || procurada.includes(norm(m.description))) : metas;
        if (!achadas.length) return res.json({ tipo: "resposta", reply: metas.length ? `Não achei uma meta chamada “${lido.nome}”. Suas metas: ${[...new Set(metas.map((m) => m.description))].join(", ")}.` : "Você ainda não tem metas. Crie uma em Planejamento." });
        const porNome = new Map();
        for (const m of achadas) { const k = norm(m.description); const v = porNome.get(k) || { nome: m.description, guardado: 0, alvo: 0 }; v.guardado += Number(m.amount || 0); v.alvo = Math.max(v.alvo, Number(m.goalTarget || 0)); porNome.set(k, v); }
        return res.json({ tipo: "resposta", reply: [...porNome.values()].map((v) => v.alvo > 0 ? (v.guardado >= v.alvo ? `Meta ${v.nome}: já alcançada (${reais(v.guardado)} de ${reais(v.alvo)}).` : `Meta ${v.nome}: faltam ${reais(v.alvo - v.guardado)} (${reais(v.guardado)} de ${reais(v.alvo)}).`) : `Meta ${v.nome}: ${reais(v.guardado)} guardados, mas sem valor de meta definido.`).join("\n") });
      }
      case "apagar_ultimo": {
        const t = ultimo(data.transactions, req.user._id);
        if (!t) return res.json({ tipo: "resposta", reply: "Não achei um lançamento seu para apagar (parcelas e contas fixas mensais eu não apago por aqui)." });
        return res.json({ tipo: "confirmar", reply: "Vou mandar este lançamento para a lixeira (dá para restaurar). Confirma?", proposta: { acao: "apagar", id: String(t._id), resumo: resumoTx(t) } });
      }
      case "corrigir_categoria": {
        const t = ultimo(data.transactions, req.user._id);
        if (!t) return res.json({ tipo: "resposta", reply: "Não achei um lançamento seu para corrigir." });
        if (!lido.categoria) return res.json({ tipo: "pergunta", reply: `Qual é a categoria certa para “${t.description}” (${reais(t.amount)})?`, campo: "categoria", opcoes: t.type === "receita" ? CATEGORIAS_RECEITA : CATEGORIAS_DESPESA, rascunho: { intencao: "corrigir_categoria" } });
        return res.json({ tipo: "confirmar", reply: "Vou trocar a categoria do último lançamento. Confirma?", proposta: { acao: "categoria", id: String(t._id), categoria: lido.categoria, resumo: [["Lançamento", t.description], ["Valor", reais(t.amount)], ["Categoria", `${t.category || "Outro"} → ${lido.categoria}`]] } });
      }
      default: {
        let guardada = false;
        if (texto) {
          const fresh = await User.findById(req.user._id).select("agentLearnAt").lean();
          if (fresh?.agentLearnAt) { const limpo = anonimizar(texto); if (limpo) { await AgentPhrase.create({ texto: limpo }).catch(() => undefined); guardada = true; } }
        }
        void writeSpaceId;
        return res.json({ tipo: "nao_entendi", reply: "Não entendi. Eu sei fazer estas coisas:", comandos: COMANDOS, fraseGuardada: guardada });
      }
    }
  }));

  // ---------- confirmação: só aqui muda dados ----------
  app.post("/api/spaces/:spaceId/agent/confirm", auth, exigirPlano("assistente"), wrap(async (req, res) => {
    const { writeSpaceId, viewIds } = await contexto(req);
    const acao = String(req.body?.acao || "");
    const nome = String(req.user.name || "Usuário");
    if (acao === "lancar") {
      const d = req.body?.dados || {};
      const requestId = typeof req.body?.requestId === "string" ? req.body.requestId.slice(0, 80) : "";
      if (requestId) { const igual = await Transaction.findOne({ spaceId: writeSpaceId, requestId }); if (igual) return res.json({ reply: "Já estava salvo.", duplicate: true }); }
      const accountId = await normalizeAccountIdForSpace(undefined, writeSpaceId, nome, { multi: await multiAccountOn(req.user) });
      const input = transactionInput({ type: d.tipo, description: d.descricao, amount: d.valor, date: d.data, status: String(d.data) > hojeFortaleza() ? "pendente" : d.status, category: d.categoria, paymentMethod: d.formaPagamento, ...(d.lembrete ? { reminderDays: [1, 0] } : {}) }, accountId, req.user);
      if (!["receita", "despesa"].includes(input.type)) throw new InputError("O agente só lança despesa e receita.");
      const doc = await Transaction.create({ ...input, spaceId: writeSpaceId, recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: input.amount, origin: "agente", ...(requestId ? { requestId } : {}) });
      await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "create", entityType: "transaction", entityId: doc._id, summary: `Agente lançou: ${input.description}`.slice(0, 180), after: doc, actorKind: "assistente", actorName: AGENTE });
      return res.status(201).json({ reply: d.lembrete ? `Pronto: conta a pagar criada com aviso (${reais(input.amount)}, ${dataBr(input.date)}).` : `Pronto: ${input.type === "receita" ? "receita" : "despesa"} de ${reais(input.amount)} salva em ${input.category}.`, id: String(doc._id) });
    }
    const alvo = mongoose.isValidObjectId(req.body?.id) ? await Transaction.findOne({ _id: req.body.id, spaceId: { $in: viewIds } }) : null;
    if (!alvo) throw new InputError("Lançamento não encontrado.");
    if (String(alvo.createdBy) !== String(req.user._id)) { const e = new Error("Somente quem criou o lançamento pode alterá-lo."); e.status = 403; throw e; }
    if (alvo.seriesId || !["receita", "despesa", "divida"].includes(alvo.type)) throw new InputError("Este lançamento faz parte de uma série ou é de outro tipo. Altere pelo app.");
    if (acao === "apagar") {
      await recordAudit({ spaceId: alvo.spaceId, user: req.user, action: "delete", entityType: "transaction", entityId: alvo._id, summary: `Lançamento excluído: ${alvo.description}`.slice(0, 180), before: [alvo], actorKind: "assistente", actorName: AGENTE });
      await Transaction.deleteOne({ _id: alvo._id });
      return res.json({ reply: `Pronto: “${alvo.description}” foi para a lixeira. Dá para restaurar em Configurações → Lixeira.` });
    }
    if (acao === "categoria") {
      const categoria = categoriaPorNome(req.body?.categoria);
      if (!categoria) throw new InputError("Categoria inválida.");
      const antes = alvo.toObject();
      alvo.category = categoria;
      Object.assign(alvo, { lastEditedByKind: "assistente", lastEditedByName: AGENTE, lastEditedAt: new Date() });
      alvo.lastEditedByUserId = undefined;
      await alvo.save();
      await recordAudit({ spaceId: alvo.spaceId, user: req.user, action: "update", entityType: "transaction", entityId: alvo._id, summary: `Agente corrigiu a categoria: ${alvo.description}`.slice(0, 180), before: antes, after: alvo, actorKind: "assistente", actorName: AGENTE });
      return res.json({ reply: `Pronto: a categoria de “${alvo.description}” agora é ${categoria}.` });
    }
    throw new InputError("Ação desconhecida.");
  }));

  // ---------- importar extrato (OFX/CSV) ----------
  app.post("/api/spaces/:spaceId/import/preview", auth, exigirPlano("extrato"), wrap(async (req, res) => {
    const { viewIds } = await contexto(req);
    if (typeof req.body?.conteudo !== "string" || !req.body.conteudo.trim()) throw new InputError("Escolha um arquivo de extrato.");
    const lido = lerExtrato(req.body?.nome, req.body.conteudo);
    if (lido.erro) return res.status(400).json({ message: lido.erro });
    const datas = lido.linhas.map((l) => l.data).sort();
    const data = await carregar(viewIds);
    const margem = (iso, d) => { const x = new Date(`${iso}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
    const existentes = data.transactions.filter((t) => t.date >= margem(datas[0], -2) && t.date <= margem(datas.at(-1), 2));
    const saldoAntes = calculateAccountBalances(data.accounts, data.transactions).total;
    const linhas = lido.linhas.map((l) => ({
      id: idLinha(l), data: l.data, descricao: l.descricao, valor: l.valor, tipo: l.valor < 0 ? "despesa" : "receita",
      categoria: categorizar(l.descricao), duplicado: marcaDuplicado(l, existentes)
    }));
    res.json({ formato: lido.formato, cortado: lido.cortado, limite: MAX_LINHAS, linhas, saldoAntes, categorias: { despesa: CATEGORIAS_DESPESA, receita: CATEGORIAS_RECEITA } });
  }));

  app.post("/api/spaces/:spaceId/import/confirm", auth, exigirPlano("extrato"), wrap(async (req, res) => {
    const { writeSpaceId } = await contexto(req);
    if (req.body?.confirmado !== true) throw new InputError("Confirme depois de conferir a lista.");
    const itens = req.body?.linhas;
    if (!Array.isArray(itens) || !itens.length) throw new InputError("Não há lançamentos para importar.");
    if (itens.length > MAX_LINHAS) throw new InputError(`Importe até ${MAX_LINHAS} lançamentos por vez.`);
    if (itens.some((l) => !l || typeof l !== "object")) throw new InputError("Há um item vazio na lista. Envie o arquivo de novo.");
    const accountId = await normalizeAccountIdForSpace(undefined, writeSpaceId, req.user.name, { multi: await multiAccountOn(req.user) });
    const ids = itens.map((l) => String(l.id || "").slice(0, 80));
    const jaFeitos = new Set((await Transaction.find({ spaceId: writeSpaceId, requestId: { $in: ids } }).select("requestId").lean()).map((t) => t.requestId));
    const docs = [];
    itens.forEach((l, i) => {
      if (jaFeitos.has(ids[i])) return;
      if (ids[i]) jaFeitos.add(ids[i]);
      const tipo = Number(l.valor) < 0 ? "despesa" : "receita";
      const categoria = categoriaPorNome(l.categoria);
      if (!categoria) throw new InputError(`Escolha a categoria do item ${i + 1} (${String(l.descricao || "").slice(0, 40)}).`);
      let input;
      try { input = transactionInput({ type: tipo, description: String(l.descricao || "").slice(0, 160), amount: Math.abs(Number(l.valor)), date: l.data, status: "pago", category: categoria, paymentMethod: "Extrato importado" }, accountId, req.user); }
      catch (error) { throw new InputError(`Item ${i + 1}: ${error.message}`); }
      docs.push({ ...input, spaceId: writeSpaceId, recurrence: "none", installmentNumber: 1, installmentCount: 1, totalAmount: input.amount, origin: "importacao", requestId: ids[i] });
    });
    const criados = docs.length ? await Transaction.insertMany(docs) : [];
    if (criados.length) await recordAudit({ spaceId: writeSpaceId, user: req.user, action: "create", entityType: "transaction", entityId: criados[0]._id, summary: `Extrato importado: ${criados.length} lançamento(s)`, actorKind: "pessoa" });
    res.status(201).json({ criados: criados.length, ignorados: itens.length - criados.length });
  }));
}
