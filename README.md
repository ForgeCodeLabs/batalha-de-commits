# ⚔️ Batalha de Commits

Mini-RPG assíncrono (PvP com visitantes) para a vitrine do GitHub de
[@tarcisoferreiradev](https://github.com/tarcisoferreiradev), hospedado na
organização open source [ForgeCodeLabs](https://github.com/ForgeCodeLabs).

Quem visita o perfil vê o **Guardião Midnight**, personagem exclusivo do
campeão, cujo poder vem de todo o histórico PÚBLICO da conta, desde a criação, e pode clicar em
**“Desafiar com meu GitHub”**. O clique abre uma Issue neste repositório onde
o visitante escolhe a classe dele; um GitHub Action consulta a atividade do
visitante, simula a batalha turno a turno, comenta o resultado na Issue,
fecha a Issue e atualiza o SVG da vitrine — incluindo o **cartel do
campeão** (vitórias, derrotas e aproveitamento) e o **ranking de
visitantes que já derrotaram o campeão**.

![Batalha de Commits](assets/batalha.svg)

<p align="center">
  <a href="https://github.com/ForgeCodeLabs/batalha-de-commits/issues/new?template=desafio.yml">
    <img src="https://img.shields.io/badge/%E2%9A%94%EF%B8%8F_Desafiar_com_meu_GitHub-7c3aed?style=for-the-badge" alt="Desafiar com meu GitHub">
  </a>
</p>

## Como funciona

1. O botão da vitrine abre uma Issue com o template `desafio.yml`
   (título começando com `[BATALHA]`).
2. O workflow `.github/workflows/batalha.yml` dispara na abertura da Issue.
   O desafiante é o **autor da Issue** — ninguém batalha fingindo ser outra
   pessoa digitando um `@` no texto.
3. O visitante escolhe **o personagem dele** no dropdown da Issue, qualquer
   um dos quatro não exclusivos: **Cavaleiro Azul** (escudo e espada, mais
   HP/defesa), **Mago Gelo** (cajado de gelo, mais crítico), **Arqueiro
   Verde** (arco e flecha, mais esquiva) e **Berserker Vermelho** (dois
   machados, mais ataque, menos defesa). A cor de cada um é presetada. O
   **Guardião Midnight** (Midnight Purple + dourado, duas espadas e magia)
   não aparece na lista: é o personagem exclusivo de @tarcisoferreiradev,
   e o código recusa esse personagem para qualquer outro login.
4. `src/cli.mjs battle <login>` consulta todo o histórico público dos dois
   lutadores, desde a criação de cada conta: commits e PRs somando o
   GraphQL `contributionsCollection` em janelas anuais (a API aceita no
   máximo um ano por consulta) e o total de issues de autoria do usuário
   já fechadas via GraphQL `search`. Sem token, o fallback usa a busca
   pública do GitHub para commits, PRs e issues fechadas de todo o
   histórico público indexado.
5. A batalha é simulada com RNG determinístico semeado pela semana, pelos
   logins, pelo poder e pela classe: a mesma luta sempre tem o mesmo resultado.
6. O Action commita `data/state.json` + `assets/batalha.svg`, comenta o
   resultado na Issue e a fecha. O comentário anuncia o vencedor e mostra o
   cartel atualizado do campeão; vencedores entram no ranking do SVG.
7. Um cron diário atualiza os stats do campeão mesmo sem batalhas.

Regras: a mesma pessoa pode batalhar várias vezes por dia, sem limite
diário; o campeão não pode desafiar a si mesmo.

## Cartel e ranking global

Cada arena tem o **cartel próprio do seu campeão** em `data/state.json`:
vitórias, derrotas, total de batalhas, aproveitamento e sequência atual. O
cartel aparece no SVG da vitrine e no comentário de resultado de cada Issue.
Estados antigos são migrados automaticamente a partir do total de batalhas e
das vitórias já registradas dos desafiantes.

O **ranking global** reúne os cartéis das arenas registradas em
`data/registry.json`. O repositório central lê o `data/state.json` público de
cada arena registrada, calcula **3 pontos por vitória e -1 por derrota** e
publica `data/global-ranking.json` + `assets/ranking-global.svg`. Em empate,
desempatam aproveitamento, vitórias e menos derrotas.

![Ranking global](assets/ranking-global.svg)

Para entrar no ranking global, depois de publicar sua arena, abra um PR neste
repositório adicionando seu login e repositório a `data/registry.json`:

```json
{ "login": "seu-login", "repository": "seu-login/batalha-de-commits", "branch": "main" }
```

O ranking central é atualizado na rotina diária e pode ser regenerado com
`node src/cli.mjs global-ranking`.

## Troféus de vitórias

O campeão de cada arena desbloqueia troféus permanentes ao alcançar **5, 10,
20, 50 e 200 vitórias**. O maior troféu conquistado aparece no SVG da
vitrine e no ranking global; ao cruzar uma marca, o comentário da Issue
anuncia o desbloqueio com a arte do troféu.

O desbloqueio usa **vitórias verificadas**, não um número editável isolado:
cada batalha entra em um histórico encadeado por hash, a mesma Issue não conta
duas vezes e o ranking global confere as vitórias nos comentários de resultado
do `github-actions[bot]` nas Issues fechadas da arena. Editar `wins` no
`state.json` não libera troféu nem infla o ranking global.

<p align="center">
  <img src="assets/trofeus/5-despertar-da-arena.png" alt="Despertar da Arena, 5 vitórias" width="18%">
  <img src="assets/trofeus/10-defensor-da-vitrine.png" alt="Defensor da Vitrine, 10 vitórias" width="18%">
  <img src="assets/trofeus/20-veterano-dos-commits.png" alt="Veterano dos Commits, 20 vitórias" width="18%">
  <img src="assets/trofeus/50-lenda-midnight.png" alt="Lenda Midnight, 50 vitórias" width="18%">
  <img src="assets/trofeus/200-imortal-dos-commits.png" alt="Imortal dos Commits, 200 vitórias" width="18%">
</p>

| Vitórias | Troféu |
|---:|---|
| 5 | Despertar da Arena |
| 10 | Defensor da Vitrine |
| 20 | Veterano dos Commits |
| 50 | Lenda Midnight |
| 200 | Imortal dos Commits |

## Poder e stats

O poder do histórico público inteiro soma **três atividades**, não só commits:

```
poder = commits + 4×PRs + 3×issues fechadas
```

| Stat base | Fórmula (p = poder efetivo) |
|---|---|
| Nível | `1 + ⌊√p⌋` |
| HP | `100 + round(√p × 18)` |
| ATK | `12 + round(√p × 3,5)` |
| DEF | `4 + round(√p × 1,1)` |
| Crítico | `min(35%, 8% + log10(1+p) × 2,5 p.p.)`, dano ×1,8 |

HP, ATK e DEF crescem com a raiz quadrada do poder para o histórico
inteiro de contas antigas não gerar números absurdos nem batalhas
intermináveis: quem tem muito mais histórico continua bem mais forte,
mas a luta segue resolvendo em poucos turnos.

O desafiante aplica o perfil da classe sobre a base. O campeão aplica o
**bônus do Guardião Midnight**: HP ×1,35 + 20 (mín. 200), ATK ×1,35 + 3
(mín. 38), DEF ×1,35 + 5 (mín. 15), crítico +15 p.p. (mín. 27%, máx. 45%),
esquiva 12% e +5 níveis.

### Garantia do campeão

O poder efetivo do desafiante tem **teto suave**: nunca passa de
`1,1× o poder do campeão + 15`. Teto + bônus garantem o campeão com HP, ATK,
DEF, crítico e esquiva maiores que qualquer classe desafiante, **mesmo se o
desafiante tiver muito mais commits, PRs e issues em todo o histórico**
(provado por varredura em `test/battle.test.mjs`, poder do campeão de 0
a 1.000.000).

Não é invencível absoluto: o desafiante ataca primeiro e crítico, esquiva e
variância de dano ainda permitem uma zebra rara, na casa de poucos por
cento nas simulações, dependendo da classe e do tamanho do histórico. É
essa zebra que mantém o ranking de vencedores possível.

Golpes têm nomes como *Force Push*, *Deploy de Sexta* e *Code Review Fatal*.

### Limites

> **Só histórico público, igual para todos:** commits/PRs/issues públicos de todos os anos, com o `GITHUB_TOKEN` do workflow e **sem token pessoal**. Contribuições privadas/restritas (que o gráfico do perfil pode mostrar, ex.: 1.335) **não contam** — por isso o robô pode mostrar um número menor (ex.: 255 commits públicos). É o limite justo: ninguém ganha poder por atividade que os outros não veem.

## Limites: o que pode não entrar nos stats

“histórico público inteiro” significa todo o histórico **que a API do GitHub expõe
para este robô**, desde a criação da conta — não é uma auditoria de tudo que
a pessoa já fez. O workflow usa o `GITHUB_TOKEN` do repositório da Batalha,
que é um token do repositório, não um token pessoal do campeão nem do
desafiante. Por isso, podem ficar de fora:

- **Organizações das quais a pessoa não é membro e repositórios privados em
  geral.** Ser *outside collaborator* de um repositório privado dá acesso à
  pessoa, mas não autoriza automaticamente este robô nem o token dele. O
  mesmo vale para organizações com SSO, aprovação de tokens/apps ou
  políticas próprias: sem autorização da organização e sem um token com
  acesso/escopo adequado, a atividade privada pode não ser exposta. Ser
  membro também não basta por si só para o token do workflow enxergar
  repositórios privados da organização. Contribuições em repositórios
  **públicos** dessas organizações podem contar normalmente, se cumprirem
  os critérios abaixo.
- **Contribuições privadas ocultas no perfil.** No GraphQL,
  `contributionsCollection` só inclui contribuições em repositórios
  privados/internos quando a consulta tem o escopo opcional `read:user` e a
  privacidade do usuário permite. Quando a pessoa compartilha a contagem
  privada no perfil, o GitHub pode expor um total agregado e anonimizado em
  `restrictedContributionsCount`, sem dizer quanto é commit, PR ou issue;
  como esse agregado mistura tipos de contribuição, a Batalha não o soma aos
  commits para não inventar uma divisão que a API não fornece.
- **Commits com e-mail não vinculado à conta.** Se o e-mail de autor do
  commit não estiver associado à conta do GitHub (ou for um e-mail genérico
  que não pode ser vinculado), o GitHub não atribui esse commit ao perfil.
  Remover depois o e-mail usado em commits antigos também pode retirar a
  atribuição histórica.
- **Forks e branches não mergeadas.** Commits feitos só num fork não contam
  como contribuição do perfil até entrarem no repositório original; commits
  fora da branch padrão (ou `gh-pages`, quando aplicável) também podem não
  contar até serem mergeados. PRs e issues abertos apenas dentro de um fork
  podem não entrar na coleção de contribuições. A busca de issues fechadas
  pode encontrar issues públicas em forks, mas só as visíveis/indexadas.
- **Repositórios apagados, acesso revogado ou histórico reescrito.** Depois
  que um repositório é apagado, tornado inacessível ou tem o histórico
  reescrito por squash/force-push, commits, PRs e issues podem deixar de ser
  encontrados pela busca ou pela coleção de contribuições, às vezes após a
  reconstrução dos dados pelo GitHub. O robô não tem como recuperar o que a
  API não expõe mais.
- **Fallback sem token.** Sem token, a Batalha usa a busca pública do
  GitHub. Esse caminho só enxerga conteúdo público e indexado: commits da
  branch padrão que a busca conhece, PRs públicos e issues fechadas
  públicas. Nada privado entra, e itens públicos ainda não indexados ou fora
  da branch padrão podem ficar de fora.
- **Fora do escopo da fórmula.** Só contam commits, PRs abertos e issues de
  autoria da pessoa já fechadas. Reviews, comentários, merges feitos em PRs
  de outras pessoas, issues apenas fechadas/atribuídas à pessoa e atividade
  em outra instância do GitHub (por exemplo, GitHub Enterprise Server) não
  entram nesta conta.

Referência dos critérios do GitHub:
[Profile contributions reference](https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference).

## Rodando localmente

Sem dependências, só Node ≥ 20:

```bash
npm test                 # testes da lógica, estado, comentário e SVG
node src/cli.mjs mock    # gera assets/batalha-mock.svg (dados fictícios rotulados)
GITHUB_TOKEN=... node src/cli.mjs update          # stats reais do campeão
GITHUB_TOKEN=... node src/cli.mjs battle <login>  # batalha real (grava estado)
```

## Cenário 3D (Blender)

Os personagens vêm de `blender/personagens.py` e a arena Midnight Purple
(portal, pilares, chão circular e cristais) de `blender/cenario.py`.
Rodando o script no Blender, ele gera `blender/renders/cenario-arena.png`
(1800×840); copiando esse arquivo para `assets/cenario-arena.png`, o
`src/render.mjs` o usa como fundo atrás dos lutadores. Sem o arquivo, a
mesma arena é desenhada em vetor no próprio SVG. O dano e o HP exibidos
na animação de turnos vêm dos stats reais de cada usuário
(ATK do atacante − 0,6×DEF do defensor; HP máximo dos stats).

## Integrar no seu perfil

Quer a sua própria arena, com você de campeão? Você escolhe quem é o seu
personagem entre os quatro não exclusivos. O Guardião Midnight é exclusivo
de @tarcisoferreiradev e não pode ser usado por mais ninguém (ver Licença).

1. Clique em **Use this template** neste repositório (ou faça **fork**).
   Se o botão de template não aparecer, o fork funciona igual.
2. No seu repositório novo, edite `config.json` com seu login e o
   personagem que você quer como campeão:

   ```json
   {
     "championLogin": "seu-login",
     "championCharacter": "mago",
     "repository": "seu-login/batalha-de-commits"
   }
   ```

   `championCharacter` aceita `cavaleiro`, `mago`, `arqueiro` ou
   `berserker`. Se você escrever `guardiao-midnight` sem ser
   @tarcisoferreiradev, o código ignora e usa Cavaleiro Azul.
   Atalho local equivalente:
   `node src/cli.mjs setup seu-login mago seu-login/batalha-de-commits`
   (grava o `config.json`, zera estado/ranking e regenera o SVG).
3. Remova da sua cópia a arte do campeão exclusivo:
   `assets/personagens/campeao.png` e `assets/personagens/campeao-svg.png`.
   No formulário `.github/ISSUE_TEMPLATE/desafio.yml`, troque o campeão e as
   URLs `ForgeCodeLabs/batalha-de-commits` pelos do seu repositório; o
   formulário do GitHub é estático e não lê `config.json`. O workflow lê o
   `championLogin` do `config.json` para renomear cada Issue de desafio para
   `⚔️ @campeão foi desafiado por @desafiante`.
4. Em **Settings → Actions → General**, permita Actions e dê permissão de
   escrita ao `GITHUB_TOKEN` (Workflow permissions: Read and write).
5. Rode o workflow **Batalha de Commits** uma vez em **Actions → Run
   workflow** para gerar seus stats e o primeiro SVG.
6. Para aparecer no ranking global, registre sua arena em `data/registry.json` do repositório central, como explicado acima.
7. Cole o snippet abaixo no README do seu perfil, trocando
   `ForgeCodeLabs/batalha-de-commits` pelo seu `usuario/repositorio`.
   Visitantes clicam em “Desafiar com meu GitHub”, escolhem o personagem
   deles na Issue e batalham contra você.

## Snippet para o README do perfil

```html
<p align="center">
  <img src="https://raw.githubusercontent.com/ForgeCodeLabs/batalha-de-commits/main/assets/batalha.svg" width="900" alt="Batalha de Commits">
</p>
<p align="center">
  <a href="https://github.com/ForgeCodeLabs/batalha-de-commits/issues/new?template=desafio.yml">
    <img src="https://img.shields.io/badge/%E2%9A%94%EF%B8%8F_Desafiar_com_meu_GitHub-7c3aed?style=for-the-badge" alt="Desafiar com meu GitHub">
  </a>
</p>
```

## GitHub App e Developer Program

Este projeto é a integração com a API do GitHub registrada como **GitHub App
da ForgeCodeLabs**, e o cadastro pessoal no **GitHub Developer Program** é o
que libera o highlight **Developer Program Member** no perfil. Passo a passo
em [docs/developer-program.md](docs/developer-program.md).

## Licença

Código sob MIT. O personagem **Guardião Midnight**, seu nome e sua arte são
exclusivos de @tarcisoferreiradev e **não** estão licenciados: forks e
integrações devem usar um personagem não exclusivo ou arte própria.
Detalhes no arquivo [LICENSE](LICENSE).
