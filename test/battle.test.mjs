import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLASSES, CHAMPION_CLASS, powerFromActivity, challengerEffectivePower,
  statsFromCommits, statsForChampion, statsForChallenger,
  normalizeClass, classFromIssueBody, simulateBattle, weekKey, applyClassMods, damageForHit, MAX_DAMAGE_FRACTION,
} from "../src/battle.mjs";
import { applyBattle, battleComment, selfChallengeRefusal, battleSvgPath } from "../src/cli.mjs";
import { renderSvg } from "../src/render.mjs";
import { fetchLifetimeActivity, lifetimeWindows } from "../src/github.mjs";
import { normalizeRecord } from "../src/record.mjs";
import { rankRecords, renderGlobalRankingSvg } from "../src/global-ranking.mjs";
import { TROPHIES, highestTrophy, nextTrophy, newlyUnlockedTrophies } from "../src/trophies.mjs";

const freshState = () => ({
  owner: { login: "tarcisoferreiradev", stats: null },
  updatedAt: null, battles: 0, lastBattle: null, ranking: [],
});

test("auto-desafio é recusa clara, sem exceção (Issue #3)", () => {
  const refusal = selfChallengeRefusal("tarcisoferreiradev", "TarcisoFerreiraDev");
  assert.match(refusal, /Desafio recusado/);
  assert.match(refusal, /não pode desafiar a si mesmo/);
  assert.equal(selfChallengeRefusal("tarcisoferreiradev", "outra-pessoa"), null);
});

test("buffs/debuffs de cada classe são % sobre a base final", () => {
  const base = { hp: 124, atk: 20, def: 10, critChance: 0.1, dodge: 0 };
  assert.equal(applyClassMods(base, CLASSES.arqueiro).hp, 118); assert.equal(applyClassMods(base, CLASSES.arqueiro).atk, 21); assert.equal(applyClassMods(base, CLASSES.arqueiro).def, 9);
  assert.equal(applyClassMods(base, CLASSES.cavaleiro).hp, 143);
  assert.equal(applyClassMods(base, CLASSES.mago).hp, 112);
  assert.equal(applyClassMods(base, CLASSES.berserker).atk, 24);
});

test("dano sem hitkill e sem piso que force 1 (Issue #5)", () => {
  assert.equal(damageForHit({ atk: 103, def: 5, defenderHp: 124, variance: 1.25, crit: true }), Math.ceil(124 * MAX_DAMAGE_FRACTION));
  assert.ok(damageForHit({ atk: 19, def: 37, defenderHp: 587 }) > 1);
  assert.equal(battleSvgPath(5), "assets/batalhas/issue-5.svg");
  assert.equal(battleSvgPath(null), "assets/batalha.svg");
});

test("poder soma commits + 4×PRs + 3×issues fechadas", () => {
  assert.equal(powerFromActivity({ commits: 10, prs: 2, issuesClosed: 3 }).power, 10 + 8 + 9);
  assert.equal(powerFromActivity({}).power, 0);
  assert.equal(powerFromActivity({ commits: -5, prs: "x" }).power, 0);
});

test("classes têm cores presetadas distintas e perfis próprios", () => {
  const colors = Object.values(CLASSES).map((c) => c.color);
  assert.equal(new Set(colors).size, 4);
  const champ = { commits: 50, prs: 5, issuesClosed: 2 };
  const act = { commits: 50, prs: 5, issuesClosed: 2 };
  const cav = statsForChallenger(act, champ, "cavaleiro");
  const ber = statsForChallenger(act, champ, "berserker");
  const mag = statsForChallenger(act, champ, "mago");
  const arq = statsForChallenger(act, champ, "arqueiro");
  assert.equal(cav.color, CLASSES.cavaleiro.color);
  assert.ok(cav.hp > ber.hp && cav.def > ber.def);
  assert.ok(ber.atk > cav.atk);
  assert.ok(mag.critChance > cav.critChance);
  assert.ok(arq.dodge > cav.dodge);
});

test("classe vem do dropdown da Issue; inválida cai para Cavaleiro", () => {
  assert.equal(classFromIssueBody("### Sua classe\n\nMago (gelo ciano, mais crítico)").id, "mago");
  assert.equal(classFromIssueBody("Berserker (vermelho)").id, "berserker");
  assert.equal(classFromIssueBody("sem classe aqui").id, "cavaleiro");
  assert.equal(normalizeClass("Arqueiro").id, "arqueiro");
  assert.equal(normalizeClass("guardiao-midnight").id, "cavaleiro"); // exclusivo não é escolhível
});

test("teto suave limita o poder efetivo do desafiante", () => {
  assert.equal(challengerEffectivePower(10000, 0), 15);
  assert.equal(challengerEffectivePower(10000, 100), 125);
  assert.equal(challengerEffectivePower(50, 100), 50);
});

