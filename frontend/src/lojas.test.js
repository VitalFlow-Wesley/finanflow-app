import test from "node:test";
import assert from "node:assert/strict";
import { lojaDe } from "./lojas.js";

test("reconhece a loja pela descrição, inclusive como vem no extrato", () => {
  for (const [texto, loja] of [["Compra na Shopee", "shopee"], ["PAG*SHOPEE 1234", "shopee"], ["Mercado Livre", "mercadolivre"], ["MERCADOLIVRE*3PRODUTOS", "mercadolivre"], ["AMZN Mktp BR", "amazon"], ["Magazine Luíza", "magalu"], ["ALIEXPRESS.COM", "aliexpress"], ["IFD*Pizzaria", "ifood"], ["iFood jantar", "ifood"], ["UBER *TRIP", "uber"], ["UberTrip", "uber"], ["99app corrida", "99"], ["Netflix.com", "netflix"]]) assert.equal(lojaDe(texto), loja, texto);
});

test("não confunde palavra parecida com loja", () => {
  for (const texto of ["Viagem a Uberlândia", "Passeio no Amazonas", "Mercado do bairro", "Conta 99", "Almoço", "", null]) assert.equal(lojaDe(texto), "", String(texto));
});
