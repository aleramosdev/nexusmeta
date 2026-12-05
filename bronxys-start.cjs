'use strict';

const { spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { existsSync, rmSync, writeFileSync } = require('node:fs');

function initializeEnv() {
  if (!existsSync('.env')) {
    if (process.env.JWT_SECRET && process.env.ENCRYPTION_KEY) return;

    const dbFiles = [
      process.env.SQLITE_DB_PATH || './data/nexuswa.sqlite',
      process.env.SQLITE_UNIVERSAL_DB_PATH || './data/nexuswa_universal.sqlite',
    ];
    if ((process.env.DB_CLIENT && process.env.DB_CLIENT !== 'sqlite') || dbFiles.some(existsSync)) {
      throw new Error('Recupere o .env ou as chaves originais nas variáveis do painel para usar o banco existente.');
    }

    const lines = [
      '# Configuração privada gerada na primeira inicialização da BronxysHost.',
      'TZ=America/Sao_Paulo',
      'DB_CLIENT=sqlite',
      'ADMIN_INITIAL_USERNAME=admin',
    ];
    for (const name of ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'ENCRYPTION_KEY', 'ADMIN_INITIAL_PASSWORD']) {
      if (!process.env[name]) lines.push(name + '=' + randomBytes(32).toString('hex'));
    }

    writeFileSync('.env', lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
    console.log('[BronxysHost] .env privado criado. Consulte ADMIN_INITIAL_PASSWORD para o primeiro login.');
  }

  process.loadEnvFile('.env');
}

async function start() {
  if (Number(process.versions.node.split('.')[0]) < 24) {
    throw new Error('Selecione Node.js 24 ou superior no painel.');
  }

  process.chdir(__dirname);
  for (const file of ['package-lock.json', 'FE/package-lock.json', 'BE/index.ts', 'BD/schema.sql']) {
    if (!existsSync(file)) {
      throw new Error(`Arquivo ausente: ${file}. Envie o repositório completo e coloque este arquivo na raiz.`);
    }
  }

  initializeEnv();
  process.env.NODE_ENV = 'production';
  process.env.HOST = '0.0.0.0';
  process.env.PORT = process.env.SERVER_PORT || process.env.PORT || '3000';
  process.env.DB_CLIENT ||= 'sqlite';
  process.env.STRICT_PROD_SECRETS = 'true';

  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Configure SERVER_PORT ou PORT com a porta HTTP atribuída pelo painel.');
  }

  for (const key of ['JWT_SECRET', 'ENCRYPTION_KEY']) {
    const value = process.env[key]?.trim();
    if (!value || value.length < 32 || /^(your_|nexuswa_)/i.test(value)) {
      throw new Error(`Configure ${key} com um segredo aleatório de pelo menos 32 caracteres no painel ou no .env.`);
    }
  }

  const buildMarker = '.bronxys-build-ok';
  const buildFiles = ['node_modules/express/package.json', 'dist/BE/index.js', 'public/index.html'];
  if (process.env.BRONXYS_REBUILD === '1' || !existsSync(buildMarker) || !buildFiles.every(existsSync)) {
    rmSync(buildMarker, { force: true });
    const npmCommands = [
      ['ci', '--include=dev', '--no-audit', '--no-fund'],
      ['--prefix', 'FE', 'ci', '--include=dev', '--legacy-peer-deps', '--no-audit', '--no-fund'],
      ['run', 'build'],
    ];
    for (const args of npmCommands) {
      const result = spawnSync('npm', args, { stdio: 'inherit' });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        throw new Error(`npm ${args.join(' ')} falhou (${result.signal || result.status}).`);
      }
    }
    writeFileSync(buildMarker, '');
  }

  await import('./dist/BE/index.js');
}

start().catch((error) => {
  console.error('[BronxysHost]', error);
  process.exitCode = 1;
});
