// Configuração da integração: quem é o campeão deste repositório e qual
// personagem ele usa. Edite config.json na raiz (ver README, seção
// "Integrar no seu perfil"). O Guardião Midnight é exclusivo de
// @tarcisoferreiradev e é recusado para qualquer outro login.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OWNER, resolveChampionCharacter } from "./battle.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const CONFIG_PATH = join(ROOT, "config.json");

const LOGIN_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

export function resolveConfig(raw = {}) {
  const championLogin = String(raw.championLogin ?? OWNER).replace(/^@/, "").trim() || OWNER;
  if (!LOGIN_RE.test(championLogin)) throw new Error(`championLogin inválido em config.json: ${raw.championLogin}`);
  const character = resolveChampionCharacter(championLogin, raw.championCharacter ?? "guardiao-midnight");
  return {
    championLogin,
    championCharacter: character.id,
    character,
    repository: String(raw.repository ?? "ForgeCodeLabs/batalha-de-commits").trim(),
    // true quando pediram o exclusivo sem ser o dono: caiu para Cavaleiro.
    exclusiveBlocked: character.id !== "guardiao-midnight" &&
      /guardiao|campeao/.test(String(raw.championCharacter ?? "").toLowerCase()),
  };
}

export function loadConfig() {
  try { return resolveConfig(JSON.parse(readFileSync(CONFIG_PATH, "utf8"))); }
  catch (e) {
    if (e.code === "ENOENT") return resolveConfig();
    throw e;
  }
}
