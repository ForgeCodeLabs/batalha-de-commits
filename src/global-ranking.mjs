import { normalizeRecord } from "./record.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>\"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function rankRecords(entries) {
  return entries
    .map((entry) => {
      const record = normalizeRecord(entry.state, entry.login);
      return {
        login: entry.login,
        repository: entry.repository,
        wins: record.wins,
        losses: record.losses,
        battles: record.battles,
        winRate: record.winRate,
        streak: record.streak,
        points: record.wins * 3 - record.losses,
      };
    })
    .sort((a, b) =>
      b.points - a.points ||
      b.winRate - a.winRate ||
      b.wins - a.wins ||
      a.losses - b.losses ||
      a.login.localeCompare(b.login))
    .map((entry, index) => ({ position: index + 1, ...entry }));
}

export async function fetchGlobalRanking(registry, fetchImpl = fetch) {
  const entries = [];
  const errors = [];
  for (const item of registry) {
    const branch = item.branch || "main";
    const url = `https://raw.githubusercontent.com/${item.repository}/${branch}/data/state.json`;
    try {
      const response = await fetchImpl(url, { headers: { accept: "application/json" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const state = await response.json();
      entries.push({ login: item.login, repository: item.repository, state });
    } catch (error) {
      errors.push({ login: item.login, repository: item.repository, error: error.message });
    }
  }
  return { updatedAt: new Date().toISOString(), ranking: rankRecords(entries), errors };
}

export function renderGlobalRankingSvg(data) {
  const rows = (data.ranking ?? []).slice(0, 10);
  const height = Math.max(190, 118 + rows.length * 42);
  const body = rows.length
    ? rows.map((r, i) => {
      const y = 112 + i * 42;
      const medal = ["🥇", "🥈", "🥉"][i] ?? `${r.position}.`;
      return `<g font-family="Segoe UI,Arial,sans-serif">
        <rect x="28" y="${y - 28}" width="844" height="36" rx="12" fill="${i === 0 ? "#3b2a08" : "#1d0f3d"}" stroke="${i === 0 ? "#f5c451" : "#3b2570"}"/>
        <text x="48" y="${y - 4}" font-size="17" font-weight="800" fill="#fff">${medal} @${esc(r.login)}</text>
        <text x="852" y="${y - 4}" text-anchor="end" font-size="15" font-weight="700" fill="#e8e4ff">${r.wins}V · ${r.losses}D · ${Math.round(r.winRate * 100)}% · ${r.points} pts</text>
      </g>`;
    }).join("\n")
    : `<text x="450" y="132" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="17" fill="#c4b5fd">Nenhuma arena registrada ainda.</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}" role="img" aria-label="Ranking global da Batalha de Commits">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12082b"/><stop offset="1" stop-color="#0a0518"/></linearGradient></defs>
  <rect width="900" height="${height}" rx="24" fill="url(#bg)"/>
  <text x="450" y="48" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="30" font-weight="900" fill="#f5c451">🏆 Ranking Global</text>
  <text x="450" y="76" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="14" fill="#c4b5fd">Cartel dos campeões · 3 pontos por vitória, -1 por derrota</text>
  ${body}
</svg>
`;
}
