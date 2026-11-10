const configuredJwtSecret = process.env.JWT_SECRET?.trim();

if (!configuredJwtSecret || configuredJwtSecret.length < 32) {
    throw new Error('JWT_SECRET deve ser configurado com pelo menos 32 caracteres.');
}

export const JWT_SECRET = configuredJwtSecret;
