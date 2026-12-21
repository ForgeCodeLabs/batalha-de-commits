// Renderiza o SVG dinâmico da vitrine (Midnight Purple, cristal dourado/roxo).
// Personagens 3D do Blender embutidos em base64 (assets/personagens/*-svg.png,
// recortes otimizados dos renders originais ao lado), sem imagem externa.
// Cenário: arena Midnight Purple atrás dos lutadores. Se existir o render
// do Blender em assets/cenario-arena.png (blender/cenario.py), ele entra
// como fundo; sem o arquivo, a mesma arena é desenhada em vetor.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
const ASSETS = join(ASSETS_DIR, "personagens");
const imageCache = new Map();
function characterDataUri(classId) {
  if (!imageCache.has(classId)) {
    try {
      const png = readFileSync(join(ASSETS, `${classId}-svg.png`));
      imageCache.set(classId, `data:image/png;base64,${png.toString("base64")}`);
    } catch { imageCache.set(classId, null); }
  }
  return imageCache.get(classId);
}

let arenaCache;
function arenaDataUri() {
  if (arenaCache === undefined) {
    try {
      const png = readFileSync(join(ASSETS_DIR, "cenario-arena.png"));
      arenaCache = `data:image/png;base64,${png.toString("base64")}`;
    } catch { arenaCache = null; }
  }
  return arenaCache;
}

