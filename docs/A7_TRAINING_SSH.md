# Fila experimental A7 pela ponte SSH do Painel

A identidade SSH existente executa apenas o broker autenticado por OIDC. O
workflow em GitHub-hosted Ubuntu envia operações; o supervisor
`a7-training.service` continua executando de forma independente na VPS.
Nenhuma destas operações cria um supervisor, altera pesos de produção ou roda
treino no Actions.

## Ativação única no host

Em checkout root-owned e auditado do Painel, um administrador executa
`sudo python3 operations/install-a7-training-bridge.py`. O instalador só
aceita o receiver auditado na revisão 62c1922 ou a implementação nova já
instalada. Se houver drift, ele não altera o host. O instalador preserva as
operações existentes e restringe a nova operação ao proprietário autorizado e
a este workflow na main. Não faça deploy de outro serviço para contornar essa
ativação. Empurrar um commit à main não atualiza o receiver na VPS.

Cadastre em `/etc/a7-training/bridge-jobs.json` (root:root, 0600) uma lista de
um a quatro objetos A7_AUTOMATED_PILOT_V1 completos. Use caminhos **locais**,
pins de manifestos homologados, seleção explícita e a revisão efetiva do
checkout do serviço. Cada piloto tem até 250 steps, em blocos de 25. Não
publique esse cadastro, os dados, checkpoints ou logs brutos no GitHub. Sem
cadastro, a consulta só apresenta o serviço. Credenciais SSH e verificação da
chave do host continuam inalteradas.

## Uso

No workflow existente, escolha `a7_training` e `status` ou `submit`. O
proprietário também pode abrir uma issue exatamente intitulada
`[VPS] a7-training-status` ou `[VPS] a7-training-submit`. O corpo da
issue é ignorado. A submissão só publica a campanha prefixada no host,
valida configuração com o schema real como usuário a7train e não sobrescreve
trabalhos. Repetir é idempotente. O worker valida os datasets e só então
treina, persiste checkpoints e retoma conforme suas próprias regras.

Status distingue serviço ativo, job na fila, steps confirmados e checkpoint
presente. Logs e recibos completos ficam em `/var/lib/a7-training`, fora do
GitHub; o retorno público é restrito a estado, contadores e presença de
evidências. Perda é só um indicador: a validação funcional pós-treino ainda
é separada do worker atual.