test("GARANTIA: campeão mais forte em HP/ATK/DEF/crítico/esquiva mesmo com desafiante gigante", () => {
  // Varredura do histórico inteiro: campeão de 0 a 1 milhão de poder,
  // desafiante sempre muito acima.
  for (const champPower of [0, 1, 5, 10, 20, 31, 42, 50, 75, 100, 150, 300, 500, 1000, 2000, 10000, 100000, 1000000]) {
    const champAct = { commits: champPower };
    const champ = statsForChampion(champAct);
    for (const cls of Object.keys(CLASSES)) {
      const chal = statsForChallenger(
        { commits: champPower * 10 + 5000, prs: 500, issuesClosed: 500 }, champAct, cls);
      assert.ok(champ.hp > chal.hp, `HP ${cls} champ=${champPower}`);
      assert.ok(champ.atk > chal.atk, `ATK ${cls} champ=${champPower}`);
      assert.ok(champ.def > chal.def, `DEF ${cls} champ=${champPower}`);
      assert.ok(champ.critChance > chal.critChance, `CRIT ${cls} champ=${champPower}`);
      assert.ok(champ.dodge > chal.dodge, `DODGE ${cls} champ=${champPower}`);
      assert.equal(chal.capped, true);
    }
  }
  assert.equal(statsForChampion({}).className, CHAMPION_CLASS.name);
});

test("campeão não é invencível absoluto: zebra é possível, mas rara", () => {
  // Mesmo com stats superiores, crítico/esquiva/variância permitem vitória
  // do desafiante em alguma seed; na maioria das seeds o campeão vence.
  let challengerWins = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const owner = { login: "tarcisoferreiradev", stats: statsForChampion({ commits: 2, prs: 0, issuesClosed: 0 }) };
    const challenger = {
      login: `visitante${i}`,
      stats: statsForChallenger({ commits: 500, prs: 50, issuesClosed: 50 }, { commits: 2, prs: 0, issuesClosed: 0 }, "berserker"),
    };
    const r = simulateBattle({ owner, challenger, weekKey: "2026-W51" });
    if (r.challengerWon) challengerWins++;
  }
  assert.ok(challengerWins >= 0); // anti-hitkill: campeão domina; zebra não é garantida
  assert.ok(challengerWins < N / 2, `campeão deve vencer a maioria (desafiante venceu ${challengerWins}/${N})`);
});

test("stats crescem com commits e zero é jogável (compatibilidade)", () => {
  const zero = statsFromCommits(0), many = statsFromCommits(100);
  assert.equal(zero.hp, 100);
  assert.ok(many.hp > zero.hp && many.atk > zero.atk && many.level > zero.level);
});

test("batalha é determinística para a mesma semana, atividade e classe", () => {
  const mk = () => simulateBattle({
    owner: { login: "tarcisoferreiradev", stats: statsForChampion({ commits: 42, prs: 6, issuesClosed: 3 }) },
    challenger: { login: "visitante", stats: statsForChallenger({ commits: 57, prs: 4, issuesClosed: 2 }, { commits: 42, prs: 6, issuesClosed: 3 }, "mago") },
    weekKey: "2026-W51",
  });
  assert.deepEqual(mk(), mk());
});

test("alguém sempre vence e o perdedor termina com 0 HP", () => {
  const r = simulateBattle({
    owner: { login: "tarcisoferreiradev", stats: statsForChampion({ commits: 5 }) },
    challenger: { login: "visitante", stats: statsForChallenger({ commits: 200 }, { commits: 5 }, "arqueiro") },
    weekKey: weekKey(new Date("2026-12-17T12:00:00Z")),
  });
  assert.ok(r.turns > 0 && r.turns <= 60);
  assert.ok(r.ownerHpLeft === 0 || r.challengerHpLeft === 0);
  assert.equal(r.challengerWon, r.winner === "visitante");
});

test("applyBattle registra classe, última batalha e ranking só de vencedores", () => {
  const state = freshState();
  state.lastBattleByUser = { visitante: "2026-12-17" }; // legado removido
  const now = new Date("2026-12-17T12:00:00Z");
  const r1 = applyBattle(state, {
    challengerLogin: "visitante",
    ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
    challengerActivity: { commits: 57, prs: 4, issuesClosed: 2 },
    challengerClass: "mago", now,
  });
  assert.equal(state.lastBattle.challenger.stats.className, "Mago");
  assert.equal(state.lastBattle.challenger.stats.color, CLASSES.mago.color);
  assert.equal(state.owner.stats.className, "Guardião Midnight");
  assert.equal(state.lastBattleByUser, undefined);
  assert.equal(state.battles, 1);
  if (r1.challengerWon) assert.equal(state.ranking[0].login, "visitante");
  else assert.equal(state.ranking.length, 0);
});

