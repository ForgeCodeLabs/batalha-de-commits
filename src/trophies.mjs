import { createHash } from "node:crypto";

// Troféus de vitórias do campeão de cada arena.
export const TROPHIES = [
  { wins: 5, id: "despertar-da-arena", file: "assets/trofeus/5-despertar-da-arena.png", name: "Despertar da Arena", material: "Bronze", main: "#cd7f32", light: "#f2b879", dark: "#7c3f16", crystal: "#a855f7", tier: 1 },
  { wins: 10, id: "defensor-da-vitrine", file: "assets/trofeus/10-defensor-da-vitrine.png", name: "Defensor da Vitrine", material: "Prata", main: "#cbd5e1", light: "#ffffff", dark: "#64748b", crystal: "#38bdf8", tier: 2 },
  { wins: 20, id: "veterano-dos-commits", file: "assets/trofeus/20-veterano-dos-commits.png", name: "Veterano dos Commits", material: "Ouro", main: "#f5c451", light: "#fff1b8", dark: "#92600a", crystal: "#ef4444", tier: 3 },
  { wins: 50, id: "lenda-midnight", file: "assets/trofeus/50-lenda-midnight.png", name: "Lenda Midnight", material: "Midnight Purple", main: "#8b5cf6", light: "#ddd6fe", dark: "#3b1470", crystal: "#f5c451", tier: 4 },
  { wins: 200, id: "imortal-dos-commits", file: "assets/trofeus/200-imortal-dos-commits.png", name: "Imortal dos Commits", material: "Cristal Lendário", main: "#f5c451", light: "#ffffff", dark: "#6d28d9", crystal: "#e879f9", tier: 5 },
];

export function trophiesForWins(wins = 0) {
  return TROPHIES.map((trophy) => ({ ...trophy, unlocked: wins >= trophy.wins }));
}

const summary = (trophy) => trophy ? ({ wins: trophy.wins, id: trophy.id, name: trophy.name, file: trophy.file }) : null;

export function highestTrophy(wins = 0) {
  return summary([...TROPHIES].reverse().find((trophy) => wins >= trophy.wins));
}

export function nextTrophy(wins = 0) {
  return summary(TROPHIES.find((trophy) => wins < trophy.wins));
}

export function newlyUnlockedTrophies(previousWins = 0, wins = 0) {
  return TROPHIES.filter((trophy) => previousWins < trophy.wins && wins >= trophy.wins);
}


export function battleHistoryHash(entry, previousHash = "") {
  return createHash("sha256").update(JSON.stringify([
    previousHash, entry.issueNumber ?? null, entry.date, entry.champion,
    entry.challenger, entry.championWon, entry.turns,
  ])).digest("hex");
}

export function verifiedHistoryWins(history = []) {
  let previousHash = "";
  let wins = 0;
  const seenIssues = new Set();
  for (const entry of history) {
    if (!entry || entry.hash !== battleHistoryHash(entry, previousHash)) break;
    if (entry.issueNumber != null) {
      if (seenIssues.has(entry.issueNumber)) break;
      seenIssues.add(entry.issueNumber);
    }
    if (entry.championWon) wins += 1;
    previousHash = entry.hash;
  }
  return wins;
}
