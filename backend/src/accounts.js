// Multiconta, etapa 2: regras puras (sem banco). As rotas em server.js só chamam estas funções.
// Tudo isto só vale quando a chave "multiconta" está ligada; desligada, o comportamento antigo
// (uma conta automática por espaço) permanece intacto.
import { InputError, requiredText, optionalText, moneyValue } from "./validation.js";

export const MULTI_ACCOUNT_FLAG = "multiconta";
export const MAX_ACCOUNTS_PER_PERSON = 6;
export const ACCOUNT_KINDS = ["corrente", "poupanca", "cartao", "investimento", "dinheiro", "outro"];
export const ACCOUNT_ICONS = ["banco", "carteira", "cartao", "cofre", "moeda", "grafico"];

export class ConflictError extends InputError {
  constructor(message) {
    super(message);
    this.name = "ConflictError";
    this.status = 409;
  }
}

const sameId = (a, b) => String(a) === String(b);
const normalizeName = (value) => String(value ?? "").trim().toLowerCase();
const activeOf = (accounts) => (Array.isArray(accounts) ? accounts : []).filter((account) => !account.archived);

// Diferente das chaves antigas (ausente = ligada), aqui ausente ou inativa = DESLIGADA.
export function featureEnabledForUser(flag, user = {}, role = "USER") {
  if (!flag || !flag.active) return false;
  switch (flag.audience) {
    case "ALL": return true;
    case "ADMINS": return role !== "USER";
    case "PREMIUM": return user?.planCode === "PREMIUM";
    case "TEST_GROUP": return user?.trialStatus === "ACTIVE";
    default: return false;
  }
}

function parseBalance(value) {
  if (typeof value !== "number" && typeof value !== "string") throw new InputError("Informe um saldo válido.");
  const amount = moneyValue(value, { label: "Saldo" });
  return Math.round(amount * 100) / 100;
}

