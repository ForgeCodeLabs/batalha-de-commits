// Cartel do campeão de cada arena: vitórias, derrotas, aproveitamento e sequência.
// Estados antigos são migrados de `battles` + ranking de vencedores: cada vitória
// registrada de um desafiante é uma derrota do campeão.
const nonNegativeInt = (value) => Math.max(0, Math.trunc(Number(value) || 0));

export function normalizeRecord(state, login = state?.owner?.login ?? "") {
  const existing = state?.record;
  if (existing && typeof existing === "object") {
    const wins = nonNegativeInt(existing.wins);
    const losses = nonNegativeInt(existing.losses);
    const battles = Math.max(nonNegativeInt(existing.battles), wins + losses);
    return {
      login: existing.login || login,
      wins,
      losses,
      battles,
      winRate: battles ? wins / battles : 0,
      streak: existing.streak?.type && existing.streak?.count
        ? { type: existing.streak.type, count: nonNegativeInt(existing.streak.count) }
        : { type: null, count: 0 },
      lastBattleAt: existing.lastBattleAt ?? null,
    };
  }

  const battles = nonNegativeInt(state?.battles);
  const losses = Math.min(
    battles,
    (state?.ranking ?? []).reduce((sum, entry) => sum + nonNegativeInt(entry?.wins), 0),
  );
  const wins = battles - losses;
  let streak = { type: null, count: 0 };
  if (battles && wins === battles) streak = { type: "win", count: wins };
  else if (battles && losses === battles) streak = { type: "loss", count: losses };
  else if (state?.lastBattle) {
    streak = { type: state.lastBattle.challengerWon ? "loss" : "win", count: 1 };
  }
  return {
    login,
    wins,
    losses,
    battles,
    winRate: battles ? wins / battles : 0,
    streak,
    lastBattleAt: state?.lastBattle?.date ?? null,
  };
}

export function applyResultToRecord(state, { championWon, login, date }) {
  const record = normalizeRecord(state, login);
  record.login = login;
  record.battles += 1;
  if (championWon) record.wins += 1;
  else record.losses += 1;
  const type = championWon ? "win" : "loss";
  record.streak = record.streak.type === type
    ? { type, count: record.streak.count + 1 }
    : { type, count: 1 };
  record.winRate = record.battles ? record.wins / record.battles : 0;
  record.lastBattleAt = date;
  state.record = record;
  return record;
}

export function adjustRecordForRecalculation(state, { previousChallengerWon, challengerWon, login, date }) {
  const record = normalizeRecord(state, login);
  if (previousChallengerWon !== challengerWon) {
    if (challengerWon) {
      record.wins = Math.max(0, record.wins - 1);
      record.losses += 1;
      record.streak = { type: "loss", count: 1 };
    } else {
      record.losses = Math.max(0, record.losses - 1);
      record.wins += 1;
      record.streak = { type: "win", count: 1 };
    }
  }
  record.login = login;
  record.battles = Math.max(record.battles, record.wins + record.losses);
  record.winRate = record.battles ? record.wins / record.battles : 0;
  record.lastBattleAt = date;
  state.record = record;
  return record;
}

export function formatRecord(record) {
  const pct = Math.round((record?.winRate ?? 0) * 100);
  return `${record?.wins ?? 0}V · ${record?.losses ?? 0}D · ${pct}%`;
}

export function formatStreak(record) {
  if (!record?.streak?.count) return "sem sequência";
  const label = record.streak.type === "win" ? "vitória" : "derrota";
  return `${record.streak.count} ${label}${record.streak.count === 1 ? "" : "s"} seguida${record.streak.count === 1 ? "" : "s"}`;
}