import { highestTrophy, nextTrophy } from "./trophies.mjs";
const trophyCache = new Map();
function trophyDataUri(trophy) {
  if (!trophy) return null;
  if (!trophyCache.has(trophy.id)) {
    try {
      const webp = readFileSync(join(ASSETS_DIR, "trofeus", "embed", `${trophy.wins}-${trophy.id}.webp`));
      trophyCache.set(trophy.id, `data:image/webp;base64,${webp.toString("base64")}`);
    } catch { trophyCache.set(trophy.id, null); }
  }
  return trophyCache.get(trophy.id);
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function hpBar(x, y, w, hpLeft, hpMax, color, side = "", timeline = null) {
  const stages = timeline?.stages ?? [hpLeft];
  const pct = (hp) => hpMax > 0 ? Math.max(0, Math.min(1, hp / hpMax)) : 0;
  const texts = stages.map((hp, i) =>
    `<text class="hp-text hp-stage-${side}-${i}" x="${x + w / 2}" y="${y + 11}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff" opacity="${i === stages.length - 1 ? 1 : 0}">HP ${hp}/${hpMax}</text>`).join("\n  ");
  return `<g class="hp ${side}"><rect x="${x}" y="${y}" width="${w}" height="14" rx="7" fill="#1b1030"/>
  <rect class="hp-fill" x="${x}" y="${y}" width="${w}" height="14" rx="7" fill="${color}" style="transform:scaleX(${Number(pct(stages.at(-1)).toFixed(3))})"/>
  <rect class="hp-flash" x="${x}" y="${y}" width="${w}" height="14" rx="7" fill="#fff" opacity="0"/>
  ${texts}</g>`;
}

// Timeline completa da luta: começa com os dois de HP cheio, reproduz
// TODOS os turnos do log na ordem, HP só desce (nunca recarrega no meio),
// pausa no vencedor e só então o loop recomeça do HP cheio.
function battleTimeline(last, ownerLogin, ownerHp, chalHp) {
  const log = last?.log ?? [];
  const intro = 0.9, turnDur = 1.15, finalPause = 2.4;
  const duration = intro + Math.max(1, log.length) * turnDur + finalPause;
  const at = (sec) => Number((sec / duration * 100).toFixed(3));
  const champStages = [ownerHp], chalStages = [chalHp];
  for (const e of log) {
    if (e.defender === ownerLogin) champStages.push(e.defenderHpLeft);
    else chalStages.push(e.defenderHpLeft);
  }
  // Estágios alinhados por turno: índice i = HP após i turnos.
  const champByTurn = [ownerHp], chalByTurn = [chalHp];
  for (const e of log) {
    champByTurn.push(e.defender === ownerLogin ? e.defenderHpLeft : champByTurn.at(-1));
    chalByTurn.push(e.defender === ownerLogin ? chalByTurn.at(-1) : e.defenderHpLeft);
  }
  return { log, intro, turnDur, finalPause, duration, at,
    champ: { stages: champByTurn, max: ownerHp },
    chal: { stages: chalByTurn, max: chalHp },
    winner: last?.winner ?? null };
}

function timelineCss(tl) {
  if (!tl.log.length) return "";
  const { at, intro, turnDur, duration } = tl;
  const endFight = intro + tl.log.length * turnDur;
  const pct = (hp, max) => Number(Math.max(0, Math.min(1, max ? hp / max : 0)).toFixed(3));
  const hpKf = (name, side) => {
    const frames = side.stages.map((hp, i) => {
      const t = i === 0 ? 0 : intro + i * turnDur - 0.25;
      return `${at(t)}%{transform:scaleX(${pct(hp, side.max)})}`;
    });
    frames.push(`100%{transform:scaleX(${pct(side.stages.at(-1), side.max)})}`);
    return `@keyframes ${name}{${frames.join("")}}`;
  };
  const stageKf = (sideName, side) => side.stages.map((_, i) => {
    const start = i === 0 ? 0 : intro + i * turnDur - 0.25;
    const end = i === side.stages.length - 1 ? duration : intro + (i + 1) * turnDur - 0.25;
    return `.hp-stage-${sideName}-${i}{animation:hpStage-${sideName}-${i} ${duration}s linear infinite}
    @keyframes hpStage-${sideName}-${i}{0%,${at(start)}%{opacity:${i === 0 ? 1 : 0}}${i === 0 ? "" : `${at(start + 0.01)}%{opacity:1}`}${at(end)}%{opacity:1}${end >= duration ? "" : `${at(end + 0.01)}%,100%{opacity:0}`}}`;
  }).join("\n    ");
  const charKf = (name, isChamp) => {
    const frames = [`0%{transform:translate(0,0) rotate(0deg);opacity:1}`];
    tl.log.forEach((e, i) => {
      const t0 = intro + i * turnDur, atk = (e.attacker === tl.ownerLogin) === isChamp;
      const dir = isChamp ? 1 : -1;
      frames.push(`${at(t0)}%{transform:translate(0,0) rotate(0deg);opacity:1}`);
      if (atk) frames.push(`${at(t0 + 0.45)}%{transform:translate(${34 * dir}px,-4px) rotate(${4 * dir}deg);opacity:1}`);
      else if (!e.dodged) frames.push(`${at(t0 + 0.65)}%{transform:translate(${8 * dir}px,1px) rotate(${2.5 * dir}deg);opacity:1}`);
      frames.push(`${at(t0 + turnDur - 0.15)}%{transform:translate(0,0) rotate(0deg);opacity:1}`);
    });
    const loser = tl.winner && ((tl.winner === tl.ownerLogin) !== isChamp);
    frames.push(`${at(endFight)}%{transform:translate(0,0);opacity:1}`);
    frames.push(`${at(endFight + 0.5)}%,100%{transform:translate(0,${loser ? 10 : -6}px);opacity:${loser ? 0.35 : 1}}`);
    return `@keyframes ${name}{${frames.join("")}}`;
  };
  const turnFx = tl.log.map((e, i) => {
    const t0 = intro + i * turnDur, champAtk = e.attacker === tl.ownerLogin;
    const from = champAtk ? 348 : 552, to = champAtk ? 552 : 348;
    return `.proj-turn-${i}{animation:projTurn${i} ${duration}s ease-in infinite}
    @keyframes projTurn${i}{0%,${at(t0 + 0.15)}%{opacity:0;transform:translate(${from}px,245px)}${at(t0 + 0.4)}%{opacity:1;transform:translate(450px,240px)}${at(t0 + 0.65)}%{opacity:${e.dodged ? 0.25 : 1};transform:translate(${to}px,245px)}${at(t0 + 0.8)}%,100%{opacity:0;transform:translate(${to}px,245px)}}
    .damage-turn-${i}{animation:damageTurn${i} ${duration}s ease-out infinite}
    @keyframes damageTurn${i}{0%,${at(t0 + 0.6)}%{opacity:0;transform:translateY(10px) scale(.8)}${at(t0 + 0.78)}%{opacity:1;transform:translateY(0) scale(1.12)}${at(t0 + 1.05)}%{opacity:1;transform:translateY(-16px) scale(1)}${at(t0 + turnDur + 0.35)}%,100%{opacity:0;transform:translateY(-38px) scale(1)}}`;
  }).join("\n    ");
  return `
    .champion.fighting{animation:championTurn ${duration}s ease-in-out infinite}
    ${charKf("championTurn", true)}
    .challenger.fighting{animation:challengerTurn ${duration}s ease-in-out infinite;animation-delay:0s}
    ${charKf("challengerTurn", false)}
    .hp-champ .hp-fill{animation:hpBarChamp ${duration}s ease-in-out infinite}
    ${hpKf("hpBarChamp", tl.champ)}
    .hp-chal .hp-fill{animation:hpBarChal ${duration}s ease-in-out infinite}
    ${hpKf("hpBarChal", tl.chal)}
    ${stageKf("hp-champ", tl.champ)}
    ${stageKf("hp-chal", tl.chal)}
    ${turnFx}
    .winner-banner{animation:winnerBanner ${duration}s ease-out infinite}
    @keyframes winnerBanner{0%,${at(endFight)}%{opacity:0;transform:translateY(12px) scale(.85)}${at(endFight + 0.45)}%,100%{opacity:1;transform:translateY(0) scale(1)}}
    .vs{animation:vsFight ${duration}s ease-in-out infinite}
    @keyframes vsFight{0%,${at(endFight)}%{opacity:1}${at(endFight + 0.45)}%,100%{opacity:0}}`;
}

function warrior(cx, cy, accent, flip = false) {
  // Robô-coruja guerreiro estilizado, espelhável para o desafiante.
  const s = flip ? -1 : 1;
  return `<g transform="translate(${cx},${cy}) scale(${s},1)">
    <polygon points="0,-78 26,-34 12,6 -12,6 -26,-34" fill="#2a1650" stroke="${accent}" stroke-width="2"/>
    <circle cx="-11" cy="-46" r="8" fill="#0d0620" stroke="#f5c451" stroke-width="2"/>
    <circle cx="11" cy="-46" r="8" fill="#0d0620" stroke="#f5c451" stroke-width="2"/>
    <circle cx="-11" cy="-46" r="3" fill="${accent}"/><circle cx="11" cy="-46" r="3" fill="${accent}"/>
    <polygon points="0,-36 6,-26 -6,-26" fill="#f5c451"/>
    <rect x="-30" y="8" width="60" height="52" rx="12" fill="#1d0f3d" stroke="${accent}" stroke-width="2"/>
    <polygon points="0,16 12,34 0,54 -12,34" fill="${accent}" opacity="0.9"/>
    <line x1="30" y1="18" x2="62" y2="-16" stroke="#e8e4ff" stroke-width="6" stroke-linecap="round"/>
    <polygon points="62,-16 74,-34 58,-30" fill="#f5c451"/>
    <line x1="-30" y1="22" x2="-54" y2="44" stroke="${accent}" stroke-width="8" stroke-linecap="round"/>
    <rect x="-24" y="62" width="16" height="26" rx="6" fill="#1d0f3d" stroke="${accent}"/>
    <rect x="8" y="62" width="16" height="26" rx="6" fill="#1d0f3d" stroke="${accent}"/>
  </g>`;
}

function characterImage(cx, baseY, classId, height, accent, flip = false, champion = false, fight = false) {
  const uri = characterDataUri(classId);
  if (!uri) return `<g class="char ${champion ? "champion" : "challenger"}${fight ? " fighting" : ""}">${warrior(cx, baseY - 88, accent, flip)}</g>`;
  const width = Math.round(height * 0.78);
  const x = cx - width / 2, y = baseY - height;
  const cls = `${champion ? "char champion" : "char challenger"}${fight ? " fighting" : ""}`;
  const img = `<image href="${uri}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMax meet"/>`;
  const body = flip ? `<g transform="translate(${cx * 2},0) scale(-1,1)">${img}</g>` : img;
  return `<g class="${cls}">${body}</g>`;
}

// Um projétil + número de dano por turno do log (luta completa).
function combatEffects(tl, chalColor, champColor = "#a855f7") {
  const items = tl.log.map((e, i) => {
    const champAtk = e.attacker === tl.ownerLogin;
    const x = champAtk ? 632 : 268;
    const label = e.dodged ? "ESQUIVA" : `-${e.damage}${e.crit ? "!" : ""}`;
    return `<g class="projectile proj-turn-${i}" opacity="0"><circle r="11" fill="${champAtk ? champColor : chalColor}" opacity=".55"/><circle r="7" fill="${champAtk ? champColor : chalColor}"/><circle r="3" fill="#fff"/></g>
    <text class="damage damage-turn-${i}" x="${x}" y="150" text-anchor="middle" font-size="${e.dodged ? 20 : 30}" font-weight="900" fill="${champAtk ? "#fda4af" : "#fcd34d"}" stroke="#12082b" stroke-width="5" paint-order="stroke" opacity="0">${label}</text>`;
  }).join("\n    ");
  return `<g class="combat">\n    ${items}\n  </g>`;
}

// Arena Midnight Purple atrás dos lutadores, CENTRALIZADA no card: no PNG
// (1200×560) o centro do portal/chão fica em x≈390 (32,5% da largura) e o
// centro do chão em y≈395. Escala 0,85 (1020×476) com x=119 leva o centro
// do portal/chão para x≈450 (119 + 390×0,85) e y=-14 põe o centro do chão
// em y≈322, com a frente do disco perto da base do card. A máscara
// arenaMask esmaece a borda esquerda do PNG sobre o fundo, sem emenda.
// Espelha a cena de blender/cenario.py: portal com cristais orbitando,
// pilares com cristal, chão circular e aglomerados de cristais.
function arenaBackground() {
  const uri = arenaDataUri();
  if (uri) {
    return `<g class="arena-bg arena-render"><rect width="900" height="420" fill="url(#arenaBase)"/><image class="arena-render-image" href="${uri}" x="119" y="-14" width="1020" height="476" preserveAspectRatio="xMidYMid slice" mask="url(#arenaMask)"/><rect width="900" height="420" fill="url(#arenaShade)"/></g>`;
  }
  const pillar = (x, top, broken = false) => `<g class="arena-pillar">
    <rect x="${x - 17}" y="292" width="34" height="16" rx="3" fill="#241243"/>
    <rect x="${x - 11}" y="${top + 26}" width="22" height="${292 - top - 26}" fill="#1d0f3d" stroke="#3b2570"/>
    <rect x="${x - 11}" y="${top + 74}" width="22" height="4" fill="#7c3aed" opacity=".8"/>
    <rect x="${x - 11}" y="${top + 128}" width="22" height="4" fill="#7c3aed" opacity=".55"/>
    ${broken
      ? `<polygon points="${x - 11},${top + 26} ${x + 3},${top + 4} ${x + 11},${top + 26}" fill="#241243"/>`
      : `<rect x="${x - 17}" y="${top + 12}" width="34" height="14" rx="3" fill="#241243"/>
         <polygon class="arena-crystal" points="${x},${top - 26} ${x + 10},${top + 4} ${x},${top + 14} ${x - 10},${top + 4}" fill="#c084fc"/>
         <ellipse cx="${x}" cy="${top}" rx="19" ry="5" fill="none" stroke="#f5c451" stroke-width="1.6" opacity=".8"/>`}
  </g>`;
  const cluster = (x, s = 1) => `<g class="arena-crystals" fill="#a855f7">
    <polygon points="${x},${308 - 44 * s} ${x + 11 * s},308 ${x - 11 * s},308" opacity=".9"/>
    <polygon points="${x + 20 * s},${308 - 28 * s} ${x + 29 * s},308 ${x + 11 * s},308" fill="#c084fc" opacity=".85"/>
    <polygon points="${x - 20 * s},${308 - 24 * s} ${x - 11 * s},308 ${x - 29 * s},308" fill="#f5c451" opacity=".8"/>
  </g>`;
  const orbit = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 + 0.2;
    const x = Math.round(290 + Math.cos(a) * 112), y = Math.round(212 + Math.sin(a) * 104);
    return `<polygon class="arena-orbit-crystal" points="${x},${y - 11} ${x + 6},${y} ${x},${y + 11} ${x - 6},${y}" fill="${i % 2 ? "#c084fc" : "#f5c451"}" opacity=".9"/>`;
  }).join("");
  const stars = [[70, 96], [150, 84], [430, 92], [520, 110], [650, 88], [760, 104], [845, 84], [700, 150], [820, 170], [96, 150], [492, 150]]
    .map(([x, y], i) => `<circle class="arena-star" cx="${x}" cy="${y}" r="${i % 3 === 0 ? 2 : 1.4}" fill="#e8e4ff" opacity=".7"/>`).join("");
  return `<g class="arena-bg arena-vector">
    <g class="arena-centered" transform="translate(160,0)">
    ${stars}
    <g class="arena-portal">
      <circle cx="290" cy="212" r="96" fill="#2e1065" opacity=".55"/>
      <circle cx="290" cy="212" r="96" fill="none" stroke="#241243" stroke-width="15"/>
      <circle cx="290" cy="212" r="86" fill="none" stroke="#a855f7" stroke-width="4" opacity=".9"/>
      <circle cx="290" cy="212" r="74" fill="none" stroke="#f5c451" stroke-width="1.8" opacity=".75"/>
      <circle cx="290" cy="212" r="52" fill="none" stroke="#7c3aed" stroke-width="3" opacity=".55"/>
      <circle cx="290" cy="212" r="32" fill="none" stroke="#7c3aed" stroke-width="2.5" opacity=".4"/>
      <polygon class="arena-crystal" points="290,188 303,212 290,238 277,212" fill="#c084fc"/>
      ${orbit}
    </g>
    ${pillar(86, 128)}${pillar(494, 128)}${pillar(36, 196, true)}
    <g class="arena-floor">
      <ellipse cx="290" cy="316" rx="278" ry="36" fill="#150a30"/>
      <ellipse cx="290" cy="310" rx="252" ry="31" fill="#1d0f3d"/>
      <ellipse cx="290" cy="308" rx="196" ry="24" fill="#2a1650"/>
      <ellipse cx="290" cy="308" rx="228" ry="27" fill="none" stroke="#7c3aed" stroke-width="2.5" opacity=".75"/>
      <ellipse cx="290" cy="308" rx="150" ry="18" fill="none" stroke="#a855f7" stroke-width="2" opacity=".8"/>
      <ellipse cx="290" cy="308" rx="82" ry="10" fill="none" stroke="#f5c451" stroke-width="1.6" opacity=".7"/>
    </g>
    ${cluster(52)}${cluster(528, 0.9)}${cluster(150, 0.55)}${cluster(432, 0.55)}
    </g>
    <rect width="900" height="420" fill="url(#arenaShade)"/>
  </g>`;
}

