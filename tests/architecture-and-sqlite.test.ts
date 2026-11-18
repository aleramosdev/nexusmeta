import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SqliteAdapter } from '../BD/adapters/SqliteAdapter.js';
import { setDatabaseAdapterOverride } from '../BD/connection.js';
import { globalErrorHandler } from '../BE/middlewares/http.middleware.js';
import { supportIdempotency } from '../BE/middlewares/idempotency.middleware.js';
import { economyRepository } from '../BE/repositories/economyRepository.js';
import { inboxRepository } from '../BE/repositories/inboxRepository.js';
import { maskPiiInText, maskPiiObject } from '../BE/services/audit/logger.js';
import { cryptoService } from '../BE/services/security/cryptoService.js';
import { CircuitBreaker, CircuitOpenError } from '../BE/shared/resilience/httpResilience.js';

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

describe('Clean Architecture Boundaries, Dual DB (SQLite Real), Idempotência & Pilares', () => {
  let sqliteAdapter: SqliteAdapter;

  beforeAll(async () => {
    sqliteAdapter = new SqliteAdapter({ mainPath: ':memory:', universalPath: ':memory:' });
    await sqliteAdapter.ensureDatabasesReady();

    const ddl = fs.readFileSync(path.resolve(process.cwd(), 'BD/schema.sqlite.sql'), 'utf-8');
    const statements = ddl
      .replace(/--[^\r\n]*/g, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const st of statements) {
      await sqliteAdapter.exec(st);
    }

    const univDdl = fs.readFileSync(path.resolve(process.cwd(), 'BD/universalSchema.sqlite.sql'), 'utf-8');
    const uStatements = univDdl
      .replace(/--[^\r\n]*/g, '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const st of uStatements) {
      await sqliteAdapter.universalExec(st);
    }

    setDatabaseAdapterOverride(sqliteAdapter);
  });

  afterAll(() => {
    setDatabaseAdapterOverride(null);
  });

  it('1. Garante 0 imports de SQL/BD em controllers, middlewares, routes e services e 100% validateRequest nas rotas', () => {
    const root = process.cwd();
    const guardedDirs = ['BE/controllers', 'BE/middlewares', 'BE/routes', 'BE/services'];
    const illegalImports: string[] = [];

    for (const rel of guardedDirs) {
      for (const file of collectTsFiles(path.join(root, rel))) {
        const content = fs.readFileSync(file, 'utf-8');
        if (
          /from\s+['"][^'"]*BD\/connection/.test(content) ||
          /from\s+['"]mysql2/.test(content) ||
          /from\s+['"]node:sqlite/.test(content)
        ) {
          illegalImports.push(path.relative(root, file));
        }
      }
    }
    expect(illegalImports).toEqual([]);

    const routeFiles = collectTsFiles(path.join(root, 'BE/routes'));
    expect(routeFiles.length).toBeGreaterThanOrEqual(20);
    const unvalidated: string[] = [];

    for (const rf of routeFiles) {
      const content = fs.readFileSync(rf, 'utf-8');
      const calls = content.match(/router\.(get|post|put|patch|delete)\s*\([\s\S]*?\);/g) || [];
      for (const block of calls) {
        if (!block.includes('validateRequest(')) {
          unvalidated.push(`${path.basename(rf)}: ${block.slice(0, 60)}`);
        }
      }
    }
    expect(unvalidated).toEqual([]);
  });

  it('2. Opera CRUD real em SQLite (:memory:), atomicidade ACID rollback e renovação transacional de aluguel', async () => {
    const okHealth = await sqliteAdapter.testConnection();
    expect(okHealth).toBe(true);

    const tenantId = '11111111-1111-4111-8111-111111111111';
    const groupJid = '120363000123456@g.us';
    const memberJid = '5511999990001@s.whatsapp.net';

    await sqliteAdapter.exec(
      `INSERT INTO users (id, username, email, password_hash, name, role, tenant_id, is_active)
       VALUES (?, ?, ?, ?, ?, 'TENANT_OWNER', ?, 1)`,
      ['u-sqlite-1', 'sqlite_owner', 'sqlite@nexuswa.com.br', 'hash', 'Owner SQLite', tenantId]
    );
    await sqliteAdapter.exec(
      `INSERT INTO tenants (id, owner_user_id, name, plan_id, subscription_status)
       VALUES (?, ?, ?, 'pro', 'ACTIVE')`,
      [tenantId, 'u-sqlite-1', 'Tenant SQLite']
    );

    const userId = await economyRepository.insertUser({
      tenantId,
      groupJid,
      memberJid,
      memberName: 'Alice',
      maxEnergy: 100,
    });
    await economyRepository.setWallet(userId, 500);

    // Transacao composta que falha no meio deve sofrer ROLLBACK integral (saldo continua 500)
    await expect(
      economyRepository.transaction(async (tx) => {
        await economyRepository.setWallet(userId, 100, tx);
        throw new Error('Falha simulada no UnitOfWork');
      })
    ).rejects.toThrow('Falha simulada');

    const afterRollback = await economyRepository.findUser(tenantId, groupJid, memberJid);
    expect(Number(afterRollback?.wallet)).toBe(500);

    // Inventario e Mercado atomicos
    await economyRepository.addInventoryItem({
      tenantId,
      groupJid,
      memberJid,
      itemId: 'espada_dragao',
      itemName: 'Espada Dragão',
      category: 'rpg',
      quantity: 2,
    });
    const inv = await economyRepository.findInventoryItemByKeyOrName(tenantId, groupJid, memberJid, 'Espada Dragão');
    expect(Number(inv?.quantity)).toBe(2);

    // Inbox & Rental History reais no SQLite
    await inboxRepository.insertInboxMessage({
      tenantId,
      chatJid: memberJid,
      senderJid: memberJid,
      senderName: 'Alice',
      direction: 'IN',
      isDm: true,
      messageText: 'Olá no privado!',
    });
    expect(await inboxRepository.countUnreadInboxMessages(tenantId)).toBe(1);

    const rentalRes = await inboxRepository.renewGroupRentalTx({
      tenantId,
      groupJid,
      groupName: 'Grupo SQLite',
      amount: 45,
      daysAdded: 30,
      provider: 'mercadopago',
      renewedBy: 'teste_acid',
    });
    expect(rentalRes.newExpiresAt).toBeTruthy();
    const history = await inboxRepository.listGroupRentalHistory(tenantId, groupJid, 10);
    expect(history.length).toBe(1);
    expect(Number(history[0].amount)).toBe(45);
  });

  it('3. Garante Idempotency Key (replay 200 e conflito 409) no SQLite real', async () => {
    const app = express();
    app.use(express.json());
    let executions = 0;

    app.post(
      '/api/test-idem',
      (req, _res, next) => {
        (req as any).effectiveTenantId = '11111111-1111-4111-8111-111111111111';
        next();
      },
      supportIdempotency({ required: true }),
      (_req, res) => {
        executions += 1;
        res.status(201).json({ ok: true, count: executions });
      }
    );
    app.use(globalErrorHandler);

    // Falta chave quando required=true -> 400
    const missingRes = await request(app).post('/api/test-idem').send({ amount: 10 });
    expect(missingRes.status).toBe(400);

    const r1 = await request(app)
      .post('/api/test-idem')
      .set('Idempotency-Key', 'key-abc-12345')
      .send({ amount: 99 });
    expect(r1.status).toBe(201);
    expect(r1.body.count).toBe(1);

    // Replay identico -> nao executa novamente
    const r2 = await request(app)
      .post('/api/test-idem')
      .set('Idempotency-Key', 'key-abc-12345')
      .send({ amount: 99 });
    expect(r2.status).toBe(201);
    expect(r2.headers['x-idempotent-replay']).toBe('true');
    expect(r2.body.count).toBe(1);
    expect(executions).toBe(1);

    // Mesma chave com payload divergente -> 409 Conflict
    const rConflict = await request(app)
      .post('/api/test-idem')
      .set('Idempotency-Key', 'key-abc-12345')
      .send({ amount: 250 });
    expect(rConflict.status).toBe(409);
  });

  it('4. Circuit Breaker abre após falhas consecutivas e recupera em HALF_OPEN -> CLOSED', async () => {
    vi.useFakeTimers();
    const cb = new CircuitBreaker('test-external', {
      failureThreshold: 2,
      resetTimeoutMs: 5000,
      halfOpenMaxCalls: 1,
    });

    await expect(cb.execute(async () => { throw new Error('timeout 1'); })).rejects.toThrow();
    expect(cb.state).toBe('CLOSED');

    await expect(cb.execute(async () => { throw new Error('timeout 2'); })).rejects.toThrow();
    expect(cb.state).toBe('OPEN');

    await expect(cb.execute(async () => 'never')).rejects.toThrow(CircuitOpenError);

    vi.advanceTimersByTime(5500);
    const recovered = await cb.execute(async () => 'recovered');
    expect(recovered).toBe('recovered');
    expect(cb.state).toBe('CLOSED');
    vi.useRealTimers();
  });

  it('5. Criptografia enc:v2 HKDF e mascaramento completo de PII/credenciais nos logs', () => {
    const rawKey = 'AIzaSyDummyKey_9988776655_Teste';
    const enc = cryptoService.encrypt(rawKey)!;
    expect(enc.startsWith('enc:v2:')).toBe(true);
    expect(enc).not.toContain(rawKey);
    expect(cryptoService.decrypt(enc)).toBe(rawKey);

    const maskedText = maskPiiInText('CPF 123.456.789-00 email joao.silva@gmail.com Authorization Bearer secreto_123');
    expect(maskedText).toContain('123.***.***-00');
    expect(maskedText).toContain('j***@gmail.com');
    expect(maskedText).toContain('Bearer [REDACTED]');
    expect(maskedText).not.toContain('secreto_123');

    const maskedObj = maskPiiObject({
      cpf: '123.456.789-00',
      geminiApiKey: 'AIzaTest',
      payerEmail: 'cliente@empresa.com',
      nested: { accessToken: 'jwt-token-xyz' },
    });
    expect(maskedObj.cpf).toBe('[REDACTED]');
    expect(maskedObj.geminiApiKey).toBe('[REDACTED]');
    expect(maskedObj.payerEmail).toBe('c***@empresa.com');
    expect(maskedObj.nested.accessToken).toBe('[REDACTED]');
  });
});