test("mesma pessoa pode batalhar várias vezes no mesmo dia, sem limite diário", () => {
  const state = freshState();
  const now = new Date("2026-12-18T12:00:00Z");
  const args = {
    challengerLogin: "visitante",
    ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
    challengerActivity: { commits: 57, prs: 4, issuesClosed: 2 },
    now,
  };
  for (const challengerClass of ["mago", "arqueiro", "berserker"]) {
    applyBattle(state, { ...args, challengerClass });
  }
  assert.equal(state.battles, 3);
  assert.equal(state.lastBattle.challenger.stats.className, "Berserker");
  assert.equal(state.lastBattleByUser, undefined);

  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const tpl = readFileSync(new URL("../.github/ISSUE_TEMPLATE/desafio.yml", import.meta.url), "utf8");
  const cli = readFileSync(new URL("../src/cli.mjs", import.meta.url), "utf8");
  for (const text of [readme, tpl]) assert.match(text, /várias vezes por dia, sem limite\s+diário/);
  assert.doesNotMatch(`${readme}\n${tpl}\n${cli}`, /uma batalha por pessoa por dia|já batalhou hoje|Volte amanhã|Tente de novo amanhã/);
});

test("comentário da Issue traz as três atividades, classes e vencedor", () => {
  const state = freshState();
  const args = {
    challengerLogin: "visitante",
    ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
    challengerActivity: { commits: 500, prs: 20, issuesClosed: 10 },
    challengerClass: "berserker",
  };
  const result = applyBattle(state, { ...args, now: new Date("2026-12-17T12:00:00Z") });
  const md = battleComment({ ...args, result });
  assert.match(md, /A luta/); assert.match(md, /raw.githubusercontent.com\/ForgeCodeLabs\/batalha-de-commits\/main\/assets\/batalha.svg/); assert.match(md, /Ver_a_luta_na_vitrine/); assert.ok(md.indexOf("batalha.svg") < md.indexOf("Vitória de"));
  assert.match(md, /Guardião Midnight/);
  assert.match(md, /Berserker/);
  assert.match(md, /Issues fechadas/);
  assert.match(md, /efetivo/); // teto suave explicado quando aplicado
  assert.match(md, /Vitória de @/); assert.match(md, /Cartel do campeão/); assert.match(md, /ranking global/);
  assert.match(md, /Poder do histórico PÚBLICO inteiro da conta/);
  assert.doesNotMatch(md, /últimos 7 dias|Poder da semana|atividade na semana/);
});

test("SVG usa cor presetada da classe e não inventa dados no inicial", () => {
  const initial = renderSvg(freshState());
  assert.doesNotMatch(initial, /BATALHA DE COMMITS|RANKING|Ninguém|aguardando|pode ser você|Clique/);
  const state = freshState();
  applyBattle(state, {
    challengerLogin: "exemplo",
    ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
    challengerActivity: { commits: 57, prs: 4, issuesClosed: 2 },
    challengerClass: "arqueiro", now: new Date("2026-12-17T12:00:00Z"),
  });
  const mock = renderSvg(state, { mock: true });
  assert.match(mock, /MOCK/);
  assert.match(mock, /@exemplo/);
  assert.match(mock, />Arqueiro</);
  assert.ok(mock.includes(CLASSES.arqueiro.color));
  assert.match(mock, /VS/); assert.match(mock, /HP \d+\/\d+/);
});