export function renderSvg(state, { mock = false } = {}) {
  const o = state.owner;
  const last = state.lastBattle;
  const ranking = (state.ranking ?? []).slice(0, 5);
  const ownerStats = o.stats;
  const chal = last?.challenger ?? null;

  const record = state.record ?? {
    wins: Math.max(0, (state.battles ?? 0) - (state.ranking ?? []).reduce((sum, r) => sum + (r.wins ?? 0), 0)),
    losses: Math.min(state.battles ?? 0, (state.ranking ?? []).reduce((sum, r) => sum + (r.wins ?? 0), 0)),
  };
  const recordBattles = record.battles ?? record.wins + record.losses;
  const recordPct = recordBattles ? Math.round(record.wins / recordBattles * 100) : 0;
  const cartel = `<g class="cartel"><rect x="178" y="374" width="180" height="28" rx="14" fill="#12082b" stroke="#f5c451" stroke-width="1.5"/><text x="268" y="393" text-anchor="middle" font-size="13" font-weight="800" fill="#f5c451">Cartel ${record.wins}V · ${record.losses}D · ${recordPct}%</text></g>`;
  const trophy = highestTrophy(record.verifiedWins ?? record.wins);
  const upcoming = nextTrophy(record.verifiedWins ?? record.wins);
  const trophyUri = trophyDataUri(trophy);
  const trophyBlock = trophy && trophyUri ? `<g class="trophy"><image href="${trophyUri}" x="14" y="10" width="92" height="92"/><text x="60" y="116" text-anchor="middle" font-size="10" font-weight="800" fill="#f5c451">${esc(trophy.name)}</text>${upcoming ? `<text x="60" y="130" text-anchor="middle" font-size="9" fill="#c4b5fd">Próximo: ${upcoming.wins}V</text>` : ""}</g>` : upcoming ? `<g class="trophy-next"><text x="18" y="28" font-size="11" font-weight="800" fill="#f5c451">🏆 Próximo troféu: ${upcoming.wins} vitórias</text></g>` : "";
  const rankingRows = ranking.map((r, i) => `<text x="880" y="${28 + i * 20}" text-anchor="end" font-size="12" fill="#e8e4ff">🏆 @${esc(r.login)} ×${r.wins}</text>`).join("");


  // Cor do desafiante é a cor PRESETADA da classe escolhida na Issue.
  const chalColor = chal?.stats.color ?? "#5b4a8a";
  const tl = chal && ownerStats ? { ...battleTimeline(last, o.login, ownerStats.hp, chal.stats.hp), ownerLogin: o.login } : null;
  // Composição simétrica em torno do centro do card/arena (x=450):
  // campeão em x=268 e desafiante em x=632 (±182), os dois com a base
  // (pés/disco do render) em y=342 sobre o chão da arena, HP logo abaixo.
  const chalBlock = chal
    ? `${characterImage(632, 342, chal.stats.classId ?? "cavaleiro", 164, chalColor, true, false, true)}
       <text x="632" y="148" text-anchor="middle" font-size="17" font-weight="800" fill="#fff">@${esc(chal.login)}</text><text x="632" y="166" text-anchor="middle" font-size="12" font-weight="700" fill="${chalColor}">${esc(chal.stats.className ?? "")}</text>
       ${hpBar(542, 350, 180, last.challengerHpLeft, chal.stats.hp, chalColor, "hp-chal", tl?.chal)}`
    : `${characterImage(632, 342, "cavaleiro", 164, "#5b4a8a", true)}
       <text x="632" y="148" text-anchor="middle" font-size="17" font-weight="800" fill="#9d8fd0">?</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420" viewBox="0 0 900 420" role="img" aria-label="Batalha de Commits">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#12082b"/><stop offset="0.55" stop-color="#1d0b45"/><stop offset="1" stop-color="#0a0518"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#f5c451"/><stop offset="1" stop-color="#ff8a3d"/>
    </linearGradient>
    <linearGradient id="arenaBase" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#05030f"/><stop offset="0.48" stop-color="#05030f"/>
      <stop offset="0.52" stop-color="#100d16"/><stop offset="0.62" stop-color="#261f33"/>
      <stop offset="1" stop-color="#4b3b63"/>
    </linearGradient>
    <linearGradient id="arenaFade" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="200" y2="0">
      <stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/>
    </linearGradient>
    <mask id="arenaMask" maskUnits="userSpaceOnUse" x="0" y="0" width="900" height="420">
      <rect width="900" height="420" fill="url(#arenaFade)"/>
    </mask>
    <linearGradient id="arenaShade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#0a0518" stop-opacity="0.12"/>
      <stop offset="0.62" stop-color="#0a0518" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#0a0518" stop-opacity="0.62"/>
    </linearGradient>
  <style>
    /* Luta em turnos, loop de 7,2s sincronizado:
       0-14% pausa idle | 14-22% campeão ataca | 22% dano sobe e HP do
       desafiante desce (22-32%) | 34-46% pausa | 46-54% desafiante ataca |
       54% dano menor sobe e HP do campeão desce pouco (54-63%) |
       65-88% pausa idle | 88-100% barras recarregam para o próximo loop. */
    .char{animation:bob 2.6s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
    .challenger{animation-delay:-1.3s}
    .champion{animation-name:bobChampion}
    @keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
    @keyframes bobChampion{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-7px) scale(1.01)}}
    .projectile{transform-box:view-box;transform-origin:0 0}
    .damage{transform-box:fill-box;transform-origin:center}
    .hp-fill{transform-box:fill-box;transform-origin:0 50%}
    .vs{transform-box:fill-box;transform-origin:center}
    .winner-banner{transform-box:fill-box;transform-origin:center}
    ${tl ? timelineCss(tl) : ".vs{animation:vsPulse 3.6s ease-in-out infinite}@keyframes vsPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}"}
    .arena-crystal,.arena-orbit-crystal{animation:crystalFloat 3.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
    .arena-portal{animation:portalPulse 4.8s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
    @keyframes portalPulse{0%,100%{opacity:.92;transform:scale(1)}50%{opacity:1;transform:scale(1.012)}}
    @keyframes crystalFloat{0%,100%{transform:translateY(4px) rotate(-5deg);opacity:.45}50%{transform:translateY(-7px) rotate(6deg);opacity:.85}}
    @media (prefers-reduced-motion: reduce){*{animation:none!important}.winner-banner{opacity:1!important}.vs{opacity:0!important}}
  </style>
  </defs>
  <rect width="900" height="420" rx="24" fill="url(#bg)"/>
  ${arenaBackground()}
  ${mock ? '<text x="18" y="24" font-family="Segoe UI,Arial,sans-serif" font-size="10" fill="#9d8fd0">MOCK</text>' : ""}
  <g font-family="Segoe UI,Arial,sans-serif">
    ${characterImage(268, 342, ownerStats?.classId === "guardiao-midnight" || !ownerStats ? "campeao" : ownerStats.classId, 180, ownerStats?.color ?? "#a78bfa", false, true, Boolean(chal))}
    <text x="268" y="148" text-anchor="middle" font-size="17" font-weight="800" fill="#fff">@${esc(o.login)}</text>
    ${ownerStats ? hpBar(178, 350, 180, last ? last.ownerHpLeft : ownerStats.hp, ownerStats.hp, ownerStats.color ?? "#7c3aed", "hp-champ", tl?.champ) : ""}
    ${cartel}
    <text class="vs" x="450" y="252" text-anchor="middle" font-size="30" font-weight="900" fill="#f5c451">VS</text>
    ${chalBlock}
    ${chal ? combatEffects(tl, chalColor, ownerStats?.color ?? "#a855f7") : ""}
    ${tl?.winner ? `<g class="winner-banner" opacity="0"><rect x="315" y="206" width="270" height="46" rx="23" fill="#12082b" stroke="#f5c451" stroke-width="2"/><text x="450" y="236" text-anchor="middle" font-size="19" font-weight="900" fill="#f5c451">🏆 @${esc(tl.winner)}</text></g>` : ""}
    ${rankingRows}
    ${trophyBlock}
  </g>
</svg>
`;
}
