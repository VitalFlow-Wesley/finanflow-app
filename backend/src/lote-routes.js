// Lote de Lançamentos: a pessoa marca vários e resolve de uma vez. As travas são as mesmas das ações individuais
// (espaço, quem criou, transferência); o que não pode volta em "refused", com o motivo, e o resto é aplicado junto
// numa transação só: ou tudo o que podia entra, ou nada muda.
import mongoose from "mongoose";

export const MAX_BATCH = 200;
const ACTIONS = ["pagar", "pendente", "excluir"];
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

// Motivo para um lançamento ficar de fora, ou "" quando pode.
export function refusalReason(row, userId, action) {
  const verb = action === "excluir" ? "excluir" : "mudar";
  if (!row) return "Lançamento não encontrado.";
  if (["transferencia_enviada", "transferencia_recebida"].includes(row.type)) return `Transferência entre pessoas: não dá para ${verb}.`;
  if (String(row.createdBy) !== String(userId)) return `Só quem criou o lançamento pode ${verb}.`;
  if (row.cardId && action !== "excluir") return "Lançamento de cartão não muda de status: pague a fatura.";
  if (row.type === "transferencia" && action !== "excluir") return "Transferência entre contas não muda de status.";
  return "";
}

export function registerBatchRoutes(app, { auth, Transaction, AuditLog, userCanAccessSpace, spaceViewIds, auditEntry, rowsToRemove, trashTransaction }) {
  async function setStatus(rows, action, user, session) {
    const status = action === "pagar" ? "pago" : "pendente";
    const changed = rows.filter((row) => row.status !== status);
    if (!changed.length) return changed;
    await Transaction.updateMany({ _id: { $in: changed.map((row) => row._id) } }, { $set: { status }, ...(status === "pago" ? { $unset: { reminderDate: 1 } } : {}) }, { session, runValidators: true });
    const after = new Map((await Transaction.find({ _id: { $in: changed.map((row) => row._id) } }).session(session)).map((row) => [String(row._id), row]));
    await AuditLog.insertMany(changed.map((row) => auditEntry({ spaceId: row.spaceId, user, action: "update", entityType: "transaction", entityId: row._id, summary: `${row.description}: ${status === "pendente" ? "pendente" : row.type === "receita" ? "recebido" : "pago"}`, before: row, after: after.get(String(row._id)) })), { session });
    return changed;
  }

  // Marcados da mesma série viram um item só na lixeira; o que sai segue a regra da exclusão individual.
  async function removalGroups(rows, session) {
    const groups = new Map();
    for (const row of rows) {
      const key = row.seriesId ? `${row.spaceId}:${row.seriesId}` : String(row._id);
      const group = groups.get(key) || { main: row, rows: new Map((await rowsToRemove(row, session)).map((item) => [String(item._id), item])) };
      group.rows.set(String(row._id), row);
      groups.set(key, group);
    }
    return [...groups.values()].map(({ main, rows: removed }) => ({ main, rows: [...removed.values()] }));
  }

  app.post("/api/spaces/:spaceId/transactions/batch", auth, async (req, res, next) => {
    try {
      if (!(await userCanAccessSpace(req.user._id, req.params.spaceId))) throw fail(403, "Sem acesso ao espaço.");
      const { action, ids: sent, confirmTotal } = req.body || {};
      if (!ACTIONS.includes(action)) throw fail(400, "Ação inválida.");
      if (!Array.isArray(sent) || !sent.length) throw fail(400, "Marque ao menos um lançamento.");
      if (sent.length > MAX_BATCH) throw fail(400, `Marque no máximo ${MAX_BATCH} lançamentos por vez.`);
      const ids = [...new Set(sent.map((id) => (typeof id === "string" ? id : "")))];
      const viewIds = await spaceViewIds(req.params.spaceId);
      let result;
      await mongoose.connection.transaction(async (session) => {
        const found = await Transaction.find({ _id: { $in: ids.filter((id) => /^[a-f\d]{24}$/i.test(id)) }, spaceId: { $in: viewIds } }).session(session);
        const byId = new Map(found.map((row) => [String(row._id), row]));
        const refused = [], allowed = [];
        for (const id of ids) {
          const row = byId.get(id.toLowerCase()), reason = refusalReason(row, req.user._id, action);
          if (reason) refused.push({ id, ...(row ? { description: row.description } : {}), reason });
          else allowed.push(row);
        }
        if (action !== "excluir") {
          const changed = await setStatus(allowed, action, req.user, session);
          result = { action, done: changed.length, unchanged: allowed.length - changed.length, changed: changed.map((row) => String(row._id)), refused };
          return;
        }
        const groups = await removalGroups(allowed, session);
        const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
        // Sem o total confirmado, só conta: a pessoa vê quantos vão para a lixeira antes de decidir.
        if (confirmTotal === undefined) { result = { action, preview: true, marked: allowed.length, total, refused }; return; }
        if (Number(confirmTotal) !== total) throw fail(409, "A lista mudou enquanto você confirmava. Nada foi excluído; confira e tente de novo.", "batch_changed");
        for (const group of groups) await trashTransaction(group.main, group.rows, { user: req.user, session });
        result = { action, done: allowed.length, removed: total, refused };
      });
      res.json(result);
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message, ...(error.code ? { code: error.code } : {}) });
      next(error);
    }
  });
}