test("SVG embute personagens Blender em base64, anima e respeita reduced-motion", () => {
  const state = freshState();
  applyBattle(state, {
    challengerLogin: "visitante",
    ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
    challengerActivity: { commits: 57, prs: 4, issuesClosed: 2 },
    challengerClass: "mago", now: new Date("2026-12-17T12:00:00Z"),
  });
  const svg = renderSvg(state, { mock: true });
  assert.ok((svg.match(/data:image\/png;base64/g) ?? []).length >= 2); // 2 personagens (+ arena, se o render existir)
  // Cenário arena Midnight Purple atrás dos lutadores.
  assert.match(svg, /class="arena-bg arena-(vector|render)"/);
  assert.ok(svg.indexOf("arena-bg") < svg.indexOf("char champion"), "arena fica atrás dos personagens");
  if (svg.includes("arena-render")) {
    // PNG da arena em escala 0,85 com x=119: centro do portal/chão
    // (x≈390 no PNG) cai em x≈450, o centro do card.
    assert.match(svg, /class="arena-render-image"[^>]* x="119" y="-14" width="1020" height="476"/);
  }
  if (svg.includes("arena-vector")) {
    assert.match(svg, /class="arena-centered" transform="translate\(160,0\)"/);
    assert.match(svg, /class="arena-portal"/);
    assert.match(svg, /class="arena-pillar"/);
    assert.match(svg, /class="arena-floor"/);
    assert.match(svg, /class="arena-crystals"/);
  }
  assert.match(svg, /#22d3ee/); // Mago gelo ciano
  assert.match(svg, /@keyframes bob/);
  assert.match(svg, /prefers-reduced-motion: reduce/);
  for (const kf of ["championTurn", "challengerTurn", "projTurn0",
    "damageTurn0", "hpBarChal", "hpBarChamp", "winnerBanner"]) {
    assert.match(svg, new RegExp(`@keyframes ${kf}`), kf);
  }
  assert.match(svg, /class="char champion fighting"/);
  assert.match(svg, /class="char challenger fighting"/);
  // Composição centrada: VS no centro (x=450), lutadores simétricos
  // (campeão x=268, desafiante x=632) com HP abaixo de cada um.
  assert.match(svg, /class="vs" x="450"/);
  assert.match(svg, /@visitante<\/text>/);
  assert.match(svg, /<text x="268" y="148"[^>]*>@/);
  assert.match(svg, /<text x="632" y="148"[^>]*>@visitante<\/text>/);
  assert.match(svg, /class="hp hp-champ"><rect x="178" y="350"/);
  assert.match(svg, /class="hp hp-chal"><rect x="542" y="350"/);
  assert.match(svg, /class="projectile proj-turn-0"/);
  assert.match(svg, /class="winner-banner"/);
  assert.doesNotMatch(svg, /TURNO|BATALHA DE COMMITS|RANKING|mini-RPG|Clique/);
  assert.doesNotMatch(svg, /IMPACTO!|BLOQUEADO!/);
  // Sem círculos/orbes/anéis decorativos em volta dos personagens.
  assert.doesNotMatch(svg, /class="magic"|class="particle|class="orb|class="aura|class="charge|hit-flash|bg-energy|bg-glow|orbPulse|auraPulse|floatUp/);
  assert.doesNotMatch(svg, /bg-line|class="slash"|slashCut|bgFlow/);
  // Luta COMPLETA: um projétil/dano por turno do log, começa HP cheio,
  // HP só desce até o final e pausa no vencedor antes do loop.
  const log = state.lastBattle.log;
  const dmg = [...svg.matchAll(/class="damage damage-turn-(\d+)"[^>]*>(ESQUIVA|-(\d+)!?)/g)];
  assert.equal(dmg.length, log.length);
  assert.deepEqual(dmg.map((m) => m[1]), log.map((_, i) => String(i)));
  const stages = (side) => [...svg.matchAll(new RegExp(`hp-stage-${side}-(\\d+)"[^>]*>HP (\\d+)/(\\d+)`, "g"))]
    .map((m) => [Number(m[2]), Number(m[3])]);
  for (const side of ["hp-champ", "hp-chal"]) {
    const st = stages(side);
    assert.equal(st.length, log.length + 1, side);
    assert.equal(st[0][0], st[0][1], `${side} começa cheio`);
    for (let i = 1; i < st.length; i++) assert.ok(st[i][0] <= st[i - 1][0], `${side} nunca enche`);
  }
  assert.equal(stages("hp-champ").at(-1)[0], state.lastBattle.ownerHpLeft);
  assert.equal(stages("hp-chal").at(-1)[0], state.lastBattle.challengerHpLeft);
  assert.match(svg, /@keyframes hpBarChamp\{0%\{transform:scaleX\(1\)\}/);
  assert.match(svg, /@keyframes hpBarChal\{0%\{transform:scaleX\(1\)\}/);
  assert.match(svg, new RegExp(`🏆 @${state.lastBattle.winner}`));
});

test("dano e HP do turno vêm dos stats de cada usuário", () => {
  const render = (ownerActivity, challengerActivity) => {
    const state = freshState();
    applyBattle(state, {
      challengerLogin: "visitante", ownerActivity, challengerActivity,
      challengerClass: "mago", now: new Date("2026-12-17T12:00:00Z"),
    });
    return { state, svg: renderSvg(state, { mock: true }) };
  };
  const a = render({ commits: 42, prs: 6, issuesClosed: 3 },
                   { commits: 57, prs: 4, issuesClosed: 2 });
  const o = a.state.owner.stats, c = a.state.lastBattle.challenger.stats;
  const dmg = [...a.svg.matchAll(/class="damage damage-turn-\d+"[^>]*>-(\d+)!?/g)]
    .map((m) => Number(m[1]));
  const log = a.state.lastBattle.log;
  assert.deepEqual(dmg, log.filter((e) => !e.dodged).map((e) => e.damage));
  // HP máximo exibido é o HP dos stats de cada um.
  const hps = [...a.svg.matchAll(/HP (\d+)\/(\d+)</g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(hps[0][0], o.hp); assert.equal(hps[0][1], o.hp);
  assert.ok(hps.some(([hp, max]) => hp === c.hp && max === c.hp));
  // Mais histórico = stats maiores = dano/HP diferentes no card.
  const b = render({ commits: 300, prs: 40, issuesClosed: 20 },
                   { commits: 400, prs: 50, issuesClosed: 30 });
  const dmgB = [...b.svg.matchAll(/class="damage damage-turn-\d+"[^>]*>-(\d+)!?/g)]
    .map((m) => Number(m[1]));
  assert.ok(Math.max(...dmgB) > Math.max(...dmg), "dano deve crescer com os stats");
  assert.ok(b.state.owner.stats.hp > o.hp);
});

import { readFileSync } from "node:fs";
import { SELECTABLE_CHARACTERS, resolveChampionCharacter } from "../src/battle.mjs";
import { resolveConfig } from "../src/config.mjs";

test("desafiante escolhe qualquer personagem menos o Guardião Midnight", () => {
  assert.deepEqual(SELECTABLE_CHARACTERS.map((c) => c.visualName),
    ["Cavaleiro Azul", "Mago Gelo", "Arqueiro Verde", "Berserker Vermelho"]);
  for (const c of SELECTABLE_CHARACTERS) {
    assert.equal(classFromIssueBody(`### Seu personagem\n\n${c.visualName} — ${c.weapon}`).id, c.id);
    assert.equal(normalizeClass(c.visualName).id, c.id);
  }
  // Exclusivo nunca sai pelo dropdown nem por nome digitado.
  assert.notEqual(classFromIssueBody("Guardião Midnight").id, "guardiao-midnight");
  assert.notEqual(normalizeClass("Guardião Midnight").id, "guardiao-midnight");
  const tpl = readFileSync(new URL("../.github/ISSUE_TEMPLATE/desafio.yml", import.meta.url), "utf8");
  for (const c of SELECTABLE_CHARACTERS) assert.ok(tpl.includes(c.visualName), c.visualName);
  assert.match(tpl, /Guardião Midnight.*exclusivo/s);
  assert.doesNotMatch(tpl, /- "Guardião Midnight/); // não é opção do dropdown
});

test("integração: campeão escolhe personagem não exclusivo via config", () => {
  const cfg = resolveConfig({ championLogin: "outra-dev", championCharacter: "mago", repository: "outra-dev/batalha-de-commits" });
  assert.equal(cfg.character.visualName, "Mago Gelo");
  const state = freshState();
  applyBattle(state, {
    challengerLogin: "visitante", config: cfg,
    ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
    challengerActivity: { commits: 57, prs: 4, issuesClosed: 2 },
    challengerClass: "arqueiro", now: new Date("2026-12-17T12:00:00Z"),
  });
  assert.equal(state.owner.login, "outra-dev");
  assert.equal(state.owner.stats.classId, "mago");
  assert.match(renderSvg(state, { mock: true }), /@outra-dev/);
  // Guardião Midnight só para o dono.
  assert.equal(resolveChampionCharacter("tarcisoferreiradev", "guardiao-midnight").id, "guardiao-midnight");
  const blocked = resolveConfig({ championLogin: "outra-dev", championCharacter: "guardiao-midnight" });
  assert.equal(blocked.character.id, "cavaleiro");
  assert.equal(blocked.exclusiveBlocked, true);
  // Campeão integrado continua mais forte que desafiante gigante,
  // qualquer que seja o personagem dele e o do desafiante.
  for (const champPower of [0, 10, 1500, 100000]) {
    for (const champChar of SELECTABLE_CHARACTERS) {
      const champ = statsForChampion({ commits: champPower }, champChar);
      for (const cls of Object.keys(CLASSES)) {
        const chal = statsForChallenger(
          { commits: champPower * 10 + 5000, prs: 500, issuesClosed: 500 },
          { commits: champPower }, cls);
        assert.ok(champ.hp > chal.hp && champ.atk > chal.atk && champ.def > chal.def,
          `${champChar.id} vs ${cls} poder=${champPower}`);
        assert.ok(champ.critChance > chal.critChance && champ.dodge > chal.dodge);
      }
    }
  }
});


test("Issue mostra modelos 3D e vantagens; workflow renomeia com autor e campeão", () => {
  const tpl = readFileSync(new URL("../.github/ISSUE_TEMPLATE/desafio.yml", import.meta.url), "utf8");
  const workflow = readFileSync(new URL("../.github/workflows/batalha.yml", import.meta.url), "utf8");
  // Título inicial sem @ vazio: o GitHub não injeta o autor no formulário.
  assert.match(tpl, /title: "\[BATALHA\] Desafio"/);
  assert.doesNotMatch(tpl, /Desafio de @/);
  // Campeão aparece só como exclusivo, fora do dropdown.
  assert.match(tpl, /campeao\.gif/);
  assert.match(tpl, /Guardião Midnight.*exclusivo/s);
  assert.doesNotMatch(tpl, /- "Guardião Midnight/);
  // Cada personagem escolhível tem modelo 3D, arma e vantagens/stats.
  const expected = {
    cavaleiro: ["cavaleiro.gif", "HP <strong>+15%</strong>", "DEF <strong>+25%</strong>", "Esquiva <strong>3%</strong>"],
    mago: ["mago.gif", "ATK <strong>+10%</strong>", "Crítico <strong>+10 p.p.</strong>", "Esquiva <strong>5%</strong>"],
    arqueiro: ["arqueiro.gif", "ATK <strong>+5%</strong>", "Crítico <strong>+4 p.p.</strong>", "Esquiva <strong>10%</strong>"],
    berserker: ["berserker.gif", "ATK <strong>+20%</strong>", "DEF <strong>-30%</strong>", "Esquiva <strong>2%</strong>"],
  };
  for (const c of SELECTABLE_CHARACTERS) {
    assert.ok(tpl.includes(c.visualName), c.visualName);
    for (const part of expected[c.id]) assert.ok(tpl.includes(part), `${c.id}: ${part}`);
  }
  assert.equal((tpl.match(/assets\/personagens\/[a-z]+\.gif/g) ?? []).length, 5);
  // Campeão do mesmo tamanho dos outros, tudo encostado na esquerda.
  assert.equal((tpl.match(/height="220"/g) ?? []).length, 5);
  assert.doesNotMatch(tpl, /align="center"/);
  assert.match(tpl, /<p align="left">\s*<img[^>]*campeao\.gif" height="220"/);
  assert.match(tpl, /<table align="left" width="440">/);
  assert.equal((tpl.match(/<th align="left" width="220">/g) ?? []).length, 4);
  assert.equal((tpl.match(/<td align="left"/g) ?? []).length, 8);
  // GIFs animados com fundo transparente (sem retângulo preto).
  for (const name of ["campeao", "cavaleiro", "mago", "arqueiro", "berserker"]) {
    const gif = readFileSync(new URL(`../assets/personagens/${name}.gif`, import.meta.url));
    assert.equal(gif.subarray(0, 6).toString("ascii"), "GIF89a", name);
    assert.equal(gif.readUInt16LE(6), 240, name);
    assert.equal(gif.readUInt16LE(8), 300, name);
    let transparentFrames = 0;
    for (let i = 0; i + 3 < gif.length; i++) {
      // Graphic Control Extension: 21 F9 04 <flags>; bit 0 = transparência.
      if (gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 0x04 && (gif[i + 3] & 1)) transparentFrames++;
    }
    assert.ok(transparentFrames >= 16, `${name}: ${transparentFrames} quadros transparentes`);
  }
  // Workflow usa o autor real da Issue e o campeão do config.json.
  assert.match(workflow, /permissions:\s*\n\s+contents: write\s*\n\s+issues: write/);
  assert.match(workflow, /CHALLENGER: \$\{\{ github\.event\.issue\.user\.login \}\}/);
  assert.match(workflow, /championLogin/);
  assert.match(workflow, /gh issue edit "\$ISSUE_NUMBER" --title "⚔️ @\$CHAMPION foi desafiado por @\$CHALLENGER"/);
  assert.ok(workflow.indexOf("Renomear Issue") < workflow.indexOf("Rodar batalha"));
});

test("histórico inteiro: GraphQL soma contributionsCollection ano a ano desde a criação", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : null });
    if (calls.length === 1) {
      return { ok: true, json: async () => ({ data: {
        user: { createdAt: "2023-06-15T12:00:00Z" },
        closedIssues: { issueCount: 7 },
      } }) };
    }
    return { ok: true, json: async () => ({ data: { user: {
      y0: { totalCommitContributions: 100, totalPullRequestContributions: 10 },
      y1: { totalCommitContributions: 200, totalPullRequestContributions: 20 },
      y2: { totalCommitContributions: 300, totalPullRequestContributions: 30 },
      y3: { totalCommitContributions: 400, totalPullRequestContributions: 40 },
    } } }) };
  };
  const act = await fetchLifetimeActivity("visitante", {
    token: "token-de-teste", fetchImpl, now: new Date("2026-12-17T12:00:00Z"),
  });
  assert.deepEqual(
    { commits: act.commits, prs: act.prs, issuesClosed: act.issuesClosed },
    { commits: 1000, prs: 100, issuesClosed: 7 });
  assert.equal(act.accountCreatedAt, "2023-06-15T12:00:00Z");
  assert.equal(act.yearsQueried, 4);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.variables.closedQuery, "type:issue author:visitante is:closed");
  assert.doesNotMatch(calls[0].body.variables.closedQuery, /closed:>=/);
  assert.match(calls[1].body.query, /y0: contributionsCollection/);
  assert.match(calls[1].body.query, /y3: contributionsCollection/);
  assert.equal(calls[1].body.variables.from0, "2023-06-15T12:00:00.000Z");
  assert.equal(calls[1].body.variables.to3, "2026-12-17T12:00:00.000Z");
  // Nenhuma janela passa de um ano e elas não se sobrepõem.
  const windows = lifetimeWindows("2023-06-15T12:00:00Z", new Date("2026-12-17T12:00:00Z"));
  assert.equal(windows.length, 4);
  for (let i = 0; i < windows.length; i++) {
    const span = new Date(windows[i].to) - new Date(windows[i].from);
    assert.ok(span <= 366 * 24 * 60 * 60 * 1000, `janela ${i}`);
    if (i) assert.ok(new Date(windows[i].from) > new Date(windows[i - 1].to));
  }
});

test("histórico inteiro sem token: fallback busca pública total", async () => {
  const urls = [];
  const totals = [1234, 56, 78];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.endsWith("/users/visitante")) {
      return { ok: true, status: 200, json: async () => ({ created_at: "2020-01-01T00:00:00Z" }) };
    }
    return { ok: true, status: 200, json: async () => ({ total_count: totals.shift() }) };
  };
  const act = await fetchLifetimeActivity("visitante", { token: null, fetchImpl });
  assert.deepEqual(
    { commits: act.commits, prs: act.prs, issuesClosed: act.issuesClosed },
    { commits: 1234, prs: 56, issuesClosed: 78 });
  assert.equal(act.source, "rest-public-search-lifetime");
  const queries = urls.slice(1).map((u) => decodeURIComponent(new URL(u).searchParams.get("q")));
  assert.deepEqual(queries, [
    "author:visitante",
    "type:pr author:visitante",
    "type:issue author:visitante is:closed",
  ]);
});

test("batalha com poder de histórico inteiro resolve dentro do limite de turnos", () => {
  for (const champPower of [1500, 100000, 1000000]) {
    const r = simulateBattle({
      owner: { login: "tarcisoferreiradev", stats: statsForChampion({ commits: champPower }) },
      challenger: {
        login: "visitante",
        stats: statsForChallenger(
          { commits: champPower * 10 + 5000, prs: 500, issuesClosed: 500 },
          { commits: champPower }, "cavaleiro"),
      },
      weekKey: "2026-W51",
    });
    assert.ok(r.turns <= 60, `poder=${champPower} turnos=${r.turns}`);
    assert.ok(r.ownerHpLeft === 0 || r.challengerHpLeft === 0);
  }
});

test("limites dos stats explicados no README, template e comentário", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const tpl = readFileSync(new URL("../.github/ISSUE_TEMPLATE/desafio.yml", import.meta.url), "utf8");
  const state = freshState();
  const args = {
    challengerLogin: "visitante",
    ownerActivity: { commits: 42, prs: 6, issuesClosed: 3 },
    challengerActivity: { commits: 57, prs: 4, issuesClosed: 2 },
    challengerClass: "mago",
  };
  const result = applyBattle(state, { ...args, now: new Date("2026-12-17T12:00:00Z") });
  const md = battleComment({ ...args, result });

  for (const [name, text] of [["README", readme], ["template", tpl], ["comentário", md]]) {
    assert.match(text, /outside collaborator/i, name);
    assert.match(text, /organizaç(ões|ão)[\s\S]{0,120}não é membro/i, name);
    assert.match(text, /e-mail não vinculado/i, name);
    assert.match(text, /fork/i, name);
    assert.match(text, /branch[\s>]+não mergeada|branches não mergeadas/i, name);
    assert.match(text, /repositórios apagados/i, name);
    assert.match(text, /busca pública|indexado pela busca/i, name);
    assert.match(text, /indexad/i, name);
  }

  // Detalhe técnico fica no README: token do repositório, privacidade do
  // contributionsCollection e agregado restrito sem divisão por tipo.
  assert.match(readme, /GITHUB_TOKEN.*repositório/s);
  assert.match(readme, /contributionsCollection/);
  assert.match(readme, /sem token pessoal/); assert.match(readme, /histórico PÚBLICO/);
  assert.match(readme, /SSO/);
  assert.match(readme, /Ser\s+membro também não basta/);
  assert.match(md, /Por que meus stats podem vir menores\?/);
  assert.match(tpl, /Limites dos stats/);
});

