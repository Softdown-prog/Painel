/**
 * The panel API contract is JSON. Never expose an upstream HTML error page,
 * Cloudflare challenge, or the literal JSON parser exception to the user.
 * HTTP errors with legitimate JSON are still passed to the caller.
 */
export async function readPanelApiObject(response: Response): Promise<Record<string, unknown>> {
  const contentType = response.headers.get('content-type') ?? '';
  const status = response.status;
  if (!/^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(contentType)) {
    throw new Error(
      'A API da VPS devolveu uma página ou resposta inesperada (HTTP ' + status +
      '). Verifique a conexão Cloudflare ↔ VPS e a rota /api/session. Nenhuma sessão foi confirmada.'
    );
  }
  let value: unknown;
  try { value = await response.json(); }
  catch {
    throw new Error(
      'A API da VPS devolveu JSON inválido (HTTP ' + status +
      '). Verifique a conexão com a VPS e tente verificar a sessão novamente.'
    );
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('A API da VPS devolveu um objeto JSON inesperado (HTTP ' + status + ').');
  }
  return value as Record<string, unknown>;
}

/** Never infer logout from a non-success response on the session route. The
 * actual VPS API returns HTTP 200 with explicit authentication booleans. */
export function sessionHttpFailure(status:number,data:Record<string,unknown>):string{
 const messages:Record<string,string>={
  EDGE_NOT_CONFIGURED:'Configuração de conexão do Pages ausente ou inválida.',
  UPSTREAM_ACCESS:'A conexão privada não foi autorizada; confira Cloudflare Access e as credenciais da integração.',
  UPSTREAM_TIMEOUT:'A resposta da origem excedeu o prazo; a etapa exata ainda não foi confirmada.',
  UPSTREAM_UNAVAILABLE:'A origem não respondeu corretamente; ainda não se sabe se a falha está no encaminhamento ou na API.',
  UPSTREAM_INVALID_RESPONSE:'A origem respondeu fora do contrato JSON da API.',
  API_UNAVAILABLE:'O gateway web da VPS não conseguiu alcançar a API interna.'
 };
 const code=typeof data['code']==='string'&&Object.hasOwn(messages,data['code'])?data['code']:null;
 const upstream=data['upstreamStatus'];
 return 'Consulta /api/session falhou (HTTP '+status+'). '+(code?messages[code]+' Código: '+code+'.':'A resposta não confirmou o estado da sessão.')+
  (typeof upstream==='number'&&Number.isInteger(upstream)&&upstream>=100&&upstream<=599?' HTTP da origem: '+upstream+'.':'');
}
