import { test } from "node:test";
import assert from "node:assert/strict";
import { isProfilePhoto } from "./validation.js";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 1)]).toString("base64");
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(24, 1)]).toString("base64");
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBPVP8 "), Buffer.alloc(16, 1)]).toString("base64");

test("foto de perfil: aceita png, jpeg e webp reais em base64", () => {
  assert.equal(isProfilePhoto(`data:image/png;base64,${png}`), true);
  assert.equal(isProfilePhoto(`data:image/jpeg;base64,${jpeg}`), true);
  assert.equal(isProfilePhoto(`data:image/webp;base64,${webp}`), true);
});

test("foto de perfil: recusa script, html, svg, gif, base64 quebrado, assinatura trocada e texto grande", () => {
  const bad = [
    "data:image/png;base64,<script>alert(1)</script>",
    "data:image/png;base64,%%%%",
    "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+",
    "data:image/gif;base64,R0lGODlhAAAAAAAAAAAAAAAA",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "javascript:alert(1)",
    "https://evil.example/x.png",
    `data:image/png;base64,${jpeg}`,
    `data:image/jpeg;base64,${png}`,
    `data:image/webp;base64,${png}`,
    `data:image/png;base64,${png.slice(0, -1)}`,
    `data:image/png;base64,${Buffer.from("isto nao e uma imagem de verdade").toString("base64")}`,
    `data:image/png;base64,${"A".repeat(130000)}`,
    "", null, undefined, 42, { a: 1 }, ["data:image/png;base64," + png],
  ];
  for (const value of bad) assert.equal(isProfilePhoto(value), false, String(value).slice(0, 60));
});
