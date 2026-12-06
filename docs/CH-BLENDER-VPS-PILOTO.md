# Piloto: GitHub Actions → CH Blender na VPS

## Evidência de partida

- O preview do ipê-amarelo ([run 47687203247](https://github.com/Softdown-prog/Ch_blender/actions/runs/47687203247)) executou o render no runner hospedado `ubuntu-24.04`.
- O container existente `ch-blender-render` executou pelo Painel o smoke CPU de 480 × 480 em 29,8 s, Blender 5.3.0, recibo `CH_TERRANIA_VPS_SMOKE_V1` com `status=pass` e saída 0. Isso não demonstra o trajeto via Actions. A revisão da imagem da VPS não é o digest fixado naquele preview.
- No checkout de referência do Painel, 58 testes `test_ch_blender_*.py` passaram sem tocar a VPS.

## Limites de segurança

O broker atual só autoriza `ch_blender` vindo do workflow manual do Painel na main, ambiente protegido `vps-ch-blender`, ator autorizado e política do host habilitada. A opção `probe` atual usa outro container temporário; não é prova de reúso. A fila local e o catálogo atuais são de planejamento, sem autorização de execução. Não afrouxar a validação de OIDC nem colocar credenciais, socket Docker ou runner da VPS ao alcance de PRs públicos.

## Próxima implementação, em branch de teste

1. Preparar e testar offline uma única operação nominal para smoke reutilizando `ch-blender-render`. Não aceitar shell, scripts de PR, caminhos, IDs de container ou imagens enviados pelo chamador. Não executar na VPS nesta branch. Nenhuma mudança de runners, política, ambiente ou produção.
2. Exigir identidade e digest/imagem confiáveis, isolamento e limites já existentes, ausência de jobs concorrentes, trava compartilhada com o atualizador ou uma janela comprovada, disco/memória suficientes e encerramento limitado somente ao teste iniciado. Sem pull, create, rm ou restart de serviços. Não tocar no container anterior, em outros runners, redes, volumes ou bancos.
3. Preservar o workflow manual protegido. Manter `runs-on: ubuntu-24.04` no job que solicita e valida o recibo; o Blender, não o job inteiro, executa na VPS. Acrescentar testes negativos para origem indevida, concorrência, imagem divergente e recibo ausente, antigo ou incompatível.
4. Antes da ativação, entregar diff, testes, backup, rollback e plano de aprovação. Após aprovação separada, disparar o teste uma vez pelo workflow protegido; comparar ID da execução, referência e digest, início/fim, status do container, SHA-256 do PNG e recibo do host. Não publicar saída bruta. Só declarar sucesso se Actions **e** VPS concordarem.
5. O ipê-amarelo vem depois: cadastrar somente uma receita/entrada por referência imutável e artefatos explicitamente permitidos. Não ligar automaticamente push, PR ou fallback à VPS. Não substituir o workflow atual até o piloto ser aprovado.
