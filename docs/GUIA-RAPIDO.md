# Painel VPS — guia rápido, sem termos técnicos

O objetivo do painel é permitir administrar uma VPS pequena hoje e vários sites, clientes e servidores no futuro. A interface deve falar a linguagem de quem quer colocar um site no ar, e deixar os detalhes técnicos para o administrador ou para o Codex.

## Interface Angular em migração

A prévia em `/angular/` já possui **Sites e apps**: criação desligada, consulta de limites e registros, início/parada/reinício, ajuste autorizado de limites e inatividade, e exclusão com confirmação. Apenas containers explicitamente gerenciados pelo Painel podem receber essas ações. Containers externos continuam somente para consulta. O caminho antigo de `/#apps` permanece disponível. O menu Angular não altera a autorização do backend nem a publicação real dos sites.

## O que posso fazer hoje

**Visão geral:** acompanhar a utilização da VPS, os projetos e os containers de todo o servidor. Um projeto parado não impede o acesso ao painel.

**Sites e apps:** criar uma aplicação a partir de uma imagem já autorizada na VPS, definir limites de memória e processamento, iniciar, parar, reiniciar e ver registros. A aplicação começa **desligada**, sem domínio público. Neste protótipo há um limite de **8 aplicações**; ele ainda não é um gerenciador de clientes em larga escala.

**Projetos GitHub:** associar uma aplicação existente ao repositório do seu código e acompanhar as versões geradas pelo workflow autorizado. Builds e imagens têm etapas de verificação; isto não equivale a um deploy totalmente automático.

**Endereços:** preparar um endereço como `loja.apps.analysepro.com`, a partir do nome da aplicação e da zona liberada pelo administrador. **Preparar ou reservar não significa colocar na internet**. Por enquanto, o administrador precisa configurar DNS, HTTPS e atualização do servidor de endereços.

**Publicações:** acompanhar o histórico das aplicações por projeto. Para conferir a imagem atual ou os registros, abra a aplicação em **Sites e apps**. Os controles de compatibilidade de instalações antigas só aparecem quando habilitados pelo administrador.

## Exemplo: quero hospedar o site de uma loja

1. Entre em **Sites e apps** e escolha **Criar aplicação**. Dê um nome como `loja-exemplo` e selecione o modelo já aprovado no servidor. Caso o botão esteja desativado, ainda falta o administrador liberar essa função na VPS.
2. Ajuste a memória e o processamento. Use os valores iniciais se não souber qual escolher; aumente somente quando houver motivo.
3. Clique em **Iniciar**. **Ver registros** ajuda a entender se o programa falhou.
4. Use **Ligar ao GitHub** se o código estiver em um repositório. As atualizações dependem do workflow de build e das verificações.
5. Clique em **Escolher endereço**. Confira o endereço mostrado na tela, indique a porta que o programa realmente usa (por exemplo 3000) e clique em **Reservar endereço**.
6. A tela informa quando o endereço está **apenas reservado**. Ele só ficará acessível publicamente após ativar DNS/HTTPS e o servidor de endereços. O painel ainda não faz isso sozinho.

### Traduzindo algumas palavras

| Na tela | O que significa |
| --- | --- |
| Aplicação / container | Um programa ou site rodando separado dos demais na VPS |
| Imagem / modelo | O pacote pronto com os arquivos do programa que o servidor pode iniciar |
| Memória (RAM) | Quanto espaço o programa pode usar enquanto está funcionando |
| Processamento (CPU) | Quanto do processador o programa pode usar |
| Porta | Número que o programa usa para receber pedidos dentro do servidor. Não é a porta da sua casa |
| Endereço / domínio | O link que as pessoas vão usar para abrir seu site |
| Publicação / deploy | Colocar uma nova versão do programa no servidor |
| Registros / logs | Mensagens para descobrir por que o programa parou ou não abriu |
| Backup | Uma cópia que ajuda a voltar atrás caso algo dê errado |

## O que o painel ainda NÃO faz sozinho

Ainda não é possível hospedar domínios personalizados arbitrários de clientes, emitir certificados e ativar uma rota pública em um clique. Não há um fluxo completo de cobrança e isolamento para cada cliente, escala automática entre várias VPS, volumes persistentes gerenciados pela interface ou deploy totalmente automático. **Não ofereça esses recursos como prontos**.

A lista de implementação para o Codex está em [TAREFAS-CODEX.md](TAREFAS-CODEX.md). As instruções técnicas de administração permanecem em [domain-routing.md](domain-routing.md) e [docker-executor.md](docker-executor.md).

## Princípio para as próximas versões

