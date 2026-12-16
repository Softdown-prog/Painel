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

## Controle local do executor (candidato)

`operations/training_control.py` e `operations/systemd/panel-training-control.service` fornecem um socket Unix fixo, root 0600, diretório privado, sem HTTP público, sem shell ou Docker socket no backend. O overlay opcional `server/compose.training-control.yaml` monta apenas o diretório do socket, somente leitura, e habilita o controle. Não incluir no compose padrão. A API autenticada expõe GET/POST `/training/dataset-forge/worker` e GET `/training/dataset-forge/worker/<id>`, com confirmação tipada e ID persistente, comparação com última tentativa e recibos SQLite separados da fila de jobs (auditoria de controle, não uma segunda fila). Em reinício, accepted/running se tornam uncertain, nunca são reexecutados. Falha do launcher exige revisão manual; não há desbloqueio remoto. O botão só prepara e confirma processamento FIFO de uma tarefa; não escolhe a tarefa e não declara treino concluído. A origem dos resultados permanece a fila original.

Instalação separada e ainda NÃO autorizada/homologada: revisar os dois Python, copiar para /opt/softload-panel/training sob propriedade root, criar /etc/softload-panel/training-control.env (0600) com TRAINING_LIBRARY e TRAINING_IMAGE locais aprovados, verificar a admissão e consumidores externos, revisar a unit candidata e o overlay. Não habilitar automaticamente nem usar em produção até smoke isolado, verificar acesso ao socket por API e confirmar identidade SSH. Não altera serviços atuais, não inicia treino em push. CI novo pendente. Os 3 workflows de 7ffc45b passaram, incluindo 141 testes de navegador.

Teste Playwright candidato cobre confirmação, perda de resposta 502, recarga, consulta do mesmo ID, bloqueio durante execução e fim da invocação sem declarar resultado do treino. Uma leitura anterior à ação não sobrescreve o recibo novo.

## Histórico de loss — exportações concluídas (candidato)

Reaproveita o formato A7_NEURAL_OBSERVATION_V1 de `a7_dataset.observability export` (Dataset Forge revisão e187ac3). Não altera nenhum treinador ou repositório externo. O operador autorizado pode exportar um checkpoint concluído para uma pasta privada de staging usando o ambiente já existente do Dataset Forge:

```sh
python -m a7_dataset.observability --root CAMINHO_DA_BIBLIOTECA export --checkpoint ID_REAL --output CAMINHO_PRIVADO_NOVO
```

O exportador valida relatório, pesos, dataset e splits antes de produzir index.json. A operação é de leitura da biblioteca e criação de evidência separada, não de treinamento. Após revisão, publicar **somente index.json** em /var/lib/panel-training-metrics/ID_REAL/index.json, diretório raiz e filhos de propriedade do operador root, não graváveis por grupo/outros, arquivos regulares sem symlinks, publicação atômica em diretório novo. Não montar a biblioteca, pesos ou previews na API. Overlay opcional server/compose.training-metrics.yaml monta a projeção somente leitura e habilita PANEL_TRAINING_METRICS_ENABLED=1; não instalar automaticamente. A API só aceita GET autenticado por ID, limita arquivo a 2 MB e projeta apenas loss numérica, duração, contagens e hashes. O navegador confere os hashes de relatório/pesos e identidade do dataset contra o catálogo antes de desenhar. A evidência é histórica, verificada **na exportação pela ferramenta de origem**, não uma nova verificação de pesos na VPS; não representa aprovação artística. Não misturar loss de treino com validação ou comparar arquiteturas diferentes. Sem loss ao vivo nesta versão, pois o exportador só aceita runs concluídos; não inventar série de validação. Previews, comparação e telemetria ao vivo ficam pendentes.

Base 3a407db: cinco workflows concluídos com sucesso, incluindo Console CI 48687087114, publicação Pages 48687087149 e deploy web staging 48687087236; isso não homologa os serviços de treinamento na VPS. Novo CI pendente. Sem ativar worker, sem criar exportação real ou executar treinamento; testes novos usam fixtures sintéticas identificadas.

## Comparação entre checkpoints (candidata)

GET autenticado `/training/dataset-forge/metrics/compare/<referência>/<candidato>` reutiliza as duas exportações existentes. Exige IDs distintos, mesmo kind, schema/versão do treinador registrados, mesma identidade do dataset, SHA-256 do registro e dos dois splits, contagens iguais e arquitetura exportada compatível. Revisões de código divergentes (inclusive uma ausente) bloqueiam; ambas ausentes permitem comparação descritiva com aviso explícito, pois o gerenciador atual nem sempre registra revisão. O schema não assegura identidade de configuração/seed ou código. Só campos numéricos de validação conhecidos por família entram na tabela, sem strings livres, pesos, promoção ou comando. A diferença é candidato menos referência; erros condicionados a válidos precisam ser lidos com cobertura. Sem classificação automática de melhor modelo. O cliente confere os hashes de ambos contra catálogo, remove comparação ao trocar seleção/origem ou perder sessão e mantém último resultado explicitamente identificado após 502. Testes sintéticos; não representa comparação real na VPS. Base 600fa34 preserva PR #221 de evidências privadas. CI 27d542a: sete workflows verdes, deploy backend 48695587049 falhou; sem nova ativação ou instalação manual. CI deste incremento pendente.

## Verificar se o executor pode iniciar

Em **Treinamento de modelos → Asset Data Forge → Container de treinamento**,
use **Verificar se pode iniciar**. A consulta autenticada e somente leitura
`GET /training/dataset-forge/worker/preflight` não cria tarefa nem recibo.
Ela distingue fila vazia, tarefa já em execução, pouca RAM, pouco disco,
imagem não verificada, container anterior e estado incerto. O navegador recebe
somente um código conhecido: não recebe caminhos, saídas ou argumentos.

Após a verificação, **Preparar início do container** abre a confirmação.
O controle local verifica novamente a fila e os recursos antes de aceitar,
e o executor continua aplicando a trava e os limites ao iniciar. Uma condição
que mudou não cria outra tentativa automaticamente. O botão continua opt-in.
Atualizar só a interface/API não atualiza o controle local da VPS; um controle
antigo não pode confirmar esta checagem. Não habilitar sem homologação de
origem, biblioteca, imagem e consumidores da fila.

A aba **Asset Forge 2D** informa que o treinador de código ainda precisa de
integração própria. Não aponta para a fila de imagens nem inicia trabalhos do A7.
