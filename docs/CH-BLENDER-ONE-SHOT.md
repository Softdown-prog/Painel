# CH Blender no Painel — prova de capacidade V1 (opt-in)

Este adaptador é separado de Sites e apps, releases HTTP e builds Node. Não é um serviço web e não tem HEALTHCHECK fictício. O adaptador de broker foi preparado em código, mas não está instalado ou habilitado na VPS. Nenhuma mudança na política de produção, SSH/OIDC, frontend, Docker executor ou deploy. Primeiro passo: prova sintética de capacidade (não render de criaturas).

## Política inicial para VPS de 4 GiB/4 vCPU

- Imagem do CH Blender 5.3.0 homologada em GitHub hosted, digest e ID fixos em `operations/ch_blender_admission.py`.
- Exige imagem já importada por administrador autorizado (sem pull automático), Linux x64/SSE4.2, cgroup v2, 4 CPUs online, 2304 MiB disponíveis e 5 GiB livres no filesystem real do Docker.
- 2 vCPU, 1536 MiB RAM e RAM+swap, 128 PIDs, /tmp 128 MiB; raiz somente leitura, UID 61110, rede none, sem montagens/portas/socket/segredos. Entrada e comando da imagem imutável.
- Lock local exclusivo e nome fixo; bloqueia builds/render conhecidos ativos e probe residual. Não é reserva global de RAM: outros executores não compartilham este lock. Operador deve escolher janela ociosa e observar produção.
- Tempo 600 s no entrypoint + 15 s de encerramento; espera host 625 s. Limpeza somente do ID retornado pelo create; falha de criação/cleanup pode deixar container residual e requer revisão. Sem prune.

## Onde operar (ainda NÃO na interface web)

No checkout revisado, somente administrador local autorizado, primeiro importar a imagem exata por mecanismo autorizado do host. Não usar o fluxo releases/HEALTHCHECK de apps. Verificar digest/ID; não criar tag substituta. Depois:

```sh
python3 operations/ch_blender_probe.py check
# Somente após aprovação e janela ociosa:
sudo python3 operations/ch_blender_probe.py probe --confirm RUN:ch-blender-probe
```

São instruções para etapa administrativa posterior, não comandos executados pela entrega. O check não altera Docker; o probe usa uma esfera sintética e verifica versão, CPU/OIDN, PNG, saída e pico cgroup. Só mostra JSON compacto. Nenhuma promoção, transferência de asset ou publicação. A métrica RSS não mede toda a VPS. O mecanismo não instala a imagem ou o programa root automaticamente.

## Próxima fatia

Homologar a prova em host real com saúde de serviços antes/depois. O adaptador OIDC, idempotência, recibo e status estão preparados; admissão compartilhada com builds ainda pendente. Nenhuma entrada de shell, path livre, imagem livre ou acesso Docker no frontend. Só então habilitar operação canônica de sprites com fontes fixas, staging e artefatos. Não autorizar automaticamente por criar issue. MCP V1 continua leitura local.

## Evidência

