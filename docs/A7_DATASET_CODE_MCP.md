# A7 Dataset Forge no Code MCP existente

Nada novo é instalado ou exposto por este código. O serviço existente
**vps-code-mcp** pode oferecer as três ferramentas abaixo na mesma rota
`/mcp`, somente se o operador configurar os dois itens opcionais:

- `REPO_MCP_DATASET_EVIDENCE_ROOT`: caminho absoluto para o diretório
  **managed/v1** de um snapshot verificado e montado **somente leitura**.
- `REPO_MCP_DATASET_TOKEN_FILE`: arquivo somente leitura com um bearer
  exclusivo para as evidências do Dataset, diferente do bearer de código.
  O UID/GID do processo precisa poder lê-lo, sem publicar esse valor.

Se nenhum for configurado, o catálogo e os clientes atuais não mudam;
configuração parcial e chaves iguais impedem o bootstrap. A mesma porta,
proteção contra Origin inesperado e escuta em loopback permanecem.
O token de código nunca recebe as ferramentas Dataset. O token Dataset não
recebe `repo_*` nem ferramentas SAC. A autorização é por chamada, não por
um catálogo lembrado pelo cliente.

## Contrato do snapshot

O [publicador em revisão no Dataset Forge](https://github.com/Softdown-prog/A7-dataset-/pull/3)
escreve `managed/v1/index.json`, `managed/v1/runs/<id>/index.json` e
até seis PNGs. Antes de integrar, obtenha **um snapshot imutável da
mesma revisão** de `Softdown-prog/A7-training-evidence` por uma identidade
separada e somente leitura, fora do MCP. Valide privacidade e hashes.
Copie só o conteúdo `managed/v1` esperado para uma montagem privada,
sem `.git`, configuração de cliente, arquivos de ambiente ou pesos.
O índice manual de evidências, fora de `managed/v1`, é independente
e não é interpretado automaticamente por este adaptador.

O adaptador verifica os hashes dos relatórios e PNGs, aceita só nomes
previstos, recusa links simbólicos e dados adulterados, não abre o banco
nem o catálogo do treino e não pede acesso ao Docker. A montagem privada
deve ser atualizada exclusivamente pelo publicador aprovado. O leitor
não tem credencial GitHub ou R2. Comparações salvas, recursos ativos,
backup real e status vivo de treino não são inferidos a partir de snapshots.

- `a7_dataset_list_checkpoints`: IDs, datas, hashes dos registros e contagem
  anunciada de prévias do índice. Ainda não lê todos os PNGs.
- `a7_dataset_get_training_report`: metadados, hashes dos pesos, proveniência,
  loss por época e baselines gravadas. Omitir checkpoint consulta o mais recente.
- `a7_dataset_get_render_preview`: PNG emitido e verificado. `index` é
  opcional (0 por padrão); a ausência de artefato é um erro seguro.

## Cadastro do código-fonte e homologação

O código-fonte é um cadastro separado pelo registry normal do Code MCP.
A imagem de bootstrap continua com o catálogo padrão. Se o proprietário
autorizar o acesso de código, registre no registry aprovado a entrada
`{"name":"A7-dataset-","path":"/srv/repos/A7-dataset-"}` e monte nesse
caminho apenas um checkout limpo, pinado e somente leitura. Nunca inclua
dados, credenciais ou pesos nesse checkout. Isso dá leitura de código às
identidades que já têm o bearer geral; não escreva configuração na VPS
antes de verificar quem já usa esse bearer e aprovar o escopo de acesso.

Valide primeiro em um contêiner descartável do mesmo build, depois
faça a substituição planejada do único serviço existente apenas com
autorização de implantação, preservando a configuração e imagem anterior
para rollback. Não altere Caddy, Cloudflare, rotas públicas ou política
do runner. No cliente MCP autorizado, execute `initialize`,
`tools/list` e cada uma das três chamadas. Compare ao menos um relatório e um
PNG reais com a origem, confirme os dois escopos e a negativa 401
sem token. A homologação externa exige um caminho HTTPS privado já
autorizado e o cliente compatível; se esse caminho não existir, não abra
uma rota pública para testar. Para o ChatGPT Plus, a leitura via
conector GitHub do destino privado continua sendo uma integração separada.

Este PR valida o protocolo com snapshots de teste por HTTP local; não
registra checkout, não provisiona montagem, não habilita token e não
substitui o contêiner de produção.