A primeira tela mostra: **o que quero fazer?**, **quais dados preciso preencher?** e **isso já está no ar ou falta algo?**. Os detalhes internos (Docker, Caddy, GHCR, DNS-01, redes e comandos) ficam em **Avançado**, com explicação clara. Nenhum botão deve declarar publicado ou ativo sem confirmação real do servidor e de uma verificação externa.

## Navegação por objetivo (operadores e agentes)

Na Visão geral, abra **O que você quer fazer?** e busque por termos como `erro 502`, `memória`, `PostgreSQL` ou `GitHub`. Quatro atalhos principais aparecem inicialmente; a opção **Mostrar todas as ferramentas** amplia o catálogo. Cada resultado informa o destino, o próximo passo e um link para a área existente. Nas outras páginas, o mesmo guia pode ser expandido. Os links só navegam; nenhum comando ou publicação é disparado. A autenticação administrativa e as confirmações existentes continuam obrigatórias. Após um 502 no Terminal, consulte a mesma tarefa em vez de executar outra vez.

## Recuperar tarefa após erro de sessão

Se a API devolver 502, o Painel bloqueia a área administrativa: isso não significa sessão expirada ou tarefa interrompida. Clique em **Verificar sessão**. Quando a sessão for confirmada, clique em **Retomar última tarefa** na tela atual ou no Terminal VPS. O navegador só conserva metadados limitados e o identificador; o Terminal consulta a saída original na API. Nenhum comando é reenviado. Se a sessão tiver terminado, faça login primeiro. Se a tarefa não for encontrada, não repita o comando sem verificação externa. A recuperação após reinício da API depende do supervisor persistente instalado e da retenção.

Quando a sessão não puder ser confirmada, o Painel também fará novas consultas GET de sessão a cada 15, 30 e no máximo 60 segundos enquanto a aba estiver visível. Isso não faz login nem executa comandos. Para comunicar uma falha, abra **Diagnóstico da conexão** e clique em **Copiar diagnóstico**. O relatório contém somente horário UTC, status HTTP, código conhecido e Ray ID quando disponível; nenhum dado de tarefa ou credencial.

### Consultar outros IDs com o Terminal bloqueado

Em **Terminal VPS**, o cartão **Bloqueio de novas execuções** indica o ID pendente. Em **Execuções recentes (identificadores)** escolha outro ID para ver a saída em modo somente leitura. O acompanhamento original continua independente. **Retomar última tarefa** ou **Voltar ao acompanhamento atual** volta ao ID pendente; a recarga também volta a ele. Nenhuma consulta de histórico libera ou substitui o bloqueio. HTTP 404 indica tarefa não localizada (não confirma expiração); 410 confirma expiração; 502/timeout indica falha de conexão. Só a confirmação do estado do ID original ou a verificação externa já prevista pode resolver a incerteza.

### Recibo de tarefa na VPS

Com supervisor persistente atualizado, o acompanhamento e histórico mostram recibo de ID, estado confirmado, data/hora, código de saída e saída filtrada. Retenção: uma hora após finalizar, até 12 tarefas, limpeza pelo timer existente a cada 15 minutos. O recibo conserva apenas marcadores fixos permitidos (por exemplo OK, PASS, FAIL, recibo-ok); texto arbitrário é omitido, pois pode conter segredos sem formato reconhecível. A saída original administrativa preexistente não é um recibo e continua com retenção transitória. Se a conexão cair, o último estado confirmado não prova que a tarefa continua rodando. Não reenvie enquanto houver incerteza. A instalação do helper atualizado e ativação persistente exigem homologação na VPS, separada dos testes.

Se o navegador perder o histórico, abra **Retomar última tarefa** mesmo em um navegador novo. No **Terminal VPS**, use **Localizar última tarefa no servidor**. A consulta é somente GET, recupera o ID existente e nunca reenvia o comando. Se localizar outro ID enquanto o original está pendente, o novo aparece somente em leitura. Se o servidor não localizar uma tarefa, isso não confirma que um comando anterior terminou; não o repita sem confirmação.

### CI local ao vivo
Em Publicações, consulte CI local ao vivo — Asset Forge 2D. É uma visão somente leitura do worker independente: abra uma tentativa para ver etapas, logs filtrados e resumo. O estado anterior permanece identificado durante falha de conexão; um commit sem execução registrada não passou. Não confundir com GitHub Actions. A projeção v2 ainda precisa de homologação e implantação autorizadas na VPS.

### Git próprio na VPS (em desenvolvimento)

Primeira fase: Git privado para guardar código, clonar, enviar commits e consultar versões sem GitHub. Ainda não há tela nem repositórios ativos na VPS. A instalação e validação do SSH são separadas; não troque os remotos atuais. Veja [Git próprio — fase 1](../operations/local_git/README.md).
