// Consulta do histórico inteiro da conta via API do GitHub (fetch nativo,
// sem dependências). Três atividades alimentam o poder:
//   commits      -> soma anual de contributionsCollection.totalCommitContributions
//   prs          -> soma anual de contributionsCollection.totalPullRequestContributions
//   issuesClosed -> total de issues de autoria do usuário já fechadas (search)
// O contributionsCollection aceita no máximo um ano por consulta, então a
// conta é consultada em janelas anuais desde a data de criação até agora.
// Fallback sem token: busca pública do GitHub (commits, PRs e issues
// fechadas de todo o histórico público indexado).

const GRAPHQL = "https://api.github.com/graphql";
const REST = "https://api.github.com";
const LOGIN_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

function assertLogin(login) {
  if (!LOGIN_RE.test(String(login ?? ""))) throw new Error(`Login inválido: ${login}`);
  return String(login);
}

async function graphql(fetchImpl, token, query, variables) {
  const res = await fetchImpl(GRAPHQL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "batalha-de-commits",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GraphQL ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(`GraphQL: ${json.errors[0].message}`);
  return json.data;
}

/** Janelas de no máximo um ano entre a criação da conta e agora. */
export function lifetimeWindows(createdAt, now = new Date()) {
  const start = new Date(createdAt);
  const end = new Date(now);
  if (Number.isNaN(start.getTime())) throw new Error(`Data de criação inválida: ${createdAt}`);
  if (Number.isNaN(end.getTime())) throw new Error(`Data final inválida: ${now}`);

  const windows = [];
  let from = start;
  while (from <= end) {
    const anniversary = new Date(from);
    anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
    // Um segundo antes do aniversário: a próxima janela começa no
    // aniversário, sem sobrepor o instante final da anterior.
    const to = new Date(Math.min(anniversary.getTime() - 1000, end.getTime()));
    windows.push({ from: from.toISOString(), to: to.toISOString() });
    from = new Date(to.getTime() + 1000);
  }
  return windows;
}

async function fetchLifetimeGraphql(login, token, fetchImpl, now) {
  const closedQuery = `type:issue author:${login} is:closed`;
  const first = await graphql(fetchImpl, token, `query($login:String!,$closedQuery:String!){
    user(login:$login){ createdAt }
    closedIssues: search(query:$closedQuery, type:ISSUE, first:1){ issueCount }
  }`, { login, closedQuery });

  const createdAt = first?.user?.createdAt;
  if (!createdAt) throw new Error(`Usuário não encontrado: ${login}`);

  const windows = lifetimeWindows(createdAt, now);
  const variables = { login };
  const aliases = windows.map((window, i) => {
    variables[`from${i}`] = window.from;
    variables[`to${i}`] = window.to;
    return `y${i}: contributionsCollection(from:$from${i},to:$to${i}){
      totalCommitContributions
      totalPullRequestContributions
    }`;
  });
  const declarations = windows.map((_, i) => `$from${i}:DateTime!,$to${i}:DateTime!`).join(",");
  const data = await graphql(
    fetchImpl,
    token,
    `query($login:String!,${declarations}){ user(login:$login){ ${aliases.join("\n")} } }`,
    variables,
  );
  const user = data?.user;
  if (!user) throw new Error(`Usuário não encontrado: ${login}`);

  let commits = 0;
  let prs = 0;
  for (let i = 0; i < windows.length; i++) {
    const collection = user[`y${i}`];
    if (!collection || typeof collection.totalCommitContributions !== "number") {
      throw new Error(`Histórico incompleto para ${login} na janela ${i + 1}`);
    }
    commits += collection.totalCommitContributions;
    prs += collection.totalPullRequestContributions ?? 0;
  }

  return {
    commits,
    prs,
    issuesClosed: first?.closedIssues?.issueCount ?? 0,
    source: "graphql-lifetime-contributions",
    accountCreatedAt: createdAt,
    yearsQueried: windows.length,
  };
}

async function restJson(fetchImpl, path, login) {
  const res = await fetchImpl(`${REST}${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "batalha-de-commits",
      "x-github-api-version": "2022-11-28",
    },
  });
  if (res.status === 404) throw new Error(`Usuário não encontrado: ${login}`);
  if (!res.ok) throw new Error(`REST ${res.status} para ${login}`);
  return res.json();
}

async function fetchLifetimePublicSearch(login, fetchImpl) {
  const user = await restJson(fetchImpl, `/users/${encodeURIComponent(login)}`, login);
  const searches = [
    ["commits", `/search/commits?q=${encodeURIComponent(`author:${login}`)}&per_page=1`],
    ["prs", `/search/issues?q=${encodeURIComponent(`type:pr author:${login}`)}&per_page=1`],
    ["issuesClosed", `/search/issues?q=${encodeURIComponent(`type:issue author:${login} is:closed`)}&per_page=1`],
  ];
  const totals = {};
  // Sequencial de propósito: a busca pública sem token tem limite baixo.
  for (const [key, path] of searches) {
    const result = await restJson(fetchImpl, path, login);
    if (typeof result.total_count !== "number") {
      throw new Error(`Busca pública incompleta para ${login}: ${key}`);
    }
    totals[key] = result.total_count;
  }
  return {
    ...totals,
    source: "rest-public-search-lifetime",
    accountCreatedAt: user.created_at ?? null,
    yearsQueried: null,
  };
}

/**
 * Atividade de todo o histórico da conta, desde a criação.
 * Com token usa GraphQL; sem token usa a busca pública indexada.
 */
export async function fetchLifetimeActivity(
  login,
  { token = process.env.GITHUB_TOKEN, fetchImpl = fetch, now = new Date() } = {},
) {
  const validLogin = assertLogin(login);
  return token
    ? fetchLifetimeGraphql(validLogin, token, fetchImpl, now)
    : fetchLifetimePublicSearch(validLogin, fetchImpl);
}