// Só devolve campos conhecidos: identidade (espaço, dono, id) nunca vem do cliente.
export function parseAccountInput(body, user = {}, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("Dados da conta inválidos.");
  const result = {};

  if (!partial || body.name !== undefined) {
    if (body.name !== undefined && body.name !== null && typeof body.name !== "string") throw new InputError("Nome da conta deve ser texto.");
    result.name = requiredText(body.name, "Nome da conta", 80);
  }
  if (!partial || body.ownerName !== undefined) {
    if (body.ownerName !== undefined && body.ownerName !== null && typeof body.ownerName !== "string") throw new InputError("Responsável deve ser texto.");
    result.ownerName = optionalText(body.ownerName, user?.name || "Individual", 80);
  }
  if (!partial) {
    result.balance = body.balance === undefined || body.balance === null || body.balance === "" ? 0 : parseBalance(body.balance);
  } else if (body.balance !== undefined) {
    result.balance = parseBalance(body.balance);
  }
  if (body.kind !== undefined) {
    if (!ACCOUNT_KINDS.includes(body.kind)) throw new InputError("Tipo de conta inválido.");
    result.kind = body.kind;
  }
  if (body.color !== undefined) {
    if (body.color !== "" && !/^#[0-9a-fA-F]{6}$/.test(String(body.color))) throw new InputError("Cor inválida. Use o formato #RRGGBB.");
    result.color = String(body.color).toUpperCase();
  }
  if (body.icon !== undefined) {
    if (body.icon !== "" && !ACCOUNT_ICONS.includes(body.icon)) throw new InputError("Ícone inválido.");
    result.icon = body.icon;
  }
  if (body.bankCode !== undefined) {
    // Código COMPE do banco (3 dígitos), usado só para mostrar o logo certo; vazio = sem banco.
    if (body.bankCode !== "" && !/^\d{3}$/.test(String(body.bankCode))) throw new InputError("Código do banco inválido.");
    result.bankCode = String(body.bankCode);
  }
  if (partial && body.archived !== undefined) {
    if (typeof body.archived !== "boolean") throw new InputError("Arquivada deve ser verdadeiro ou falso.");
    result.archived = body.archived;
  }
  if (partial && Object.keys(result).length === 0) throw new InputError("Nenhum campo para atualizar.");
  return result;
}

function limitError() {
  return new ConflictError(`Limite de ${MAX_ACCOUNTS_PER_PERSON} contas atingido. Arquive ou exclua uma conta para criar outra.`);
}

export function assertCanCreate(accounts, name) {
  const active = activeOf(accounts);
  if (active.length >= MAX_ACCOUNTS_PER_PERSON) throw limitError();
  if (active.some((account) => normalizeName(account.name) === normalizeName(name))) throw new ConflictError("Já existe uma conta com esse nome.");
}

export function assertCanUpdate({ account, patch, accounts }) {
  const otherActive = activeOf((accounts || []).filter((item) => !sameId(item._id, account._id)));
  if (patch.archived === true && !account.archived && otherActive.length === 0) throw new ConflictError("Mantenha pelo menos uma conta ativa.");
  const becomesActive = patch.archived === false && Boolean(account.archived);
  if (becomesActive && otherActive.length >= MAX_ACCOUNTS_PER_PERSON) throw limitError();
  const willBeActive = patch.archived === undefined ? !account.archived : !patch.archived;
  if (willBeActive && (patch.name !== undefined || becomesActive)) {
    const name = patch.name ?? account.name;
    if (otherActive.some((item) => normalizeName(item.name) === normalizeName(name))) throw new ConflictError("Já existe uma conta com esse nome. Se ela estiver vazia, exclua-a ou mescle uma na outra.");
  }
}

// Excluir só vale para conta VAZIA: sem lançamentos (nem como origem/destino de transferência) e sem saldo
// inicial. Com movimento, o caminho é arquivar ou mesclar, assim nenhum lançamento some e o total não muda.
export function assertCanDelete({ account, accounts, confirmName, transactionCount = 0 }) {
  const others = (accounts || []).filter((item) => !sameId(item._id, account._id));
  if (others.length === 0) throw new ConflictError("Não é possível excluir a única conta.");
  if (!account.archived && activeOf(others).length === 0) throw new ConflictError("Mantenha pelo menos uma conta ativa. Reative ou crie outra antes de excluir esta.");
  if (transactionCount > 0) throw new ConflictError(`Esta conta tem ${transactionCount} lançamento${transactionCount === 1 ? "" : "s"}. Só é possível excluir conta vazia: arquive ou mescle com outra conta.`);
  if (Math.round(Number(account.balance || 0) * 100) !== 0) throw new ConflictError("Esta conta tem saldo inicial. Zere o saldo ou mescle com outra conta antes de excluir.");
  if (account.isPrimary) throw new ConflictError("Esta é a conta principal. Defina outra conta como principal antes de excluir.");
  if (typeof confirmName !== "string" || normalizeName(confirmName) !== normalizeName(account.name)) {
    throw new InputError("Digite o nome da conta para confirmar a exclusão.");
  }
}

// Mesclar: move tudo da origem para o destino. Não perde lançamento e o saldo total fica igual.
export function assertCanMerge({ from, to, accounts }) {
  if (!from || !to) throw new InputError("Escolha a conta de origem e a de destino.");
  if (sameId(from._id, to._id)) throw new ConflictError("Origem e destino precisam ser contas diferentes.");
  if (to.archived) throw new ConflictError("A conta de destino está arquivada. Reative-a ou escolha outra.");
  const remainingActive = activeOf((accounts || []).filter((item) => !sameId(item._id, from._id)));
  if (!remainingActive.length) throw new ConflictError("Mantenha pelo menos uma conta ativa.");
}

// Escolhe a conta de um lançamento. `currentAccountId` permite editar um lançamento que já está
// numa conta arquivada sem precisar reativá-la.
export function chooseAccountForTransaction({ requestedId, currentAccountId, accounts }) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (requestedId !== undefined && requestedId !== null && requestedId !== "") {
    const match = list.find((account) => sameId(account._id, requestedId));
    if (!match) throw new InputError("Conta inválida para este espaço.");
    const keepsCurrent = currentAccountId !== undefined && currentAccountId !== null && sameId(currentAccountId, match._id);
    if (match.archived && !keepsCurrent) throw new InputError("Esta conta está arquivada. Reative-a para lançar nela.");
    return match;
  }
  const active = activeOf(list);
  if (active.length === 0) throw new InputError("Crie uma conta em Contas (com o nome do seu banco) antes de lançar.");
  return active.find((account) => account.isPrimary) ?? active[0];
}

