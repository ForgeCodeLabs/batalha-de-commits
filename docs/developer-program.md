# Developer Program Member + GitHub App da Batalha de Commits

Objetivo: highlight **Developer Program Member** no perfil pessoal
`@tarcisoferreiradev`, com uma integração real por trás (este projeto), não
um app vazio.

## O que a documentação do GitHub diz

- O badge aparece para quem é **membro registrado do GitHub Developer
  Program** construindo um app com a API do GitHub
  (https://docs.github.com/en/account-and-profile/reference/profile-reference).
- A adesão é aberta a desenvolvedores individuais e empresas com **uma
  integração em produção ou desenvolvimento usando a API do GitHub** e um
  e-mail de contato para suporte; o registro é em
  https://github.com/developer/register
  (https://docs.github.com/en/integrations/concepts/github-developer-program).
- Um GitHub App pode ser registrado na conta pessoal ou **numa organização
  que você possui** (https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app).

## Desenho escolhido

- **Repositório:** `ForgeCodeLabs/batalha-de-commits` (organização open
  source, não a conta pessoal).
- **GitHub App:** registrado sob a **ForgeCodeLabs**, instalado só neste
  repositório. É a identidade oficial da integração.
- **Developer Program:** cadastro feito na **conta pessoal**
  `@tarcisoferreiradev` (é o perfil pessoal que recebe o highlight),
  apontando para esta integração e para o e-mail de suporte
  `tarcisoferreira.dev@gmail.com`.

> Importante: registrar o App sozinho não garante o highlight; quem libera é
> o cadastro aprovado no Developer Program. E o cadastro pede uma integração
> real — por isso publicar o repositório e deixar o Action rodando antes (ou
> logo depois) de registrar.

## Passo a passo (publicação)

1. **Criar o repositório** público `ForgeCodeLabs/batalha-de-commits` e subir
   este código (branch `main`). Descrição sugerida:
   “Mini-RPG assíncrono na vitrine do GitHub: HP e ataque vêm de todo o histórico da conta.”
2. **Rodar o workflow uma vez** manualmente (Actions → Batalha de Commits →
   Run workflow) para preencher os stats reais do campeão e gerar o
   `assets/batalha.svg` definitivo. Conferir o commit do bot.
3. **Testar uma batalha real** abrindo uma Issue pelo template de desafio com
   outra conta (ou pedir para alguém desafiar): resultado comentado, Issue
   fechada, SVG e ranking atualizados.
4. **Colocar na vitrine:** colar o snippet do README no perfil
   `tarcisoferreiradev/tarcisoferreiradev` (imagem + botão “Desafiar com meu
   GitHub”), no fechamento, junto/perto do Pac-Man, conforme aprovação.
5. **Registrar o GitHub App** em ForgeCodeLabs → Settings → Developer
   settings → GitHub Apps → New GitHub App:
   - Nome: `Batalha de Commits` (se ocupado, `Batalha de Commits Forge`).
   - Homepage URL: `https://github.com/ForgeCodeLabs/batalha-de-commits`
   - Descrição: “Mini-RPG assíncrono: batalhe contra o campeão usando todo o histórico da sua conta.”
   - Webhook: pode ficar **inativo** nesta versão (o gatilho é o GitHub
     Actions). Ativar só quando houver servidor próprio recebendo eventos.
   - Permissões do repositório: **Issues: Read and write**,
     **Contents: Read and write**, **Metadata: Read-only**.
   - Onde pode ser instalado: **Only on this account** (ForgeCodeLabs).
   - Instalar o App apenas no repositório `batalha-de-commits`.
   - Não gerar/compartilhar chave privada nem client secret sem necessidade:
     esta versão roda com o `GITHUB_TOKEN` do Actions. Se um dia o App passar
     a agir por conta própria, a chave vai para os Secrets do repositório,
     nunca para o código ou chat.
6. **Cadastrar no Developer Program** logado como `@tarcisoferreiradev` em
   https://github.com/developer/register, informando a integração
   (Batalha de Commits / ForgeCodeLabs) e o e-mail de suporte
   `tarcisoferreira.dev@gmail.com`, aceitando o Registered Developer
   Agreement.
7. **Conferir o highlight** no perfil (seção Highlights). Se não aparecer de
   imediato, aguardar a propagação do cadastro antes de mexer em qualquer
   outra coisa.

## Evolução futura (opcional)

- Webhook do App chamando um endpoint próprio (ex.: Cloudflare Worker
  gratuito) para batalha instantânea sem depender do tempo do Actions.
- Página de desafio com OAuth (“Desafiar com meu GitHub” de verdade, login e
  batalha na hora), usando o mesmo App.
- Temporadas semanais com reset do ranking e troféu para o campeão da semana.
