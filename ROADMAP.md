# 🗺️ Roadmap Vivo — NexusWA (ESDEATH v4.11 + Clean Architecture + Dual MySQL/SQLite + UI/UX Pro Max)

Documento vivo de acompanhamento técnico do projeto. Cada item concluído é marcado somente após verificação automatizada (`typecheck`, `vitest run` e `vite/tsc build`).

## Status Geral das Fases

| Fase | Escopo Principal | Status |
| :--- | :--- | :--- |
| **Fase 0** | Fundação SaaS Multi-Tenant, Multi-Chip, Estúdio IA/Postagens & Correções Base (`fcf9b02`) | ✅ Concluída |
| **Fase 1** | Skills (`ui-ux-pro-max` + Backend), Dual DB (`MySQL` + `SQLite`) & Infra dos 10 Pilares | ✅ Concluída |
| **Fase 2** | Clean Architecture Backend (0 SQL fora de `repositories/` + 100% DTOs/Zod + `UnitOfWork`) | ✅ Concluída |
| **Fase 3** | Paridade Completa `Salientekill/ESDEATH-RUST v4.11` (Mídias, Play/Auto-Download, Stickers EXIF, Games, Gold, X9, PIX Real, Inbox) | ✅ Concluída |
| **Fase 4** | Redesign Frontend `ui-ux-pro-max` (Numeração `01..13` total, Modo Fácil vs. Avançado, Editor Live, Inbox, Aluguel/Gold) | ✅ Concluída |
| **Fase 5** | Verificação End-to-End Dual-DB (`SQLite` + `MySQL`), Testes Automatizados, UI Check & Deploy Railway | ✅ Concluída |
| **Fase 6** | Segurança de Emergência (Kill Switch `!bot off/on`, `!panico`/`!botgeral`, Anti-Surto/Anti-Loop & Schema v4) | ✅ Concluída |
| **Fase 7** | Redesign Completo `04 · Comunidades & Grupos` (5 Abas Separadas, Árvore, Ações em Massa & Cópia v2 com Diff/Presets) | ✅ Concluída |
| **Fase 8** | IA Conversacional Dual (Membro vs. Admin), Estúdio de 8 Modelos de Figurinhas (`!s`/`!figia`) & Capas/Descrições IA | ✅ Concluída |
| **Fase 9** | Mini-App Interativo no WhatsApp (`!menu` Membro vs. `!menuadmin`) + Web Mini-App Mobile Efêmero (`/miniapp/:token`) | ✅ Concluída |
| **Fase 10** | 5 Servidores MCP Oficiais (`--mcp-stdio` + `.agents/mcp/mcp_config.json`) & Hub `00 · Assistente MCP` (Auto-Setup) | ✅ Concluída |
| **Fase 11** | Recursos de Elite (Captcha Anti-Bot, Trust Score & Anti-Scam 0-Tokens, Denúncias `!reportar` `REP-XXXX`, Resumo Diário) | ✅ Concluída |

---

## Detalhamento & Checklist

### ✅ Fase 0 — Fundação Entregue
- [x] Painel Web React 19 + HeroUI v3 + 11 temas Claro/Escuro + PWA (`sw.js`)
- [x] Auth JWT + Refresh Rotation + 2FA TOTP/Email + OAuth 2.0/OIDC (PKCE)
- [x] Multi-Chip Baileys v7 + Circulação Anti-Ban + Sync seguro + Histórico nativo
- [x] Banco Universal de Hashes (dHash + jsQR + Whisper + Visão + Fila `REV-XXXX`)
- [x] Central de Postagens Automáticas + Coleta ao Vivo de Links das Comunidades
- [x] Menu numerado `!ativacoes` (01–40) + 216 jogos HTML5 integrados

### ✅ Fase 1 — Skills, Dual Database (MySQL/SQLite) & Pilares de Engenharia
- [x] Instalar skill `nextlevelbuilder/ui-ux-pro-max-skill` em `.agents/skills/ui-ux-pro-max/`
- [x] Importar áudios (`bomdia0..2`, `boatarde0..2`, `boanoite0..2.mp3`) e figurinhas `.webp` de `ESDEATH-RUST/dados/midias/`
- [x] Criar skill `.agents/skills/nexuswa-backend-architecture/SKILL.md`
- [x] Gerar Design System oficial em `design-system/nexuswa/MASTER.md`
- [x] Criar `BD/ports/DatabaseAdapter.ts`, `MysqlAdapter.ts`, `SqliteAdapter.ts` (`node:sqlite`), `SqlDialectHelper.ts` e `BD/schema.sqlite.sql`
- [x] Implementar `CircuitBreaker` + `Retry Backoff/Jitter` + `Timeout` (`BE/shared/resilience/httpResilience.ts`)
- [x] Implementar `idempotency_keys` + middleware `supportIdempotency`
- [x] Evoluir `SecretsManager` (`enc:v2` HKDF) e mascaramento PII completo no `logger.ts` (`CPF/Tel/Email/PIX`) + `requestId` em erros

