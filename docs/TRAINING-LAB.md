# Central de treinamento — fase 1, candidata

Menu autenticado: **Treinamento de modelos** (`/angular/#training`). A tela consulta a cada cinco segundos, mantém a última leitura durante falha e descarta dados na perda da sessão. IDs pertencem ao gerenciador original. Não existe fila adicional, notebook arbitrário, deploy, treino ou promoção automática.

## Fonte real e configuração (não aplicada)

Asset Data Forge (A7-dataset-) possui uma API Flask com GET /api/v1/jobs e GET /api/v1/catalog (a7_dataset/panel.py), fila SQLite e registros imutáveis de dataset e modelo. O Painel consulta somente esses dois endpoints, por origem e token definidos pelo operador no backend: PANEL_DATASET_FORGE_ORIGIN e PANEL_DATASET_FORGE_TOKEN. Configure uma origem interna em rede privada autorizada ou HTTPS e use o mecanismo de segredos da instalação; nunca exponha token ao navegador ou Git. Não passar a origem por requisição do cliente. Não abrir portas nem criar serviço nesta fase. Confirmar que a API alcança a biblioteca de produção correta e que os GETs não produzem efeitos laterais.

Asset Forge 2D tem entrada separada no registro de fontes, com PANEL_ASSET_FORGE_ORIGIN e PANEL_ASSET_FORGE_TOKEN, mas exige um adaptador **compatível com os mesmos contratos de leitura**; sua implementação e endpoint real ainda não foram confirmados. Manter desabilitado até homologar. Não apontar ambos para a mesma fila fingindo origens independentes. Não editar outros repositórios nesta frente.

Dados exibidos: IDs, estado, etapa, progresso por etapa, horário, catálogo, splits se presentes e hashes registrados. Uma etapa sem progresso recente não prova que o processo parou. A API não verifica o conteúdo dos pesos, nem mostra erro bruto, caminhos, dados privados, segredos ou logs arbitrários. Respostas com mais de 2 MB ou 2000 registros são recusadas; até 200 registros por coleção na interface. A API de origem atual ainda lista o catálogo inteiro; paginação upstream é próxima fase.

## Próximos incrementos

- Confirmar a origem/API existente e o MCP autorizado dos dois projetos. Reaproveitar observability.py para loss por época, métricas de validação, recursos por execução e previews vinculados a hashes. Diferenciar relatórios de treino real de smoke e não expor pesos.
- Adicionar formulários tipados de geração e treino com confirmação, idempotência persistente por execução, auditoria por agente, verificação de recursos, trava/admissão compartilhada e retomada por ID. Não criar shell nem dar Docker ao navegador.
- Integrar biblioteca visual e datasets versionados, sem promoção ou sincronização automática; checkpoints ficam no host/backup existentes.
- Homologar com origem autorizada, leitura de um job real já existente, desconexão/502, recuperação do mesmo ID, sessão expirada, nenhum POST. Acompanhar sem iniciar treino de produção. Somente depois discutir implantação.

Testes automatizados de projeção/GET adicionados. CI e homologação real pendentes; não alterada VPS.

## 2026-12-10 — Fase 1 integrada

PR #220 integrado em `a72c80b47c0a` após 9 verificações aprovadas. Busca local por tarefa, dataset ou checkpoint (somente os registros recebidos), limpeza ao trocar fonte/perder sessão e testes Playwright específicos de recuperação 502, troca de fonte e autenticação acrescentados na main. CI deste incremento pendente. Os métodos de métricas de `observability.py` existem no Dataset Forge, mas sua API HTTP atual não expõe essas consultas; não inventar endpoint nem simular loss. Sem alterações nos treinadores, sem deploy manual ou treinamento; origem real permanece pendente.

## 2026-12-10 — Solicitação explícita de treinamento (fase 2)
 
Somente Asset Data Forge: seleção de dataset pronto, épocas (1–1000), lote (1–256), threads CPU (1–2), seed fixa 729; confirmação explícita. O mesmo ID aleatório identifica job e checkpoint na fila SQLite original. POST /training/dataset-forge/jobs exige sessão e PANEL_DATASET_FORGE_SUBMIT_ENABLED=1 (desligado por padrão); consulta catálogo antes de encaminhar exatamente um POST à origem. A fila original impõe unicidade do ID. Nenhuma repetição automática; guarda apenas ID no navegador antes do envio, consulta GET pelo mesmo ID após falha ou recarga, não libera por simples ausência. A confirmação é de registro na fila, não de execução. Não há limite global de concorrência na API upstream atual: **não habilitar** até o operador confirmar admissão compartilhada, worker e limites de memória/CPU, biblioteca persistente e isolamento da origem; validar também múltiplos agentes. Os limites do formulário não substituem cgroups. Nenhum run-next, container, shell ou novo runner foi instalado. A operação run-next atual é síncrona e escolhe a próxima tarefa, não necessariamente o ID solicitado; não expor diretamente ao navegador. Asset Forge 2D requer seu próprio adaptador. CI novo pendente; implantação anterior falhou por host_key_verification_failed no SSH; não desativar verificação de identidade.

## 2026-12-10 — Executor Docker candidato

`operations/training_worker.py` é um comando administrativo local, não uma API pública. Reutiliza a imagem training do Dataset Forge (ID local imutável revisado) e a biblioteca existente; executa exatamente `a7_dataset.job_queue run-next` (FIFO, pode ser geração ou treino). `check` verifica memória disponível, disco, imagem e ausência de container com nome fixo; não cria nada. `execute` exige confirmação PROCESS_NEXT, usuário root do host, trava exclusiva e container não-root, sem rede, sem socket, sem privilégios, filesystem raiz somente leitura, 2 vCPU, 2 GiB RAM sem swap adicional, 128 PIDs, sem pull/restart automático. Biblioteca é o único bind de escrita. Não instala Docker, não cria outra fila. O resultado do CLI não é o resultado do treino: consultar SQLite por ID.

Antes de ativar: verificar a imagem e sua proveniência, dono/permissões e backup da biblioteca, desativar/coordenar outros consumidores e jobs diretos durante a janela, validar que não há execução pendente e que os produtores respeitam a mesma admissão (esta trava só cobre este launcher). Não usar diretório compartilhado com serviços não confiáveis. Não habilitar o envio do Painel até homologar tudo. Em console autorizado, `python3 operations/training_worker.py check --library /CAMINHO/REAL --image sha256:ID_REAL`; somente após revisão, `execute` com os mesmos argumentos e `--confirm PROCESS_NEXT`. Sem reenvio em caso de falha. Não usar em produção enquanto não validar imagem, biblioteca, limites e processo real. Próximo incremento: controle fixo autenticado do launcher e recibo de estado por tentativa, sem Docker socket na API. Não há botão operacional de subir container nesta revisão. Nenhum treino ou alteração de VPS executado nesta etapa.

A admissão também consulta o SQLite em modo leitura e recusa fila vazia ou qualquer registro running, inclusive estado antigo/incerto. Esta consulta não recupera ou cancela registros e não é um lock compartilhado com outros processos; o operador ainda precisa coordenar consumidores externos.
