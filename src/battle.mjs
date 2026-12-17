// Batalha de Commits — lógica pura da batalha (sem rede, sem dependências).

export const OWNER = "tarcisoferreiradev";

/**
 * Classes do desafiante. A cor é PRESETADA por classe (o visitante não
 * escolhe cor, só a classe) e cada classe tem um perfil de stats.
 */
export const CLASSES = {
  cavaleiro: {
    id: "cavaleiro", name: "Cavaleiro", visualName: "Cavaleiro Azul", weapon: "escudo e espada", color: "#38bdf8", // azul presetado
    hpMult: 1.15, atkMult: 0.95, defMult: 1.25, critBonus: 0, dodge: 0.03,
    desc: "mais HP e defesa",
  },
  mago: {
    id: "mago", name: "Mago", visualName: "Mago Gelo", weapon: "cajado de gelo", color: "#22d3ee", // gelo ciano presetado
    hpMult: 0.9, atkMult: 1.1, defMult: 0.85, critBonus: 0.10, dodge: 0.05,
    desc: "mais crítico",
  },
  arqueiro: {
    id: "arqueiro", name: "Arqueiro", visualName: "Arqueiro Verde", weapon: "arco e flecha", color: "#4ade80", // verde presetado
    hpMult: 0.95, atkMult: 1.05, defMult: 0.9, critBonus: 0.04, dodge: 0.10,
    desc: "mais esquiva",
  },
  berserker: {
    id: "berserker", name: "Berserker", visualName: "Berserker Vermelho", weapon: "dois machados", color: "#f87171", // vermelho presetado
    hpMult: 1.05, atkMult: 1.2, defMult: 0.7, critBonus: 0.05, dodge: 0.02,
    desc: "mais ataque, menos defesa",
  },
};

/**
 * Personagem EXCLUSIVO do campeão: ninguém mais pode escolhê-lo.
 * Cor presetada Midnight Purple + dourado, bônus de campeão por cima
 * dos stats base (ver statsForChampion).
 */
export const CHAMPION_CLASS = {
  id: "guardiao-midnight", name: "Guardião Midnight", visualName: "Guardião Midnight",
  weapon: "duas espadas e magia", color: "#a78bfa", accent: "#f5c451",
  desc: "personagem exclusivo de @tarcisoferreiradev",
  exclusiveOwner: OWNER,
};

/** Todos os personagens visuais; só os de CLASSES são escolhíveis. */
export const CHARACTERS = { ...CLASSES, [CHAMPION_CLASS.id]: CHAMPION_CLASS };
export const SELECTABLE_CHARACTERS = Object.values(CLASSES);

/**
 * Resolve o personagem do campeão configurado. O Guardião Midnight é
 * exclusivo de @tarcisoferreiradev: qualquer outro login que tente
 * configurá-lo cai para Cavaleiro Azul, nunca usa o exclusivo.
 */
export function resolveChampionCharacter(login, requested) {
  const key = stripAccents(requested?.id ?? requested ?? "").toLowerCase().trim().replaceAll("_", "-").replaceAll(" ", "-");
  if ((key === CHAMPION_CLASS.id || key === "campeao" || key === "guardiao") &&
      String(login ?? "").toLowerCase() === OWNER) return CHAMPION_CLASS;
  return normalizeClass(key);
}

export const CHAMPION_BONUS = {
  hpMult: 1.35, hpFlat: 20, hpFloor: 200,
  atkMult: 1.35, atkFlat: 3, atkFloor: 38,
  defMult: 1.35, defFlat: 5, defFloor: 15,
  critBonus: 0.15, critFloor: 0.27, critCap: 0.45,
  dodge: 0.12,
};

const stripAccents = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Normaliza a classe vinda da Issue (aceita nome, id, acento, caixa). */
export function normalizeClass(value) {
  const key = stripAccents(value).toLowerCase().trim();
  if (CLASSES[key]) return CLASSES[key];
  // Aceita nome visual completo ("Cavaleiro Azul", "Mago Gelo" etc.).
  return Object.values(CLASSES).find((c) => key.startsWith(c.id)) ?? CLASSES.cavaleiro;
}

/** Extrai a classe escolhida do corpo da Issue (dropdown do template). */
export function classFromIssueBody(body) {
  const text = stripAccents(body);
  for (const cls of Object.values(CLASSES)) {
    if (new RegExp(`\\b${cls.id}\\b`, "i").test(text)) return cls;
  }
  return CLASSES.cavaleiro;
}

