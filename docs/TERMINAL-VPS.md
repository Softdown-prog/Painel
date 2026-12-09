# Terminal da VPS — comandos pelo painel, sem depender do Codex

O painel agora tem a aba **Terminal VPS**. Abra `https://panel.analysepro.com/#terminal`, entre com o login de administrador e use comandos simples. O terminal consulta a API autenticada da VPS via a mesma conexão Cloudflare Pages → Function → Tunnel utilizada nas demais telas. **Ele não executa comandos no navegador nem finge valores de produção.**

## Comandos disponíveis

| Comando | O que faz |
| --- | --- |
| `ajuda` | Mostra a lista completa |
| `status` | Estado de serviços e resumo de recursos reportado pela API |
| `recursos` | Memória, CPU e espaço reportado |
| `servicos` / `docker ps` | Lista os serviços Softload conhecidos (não todos os containers do host) |
| `apps` | Lista aplicações gerenciadas, estado e RAM máxima |
| `logs app` / `logs loja` | Registros de um serviço Softload ou aplicação gerenciada |
| `iniciar app`, `parar sandbox`, `reiniciar agent` | Controla serviços existentes autorizados |
| `iniciar loja`, `parar loja`, `reiniciar loja` | Controla aplicação gerenciada |
| `app criar loja minha-imagem:versao 256 0.5` | Cria aplicação a partir de imagem permitida, desligada por padrão |
| `app recursos loja 512 1` | Altera limites autorizados de RAM (MB) e CPU |
| `app remover loja` | Remove aplicação parada e sem domínio cadastrado |
| `dominios` | Mostra endereços reservados sem afirmar publicação |
| `dominio criar loja 3000` | Reserva o endereço na zona autorizada; ainda não publica |
| `dominio remover loja` | Remove reserva de endereço |
| `repos`, `projetos`, `deploys` | Consulta integrações GitHub e histórico |
| `limpar`, `historico` | Controles da tela e histórico em memória da sessão |

Atalhos opcionais: `docker logs loja`, `docker restart app`. Esses nomes são uma forma familiar de chamar **as operações aprovadas do painel**; não dão acesso irrestrito ao Docker ou ao Linux.

## Como usar

1. Abra **Terminal VPS**, faça login no painel e digite `status` ou use o botão **Estado da VPS**.
2. Digite `servicos` para conferir os serviços da Softload.
3. Para solucionar um problema, digite `logs app`. Para reiniciar, digite `reiniciar app` e confirme a ação.
4. Para um site criado no painel, use `apps`, `iniciar nome-do-site` e `dominio criar nome-do-site 3000`.
5. Um endereço **reservado** só estará público depois que o administrador habilitar e verificar o roteamento do domínio.

O Terminal não precisa chamar GitHub Actions nem Codex a cada comando: utiliza os endpoints que já existem na API. A API pode impedir alterações quando o módulo da VPS estiver desativado, a imagem não estiver autorizada ou o container não pertencer ao painel. Isso aparece como erro, não como sucesso fictício.

## Comandos Linux de verdade (SSH opcional)

Também implementei o comando `linux <comando>`. Exemplo: `linux uptime`, `linux ls -la /opt` ou `linux docker ps`. **Nesse modo, o comando é enviado por SSH à VPS real**, usando a conta que o administrador configurar. Não é um simulador do navegador.

**Estado em 25/10/2026:** instalado e validado na VPS `softloadeng`. O painel usa uma chave SSH exclusiva, verificação de identidade do host e a conta `root` local da VPS; `linux <comando>` portanto aceita comandos administrativos e `sudo`. A chave privada fica em `/etc/softload-panel/terminal-ssh-key` com modo 0600 e não é enviada ao frontend, ao Cloudflare Pages ou ao GitHub. Não há dependência do Codex para executar comandos depois da instalação.

O funcionamento é simples: o administrador ativa o modo SSH, você entra no Painel e digita `linux uptime`. O terminal usa a sessão administrativa já autenticada, sem pedir a senha novamente nem aplicar um desbloqueio de dez minutos. A sessão do Painel dura até 12 horas; sair do Painel encerra o acesso. Cada resposta tem um botão **Copiar saída**, inclusive no celular. O resultado inclui o código de saída da operação.

