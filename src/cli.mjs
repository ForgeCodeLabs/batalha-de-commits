#!/usr/bin/env node
// CLI da Batalha de Commits.
//   node src/cli.mjs update                      -> atualiza stats do campeão + SVG
//   node src/cli.mjs battle <login> [classe]     -> batalha contra o desafiante
//   node src/cli.mjs mock                        -> gera assets/batalha-mock.svg (dados fictícios rotulados)
// A classe também pode vir do corpo da Issue (env ISSUE_BODY, dropdown do
// template) — o workflow passa o corpo por env, nunca interpolado no shell.
// Saída da batalha: markdown em stdout (para comentário na Issue) e
// arquivos data/state.json + assets/batalha.svg atualizados.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  statsForChampion, statsForChallenger, classFromIssueBody,
  simulateBattle, weekKey,
} from "./battle.mjs";
import { loadConfig, resolveConfig, CONFIG_PATH } from "./config.mjs";
import { fetchLifetimeActivity } from "./github.mjs";
import { renderSvg } from "./render.mjs";
import { applyResultToRecord, adjustRecordForRecalculation, formatRecord, formatStreak, normalizeRecord } from "./record.mjs";
import { fetchGlobalRanking, renderGlobalRankingSvg } from "./global-ranking.mjs";
import { battleHistoryHash, newlyUnlockedTrophies } from "./trophies.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATE_PATH = join(ROOT, "data", "state.json");
const SVG_PATH = join(ROOT, "assets", "batalha.svg");

export function selfChallengeRefusal(championLogin, challengerLogin) {
  if (championLogin.toLowerCase() !== challengerLogin.toLowerCase()) return null;
  return "⚔️ **Desafio recusado:** o campeão não pode desafiar a si mesmo. Abra uma Issue desafiando outra pessoa — ou aguarde um desafiante.";
}

export function loadState() {
  return JSON.parse(readFileSync(STATE_PATH, "utf8"));
}
export function battleSvgPath(issueNumber) {
  const n = Number(issueNumber);
  return Number.isInteger(n) && n > 0 ? `assets/batalhas/issue-${n}.svg` : "assets/batalha.svg";
}