const n = (v) => Math.max(0, Math.floor(Number(v) || 0));

/**
 * Poder do histórico inteiro da conta a partir de TRÊS atividades:
 *   poder = commits + 4×PRs + 3×issues fechadas
 * PR e issue fechada pesam mais: são entregas completas, não só pushes.
 */
export function powerFromActivity(activity = {}) {
  const commits = n(activity.commits), prs = n(activity.prs), issuesClosed = n(activity.issuesClosed);
  // Só atividade PÚBLICA, igual para campeão e desafiante (sem token pessoal):
  // contribuições privadas/restritas do gráfico do perfil NÃO entram.
  return { commits, prs, issuesClosed, contributions: commits + prs + issuesClosed, power: commits + 4 * prs + 3 * issuesClosed };
}

/**
 * Stats base a partir do poder efetivo do histórico inteiro.
 * HP/ATK/DEF crescem com a raiz quadrada do poder: contas antigas e
 * muito ativas continuam bem mais fortes, sem HP de centenas de milhares
 * nem batalhas que estouram o limite de turnos.
 */
export function baseStats(power) {
  const p = n(power);
  const root = Math.sqrt(p);
  return {
    power: p,
    level: 1 + Math.floor(root),
    hp: 100 + Math.round(root * 18),
    atk: 12 + Math.round(root * 3.5),
    def: 4 + Math.round(root * 1.1),
    critChance: Math.min(0.35, 0.08 + Math.log10(1 + p) * 0.025),
    dodge: 0,
  };
}

/**
 * Teto suave do desafiante: o poder efetivo dele nunca passa de
 * 1,1× o poder do campeão + 15. Isso, somado ao bônus de campeão,
 * garante o campeão estatisticamente mais forte (HP, ATK, DEF,
 * crítico e esquiva) MESMO se o desafiante tiver muito mais
 * commits/PRs/issues em todo o histórico — ver teste de varredura.
 * Não é invencível absoluto: crítico, esquiva, variância de dano e o
 * primeiro ataque do desafiante ainda permitem uma zebra rara, que é
 * o que mantém o ranking de vencedores possível.
 */
export function challengerEffectivePower(challengerPower, championPower) {
  return Math.min(n(challengerPower), Math.floor(n(championPower) * 1.1) + 15);
}

/** Buffs/debuffs da classe: percentual sobre a base FINAL (ex.: HP base 124 de Arqueiro, -5%, vira 118), sem piso/clamp além do mínimo 1. */
export function applyClassMods(base, cls) {
  return {
    hp: Math.max(1, Math.round(base.hp * cls.hpMult)),
    atk: Math.max(1, Math.round(base.atk * cls.atkMult)),
    def: Math.max(1, Math.round(base.def * cls.defMult)),
    critChance: Math.min(0.4, base.critChance + cls.critBonus),
    dodge: cls.dodge,
  };
}

/** Stats do desafiante: base do poder efetivo × perfil da classe escolhida. */
export function statsForChallenger(activity, championActivity, classValue) {
  const cls = normalizeClass(classValue?.id ?? classValue);
  const raw = powerFromActivity(activity);
  const champ = powerFromActivity(championActivity);
  const effectivePower = challengerEffectivePower(raw.power, champ.power);
  const base = baseStats(effectivePower);
  return {
    ...raw,
    rawPower: raw.power,
    effectivePower,
    capped: effectivePower < raw.power,
    classId: cls.id, className: cls.name, visualName: cls.visualName, color: cls.color,
    level: base.level,
    ...applyClassMods(base, cls),
  };
}

/**
 * Stats do campeão: perfil do personagem escolhido + bônus de campeão.
 * Sem personagem informado, usa o Guardião Midnight (configuração
 * original de @tarcisoferreiradev). Quem integra no próprio perfil
 * escolhe um personagem não exclusivo em config.json.
 */
