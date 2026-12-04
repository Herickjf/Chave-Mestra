import { ApiError } from '../api/client';
export const errorText = (error: unknown) =>
  error instanceof ApiError
    ? error.status === 429 && error.retryAfter !== undefined
      ? `Muitas tentativas. Tente novamente em ${error.retryAfter} segundos.`
      : ({
          0: 'Falha de rede. Tente novamente.',
          401:
            error.code === 'unauthorized'
              ? 'Sua sessão expirou. Entre novamente.'
              : 'E-mail ou senha incorretos.',
          403: 'Não foi possível acessar este item.',
          404: 'Item não encontrado.',
          409: 'Conflito de versão. Recarregue o item.',
          429: 'Muitas tentativas. Aguarde alguns minutos.',
        }[error.status] ?? 'Não foi possível concluir a ação.')
    : error instanceof Error
      ? error.message
      : 'Ocorreu um erro.';