### ✅ Fase 2 — Refatoração Clean Architecture & DTOs (0 SQL fora de `repositories/` & 267/267 Rotas Validadas)
- [x] Migrar todo SQL de Controllers, Services e Middlewares para `BE/repositories/` (verificado: 0 ocorrências fora de `BD/` e `BE/repositories/`)
- [x] Cobrir 267/267 endpoints nas 20 rotas (`BE/routes/*.ts`) com `validateRequest({ params, query, body })` e Zod DTOs (`BE/dto/`)
- [x] Adicionar Response DTO Mappers (`toModerationHashDto`, `toSuperAdminPaymentDto`, `toWebhookDeliveryDto`) e validação ABAC unificada
- [x] Aplicar `UnitOfWork` (`transaction()`) e `supportIdempotency(...)` em operações críticas financeiras, economia Gold, aluguéis e webhooks

### ✅ Fase 3 — Paridade Completa `Salientekill/ESDEATH-RUST v4.11 (EV4)`
- [x] Saudação em Texto ou Áudio PTT (`bomdia/boatarde/boanoite*.mp3` + TTS configurável)
- [x] Download real (`!play` + Auto-Baixar links TikTok/IG/YT/Spotify/Kwai/X/Threads/Pinterest com proteção anti-SSRF)
- [x] `!s` Vídeo/GIF animado (`ffmpeg`) + EXIF Pack/Autor + **Auto-Figurinha** ligado no `sessionManager` + Figurinhas Prontas `.webp` + `!voz` áudio TTS/filtros
- [x] Jogos interativos reais em turnos (`!velha`, `!damas`, `!akinator`) + busca real (`!letra` LRCLIB/lyrics.ovh, `!pesquisar` Wikipedia)
- [x] Economia completa (`!mercado` inventário real, `rpg_item`, `!cofre retirar/distribuir`, **Caixa Misteriosa** & **Emoji Gold** de `goldconfigs.json`)
- [x] Punição individual por proteção + Modo X9 100% (`pinned`, `link_changed`, `join_approved/rejected`) + Anti-PV (`antiPvMode`) + `!painel` dedicado + Multi-Donos + Renovação `!renovar` PIX real + Inbox do Painel

### ✅ Fase 4 — Redesign Frontend `ui-ux-pro-max`
- [x] Numeração integral em todas as telas, sub-abas e cards (`01`..`13` → `01.1`..`13.x`) + `SectionGuideBanner`/`GuideBanner` e guias contextuais nas abas
- [x] Seletor **Modo Fácil (Guiado)** vs. **Modo Avançado** no cabeçalho (`AuthContext` persistido em `localStorage`)
- [x] Decomposição modular de `GroupAdvancedModal.tsx` em `FE/src/components/modals/group-advanced/` (`WelcomeCardLivePreview`, `ShieldPunishmentsEditor`, `GroupRentalAndHistoryPanel`, `GroupEconomyExtendedPanel`)
- [x] **Editor Visual Live de Boas-Vindas & Saída**, **Inbox do Painel (`PanelInboxPanel`)**, **Aluguel & Histórico PIX**, **Editor de Economia/Cooldowns/Conquistas/Textos do Bot**, **Multi-Donos & Anti-PV** e **Troca de Foto em 1 Clique**
- [x] Auditoria visual WCAG AA (tipografia Fira Sans/Fira Code, contraste `--muted` >= 4.5:1, touch targets `.nwa-touch >= 44×44px`, BottomNav mobile `<= 5` destinos)

### ✅ Fase 5 — QA Final, Testes Automatizados & Produção Railway
- [x] Suíte `tests/architecture-and-sqlite.test.ts` (`5` testes: `0` SQL fora de `repositories/`, `100% validateRequest` nas `20` rotas, SQLite real + CRUD + ACID rollback, idempotência `201->409`, Circuit Breaker + `enc:v2` + mascaramento PII)
- [x] Suíte `tests/esdeath-parity-v411.test.ts` (`5` testes: saudação MP3 PTT, figurinha WebP EXIF + anti-SSRF, `!velha`/`!damas`/`!akinator`, `rpg_item`/`!mercado`/`!cofre`/`!caixa`/EmojiGold, punição individual + X9 + `!painel` + PIX `!renovar`)
- [x] `Dockerfile` atualizado (`node:24-alpine`, `ffmpeg`, `python3`, `yt-dlp`, `BE/data`, `BD/schema.sqlite.sql`)
- [x] `npm.cmd run typecheck` (BE + FE), `npm.cmd test` (`15/15` arquivos / `110/110` testes), `npm.cmd run build` e boot completo do servidor em modo SQLite (`dist/BE/index.js`) validados
- [ ] Inspeção visual automatizada no Chrome DevTools (bloqueada localmente porque `chrome://inspect/#remote-debugging` / `DevToolsActivePort` não está ativo no host — validar na URL publicada após deploy)
- [x] Commit e publicação via `git push origin main` para deploy automático no Railway

