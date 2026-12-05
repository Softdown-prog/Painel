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

Homologar a prova em host real com saúde de serviços antes/depois. Depois integrar um adaptador específico ao receiver existente, com autorização OIDC/ambiente protegido, idempotência, auditoria persistente, status e admissão compartilhada com builds. Nenhuma entrada de shell, path livre, imagem livre ou acesso Docker no frontend. Só então habilitar operação canônica de sprites com fontes fixas, staging e artefatos. Não autorizar automaticamente por criar issue. MCP V1 continua leitura local.

## Evidência

Imagem CH homologada: [run 47536412863](https://github.com/Softdown-prog/Ch_blender/actions/runs/47536412863), smoke inicial [47535772093](https://github.com/Softdown-prog/Ch_blender/actions/runs/47535772093). Testes desta branch simulam Docker e validam comandos, admissão, falhas e limpeza. CI não comprova execução real na VPS. Sem deploy/merge automático.

## Ponte GitHub → receptor (segunda fatia, desabilitada)

O workflow manual `vps-ch-blender.yml` aceita exclusivamente check, probe e status. Usa o mesmo SSH com host key fixa, OIDC e forced-command já existentes; somente main, ator autorizado e ambiente dedicado `vps-ch-blender`. Antes de habilitar, criar o ambiente com revisores obrigatórios e impedir bypass quando disponível. O claim de ambiente não comprova que há revisores. Política de exemplo disabled. Instalação root-owned e ativação da política precisam de revisão independente; nenhum instalador ou mudança do host nesta fatia. Não copiar política de exemplo por cima da real.

Após instalação e habilitação autorizadas: Actions > CH Blender - approved VPS capacity probe > Run workflow, branch main. Check não altera Docker. Probe exige confirmação literal RUN:ch-blender-probe e continua bloqueado sem imagem/capacidade. Status recebe o número de run anterior e consulta recibo do mesmo ator. A identidade do pedido é exatamente runId-ch_blender-infrastructure (sem tentativa), com reserva persistente do broker e digest dos argumentos. Repetir a mesma execução devolve recibo, não renderiza novamente; mudar argumentos com mesma identidade é rejeitado. Novo run é novo pedido. Recibo sem resultado é indeterminado e exige revisão, nunca reexecução automática. Status usa o lock do broker e pode estar indisponível enquanto outra operação infrastructure está ativa. Falha/bloqueio do probe tem exitCode 1; status recorded confirma consulta, não aprovação do probe anterior. Sem envio de logs brutos. Não autoriza render real nem importa imagem. CI simulado não equivale a VPS instalada.
