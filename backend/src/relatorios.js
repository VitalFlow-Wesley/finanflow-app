// Relatórios inteligentes: configuração, geração agendada, sininho e aviso no aparelho (Web Push).
// Tudo é da própria pessoa: o usuário vem SEMPRE da sessão e os dados são só do espaço individual dela. Mesmo no modo casal nada do
// parceiro entra no relatório guardado (se o casal se desfizer, não sobra dado do outro).
import mongoose from "mongoose";
import * as webPush from "web-push";
import { InputError, oneOf } from "./validation.js";
import { FUSO_PADRAO, TIPOS, TITULOS, corpoDoAviso, dataLocal, fusoValido, montarRelatorio, nomePeriodo, periodoFechado, proximoHorario } from "./relatorio-core.js";

// TRAVA DO PLANO PAGO: hoje liberado para todos. Quando virar recurso pago, a regra entra SÓ aqui (ex.: return usuario.planCode === "PREMIUM").
// Já é conferida ao ligar, ao gerar na hora e na geração agendada; a tela recebe "liberado" em GET /api/reports/settings.
export function relatoriosInteligentesLiberado(_usuario) {
  return true;
}

const Id = mongoose.Schema.Types.ObjectId;
const { Schema } = mongoose;
const porTipo = (campo) => Object.fromEntries(TIPOS.map((tipo) => [tipo, campo]));