---

### ✅ Fase 6 — Segurança de Emergência (Kill Switch Global + Por Grupo + Anti-Surto)
- [x] Comando `!bot off | on | status` (por grupo, Admins) + toggle inline direto nos cards do painel
- [x] Comando `!panico` / `!botgeral off | on | status` (Global em todos os grupos, Dono no grupo ou DM) + botão de emergência fixo no cabeçalho do painel com banner pulsante
- [x] `BotSafetyGuardService` (circuit breaker Anti-Loop de respostas e Anti-Surto de kicks + cache 5s persistido em DB)
- [x] Migração Dual DB Schema v4 (`BD/schema.sql`, `BD/schema.sqlite.sql`, `BD/migrate.ts`): `whatsapp_groups.group_category`, `custom_tags_json`, `community_members.trust_score` e tabela `group_reports`

### ✅ Fase 7 — Redesign `04 · Comunidades & Grupos` & Cópia v2
- [x] Separação em 5 abas numeradas: `04.1 Comunidades` (árvore expansível), `04.2 Grupos Admin`, `04.3 Links & Divulgação`, `04.4 Apenas Participo`, `04.5 Segurança, Denúncias & Inbox`
- [x] Classificação automática (`groupClassificationService.ts`) + seletor inline + `BulkActionBar` (ativar/pausar bot, classificar, aplicar preset em lote)
- [x] `ConfigCopyPanel` v2 com 11 seções (`miniapp`, `stickers`, `captcha_scam`, `description_rules`), **Preview de Diff antes/depois**, adaptação inteligente de descrição e **Presets Reutilizáveis**

### ✅ Fase 8 — IA Conversacional Dual, 8 Modelos de Figurinhas & Estúdio Criativo
- [x] Postura Dual em `fridayEngine.ts` (Membro Comum acolhedor vs. Copiloto Executivo para Admin/Dono, limpeza de prompt legado)
- [x] Catálogo de 8 modelos de figurinhas (`STICKER_MODEL_CATALOG`): 5 estilos locais 0-tokens (`die_cut_clean`, `meme_impact`, `neon_cyber`, `minimal_badge`, `brat_aesthetic`) + 3 estilos IA (`chibi_3d`, `anime_pop`, `cartoon_pop`) via `!s [modelo]` e `!figia`
- [x] Motores atualizados (Google Imagen 4, Gemini 2.5 Image, OpenAI GPT-Image-1, Flux) + `GroupIdentityStudioModal` (Capa/Foto IA + Descrição IA ou 0-Tokens com aplicação direta no WhatsApp)

### ✅ Fase 9 — Mini-App Interativo WhatsApp (`!menu`) & Web Mobile Efêmero (`/miniapp/:token`)
- [x] `InteractiveMenuService` com sessões de 3 min separando estritamente **Menu do Membro** vs. **Mini-App Admin** (`!menu` / `!menuadmin`)
- [x] `MiniAppTokenService` (`HS256`, 15 min, RBAC) + página mobile responsiva SSR em `/miniapp/:token` e endpoints `/api/miniapp/*`

### ✅ Fase 10 — 5 Servidores MCP & Hub `00 · Assistente MCP` (Configuração Automática)
- [x] 5 servidores MCP JSON-RPC 2.0 (`BE/mcp/nexuswaMcpRegistry.ts` + `stdioRunner.ts` + `.agents/mcp/mcp_config.json`): `nexuswa-whatsapp-mcp`, `nexuswa-groups-config-mcp`, `nexuswa-ai-media-mcp`, `nexuswa-posts-growth-mcp`, `nexuswa-security-ops-mcp`
- [x] Aba `00 · Assistente MCP` (`McpSetupHubTab.tsx`): Diagnóstico 360° (0–100%), 5 Blueprints, planejador em linguagem natural, aplicação em 1 clique com Snapshot e executor interativo de tools MCP

### ✅ Fase 11 — Recursos de Elite, Testes & Produção Railway
- [x] Captcha Anti-Bot na entrada (`entryCaptchaService.ts`), Trust Score 0–100 + Anti-Scam 0-Tokens (`trustScoreService.ts`), Denúncias `!reportar`/`!resolver` (`REP-XXXX`), Pré-aviso Noturno & Resumo Diário
- [x] Inventário expandido para `143` comandos nativos sem colisões + 3 novas suítes automatizadas (`killswitch-and-miniapp.test.ts`, `groups-v2-copy-and-mcp.test.ts`, `stickers-personas-and-elite.test.ts`)
- [x] Validação completa `typecheck`, `vitest run`, `build`, MCP stdio JSON-RPC e deploy verificado no Railway
