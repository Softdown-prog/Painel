# Git próprio na VPS — fase 1 (candidato privado)

Git nativo de um proprietário: cliente -> SSH com chave dedicada -> conta
não-root panel-git -> gateway fixo -> bare repositories em
/var/lib/panel-git/repos. Sem outro runner, Docker socket, sudo, GitHub token,
shell arbitrário, DNS ou porta adicional. Não há PR, issues ou UI nesta fase.

## Segurança e limites

Apenas git-upload-pack e git-receive-pack com nome simples de repo .git:
minúsculas, números, hífen e underscore, até 63 caracteres. Caminhos absolutos,
barras, symlinks e comandos adicionais são recusados. A raiz dos repositórios
é do operador, cada repo é provisionado separadamente. Hooks desativados,
validação de objetos, rejeição de force-push não fast-forward e exclusão de
branches. Pack máximo de 128 MiB por push; isso NÃO é quota total de disco.
Todas as chaves autorizadas pertencem ao mesmo proprietário e têm leitura e
escrita em todos os repos desta conta. Não usar para terceiros antes de ACLs,
quotas, limites de recursos/conexões e backup verificado com restauração.
Não colocar segredos no histórico. Manter Git/OpenSSH atualizados.

## Teste isolado

Na raiz do Painel: `python3 -m unittest discover -s operations -p 'test_gateway.py' -v`.
Resultado local: 2/2 em 8,648 s; Git real com transporte SSH simulado:
clone vazio, dois commits e pushes, segundo clone, fetch, rejeição de force-push
e exclusão, caminhos inválidos/symlinks, variáveis Git injetadas e cache bare.
Blobs executados: gateway aef628d0e912aee42dfed3ef821dfa3803f8c3dc,
teste 6040753321a177a52506707e9849c5c2b24c0c15. Não comprova login SSH real.
A descoberta de testes Python já existente inclui o novo pacote.

## Ativação futura — não executada

1. Revisar checkout, espaço, backup, contas, política SSH e firewall. Usar
   console independente e manter sessão administrativa para rollback. Não
   reaproveitar vpsops, panelops ou softloadrunner. Se houver conflito com
   caminhos/contas existentes, parar sem sobrescrever.
2. Provisionar conta dedicada panel-git com grupo próprio, sem sudo/grupo
   Docker ou senha utilizável; shell necessário ao ForceCommand. Diretórios
   base/repos root:panel-git 0750 e gateway root-owned não gravável pelo
   usuário. Depois de criar a conta:

       sudo install -d -o root -g panel-git -m 0750 /var/lib/panel-git /var/lib/panel-git/repos /etc/panel-git
       sudo install -d -o root -g root -m 0755 /usr/local/libexec/panel-git
       sudo install -o root -g root -m 0644 operations/local_git/gateway.py /usr/local/libexec/panel-git/gateway.py

   Criar /etc/panel-git/authorized_keys root:panel-git 0640, apenas chave
   pública dedicada do dono com prefixo restrict. Não transferir chave privada.
3. Integrar o exemplo sshd_config.example somente à conta dedicada, com
   backup e sem relaxar política global. Validar sshd -t e configuração
   efetiva com sshd -T -C user=panel-git,host=HOST,addr=IP_CLIENTE (substituir
   valores). Confirmar ForceCommand, autenticação exclusiva por chave,
   ambiente controlado, forwarding/TTY negados. Recarregar apenas sshd em
   janela autorizada, confirmar que o acesso administrativo anterior continua.
4. Criar apenas repo de homologação vazio:

       sudo install -d -o panel-git -g panel-git -m 0700 /var/lib/panel-git/repos/demo.git
       sudo -u panel-git /usr/bin/git -c init.templateDir=/dev/null init --bare --initial-branch=main /var/lib/panel-git/repos/demo.git

   Conferir propriedade e ausência de hooks/alternates inesperados. Confirmar
   chave do host por canal independente. Do cliente autorizado:

       git clone panel-git@HOST:demo.git
       cd demo
       git symbolic-ref HEAD refs/heads/main
       git commit --allow-empty -m "Teste Git privado"
       git push origin main

   Fazer segundo clone/fetch e comparar SHAs. Testar recusa de SSH interativo,
   forwarding, force-push e deleção de branch. Não desabilitar verificação
   da chave do host.
5. Medir recursos/disco, testar restauração de backup em área isolada antes
   de importar projetos reais. Rollback: revogar apenas chave/Match dedicado,
   validar e recarregar SSH pelo console. Preservar repositórios e backups.

## Integração seguinte: CI e Painel

O coordenador A7 aceita remoto por A7_CI_REPO. Homologar candidato com estado
e cache separados, mesmo worker e trava de Docker, remoto local explícito e
SHA conferido; nunca trocar origin do cache produtivo (ele valida o remoto).
Não instalar timer extra nem duplicar fila. O PR A7 #204 e Painel #217
fornecem o contrato CI independente do GitHub Actions. Próxima fase:
catálogo autenticado de repos no Painel e commit local -> CI existente.
Manter remotos GitHub atuais intactos, importar cópia verificada primeiro.
Nenhuma instalação, importação, publicação ou alteração na VPS nesta etapa.
