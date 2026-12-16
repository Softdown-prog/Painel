### 2026-12-16 — Central de treinamento e homologação de código A7

Código em e2cd4d8f590b691983ac1c9d2546713c1b3b6ffb, base ec3f2101. Em /angular/#training, Asset Data Forge mantém confirmação explícita para a fila visual. Asset Forge 2D acompanha Advanced 112 em modo de leitura. As 16.800 verificações não representam o número de exemplos. A conclusão exige tarefa concluída e catálogo compatível com o manifesto da revisão. A conferência dos arquivos é responsabilidade do adaptador. Não há endpoint de treinamento de código no adaptador A7 62239b3.

Configuração opcional no servidor, sem alteração no Compose padrão. Combinar server/compose.yaml e server/compose.a7-readonly.yaml somente após a criação do diretório privado do lote no host. Configurar PANEL_ASSET_FORGE_TOKEN aleatório de 32 a 256 caracteres ASCII visíveis, A7_READER_IMAGE Python 3.11+ por digest, A7_READER_SCRIPT apontando ao arquivo revisado tools/a7_advanced_112/panel.py do A7, A7_OPERATOR_ROOT absoluto conforme o gerador, A7_READER_UID e A7_READER_GID numéricos do operador sem privilégios. Não versionar credenciais. Validar com docker compose -f server/compose.yaml -f server/compose.a7-readonly.yaml config --quiet. Recriar o leitor junto da API quando ela for substituída. O leitor usa o loopback da API, sem porta publicada e com o lote montado somente para leitura no mesmo caminho absoluto. Não habilita o worker nem o envio de tarefas.

Validação local com Node 24, 10 testes de servidor aprovados, adaptador HTTP real com dados de teste válidos e adulterados, sintaxe do cenário Playwright e leitura YAML. CI, build Angular, execução Playwright, Compose real, publicação e VPS pendentes. Sem treino ou promoção.

### 2026-12-11 — Comparação de checkpoints (main)

Base `600fa34`, preservado PR #221. Comparação GET das exportações verificadas com gates de treinador/schema, hashes dos dados e contagens, arquitetura registrada, diferença de métricas finais de validação e aviso de código sem revisão. UI confere hashes do catálogo; testes de contrato e navegador acrescentados. CI anterior 27d542a: 7/8 workflows; falhou deploy backend. CI novo pendente, sem comparação real/treino/instalação na VPS. Ver TRAINING-LAB.md.

### 2026-12-10 — Ponte privada de evidências A7 (candidata)

Base `3a407db3cc59`. Operação fechada somente leitura, OIDC de repo privado, credencial MCP separada, projeção limitada list/report e gate desligado. Sem instalação, sem treino e sem publicação pública. Testes e homologação VPS pendentes; ver [contrato](A7_PRIVATE_EVIDENCE_BRIDGE.md). Arco do Asset Forge tem contrato separado ainda não integrado.

### 2026-12-10 — Histórico de loss por checkpoint (main)

Base `3a407db` com 5 workflows verdes, incluindo Console CI e Pages. Projeção somente leitura de index.json do exportador oficial A7_NEURAL_OBSERVATION_V1, opt-in, limites e hashes cruzados com catálogo; gráfico Angular, tabela de épocas, recuperação 502, testes de rejeição de symlink e divergência. CI novo pendente; fonte real, exportação, overlay, loss ao vivo e homologação VPS pendentes. Sem treino, instalação ou alteração externa. Ver TRAINING-LAB.md.

### 2026-12-10 — Regressão do controle de treinamento (main)

Base `d84913f`. Playwright cobre perda de resposta, recarga, recibo de execução e POST único; invalidação de leitura concorrente no componente. CI novo pendente; ainda sem instalação real ou treino.

### 2026-12-10 — Controle local do executor candidato (main)

Base `7ffc45b`: 3 workflows verdes, 141 testes Playwright. Socket Unix restrito, recibos persistentes de controle, CAS da última tentativa, confirmação explícita, recuperação GET, sem replay após restart, botão Angular e overlay opt-in. Sem instalação, sem treino, CI novo pendente. Homologação e coordenação dos consumidores externos ainda necessárias. Ver TRAINING-LAB.md.

### 2026-12-10 — Admissão do worker: verificar fila original (main)

Base `bb5dfe5`. Consulta SQLite somente leitura recusa fila vazia ou tarefa running; teste adicional confirma banco inalterado. Não recupera job nem substitui trava compartilhada com outros consumidores. CI pendente. Sem execução Docker/VPS nesta etapa.

### 2026-12-10 — Executor de treinamento candidato (main)

Base `593f971`: Console CI falhou no selectOption do novo teste de envio (140 outros testes passaram; conferir log). Campo Dataset recebe label explícito e teste usa combobox. Novo launcher administrativo one-shot reutiliza FIFO SQLite e imagem local imutável, 2 vCPU/2 GiB, trava e admissão de memória/disco, isolamento Docker e recusa de container anterior. Cinco testes Python adicionados à descoberta existente; CI pendente. Sem instalação, sem execução na VPS, sem botão ativo de container; coordenação com consumidores legados e homologação real ainda obrigatórias. Ver TRAINING-LAB.md.

### 2026-12-10 — Treinamento: submissão tipada opt-in (main)

Base `9129438` com cinco workflows verdes. Formulário e confirmação, POST restrito Dataset Forge e consulta pelo mesmo ID, registro original sem novo runner; flag desabilitada por padrão, limites conservadores de formulário e teste de transporte/recusa/ID. Worker e admissão global não homologados: não habilitar ainda. Deploy anterior `48663980340` falhou `host_key_verification_failed`; nenhuma tentativa de contornar SSH. Sem treino real, alterações manuais de VPS ou containers. CI novo pendente. Ver [guia](TRAINING-LAB.md).

### 2026-12-10 — Central de treinamento: busca e regressão de recuperação (main)

PR #220 integrado em `a72c80b47c0a`, 9/9 checks aprovados. Busca local por ID de tarefa/dataset/checkpoint e testes Playwright específicos de 502, recuperação do mesmo ID, troca de fonte, mobile, perda de sessão e somente GET. CI do incremento pendente. Métricas existem no CLI de observabilidade, não na API HTTP atual do Dataset Forge. Não alterados treinadores, infraestrutura ou produção diretamente; publicação e homologação real separadas.

### 2026-12-10 — Central de treinamento de modelos, fase 1 (candidata)

Base `ca67dd0f315e`. Menu autenticado Treinamento de modelos; consulta GET ao catálogo/fila existentes do Dataset Forge, seleção das duas fontes, atualização 5 s, último estado conhecido, metadados filtrados. Asset Forge 2D depende de adaptador compatível ainda não homologado. Sem nova fila, comandos, treino ou deploy. Testes de projeção e transporte adicionados; CI pendente, frontend não publicado, VPS não alterada. Ver [contrato e próximos passos](TRAINING-LAB.md).

### 2026-12-10 — Git próprio na VPS, fase 1 (candidato)

