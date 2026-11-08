import rateLimit from 'express-rate-limit';

// Limitador estrito para tentativas de login contra ataques de forca bruta
// Removido bypass de 127.0.0.1 para garantir protecao mesmo atras de Reverse Proxy (Nginx/Cloudflare)
export const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 20, // 20 tentativas por janela de 15 minutos por IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        error: 'Muitas tentativas de login a partir deste endereco IP. Por motivos de seguranca, tente novamente em 15 minutos.'
    }
});

// Limitador estrito para solicitacao de codigo OTP por WhatsApp/SMS
export const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 5, // Limite de 5 solicitacoes por IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        error: 'Limite de envio de codigos de seguranca excedido. Aguarde 15 minutos antes de solicitar um novo codigo.'
    }
});

// Limitador geral de requisicoes de API
export const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minuto
    max: 240, // 240 requisicoes por minuto
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        error: 'Taxa de requisicoes excedida. Por favor, aguarde alguns instantes.'
    }
});

