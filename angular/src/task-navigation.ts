/** Read-only navigation catalog. Every route already exists in the authenticated shell. */
export type PanelTaskRoute='overview'|'containers'|'apps'|'projects'|'terminal'|'deployments'|'agents'|'infrastructure'|'database'|'revisions'|'domains'|'traffic'|'secrets'|'settings'|'training';
export type PanelTask={route:PanelTaskRoute;label:string;description:string;keywords:string;next:string};
export const PANEL_TASKS:readonly PanelTask[]=[
 {route:'terminal',label:'Recuperar ou executar tarefa SSH',description:'Terminal VPS: consultar o mesmo ID, saída e último estado confirmado.',keywords:'502 timeout erro conexão comando linux bash script shell histórico logs dot reconectar',next:'Confira a execução anterior antes de confirmar um novo comando.'},
 {route:'containers',label:'Consultar containers e serviços',description:'Ver estado, projeto e imagem do inventário da VPS.',keywords:'docker ps serviço container processo rodando parado',next:'Use o filtro de projeto; estado desconhecido não significa parado.'},
 {route:'overview',label:'Ver saúde e capacidade da VPS',description:'Consultar memória, CPU, disco e alertas de capacidade.',keywords:'ram memória cpu disco status saúde recursos espaço',next:'Confira o horário da última leitura antes de concluir.'},
 {route:'projects',label:'Encontrar projetos e repositórios',description:'Projetos GitHub: localizar repositórios e vínculos de aplicações.',keywords:'github repo repositório branch projeto terrania a7 lan house softload',next:'Escolha o repositório ou vínculo cadastrado; confira nome e branch.'},
 {route:'deployments',label:'Consultar CI e publicações',description:'Publicações: consultar workflows, verificações e evidências de implantação.',keywords:'ci deploy actions build testes release publicação workflow',next:'Diferencie resultado de CI de implantação confirmada na VPS.'},
 {route:'apps',label:'Administrar sites e aplicações',description:'Sites e apps: consultar aplicações gerenciadas, registros e controles autorizados.',keywords:'site app aplicação logs registros reiniciar parar iniciar',next:'Abra a aplicação correta e revise qualquer confirmação antes de alterar.'},
 {route:'agents',label:'Acompanhar agentes e operações',description:'Agentes Codex: consultar operações e monitoramento disponíveis.',keywords:'codex agente worker tarefa fila execução',next:'Use os estados retornados pelo serviço; não presuma conclusão.'},
 {route:'training',label:'Acompanhar treinamento de modelos',description:'Asset Data Forge e Asset Forge 2D: fila, datasets e checkpoints.',keywords:'treino treinamento modelo loss pesos dataset imagem colab checkpoint',next:'Selecione a fonte e confira o horário da leitura. Não repita tarefas após uma falha de conexão.'},
 {route:'database',label:'Consultar PostgreSQL',description:'Acessar a área de administração de bancos de dados.',keywords:'postgres postgresql sql database banco tabela',next:'Confira o banco selecionado antes de qualquer alteração.'},
 {route:'infrastructure',label:'Consultar clusters e MCP',description:'Ver integrações de infraestrutura disponíveis no painel.',keywords:'mcp cluster servidor ferramenta integração',next:'Confirme a configuração e o estado informado.'},
 {route:'revisions',label:'Ver revisões e espaço',description:'Consultar imagens antigas e espaço ocupado.',keywords:'revisão disco limpeza imagem docker espaço',next:'Consulte o relatório antes de confirmar uma limpeza.'},
 {route:'domains',label:'Consultar domínios e HTTPS',description:'Ver endereços e estados de publicação.',keywords:'dns https ssl domínio certificado url',next:'Reserva de endereço não confirma publicação.'},
 {route:'traffic',label:'Consultar tráfego e recursos',description:'Ver as métricas de tráfego e utilização disponíveis.',keywords:'rede consumo tráfego transferência métricas',next:'Confira a origem e o horário das métricas.'},
 {route:'secrets',label:'Administrar chaves e segredos',description:'Abrir a área protegida de configuração de segredos.',keywords:'token chave credencial segredo secret',next:'Nunca copie segredos para chats, comandos ou relatórios.'},
 {route:'settings',label:'Configurar acesso administrativo',description:'Abrir as configurações da conta administrativa.',keywords:'login senha conta sessão acesso',next:'Use somente os controles existentes e as confirmações exigidas.'}
];
const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function findPanelTasks(query:string):readonly PanelTask[]{
 const tokens=normalize(query.slice(0,120)).split(/\s+/).filter(Boolean);
 return PANEL_TASKS.filter(task=>{
  const searchable=normalize([task.label,task.description,task.keywords,task.route].join(' '));
  return tokens.every(token=>searchable.includes(token));
 });
}