Base `0e546f18694f` (CI local do PR #217 já mesclado). Novo módulo `operations/local_git`: gateway SSH restrito de usuário dedicado não-root, armazenamento bare, Git nativo clone/fetch/push, recusa de force-push não fast-forward e exclusão de branches, pack até 128 MiB e hooks desativados. Exemplo Match SSH e roteiro de ativação/rollback sem alteração do SSH. Teste local com Git real e transporte simulado: 2/2 em 8,648 s; não comprova SSH real. CI do PR pendente. Limites: um proprietário, sem ACL por repo/quota total/PR/issues/UI. VPS não modificada; homologar SSH e backup antes de ativar. Próxima fase: catálogo e CI A7 candidato com origem local e cache separado, reaproveitando worker/trava. Não alterar remotos atuais.

### 2026-12-10 — CI local ao vivo A7 (candidato, sem deploy)

Base `97d87bcf9e79`. Consumidor autenticado GET /local-ci/asset-forge-2d, diretório dedicado já existente em compose.a7-ci-status.yaml (somente leitura); não usa GitHub API nem executa comandos. Aba Publicações: commits cacheados, tentativas separadas, etapas, resumo e logs filtrados por cursor; atualiza 2 s, mantém snapshot se 502, descarta dados em 401/403. Projeção v2 exige PR complementar A7 #204. Testes Node e Playwright adicionados; homologação real na VPS, montagem e publicação não realizadas. Ausência de projeção = indisponível, não aprovação; histórico anterior à v2 não é certificado. Não alterar Terminal, treino nem triggers A7.

### 2026-12-09 — Dot: recuperação sem ID no navegador

**Base:** `5be51f60a82e`, PR #213 com 132 testes Playwright aprovados. [Pages](https://github.com/Softdown-prog/Painel/actions/runs/48242849076) publicado, mas [deploy backend](https://github.com/Softdown-prog/Painel/actions/runs/48242849071) falhou: SSH transport failed; no valid executor result. Não confirma instalação nem ativação do supervisor no host. **Código criado:** ação autenticada Retomar última tarefa sempre visível, botão Localizar última tarefa no servidor usando GET /terminal/ssh/jobs/current; guarda o ID encontrado quando não há ID local e consulta outro ID sem substituir o pendente. Sem POST, sem reenviar. Dois testes isolados: navegador novo/502/recuperação e ID local 404/descoberta de outro/recarga. **CI/Pages:** pendentes. **VPS:** não alterada nesta etapa frontend; recuperar registros depende da disponibilidade do backend e retenção do supervisor persistente. Não presumir sucesso de publicação nem executar deploy com resultado incerto.

### 2026-12-09 — Recibos de tarefas SSH na VPS (Dot)

**Base:** `638f669cb4af`: CI do histórico [48237915127](https://github.com/Softdown-prog/Painel/actions/runs/48237915127) verde (130 passagens e 1 teste intermitente de Agentes, com retry aprovado). **Código criado:** recibo no JSON privado 0600 do supervisor, atualizado atomicamente junto ao estado, retido por até 1h/12 tarefas (mesmo GC do host), sem comando, fingerprint ou texto arbitrário no recibo. Saída de recibo usa lista positiva de marcadores fixos; omissão indicada. Saída original administrativa preexistente permanece transitória, privada e distinta do recibo. Supervisor indisponível sinaliza estado não confirmado; UI mantém bloqueio. API antiga continua compatível, sem fingir recibo persistente. **CI:** pendente. **Produção:** atualização do helper exige instalação explícita e revisão da ativação PANEL_TERMINAL_PERSISTENT; não reiniciar a VPS para testar. Não afirmar recibo persistente em produção antes dessa homologação.

### 2026-12-09 — Dot: histórico independente do bloqueio de execução

**Base:** `52af4bf27cfa` — [CI anterior](https://github.com/Softdown-prog/Painel/actions/runs/48236471429) e [Pages](https://github.com/Softdown-prog/Painel/actions/runs/48236471466) verdes. **Código criado:** consulta de histórico independente do acompanhamento: ID pendente permanece no início do histórico e só o GET do acompanhamento altera o estado de execução. Consulta histórica não altera storage, não cancela nem permite execução; respostas antigas ignoradas por geração, 404/410/502 diferenciados e 401 bloqueia shell. Na recarga retorna ao acompanhamento original. Teste isolado cobre 404 pendente, saída histórica, 502/410, recarga, 401 e ausência de POST. **CI/Pages:** pendentes. **VPS:** sem alterações de backend ou reinício para teste; retenção/saída histórica real não garantidas.

### 2026-12-09 — Dot: diagnóstico copiável e recuperação de sessão automática

**Base:** `0852620d5c61` — [Console CI](https://github.com/Softdown-prog/Painel/actions/runs/48232528992) verde, 128/128 Playwright, inclusive 502 na sessão e recuperação pelo mesmo ID com execução única. **Código criado:** `fb8729f53746` e ajuste de recuperação sem autenticação — nova tentativa apenas GET /api/session com backoff 15/30/60 s, aba visível, sem concorrência automática e respeitando logout. Diagnóstico copiável de horário, status, código conhecido e Ray ID válido; sem corpo, cookies, credenciais, comandos ou dados de tarefas. Dois testes browser isolados adicionais para backoff, cópia, recuperação autenticada e recuperação que exige login (sem erro antigo e sem novo poll). **CI/Pages novos:** pendentes. **VPS:** sem reinício deliberado nem alteração de backend; causa exata do 502 histórico ainda não confirmada.

### 2026-12-09 — Dot: recuperação após HTTP 502 na sessão

**Base:** `9eddb8c0d10d`. O [deploy da VPS](https://github.com/Softdown-prog/Painel/actions/runs/48230657801) confirmou API/executor saudáveis e `publicVerified:true` às 04:46 UTC; o [deploy Pages](https://github.com/Softdown-prog/Painel/actions/runs/48230657819) confirmou o frontend. O 502 posterior relatado pelo Dot não foi localizado por essas evidências históricas. A rota /session da API retorna 200 com booleanos, e chave de borda inválida retorna 404; Pages também normaliza falhas de Access, HTTP de origem, timeout e rede. Não presumir túnel. O probe público agora distingue domínio customizado, Pages e origem privada sem credencial; 401/403/redirect da última não demonstram falha do túnel. Para localizar falha persistente, use o diagnóstico somente leitura existente `server/diagnose-connection-vps.sh` no host autorizado e compare horário/Ray ID da consulta pública. Nenhuma credencial ou corpo é impresso pelo probe.

**Código criado:** `d07ddbb870df` — bloqueio de dados quando sessão não confirmada, mensagem distinta para resposta HTTP/contrato, atalho Retomar última tarefa após confirmação, consulta pelo mesmo identificador e teste Playwright com gerenciador real e processo local printf (uma execução). Não muda API, supervisor ou arquivos de produção VPS. **Probe público (04:58 UTC):** [48232414116](https://github.com/Softdown-prog/Painel/actions/runs/48232414116), domínio customizado 200/787 ms, Pages 200/717 ms, origem sem credencial 403/500 ms (esperado). Causa histórica não reproduzida. **CI:** E2E originalmente era pulado em pushes na main; agora habilitado também na main para validar commits diretos, em runner isolado sem VPS. Resultado E2E ainda pendente. **Publicação frontend:** pendente. **VPS:** não reiniciada para teste; causa exata do 502 e homologação autenticada em produção pendentes.

### 2026-12-09 — Navegação por objetivo para operadores e agentes

**Base:** `c5de91dec317` (PR #211 integrado, Console CI e workflows de publicação concluídos com sucesso). **Código criado:** `e36fd02d1b7d` e ajustes seguintes nesta branch: catálogo de atalhos autenticados, busca por objetivo e sinônimos em português, links diretos para 14 áreas existentes, orientação de próximo passo, testes unitários e Playwright desktop/mobile. Não cria permissões, comandos, API ou supervisor. **CI desta alteração:** pendente. **Frontend publicado:** não confirmado para esta alteração. **VPS:** nenhuma intervenção manual; homologação com Dot real pendente. Próximas prioridades: links de retomada por ID com autorização, diagnóstico de falhas e recibos copiáveis sem segredos, validar fluxos reais com o Dot antes de automatizar mutações.

### 2026-12-09 — Verificações do Terrania e A7 em Publicações

**Código criado:** `2063868`, sobre `d4770bb3f71a`. A seção existente no fim da **Visão geral** e na aba **Publicações** usa o cadastro e as rotas de consulta GitHub. Terrania e A7 passam a aparecer na leitura por padrão. Vínculos cadastrados continuam valendo e o despacho exige cadastro explícito.

- Terrania usa GitHub hospedado no CI principal. O `terrania-precommit` manual é executado pelo supervisor da VPS e a ponte publica um recibo estruturado em uma issue. O Painel mostra o último recibo recuperável de cada projeto, com SHA, horário e link. O estado transitório perde validade depois de quatro horas. [CI hospedado](https://github.com/Softdown-prog/Terrania/actions/runs/47869228169), [recibo manual de falha](https://github.com/Softdown-prog/Painel/issues/203#issuecomment-6856767378).
- A publicação da API HTTP e a do Go shadow são fluxos distintos. A etapa GitHub prova publicação no GHCR. A conclusão da etapa do broker comprova recebimento por digest e verificação da imagem na VPS. Uma falha dentro dessa etapa deixa o recebimento desconhecido. O resultado da implantação pertence à execução consultada. A revisão atual continua dependente da leitura do container. [API HTTP](https://github.com/Softdown-prog/Terrania/actions/runs/47820005939), [Go shadow](https://github.com/Softdown-prog/Terrania/actions/runs/41207977176).
- O timer independente do A7 consulta a `main` e testa na VPS. O Painel aceita apenas o recibo compacto do coordenador. A opção `server/compose.a7-ci-status.yaml` monta exclusivamente `/var/lib/a7-ci-panel`, em leitura, depois que a unidade revisada estiver instalada. O release do runtime tem publicação manual no GHCR. Sem recibo de recebimento, o estado da imagem na VPS fica desconhecido. [Rodada automática homologada](https://github.com/Softdown-prog/A7-forge-2D-/issues/154#issuecomment-7498020713), [PR do recibo](https://github.com/Softdown-prog/A7-forge-2D-/pull/202).

**Validação local:** 346 testes Node aprovados e um skip preexistente, 122 testes Playwright com API de fixtures, typecheck, lint, build Angular e clássico, `check:js` e validação do Compose com volume somente leitura e sem portas. A leitura do recibo e dos jobs reais também foi testada pelo GitHub. **CI do PR:** consultar a execução da branch. **Frontend e API publicados:** pendentes. **Painel real:** a API exige sessão administrativa. A homologação autenticada e o recibo da unidade instalada permanecem pendentes.

### 2026-12-05 — CH Blender: fila persistente de planejamento (main)

**Base:** `0e898dd0002e`, quatro workflows verdes (47572569720, 47572569735, 47572569682, 47572569741). **Código criado:** SQLite dedicado, deduplicação transacional de conteúdo verificado, prioridades FIFO, histórico, cancelamento terminal, limites e CLI local. **CI novo:** pendente. **Frontend publicado:** não confirmado. **VPS instalada/validada:** não. Sem worker, sem render, sem mudanças no broker ou política real. Registro permanece bloqueado; homologação e execução remota futuras. Guia [CH Blender](CH-BLENDER-ONE-SHOT.md).

### 2026-12-05 — CH Blender: contrato de fontes da fila (main)

**Base:** `a09dbcea8d8a`, CI específico 47566610462, Console CI 47566610395, Rust 47566610366 e admissão Docker 47566610365 verdes. **Código criado:** catálogo imutável para coral-crab, validação de 13 blobs e identidade SHA-256 para futura deduplicação, CI com fontes reais e fixtures. **CI novo:** quatro workflows verdes, 71 testes específicos + fontes reais. **Frontend publicado:** não confirmado. **VPS instalada/validada:** não. Nenhuma execução/receita publicada, nem alteração do broker instalado. Fila persistente e homologação real pendentes.

### 2026-12-05 — CH Blender: correção do CI após integração na main

**Integração:** `45c555ece0ba`, CI específico 63/63 [47563657738](https://github.com/Softdown-prog/Painel/actions/runs/47563657738). Console CI 47563827140 e staging 47563827114 falharam exclusivamente nos nove testes do instalador que exigiam histórico Git ausente no checkout raso. **Correção:** fixture byte-idêntica da baseline revisada, mantendo validação do hash e testes; CI específico também em main. **CI novo:** quatro workflows aprovados (47566610462, 47566610395, 47566610366, 47566610365). **Frontend publicado:** não confirmado. **VPS instalada/validada:** não. Nenhuma mudança de runtime ou política de produção.

### 2026-12-05 — CH Blender: preparação da homologação (branch em revisão)

**Base:** `4c841710c4e8`, [CI instalador 47562048366](https://github.com/Softdown-prog/Painel/actions/runs/47562048366), 52/52. **Código criado:** prova com inventário antes/depois, checagem de reinício, saúde Docker e margem pós-render, recibo compacto, instalador atualizado. **CI da homologação:** 63/63 aprovados — run 47563657738. **Frontend publicado:** não. **VPS instalada/validada:** não. Sem merge, deploy, alteração de política real ou serviços. Healthcheck Docker é evidência parcial, não teste HTTP. Próximo aceite exige instalação autorizada e probe real; fila de criaturas ainda bloqueada.

### 2026-12-05 — CH Blender: instalador local (branch em revisão)

**Base:** `4f8ffdd47b98`, [CI da ponte 47557415998](https://github.com/Softdown-prog/Painel/actions/runs/47557415998), 43/43. **Código criado:** instalador root local, comparação de blobs, backup privado, lock, instalação desabilitada, ativação separada e rollback. **CI do instalador:** 52/52 aprovados — run 47562048366. **Frontend publicado:** não. **VPS instalada/validada:** não. Nenhum SSH, serviço ou política real alterado. Guia [CH Blender](CH-BLENDER-ONE-SHOT.md). Sem merge automático.

### 2026-12-05 — CH Blender: ponte autenticada (branch em revisão)

**Base:** `5db28fcf6416`, prova isolada CI [47555764174](https://github.com/Softdown-prog/Painel/actions/runs/47555764174), 10/10. **Código criado:** operação ch_blender restrita a workflow manual main, ambiente dedicado, política desabilitada, recibo durável por run (sem tentativa), check/probe/status e propagação de falha. **CI da ponte:** 43/43 aprovados — run 47557415998. **Frontend publicado:** não. **VPS instalada/validada:** não. Sem alteração de SSH, políticas reais ou serviços. Instalação e revisão de ambiente ainda pendentes; sem merge automático.

### 2026-12-05 — CH Blender one-shot (branch em revisão)

**Código criado:** primeira prova de capacidade isolada, baseada na imagem CH 5.3.0 imutável, com admissão, lock, limites e limpeza do próprio container. Guia [CH Blender](CH-BLENDER-ONE-SHOT.md). Base `84b95c318343`. **CI:** 10/10 aprovados — run 47555764174. **Frontend publicado:** não. **VPS instalada/validada:** não. Nenhum receiver, política, deploy ou serviço modificado. Integração OIDC/status e render real dependem de homologação posterior. Sem merge automático.

### 2026-12-03 — Mostrar ou ocultar a senha do login Angular

A senha começa oculta. **Mostrar senha** alterna apenas o campo preenchido
no navegador e não envia nenhuma requisição. A senha volta a ficar oculta
ao enviar o login ou encerrar a sessão. Não há recuperação de senha nem
mudança na autenticação, no armazenamento ou nos segredos da VPS.
Frontend e VPS não publicados por esta branch.

### 2026-11-14 — Auditoria de alinhamento e correções conservadoras (branch em revisão)

**Escopo:** leitura de `api.mjs`, executor/política Docker, segredos, PostgreSQL
(`database.ts`), MCP HTTP, ponte Codex, medição de memória/histórico e workflows;
execução de toda a bateria offline. Nada foi tocado na VPS, DNS, Caddy, segredos ou
serviços; nenhum componente foi desligado ou removido.

**Bugs corrigidos (código criado):**
- `2dd1e44429ed` — corpo JSON malformado ou literal `null` em `/setup`, `/login` e
  demais rotas respondia HTTP 500 "Erro interno"; agora 400. Contador de falhas de
  login "esquece" erros isolados após 15 min; bloqueio já ativo não foi alterado.
- `5b46e84d5266` — o histórico de memória/disco descartava ~1 em 20 coletas porque
  `setInterval` pode disparar 1 ms antes de 5 min (buracos de 10 min no gráfico);
  tolerância de 5 s, leituras próximas continuam ignoradas.
- `ab8f40162a93` — `.js` versionados estavam defasados dos `.ts` (proteções de
  índice); regenerados por `npm run build:frontend`. O CI já recompila no deploy.

**Validações locais (distintas):** `typecheck`, `npm test` (344; 343 aprovados, 1 skip
preexistente), `check:js`, `build:frontend` sem diferença posterior, 201 testes Python,
fuzz geral (8/8), lint e build Angular, 120 testes E2E Angular com API simulada e
`docker compose config` das combinações.
**CI aprovado:** pendente no PR. **Frontend publicado:** não. **Backend instalado:**
não. **VPS validada:** não.

**Pendências só de aviso (não alteradas de propósito; precisam de decisão do operador):**
1. `operations/workspace_build.py` (11/11) removeu `--cpus/--memory` e o portão de
   memória dos builds de workspace; só restam `--pids-limit=128` e `--shm-size`.
   Contradiz a regra do `AGENTS.md` e permite que um build com Chromium consuma a RAM
   dos serviços de produção da mesma VPS (risco de OOM-kill). Sugestão: teto alto por
   cgroup/slice systemd com `OOMScoreAdjust` para proteger produção.
2. Seis workflows citam a branch `feat/angular-complete-migration`, que não existe
   mais no remoto. `ci.yml` e `native-runtime.yml` também incluem `main` (sem efeito
   prático). Os outros quatro (`code-mcp-vps`, `mcp-public-diagnostics`,
   `repo-mcp-index`, `rust-executor-shadow`) só disparam nela, então não rodam em
   `main`. `repo-mcp-index` (que o `AGENTS.md` diz gerar o índice) nem roda
   manualmente em `main` (condição `if`), e `repo-mcp.test.mjs` fixa essa branch.
   Mudar exige ajustar o teste e decidir sobre `mcp-public-diagnostics`, que usa
   segredo Cloudflare. Uma tentativa de trocar o gatilho foi revertida por isso.
3. Job E2E do `ci.yml` só roda em PR ou na branch antiga; push em `main` não o executa.
4. `ci.yml` não falha se o `.js` versionado divergir do `.ts` (causa da defasagem).
5. Lint Angular: 3 avisos de tipo de retorno; build: avisos NG8107 em template.
6. Pequenos: arquivo `parity.test.mjs` exige o binário Rust compilado (só no CI
   sombra); `failures` de login nunca é podado; `input()` da ponte Codex devolve 502
   para JSON malformado (aceitável, só impreciso).

### 2026-11-10 — Fuzzer geral determinístico (PR #116; branch em revisão)

**Primeira execução real:** workflow [General deterministic fuzz](https://github.com/Softdown-prog/Painel/actions/runs/42810335688),
seed 20261110, 2.000 casos por grupo: cinco grupos aprovados, três reprovaram.
Falhas: `__proto__` na inserção Angular, parâmetros duplicados aceitos em
algumas operações Docker e exceção do validador SSH para JSON `null`.

**Correções:** `Object.fromEntries` para colunas PostgreSQL especiais sem
alterar protótipos, recusa global de query string duplicada antes da autorização
Docker e rejeição de corpo SSH não objeto antes de ler chaves.
**Reexecução:** [fuzz de regressão](https://github.com/Softdown-prog/Painel/actions/runs/42810525140)
aprovado, oito de oito grupos, seed 20261110, `FUZZ_CASES=2000`.
Criados testes unitários permanentes; CI geral final deve ser conferido no PR.

**Fronteiras:** apenas testes offline com entradas aleatórias/mutadas e
stubs de PostgreSQL/Docker/SSH. Sem teste invasivo de host, sem dados reais,
sem autenticação pública, sem merge, sem deploy.
**Frontend publicado:** não. **Backend instalado:** não. **VPS validada:** não.

### 2026-11-09 — Correção de inserção de registros PostgreSQL (branch em revisão)

**Bug identificado no código:** ao adicionar registro, a interface colocava `null` em colunas com
`DEFAULT` e não apresentava chaves primárias manuais. O backend rejeitava `INSERT`
sem valores, apesar de o PostgreSQL permitir `DEFAULT VALUES`.
**Correção proposta:** metadados de valores padrão, pré-preenchimento apenas de
campos obrigatórios sem padrão (incluindo chave manual), inserção com valores
padrão quando não houver colunas explícitas e testes de regressão.
**Código em revisão:** [PR #115](https://github.com/Softdown-prog/Painel/pull/115),
SHA `fea3e68f402c`.
**CI aprovado no SHA acima:** [Console CI (unitários, typecheck e E2E Angular)](https://github.com/Softdown-prog/Painel/actions/runs/42731988473),
[PostgreSQL real](https://github.com/Softdown-prog/Painel/actions/runs/42731988868),
[SAC Angular](https://github.com/Softdown-prog/Painel/actions/runs/42731988727),
[admissão Docker](https://github.com/Softdown-prog/Painel/actions/runs/42731988436) e
[Node/Rust](https://github.com/Softdown-prog/Painel/actions/runs/42731988445).
E2E usou API simulada, não sessão de produção.
**Frontend publicado:** não. **Backend instalado:** não. **VPS real e navegador autenticado:** não validados.
Nenhum deploy ou alteração de dados solicitada.

### 2026-11-08 — Administração PostgreSQL pelo painel

**Código implementado e instalado:** navegador de tabelas/estrutura,
CRUD com chave primária e xmin, SQL isolado por proprietário não superusuário,
provisionamento por certificado com faixa HBA dedicada, backups/download com
SHA-256, restauração transacional em banco vazio e exclusão confirmada com backup.
Não instala outro painel/container nem expõe portas PostgreSQL.

**Validação local:** typecheck, build frontend, check:js e build Angular aprovados;
novos testes unitários aprovados. Testes POSIX de certificados existentes dependem
do CI Linux (permissões chmod não são representadas pelo Windows).
**Código:** [PR #110](https://github.com/Softdown-prog/Painel/pull/110), merge
`6a020da32c6112ca13d2f0dbca14ac3a5fb9df9a`.
**CI aprovado:** 327 testes Node (326 aprovados/1 skip preexistente), 119 testes
de navegador, tipagem/lint/build e testes Docker/Rust/admissão aprovados.
[CI/Angular](https://github.com/Softdown-prog/Painel/actions/runs/42520335978)
e [PostgreSQL 18 real](https://github.com/Softdown-prog/Painel/actions/runs/42520592116).
**Frontend publicado:** [Pages](https://github.com/Softdown-prog/Painel/actions/runs/42520592083)
aprovado; domínio principal entregou HTTP 200, bundle `main-LNFIDHFT.js` com os
controles novos. `/api/session` principal e pages.dev confirmaram a revisão acima.
**Backend instalado:** [deploy verificado](https://github.com/Softdown-prog/Painel/actions/runs/42520592081)
aprovado; API e executor na revisão `6a020da`, healthy. API por digest
`sha256:1ca1aed155b19e9e443cbc25a59d08cd35ce0f648baf217377ee4dcdc10309ad`.
**Produção validada:** login existente HTTP 200; sem sessão HTTP 401; Terrania
abriu suas nove tabelas via identidade isolada `terrania_owner`, sem alterações
em seus registros. Dois bancos descartáveis passaram por criação, SQL/CRUD,
conflito de versão HTTP 409, recusa de gravação somente leitura/superusuário,
acesso leitura/revogação, backup de 4.583 bytes com SHA-256 e restauração em
destino vazio. Restauração sobre destino ocupado recusada HTTP 409. Bancos,
backups e cinco identidades/certificados de teste foram removidos.
**Host:** SSL/HBA via reload, PostgreSQL sem reinício (iniciado em 31/10 00:32 UTC),
sem portas publicadas. Regras de clientes existentes preservadas; faixa do
painel exige certificado. Overlay privado `compose.postgres-admin-local.yaml`
registrado por último e preservado pelo driver nas próximas revisões. Conta
admin preservada por hash do arquivo; 12 containers alheios mantiveram seus IDs.
Softload encerrou com exit 0/sem OOM durante a janela de inatividade, com wake
healthy; a intervenção não executou start/stop nesse projeto.
**Recuperação:** backup criptografado existente do Terrania executado; somente
HBA/auto.conf, registro Compose e metadados essenciais preservados em
`/etc/vps-postgres-admin/rollback-20261108T202905Z`. A primeira validação HBA
antes de SSL foi revertida; a sequência corrigida ativa SSL antes de validar
hostssl. Uma tentativa de flags antes do overlay PostgreSQL também foi revertida;
a instalação final usa overlay por último e confirmou TLS/CN/recusa sem certificado.

**Limites deliberados:** SQL restrito a um banco/proprietário isolado, banco
de sistema protegido, backup até 64 MB e restauração somente em banco vazio.
Não importa dumps enviados pelo navegador nem revela certificados privados.
Ver [controles, limites e procedimento de reversão](POSTGRES-ADMIN.md).

### 2026-11-08 — Limpeza real do host e resultado verificável

**Causa confirmada:** monitor existente habilitado, porém `considered:0`: seu
escopo era apenas o ledger de importações (14 dias/duas revisões). Não tratava
imagens de pipelines externos nem cache. O runner LHS também incorporava pacote
compactado e binários duplicados na imagem, além do volume persistente necessário.

**Código:** coletor fixo root com travas dos deploys, proteção de todos os
containers/volumes/importações, observação persistente e exclusão sem force.
Timer independente, integração do botão existente via UUID/arquivo fixo e
resultado em bytes reais, com estados solicitado/aguardando/concluído/falha nas
duas interfaces. Ver [operação e limites](LIMPEZA-ARMAZENAMENTO-VPS.md).

**Código/CI:** PR #106 integrado, checks aprovados, incluindo Docker e navegador.
**Frontend/API:** Pages e backend publicados em `186ae44`; API/executor healthy,
login administrativo real HTTP 200 e botão HTTP 202 com UUID/fila confirmados.
**Host:** coletor/timer/path instalados, código SHA256
`554e026b0a50dd9cd8d59151c237c0092fd8fdd4e0e17c0fbd7cb0df6993e13f`.
Limpeza inicial removeu 13 imagens, zero falhas, recuperando 3.364.499.456 bytes
(18.411.741.184 → 15.047.241.728 usados), mesmos 14 containers e sete volumes.
**Correção operacional adicional:** o acionamento pelo serviço revelou
`mkdir /root/.docker: read-only file system`; o sandbox ficou preservado. Este
follow-up dá ao CLI diretório privado e acrescenta teste systemd real. Código,
CI e instalação dessa correção devem ser confirmados no recibo do próximo PR.
O runner enxuto passou no diagnóstico real; A7 PR #112 integrado.

### 2026-11-08 — Importação Codex entre volumes Docker separados

**Produção anterior desta tarefa:** PR #99 integrado em `a617b24`; CI aprovado,
Pages/API/executor publicados e Codex instalado pelo digest `f0a229758e0e…`.
Conta `Softdown-prog` autorizada uma vez; 28 repositórios próprios retornados.
Rollback da primeira tentativa de inicialização preservou o chat; a segunda
ativação passou na admissão, saúde e verificação do SHA, sem trocar outros serviços.
**Falha comprovada na validação real:** importação respondia 409; `rename` de
`/state` para `/workspace` retorna `EXDEV`, pois são mounts Docker distintos.
**Código corrigido:** arquivo compactado permanece no estado privado; extração
ocorre em staging oculto e privado no volume de trabalho, com ativação por rename
no mesmo mount, limites e baseline preservados. Teste Docker exige mounts
separados e comprova sucesso, limpeza do staging e preservação de alterações.
**Código/CI aprovados:** PR #100, merge `100147c624760d23defbd6dd4de0eb78f4b10e87`;
Console CI `42475015791` e estágio Docker `42475015960` aprovados. Teste real entre
mounts passou sem credenciais, além dos testes de sandbox e proteção de cópias.
**Frontend publicado/API instalada:** `a617b24` (PR #99), sem mudanças adicionais
necessárias nesta correção exclusiva do importador.
**Backend Codex instalado:** `100147c`, digest
`sha256:60ff73671d6811adca9e277578a340e91fc108f5310f267083016c667aa6e6f9`.
Admissão, revisão e saúde confirmadas pelo recibo privado
`/run/panel-agent-account-100147c/rollout-receipt.json`; outros IDs de containers e
hashes dos perfis de segurança preservados. Login OAuth mantido, arquivo 0600.
**Produção validada:** autorização da conta persistente, 28 repositórios retornados;
proprietário externo recusado. Abertura pela API autenticada da branch de teste
do Painel criou `gh_1433232532_d9042447` na revisão `b51ad1e`, sem sobrescrever a
cópia legada. Nova conversa finalizou com `CODEX-REPOS-OK` e a primeira linha
correta do README; árvore Git limpa após o teste. Modelo anunciado e esforço
`high` persistiram na conversa Geral de teste após a atualização. Os oito testes
E2E específicos e o gate completo Chromium passaram; inspeção visual manual
neste chat indisponível porque o controle do navegador estava desativado no Work.

### 2026-11-08 — Raciocínio no modo automático e repositórios da conta

**Diagnóstico real:** serviço `ff34103` anuncia oito modelos com esforços reais,
mas a UI bloqueava o raciocínio com modelo Automático. A API restringia consultas
e publicações ao cadastro individual (somente Painel configurado).
**Código desta branch:** níveis anunciados utilizáveis no Automático com modelo
explicitado ao aplicar; autorização administrativa única da identidade GitHub,
descoberta paginada de repositórios próprios e preparação isolada somente do
selecionado, sem transferir tokens ao modelo ou ampliar deploy/Docker. Histórico,
contas e cópias existentes preservados; PRs continuam exigindo revisão do diff.
**Validação:** implementação integrada no PR #99; CI, Pages, API e sidecar
verificados. A importação revelou `EXDEV` apenas nos mounts reais, corrigido no
PR #100 e validado em produção conforme o registro acima. Nenhuma autorização
de deploy/Docker foi ampliada; apenas repositórios próprios acessíveis à
credencial GitHub existente entram no novo escopo do Codex.

### 2026-11-08 — Seccomp normalizado pelo Docker bloqueava o rollout

**Causa comprovada no host:** Codex continuava em `f3046f6` após Pages publicar
`375cc0e`. O bootstrap restrito foi instalado preservando projetos/IDs; o preflight
recusou a política porque Docker inspect devolve `seccomp={JSON}` e o adaptador
buscava o caminho literal. RAM/CPU/UID/AppArmor corretos; não houve troca de imagem.
**Correção:** comparar a política JSON inteira com o arquivo registrado root-owned,
recusando diferenças, perfil irrestrito, duplicatas e JSON inválido. Testes Linux
e rollout precisam ser conferidos nesta revisão. Nenhum perfil foi afrouxado.

### 2026-11-07 — Concluir entrega das melhorias do Codex

**Diagnóstico real:** API/executor `e9c1dcc`, Codex `f3046f6`, todos healthy.
O bootstrap/rollout preparado não estava instalado no broker. Seu código exigia
`panel-web` e até 10 overlays/perfil canônico, enquanto a VPS possui 16 overlays
e perfil local. Substituir o driver inteiro também removeria o adaptador `shadow`
existente no host. Essas são falhas distintas, comprovadas pelo inventário e
comparação somente leitura; CI verde do estágio não significou atualização do Codex.

**Código desta etapa:** bootstrap mínimo preservando os adaptadores/política,
verificação da admissão conhecida, suporte aos overlays reais sem diminuir
isolamento, bloqueio durante turno ativo e testes de regressão. UI permite copiar
mensagens/resultados e ignora respostas atrasadas de outra conversa ao trocar de
projeto. **CI aprovado/frontend publicado/backend instalado/produção validada:**
consultar o PR e recibo do rollout desta revisão; não considerar o inventário
anterior como validação da nova imagem. Nenhuma credencial, volume ou serviço de
outro projeto deve ser alterado. Código e testes não autorizam um bootstrap root
automático pela CI; continua sendo uma etapa administrativa explícita.

### 2026-11-07 — Desacoplar aprovação humana do turno do Codex

**Causa comprovada no teste real do PR #85:** consulta retornou os 13 containers; `uptime` foi aprovado e executou com código 0, mas a saída ainda não compartilhada foi marcada `interrupted` quando o turno do modelo encerrou. `finish()` cancelava toda a fila da conversa e a decisão humana dependia de um RPC temporário. API/Codex continuaram saudáveis, zero reinícios/OOM; nenhum outro projeto foi alterado.

**Correção em branch:** recibo imediato de proposta não executada, fila independente do turno, revisão da saída e continuação posterior somente leitura/sem ferramentas operacionais; polling acompanha ações mesmo com modelo ocioso. Resultado já revisado pode ser entregue após reinício sem reexecutar o comando, com estado incerto explícito caso a confirmação da entrega se perca. Interrupção explícita direciona só o job aprovado. **Testes/CI/frontend/backend:** conferir nova revisão; a versão anterior está instalada, mas o fluxo de aprovação não é declarado concluído até repetir a validação real.

**Validação local da correção:** 28 testes específicos e três E2E Chromium aprovados; typecheck, build Angular e check:js aprovados. Respostas JSON e histórico têm limites sem truncar um objeto JSON no meio; polling interno omite payloads antigos. Uma proposta com efeito por vez. CI, imagem e testes reais continuam separados desta evidência local.

### 2026-11-07 — Conectar Codex ao GitHub e à administração da VPS

**Código em branch:** `feat/agents-operations-approval-20261107`, baseada na main `4a98d502`. Ferramentas dinâmicas do app-server 0.167.0, fila privada consultada pela API, modo Administração da VPS somente leitura no filesystem, comando exato com destino/fingerprint e aprovação única, revisão da saída antes de voltar ao modelo e publicação de snapshot Git em branch nova + PR em rascunho. Credenciais continuam só na API; nenhum novo socket, callback público, sudo ou alteração do broker. Reutiliza o gerenciador do Terminal VPS e os vínculos GitHub cadastrados.

**Testes locais:** 24 testes específicos bridge/operações/API aprovados, três E2E Chromium de aprovação/destino/saída/diff aprovados, typecheck, build Angular, build:frontend e check:js aprovados. Canal SSH existente executou `uptime` real com exit 0. **CI, frontend publicado, backend instalado e ferramentas reais do modelo:** pendentes nesta revisão; o chat anterior continua ativo. Ver `docs/AGENT-OPERATIONS.md`.

### 2026-11-07 — Instalar Codex e conectar a aba Agentes

**Produção validada:** PR #83 integrado em `47932caf67f4fba643dc4c3ace5a7430bb034aac`. **Código/CI:** oito testes bridge e onze verificações reais, sete checks verdes em `5a9e14df`; Console CI, Rust, admission Docker e Pages da main também passaram. **Frontend publicado:** Pages run `42382674154`. **Backend instalado:** API e executor `47932caf`, Codex 0.167.0 imagem `sha256:05b755d24f1a6eb07a357e6e104cdb73e6c8c18bb53082212e350a25accb6b6f` (código `5a9e14df`); todos saudáveis, overlay privado preservado na troca automática de release. **Fim a fim:** login administrativo existente, resposta real na aba Agentes, resposta sintética Geral e edição de arquivo CodexLab aprovados. Conta Google autenticada na VPS, sem copiar tokens locais; outros projetos/volumes/credenciais preservados. Agente não recebe Docker/root nem GitHub write automático.

**Entrega GitHub:** o run backend `42382674142` perdeu retorno SSH, mas a auditoria do host registra a primeira execução com `exitCode: 0`, SHA instalado, HTTPS validado e outros serviços preservados. Uma reexecução integral falhou por `SameFileError` ao copiar o mesmo overlay. Cliente ganha recuperação limitada do recibo com mesmo ID/conteúdo, sem nova ativação, sem mudar o broker ou permissões. Cinco testes específicos passaram localmente; CI/publicação dessa correção ainda precisam ser confirmadas.

**Atualização PR #83:** sete checks verdes em `1e98a528`; serviço privado instalado e autenticado, API pública ainda não ativada. Teste fim a fim identificou leitura negada no cwd Geral. Correção incremental separa a conversa geral da árvore privada e adiciona regressão `thread/start` real ao teste Linux; CI e teste de inferência da nova revisão ainda precisam ser confirmados. Nenhum outro serviço foi reiniciado.

**Validação incremental:** sete checks verdes em `d2150805`; onze verificações reais de protocolo/isolamento. O teste de inferência encontrou retomada indevida de conversa recém-criada (ainda sem rollout), corrigida com rastreamento dos threads carregados e retomada somente após reinício. Bridge privado corrigido respondeu `CODEX-CONEXAO-OK` e criou somente `CodexLab/smoke.txt` com `CODEX-ARQUIVO-OK`. A autenticação está persistida na VPS. **Frontend publicado/API pública/produção fim a fim:** ainda pendentes de ativação nesta revisão. Os outros doze containers mantiveram seus IDs.

**Código:** branch `feat/install-codex-agents-20261107`, aproveitando os quatro commits da revisão 65255cb e preservando main 7fb0720. CLI fixado em 0.167.0; identidade exclusiva 61110, rede administrativa existente, perfis nomeados reais por projeto, segredo privado e sandbox rootless. Corrigidos concorrência de turnos e tratamento de chave multibyte; conversa geral read-only. **Teste real:** nove verificações de isolamento no app-server real aprovadas, sem modelos ou credenciais reais; teste do bridge em Linux aprovado. **Login:** navegador oficial com Google concluído; fluxo beta por código falhou, sem copiar credenciais locais. **CI/Frontend/Backend público:** pendentes nesta revisão. **VPS:** imagem inicial preparada e autorização salva, perfis específicos autorizados pelo operador; ativação e conversa fim a fim ainda pendentes. Ver `docs/CODEX-AGENTS.md` e `agents/SECURITY.md`.

### 2026-11-07 — Corrigir erro de HTML na sessão e adicionar auditoria SAC

**Código proposto:** tratamento de resposta não JSON na sessão Angular; testes de regressão para HTML/Cloudflare/truncamento; probe de disponibilidade pública sem conteúdo sensível; workflow SAC PRE001–PRE005 real com checkout imutável da Data Library + compilação Angular oficial separada. **Estado:** código em PR, checks precisam ser conferidos; nenhum deploy ou teste SAC na VPS foi realizado. Ver `docs/PANEL-API-HTML-INCIDENT.md`.

### 2026-11-06 — Agentes Codex em container isolado (proposta, sem instalação)

O código da branch `feat/codex-agents-panel` inclui aba Angular `/angular/#agents`, bridge Codex app-server por stdio, rotas administrativas autenticadas e overlay Docker opcional isolado. Conversas, tarefas, cancelamento e seleção de clones de projeto aprovados. **Pendente:** PR, CI, instalação real, login Codex, isolamento verificado, frontend/backend em produção e teste de ponta a ponta. O GitHub não tem autorização de shell arbitrário na VPS; nenhuma mudança foi aplicada em serviços existentes. Consultar `docs/CODEX-AGENTS.md`.

### 2026-11-02 — Recuperação da consulta SAC pelo broker

**Diagnóstico real:** SSH administrativo funciona; `sac_worker.py`, a operação permitida e a seção SAC não estavam instalados no broker. O serviço `data-library-worker` está ativo. A consulta GitHub era rejeitada antes do handler (runs 41489253246 e 41496254355). **Código:** PR #78 continua o upgrade somente leitura da branch `feat/sac-worker-broker-readonly-upgrade-20261102`; corrige a contagem de argumentos do CLI, cujo wrapper envia dois argumentos, e acrescenta regressões para check/apply, argumentos extras e usuário sem root. **Testes:** 78 testes Python no Ubuntu, como `nobody`, aprovados. **CI do código `64f0b1973e0a0203a01446efdcd48bfdfebd09e6`:** seis checks aprovados; Console 41498460199 (273 testes Node aprovados, 1 ignorado, 0 falhas; 114 Python), E2E Angular, Rust nativo, Docker admission, fila SAC e bridge somente leitura. Typecheck, build:frontend e check:js locais aprovados. **Frontend:** não alterado/publicado nesta etapa. **Backend instalado:** somente módulos root `receiver.py` e `sac_worker.py` dessa revisão, com extensão mínima da política; driver/admission/shadow/manutenção/code_mcp preservados por hash. **Produção validada:** status 41498651912, report 41498805547 e repetição da issue #77/run 41496254355 tentativa 2 retornaram exit 0. Relatório existente do Worker: 21/21 concluídos, 0 falhas, revisão `b57624ecf4b9f6781ca66ff7750bef31dac38dde`; não equivale à validação de todos os projetos. Terminal SSH real `uptime` exit 0; IDs dos 12 containers preservados. Sem habilitar `sac_submit`, shell livre ou deploy pelo SAC. Merge do PR depende da revisão autorizada nesta sessão. Ver [evidências de instalação](SAC_ACTIONS_WORKER.md#instalação-real-do-broker--02112026).

### 2026-11-01 — Testes de entrada de deploy por projeto

Branch `feat/deploy-admission-guard`: barreira obrigatória no receptor existente, contrato root por serviço, candidatas sem redes/dados/segredos/socket Docker, testes fixos e resultado sanitizado no GitHub. Falha impede ativação; a verificação final e o rollback existentes continuam obrigatórios. Instalador preserva adaptações locais e exige checksums/travas; sem reiniciar projetos. **Código:** implementado. **Testes:** 16 novos locais e 41 Python no Ubuntu aprovados; typecheck/build/check:js aprovados. Ensaio real: Painel API/executor, Terrânia Node e Go aceitos; contrato inválido rejeitado e 12 IDs preservados (49,89 s). **CI c92c406:** Console 41270050600, Rust/Node 41270050665 e Docker real 41270050682 aprovados. **Frontend:** não alterado. **Receptor root:** instalado com contratos panel/terrania/terrania-go-shadow; zero reinícios, backup administrativo 26.304 bytes e IDs preservados. **GitHub↔VPS:** issue #67/run 41270124112, inventário exit 0. **Deploy completo no gate:** pendente de autorização específica para mesclar PR #66, exigida pela revisão automática. Containers do Painel continuam 7202ad1; não confundir com módulos root novos. Softload com receptor legado não é considerada coberta sem integração específica. Ver [contrato e instalação](DEPLOY-ADMISSION.md).

### 2026-10-31 — Node + Rust instalado; canal GitHub ↔ VPS comprovado

**Código implementado:** PR #62, main `7202ad14551947d039d13a5a0c04451c6b143223`. **CI aprovado:** seis workflows da main, incluindo Rustfmt/Clippy, Rust, Node e Docker. **Frontend publicado:** Pages nessa revisão, sem alteração visual específica. **Backend instalado:** API e executor GHCR por digest, healthy; [deploy real 41263717377](https://github.com/Softdown-prog/Painel/actions/runs/41263717377), SHA e HTTPS verificados. **Gateway instalado:** imagem local vps-panel-wake:7202ad1 (tag completa no relatório), healthy, reutilizando camadas da API; 14 overlays, limites, volumes e IDs dos demais containers preservados. Backup apenas do override (544 bytes) em /run; imagem anterior mantida.

**Produção validada:** login existente, indicadores reais, /api/runtime autenticado com engine=rust e zero fallbacks, terminal e smoke nativo na API/gateway. Teste isolado com Rust real passou HTTP, SSE, WebSocket, dois projetos e 404 para host desconhecido. **Canal do chat:** conector GitHub → issue #64 → workflow 41265987589 → VPS → comentário lido pelo conector, exit 0 e 12 containers. **Limite:** o deploy padrão atualiza API/executor; futuras revisões do gateway ainda exigem ativação separada. A rotina/testes/relatório estão no PR #63, não mesclado nesta etapa.

**Agente seguinte:** auditoria do vps-code-mcp existente confirmou protocolo e oito ferramentas de consulta/indexação, 401 sem token e shell recusado. Execução administrativa/escrita e conexão direta do ChatGPT comum ainda não implementadas. Ver [relatório real](RELATORIO-NODE-RUST-2026-10-31.md) e [escopo do agente](AGENTE-ADMINISTRATIVO-MCP.md). Nenhum modelo novo instalado.

### 2026-10-31 — Projetos GitHub migrados para Angular no mobile

Novo componente `angular/src/github-projects.component.{ts,html,css}`: a tela `/angular/#projects` agora lista os repositórios vinculados, permite cadastrar apenas nomes da conta autorizada, mostra branch/workflow e últimas execuções do GitHub. Conectar não dispara publicação; iniciar `workflow_dispatch` requer confirmação explícita de repositório, branch e workflow. A desconexão também pede confirmação e não altera containers. Token permanece exclusivamente no backend da VPS, como antes. O painel usa `/api/repositories`, `/api/repositories/:owner/:repo/runs` e a operação `deploy` já existente; sem criar endpoints privilegiados nem novos direitos.

O menu Angular passou a abrir Projetos GitHub nativamente, e o favorito antigo `/#projects` aponta para a mesma página Angular. `/?interface=classica#projects` continua como compatibilidade temporária até conclusão da migração. A navegação principal mantém quatro abas inferiores, com Projetos GitHub no menu lateral. O CI executa testes de regressão do comportamento, da proteção de token e do layout 320–480px.

### 2026-10-31 — Painel canônico Angular, manutenção prioritariamente mobile

A rota pública `/` e os favoritos antigos `/#overview`, `/#apps`, `/#containers`, `/#deploys` encaminham agora para a mesma interface Angular em `/angular/#...`. Ferramentas **ainda não migradas** (GitHub avançado, Terminal, PostgreSQL, Domínios, Revisões, Tráfego, Chaves e Configurações) permanecem acessíveis em `/?interface=classica#ferramenta`, ou por links do menu Angular — não se deve remover essas funções até terem equivalentes completos. Essa compatibilidade não é um segundo dashboard principal.

A interface Angular usa menu lateral recolhível para utilidades, barra inferior de quatro abas no celular, roteamento por fragmento para links compartilháveis, suporte ao botão voltar do navegador, área segura para gestos/recorte inferior, toque mínimo ~44px e layout adaptativo (360/480/900px). Cartões, status GitHub Actions, formulários e logs passam a se ajustar sem forçar zoom horizontal. Testes do bootstrap, acesso clássico, responsividade estática e verificação pública `scripts/verify-pages-release.mjs` acompanham o código. **Critérios de conclusão:** CI Android/mobile e Angular aprovado, Cloudflare Pages verificado no SHA correto; a API/VPS não precisa reiniciar por mudanças exclusivamente de navegação/frontend. Teste visual em dispositivo real é recomendado antes de considerar todos os aparelhos homologados.

### 2026-10-31 — Angular como entrada principal + status visual GitHub Actions/VPS

A rota raiz agora encaminha o navegador ao Angular em `/angular/` quando aberta sem hash, mantendo `/#projects`, `/#terminal` e outros links antigos para funções ainda não migradas. A tela Angular **Visão geral** inclui a central de publicações, que consulta as execuções de todos os workflows do repositório (não apenas um workflow configurado), mostra ícones e etapas GitHub → publicação → VPS, permite abrir jobs/etapas reais do Actions e atualiza automaticamente a cada **30 segundos** enquanto visível. A atualização é por *polling* (não WebSocket); uma consulta pode atrasar ou falhar. A API registra e expõe por sessão `/panel-version`, que confirma **somente o SHA do processo da API do Painel**; outras revisões precisam do container gerenciado vinculado e não são tratadas como instaladas com base no CI verde. O próprio repositório `Softdown-prog/Painel` é monitorado automaticamente sem alteração do cadastro salvo; demais repositórios continuam exigindo ligação pela UI. Provedores externos ao GitHub ainda não têm conector de eventos. Testes verificam as rotas, proteção e classificação. **Implantação na VPS depende do workflow do backend; verificar SHA real, não apenas Pages verde.**

### 2026-10-31 — P0: expansão administrativa do executor existente (somente após upgrade real)

Sem criar novo SSH/runner/usuário, `vpsops` ganha modo `maintain` com **ações estruturadas**: diagnóstico do host, consulta de containers registrados e reinício supervisionado de containers gerenciados com confirmação literal. O workflow **manual**, na `main`, exige OIDC com identidade do administrador e ambiente `vps-maintenance`; **Required reviewers precisam ser configurados no GitHub** para aprovação humana. As rotas por issues não podem executar comandos. Novo instalador `operations/upgrade-vpsops-maintenance.sh` atualiza apenas receiver, módulo de manutenção e política root-owned, preservando credenciais, SSH e os demais projetos. Documentação em [VPSOPS-MANUTENCAO-APROVADA.md](VPSOPS-MANUTENCAO-APROVADA.md). **Pendente:** CI do PR, aprovação, instalação inicial root e teste real na VPS; não afirmar sudo/shell root geral liberado.

### 2026-10-31 — Backend Painel confirmado; GHCR para Angular staging (bootstrap pendente)

Na [issue #44](https://github.com/Softdown-prog/Painel/issues/44), a consulta real da VPS confirmou API/executor em `104b3065` healthy; o Pages aprovou a mesma revisão, mas **a VPS ainda não tinha `softload-panel-web`**. O shell expirou durante `npm install` do Angular. Este PR adiciona `.github/workflows/deploy-panel-web.yml` para executar build/testes no GitHub, publicar digest GHCR e uma implantação privada de `panel-web` com OIDC, allowlist, SHA OCI, lock de staging, candidato, saúde, comparação de IDs e rollback. A integração não permite shell arbitrário. **Bloqueio operacional:** instalar uma vez o adapter root-owned e autorizar apenas `panel-web` com `operations/install-panel-web-adapter-vps.sh`; habilitar variável `PANEL_WEB_DEPLOY_ENABLED=true`, ou executar manualmente o workflow. Antes disso somente build + imagem, NÃO deploy. O domínio público continua Pages. Guia em [PANEL-WEB-GHCR-VPS.md](PANEL-WEB-GHCR-VPS.md).

### 2026-10-31 — Angular: Sites e apps (interface real, sem alteração do executor)

Nova aba Angular **Sites e apps** integrada ao componente principal da prévia `/angular/`. Consume exclusivamente a API autenticada atual: `GET/POST /apps`, `POST /apps/{slug}/start|stop|restart|resources|idle`, `GET /apps/{slug}/logs` e `DELETE /apps/{slug}` com confirmação. Exibe estado, limites configurados, tamanho de camada gravável quando informado, política de inatividade, criação desligada e links para GitHub/endereços legados. A interface respeita `enabled`, `allowedImages`, `maxApps`, listas de quotas e vínculo do container gerenciado; containers externos continuam só no inventário. Nenhum valor de CPU/RAM é chamado de consumo real. A API mantém as verificações de posse, quotas e domínio antes da remoção. Testes da política `angular/src/apps-policy.ts` cobrem slugs, opções permitidas, estados e falta de dados. **Não confundir CI, frontend publicado e revisão ativa na VPS; implantações devem ser verificadas pelo workflow de produção.**

### 2026-10-31 — Angular: Publicações com confirmação real por container (PR de continuação)

Novo componente Angular `angular/src/deployments.component.ts` na aba **Publicações** da prévia `/angular/`. Busca `GET /repositories`, `/projects`, `/publications`, execuções dos workflows e `/projects/{slug}/releases` sem operação mutável. Cada revisão separa status GitHub CI/CD do estado da VPS; **verde na VPS apenas se SHA coincidir exatamente com container em execução**. Sem vínculo, falha da API, histórico incompleto e publicação pendente não recebem confirmação verde. Atualização manual, UX mobile, erros parciais por repositório, links seguros para execuções e atalho às telas legadas. Regras extraídas em `angular/src/deployment-status.ts` com testes de regressão. CI deve confirmar typecheck, suíte Node, build Docker com Angular e smoke de API. **Não afirmar que este código está instalado na VPS até comparar SHA e testar HTTPS.** Canais de deploy e operações existentes não foram alterados.

### 2026-10-31 — P0 instalado e validado de ponta a ponta

**Código implementado:** PRs #38 e #40, main `15b227223b8ca8e15c92d32ba0bb3425c89acb6e` no snapshot. **CI aprovado:** 180 testes Node, 14 Python, tipos/build/JS e Docker real. **Frontend publicado:** Pages e Angular `/angular/`, release SHA e JS conferidos. **Backend instalado:** API/executor GHCR por digest, mesmos SHAs do workflow. **Produção validada:** [run 41174473482](https://github.com/Softdown-prog/Painel/actions/runs/41174473482), exit 0, SHA/saúde/HTTPS e serviços externos preservados. Conta e volumes preservados; PostgreSQL connected. Terrânia recebeu workflow independente nos PRs #15/#16: [run 41174722224](https://github.com/Softdown-prog/Terrania/actions/runs/41174722224) aprovado com SHA `ca2fb6f1fd3f648c20d00d9fe1fd7c9abd40ce52` e dois jogadores WSS. Softload já estava em main c462; despertar e saúde confirmados, sem reinstalação. [Relatório e inventário](VPS-DEPLOY-VALIDACAO.md) distinguem componentes globais, pendências de associação e o frontend Worker Terrânia. Integração ChatGPT → issue #39 → GitHub → VPS → comentário comprovada. Shell avançado com aprovação por execução continua separado; não está habilitado neste canal.

### 2026-10-31 — P0: primeiro teste real e correção de probe

PR #38 integrado em `95655f3614c7c267270ab09128b25a608dbb75b1`. CI: 180 testes Node e Docker aprovados; 13 testes do broker aprovados no Linux. Pages publicado e SHA/Angular/JS/API conferidos por HTTPS. A issue #39, criada pela ferramenta GitHub do ChatGPT, disparou o run `41174105744`: inventário real voltou ao GitHub, exit 0, 1,617 s. **Backend:** run `41174011471` entregou/iniciou API/executor novos, mas seu probe HTTPS recebeu 403 e o rollback restaurou e446/5fdcc saudáveis. Causa comprovada: a borda recusa User-Agent padrão Python; no mesmo IP/URL, `VPS-Operations-Healthcheck/1.0` e curl retornam 200. Ajuste identifica corretamente o probe, sem alterar Access, DNS ou políticas. Novo teste exige SHA servido e header explícito. A instalação definitiva ainda depende do novo run com resultado 0; não considerar esse rollout revertido como sucesso.

### 2026-10-31 — P0: conectar deploy real ao executor dedicado

Branch `fix/verified-project-deploys`: workflow novo `deploy-vps.yml`, imagens API/executor no GHCR por digest, OIDC GitHub + SSH forced-command em identidade exclusiva `vpsops`, política por repositório/projeto, locks, auditoria/idempotência, verificação SHA/saúde/HTTPS e rollback isolado. `vps-command.yml` oferece inventário/verify e ponte de issue somente leitura para o conector GitHub. Pages passa a compilar/publicar Angular e validar revisão pública. **Diagnóstico comprovado:** não existia etapa de instalação da API/executor no workflow Pages; backend estava e446/5fdcc e Angular não era incluído no pacote Pages. **Instalação preparatória:** broker dedicado e secrets restritos instalados, 13 testes Python aprovados no Linux da VPS, sem reiniciar qualquer container. **CI, merge, frontend e deploy real:** pendentes nesta revisão; não declarar corrigido até registrar resultado do workflow e imagem/SHA efetivos. Shell administrativo com aprovação por execução permanece separado e ainda não implementado. Ver [canal GitHub–VPS](GITHUB-VPS-OPERACOES.md).

### 2026-10-31 — Angular 22 em migração progressiva

Foi preparado `angular/` (Angular 22 + TypeScript 6 em workspace independente do TypeScript 7 do painel/API) com telas reais para login, resumo e containers somente leitura. O container `web/Dockerfile` compilou um bundle Angular servível sob `/angular/` pelo mesmo backend/proxy local que atende `/api`. `/index.html` e todas as telas legadas são mantidos, sem mudança na Cloudflare Pages e sem SSR. Servidor frontend só oferece assets .js/.css Angular autorizados e não permite expor código-fonte ou configs. CI precisa testar Angular + integração com API simulada, bem como a proteção da VPS. **A migração das outras telas e a instalação efetiva na VPS continuam pendentes; não declarar Angular em produção antes de confirmar HTTPS real.**

### 2026-10-31 — próxima etapa: staging seguro do frontend nativo na VPS

A infraestrutura proposta no PR #34 já foi integrada à main (0ec19d8b). Nesta continuação, script de instalação `web/deploy-staging-vps.sh` foi fortalecido: lock anti-deploy concorrente; checagem de posse do container existente; captura da versão/ambiente anterior; build isolado; smoke real de uma imagem candidata antes da promoção; rollback somente do `panel-web` se a promoção falhar. `web/inspect-vps.sh` faz inventário **somente leitura** de redes, Caddy, painel e saúde interna do frontend sem imprimir credenciais. CI expande testes com `web/ci-network-smoke.sh` em rede Docker isolada, com API falsa exigindo chave e teste de cookie/Origin. **Estado não deve ser confundido**: código/CI != execução na VPS != rota pública funcionando. Ainda faltam teste real na VPS, acesso HTTPS protegido, validação de Caddy/redes/domínio e corte reversível da rota; Pages continua ativo. Ver `docs/MIGRACAO-FRONTEND-VPS.md`.

### 2026-10-31 — preparar frontend no Docker da própria VPS (sem cutover)

Código em desenvolvimento na branch `feat/vps-native-panel-web-staging`: novo container isolado `panel-web` entrega frontend HTML/CSS/JS e faz proxy `/api/*` internamente para `softload-panel-api:8080` com a chave já existente, preservando sessão e bloqueando origens incompatíveis. Build Docker, testes Node e overlay Compose sem portas públicas, sem Docker socket e sem acesso a outros projetos. Script opcional de staging recebe SHA fixo e atualiza somente esse container, nunca Caddy, DNS, API, executor, Pages ou Tunnel. **Código criado não significa frontend instalado na VPS**. CI e imagem devem passar; staging deve ser executado em canal administrativo independente; migração pública exige barreira equivalente ao Access, verificação de login/Android e rollback. Só então desligar `deploy-pages.yml` e segredos de publicação. Ver `docs/MIGRACAO-FRONTEND-VPS.md`.

### 2026-10-30/31 — deploy da própria API não é automático (auditado)
Confirmado: workflows do Painel no GitHub são Console CI, deploy Cloudflare Pages (somente estáticos/Functions) e smoke Docker. Nenhum executa envio à VPS nem troca o container `softload-panel-api`. Último rollout confirmado pelo operador: imagem `vps-panel-api:e4469c7...`, healthy. Commits seguintes até `665cee...` chegaram ao Pages, mas **não é possível afirmar que chegaram ao backend sem inspeção da VPS**.

Correção: o script original `server/deploy-panel-api-postgres-vps.sh` tinha SHA e446 hardcoded e exigia exatamente 13 overlays; a primeira instalação incorporou `compose.postgres.yaml` como 14º overlay, impedindo atualizações subsequentes. Script agora aceita SHA explícito validado, preserva os 13/14 (sem duplicar PostgreSQL), verifica label da imagem, saúde do container, acesso ao banco e rollback. Novo `server/build-panel-api-release-vps.sh` obtém código de commit imutável e compila imagem rotulada **sem afetar containers**, e `server/panel-api-deploy-check-vps.sh` compara main do GitHub, imagem em execução e serviços sem alterações. Builds e rollouts ainda necessitam execução autorizada na VPS; NÃO afirmar entrega automática onde não existe integração operacional. Não usar runner de outro projeto como atalho nem habilitar Docker/sudo indevidamente.

### 2026-10-30 — estágio de preparação de certificados PostgreSQL
Fornecidos scripts de preparação de CA e certificados de servidor/admin para PostgreSQL compartilhado sem senhas; diagnóstico somente leitura; nenhum serviço ou banco da VPS modificado por código GitHub. Preparar certificados não implica TLS ativado, nem permissões de bancos de projetos. A migração HBA/SSL e provisionamento real ainda dependem de atualização coordenada com testes e rollback.

### 2026-10-30 — PostgreSQL MULTIPROJETOS SEM SENHAS (pedido explícito)
Reverter exigência de senha SCRAM inserida no PR #28. Banco compartilhado da VPS independente de apps: um banco/usuário por projeto, autenticação por **certificados cliente TLS X.509**, CA privada e chaves mantidas no servidor, nunca no frontend ou repositório. Implementar emissão, comprovação de rejeição de login sem certificado e CN divergente, criação de role PASSWORD NULL, testes. O PostgreSQL atual permanece em modo trust, então escrita deve ficar bloqueada até migração segura e deploy API. **Não descrever código mesclado ou Pages publicado como configuração aplicada ao PG da VPS.** Ver docs/BANCO-DE-DADOS.md.

### 2026-10-30: corrigir status na tabela de revisões (PR #30)
A implementação anterior criava cartões no topo, mas o pedido era atualizar os indicadores **nas linhas da tabela de revisões**, abaixo da página. A tabela agora recebe execuções GitHub ainda não importadas, mostra os dois estados independentes de CI/CD e VPS com símbolos animados e preserva a política de limpeza em coluna separada. A API não foi modificada; merge e Pages precisam confirmação. Verde na VPS exige SHA idêntico ao container em execução no Docker, sem afirmar saúde HTTPS do site. A alteração foi refeita sobre o commit Postgres `d0c5ff2` para preservar a interface de banco adicionada em outra sessão.

### PostgreSQL por projeto — gestão protegida em desenvolvimento
Criar bancos e usuários reais por projeto pelo Painel, com senha gerada automaticamente e guardada na VPS; inventário de papéis e diagnóstico de autenticação. A instalação atual segue com `trust`, portanto a criação estará **bloqueada** até migrar para SCRAM e configurar credencial administrativa privada. Não executar alterações no PostgreSQL de produção neste PR. O merge/publicação Pages NÃO faz deploy da API. Ver docs/BANCO-DE-DADOS.md.

### 2026-10-30: revisões com indicadores GitHub → VPS (PR em revisão)
Nova seção somente leitura em **Revisões e espaço**: mostra três workflows recentes por repositório conectado, indicadores animados durante a fila/build/publicação, verde de CI aprovado e verde *Ativa na VPS* apenas após `GET /projects/{slug}/releases` confirmar SHA + container running. Histórico `/publications` sinaliza progresso intermediário e falha, mas não prova ativação. Atualiza a cada 20 s durante atividade ou 90 s em repouso, somente com aba visível. O acesso HTTPS público permanece não verificado. **Não publicado nem validado na VPS**; checar CI no PR, publicação Pages após merge, e resposta da API da VPS.

### 2026-10-30: impedir terminal antigo em cache no Pages
A publicação da interface do PR #24 foi bem-sucedida, mas o erro exato "Comando muito longo." pertence apenas ao JavaScript anterior. A publicação Pages agora carimba as URLs de JS/CSS com o SHA do commit e envia _headers de revalidação para HTML/terminal. A API da VPS permanece um deploy separado; **não declarar terminal de 4 MB operacional na VPS até substituição e verificação da API**. Verificar status do deploy Pages/CI e o navegador, sem pressupor atualização do container de produção.

# Tarefas para o Codex — Painel da VPS Softload

> **Leia primeiro:** este documento registra o que falta fazer ou validar. Não marque itens como concluídos sem testes e provas no GitHub. O objetivo é transformar o painel em um gerenciador de hospedagem **rápido, amigável e seguro**, que comece em uma VPS pequena e possa crescer até vários servidores, sites e clientes.
>
> **Estado de referência:** GitHub `Softdown-prog/Painel`, branch `main`, interface Cloudflare Pages, backend Node 24/TypeScript e Docker Compose na pasta `server/`.

### Terminal VPS — correção de comandos longos (proposta)
Substituído input por textarea, removido bloqueio de 600/605 caracteres, aceitos scripts multiline de até 4 MB, incluindo API SSH com JSON maior. Os demais endpoints preservam 64 KiB de corpo, shell mantém 18s e 24 KiB de saída. Scripts grandes não entram no histórico. CI e publicação precisam de confirmação; *merge não atualiza sozinho a API da VPS*.

**Limite atual de capacidade:** são permitidas até **8 aplicações gerenciadas** por instalação. Esse teto é uma proteção temporária do protótipo, não o desenho final de hospedagem de clientes. Aumentar o limite exige controle por servidor, cotas, separação de clientes e observabilidade (tarefa C07).

### Ativação PostgreSQL — preflight e proteção das redes (nova etapa)
Correção de segurança de deploy: o overlay de PostgreSQL mantém explicitamente as redes de administração (proxy) e banco privado. O CI verifica que a API continua acessível pelo túnel e o executor continua sem rede. Foi criado o diagnóstico somente leitura `server/postgres-preflight-vps.sh`. **Ainda não foi aplicado em produção.** Próximo passo: identificar a instalação/overlays efetivos e programar atualização isolada da API, sem interromper o acesso do painel nem outros projetos. Não afirmar status conectado antes de verificar a API da VPS.

### Banco de Dados — PR de integração real somente leitura
A instância PostgreSQL 18 foi confirmada pelo operador na VPS, com container vps-postgres e teste de criação/remoção de banco. Esta branch introduz integração opt-in de status e listagem pelo overlay server/compose.postgres.yaml. Sem habilitar a flag, nenhuma conexão será feita. Código proposto no PR #22 (branch feat/postgres-live-readonly-panel); Console CI aprovado na revisão eb994e7 (run 41151858886), Docker integration smoke aprovado (run 41151858841). Frontend/API não publicados nem validados na VPS. A versão com teste extra do overlay ainda exige novo CI. Ver docs/BANCO-DE-DADOS.md. Operações de escrita e isolamento entre projetos continuam pendentes; a instância atual usa trust sem senha.

### Banco de Dados (histórico: interface preparada sem PostgreSQL)
**Código proposto em branch/PR dedicado:** seção Sistema → Banco de Dados, com abas de visão geral, projetos, acessos, tabelas/consulta, recuperação e monitoramento; indicadores indisponíveis quando não consultados, botões mutáveis desligados, status autenticado `GET /database/status`, negação explícita das demais rotas e testes. Documentação de implantação futura: [BANCO-DE-DADOS.md](BANCO-DE-DADOS.md).

**PostgreSQL instalado:** não. **pgAdmin/Adminer instalado:** não. **VPS, containers, DNS, Caddy, volumes, rede e credenciais alterados:** não. **Banco e contas reais:** nenhum cadastrado por esta mudança. **CI:** aprovado na revisão `131048dadeb12b00bd17e050122456f7e23df55d`, [Console CI](https://github.com/Softdown-prog/Painel/actions/runs/41135121146) e [Docker executor integration smoke](https://github.com/Softdown-prog/Painel/actions/runs/41135121102). **PR:** [#20](https://github.com/Softdown-prog/Painel/pull/20), preparado para revisão, sem merge. **Frontend publicado e VPS validada:** não; instalação não autorizada nesta etapa. Não chamar o módulo de operacional até o adaptador e a instalação serem autorizados e testados.

### Recuperação real da API e instalação do painel genérico

**Código implementado:** PR #18, revisão `5fdcc96a167b17ccf3c422d51ec9e522b0de66bb`,
integrado com autorização no merge `e09a22c1be1a5ec124b1b39bc1169d464926edd7`.
**CI aprovado:** 143 testes Linux e Docker real do PR; Console CI, Docker e Pages
do merge aprovados. **Frontend publicado:** confirmado no Pages pelo SHA do merge,
no domínio principal e alternativo. **Backend instalado:** API/executor versionados
pela revisão do PR, mantendo os 12 overlays; API e túnel em `vps_panel_control`,
executor sem rede, `PANEL_SOFTLOAD_LEGACY=0` e nenhuma montagem de projeto hospedado.

**Causa comprovada do incidente:** API em estado `Created`, sem execução, com o
túnel registrando ausência do nome de destino. Iniciar somente a API restaurou
HTTP 200/JSON de sessão, com a conta existente, sem trocar segredos nem DNS/Access.
Durante a instalação coordenada foram tratados a criação explícita da rede antes
de ligar o túnel e a leitura do token pelo UID/GID não root do cloudflared; o token
foi preservado, não exposto. A conta manteve seu hash e os outros projetos não foram
reiniciados. **Produção validada até aqui:** sessão pública nos dois domínios,
negativa 401 sem login, probes internos, API/executor saudáveis e túnel conectado.
Login administrativo e demais operações reais são registrados separadamente no
[relatório de recuperação](RECUPERACAO-PRODUCAO.md), com versões, reversão e limites.
Não confundir os resultados históricos abaixo com o estado final instalado.
**Verificações internas adicionais:** inventário real do executor com dez
containers e consulta `uptime` pelo módulo SSH da API aprovada (exit code 0).
Navegador real desktop e login mobile/touch sem erros JS ou overflow. A sessão
autenticada do navegador permanece pendente de confirmação; não foi simulado login.

### Painel independente dos projetos hospedados (30/10/2026, código implementado)

**Contexto confirmado:** o usuário tem apenas o terminal do próprio painel, sem console direto da provedora. Esse terminal depende da API; não pode ser usado como canal de recuperação quando ela está inacessível. O PR #17 foi integrado e o Pages publicou os novos arquivos, mas a consulta pública da sessão ainda retornou HTTP 502.

**Vínculos encontrados no código:** rede externa `softload_proxy` e arquivo `/opt/softload-infra/softload/.env` no Compose base; verificações periódicas e histórico global fixos na Softload; navegação e indicadores centrados nesse projeto. A origem do HTTP 502 ainda não foi comprovada no servidor. Não confundir esses vínculos com prova da falha em produção.

**Código [`f3387b0`](https://github.com/Softdown-prog/Painel/commit/f3387b02d15e9428ac68addf2649acee2f04517b), branch `fix/generic-vps-control-plane`, a partir de `9a5d91e`:** rede administrativa própria, nenhum arquivo de projeto obrigatório, compatibilidade Softload explícita e opcional, consultas e apresentação genéricas por projeto. A API não espera o executor ficar saudável para iniciar; login e métricas sobrevivem à sua indisponibilidade. Foram preservados volumes, credenciais, labels e dados existentes. O proxy frontal para publicação exige configuração da instalação, e a origem privada HTTPS da API pode ser configurada por binding confiável do Pages. Ver [arquitetura e implantação](PAINEL-GENERICO.md).

**Validação local:** TypeScript, build, JS/shell, sintaxe YAML e diff aprovados. Suíte completa: **143 testes, 142 aprovados, uma falha de ambiente no socket Unix (`listen EPERM`), zero ignorados**, mantendo o teste ativo no CI. A integração real em Node validou inicialização/login sem Softload e sem executor, histórico, negação de controles legados e preservação de conta/registros após reiniciar e habilitar compatibilidade. Chromium isolado: cinco cenários em desktop e os mesmos cinco em mobile/touch, zero erros JS, incluindo inventário geral, histórico por projeto, terminal somente leitura, API anterior e compatibilidade opcional após reconexão.

**CI aprovado no [PR #18](https://github.com/Softdown-prog/Painel/pull/18), revisão `eb85b89`:** [Console CI](https://github.com/Softdown-prog/Painel/actions/runs/41039782593) com **143 testes aprovados, zero falhas e zero ignorados**, incluindo socket Unix, TypeScript, build e Compose; [Docker real](https://github.com/Softdown-prog/Painel/actions/runs/41039782717) com API/executor sem Softload, rede administrativa interna e cliente separado confirmando DNS/HTTP. A validação também confirma rede independente, dados preservados e conexão do túnel à rede do painel. **Frontend desta etapa publicado:** não. **Recuperação real da VPS:** pendente; nova consulta pública ainda retornou HTTP 502 sem contrato da sessão. Não foi feita implantação nem alteração em redes, DNS ou serviços de produção. A busca de integração administrativa Cloudflare/SSH não encontrou plugin disponível nesta sessão. Não há mecanismo direto conectado para reiniciar ou reconfigurar o host. O terminal do painel não substitui esse canal quando a API está indisponível.

### Recuperação da conexão painel → API (30/10/2026, código implementado)

**Diagnóstico confirmado:** consultas anônimas a `/api/session` no domínio do painel e no endereço Pages retornaram HTTP 502, sem o contrato de sessão da API. Isso não identifica, isoladamente, se a causa na VPS está na API, rede Docker, túnel ou autorização privada. O terminal também escondia a falha atrás de “formato inesperado”, e outras telas aceitavam JSON inválido como resposta vazia.

**Código: [`4283d3e`](https://github.com/Softdown-prog/Painel/commit/4283d3e78fa3acf458934d3d889ea8b4056c6bf9), branch `fix/panel-api-connection`, baseada em `f14ec46`:** a ponte Pages normaliza falhas sem divulgar credenciais; todas as telas compartilham o transporte; **Testar conexão** recupera o acesso sem recarregar a página. O healthcheck passa a validar o contrato HTTP da API, e há um diagnóstico somente leitura para o operador. Não há repetição automática de operações administrativas após erro de transporte nem alteração de DNS, regras de acesso, serviços ou dados da VPS. Ver [diagnóstico e próximos passos](CONEXAO-API.md).

**Validação local:** TypeScript, build, sintaxe JS/shell e diff aprovados. Suíte completa: **136 testes, 135 aprovados, uma falha, zero ignorados**. A falha é a mesma da linha de base: `listen EPERM` no teste do socket Unix do executor neste ambiente; o teste permanece ativo no CI Linux. Os **30 testes novos** passaram. Chromium isolado, com a página real e a Function ligada a uma API simulada: seis cenários em desktop 1440×1000 e os mesmos seis em mobile/touch 390×844, zero erros de JavaScript, uma única escrita mesmo após falha e recuperação manual confirmada.

**CI aprovado no [PR #17](https://github.com/Softdown-prog/Painel/pull/17), revisão `0d63ca6`:** [Console CI](https://github.com/Softdown-prog/Painel/actions/runs/41031454389) com **136 testes aprovados, zero falhas e zero ignorados**, incluindo o socket Unix, TypeScript, build/sintaxe e os cinco conjuntos de overlays Compose; [Docker executor integration smoke](https://github.com/Softdown-prog/Painel/actions/runs/41031454434) com API/executor reais isolados e o novo verificador HTTP aprovados. **Frontend publicado:** sim, após integração `9a5d91e` e [deploy Pages aprovado](https://github.com/Softdown-prog/Painel/actions/runs/41032714115); HTML e JS novos responderam HTTP 200, sem a mensagem antiga do terminal. **VPS validada:** não; a consulta pública ainda retornou HTTP 502 sem contrato de sessão. O CI e a publicação da interface não substituem a recuperação da API/túnel.

### P0 · Migração multiprojetos iniciada (27/10/2026)

**Etapa 1, commit `008b046`:** o registro de projetos aceita vários serviços com posse exclusiva; cadastros antigos continuam legíveis; a interface permite ajustar os vínculos sem apagar containers. Os publicadores existentes continuam limitados a um serviço principal e recusam projetos com vários serviços. O CI Linux do PR #3 passou. A API foi instalada na VPS após backup verificável do código e do volume; a imagem `sha256:68fd9d55de65...` ficou saudável e leu o cadastro atual. Ver [diagnóstico e etapas restantes](MIGRACAO-MULTIPROJETOS.md).

**Publicação da etapa 1:** PR #3 integrado na main `e640db4`; workflow Pages `40592074991` aprovado. `https://panel.analysepro.com` e `projects-ui.js` responderam HTTP 200 com os novos controles. A API na VPS permanece saudável.

**Etapa 2, commit `d1686ab`, PR #4 integrado:** os identificadores legados de App, Agent e Caddy foram isolados em `server/legacy-softload-profile.ts`. O perfil pode ser desabilitado em instalações sem Softload V4; a VPS atual mantém o padrão habilitado. CI Linux e Pages passaram. API e executor já receberam o perfil na VPS; após atualizar o executor, seu health check e o smoke isolado de despertar passaram.

**Etapa 3, commit `720971c`, PR #5 integrado:** inventário autenticado `/hosted-projects` e cartões na Visão geral para Softload V4 e aplicações independentes. CI Linux e Pages passaram. A API foi instalada na VPS com backup local verificável do código e volume; a imagem `sha256:03b5ae8ddd46...` ficou saudável. O inventário é somente leitura e não altera deploy ou scale-to-zero. O acesso autenticado ao endpoint ainda precisa de teste de interface na VPS.

**Etapa 4, PR #6 integrado e instalado:** gateway interno de despertar para aplicações gerenciadas com domínio, sem Docker socket direto e com verificação de posse antes de iniciar. Testes focados, CI Linux e smoke isolado de sono/despertar na VPS passaram; API e gateway ficaram saudáveis. Nenhuma rota pública foi alterada porque não há domínio gerenciado cadastrado. Homologação com domínio HTTPS e SSE ainda pendente. Ver [backup, imagens e reversão](MIGRACAO-MULTIPROJETOS.md).

### Inventário de todos os containers da VPS (nova etapa, código sob validação)

**Problema:** o endpoint legado `/services` só mostrava App, Agent e Caddy, e `/apps` só listava serviços com labels do painel. Um container externo, como `terrania-origins-multiplayer-1`, não era exibido embora rodasse no mesmo Docker.

**Implementação:** nova consulta administrativa `GET /containers`, inventário mínimo filtrado pelo executor e aba **Containers da VPS**, com prévia na Visão geral. O painel mostra novos containers automaticamente, sem editar cadastros; os externos continuam **somente leitura**, sem expandir direitos de logs, restart, stop, remove, inspeção detalhada nem acesso ao Docker socket. Testes de política, proxy Unix, projeção de dados e interface cobrem o caso do Terrania.

**Estado:** implementação de código proposta para GitHub; **implantação de API e executor na VPS ainda não confirmada**. O deploy de Cloudflare Pages sozinho não basta. Após CI, validar `/containers` autenticado, o nome real do container multiplayer, containers desligados e a preservação de permissões e recursos na VPS, com rollback isolado de API e executor.

## Regra principal de experiência

O usuário quer ações simples: **Criar site**, **Conectar GitHub**, **Escolher domínio**, **Publicar**, **Ver se está funcionando**, **Reiniciar**, **Fazer backup** e **Excluir**. Nunca mostrar comandos, identificadores internos ou configurações do Caddy na tela principal. Explicar limitações em português do Brasil, sem fingir que algo está pronto.

### Situação real no código

| Área | Estado confirmado no repositório | O que falta |
| --- | --- | --- |
| Visão geral | Listagem e métricas de serviços autenticados | Saúde por aplicação, atualização em tempo real, alertas |
| Sites e apps | Criar/iniciar/parar containers permitidos, recursos, logs e parada por inatividade | Wizard de hospedagem, redes/portas, arquivos persistentes, escala além de 8 |
| Projetos GitHub | Conexão de repositório, builds, pull opt-in por digest, releases com backup | Publicar do GitHub com validação final e rollback guiado, sem passos manuais |
| Endereços | Reserva de `slug.apps.zona` na rede dedicada e arquivo Caddy gerado | Aplicação pública automática e verificada, domínios próprios de clientes, TLS |
| Executor Docker | Isolado em outro container, socket Unix, testes simulados e Docker real no CI | Implantação real autorizada, auditoria durável, política por cliente |
| Clientes e múltiplas VPS | **Não implementado** | Contas/organizações, cobrança, servidores, cotas e migração |
| Deploy da API no host | **Não implantado por esta automação** | Acesso administrativo restrito específico para o Painel, backup e rollback |
| CI | Testes de código, Compose, smoke com Docker real em runner temporário | E2E do usuário no navegador e smoke seguro na VPS |

### Ajuste do painel após retirar Sandbox/Embeddings (27/10/2026)

**Código proposto na branch `fix/core-services-after-retirement` (não equivale a deploy na VPS):** somente App e Agent ficam habilitados para iniciar/parar/reiniciar; Caddy continua apenas leitura. As antigas imagens/containers Sandbox, Embeddings e Portainer saem da lista autorizada no executor; histórico de publicações passa a consultar só os dois containers centrais. A tela Gerenciar concentra ações, bloqueia clique duplicado, permite atualizar logs e evita botão Iniciar para container inexistente. Testes de regressão de Docker e UI foram ampliados.

**Aceite:** CI TypeScript/Node/Docker e frontend aprovado; confirmar que interface Cloudflare e API/executor da VPS foram atualizados **juntos** antes de marcar publicado; validar logs/autorização e endpoints `/services`/`/deploys` com acesso autenticado. Não alterar Compose da Softload, credenciais ou imagens antigas de rollback por esta mudança. Imagens Docker recuperáveis não são consideradas descartáveis automaticamente.

### Correção de diagnóstico · Publicações da Softload V4 (26/10/2026)

**Implementado no repositório:** `server/deploy-verification.mjs` consulta apenas dados dos dois containers principais Softload pelo executor Docker, identifica a revisão real da imagem em execução e separa workflow concluído, imagem ativa, outra versão em execução e revisão não confirmada. A aba Publicações deixa de classificar como “NÃO ATIVO” apenas porque o SHA do GitHub difere de `SOFTLOAD_IMAGE_TAG`. Um `.env` isolado nunca confirma ativação. Docker API sem acesso direto pela API do Painel; o executor permanece isolado.

**Monitoramento de tráfego por deploy (2026-10-26):** o coletor de cinco minutos observa os runs do workflow de deploy e salva os contadores RX/TX da interface externa no começo e no fim de cada run. A tabela Publicações mostra a estimativa do intervalo; valores não são atribuídos quando o run terminou antes de ser observado ou se o contador reiniciar. A estimativa pode incluir tráfego simultâneo da VPS e não equivale à franquia faturada pela LocaCloud.

**Evolução no código:** o endpoint `/deploys` agora compara a imagem Docker com o SHA entregue pelo `/health` público, exibindo confirmação independente ou divergência sem atribuir sucesso fictício. Testes unitários e smoke Docker isolado foram acrescentados; o resultado público não garante o bundle React inteiro. Há cache de 25 segundos e consulta HTTPS limitada.

**Ainda pendente:** atualizar a API na VPS real e conferir imagens/SHAs atuais após backup e preflight, sem reiniciar serviços Softload; validar a comparação Docker versus `/health` público em produção; criar diagnóstico adicional de revisão por digest caso o ambiente passe a usar referências sem tags Git SHA. O frontend anterior pode estar publicado enquanto o backend ainda retorna apenas `currentSha`; nesse caso deve mostrar “ativação não confirmada”. Ver [guia de status](STATUS-DEPLOYS.md).

## P0 — Resolver antes de vender hospedagem

### C01 · Implantação controlada do backend na VPS

**Por que:** a interface Cloudflare Pages pode ter código mais novo do que a API instalada na VPS.

**Onde olhar:** `server/compose.yaml`, `server/Dockerfile`, `server/executor.Dockerfile`, `server/preflight-vps.sh`, `docs/docker-executor.md`.

**Implementar/validar:**
- Inspecionar, sem imprimir segredos, os serviços existentes, overlays Compose realmente em uso, backups, UID do volume `softload_panel_data`, redes, processos e healthchecks.
- Executar o preflight **somente leitura**. Fazer backup verificável antes de qualquer mudança.
- Configurar um mecanismo de publicação **específico do Painel**, auditado, com credenciais mínimas, um deployment por vez e rollback. **Não** ampliar permissões do `softloadrunner` do projeto Softloadv4 ou reutilizar seus comandos SSH restritos.
- Subir o executor e depois a API apenas com plano de contingência. Verificar os containers atuais e páginas autenticadas. Não reiniciar a Softload V4 sem necessidade.
- Registrar data, revisão, checagens e resultado. Se não houver privilégio autorizado, **registrar bloqueio e deixar instruções para o operador**, sem burlar o acesso.

**Aceite:** executor saudável, API funcionando pela URL do painel, serviços Softload intactos, API sem bind do Docker socket real, plano de rollback testável. Não declarar sucesso só porque o GitHub Actions passou.

### C02 · Domínio de verdade com um clique (após C01)

**Por que:** hoje o painel só reserva o endereço e gera um arquivo. **Não publica o site**.

**Onde olhar:** `server/domains.ts`, `domains-ui.ts`, `server/router/Caddyfile`, `server/compose.routing.yaml`, `docs/domain-routing.md`.

**Implementar:**
- Wizard `Aplicação → Endereço → Publicar` com resumo antes de confirmar. Suportar **domínio próprio do cliente** (`cliente.com`, `www.cliente.com`) além de subdomínio do painel, somente após prova de controle do domínio e prevenção de domínio já ocupado.
- Verificar DNS e criar/renovar HTTPS de forma segura, inclusive domínio raiz, com tratamento de falha; não presumir certificado wildcard automático.
- Adicionar gerenciamento de configuração do gateway com validação antes da troca, recarga segura e rollback, sem editar arquivos do Caddy principal sem autorização explícita.
- Exibir estados confiáveis: `Não configurado`, `Aguardando DNS`, `Certificado em andamento`, `Publicado`, `Erro — ver detalhes`; só usar **Publicado** após teste HTTPS externo com hostname correto.
- Permitir remover o domínio e despublicar sem excluir os arquivos do cliente; isolar redes e impedir roteamento para containers de outro cliente.

**Aceite:** site de teste responde corretamente por HTTPS com domínio verificado; troca de domínio e reversão são idempotentes, auditadas e têm testes. Não direcionar domínio de produção para um serviço que ainda não foi verificado.

**Implementado no código local, aguardando implantação/homologação (26/10/2026):** o endpoint de domínio passou a registrar o estado real de publicação e o botão **Publicar** só declara sucesso após teste HTTPS externo. O fluxo gera DNS A proxied somente para rota pertencente ao Painel, instala configuração Caddy limitada ao host, valida/recarrega o proxy pelo canal SSH já isolado e preserva o container/arquivos ao despublicar. Requer token Cloudflare mínimo guardado no cofre da VPS e os overlays de roteamento, chaves e SSH. Manual: [PUBLICACAO-DOMINIOS.md](PUBLICACAO-DOMINIOS.md). Ainda não foi instalado na VPS, não criou DNS e não alterou Caddy; a homologação deve começar por `c02-lab.apps.analysepro.com`.

### C03 · Publicar projeto GitHub em fluxo guiado

**Implementado no backend, opt-in (2026-10-25):** `server/publications.ts` gerencia jobs persistidos em `/data/publication-jobs.json` com verificação de importação GHCR, staging, HEALTHCHECK, promoção com SHA esperado, conferência de container ativo e backup preservado. `projects-ui.ts` passou a registrar e acompanhar o job pelo endpoint autenticado `/projects/:slug/publication`. A API retoma operações incompletas a partir do estado gravado após reinicialização. Testes `server/publications.test.mjs` e `server/publish-ui.test.mjs`. O recurso fica desligado até instalar e configurar `server/compose.publications.yaml` na VPS; `PANEL_GHCR_PULL_ENABLED=1` e `PANEL_RELEASES_ENABLED=1` também são necessários.

**Pendente para homologação/Codex:** instalar API atualizada e overlays sem interromper Softload V4, testar build+import+release em VPS de testes com imagem real, validar após reboot, e implementar lock/lease distribuído antes de habilitar múltiplas réplicas da API. Atualmente há **um worker por processo**, com apenas um job ativo e idempotência por app/run; não é seguro executar múltiplos workers no mesmo volume. A publicação começa de um **build previamente concluído**, não automatiza todo o caminho de commit até build e deployment. Consultar [guia de publicação persistente](PUBLICACAO-EM-SEGUNDO-PLANO.md) antes de ativar na produção.

**Por que:** conectar repositório, gerar imagem, importar e promover ainda exige várias etapas manuais.

**Onde olhar:** `github-ui.ts`, `projects-ui.ts`, `server/github.ts`, `server/projects.ts`, `server/image-import.ts`, `server/releases.ts`, `templates/panel-app-build.yml`.

**Implementar:**
- Fluxo `Conectar GitHub → Selecionar repositório → Escolher RAM/CPU → Publicar`; mostrar etapa atual e necessidade de autenticação, sem exibir token.
- Revalidar permissão do repo, branch/workflow, origem/proveniência da imagem, digest, limites, healthcheck e aprovação humana antes da troca.
- Logs amigáveis e URL de cada tentativa; backup automático da versão anterior e botão **Voltar à versão anterior**, com auditoria e diagnóstico.
- Não presumir que todos os repositórios são Node.js, nem executar scripts fornecidos por clientes com o mesmo privilégio do painel.
- Preservar volumes e configurações conforme política explícita; impedir promoções simultâneas ou cruzadas.

**Aceite:** um site de demonstração pode ser publicado e atualizado do GitHub seguindo ações claras, com falha simulada e rollback verificado.

### C04 · Segurança para sites de clientes (bloqueador multiusuário)

**Por que:** um único operador e um socket Docker com poder de administrador **não** são suficientes para terceiros não confiáveis.

**Implementar:**
- Organizações/clientes, papéis (dono, operador, visualizador), autenticação reforçada, isolamento por projeto, quotas e trilha de auditoria com identidade e request ID.
- Separar completamente o plano de controle do código executado pelos clientes; negar acesso de cliente ao socket, rede interna, segredos da Softload e metadados do host.
- Políticas de imagens confiáveis, recursos, volumes, rede de saída, limites de número de containers; prevenção de abuso, rate limit e logs sem senhas.
- Simular ataques de container cruzado e recursos indevidos em testes automatizados.

**Aceite:** um cliente não consegue listar, reiniciar, acessar logs, segredos ou domínios de outro cliente. Revisão de segurança antes de exposição pública.

### C14 · Histórico de revisões e espaço da VPS

**Implementado no código:** aba **Revisões e espaço**, API `/maintenance/revisions`, opção de limpar somente imagens GHCR antigas e autorizadas, histórico de operações, botão para ligar/pausar a limpeza automática a cada 6 horas e comandos `revisoes` no Terminal VPS. Política inicial: manter 2 revisões por aplicação e tudo que foi importado há menos de 14 dias, preservar imagem em uso, candidata, backup e imagens compartilhadas. O executor confere todos os containers do host antes de permitir uma remoção individual sem `force`.

**Estado:** rotina instalada e ativada na VPS em 2026-10-26. O painel exibe se o Compose habilitou o recurso, o intervalo efetivo de seis horas e permite pausar/retomar a programação persistida sem expor o arquivo `.env`. A ativação inicial usa `PANEL_REVISIONS_CLEANUP_ENABLED=1` e `PANEL_REVISIONS_AUTOMATIC=1` no Compose.

**Melhoria adicional entregue:** o painel agora também consulta em modo somente leitura o inventário de imagens de toda a VPS, incluindo versões de containers da Softload V4, e destaca repositórios com múltiplas imagens locais. Não remove imagens desse inventário geral.

**Próximas melhorias:** consumo real de armazenamento com camadas compartilhadas, retenção de imagens da infraestrutura Softload V4, cache de build, alertas de disco, cron durável fora do processo web, comportamento consistente com jobs de importação/release e locks distribuídos entre réplicas da API. Testar limpeza com Docker real e cargas concorrentes **sem usar produção**.

**Aceite:** inventário e histórico mostram imagens preservadas e candidatas à limpeza; agendamento apaga apenas revisões antigas elegíveis após validação Docker, sem comprometer a versão atual ou rollback; porcentagem de espaço recuperado tem rótulo de estimativa; limpeza nunca executa prune global e não afeta sites de clientes.

## P1 — Hospedar clientes com praticidade

### C05 · Tela única “Meus sites”

**Parcialmente implementado no frontend (2026-10-25):** link **Painel completo** em cada aplicação e página `#site?slug=<nome>` com estado do container, limites, disco gravado, imagem, GitHub, endereço reservado, versão, backup, iniciar/parar/reiniciar, edição de RAM/CPU/ociosidade e registros Docker. Reutiliza APIs já existentes em vez de criar comandos SSH arbitrários. Testes `server/site-detail-ui.test.mjs` confirmam informações e validações básicas. O endereço é mostrado como reservado; não afirma publicação HTTPS.
**Ainda pendente:** CPU/RAM de uso real por aplicação em histórico, métricas de rede e armazenamento persistente, filtro/pesquisa para muitos sites, visualização automática de saúde HTTP externo e validação na VPS.

Mostrar nome, endereço, status **confirmado**, consumo, GitHub conectado, último deploy e ações `Abrir site`, `Atualizar`, `Reiniciar`, `Ver registros`, `Backup`. Ajustar `index.html`, `apps-ui.ts` e backend necessário. Fazer pesquisa e filtros para dezenas/centenas de sites; **não** carregar todos os logs de uma vez. Aceite: administrar um site frequente sem passar por várias telas.

### C06 · Arquivos, variáveis e bancos de dados
**Primeira parte implementada no código (26/10/2026):** nova aba **Chaves e acessos** (`#secrets`), API autenticada em `server/secrets.ts` e overlay opcional `server/compose.secrets.yaml`. O administrador pode cadastrar, substituir e excluir valores de credenciais guardados como arquivos de permissão 0600 na pasta privada da VPS, com revalidação de senha, listagem sem expor valores e logs somente de ação/nome. Há teste de armazenamento, proteção de pasta, traversal/symlink e autenticação. O módulo fica **desligado por padrão** e **ainda requer instalação e teste real na VPS**.

**Falta para ficar realmente prático:** selecionar um serviço ou uma aplicação e **conectar** a chave cadastrada à configuração desse serviço por mount somente leitura, recarregar apenas o serviço indicado e verificar funcionamento, com opção de rollback. Os arquivos criados no repositório não fazem esse vínculo automaticamente. Não alterar a conexão SSH/root que o Codex configurou sem conferir o estado atual. Consulte `docs/CHAVES-NA-VPS.md`.

**Restante de C06:** volumes persistentes com backup e restauração, quotas por aplicação, variáveis de ambiente, arquivos de configuração específicos, um cofre criptografado ou KMS para multiusuário, bancos de dados por projeto e rotinas de rotação. **Nunca** armazenar chaves em HTML/localStorage, commits, logs ou imagens Docker. Aceite: administrar configurações e reiniciar/atualizar um site sem perder dados ou expor credenciais de outro cliente.

### C07 · Escalar para mais clientes e mais VPS
Remover a suposição fixa de 8 apps por meio de capacidade configurável com teto por host; não retirar limites de segurança indiscriminadamente. Criar inventário de servidores, CPU/RAM/disco disponíveis, tags, agendamento de aplicação, migração segura, grupos/ambientes (dev/homologação/produção) e estratégia de distribuição, sem misturar serviços internos da Softload com hospedagem de clientes. Começar com uma VPS pequena, permitir outra VPS sem reescrever todo o painel. Aceite: acrescentar um segundo servidor em homologação e administrar duas aplicações em hosts diferentes sem exposição de credenciais.

### C08 · Backup, recuperação e histórico
Backups automáticos e testados (restauração periódica), snapshots apenas quando compatíveis, histórico de operações, jobs duráveis com estados e repetição segura de deploys interrompidos. Aceite: recuperação demonstrada após falha de um deploy e de uma aplicação persistente.

### C09 · Monitoramento e orçamento da VPS
**Implementado no código, aguardando validação na VPS (26/10/2026):** a aba **Tráfego de Rede** lê somente os contadores da interface externa configurada (padrão `eth0`) por bind mount de `/proc/net/dev` em modo leitura. A API grava deltas a cada cinco minutos no volume privado do Painel, exclui loopback, Docker, bridges e veths, separa RX/TX, trata reinício de contador sem inventar bytes e mantém até 370 dias. A referência inicial é 1 TB por ciclo, configurável com dia de renovação e alertas de 70%, 85% e 95%. Não substitui a medição faturada da LocaCloud; não havia histórico `vnstat` na VPS antes desta coleta.
Painel simples de consumo por aplicação (memória, CPU, armazenamento, tráfego), alertas de disco/RAM e de indisponibilidade, limites de custo por cliente e estimativas sem inventar cobrança exata. Métricas amostradas sem sobrecarregar VPS pequena. Aceite: alerta antecipado antes de esgotar disco/memória e visão agregada por host.

### C15 · Painel de controle do host (facilitar administração da VPS)

O Terminal SSH/root oferece operações manuais na VPS, mas a experiência principal deve oferecer botões e telas que **não exijam saber comandos Linux**. O Painel não deve executar comandos genéricos vindos de formulários de clientes.

**Prioridades que ainda faltam no frontend/backend:**
1. **Serviços do Linux (systemd):** listar estados, iniciar/reiniciar/parar somente serviços autorizados, ver falhas e logs.
2. **Arquivos e configuração:** navegador de arquivos dentro de pastas administrativas aprovadas (sem traversal), editor com prévia de diff, backup antes de salvar e restauração; nunca expor chaves por leitura genérica.
3. **Tarefas e agendamentos:** listar, criar e pausar tarefas agendadas aprovadas; acompanhar execução e erros.
4. **Armazenamento:** visão separada de partições, volumes Docker, diretórios grandes e espaço em disco com alerta prévio; volumes de sites com backup e restauração antes da exclusão.
5. **Rede e portas:** estado de portas publicadas, proxy reverso, TLS, DNS e regras de firewall com validações, sem liberar porta publicamente por engano.
6. **Saúde e manutenção:** atualizações de segurança do host, uso de CPU/RAM/disco/tráfego, histórico de incidentes, reinício controlado da VPS e recuperação após reboot.
7. **Bancos de dados:** criar usuário/banco por aplicação, limitar armazenamento, programar backup e restaurar, sem expor senhas em telas de histórico.
8. **Várias VPS:** inventário de hosts, operações por servidor e permissões isoladas, como C07.

**Critério de aceite:** cada operação tem estado real confirmado pela VPS, confirmação antes de ações destrutivas, histórico sem credenciais e comportamento testado numa VPS de homologação. Evitar falsa sensação de recurso pronto apenas por adicionar um botão.

## P2 — Operação de hospedagem

### C10 · Clientes, planos e cobrança
Cadastro, convite, isolamento por cliente, planos com limites e cobranças, suspensão reversível com avisos, política de retenção e backups antes de exclusão. Não permitir que atraso de pagamento exclua dados sem política clara.

### C11 · Templates e hospedagem simples
Modelos aprovados para sites estáticos, Node, Python e outros stacks com controles por tecnologia; deploy em 1–3 ações sem precisar conhecer Docker. Confirmar runtime detectado, build e configuração antes de publicar. Não aceitar Dockerfile arbitrário com privilégio elevado na VPS.

### C12 · Testes de usabilidade mobile e acessibilidade
Ensaiar os fluxos `Criar → GitHub → Endereço → Publicar` em Android e desktop, botões legíveis, mensagens de erro recuperáveis, labels acessíveis, tela vazia com próximo passo e skeletons. Testes E2E completos com Playwright somente em ambiente isolado (não alterar sites dos clientes).

## Como o Codex deve trabalhar

1. Ler `AGENTS.md`, este arquivo, `docs/GUIA-RAPIDO.md` e o estado atual da `main`. Verificar se alguma tarefa já foi resolvida por commits mais recentes.
2. Escolher a primeira tarefa P0 ainda não concluída e registrar escopo, riscos, dependências e testes antes de alterar.
3. Fazer implementação incremental, preferindo TypeScript no código novo, sem copiar as aplicações existentes para dentro do painel. Sincronizar JS compilado de frontend com os fontes `.ts`.
4. Executar `npm run typecheck`, `npm test`, `npm run check:js`, `npm run build:frontend` e os testes Docker/Compose relevantes.
5. **Nunca** publicar alterações administrativas na VPS sem caminho autorizado, backup e plano de rollback; não imprimir segredos e não contornar restrições do runner.
6. Atualizar este documento indicando **implementado no código**, **testado em CI**, **publicado no frontend** e **validado na VPS** como situações distintas. Incluir SHA, link do CI, prova e o que ficou pendente.
7. Informar o resultado em termos simples: `o que mudou`, `como usar`, `o que ainda falta`.

## Melhorias de linguagem obrigatórias

- Prefira `Criar aplicação` a `Docker create`; `Endereço` a `rota`; `Publicar` a `promover candidata`; `Ver registros` a `tail logs`.
- Se for inevitável mostrar `porta`, explicar que é o número de acesso **interno do programa**.
- Deixe `configuração Caddy`, `digest`, `GHCR` e `network` em área avançada.
- Nunca escrever `Publicado` ou `Tudo certo` se só houve cadastro de rota, build, pull de imagem ou sucesso em CI.
- Não criar “botão mágico” que executa ações destrutivas sem explicar efeitos e obter confirmação.

## Termos e arquivos de apoio

Guia de uso: [GUIA-RAPIDO.md](GUIA-RAPIDO.md). Domínios técnicos: [domain-routing.md](domain-routing.md). Segurança e instalação: [docker-executor.md](docker-executor.md). Importação GitHub: [ghcr-import-and-recovery.md](ghcr-import-and-recovery.md).

### C13 · Terminal Linux completo no painel (sem Codex)

**Problema resolvido em parte:** a aba `Terminal VPS` agora permite executar comandos de administração por meio de endpoints já existentes (`status`, `servicos`, `apps`, `logs`, `iniciar`, `reiniciar`, `dominio criar`, etc.). Isso elimina o Codex da rotina dessas operações.

**Implantado e validado na VPS em 25/10/2026:** execução real de um comando Linux por SSH com `linux <comando>`, desbloqueio de 10 minutos por senha administrativa, timeout, auditoria resumida e overlay `server/compose.ssh-terminal.yaml`. A API usa uma chave dedicada com permissões 0600 e verificação de host, conectando-se internamente à própria VPS como `root`; comandos administrativos e `sudo` funcionam. Foram validados pelo domínio público `linux whoami` e `linux sudo -n whoami`, ambos com saída `root`. O executor separado está saudável e a API não monta o socket Docker do host. **Não depende do Codex em cada comando.**

**Alteração publicada (28/10/2026, PR #13, merge `1902764`):** o terminal usa somente a sessão administrativa já autenticada do Painel, sem senha por comando e sem o desbloqueio adicional de dez minutos. A sessão geral de 12 horas, o limite por comando de 18 segundos/24 KB, a chave SSH privada no servidor e a auditoria resumida permanecem. Cada resposta tem botão **Copiar saída**. Dez testes focados, TypeScript, compilação do frontend, CI Linux `40777926766`, smoke Docker `40777926634` e Pages `40777926677` passaram. A API da VPS usa a imagem `sha256:983f031025f733ba85c52265f56b3df9153480f1a96ca3f5ea817114a0d5dfb5` e ficou saudável; backup verificável em `/opt/softload-infra/backups/panel-terminal-20261028T221500Z`. HTML e JS públicos responderam HTTP 200 e a execução sem sessão respondeu 401. Um comando autenticado real ainda precisa de conferência na interface pelo administrador; o navegador local do Codex estava desabilitado nesta sessão.

**Onde olhar:** `terminal-ui.ts`, `terminal-ui.js`, `docs/TERMINAL-VPS.md`, `server/api.mjs`, `server/executor.mjs`, `functions/api/[[path]].ts`.

**Próximo complemento:** evoluir a execução SSH de comando único para uma sessão PTY/WebSocket com entrada/saída ao vivo, controle de sessões e auditoria durável. O serviço precisa funcionar sem chamadas ao Codex/GitHub durante o uso. Não abrir SSH público adicional nem disponibilizar esse modo a contas de clientes.

**Aceite parcial validado:** administrador entra no painel, executa um comando Linux real na própria VPS, recebe a saída e repete sem Codex. A sessão PTY/WebSocket ainda não existe; o acesso atual é um comando por vez, com limite de tempo e tamanho de saída.


### Monitoramento compreensível da VPS · proposta em revisão (27/10/2026)

**Implementado no código da branch de revisão, ainda não publicado nem validado na VPS:** tela de saúde com hora da coleta, atualização manual e alertas claros para serviços parados, disco >= 85%, RAM >= 85% (somente com MemAvailable) e carga média por núcleo >= 1. Os indicadores começam em "sem dados"; resposta antiga ou falha é sinalizada como "dados anteriores". A antiga carga de CPU apresentada como percentual foi substituída pela média de 1 minuto dividida pelo total de núcleos, identificada como métrica de carga, não de uso instantâneo. O backend tenta MemAvailable do Linux para descontar cache recuperável e sinaliza fallback para a API antiga. A tela não declara site público nem deployment concluído.

**Validação de código:** commit de implementação `a2c096a`, Console CI [execução 40616802327](https://github.com/Softdown-prog/Painel/actions/runs/40616802327) **aprovada** em 27/10/2026 (Node/TypeScript, testes, verificação de JS, build de frontend e validações Compose). **Frontend publicado:** não. **API/executor atualizados e VPS validada:** não. Ainda faltam visual mobile, navegador autenticado e homologação das leituras com os serviços reais. Sem alterações de Docker/Caddy/Cloudflare, comandos de VPS ou deploy de produção por esta etapa.


### C09 · Evolução dos recursos nas últimas 24h (branch de revisão, 28/10/2026)

**Implementado no código, sem publicação na VPS:** o módulo de histórico coleta a cada 5 minutos somente RAM ocupada (por MemAvailable) e percentual de espaço do sistema de arquivos usado pelo volume do Painel, gravando no volume privado /data um JSON limitado a 288 pontos e 24h com gravação atômica e permissões 0600. Quando o arquivo está inválido, o painel mostra indisponível e não o apaga. O endpoint autenticado /overview entrega o histórico sem novos comandos administrativos. O frontend mostra dois gráficos adaptáveis ao celular, com lacunas em interrupções, horários e ausência honesta de dados. O histórico começa após instalar a nova API e depende de ela permanecer em execução; **não cria medições retroativas nem identifica qual aplicação consumiu disco ou RAM**.

**Código proposto:** PR #12, commit `d7e6e56` (correção de deduplicação), testes unitários de retenção, erros, limites e Docker smoke. **CI de código aprovado:** [Console CI #40664693398](https://github.com/Softdown-prog/Painel/actions/runs/40664693398) (TypeScript, testes, JS e build). **Docker real isolado aprovado:** [smoke #40664693362](https://github.com/Softdown-prog/Painel/actions/runs/40664693362). **Frontend publicado:** não. **API instalada / VPS real validada:** não. Antes de instalar a API na VPS, executar preflight e backup verificável de /data; conferir que o novo arquivo aparece no volume, sem leitura de segredos ou alterações em Caddy/DNS/containers da Softload. Confirmar frontend e API separadamente; até a instalação da API, a tela informa “Histórico não confirmado”.

### Migração Angular — visão geral (31/10/2026; branch de desenvolvimento)
**Implementado no código:** consultas independentes de métricas/inventário, validação estrita e indicação de dados antigos ou ausentes, descartando consultas após logout. Teste `server/angular-overview.test.mjs` adicionado. **CI:** pendente de conferência. **Frontend publicado e VPS validada:** não. Ainda faltam validação autenticada real e resoluções 320/360/390/768px; sem liberação para produção.

### Angular / TypeScript — novas regras estritas (31/10/2026)

**Somente branch `feat/angular-complete-migration`.** Configurados `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noPropertyAccessFromIndexSignature` para TypeScript raiz e Angular; ESLint recomendado e regras de código sem `any` explícito, sem variáveis não utilizadas, alertas para funções sem anotação de retorno e `console`. CI de desenvolvimento passa a verificar `npm run lint`. A aprovação final do CI deve ser verificada. **Frontend publicado / VPS validada:** não. Antes de liberar produção, corrigir todos os diagnósticos da compilação e do ESLint sem suprimir regras.

**Ajuste de dependências (mesma data):** o ESLint com `typescript-eslint` reside em `angular/package.json` para respeitar a versão suportada de TypeScript 6.0. O backend permanece em TS 7 e é verificado por `npm run typecheck` com as regras estritas. `npm run lint` verifica `angular/src/**/*.ts`; cobertura ESLint dos arquivos de backend/legado fica pendente até compatibilidade oficial. Proibido instalar com `--force` / `--legacy-peer-deps`.

### Angular — alertas de capacidade na visão geral (branch, 31/10/2026)
**Implementado em código:** cartão RAM com fonte da medição, alertas preventivos para disco/RAM/carga com dados confirmados e atualização automática conservadora (60s, somente tela visível e admin autenticado). Dados antigos nunca geram confirmação de saúde. Adicionados testes em `server/angular-overview.test.mjs`. **CI:** conferir SHA final após commit. **VPS/produção:** não publicados. Pendente ensaio autenticado no Android e confiabilidade dos medidores reais.

### Angular — inventário de containers pesquisável (branch 31/10/2026)
**Código:** filtros locais por projeto, estado e busca por nome/imagem; indicadores de total e subtotal, limites de lista truncada e estado sem dados mantidos. **Segurança:** o GET /containers continua somente leitura, sem Docker socket no frontend nem operações novas. **Testes:** filtros unitários no arquivo `server/angular-overview.test.mjs`; validar CI no SHA final. **Publicado / VPS:** não; revisar mobile 320/360/390/768px com sessão real antes de qualquer merge.

### Angular — validade da sessão e confirmação do logout (branch, 31/10/2026)
**Implementado:** revalidação periódica do `/session` mesmo fora da visão geral, checagem ao retornar à aba/navegar, bloqueio do UI quando sessão não é confirmada, distinção de 401 de autenticação e 403 de autorização, segurança contra resultado atrasado e repetição explícita do logout quando a VPS não confirmou. A senha de login é limpa mesmo se a tentativa falhar. **Testes:** `server/angular-overview.test.mjs`. **Pendente:** verificação de fluxos reais e celular, CI do commit final. **Sem publicação ou merge.**

### Angular — correção da concorrência de logout (branch, 31/10/2026)
**Implementado no código:** impedir que login/setup ou revalidação ocorram enquanto `POST /logout` está pendente ou sem confirmação do servidor. A interface exibe nova tentativa em vez de formulário de entrada. `maySubmitAdminLogin` testado em `server/angular-overview.test.mjs`. **CI:** conferir no SHA final. **VPS/produção:** intactas. Pendente teste real com perda de rede e cookies.

### Angular — confirmação imutável de comandos SSH (branch, 31/10/2026)
**Código:** terminal só executa quando o comando corresponde ao texto exato aprovado, inclusive scripts com quebras de linha; mudança/cancelamento/destruição descarta a confirmação, com validação imediata antes do envio. **Testes:** `server/angular-long-migration.test.mjs` validando guardas e template. **Segurança:** sem novos endpoints, acesso SSH ou mudança na VPS. **CI:** conferir SHA final. **Pendente:** teste de navegador autenticado e mobile.

### Angular — confirmações de chaves e segredos (branch, 31/10/2026)
**Código:** qualquer alteração de metadados/segredo ou atualização de inventário invalida aprovação anterior; ação exige correspondência de nome e presença/ausência esperada da chave. Sem cópia do valor secreto para confirmar. Limpeza na desmontagem e bloqueio de edição durante envio. **Testes:** `server/angular-secrets-settings.test.mjs`. **CI:** validar SHA final. **VPS/produção:** sem alterações; homologação em navegador autenticado e mobile pendente.

### Infraestrutura: catálogo de clusters e MCP no Angular (branch, 31/10/2026)
Cadastro multiprojetos persistente em `PANEL_DATA_DIR/infrastructure-plans.json`, endpoints autenticados `/infrastructure`, validação de propriedade, criação/edição/exclusão com confirmação, concorrência serializada e limites. UI Angular `#infrastructure` distingue claramente plano registrado de serviço provisionado. Sem shell, Docker API, redes, portas, tokens ou deploy. Testes: `server/infrastructure.test.mjs`, `server/angular-infrastructure.test.mjs`. **Próximas fases:** executor/segurança MCP, scheduler/health de clusters, ciclo de vida, auditoria e testes em navegador autenticado.

### MCP próprio de navegação do repositório (31/10/2026 — branch Angular)
**Implementado em código:** MCP stdio em `tools/repo-mcp/` com índice de caminhos, símbolos, imports e SHA-256; busca, leitura de trechos, dependências e substituição controlada opcional. Workflow `repo-mcp-index.yml` roda no Actions sobre push da branch e publica artefato `painel-code-index` **sem token de escrita, PR ou deploy**. `.repo-mcp/` ignorado no Git. Documentação/cliente: `tools/repo-mcp/README.md`. **CI:** verificar commit final. Não é serviço persistente nem ficou conectado automaticamente ao ChatGPT; requer cliente MCP no checkout. Servidor MCP do Painel (infraestrutura VPS) é outro módulo e não foi alterado.

### Code MCP na VPS, separado do Painel — entrega incremental (31/10/2026)
- Implementados na branch `feat/angular-complete-migration`: servidor MCP HTTP read-only autenticado e arquitetura de registro multiprojetos (até 50 entradas; inicialmente apenas código do Painel empacotado), imagem Docker com fontes de `git archive` e HTTP restrito a loopback da VPS.
- Broker `vpsops`: nova operação exclusiva `code_mcp` para `status/install` com OIDC da main + workflow manual + ambiente `vps-maintenance`, digest imutável GHCR, limites de recursos, labels de propriedade, logs/auditoria existentes e sem comandos arbitrários. Instalação de serviço existente, troca/rollback e exclusão **não implementados** nesta fase.
- É **obrigatório** bootstrap administrativo independente do código root-owned já instalado; o Actions atual não consegue atualizar suas próprias permissões. Apenas após isso, com aprovação e merge autorizado, o workflow pode executar `install`. O CI da branch só prova código/testes. **MCP não foi instalado na VPS nem exposto externamente.**
- Pendências: aprovação humana do ambiente no GitHub, publicação de imagem e execução real, sincronização confiável e autorizada de cada novo repositório, ACL individual por repo/cliente, endpoint HTTPS autenticado (sem expor token ao browser), rotação de token, política de troca/rollback e conexão do cliente MCP.

- [ ] MCP HTTPS remoto: rede privada `vps_code_mcp_edge` com modo prévia/aplicar/reverter por `tools/repo-mcp/edge-network.mjs` e testes no Actions **(código na branch, VPS ainda não modificada)**. Aplicação via Shell root explícita, Cloudflare hostname/tunnel route, smoke HTTP externo e OAuth 2.1 para clientes que exigirem. Não assumir que Bearer estático é suficiente para ChatGPT. Não expor serviços em produção sem autorização.

- [ ] Rust executor: protótipo shadow `server/rust-executor` somente decisões de leitura sem Docker socket (não implantado). Garantir paridade ampla com Node, testes de escalonamento e identidade real, memória/CPU/latência comparativas, depois preparar migração com rollback aprovado.

### Registro histórico — implementação Rust antes da implantação

Este trecho descreve o estágio anterior ao registro de instalação acima e foi mantido apenas para rastreabilidade da branch de origem.

### 2026-10-31 — Camada Rust compativel com Node (em revisao)

Branch `feat/rust-runtime-resource-routing`, base `467bcad`: API Node preservada,
binario Rust sem crates externos/unsafe para RAM e selecao de rotas cadastradas,
transporte stdin limitado, equivalencia verificada, fallback Node e circuito de
falhas. `/runtime` exige sessao administrativa; limites reais continuam no Docker.
Dockerfiles da API e app-wake compilam/testam Rust sem levar compilador para VPS.
**Codigo implementado:** PR #62, `b431160`. **CI aprovado:** Console CI
[41262771858](https://github.com/Softdown-prog/Painel/actions/runs/41262771858),
Rust real/Clippy/fmt e gateway Docker
[41262771759](https://github.com/Softdown-prog/Painel/actions/runs/41262771759),
API/executor Docker [41262771752](https://github.com/Softdown-prog/Painel/actions/runs/41262771752).
Cinco testes Rust e contratos reais Node/Rust aprovados, assim como os testes
Linux do painel e 25 testes Python. **Frontend publicado:** nao houve alteracao visual. **Backend instalado:** nao. **Roteador
nativo instalado:** nao; o deploy padrao nao atualiza app-wake. **Producao
validada:** somente inventario inicial read-only no run `41261846891`; API e
executor existentes `467bcad` saudaveis. Ver [Node e Rust](NODE-RUST-RUNTIME.md).

### 2026-11-01 — Microtarefa: copiar saída do terminal Angular (PR #71)
- **Código integrado à main:** commit `7771b7ce88df05be034f81f7b6bc3d487af5102b`. Botão `Copiar saída` depois de `<pre>` para saída parcial e final, feedback de sucesso/erro de permissão, sem envio de comandos nem alterações SSH/backend.
- **Testes pré-merge aprovados:** Console CI [41321150631](https://github.com/Softdown-prog/Painel/actions/runs/41321150631) e **108/108 Playwright Chromium** (API simulada), incluindo três testes novos; admission Docker [41321150574](https://github.com/Softdown-prog/Painel/actions/runs/41321150574) e Rust/Node [41321150716](https://github.com/Softdown-prog/Painel/actions/runs/41321150716) aprovados.
- **Frontend publicado:** ainda não confirmado neste registro; publicação Pages e imagem/staging disparadas separadamente no merge.
- **VPS validada:** não; teste de cópia foi feito em navegador isolado, não em sessão autenticada de produção.

### 2026-12-15 — Pré-checagem na Central de treinamento

Base `ec3f2101b292`. Consulta somente leitura de prontidão antes da confirmação
do executor do Dataset Forge, com revalidação no controle local. A aba de código
diz o que falta sem reaproveitar a fila de imagens. Não habilita o executor, não
altera VPS ou o gerador do Asset Forge 2D, nem inicia treino. Ver
[prontidão na Central](TRAINING-LAB.md#verificar-se-o-executor-pode-iniciar).
