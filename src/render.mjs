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

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function hpBar(x, y, w, hpLeft, hpMax, color, side = "", turn = null) {
  const pct = hpMax > 0 ? Math.max(0, Math.min(1, hpLeft / hpMax)) : 0;
  const fillWidth = turn ? w : Math.round(w * pct);
  const texts = turn
    ? `<text class="hp-text hp-before-${side}" x="${x + w / 2}" y="${y + 11}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">HP ${turn.start}/${hpMax}</text>
  <text class="hp-text hp-after-${side}" x="${x + w / 2}" y="${y + 11}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff" opacity="0">HP ${turn.end}/${hpMax}</text>`
    : `<text x="${x + w / 2}" y="${y + 11}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">HP ${hpLeft}/${hpMax}</text>`;
  return `<g class="hp ${side}"><rect x="${x}" y="${y}" width="${w}" height="14" rx="7" fill="#1b1030"/>
  <rect class="hp-fill" x="${x}" y="${y}" width="${fillWidth}" height="14" rx="7" fill="${color}"${turn ? ` style="transform:scaleX(${Number(turn.startPct.toFixed(3))})"` : ""}/>
  <rect class="hp-flash" x="${x}" y="${y}" width="${w}" height="14" rx="7" fill="#fff" opacity="0"/>
  ${texts}</g>`;
}

