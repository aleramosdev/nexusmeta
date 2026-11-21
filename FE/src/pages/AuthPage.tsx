import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Input, Label, TextField } from '@heroui/react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { HexagonBackground } from '@/components/animate-ui/backgrounds/HexagonBackground';
import { AccentColorSelector, ThemeTogglerButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { PwaInstallModal } from '@/components/modals/PwaInstallModal';
import { ErrorShakeBox, TextStatesSwap } from '@/components/transitions/TransitionsKit';

export function AuthPage() {
  const { login, verify2FALogin, darkMode, toggleDarkMode, accentColor, setAccentColor } = useAuth();
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [mode, setMode] = useState<'login' | '2fa' | 'forgot' | 'reset'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorToken, setTwoFactorToken] = useState('');
  const [twoFactorMethod, setTwoFactorMethod] = useState<'email' | 'totp'>('email');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const [oauthProviders, setOauthProviders] = useState<Array<{ id: string; label: string }>>([]);

  useEffect(() => {
    apiFetch<{ providers?: Array<{ id: string; label: string }> }>('/api/auth/oauth/providers', { skipAuth: true })
      .then((res) => {
        if (Array.isArray(res.providers)) setOauthProviders(res.providers);
      })
      .catch(() => {});

    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      const oauthErr = qs.get('oauth_error');
      if (oauthErr) {
        setError(oauthErr);
        qs.delete('oauth_error');
        const nextUrl = window.location.pathname + (qs.toString() ? `?${qs.toString()}` : '');
        window.history.replaceState(null, '', nextUrl);
      }
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await login(identifier, password);
        if (res?.requires2FA && res.twoFactorToken) {
          setTwoFactorToken(res.twoFactorToken);
          setTwoFactorMethod(res.twoFactorMethod || 'email');
          setTwoFactorCode('');
          if (res.notice) setNotice(res.notice);
          setMode('2fa');
        }
      } else if (mode === '2fa') {
        await verify2FALogin(twoFactorToken, twoFactorCode.replace(/[\s-]/g, '').trim());
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ email: recoveryEmail }),
        });
        setNotice(res.message);
        setMode('reset');
      } else if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ token: resetToken, newPassword: resetNewPass }),
        });
        setNotice(res.message);
        setMode('login');
        setPassword('');
      }
    } catch (err: any) {
      setError(err?.message || 'Não foi possível concluir a operação.');
      setShakeTick((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <HexagonBackground className="relative">
      <div className="min-h-screen flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[var(--surface)] border-b border-[var(--border)] shrink-0">
          <div className="h-full w-full px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/nexuswa-logo.png"
                alt="NexusWA"
                className="w-8 h-8 object-contain shrink-0 select-none"
              />
              <span className="text-sm font-bold tracking-tight text-[var(--foreground)] truncate">
                NexusWA
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                title="Instalar Aplicativo no Celular ou Computador"
              >
                <AnimatedIconsax name="mobile" size={15} />
                <span>Instalar App</span>
              </button>
              <AccentColorSelector accentColor={accentColor} onSelect={setAccentColor} />
              <ThemeTogglerButton darkMode={darkMode} onToggle={toggleDarkMode} />
            </div>
          </div>
        </header>
        <div className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-14 items-center">
        {/* Left Brand Story */}
        <motion.div
          data-enter
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="lg:col-span-5 space-y-6"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] text-xs font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
            <span>OpenWA Multi-Chip + Automação n8n + IA BYOK</span>
          </div>

          <div className="flex items-center gap-4">
            <img
              src="/nexuswa-logo.png"
              alt="NexusWA Logo"
              className="w-14 h-14 object-contain shrink-0 drop-shadow-sm select-none"
            />
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--foreground)]">
                NexusWA SaaS
              </h1>
              <p className="text-xs sm:text-sm text-[var(--muted)] mt-0.5">
                Automação profissional de grupos e comunidades
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            {[
              {
                icon: 'mobileProg' as const,
                title: 'Multi-Chip Auto-Sustentável',
                desc: 'O chip principal convida novos números e concede admin automaticamente nos grupos.',
              },
              {
                icon: 'shieldTick' as const,
                title: 'Blindagem & Controle DDI',
                desc: 'Anti-raid, lista negra global, moderação em tempo real e whitelist por exceção.',
              },
              {
                icon: 'magic' as const,
                title: 'IA Personalizável Dedicada (BYOK)',
                desc: 'Dê o nome que quiser ao seu robô, conecte sua própria API de IA (Gemini, OpenAI ou Groq) e automatize grupos com n8n + Webhooks.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="m-card-link flex items-start gap-3 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]"
              >
                <div className="w-8 h-8 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0">
                  <AnimatedIconsax name={item.icon} size={16} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--foreground)]">{item.title}</div>
                  <div className="text-xs text-[var(--muted)] mt-0.5 leading-relaxed">
                    {item.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right HeroUI Login Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.06 }}
          className="lg:col-span-7"
        >
          <Card className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-xl p-2">
            <Card.Header className="px-5 pt-5 pb-4 border-b border-[var(--separator)]">
              <div className="flex items-center justify-between w-full">
                <div>
                  <Card.Title className="text-lg font-bold text-[var(--foreground)]">
                    Entrar na plataforma
                  </Card.Title>
                  <Card.Description className="text-xs text-[var(--muted)] mt-0.5">
                    Acesso restrito a clientes cadastrados pelo administrador
                  </Card.Description>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <img
                    src="/nexuswa-logo.png"
                    alt="NexusWA"
                    className="w-9 h-9 object-contain shrink-0 select-none"
                  />
                </div>
              </div>
            </Card.Header>

            <Card.Content className="p-5 sm:p-6">
              <ErrorShakeBox shakeKey={shakeTick} hasError={Boolean(error)}>
                {error && (
                  <Alert status="danger" className="mb-4 rounded-xl">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Description className="text-xs">{error}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}

                {notice && (
                  <Alert status="success" className="mb-4 rounded-xl">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Description className="text-xs">{notice}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={mode}
                      initial={{ opacity: 0, x: 8, filter: 'blur(3px)' }}
                      animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, x: -8, filter: 'blur(3px)' }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-4"
                    >
                      {mode === 'login' && (
                        <>
                          <TextField className="w-full" isRequired>
                            <Label className="text-xs font-medium text-[var(--muted)] mb-1 block">
                              E-mail ou Usuário
                            </Label>
                            <Input
                              value={identifier}
                              onChange={(e) => {
                                setIdentifier(e.target.value);
                                if (error) setError(null);
                              }}
                              placeholder="seu@email.com ou usuario"
                              className="nwa-input"
                            />
                          </TextField>

                          <TextField className="w-full" isRequired>
                            <Label className="text-xs font-medium text-[var(--muted)] mb-1 block">
                              Senha
                            </Label>
                            <Input
                              type="password"
                              value={password}
                              onChange={(e) => {
                                setPassword(e.target.value);
                                if (error) setError(null);
                              }}
                              placeholder="Digite sua senha"
                              className="nwa-input"
                            />
                          </TextField>
                        </>
                      )}

                      {mode === '2fa' && (
                        <TextField className="w-full" isRequired>
                          <Label className="text-xs font-medium text-[var(--muted)] mb-1 block">
                            Código 2FA ({twoFactorMethod === 'totp' ? 'App Autenticador' : 'Enviado por E-mail'})
                          </Label>
                          <Input
                            value={twoFactorCode}
                            onChange={(e) => setTwoFactorCode(e.target.value)}
                            placeholder="Digite os 6 dígitos"
                            className="nwa-input tracking-widest text-center font-mono text-base"
                          />
                        </TextField>
                      )}

                      {mode === 'forgot' && (
                        <TextField className="w-full" isRequired>
                          <Label className="text-xs font-medium text-[var(--muted)] mb-1 block">
                            E-mail cadastrado para recuperação
                          </Label>
                          <Input
                            type="email"
                            value={recoveryEmail}
                            onChange={(e) => setRecoveryEmail(e.target.value)}
                            placeholder="seu@email.com"
                            className="nwa-input"
                          />
                        </TextField>
                      )}

                      {mode === 'reset' && (
                        <>
                          <TextField className="w-full" isRequired>
                            <Label className="text-xs font-medium text-[var(--muted)] mb-1 block">
                              Código / Token recebido por e-mail
                            </Label>
                            <Input
                              value={resetToken}
                              onChange={(e) => setResetToken(e.target.value)}
                              placeholder="Cole o token recebido"
                              className="nwa-input font-mono"
                            />
                          </TextField>
                          <TextField className="w-full" isRequired>
                            <Label className="text-xs font-medium text-[var(--muted)] mb-1 block">
                              Nova Senha
                            </Label>
                            <Input
                              type="password"
                              value={resetNewPass}
                              onChange={(e) => setResetNewPass(e.target.value)}
                              placeholder="Mínimo 6 caracteres"
                              className="nwa-input"
                            />
                          </TextField>
                        </>
                      )}
                    </motion.div>
                  </AnimatePresence>

                  <div className="pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      fullWidth
                      size="md"
                      isDisabled={submitting}
                      className="m-btn rounded-xl font-semibold text-sm h-10"
                    >
                      <TextStatesSwap
                        text={
                          submitting
                            ? 'Processando...'
                            : mode === '2fa'
                            ? 'Confirmar Código 2FA'
                            : mode === 'forgot'
                            ? 'Enviar Token por E-mail'
                            : mode === 'reset'
                            ? 'Redefinir Senha'
                            : 'Acessar Painel'
                        }
                      />
                      <AnimatedIconsax name="arrowRight" size={16} />
                    </Button>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1">
                    {mode === 'login' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setNotice(null);
                          setMode('forgot');
                        }}
                        className="m-link text-[var(--accent)] font-medium cursor-pointer"
                      >
                        Esqueci minha senha
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setNotice(null);
                          setMode('login');
                        }}
                        className="m-link text-[var(--accent)] font-medium cursor-pointer"
                      >
                        Voltar ao login
                      </button>
                    )}
                    {mode === 'forgot' && (
                      <button
                        type="button"
                        onClick={() => setMode('reset')}
                        className="m-link text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        Já tenho o token
                      </button>
                    )}
                  </div>

                  {mode === 'login' && oauthProviders.length > 0 && (
                    <div className="pt-3 space-y-2">
                      <div className="relative flex items-center justify-center">
                        <div className="border-t border-[var(--separator)] w-full" />
                        <span className="px-2.5 text-[10px] uppercase tracking-wider text-[var(--muted)] bg-[var(--surface)] shrink-0">
                          ou entre via OAuth 2.0 / SSO
                        </span>
                        <div className="border-t border-[var(--separator)] w-full" />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {oauthProviders.map((prov) => (
                          <Button
                            key={prov.id}
                            type="button"
                            variant="secondary"
                            size="sm"
                            onPress={() => {
                              window.location.href = `/api/auth/oauth/${encodeURIComponent(prov.id)}/start?redirect=/`;
                            }}
                            className="rounded-xl text-xs font-semibold justify-center"
                          >
                            <AnimatedIconsax name="login" size={14} />
                            <span>Entrar com {prov.label}</span>
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--separator)] text-[11px] text-[var(--muted)] text-center">
                    Novas contas e renovações são gerenciadas diretamente pelo Administrador Master.
                  </div>
                </form>
              </ErrorShakeBox>
            </Card.Content>
          </Card>
        </motion.div>
        </div>
      </div>
      <PwaInstallModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        brandName="NexusWA"
      />
    </HexagonBackground>
  );
}