export const ReportConfig = mongoose.model("ReportConfig", new Schema({
  userId: { type: Id, required: true, unique: true },
  ativo: { type: Boolean, default: false, index: true },
  frequencias: porTipo({ type: Boolean, default: false }),
  hora: { type: String, default: "08:00", match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  diaSemana: { type: Number, default: 1, min: 0, max: 6 },
  diaMes: { type: Number, default: 1, min: 1, max: 28 },
  fuso: { type: String, default: FUSO_PADRAO, maxlength: 60 },
  // Próximo horário de cada tipo. Se o servidor dormiu, fica no passado e é a fila do que falta gerar.
  proximo: porTipo({ type: Date }),
}, { timestamps: true }));

const reportSchema = new Schema({
  userId: { type: Id, required: true },
  tipo: { type: String, enum: TIPOS, required: true },
  inicio: { type: String, required: true },
  fim: { type: String, required: true },
  origem: { type: String, enum: ["agendado", "agora"], required: true },
  conteudo: { type: Schema.Types.Mixed, required: true },
  geradoEm: { type: Date, required: true },
  lidoEm: { type: Date, default: null },
  conferidoEm: { type: Date, default: null },
  avisadoEm: { type: Date, default: null },
}, { timestamps: true });
// Um relatório por pessoa, tipo e período: rodar de novo (ou em dois processos) nunca duplica.
reportSchema.index({ userId: 1, tipo: 1, inicio: 1 }, { unique: true });
reportSchema.index({ userId: 1, geradoEm: -1 });
export const SmartReport = mongoose.model("SmartReport", reportSchema);

export const PushDevice = mongoose.model("PushDevice", new Schema({
  userId: { type: Id, required: true, index: true },
  sessionId: { type: Id, index: true },
  passwordVersion: { type: Number, default: 0 },
  endpoint: { type: String, required: true, unique: true, maxlength: 1000 },
  keys: { p256dh: { type: String, required: true, maxlength: 200 }, auth: { type: String, required: true, maxlength: 100 } },
}, { timestamps: true }));

// ---------- limpeza (saída, exclusão de conta, zerar dados) ----------
export const esquecerAparelhos = (filtro) => PushDevice.deleteMany(filtro);
export const apagarRelatorios = (userId, session) => SmartReport.deleteMany({ userId }, { session });
export async function apagarTudoDeRelatorios(userId, session) {
  for (const Model of [ReportConfig, SmartReport, PushDevice]) await Model.deleteMany({ userId }, { session });
}

// ---------- aviso no aparelho ----------
// O endereço vem do navegador da pessoa: só aceitamos os serviços de push conhecidos, para o servidor nunca chamar um endereço qualquer.
const SERVICOS_PUSH = [/^fcm\.googleapis\.com$/, /^[a-z0-9.-]+\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^[a-z0-9.-]+\.notify\.windows\.com$/];
export function enderecoPushValido(endereco) {
  if (typeof endereco !== "string" || endereco.length > 1000) return false;
  try { const url = new URL(endereco); return url.protocol === "https:" && !url.port && !url.username && !url.password && SERVICOS_PUSH.some((regra) => regra.test(url.hostname)); } catch { return false; }
}
// Sem as três variáveis (ou com valor inválido) o push fica desligado e o relatório chega só no sininho.
export function criarPush({ env = process.env, enviar = webPush.sendNotification } = {}) {
  const publicKey = String(env.VAPID_PUBLIC_KEY || "").trim(), privateKey = String(env.VAPID_PRIVATE_KEY || "").trim(), subject = String(env.VAPID_SUBJECT || "").trim();
  if (!publicKey || !privateKey || !subject) return { chave: null, avisar: async () => 0 };
  const vapidDetails = { subject, publicKey, privateKey };
  try { webPush.getVapidHeaders("https://fcm.googleapis.com", subject, publicKey, privateKey, "aes128gcm"); } catch (error) {
    console.error("Push desligado: chaves VAPID inválidas.", error?.name);
    return { chave: null, avisar: async () => 0 };
  }
  return {
    chave: publicKey,
    // O aviso leva o título, o id e o resumo curto com os valores, para ler sem abrir o app. O conteúdo vai cifrado até o aparelho.
    async avisar(usuario, relatorio) {
      const aparelhos = await PushDevice.find({ userId: usuario._id, passwordVersion: Number(usuario.passwordVersion || 0) }).lean();
      const corpo = JSON.stringify({ titulo: TITULOS[relatorio.tipo], id: String(relatorio._id), corpo: corpoDoAviso(relatorio.conteudo) });
      const envios = await Promise.all(aparelhos.map(async (aparelho) => {
        try { await enviar({ endpoint: aparelho.endpoint, keys: aparelho.keys }, corpo, { vapidDetails, TTL: 86400, timeout: 10000 }); return true; } catch (error) {
          if ([404, 410].includes(error?.statusCode)) await PushDevice.deleteOne({ _id: aparelho._id }); // o aparelho cancelou
          else console.error("Falha ao avisar um aparelho:", error?.name, error?.statusCode || "");
          return false;
        }
      }));
      return envios.filter(Boolean).length;
    },
  };
}

// ---------- geração ----------
const MAX_POR_RODADA = 31; // atraso maior que isso continua na rodada seguinte; nada é pulado

export function criarRelatorios({ User, Space, Account, Transaction, CategoryLimit, accessDenied, push = criarPush() }) {
  async function dadosDaPessoa(userId) {
    const espaco = await Space.findOne({ type: "individual", ownerId: userId }).select("_id").lean();
    if (!espaco) return { accounts: [], transactions: [], limites: [] };
    const meu = { spaceId: espaco._id };
    const [accounts, transactions, limites] = await Promise.all([
      Account.find(meu).select("name balance").lean(),
      Transaction.find(meu).select("type description amount date status fundingSource category accountId toAccountId").lean(),
      CategoryLimit.find(meu).select("category limit").sort({ category: 1 }).lean(),
    ]);
    return { accounts, transactions, limites };
  }

  // Devolve { relatorio, novo }. "novo" = agora existe um relatório agendado que antes não existia.
  async function gravar({ userId, tipo, dia, fuso, origem, agora, dados }) {
    const periodo = periodoFechado(tipo, dia);
    const chave = { userId, tipo, inicio: periodo.inicio };
    const pronto = { fim: periodo.fim, geradoEm: agora, conteudo: montarRelatorio({ tipo, periodo, hoje: dataLocal(agora, fuso), ...dados }) };
    for (let tentativa = 0; tentativa < 3; tentativa += 1) {
      const existente = await SmartReport.findOne(chave);
      if (!existente) {
        try { return { relatorio: await SmartReport.create({ ...chave, ...pronto, origem }), novo: true }; } catch (error) { if (error?.code !== 11000) throw error; continue; }
      }
      if (origem === "agendado") {
        if (existente.origem === "agendado") return { relatorio: existente, novo: false };
        // A pessoa já tinha gerado este período na mão: o agendado atualiza o mesmo relatório, sem criar outro.
        const virou = await SmartReport.findOneAndUpdate({ _id: existente._id, origem: "agora" }, { $set: { ...pronto, origem, lidoEm: null } }, { returnDocument: "after" });
        if (virou) return { relatorio: virou, novo: true };
        continue;
      }
      const atualizado = await SmartReport.findOneAndUpdate({ _id: existente._id }, { $set: pronto }, { returnDocument: "after" });
      if (atualizado) return { relatorio: atualizado, novo: false };
    }
    throw new Error("Não foi possível gravar o relatório.");
  }

  // Gera tudo o que venceu para uma pessoa, um relatório por horário perdido, e avisa o aparelho só do mais recente de cada tipo.
  async function processar(config, agora = new Date()) {
    const user = await User.findById(config.userId);
    if (!user) { await apagarTudoDeRelatorios(config.userId); return 0; }
    const liberado = !accessDenied(user) && relatoriosInteligentesLiberado(user);
    let dados = null, total = 0;
    for (const tipo of TIPOS) {
      let horario = config.proximo?.[tipo], ultimo = null;
      for (let i = 0; config.frequencias?.[tipo] && horario && horario <= agora && i < MAX_POR_RODADA; i += 1) {
        if (liberado) {
          dados ||= await dadosDaPessoa(user._id);
          const { relatorio, novo } = await gravar({ userId: user._id, tipo, dia: dataLocal(horario, config.fuso), fuso: config.fuso, origem: "agendado", agora, dados });
          if (novo) total += 1;
          ultimo = relatorio;
        }
        // Conta bloqueada ou com teste vencido não acumula fila: volta a receber a partir do próximo horário.
        const seguinte = proximoHorario(tipo, config, liberado ? horario : agora);
        const andou = await ReportConfig.updateOne({ _id: config._id, ativo: true, [`proximo.${tipo}`]: horario }, { $set: { [`proximo.${tipo}`]: seguinte } });
        if (!andou.matchedCount) break; // outra rodada (ou uma troca de configuração) já cuidou deste horário
        horario = seguinte;
      }
      if (ultimo) await avisarUmaVez(user, ultimo);
    }
    // Conta apagada no meio da geração: não deixa relatório órfão.
    if (total && !(await User.exists({ _id: user._id }))) await apagarTudoDeRelatorios(user._id);
    return total;
  }
  async function avisarUmaVez(user, relatorio) {
    const vez = await SmartReport.updateOne({ _id: relatorio._id, origem: "agendado", avisadoEm: null }, { $set: { avisadoEm: new Date() } });
    if (vez.modifiedCount) await push.avisar(user, relatorio);
  }

  const vencidos = (agora) => ({ ativo: true, $or: TIPOS.map((tipo) => ({ [`frequencias.${tipo}`]: true, [`proximo.${tipo}`]: { $lte: agora } })) });
  let rodando = false;
  async function rodada(agora = new Date()) {
    if (rodando) return 0;
    rodando = true;
    let total = 0;
    try {
      for (const config of await ReportConfig.find(vencidos(agora))) {
        try { total += await processar(config, agora); } catch (error) { console.error("Falha ao gerar relatório:", error?.name, error?.message); }
      }
    } finally { rodando = false; }
    return total;
  }
  async function porEmDia(userId, agora = new Date()) {
    const config = await ReportConfig.findOne({ userId, ...vencidos(agora) });
    return config ? processar(config, agora) : 0;
  }

  // Ao acordar gera o que ficou para trás; depois confere a cada minuto.
  function iniciar() {
    const tentar = () => rodada().catch((error) => console.error("Falha na rodada de relatórios:", error?.name, error?.message));
    tentar();
    setInterval(tentar, 60000).unref();
  }

  async function salvarConfig(user, body, agora = new Date()) {
    if (typeof body?.ativo !== "boolean") throw new InputError("Informe se os relatórios ficam ligados.");
    const atual = await ReportConfig.findOne({ userId: user._id }).lean();
    if (!body.ativo) {
      await ReportConfig.updateOne({ userId: user._id }, { $set: { ativo: false, proximo: {} } }, { upsert: true });
      await PushDevice.deleteMany({ userId: user._id });
      return ReportConfig.findOne({ userId: user._id }).lean();
    }
    const frequencias = Object.fromEntries(TIPOS.map((tipo) => [tipo, body.frequencias?.[tipo] === true]));
    if (!TIPOS.some((tipo) => frequencias[tipo])) throw new InputError("Escolha pelo menos uma frequência.");
    const inteiro = (valor, min, max, texto) => { if (!Number.isInteger(valor) || valor < min || valor > max) throw new InputError(texto); return valor; };
    if (typeof body.hora !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.hora)) throw new InputError("Escolha um horário válido.");
    const fuso = body.fuso ?? atual?.fuso ?? FUSO_PADRAO;
    if (!fusoValido(fuso)) throw new InputError("Fuso horário inválido.");
    const novo = { ativo: true, frequencias, hora: body.hora, fuso, diaSemana: inteiro(body.diaSemana ?? 1, 0, 6, "Escolha um dia da semana."), diaMes: inteiro(body.diaMes ?? 1, 1, 28, "Escolha um dia do mês de 1 a 28.") };
    if (atual?.ativo) await porEmDia(user._id, agora); // o que já venceu sai com a regra antiga
    const fila = atual?.ativo ? (await ReportConfig.findOne({ userId: user._id }).lean())?.proximo || {} : {};
    novo.proximo = {};
    for (const tipo of TIPOS.filter((nome) => frequencias[nome])) {
      const seguinte = proximoHorario(tipo, novo, agora), antigo = atual?.frequencias?.[tipo] ? fila[tipo] : null;
      // Trocar o horário não pode pular período: se o novo horário só viria no período seguinte, este último sai no horário antigo.
      const pularia = antigo && periodoFechado(tipo, dataLocal(seguinte, fuso)).inicio > periodoFechado(tipo, dataLocal(antigo, fuso)).inicio;
      novo.proximo[tipo] = pularia ? antigo : seguinte;
    }
    return ReportConfig.findOneAndUpdate({ userId: user._id }, { $set: novo }, { upsert: true, returnDocument: "after", runValidators: true }).lean();
  }

  async function gerarAgora(user, body, agora = new Date()) {
    const tipo = oneOf(body?.tipo, TIPOS, "Tipo de relatório");
    const config = await ReportConfig.findOne({ userId: user._id }).lean();
    const fuso = fusoValido(body?.fuso) ? body.fuso : config?.fuso || FUSO_PADRAO;
    return (await gravar({ userId: user._id, tipo, dia: dataLocal(agora, fuso), fuso, origem: "agora", agora, dados: await dadosDaPessoa(user._id) })).relatorio;
  }

  return { push, rodada, porEmDia, processar, iniciar, salvarConfig, gerarAgora };
}