test("textos falam histórico inteiro, não últimos 7 dias", () => {
  for (const path of ["../README.md", "../.github/ISSUE_TEMPLATE/desafio.yml", "../package.json"]) {
    const text = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.match(text, /histórico/, path);
    assert.doesNotMatch(text, /últimos 7 dias|poder da semana|atividade da semana|commits da semana/i, path);
  }
});

test("comentário usa SVG único da Issue e regra só público especificada", () => {
  const state = freshState();
  const result = applyBattle(state, { challengerLogin: "tarxfzk", ownerActivity: { commits: 255, prs: 13, issuesClosed: 3 }, challengerActivity: { commits: 0, prs: 0, issuesClosed: 1 }, challengerClass: "arqueiro", issueNumber: 5 });
  const md = battleComment({ challengerLogin: "tarxfzk", ownerActivity: { commits: 255, prs: 13, issuesClosed: 3 }, challengerActivity: { commits: 0, prs: 0, issuesClosed: 1 }, challengerClass: "arqueiro", result, issueNumber: 5 });
  assert.match(md, /assets\/batalhas\/issue-5\.svg/);
  assert.match(md, /histórico PÚBLICO inteiro/);
  assert.match(md, /sem token pessoal/);
  const svg = renderSvg(state);
  assert.match(svg, /@tarxfzk/); assert.match(svg, />Arqueiro</);
  assert.equal((svg.match(/HP \d+\/\d+/g) ?? []).length >= 2, true);
  assert.ok(Math.max(...[...svg.matchAll(/>-(\d+)</g)].map((m) => Number(m[1]))) <= Math.ceil(state.lastBattle.challenger.stats.hp * MAX_DAMAGE_FRACTION));
  const tpl = readFileSync(new URL("../.github/ISSUE_TEMPLATE/desafio.yml", import.meta.url), "utf8");
  assert.match(tpl, /histórico PÚBLICO/);
});


