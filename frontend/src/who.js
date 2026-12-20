// Quem fez a ação, do ponto de vista de quem está vendo.
export const WHO = Object.freeze({ dono: "Você (dono)", parceiro: "Parceiro(a)", assistente: "Assistente" });
export const whoLabel = (actor) => (actor ? (actor.kind === "assistente" && actor.name ? `Assistente (${actor.name})` : WHO[actor.kind] || "") : "");
