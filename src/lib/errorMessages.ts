export interface TranslatedError {
  title: string;
  description: string;
  actionHint: string;
  fullMessage: string;
}

interface ParsedFirestoreJson {
  error?: string;
  operationType?: string;
  path?: string | null;
  authInfo?: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

function describeResourceFromPath(path?: string | null): string {
  if (!path) return 'os dados';
  if (path.includes('/participants')) return 'os participantes';
  if (path.includes('/categories')) return 'as categorias';
  if (path.includes('/expenses')) return 'as despesas';
  if (path.includes('/payments')) return 'os pagamentos';
  if (path.startsWith('divisions')) return 'esta divisão';
  if (path.startsWith('users')) return 'suas preferências de conta';
  return 'os dados';
}

function describeOperation(op?: string): string {
  switch (op) {
    case 'create':
      return 'criar';
    case 'update':
      return 'atualizar';
    case 'delete':
      return 'excluir';
    case 'list':
    case 'get':
      return 'carregar';
    case 'write':
      return 'salvar';
    default:
      return 'processar';
  }
}

export function translateAppError(
  err: unknown,
  fallbackAction = 'salvar os dados'
): TranslatedError {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  let parsed: ParsedFirestoreJson | null = null;
  if (rawMessage.trim().startsWith('{')) {
    try {
      parsed = JSON.parse(rawMessage) as ParsedFirestoreJson;
    } catch {
      parsed = null;
    }
  }

  const innerText = (parsed?.error || rawMessage).toLowerCase();
  const resource = describeResourceFromPath(parsed?.path);
  const opVerb = describeOperation(parsed?.operationType);

  // 1. Quota exceeded
  if (innerText.includes('quota exceeded') || innerText.includes('resource-exhausted')) {
    const description = 'O limite diário gratuito de operações no banco de dados foi atingido.';
    const actionHint =
      'Aguarde a renovação automática do limite (no próximo dia) e tente novamente.';
    return {
      title: 'Limite diário atingido',
      description,
      actionHint,
      fullMessage: `${description} ${actionHint}`,
    };
  }

  // 2. Offline / network
  if (
    innerText.includes('client is offline') ||
    innerText.includes('network-request-failed') ||
    innerText.includes('unavailable') ||
    innerText.includes('failed to fetch')
  ) {
    const description = 'Não foi possível conectar ao servidor para concluir a operação.';
    const actionHint = 'Verifique sua conexão com a internet e tente novamente.';
    return {
      title: 'Sem conexão com o servidor',
      description,
      actionHint,
      fullMessage: `${description} ${actionHint}`,
    };
  }

  // 3. Auth / Session / Unverified email / Permissions
  if (
    innerText.includes('missing or insufficient permissions') ||
    innerText.includes('permission-denied') ||
    innerText.includes('permission_denied')
  ) {
    if (parsed?.authInfo && !parsed.authInfo.userId) {
      const description = 'Sua sessão foi desconectada antes de concluir esta ação.';
      const actionHint = 'Entre novamente com sua conta Google e tente de novo.';
      return {
        title: 'Sessão não conectada',
        description,
        actionHint,
        fullMessage: `${description} ${actionHint}`,
      };
    }

    if (parsed?.authInfo && parsed.authInfo.emailVerified === false) {
      const description =
        'O e-mail da sua conta Google ainda não consta como verificado para gravar dados.';
      const actionHint =
        'Confirme a verificação do seu e-mail no Google, saia da conta e entre novamente.';
      return {
        title: 'E-mail não verificado',
        description,
        actionHint,
        fullMessage: `${description} ${actionHint}`,
      };
    }

    const description = `Não foi possível ${opVerb} ${resource} porque o servidor negou a permissão ou algum campo ultrapassou o formato esperado.`;
    const actionHint =
      'Confira se todos os campos estão preenchidos corretamente, recarregue a página (F5) ou saia e entre novamente com sua conta Google.';
    return {
      title: 'Ação não autorizada pelo servidor',
      description,
      actionHint,
      fullMessage: `${description} ${actionHint}`,
    };
  }

  // 4. Google Sign-In popup errors
  if (innerText.includes('popup-closed-by-user') || innerText.includes('cancelled-popup-request')) {
    const description = 'A janela de login do Google foi fechada antes da confirmação.';
    const actionHint = 'Clique novamente em "Entrar com Google" e conclua o acesso.';
    return {
      title: 'Login cancelado',
      description,
      actionHint,
      fullMessage: `${description} ${actionHint}`,
    };
  }

  if (innerText.includes('popup-blocked')) {
    const description = 'O navegador bloqueou a janela de login do Google.';
    const actionHint = 'Permita pop-ups para este site no seu navegador e tente novamente.';
    return {
      title: 'Pop-up bloqueado',
      description,
      actionHint,
      fullMessage: `${description} ${actionHint}`,
    };
  }

  // 5. Not found
  if (innerText.includes('not-found') || innerText.includes('no document to update')) {
    const description = 'Este registro não foi encontrado — ele pode ter sido removido.';
    const actionHint = 'Volte ao painel principal ou recarregue a página para atualizar os dados.';
    return {
      title: 'Item não encontrado',
      description,
      actionHint,
      fullMessage: `${description} ${actionHint}`,
    };
  }

  // 6. Invalid argument / precondition
  if (innerText.includes('invalid-argument') || innerText.includes('failed-precondition')) {
    const description = 'Um ou mais valores informados não são aceitos pelo sistema.';
    const actionHint = 'Revise textos, datas e valores digitados e tente salvar novamente.';
    return {
      title: 'Dados inválidos',
      description,
      actionHint,
      fullMessage: `${description} ${actionHint}`,
    };
  }

  // 7. If message is already clean Portuguese (not JSON and not raw Firebase English), keep it helpful
  const looksTechnical =
    rawMessage.trim().startsWith('{') ||
    innerText.includes('firebase') ||
    innerText.includes('firestore') ||
    innerText.includes('auth/') ||
    innerText.includes('error:');

  if (rawMessage && !looksTechnical) {
    return {
      title: 'Não foi possível concluir a ação',
      description: rawMessage,
      actionHint: 'Confira os dados informados e tente novamente.',
      fullMessage: rawMessage,
    };
  }

  const description = `Ocorreu um problema inesperado ao ${fallbackAction}.`;
  const actionHint =
    'Verifique sua conexão, recarregue a página e tente novamente. Se continuar, saia e entre novamente na conta.';
  return {
    title: 'Erro ao processar solicitação',
    description,
    actionHint,
    fullMessage: `${description} ${actionHint}`,
  };
}

export function formatFriendlyError(err: unknown, fallbackAction = 'salvar os dados'): string {
  return translateAppError(err, fallbackAction).fullMessage;
}