// Um turno ilustrativo por lado: a barra começa cheia o bastante para a
// descida ficar visível e cai exatamente o dano exibido; no fim do loop
// ela recarrega para a próxima rodada da animação.
function turnHp(hpLeft, hpMax, damage) {
  const start = Math.max(Math.min(hpMax, hpLeft + damage), Math.round(hpMax * 0.8));
  const end = Math.max(0, start - damage);
  return { start, end, damage: start - end, startPct: hpMax ? start / hpMax : 0, endPct: hpMax ? end / hpMax : 0 };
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

// Luta em turnos simples (loop de 7,2s): pausa idle, campeão ataca e o dano
// sobe sobre o desafiante enquanto o HP dele desce; pausa; desafiante ataca
// com dano menor e o HP do campeão desce um pouco; pausa e recarrega.
function combatEffects(chalColor, champDamage, chalDamage) {
  return `<g class="combat">
    <g class="projectile proj-champ" opacity="0"><circle r="11" fill="#a855f7" opacity=".55"/><circle r="7" fill="#c4b5fd"/><circle r="3" fill="#fff"/></g>
    <text class="damage damage-chal" x="430" y="158" text-anchor="middle" font-size="30" font-weight="900" fill="#fda4af" stroke="#12082b" stroke-width="5" paint-order="stroke" opacity="0">-${champDamage}</text>
    <g class="projectile proj-chal" opacity="0"><circle r="10" fill="${chalColor}" opacity=".55"/><circle r="6" fill="${chalColor}"/><circle r="2.5" fill="#fff"/></g>
    <text class="damage damage-champ" x="150" y="158" text-anchor="middle" font-size="24" font-weight="900" fill="#fcd34d" stroke="#12082b" stroke-width="5" paint-order="stroke" opacity="0">-${chalDamage}</text>
    <text class="turn-label turn-champ" x="290" y="252" text-anchor="middle" font-size="12" font-weight="800" letter-spacing="1" fill="#c4b5fd" opacity="0">TURNO DO CAMPEÃO</text>
    <text class="turn-label turn-chal" x="290" y="252" text-anchor="middle" font-size="12" font-weight="800" letter-spacing="1" fill="${chalColor}" opacity="0">TURNO DO DESAFIANTE</text>
  </g>`;
}

// Arena Midnight Purple atrás dos lutadores, deslocada para ficar mais
// centralizada no card: no PNG o centro do portal/chão fica em ~32,5% da
// largura, então x=95 leva esse centro para ~x=387 (antes ~x=292). Espelha a cena de
// blender/cenario.py: portal com cristais orbitando, pilares com cristal,
// chão circular com anéis de energia e aglomerados de cristais.
function arenaBackground() {
  const uri = arenaDataUri();
  if (uri) {
    return `<g class="arena-bg arena-render"><rect width="900" height="420" fill="url(#arenaBase)"/><image class="arena-render-image" href="${uri}" x="95" y="0" width="900" height="420" preserveAspectRatio="xMidYMid slice"/><rect width="900" height="420" fill="url(#arenaShade)"/></g>`;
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
    <g class="arena-centered" transform="translate(95,0)">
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
  const updated = state.updatedAt ? new Date(state.updatedAt).toISOString().slice(0, 10) : "—";

  const rankingRows = ranking.length
    ? ranking.map((r, i) => `<text x="640" y="${196 + i * 30}" font-size="15" fill="#e8e4ff">${i + 1}. @${esc(r.login)} <tspan fill="#f5c451" font-weight="700">${r.wins} vitória${r.wins > 1 ? "s" : ""}</tspan></text>`).join("\n")
    : `<text x="640" y="210" font-size="15" fill="#9d8fd0">Ninguém venceu ainda.</text>
       <text x="640" y="234" font-size="15" fill="#9d8fd0">Seja o primeiro a derrubar o Guardião Midnight.</text>`;

  const lastText = last
    ? `@${esc(last.challenger.login)} ${last.challengerWon ? "VENCEU" : "perdeu"} em ${last.turns} turnos · ${esc(last.date)}`
    : "Nenhuma batalha ainda. O campeão aguarda um desafiante.";

  // Cor do desafiante é a cor PRESETADA da classe escolhida na Issue.
  const chalColor = chal?.stats.color ?? "#5b4a8a";
  // Dano ilustrativo de um turno a partir de ATK/DEF reais; o do desafiante
  // é limitado a 60% do dano do campeão (campeão sempre bate mais forte).
  const champDamageRaw = chal && ownerStats ? Math.max(2, Math.round(ownerStats.atk - chal.stats.def * 0.6)) : 0;
  const chalDamageRaw = chal && ownerStats ? Math.max(1, Math.round(chal.stats.atk - ownerStats.def * 0.6)) : 0;
  const chalTurn = chal ? turnHp(last.challengerHpLeft, chal.stats.hp, champDamageRaw) : null;
  const champTurn = chal && ownerStats ? turnHp(last.ownerHpLeft, ownerStats.hp, Math.min(chalDamageRaw, Math.max(1, Math.floor(champDamageRaw * 0.6)))) : null;
  const f3 = (v) => Number(v.toFixed(3));
  const chalBlock = chal
    ? `${characterImage(430, 300, chal.stats.classId ?? "cavaleiro", 158, chalColor, true, false, true)}
       <text x="430" y="112" text-anchor="middle" font-size="17" font-weight="800" fill="#fff">@${esc(chal.login)}</text>
       <text x="430" y="134" text-anchor="middle" font-size="13" fill="${chalColor}">${esc(chal.stats.className ?? "Desafiante")} · Nv ${chal.stats.level} · poder ${chal.stats.rawPower ?? chal.stats.commits} · ATK ${chal.stats.atk}</text>
       ${hpBar(340, 302, 180, last.challengerHpLeft, chal.stats.hp, chalColor, "hp-chal", chalTurn)}`
    : `${characterImage(430, 300, "cavaleiro", 158, "#5b4a8a", true)}
       <text x="430" y="112" text-anchor="middle" font-size="17" font-weight="800" fill="#9d8fd0">DESAFIANTE</text>
       <text x="430" y="134" text-anchor="middle" font-size="13" fill="#9d8fd0">pode ser você</text>`;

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
    .champion.fighting{animation:championTurn 7.2s ease-in-out infinite}
    @keyframes championTurn{
      0%,14%{transform:translate(0,0) rotate(0deg)}
      18%{transform:translate(20px,-4px) rotate(2.5deg)}
      22%{transform:translate(34px,0) rotate(4deg)}
      28%,46%{transform:translate(0,0) rotate(0deg)}
      54%{transform:translate(-6px,1px) rotate(-2deg)}
      57%{transform:translate(3px,0) rotate(1deg)}
      60%,100%{transform:translate(0,0) rotate(0deg)}}
    .challenger.fighting{animation:challengerTurn 7.2s ease-in-out infinite;animation-delay:0s}
    @keyframes challengerTurn{
      0%,14%{transform:translate(0,0) rotate(0deg)}
      22%{transform:translate(8px,1px) rotate(2.5deg)}
      25%{transform:translate(3px,0) rotate(-1.5deg)}
      28%,46%{transform:translate(0,0) rotate(0deg)}
      50%{transform:translate(-18px,-4px) rotate(-2.5deg)}
      54%{transform:translate(-30px,0) rotate(-4deg)}
      60%,100%{transform:translate(0,0) rotate(0deg)}}
    .projectile{transform-box:view-box;transform-origin:0 0}
    .proj-champ{animation:projChamp 7.2s ease-in infinite}
    @keyframes projChamp{0%,16%{opacity:0;transform:translate(238px,214px)}19%{opacity:1;transform:translate(300px,210px)}22%{opacity:1;transform:translate(402px,214px)}24%,100%{opacity:0;transform:translate(414px,214px)}}
    .proj-chal{animation:projChal 7.2s ease-in infinite}
    @keyframes projChal{0%,48%{opacity:0;transform:translate(342px,214px)}51%{opacity:1;transform:translate(282px,210px)}54%{opacity:1;transform:translate(180px,214px)}56%,100%{opacity:0;transform:translate(168px,214px)}}
    .damage{transform-box:fill-box;transform-origin:center}
    .damage-chal{animation:damageChal 7.2s ease-out infinite}
    @keyframes damageChal{0%,21%{opacity:0;transform:translateY(10px) scale(.8)}24%{opacity:1;transform:translateY(0) scale(1.12)}28%{opacity:1;transform:translateY(-14px) scale(1)}38%,100%{opacity:0;transform:translateY(-36px) scale(1)}}
    .damage-champ{animation:damageChamp 7.2s ease-out infinite}
    @keyframes damageChamp{0%,53%{opacity:0;transform:translateY(10px) scale(.8)}56%{opacity:1;transform:translateY(0) scale(1.1)}60%{opacity:1;transform:translateY(-12px) scale(1)}70%,100%{opacity:0;transform:translateY(-32px) scale(1)}}
    .turn-champ{animation:turnChamp 7.2s ease-in-out infinite}
    @keyframes turnChamp{0%,12%{opacity:0}16%,30%{opacity:1}36%,100%{opacity:0}}
    .turn-chal{animation:turnChal 7.2s ease-in-out infinite}
    @keyframes turnChal{0%,44%{opacity:0}48%,62%{opacity:1}68%,100%{opacity:0}}
    .hp-fill{transform-box:fill-box;transform-origin:0 50%}
    .hp-chal .hp-fill{animation:hpBarChal 7.2s ease-in-out infinite}
    @keyframes hpBarChal{0%,22%{transform:scaleX(${chalTurn ? f3(chalTurn.startPct) : 1})}32%,88%{transform:scaleX(${chalTurn ? f3(chalTurn.endPct) : 1})}100%{transform:scaleX(${chalTurn ? f3(chalTurn.startPct) : 1})}}
    .hp-champ .hp-fill{animation:hpBarChamp 7.2s ease-in-out infinite}
    @keyframes hpBarChamp{0%,54%{transform:scaleX(${champTurn ? f3(champTurn.startPct) : 1})}63%,88%{transform:scaleX(${champTurn ? f3(champTurn.endPct) : 1})}100%{transform:scaleX(${champTurn ? f3(champTurn.startPct) : 1})}}
    .hp-before-hp-chal{animation:hpBeforeChal 7.2s linear infinite}
    @keyframes hpBeforeChal{0%,25%{opacity:1}30%,92%{opacity:0}97%,100%{opacity:1}}
    .hp-after-hp-chal{animation:hpAfterChal 7.2s linear infinite}
    @keyframes hpAfterChal{0%,25%{opacity:0}30%,92%{opacity:1}97%,100%{opacity:0}}
    .hp-before-hp-champ{animation:hpBeforeChamp 7.2s linear infinite}
    @keyframes hpBeforeChamp{0%,57%{opacity:1}61%,92%{opacity:0}97%,100%{opacity:1}}
    .hp-after-hp-champ{animation:hpAfterChamp 7.2s linear infinite}
    @keyframes hpAfterChamp{0%,57%{opacity:0}61%,92%{opacity:1}97%,100%{opacity:0}}
    .hp-chal .hp-flash{animation:hpFlashChal 7.2s ease-out infinite}
    @keyframes hpFlashChal{0%,21%{opacity:0}24%{opacity:.6}32%,100%{opacity:0}}
    .hp-champ .hp-flash{animation:hpFlashChamp 7.2s ease-out infinite}
    @keyframes hpFlashChamp{0%,53%{opacity:0}56%{opacity:.45}63%,100%{opacity:0}}
    .vs{animation:vsPulse 3.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
    @keyframes vsPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
    .arena-crystal,.arena-orbit-crystal{animation:crystalFloat 3.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
    .arena-portal{animation:portalPulse 4.8s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
    @keyframes portalPulse{0%,100%{opacity:.92;transform:scale(1)}50%{opacity:1;transform:scale(1.012)}}
    @keyframes crystalFloat{0%,100%{transform:translateY(4px) rotate(-5deg);opacity:.45}50%{transform:translateY(-7px) rotate(6deg);opacity:.85}}
    @media (prefers-reduced-motion: reduce){*{animation:none!important}}
  </style>
  </defs>
  <rect width="900" height="420" rx="24" fill="url(#bg)"/>
  ${arenaBackground()}
  <polygon points="60,30 78,8 92,34 74,52" fill="#7c3aed" opacity="0.8"/>
  <polygon points="838,52 852,30 864,56 848,70" fill="#f5c451" opacity="0.85"/>
  <polygon points="560,376 574,356 586,380 570,392" fill="#7c3aed" opacity="0.7"/>
  <text x="450" y="52" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="34" font-weight="900" fill="url(#gold)" letter-spacing="2">BATALHA DE COMMITS</text>
  <text x="450" y="78" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="14" fill="#cbbcff">mini-RPG assíncrono · poder = commits + 4×PRs + 3×issues fechadas da semana${mock ? " · MOCK" : ""}</text>
  <g font-family="Segoe UI,Arial,sans-serif">
    ${characterImage(150, 302, "campeao", 174, "#a78bfa", false, true, Boolean(chal))}
    <text x="150" y="106" text-anchor="middle" font-size="17" font-weight="800" fill="#fff">@${esc(o.login)}</text>
    <text x="150" y="128" text-anchor="middle" font-size="13" fill="#f5c451">${ownerStats ? `${esc(ownerStats.className ?? "Guardião Midnight")} · Nv ${ownerStats.level} · poder ${ownerStats.rawPower ?? ownerStats.commits} · ATK ${ownerStats.atk}` : "aguardando primeira atualização"}</text>
    ${ownerStats ? hpBar(60, 302, 180, last ? last.ownerHpLeft : ownerStats.hp, ownerStats.hp, "#7c3aed", "hp-champ", champTurn) : ""}
    <text class="vs" x="290" y="215" text-anchor="middle" font-size="30" font-weight="900" fill="#f5c451">VS</text>
    ${chalBlock}
    ${chal ? combatEffects(chalColor, chalTurn.damage, champTurn.damage) : ""}
    <rect x="614" y="100" width="262" height="232" rx="16" fill="#0d0620" opacity="0.55" stroke="#3b2570"/>
    <line x1="600" y1="104" x2="600" y2="330" stroke="#3b2570" stroke-width="2"/>
    <text x="640" y="128" font-size="16" font-weight="800" fill="#f5c451" letter-spacing="1">🏆 RANKING DE VENCEDORES</text>
    ${rankingRows}
    <text x="450" y="356" text-anchor="middle" font-size="15" fill="#e8e4ff">${esc(lastText)}</text>
    <text x="450" y="386" text-anchor="middle" font-size="12" fill="#9d8fd0">Clique em “Desafiar com meu GitHub” abaixo do card · atualizado em ${esc(updated)}</text>
  </g>
</svg>
`;
}
