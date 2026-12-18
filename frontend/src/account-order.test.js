import test from "node:test";
import assert from "node:assert/strict";
import { loadOrder, moveItem, orderKey, saveOrder, sortByOrder } from "./account-order.js";

const accounts = ["a", "b", "c", "d"].map((_id) => ({ _id }));
const ids = (list) => list.map((item) => item._id).join("");

test("sem ordem salva, mantém a ordem de criação", () => {
  assert.equal(ids(sortByOrder(accounts, [])), "abcd");
});

test("ordem salva manda; conta nova (sem posição) vai para o fim; ids que sumiram são ignorados", () => {
  assert.equal(ids(sortByOrder(accounts, ["c", "x", "a"])), "cabd");
});

test("moveItem arrasta para cima e para baixo e ignora posições inválidas", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 1, 1), ["a", "b", "c"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 9), ["a", "b", "c"]);
});

test("a ordem é por usuário e por espaço, salva e relida", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  const maria = orderKey("u1", "s1"), joao = orderKey("u2", "s1");
  assert.notEqual(maria, joao);
  assert.notEqual(maria, orderKey("u1", "s2"));
  saveOrder(maria, ["b", "a"]);
  assert.deepEqual(loadOrder(maria), ["b", "a"]);
  assert.deepEqual(loadOrder(joao), []);
  store.set(joao, "{lixo");
  assert.deepEqual(loadOrder(joao), []);
  delete globalThis.localStorage;
});