export function saveState(state, { forceIssueSvg = false } = {}) {
  mkdirSync(dirname(STATE_PATH), { recursive: true });
  mkdirSync(dirname(SVG_PATH), { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
  const svg = renderSvg(state);
  writeFileSync(SVG_PATH, svg); // vitrine: sempre a última batalha
  const issueNumber = state.lastBattle?.issueNumber;
  if (issueNumber) {
    const issueSvgPath = join(ROOT, battleSvgPath(issueNumber));
    // Arquivo único da Issue: update nunca sobrescreve (imutável p/ o comentário).
    if (forceIssueSvg || !existsSync(issueSvgPath)) {
      mkdirSync(dirname(issueSvgPath), { recursive: true });
      writeFileSync(issueSvgPath, svg);
    }
  }
}

const asActivity = (v) => (typeof v === "number" ? { commits: v } : (v ?? {}));

/**
 * Aplica o resultado de uma batalha ao estado (puro, testável).
 * ownerActivity/challengerActivity: { commits, prs, issuesClosed }.
 * Aceita ownerCommits/challengerCommits (número) por compatibilidade.
 */
export function applyBattle(state, {
  challengerLogin, ownerActivity, challengerActivity,
  ownerCommits, challengerCommits, challengerClass, issueNumber = null, now = new Date(),
  config = loadConfig(),
}) {
  const cfg = config.character ? config : resolveConfig(config);
  const oAct = asActivity(ownerActivity ?? ownerCommits);
  const cAct = asActivity(challengerActivity ?? challengerCommits);
  const owner = { login: cfg.championLogin, stats: statsForChampion(oAct, cfg.character) };
  const challenger = { login: challengerLogin, stats: statsForChallenger(cAct, oAct, challengerClass) };
  const result = simulateBattle({ owner, challenger, weekKey: weekKey(now) });
  const date = now.toISOString().slice(0, 10);
  if (issueNumber != null && (state.battleHistory ?? []).some((entry) => entry.issueNumber === issueNumber)) {
    result.record = normalizeRecord(state, cfg.championLogin);
    result.trophiesUnlocked = [];
    result.duplicate = true;
    return result;
  }
  state.owner = { login: cfg.championLogin, stats: owner.stats };
  state.updatedAt = now.toISOString();
  state.lastBattle = {
    date, issueNumber, log: result.log, challenger, challengerWon: result.challengerWon, turns: result.turns,
    ownerHpLeft: result.ownerHpLeft, challengerHpLeft: result.challengerHpLeft,
    winner: result.winner,
  };
  const previousWins = normalizeRecord(state, cfg.championLogin).verifiedWins;
  result.record = applyResultToRecord(state, {
    championWon: !result.challengerWon,
    login: cfg.championLogin,
    date,
  });
  result.trophiesUnlocked = newlyUnlockedTrophies(previousWins, result.record.verifiedWins);
  const history = state.battleHistory ?? [];
  const entry = {
    issueNumber, date, champion: cfg.championLogin, challenger: challengerLogin,
    championWon: !result.challengerWon, turns: result.turns,
  };
  entry.hash = battleHistoryHash(entry, history.at(-1)?.hash ?? "");
  state.battleHistory = [...history, entry];
  state.battles = result.record.battles;
  delete state.lastBattleByUser; // legado do antigo limite diário, removido
  if (result.challengerWon) {
    const ranking = state.ranking ?? [];
    const entry = ranking.find((r) => r.login.toLowerCase() === challengerLogin.toLowerCase());
    if (entry) { entry.wins += 1; entry.lastWin = date; entry.className = challenger.stats.className; }
    else ranking.push({ login: challengerLogin, wins: 1, lastWin: date, className: challenger.stats.className });
    ranking.sort((a, b) => b.wins - a.wins || a.lastWin.localeCompare(b.lastWin));
    state.ranking = ranking.slice(0, 20);
  }
  return result;
}

export function battleComment({ issueNumber = null, challengerLogin, ownerActivity, challengerActivity, ownerCommits, challengerCommits, challengerClass, result, record = result.record, config = loadConfig() }) {
  const cfg = config.character ? config : resolveConfig(config);
  const oAct = asActivity(ownerActivity ?? ownerCommits);
  const cAct = asActivity(challengerActivity ?? challengerCommits);
  const o = statsForChampion(oAct, cfg.character);
  const c = statsForChallenger(cAct, oAct, challengerClass);
  const lines = result.log.slice(-8).map((l) =>
    l.dodged
      ? `- Turno ${l.turn}: @${l.defender} **esquiva** do golpe de @${l.attacker}`
      : `- Turno ${l.turn}: @${l.attacker} usa **${l.move}**${l.crit ? " (CRÍTICO!)" : ""} — ${l.damage} de dano, @${l.defender} fica com ${l.defenderHpLeft} HP`);
  const svgUrl = `https://raw.githubusercontent.com/${cfg.repository}/main/${battleSvgPath(issueNumber)}?v=luta-completa`;
  const profileUrl = `https://github.com/${cfg.championLogin}#-batalha-de-commits`;
  const globalRankingUrl = "https://github.com/ForgeCodeLabs/batalha-de-commits#-ranking-global";
  const winnerName = result.challengerWon ? challengerLogin : cfg.championLogin;
  const winnerCharacter = result.challengerWon ? (c.visualName ?? c.className) : (o.visualName ?? o.className);
  const announcement = result.challengerWon
    ? `> **Zebra na arena!** ${winnerCharacter} derrubou o campeão em ${result.turns} turnos e levou o nome para o ranking de vencedores.`
    : `> **A arena continua defendida!** ${winnerCharacter} venceu em ${result.turns} turnos e manteve o campeão no topo.`;
  const trophyLines = (result.trophiesUnlocked ?? []).flatMap((trophy) => [
    ``,
    `## 🎉 Troféu desbloqueado: ${trophy.name}!`,
    ``,
    `<p align="center"><img src="https://raw.githubusercontent.com/${cfg.repository}/main/${trophy.file}" alt="${trophy.name}" width="240"></p>`,
    ``,
    `@${cfg.championLogin} alcançou **${trophy.wins} vitórias** e conquistou o troféu **${trophy.name}**.`,
  ]);
  const cartel = record ?? { wins: result.challengerWon ? 0 : 1, losses: result.challengerWon ? 1 : 0, battles: 1, winRate: result.challengerWon ? 0 : 1, streak: { type: result.challengerWon ? "loss" : "win", count: 1 } };
  return [
    `## ⚔️ A luta`,
    ``,
    `[![Batalha de Commits animada](${svgUrl})](${profileUrl})`,
    ``,
    `<p align="center"><a href="${profileUrl}"><img src="https://img.shields.io/badge/%E2%9A%94%EF%B8%8F_Ver_a_luta_na_vitrine-7c3aed?style=for-the-badge" alt="Ver a luta na vitrine"></a></p>`,
    ``,
    `## Resultado`,
    ``,
    `Poder do histórico PÚBLICO inteiro da conta = commits + 4×PRs + 3×issues fechadas, desde a criação da conta. O campeão luta com **${o.visualName ?? o.className}** e bônus de campeão; o poder efetivo do desafiante tem teto suave (1,1× o do campeão + 15).`,
    ``,
    `| Lutador | Classe | Commits | PRs | Issues fechadas | Poder | Nível | HP | ATK |`,
    `|---|---|---|---|---|---|---|---|---|`,
    `| @${cfg.championLogin} (campeão) | ${o.className} | ${o.commits} | ${o.prs} | ${o.issuesClosed} | ${o.rawPower} | ${o.level} | ${result.ownerHpLeft}/${o.hp} | ${o.atk} |`,
    `| @${challengerLogin} (desafiante) | ${c.className} | ${c.commits} | ${c.prs} | ${c.issuesClosed} | ${c.rawPower}${c.capped ? ` (efetivo ${c.effectivePower})` : ""} | ${c.level} | ${result.challengerHpLeft}/${c.hp} | ${c.atk} |`,
    ``,
    `## 🏆 Vitória de @${winnerName}!`,
    ``,
    announcement,
    ``,
    `### 📊 Cartel do campeão`,
    ``,
    `| Campeão | Vitórias | Derrotas | Batalhas | Aproveitamento | Sequência |`,
    `|---|---:|---:|---:|---:|---|`,
    `| @${cfg.championLogin} | ${cartel.wins} | ${cartel.losses} | ${cartel.battles} | ${Math.round(cartel.winRate * 100)}% | ${formatStreak(cartel)} |`,
    ``,
    `Cartel atualizado: **${formatRecord(cartel)}**. Veja também o [ranking global dos campeões](${globalRankingUrl}).`,
    ...trophyLines,
    result.challengerWon
      ? `🏆 @${challengerLogin} entrou para o ranking de vencedores da vitrine!`
      : `Pode tentar de novo agora, inclusive com outro personagem.`,
    ``,
    `<details><summary>Últimos turnos</summary>`,
    ``, ...lines, ``, `</details>`,
    ``,
    `<details><summary>Por que meus stats podem vir menores?</summary>`,
    ``,
    `Regra igual para todos: só conta o histórico PÚBLICO inteiro da conta, desde a criação, com o token do repositório da Batalha e sem token pessoal. Contribuições privadas/restritas não contam, mesmo que o gráfico do perfil as mostre. Por isso podem não contar: atividade privada em organizações das quais você não é membro, inclusive como *outside collaborator*; organizações com SSO ou que não autorizaram o token/app; contribuições privadas ocultas no perfil; commits com e-mail não vinculado à conta; commits só em fork ou em branch não mergeada; itens de repositórios apagados, sem acesso ou com histórico reescrito. Sem token, o fallback usa só a busca pública indexada do GitHub. Atividade pública que cumpre os critérios de contribuição do GitHub pode contar normalmente.`,
    ``,
    `</details>`,
  ].join("\n");
}

async function main() {
  const [cmd, arg, classArg, repoArg] = process.argv.slice(2);
  const config = loadConfig();
  const OWNER = config.championLogin;
  const state = loadState();

  if (cmd === "setup") {
    // Integração no perfil de outra pessoa: grava config.json com o login
    // e o personagem escolhido (nunca o Guardião Midnight, exclusivo),
    // zera estado/ranking e regenera o SVG inicial.
    const cfg = resolveConfig({
      championLogin: arg, championCharacter: classArg ?? "cavaleiro",
      repository: repoArg ?? config.repository,
    });
    writeFileSync(CONFIG_PATH, JSON.stringify({
      championLogin: cfg.championLogin, championCharacter: cfg.championCharacter,
      repository: cfg.repository,
    }, null, 2) + "\n");
    const fresh = {
      owner: { login: cfg.championLogin, stats: null }, updatedAt: null,
      battles: 0, lastBattle: null, ranking: [], statsSource: null,
      record: { login: cfg.championLogin, wins: 0, losses: 0, battles: 0, winRate: 0, streak: { type: null, count: 0 }, lastBattleAt: null, trophies: [], highestTrophy: null, nextTrophy: { wins: 5, id: "despertar-da-arena", name: "Despertar da Arena", file: "assets/trofeus/5-despertar-da-arena.png" } },
    };
    saveState(fresh);
    console.log(`Configurado: campeão @${cfg.championLogin} com ${cfg.character.visualName}.` +
      (cfg.exclusiveBlocked ? " Guardião Midnight é exclusivo de @tarcisoferreiradev, caiu para Cavaleiro Azul." : ""));
    console.log("Agora ative Actions no repositório, rode o workflow uma vez e cole o snippet do README no seu perfil.");
    return;
  }

  if (cmd === "mock") {
    const mockState = JSON.parse(JSON.stringify(state));
    applyBattle(mockState, {
      challengerLogin: "desafiante-exemplo",
      ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
      challengerActivity: { commits: 120, prs: 10, issuesClosed: 5 },
      challengerClass: "mago",
    });
    writeFileSync(join(ROOT, "assets", "batalha-mock.svg"), renderSvg(mockState, { mock: true }));
    console.log("assets/batalha-mock.svg gerado (dados fictícios, rotulado MOCK).");
    return;
  }
  if (cmd === "update") {
    const act = await fetchLifetimeActivity(OWNER);
    state.owner = { login: OWNER, stats: statsForChampion(act, config.character) };
    state.record = normalizeRecord(state, OWNER);
    state.updatedAt = new Date().toISOString();
    state.statsSource = act.source;
    saveState(state);
    console.log(`Campeão atualizado pelo histórico público inteiro: ${act.commits} commits, ${act.prs} PRs, ${act.issuesClosed} issues fechadas (${act.source}).`);
    return;
  }
  if (cmd === "recalc-last") {
    const last = state.lastBattle;
    if (!last?.challenger) throw new Error("Sem última batalha para recalcular.");
    const prevWon = last.challengerWon;
    const battlesBefore = state.battles ?? 0;
    const recordBefore = normalizeRecord(state, OWNER);
    const result = applyBattle(state, {
      challengerLogin: last.challenger.login,
      ownerActivity: state.owner.stats,
      challengerActivity: last.challenger.stats,
      challengerClass: last.challenger.stats.classId,
      issueNumber: last.issueNumber ?? null,
      now: new Date(`${last.date}T12:00:00Z`),
      config,
    });
    state.battles = battlesBefore; // recalcular não é batalha nova
    state.record = recordBefore;
    result.record = adjustRecordForRecalculation(state, {
      previousChallengerWon: prevWon,
      challengerWon: result.challengerWon,
      login: OWNER,
      date: last.date,
    });
    if (prevWon && !result.challengerWon) {
      const entry = (state.ranking ?? []).find((r) => r.login.toLowerCase() === last.challenger.login.toLowerCase());
      if (entry) { entry.wins -= 1; if (entry.wins <= 0) state.ranking = state.ranking.filter((r) => r !== entry); }
    }
    saveState(state, { forceIssueSvg: true });
    console.log(battleComment({
      challengerLogin: last.challenger.login, ownerActivity: state.owner.stats,
      challengerActivity: last.challenger.stats, challengerClass: last.challenger.stats.classId,
      result, config, issueNumber: last.issueNumber ?? null,
    }));
    return;
  }
  if (cmd === "global-ranking") {
    const registry = JSON.parse(readFileSync(join(ROOT, "data", "registry.json"), "utf8"));
    const data = await fetchGlobalRanking(registry);
    writeFileSync(join(ROOT, "data", "global-ranking.json"), JSON.stringify(data, null, 2) + "\n");
    writeFileSync(join(ROOT, "assets", "ranking-global.svg"), renderGlobalRankingSvg(data));
    console.log(`Ranking global atualizado com ${data.ranking.length} arena(s); ${data.errors.length} erro(s).`);
    return;
  }
  if (cmd === "battle") {
    const login = String(arg ?? "").replace(/^@/, "");
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(login)) throw new Error(`Login inválido: ${arg}`);
    const selfRefusal = selfChallengeRefusal(OWNER, login);
    if (selfRefusal) {
      console.log(selfRefusal);
      process.exitCode = 3; // sinal para o workflow só comentar e fechar
      return;
    }
    // Sem limite diário: a mesma pessoa pode batalhar várias vezes por dia.
    // Classe: argumento explícito ou dropdown da Issue (env ISSUE_BODY).
    const challengerClass = classArg ?? classFromIssueBody(process.env.ISSUE_BODY).id;
    const [ownerAct, chalAct] = await Promise.all([
      fetchLifetimeActivity(OWNER),
      fetchLifetimeActivity(login),
    ]);
    const issueNumber = Number(process.env.ISSUE_NUMBER) || null;
    const result = applyBattle(state, {
      challengerLogin: login, ownerActivity: ownerAct, challengerActivity: chalAct, challengerClass, config, issueNumber,
    });
    state.statsSource = ownerAct.source;
    saveState(state, { forceIssueSvg: true });
    console.log(battleComment({
      challengerLogin: login, ownerActivity: ownerAct, challengerActivity: chalAct, challengerClass, result, config, issueNumber,
    }));
    return;
  }
  console.error("Uso: node src/cli.mjs update | battle <login> [personagem] | global-ranking | mock | setup <login> [personagem] [owner/repo]");
  process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