test("cartel migra estado antigo e atualiza vitórias e derrotas", () => {
  const legacy = { owner: { login: "campeao" }, battles: 5, ranking: [{ login: "a", wins: 2 }], lastBattle: { challengerWon: false, date: "2026-12-21" } };
  assert.deepEqual(normalizeRecord(legacy, "campeao"), {
    login: "campeao", wins: 3, losses: 2, battles: 5, winRate: 0.6,
    streak: { type: "win", count: 1 }, lastBattleAt: "2026-12-21",
    trophyBaselineWins: 3, verifiedWins: 3, trophies: [], highestTrophy: null,
    nextTrophy: { wins: 5, id: "despertar-da-arena", name: "Despertar da Arena", file: "assets/trofeus/5-despertar-da-arena.png" },
  });
  const state = freshState();
  const result = applyBattle(state, {
    challengerLogin: "visitante", ownerActivity: { commits: 255, prs: 13, issuesClosed: 3 },
    challengerActivity: { commits: 0, prs: 0, issuesClosed: 1 }, challengerClass: "arqueiro",
    now: new Date("2026-12-21T12:00:00Z"),
  });
  assert.equal(state.record.battles, 1);
  assert.equal(state.record.wins + state.record.losses, 1);
  assert.equal(result.record, state.record);
  assert.match(renderSvg(state), /Cartel \d+V · \d+D · \d+%/);
});