// Cópia gravada na auditoria ANTES de apagar, para a conta poder ser restaurada depois.
export function accountDeleteAudit({ account, transactions }) {
  const count = Array.isArray(transactions) ? transactions.length : 0;
  const summary = `Conta excluída: ${account.name} (${count} lançamento${count === 1 ? "" : "s"})`.slice(0, 180);
  return { summary, before: { account, transactions: transactions || [] } };
}

function restoredName(name, accounts) {
  const taken = new Set(activeOf(accounts).map((account) => normalizeName(account.name)));
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const suffix = attempt === 1 ? " (restaurada)" : ` (restaurada ${attempt})`;
    const candidate = `${String(name).slice(0, 80 - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(normalizeName(candidate))) return candidate;
  }
  throw new ConflictError("Não foi possível escolher um nome para a conta restaurada. Renomeie uma conta e tente de novo.");
}

// Plano para restaurar uma conta excluída a partir da cópia da auditoria (sem tocar no banco).
// Mantém o id original (os lançamentos continuam apontando para ela), respeita o limite de contas
// ativas, evita nome repetido e é seguro refazer: se a conta já foi recriada numa tentativa
// interrompida, só completa os lançamentos que faltam.
export function planAccountRestore({ snapshot, accounts, writeSpaceId, existingTransactionIds = new Set() }) {
  const saved = snapshot?.account;
  if (!saved || typeof saved !== "object" || saved._id == null || typeof saved.name !== "string" || !saved.name.trim()) {
    throw new InputError("Esta exclusão não tem dados para restaurar.");
  }
  const list = Array.isArray(accounts) ? accounts : [];
  const rows = Array.isArray(snapshot.transactions) ? snapshot.transactions : [];
  const existing = existingTransactionIds instanceof Set ? existingTransactionIds : new Set(existingTransactionIds || []);
  const transactionDocs = rows
    .filter((row) => row && row._id != null && !existing.has(String(row._id)))
    .map((row) => {
      const copy = { ...row, spaceId: writeSpaceId, accountId: saved._id };
      delete copy.__v;
      return copy;
    });

  if (list.some((account) => sameId(account._id, saved._id))) return { resume: true, renamed: false, accountDoc: null, transactionDocs };

  const archived = Boolean(saved.archived);
  if (!archived && activeOf(list).length >= MAX_ACCOUNTS_PER_PERSON) throw limitError();
  let name = saved.name.trim().slice(0, 80);
  let renamed = false;
  if (!archived && activeOf(list).some((account) => normalizeName(account.name) === normalizeName(name))) {
    name = restoredName(name, list);
    renamed = true;
  }
  const balance = Number.isFinite(Number(saved.balance)) ? Number(saved.balance) : 0;
  const ownerName = typeof saved.ownerName === "string" && saved.ownerName.trim() ? saved.ownerName.trim().slice(0, 80) : "Individual";
  const accountDoc = { _id: saved._id, spaceId: writeSpaceId, name, ownerName, balance, archived, userCreated: true, ...(saved.createdAt ? { createdAt: saved.createdAt } : {}) };
  return { resume: false, renamed, accountDoc, transactionDocs };
}