O terminal agora **aceita colar comandos e scripts de várias linhas de até 4 MB**, com Ctrl+Enter ou o botão Executar. Ele continua executando um comando de cada vez via SSH, espera até 18 segundos e devolve até 24 KB de saída. O limite de 600 caracteres foi removido da interface e do backend; os demais endpoints mantêm o teto de 64 KiB. Scripts longos não são exibidos nem guardados no histórico. Ainda não é uma sessão interativa do tipo `vim`, `htop` ou `nano`, nem mantém o diretório entre comandos `cd`. Para operações demoradas use ferramentas apropriadas (por exemplo `systemctl`, `docker compose` ou um job no host), com os privilégios que a conta SSH realmente possui.

### Instalação inicial na VPS (administrador do servidor)

Estas instruções foram executadas na VPS `softloadeng` em 25/10/2026 e permanecem como referência para uma futura reinstalação.

1. Identifique a conta Linux administrativa apropriada e a interface SSH do **host**. A configuração inicial sugere um usuário separado `panelops`, mas ela não é criada automaticamente; verifique se você quer uma conta com poderes administrativos e quais comandos poderá executar. Não compartilhar as credenciais da Softload com sites de clientes.
2. Gere uma chave SSH Ed25519 **no host**, guarde a chave privada em `/etc/softload-panel/terminal-ssh-key` com leitura restrita, e cadastre **somente a chave pública** no `authorized_keys` da conta escolhida. Use permissões restritas e não publique a chave privada no GitHub, Cloudflare ou no frontend.
3. Verifique a chave pública do servidor SSH (*host key*) presencialmente no host e prepare o arquivo `/etc/softload-panel/terminal-ssh-known-hosts` com o hostname e fingerprint corretos. Não desative verificação de identidade SSH para “funcionar mais rápido”.
4. Confirme que o container `api` consegue alcançar a porta SSH do host Docker via `host.docker.internal`. Em algumas VPS o SSH não aceita conexões pela interface Docker; isso precisa ser ajustado no host, sem abrir uma nova porta pública.
5. Adicione o overlay `server/compose.ssh-terminal.yaml` ao seu conjunto Compose **atual**. Configure `PANEL_TERMINAL_SSH_ENABLED=1`, `PANEL_TERMINAL_SSH_HOST`, `PANEL_TERMINAL_SSH_PORT` e `PANEL_TERMINAL_SSH_USER` conforme o host. Confira previamente a configuração mesclada com `docker compose ... config` (sem imprimir segredos no chat ou em logs compartilhados). Atualize somente a API quando tiver backup e janela de manutenção.
6. Teste primeiro `linux whoami` e `linux uptime`. Depois confira os comandos administrativos que a conta possui. `sudo` só funcionará se a **sua** configuração de permissões no host permitir; o Painel não concede privilégios adicionais escondidos.

O serviço SSH exige a sessão autenticada do Painel e não registra o comando completo no log do servidor (somente um hash resumido, duração e código de saída). Não abre nenhuma nova porta pública, e a chave privada fica montada somente na API. Um comando demorado ou saída muito grande é interrompido por limite.

Se você preferir uma experiência de shell interativo como a do PuTTY, com `vim` e entrada contínua, ainda faltará uma segunda etapa: PTY/WebSocket com controle de sessões. Ela está anotada para depois em [TAREFAS-CODEX.md](TAREFAS-CODEX.md), mas **não é necessária para usar `linux <comando>`**.

## Status de implantação

Frontend publicado e backend implantado inicialmente em 25/10/2026. Em 28/10/2026, o PR #13 retirou o desbloqueio extra de dez minutos e acrescentou o botão de cópia. CI e publicação Pages passaram; a API atualizada e o executor estão saudáveis na VPS. HTML e JS públicos responderam HTTP 200, e a API recusou execução sem sessão com 401. O backup da API anterior está em `/opt/softload-infra/backups/panel-terminal-20261028T221500Z`, e a imagem de rollback ficou marcada `softload-panel-api:rollback-terminal-20261028`. A confirmação de um comando autenticado pela nova interface ainda depende de uma sessão administrativa aberta. Recursos como criar apps e reservar endereços continuam dependendo de seus módulos próprios.

O histórico fica apenas na memória da página e não é persistido no navegador. A saída de comando usa `textContent`, não interpreta HTML recebido em logs.

## Próxima versão (somente branch Angular; não implantado)