export function statsForChampion(activity, character = CHAMPION_CLASS) {
  const raw = powerFromActivity(activity);
  const base = baseStats(raw.power);
  const b = CHAMPION_BONUS;
  const cls = character?.id === CHAMPION_CLASS.id ? CHAMPION_CLASS : normalizeClass(character?.id ?? character);
  // O campeão fica só com as vantagens do personagem escolhido; as
  // desvantagens da classe não derrubam a garantia de ser mais forte.
  const profile = cls.id === CHAMPION_CLASS.id
    ? { hpMult: 1, atkMult: 1, defMult: 1, critBonus: 0 }
    : {
        hpMult: Math.max(1, cls.hpMult),
        atkMult: Math.max(1, cls.atkMult),
        defMult: Math.max(1, cls.defMult),
        critBonus: Math.max(0, cls.critBonus),
      };
  return {
    ...raw,
    rawPower: raw.power,
    effectivePower: raw.power,
    capped: false,
    classId: cls.id, className: cls.name, visualName: cls.visualName, color: cls.color,
    level: base.level + 5, // o campeão sempre aparece 5 níveis acima do base
    hp: Math.max(b.hpFloor, Math.round(base.hp * profile.hpMult * b.hpMult) + b.hpFlat),
    atk: Math.max(b.atkFloor, Math.round(base.atk * profile.atkMult * b.atkMult) + b.atkFlat),
    def: Math.max(b.defFloor, Math.round(base.def * profile.defMult * b.defMult) + b.defFlat),
    critChance: Math.min(b.critCap, Math.max(b.critFloor, base.critChance + profile.critBonus + b.critBonus)),
    dodge: b.dodge,
  };
}

/** Compatibilidade: stats só de commits (sem classe/bônus). */
export function statsFromCommits(commits) {
  const raw = powerFromActivity({ commits });
  return { ...raw, ...baseStats(raw.power) };
}

/** RNG determinístico (mulberry32) semeado por texto: mesma luta, mesmo resultado. */
export function seededRng(seedText) {
  let h = 2166136261;
  for (const ch of String(seedText)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOVES = [
  "Commit Crítico", "Force Push", "Rebase Selvagem", "Merge Perfeito",
  "Hotfix Relâmpago", "Refactor Brutal", "Deploy de Sexta", "Code Review Fatal",
];

/**
 * Simula a batalha por turnos alternados. O desafiante ataca primeiro
 * (vantagem de quem visita). Esquiva pode anular um golpe.
 */
export const MAX_DAMAGE_FRACTION = 0.35;
export function damageForHit({ atk, def, defenderHp, variance = 1, crit = false }) {
  const raw = atk * variance * (crit ? 1.8 : 1);
  const mitigated = raw * (atk / (atk + def * 2)); // mitigação proporcional: resolve em qualquer escala
  const cap = Math.max(1, Math.ceil(defenderHp * MAX_DAMAGE_FRACTION));
  return Math.min(cap, Math.max(1, Math.round(mitigated)));
}

export function simulateBattle({ owner, challenger, weekKey }) {
  const seed = `${weekKey}:${owner.login}vs${challenger.login}:${owner.stats.rawPower ?? owner.stats.power}:${challenger.stats.rawPower ?? challenger.stats.power}:${challenger.stats.classId ?? ""}`;
  const rng = seededRng(seed);
  const fighters = [
    { ...challenger, hpLeft: challenger.stats.hp },
    { ...owner, hpLeft: owner.stats.hp },
  ];
  const log = [];
  let turn = 0;
  while (fighters[0].hpLeft > 0 && fighters[1].hpLeft > 0 && turn < 60) {
    const atk = fighters[turn % 2];
    const def = fighters[(turn + 1) % 2];
    const dodged = rng() < (def.stats.dodge ?? 0);
    const crit = !dodged && rng() < atk.stats.critChance;
    const variance = 0.8 + rng() * 0.45;
    const damage = dodged ? 0 : damageForHit({ atk: atk.stats.atk, def: def.stats.def, defenderHp: def.stats.hp, variance, crit });
    def.hpLeft = Math.max(0, def.hpLeft - damage);
    log.push({
      turn: turn + 1,
      attacker: atk.login,
      defender: def.login,
      move: dodged ? "Esquiva" : MOVES[Math.floor(rng() * MOVES.length)],
      damage,
      crit,
      dodged,
      defenderHpLeft: def.hpLeft,
    });
    turn++;
  }
  const winner = fighters[0].hpLeft > 0 ? fighters[0] : fighters[1];
  const loser = winner === fighters[0] ? fighters[1] : fighters[0];
  return {
    winner: winner.login,
    loser: loser.login,
    challengerWon: winner.login === challenger.login,
    turns: turn,
    ownerHpLeft: fighters[1].hpLeft,
    challengerHpLeft: fighters[0].hpLeft,
    log,
  };
}

/** Chave da semana ISO (segunda a domingo, UTC) só para variar a seed. */
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
