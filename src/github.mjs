// Consulta da atividade da semana via API do GitHub (fetch nativo, sem deps).
// Três atividades alimentam o poder (ver powerFromActivity em battle.mjs):
//   commits        -> GraphQL contributionsCollection.totalCommitContributions
//   prs            -> GraphQL contributionsCollection.totalPullRequestContributions
//   issuesClosed   -> GraphQL search: issues fechadas pelo usuário na janela
// Fallback sem token: eventos públicos (PushEvent, PullRequestEvent,
// IssuesEvent closed) dos últimos 7 dias.

const GRAPHQL = "https://api.github.com/graphql";

export async function fetchWeeklyActivity(login, { from, to }, token = process.env.GITHUB_TOKEN) {
  if (token) {
    const closedQuery = `type:issue author:${login} closed:>=${from.slice(0, 10)}`;
    const query = `query($login:String!,$from:DateTime!,$to:DateTime!,$closedQuery:String!){
      user(login:$login){
        contributionsCollection(from:$from,to:$to){
          totalCommitContributions
          totalPullRequestContributions
        }
      }
      closedIssues: search(query:$closedQuery, type:ISSUE, first:1){ issueCount }
    }`;
    const res = await fetch(GRAPHQL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "user-agent": "batalha-de-commits",
      },
      body: JSON.stringify({ query, variables: { login, from, to, closedQuery } }),
    });
    if (!res.ok) throw new Error(`GraphQL ${res.status} para ${login}`);
    const json = await res.json();
    if (json.errors?.length) throw new Error(`GraphQL: ${json.errors[0].message}`);
    const c = json.data?.user?.contributionsCollection;
    if (!c || typeof c.totalCommitContributions !== "number") {
      throw new Error(`Usuário não encontrado: ${login}`);
    }
    return {
      commits: c.totalCommitContributions,
      prs: c.totalPullRequestContributions ?? 0,
      issuesClosed: json.data?.closedIssues?.issueCount ?? 0,
      source: "graphql-contributions",
    };
  }
  // Fallback público: eventos recentes (janela da API de eventos).
  const since = new Date(from).getTime();
  let commits = 0, prs = 0, issuesClosed = 0;
  for (let page = 1; page <= 3; page++) {
    const res = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}/events/public?per_page=100&page=${page}`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "batalha-de-commits" },
    });
    if (res.status === 404) throw new Error(`Usuário não encontrado: ${login}`);
    if (!res.ok) throw new Error(`REST events ${res.status} para ${login}`);
    const events = await res.json();
    if (!events.length) break;
    for (const e of events) {
      if (new Date(e.created_at).getTime() < since) continue;
      if (e.type === "PushEvent") commits += e.payload?.commits?.length ?? e.payload?.size ?? 0;
      else if (e.type === "PullRequestEvent" && e.payload?.action === "opened") prs += 1;
      else if (e.type === "IssuesEvent" && e.payload?.action === "closed") issuesClosed += 1;
    }
    if (new Date(events[events.length - 1].created_at).getTime() < since) break;
  }
  return { commits, prs, issuesClosed, source: "rest-public-events" };
}

/** Compatibilidade: só commits. */
export async function fetchWeeklyCommits(login, window, token) {
  const { commits, source } = await fetchWeeklyActivity(login, window, token);
  return { commits, source };
}