Imagem CH homologada: [run 47536412863](https://github.com/Softdown-prog/Ch_blender/actions/runs/47536412863), smoke inicial [47535772093](https://github.com/Softdown-prog/Ch_blender/actions/runs/47535772093). Testes desta branch simulam Docker e validam comandos, admissão, falhas e limpeza. CI não comprova execução real na VPS. Sem deploy/merge automático.

## Ponte GitHub → receptor (segunda fatia, desabilitada)

O workflow manual `vps-ch-blender.yml` aceita exclusivamente check, probe e status. Usa o mesmo SSH com host key fixa, OIDC e forced-command já existentes; somente main, ator autorizado e ambiente dedicado `vps-ch-blender`. Antes de habilitar, criar o ambiente com revisores obrigatórios e impedir bypass quando disponível. O claim de ambiente não comprova que há revisores. Política de exemplo disabled. Instalação root-owned e ativação da política precisam de revisão independente; nenhum instalador ou mudança do host nesta fatia. Não copiar política de exemplo por cima da real.

Após instalação e habilitação autorizadas: Actions > CH Blender - approved VPS capacity probe > Run workflow, branch main. Check não altera Docker. Probe exige confirmação literal RUN:ch-blender-probe e continua bloqueado sem imagem/capacidade. Status recebe o número de run anterior e consulta recibo do mesmo ator. A identidade do pedido é exatamente runId-ch_blender-infrastructure (sem tentativa), com reserva persistente do broker e digest dos argumentos. Repetir a mesma execução devolve recibo, não renderiza novamente; mudar argumentos com mesma identidade é rejeitado. Novo run é novo pedido. Recibo sem resultado é indeterminado e exige revisão, nunca reexecução automática. Status usa o lock do broker e pode estar indisponível enquanto outra operação infrastructure está ativa. Falha/bloqueio do probe tem exitCode 1; status recorded confirma consulta, não aprovação do probe anterior. Sem envio de logs brutos. Não autoriza render real nem importa imagem. CI simulado não equivale a VPS instalada.

## Instalador local revisado — terceira fatia

`operations/ch_blender_upgrade.py` prepara a atualização do broker instalado. Somente operador root, a partir de checkout confiável e revisado; não usar o runner sem privilégios nem a entrada de shell de um app. A baseline do receiver é o blob 6e006aab188f8444b5d390c39ce5d1eec4145f3b (main 84b95c3). Os cinco blobs novos são fixados na própria ferramenta. Divergência da instalação real é um bloqueio intencional: não substituir o receiver de outra revisão. A configuração de produção é lida e alterada somente nos campos CH Blender; não substituir pelo exemplo. Exige wrapper e sudoers existentes exatamente como no instalador original, diretórios/arquivos protegidos e gate de admissão presente. A atualização usa lock infrastructure, gravações atômicas individuais e recibo privado durável com bytes anteriores. Não é transação atômica multi-arquivo; após interrupção, usar rollback se todos os estados forem reconhecidos. Não editar o recibo. Não executar simultaneamente outros instaladores/administradores; o lock não coordena todos os projetos. Sem reinícios, pulls, alterações SSH/sudoers ou Docker nesta ferramenta.

```sh
sudo python3 -I operations/ch_blender_upgrade.py check
sudo python3 -I operations/ch_blender_upgrade.py install --confirm INSTALL:ch-blender
# Só após revisão do ambiente GitHub vps-ch-blender e da imagem já instalada:
sudo python3 -I operations/ch_blender_upgrade.py enable --confirm ENABLE:ch-blender
# Desabilitar antes de rollback:
sudo python3 -I operations/ch_blender_upgrade.py disable --confirm DISABLE:ch-blender
sudo python3 -I operations/ch_blender_upgrade.py rollback --confirm ROLLBACK:ch-blender
```

A instalação mantém enabled=false; ativação é separada e manual. A checagem do ambiente protegido/revisores é responsabilidade do operador; o script não consulta GitHub. Backup root-only em /var/lib/vps-operations/ch-blender-upgrade-v1.json contém política real, não publicar nem enviar como artefato. Rollback conserva bytes originais, não toca audit.sqlite, e recusa alterações concorrentes de política ou módulos. A operação check é somente leitura, não bloqueia tarefas. O instalador não importa imagem nem inicia probe. Ainda não executado na VPS. Testes usam filesystem temporário, fixture imutável do blob real e falhas injetadas; funcionam sem histórico Git. O workflow remoto só existe operacionalmente após merge e habilitação autorizada.

## Homologação de capacidade — quarta fatia

A operação probe passou a coletar duas fotografias do estado Docker, dentro do lock local, antes e depois do teste sintético. Inventário somente dos containers em execução no início e fim (máximo 128). Baseline vazia, incompleta ou com serviço unhealthy/starting/não running impede o teste. Após o teste, comparar identidades, imagens, RestartCount, StartedAt, OOM, estado e healthcheck; perda/adição de container ou alteração observada reprova conservadoramente, mesmo se alheia ao Blender. MemAvailable e SwapFree em MiB nas duas fotografias; exigir 768 MiB de memória disponível depois (margem inicial de homologação, não garantia de segurança). Os limites de admissão anteriores continuam. Qualificação não transforma probe bloqueado/erro em sucesso. Sem logs/configuração/nomes/IDs de containers na resposta, apenas contagens e checks. A ausência de healthcheck é registrada, não prova saúde HTTP. Containers já parados, falhas transitórias entre snapshots e saúde externa não são comprovados; operador ainda deve verificar aplicações reais e janela ociosa. O CI simula estados, não executa a VPS.

### Aceite administrativo ainda pendente

1. Revisar branch e merge autorizado; verificar ambiente GitHub protegido, revisores e host key, sem bypass. Não há ação de deploy automática nesta fatia.
2. Operador executa check/install do instalador atualizado (5 módulos fixados), mantém gate desabilitado, importa imagem exata pelo mecanismo administrativo autorizado. Confirmar os serviços esperados ativos e saudáveis, inclusive HTTP, antes de enable.
3. Autorizar workflow manual check; somente com resultado pass executar probe com confirmação. Conferir recibo: exitCode 0, chBlender.status pass, qualification.status pass, mesma contagem de serviços, zero perdas/restarts/alterações, headroom suficiente, cleanup removed-own-container. Repetir a verificação externa de saúde. Guardar o ID e artefato de recibo, sem backup privado.
4. Em caso de bloqueio ou falha, não repetir automaticamente. Consultar status, investigar causa, desabilitar ou rollback quando autorizado. A homologação real é condição para conectar a fila de sprites; nenhuma promoção automática. A política permanece desabilitada nesta branch.

## Correção do CI geral após integração na main

Runs 47563827140 (Console CI) e 47563827114 (staging) falharam nos nove testes do instalador porque o checkout raso não contém a revisão ancestral. A fixture `operations/fixtures/ch_blender/receiver-baseline.txt` é o blob original 6e006aab188f8444b5d390c39ce5d1eec4145f3b, sem edição e sem execução. Os testes continuam exigindo o mesmo hash; nenhum requisito de segurança do instalador foi alterado. Workflow específico passa a incluir main. Nenhuma alteração de runtime ou instalação na VPS.

## Contrato offline de fontes da fila de criaturas V1

Primeiro asset catalogado: coral-crab, pedido existente coral-crab.geometry-validation.002. Manifesto em `operations/ch_blender_catalog/coral-crab.json`: 13 arquivos, 12 entradas do executor e o pedido, com repositórios públicos e commits exatos, caminhos de origem/destino e blobs Git. Um catálogo por asset. `ch_blender_source_plan.py` valida somente os bytes de dois checkouts locais, sem importar ou executar scripts, baixar fontes, criar staging ou chamar Docker. Retorna SHA-256 do conteúdo, identidade estável independente do run de transporte, SHA do pedido, contagem e `executionAllowed:false`. O hash de conteúdo permite futura deduplicação persistente, ainda não é uma fila. A identidade inclui revisão de fontes e imagem imutável; não substitui fingerprint do cache por host. O catálogo é código confiável revisado, não entrada arbitrária de agente. CI verifica fixtures e checkouts reais fixados; qualquer alteração dos arquivos exige revisão do catálogo. Não habilita endpoint remoto nem modifica os cinco blobs do instalador. A homologação real e a reserva compartilhada de recursos continuam bloqueios. Não enviar caminhos de arquivos nem scripts via broker.

Exemplo local (checkouts já obtidos por operador): `python3 operations/ch_blender_source_plan.py --asset coral-crab --ch-root /caminho/ch --kit-root /caminho/kit`. Nenhum resultado autoriza execução; nenhuma promoção de sprites.

## Fila persistente de planejamento V1 (main)

SQLite dedicado, separado de audit.sqlite, com transações BEGIN IMMEDIATE, unicidade de contentId, histórico na mesma transação, versionamento e identificação do banco. Apenas operador local com diretório privado e checkout confiável. Não instalado na VPS, não integrado ao broker/HTTP/MCP. Não aceita recibo enviado pelo agente: enqueue revalida fontes reais pelo catálogo. Não há worker, claim, lease, retry, estado running/success ou publicação. Todos os pedidos começam blocked por CH_VPS_QUALIFICATION_REQUIRED. Cancelamento terminal e idempotente; mesmo conteúdo cancelado não é recriado. Prioridades high/normal/low, FIFO por sequência dentro da prioridade, alteração explícita sem mudar a posição de chegada. Limites iniciais 128 pendentes e 10000 registros, sem poda automática. List e history paginados; next apenas consulta, não reserva. Criar DB vazio na primeira consulta é permitido. Identidade é de conteúdo revisado, não fingerprint de render por host. Histórico local não é assinatura ou log à prova de administrador. Usar diretório privado (0700) com ancestrais confiáveis, não diretório compartilhado; sem acesso externo ao DB.

Exemplo local, com dois checkouts já obtidos e revisados:

```sh
mkdir -m 700 -p "$HOME/.ch-blender-planning"
python3 operations/ch_blender_queue_cli.py --db "$HOME/.ch-blender-planning/queue.sqlite" enqueue --asset coral-crab --ch-root /caminho/ch --kit-root /caminho/kit
python3 operations/ch_blender_queue_cli.py --db "$HOME/.ch-blender-planning/queue.sqlite" next
```

Subcomandos get, list, history, priority, cancel e next. Usar contentId retornado para operações individuais. Nenhuma alteração de política ou dos cinco blobs do instalador; CI registra fontes reais duas vezes em SQLite temporário e verifica apenas um registro bloqueado. Antes de habilitar execução: homologar VPS, definir admissão compartilhada, protocolo de staging/artefatos, claim com exclusão de worker, recuperação sem reexecução automática e autenticação de novas operações. Não adicionar estes comandos ao receptor sem revisão.