// ---------- rotas ----------
const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const configPublica = (c) => ({ ativo: Boolean(c?.ativo), frequencias: Object.fromEntries(TIPOS.map((tipo) => [tipo, c?.frequencias?.[tipo] === true])), hora: c?.hora || "08:00", diaSemana: c?.diaSemana ?? 1, diaMes: c?.diaMes ?? 1, fuso: c?.fuso || FUSO_PADRAO });
const resumoPublico = (r) => ({ id: String(r._id), tipo: r.tipo, titulo: TITULOS[r.tipo], periodo: nomePeriodo(r.tipo, r), inicio: r.inicio, fim: r.fim, origem: r.origem, geradoEm: r.geradoEm, lido: Boolean(r.lidoEm), conferidoEm: r.conferidoEm, veredito: r.conteudo.veredito });

export function registerReportRoutes(app, { auth, rateLimit, servico }) {
  const teto = (padrao) => Number(process.env.REPORT_RATE_LIMIT_MAX) || padrao;
  // O limite conta por pessoa (vem depois do auth): pela Vercel, muita gente chega com o mesmo IP.
  const leitura = [auth, rateLimit({ windowMs: 15 * 60000, max: teto(300), scope: "relatorios-leitura", porUsuario: true })];
  const escrita = [auth, rateLimit({ windowMs: 15 * 60000, max: teto(60), scope: "relatorios-escrita", porUsuario: true })];
  const gerar = [auth, rateLimit({ windowMs: 15 * 60000, max: teto(10), scope: "relatorios-gerar", porUsuario: true })];
  const exigirLiberado = (req, res, next) => (relatoriosInteligentesLiberado(req.user) ? next() : res.status(403).json({ code: "REPORTS_LOCKED", message: "Os relatórios inteligentes não estão disponíveis para sua conta." }));
  // A primeira leitura (ou conferência) é a que fica registrada: por isso o filtro { campo: null }.
  const meuRelatorio = async (req, marcar = []) => {
    if (!mongoose.isValidObjectId(req.params.id)) return null;
    const filtro = { _id: req.params.id, userId: req.user._id };
    for (const campo of marcar) await SmartReport.updateOne({ ...filtro, [campo]: null }, { $set: { [campo]: new Date() } });
    return SmartReport.findOne(filtro).lean();
  };
  const naoAchado = (res) => res.status(404).json({ message: "Relatório não encontrado." });

  app.get("/api/reports/settings", leitura, wrap(async (req, res) => {
    const config = await ReportConfig.findOne({ userId: req.user._id }).lean();
    res.json({ config: configPublica(config), novo: !config, liberado: relatoriosInteligentesLiberado(req.user), pushKey: servico.push.chave });
  }));
  app.put("/api/reports/settings", escrita, wrap(async (req, res, next) => (req.body?.ativo === false ? next() : exigirLiberado(req, res, next))), wrap(async (req, res) => {
    res.json({ config: configPublica(await servico.salvarConfig(req.user, req.body)) });
  }));
  app.post("/api/reports/generate", gerar, exigirLiberado, wrap(async (req, res) => {
    const relatorio = await servico.gerarAgora(req.user, req.body);
    res.status(201).json({ relatorio: { ...resumoPublico(relatorio), conteudo: relatorio.conteudo } });
  }));
  app.get("/api/reports", leitura, wrap(async (req, res) => {
    // Se o servidor acabou de acordar com este pedido, o atrasado já sai na lista.
    await servico.porEmDia(req.user._id).catch((error) => console.error("Falha ao pôr relatórios em dia:", error?.name, error?.message));
    const [lista, naoLidos, config] = await Promise.all([
      SmartReport.find({ userId: req.user._id }).sort({ geradoEm: -1, inicio: -1 }).limit(60).lean(),
      SmartReport.countDocuments({ userId: req.user._id, lidoEm: null }),
      ReportConfig.findOne({ userId: req.user._id }).select("ativo").lean(),
    ]);
    res.json({ relatorios: lista.map(resumoPublico), naoLidos, ativo: Boolean(config?.ativo) });
  }));
  app.get("/api/reports/:id", leitura, wrap(async (req, res) => {
    const r = await meuRelatorio(req);
    return r ? res.json({ relatorio: { ...resumoPublico(r), conteudo: r.conteudo } }) : naoAchado(res);
  }));
  for (const [acao, campos] of [["read", ["lidoEm"]], ["confirm", ["lidoEm", "conferidoEm"]]]) {
    app.post(`/api/reports/:id/${acao}`, escrita, wrap(async (req, res) => {
      const r = await meuRelatorio(req, campos);
      return r ? res.json({ relatorio: resumoPublico(r) }) : naoAchado(res);
    }));
  }

  app.post("/api/push/devices", escrita, wrap(async (req, res) => {
    const { endpoint, keys } = req.body || {};
    const chave = (valor, max) => typeof valor === "string" && valor.length <= max && /^[A-Za-z0-9_-]+=*$/.test(valor);
    if (!enderecoPushValido(endpoint) || !chave(keys?.p256dh, 200) || !chave(keys?.auth, 100)) throw new InputError("Este aparelho não pôde ser registrado para avisos.");
    // Aparelho emprestado: o endereço passa a ser de quem está com a sessão aberta nele; com os relatórios desligados, ninguém fica nele.
    if (!servico.push.chave || !(await ReportConfig.exists({ userId: req.user._id, ativo: true }))) { await PushDevice.deleteOne({ endpoint }); return res.json({ registrado: false }); }
    await PushDevice.findOneAndUpdate({ endpoint }, { $set: { userId: req.user._id, sessionId: req.authSession._id, passwordVersion: Number(req.user.passwordVersion || 0), keys: { p256dh: keys.p256dh, auth: keys.auth } } }, { upsert: true });
    // No máximo 10 aparelhos por pessoa: os mais antigos saem.
    const sobras = await PushDevice.find({ userId: req.user._id }).sort({ updatedAt: -1 }).skip(10).select("_id").lean();
    if (sobras.length) await PushDevice.deleteMany({ _id: { $in: sobras.map((item) => item._id) } });
    return res.json({ registrado: true });
  }));
  app.delete("/api/push/devices", escrita, wrap(async (req, res) => {
    await PushDevice.deleteOne({ userId: req.user._id, endpoint: String(req.body?.endpoint || "") });
    res.json({ ok: true });
  }));
}