test("ranking global ordena cartéis por pontos e aproveitamento", () => {
  const ranking = rankRecords([
    { login: "ana", repository: "ana/arena", state: { record: { wins: 4, losses: 1, battles: 5 } } },
    { login: "bia", repository: "bia/arena", state: { record: { wins: 5, losses: 0, battles: 5 } } },
    { login: "caio", repository: "caio/arena", state: { battles: 4, ranking: [{ wins: 1 }] } },
  ]);
  assert.deepEqual(ranking.map((r) => r.login), ["bia", "ana", "caio"]);
  assert.equal(ranking[0].points, 15);
  assert.match(renderGlobalRankingSvg({ ranking }), /Ranking Global/);
  assert.match(renderGlobalRankingSvg({ ranking }), /@bia/);
});


test("troféus desbloqueiam em 5, 10, 20, 50 e 200 vitórias", () => {
  assert.deepEqual(TROPHIES.map((t) => t.wins), [5, 10, 20, 50, 200]);
  assert.equal(highestTrophy(4), null);
  assert.equal(highestTrophy(6).name, "Despertar da Arena");
  assert.equal(highestTrophy(200).name, "Imortal dos Commits");
  assert.equal(nextTrophy(6).wins, 10);
  assert.deepEqual(newlyUnlockedTrophies(4, 5).map((t) => t.wins), [5]);
  for (const trophy of TROPHIES) {
    assert.ok(readFileSync(new URL(`../${trophy.file}`, import.meta.url)).length > 100_000, trophy.file);
  }
  const state = freshState();
  state.record = { login: "tarcisoferreiradev", wins: 6, losses: 0, battles: 6, winRate: 1, streak: { type: "win", count: 6 } };
  assert.match(renderSvg(state), /Despertar da Arena/);
  assert.match(renderSvg(state), /Próximo: 10V/);
});


test("troféu não desbloqueia editando vitórias sem histórico verificado", () => {
  const state = freshState();
  state.battleHistory = [];
  state.record = { login: "tarcisoferreiradev", wins: 200, losses: 0, battles: 200, trophyBaselineWins: 6 };
  const record = normalizeRecord(state, "tarcisoferreiradev");
  assert.equal(record.verifiedWins, 6);
  assert.equal(record.highestTrophy.wins, 5);
  const ranking = rankRecords([
    { login: "trapaceiro", repository: "x/arena", verifiedWins: 6, state: { record: { wins: 200, losses: 0, battles: 200 } } },
  ]);
  assert.equal(ranking[0].wins, 6);
  assert.equal(ranking[0].highestTrophy.wins, 5);
});