A branch `feat/angular-complete-migration` contém um supervisor de tarefas SSH que usa unidades transitórias `systemd` no próprio host, capazes de continuar durante reinícios da API. Ele requer **instalação manual** do auxiliar `operations/install-terminal-host-jobs.sh` no host e `PANEL_TERMINAL_PERSISTENT=1` na configuração da API. Não altere a produção até homologar a segurança, a identidade SSH e os caminhos de implantação.

O host armazena o script temporariamente em arquivos root:root 0600, e os apaga quando a execução termina. A saída parcial e metadados ficam protegidos no diretório root 0700, com coleta automática via timer do `systemd`, executada mesmo com a API fora do ar. Não coloque senhas ou tokens nos comandos ou na saída; não é uma sessão interativa. O endpoint síncrono antigo de 18 segundos permanece para compatibilidade até a migração final.

### Supervisor de tarefas persistentes — preparação sem deploy

A versão em desenvolvimento adiciona unidades `systemd` no Ubuntu, executadas independentemente da API do Painel. O host mantém os metadados, a saída parcial e o script (temporário e restrito a root). O instalador possui dois modos: `check` apenas verifica e `apply` instala o auxiliar e o timer privado de limpeza `vps-panel-terminal-gc.timer`. O timer é persistente em reinicializações do Ubuntu e executa a coleta a cada 15 minutos, removendo material expirado. Se ele estiver desativado, novos comandos são recusados antes de armazenar o script.

O modo `PANEL_TERMINAL_PERSISTENT` continua **desligado por padrão**. Sua ativação exige homologação de permissões, instalação manual no host e publicação futura da API, tudo separado da migração Angular. A produção atual não recebe estas alterações com commits nesta branch.


### Recuperação Angular por identidade estável

O Terminal reserva um ID aleatório antes do POST e mantém apenas até 12 IDs no armazenamento local; scripts, saída e credenciais não são persistidos pelo navegador. A API aceita o ID da solicitação e reutiliza a tarefa existente com a mesma impressão digital enquanto retida. Após falha de comunicação, o navegador consulta somente o ID, sem repetir POST. Um 404 não prova que o comando nunca executou: o registro pode ter expirado. O modo em memória não resiste a reinício da API; o modo persistente exige o auxiliar atualizado e habilitado no host. O modelo atual de autenticação possui uma única conta administrativa compartilhada, não contas individuais.

O índice de expiração guarda somente IDs e horário de remoção (máximo 12 por até uma hora adicional, sem saída ou script). Quando o índice não permite comprovar a expiração, o estado é não localizado; a liberação manual exige confirmação de verificação externa e não reenvia comandos. O navegador guarda também o último estado e horário confirmados, sem logs. A deduplicação não é garantida além dos limites de retenção, nem após reinício no modo exclusivamente em memória.

### Envio interrompido por 502

Se a API voltar mas não localizar o ID de um envio interrompido, use **Verificar
e liberar novo comando**. O supervisor persistente consulta seus registros e o
systemd no host. Se houver tarefa ativa, resposta incerta ou artefato órfão, o
bloqueio permanece. Se não localizar o ID nem a unidade correspondente, registra
um veto temporário para o ID antigo sob o mesmo bloqueio usado na admissão, para
rejeitar uma entrega tardia. Não se recupera a saída nem se reenvia o comando.
O próximo comando exige confirmação e recebe um novo ID.

A recuperação requer a versão do supervisor que aceita a operação `retire`.
Publique a interface e a API e atualize separadamente o auxiliar da VPS pelo
instalador verificado. A interface não libera a execução se o auxiliar antigo
não reconhecer a operação. Não apague o histórico, os recibos nem o índice de
vetos durante a atualização.

### Compatibilidade enquanto o supervisor não estiver ativo

Se a API responder que a liberação exige o supervisor persistente, o
administrador pode **Encerrar acompanhamento e preparar um comando novo**.
A interface consulta a tarefa atual antes de liberar e recusa se a API
estiver indisponível ou indicar tarefa ativa ou não confirmada. Isso
limpa o editor, não reenvia nada, não apaga o ID do histórico e não
declara o resultado antigo conhecido. O próximo envio exige confirmação
e ID novo. Não repita manualmente o comando antigo: o modo temporário
não confirma processos que possam ter sobrevivido fora da API.
