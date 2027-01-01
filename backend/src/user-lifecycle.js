import { MfaCredential } from "./mfa.js";
import { Passkey } from "./passkeys.js";
import { apagarTudoDeRelatorios } from "./relatorios.js";
import mongoose from "mongoose";

export async function deleteUserData(models, userId) {
  const { User, Space, Member, Account, Card, Transaction, PurchasePlan, CategoryLimit, Invite, DebtPlan, AuditLog, BackupSnapshot, MerchantCategoryMap, Subscription, CouponUsage, SupportTicket, AdminNote, AdminAudit, Session, AssistantLog, AssistantUsage, AssistantKey, AssistantKeyLog, TransferRequest } = models;
  await mongoose.connection.transaction(async session => {
    const memberships = await Member.find({ userId }).session(session).lean();
    const owned = await Space.find({ ownerId: userId }).session(session).lean();
    const ids = [...new Set([...memberships.map(m => String(m.spaceId)), ...owned.map(s => String(s._id))])];
    for (const id of ids) {
      const space = await Space.findById(id).session(session);
      if (!space) continue;
      const remaining = await Member.find({ spaceId: id, userId: { $ne: userId } }).session(session).lean();
      if (space.type === "individual" || !remaining.length) {
        for (const Model of [Transaction, PurchasePlan, CategoryLimit, Account, Card, Invite, Member, DebtPlan, AuditLog, BackupSnapshot].filter(Boolean)) await Model.deleteMany({ spaceId: id }, { session });
        await Space.deleteOne({ _id: id }, { session });
      } else {
        await Member.deleteMany({ spaceId: id, userId }, { session });
        if (String(space.ownerId) === String(userId)) await Space.updateOne({ _id: id }, { ownerId: remaining[0].userId }, { session });
        // Shared debts survive, but private items belonging to the departing user do not.
        const plan = await DebtPlan.findOne({ spaceId: id }).session(session);
        if (plan) {
          plan.items = plan.items.filter(item => String(item.ownerUserId) !== String(userId) || item.shared);
          for (const item of plan.items) if (String(item.ownerUserId) === String(userId)) item.ownerUserId = remaining[0].userId;
          if (String(plan.userId) === String(userId)) plan.userId = remaining[0].userId;
          await plan.save({ session });
        }
      }
    }
    await SupportTicket.updateMany({ assignedTo: userId }, { $unset: { assignedTo: 1 } }, { session });
    const filters = [
      [Member, { userId }], [DebtPlan, { userId }], [AuditLog, { userId }], [BackupSnapshot, { createdBy: userId }],
      [Invite, { createdBy: userId }], [MerchantCategoryMap, { userId }], [Subscription, { userId }], [CouponUsage, { userId }],
      [SupportTicket, { userId }], [AdminNote, { $or: [{ userId }, { authorId: userId }] }],
      [AdminAudit, { $or: [{ adminId: userId }, { targetUserId: userId }] }], [MfaCredential, { userId }], [Passkey, { userId }], [Session, { userId }], [User, { _id: userId }]
    ];
    for (const [Model, filter] of filters) await Model.deleteMany(filter, { session });
    // Relatórios inteligentes: configuração, relatórios guardados e aparelhos avisados.
    await apagarTudoDeRelatorios(userId, session);
    // Assistente (opcional): registros técnicos e contadores diários da pessoa. Não há conversas guardadas.
    if (AssistantLog) await AssistantLog.deleteMany({ userId }, { session });
    if (AssistantUsage) await AssistantUsage.deleteMany({ scope: "user-day", key: { $regex: `^${String(userId)}:` } }, { session });
    // Chaves de assistente (param de funcionar na hora) e o registro de uso delas.
    if (AssistantKey) await AssistantKey.deleteMany({ userId }, { session });
    if (AssistantKeyLog) await AssistantKeyLog.deleteMany({ userId }, { session });
    // Pedidos de transferência saem dos dois lados. O valor continua no extrato da outra pessoa (é dela), mas sem a mensagem que quem saiu escreveu.
    if (TransferRequest) {
      const sent = (await TransferRequest.find({ fromUserId: userId }).select("_id").session(session).lean()).map(row => row._id);
      if (sent.length) {
        await Transaction.updateMany({ transferRequestId: { $in: sent } }, { $set: { notes: "" } }, { session });
        await AuditLog.updateMany({ entityType: "transfer_request", entityId: { $in: sent.map(String) }, "after.0": { $exists: true } }, { $set: { "after.$[].note": "" } }, { session });
        await BackupSnapshot.updateMany({ "transactions.transferRequestId": { $in: sent } }, { $set: { "transactions.$[row].notes": "" } }, { session, arrayFilters: [{ "row.transferRequestId": { $in: sent } }] });
      }
      await TransferRequest.deleteMany({ $or: [{ fromUserId: userId }, { toUserId: userId }] }, { session });
    }
  });
}
