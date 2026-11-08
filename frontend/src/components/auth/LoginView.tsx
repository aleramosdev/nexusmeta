import React, { useState, useEffect } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { useApp } from '../../context/AppContext';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sun,
  Moon,
  Laptop,
  MessageSquare,
  Mail,
} from 'lucide-react';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { api, setAuthToken } from '../../services/api';
import { HeroButton, HeroAlert } from '../ui';
import { InputOTP } from '../ui/HeroUIComponents';
import { NexusLogo } from '../common/NexusLogo';

interface LoginViewProps {
  isLoading?: boolean;
  errorMessage?: string | null;
}

const DEVICE_TOKEN_KEY = 'nexus_device_token';

function getOrCreateDeviceToken(): string {
  try {
    let token = localStorage.getItem(DEVICE_TOKEN_KEY);
    if (!token) {
      token = 'dev_' + Math.random().toString(36).substring(2, 15) + '_' + Date.now().toString(36);
      localStorage.setItem(DEVICE_TOKEN_KEY, token);
    }
    return token;
  } catch {
    return 'dev_fallback_' + Date.now();
  }
}

function getBrowserDeviceName(): string {
  try {
    const ua = navigator.userAgent;
    let browser = 'Navegador';
    if (ua.includes('Firefox')) browser = 'Firefox';
    else if (ua.includes('Edg')) browser = 'Edge';
    else if (ua.includes('Chrome')) browser = 'Chrome';
    else if (ua.includes('Safari')) browser = 'Safari';

    let os = 'Dispositivo';
    if (ua.includes('Windows')) os = 'Windows';
    else if (ua.includes('Macintosh')) os = 'macOS';
    else if (ua.includes('Android')) os = 'Android';
    else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
    else if (ua.includes('Linux')) os = 'Linux';

    return `${browser} (${os})`;
  } catch {
    return 'Dispositivo Seguro';
  }
}

export const LoginView: React.FC<LoginViewProps> = ({
  isLoading: propLoading,
  errorMessage: propError,
}) => {
  const { theme, setTheme } = useTheme();
  const { login, complete2FA, completeLogin, addToast } = useApp();

  type LoginStep = 'credentials' | '2fa' | 'must_change_password';
  const [step, setStep] = useState<LoginStep>('credentials');

  // Step 1: Credenciais
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Step 2: 2FA Challenge
  const [twoFactorTempToken, setTwoFactorTempToken] = useState('');
  const [maskedDestination, setMaskedDestination] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [isResending, setIsResending] = useState(false);
  const [resendStatusMsg, setResendStatusMsg] = useState<string | null>(null);
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);

  // Step 3: Troca Obrigatória de Senha
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [pendingUser, setPendingUser] = useState<any>(null);
  const [pendingToken, setPendingToken] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);

  // Submissão do Step 1 (Credenciais)
  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setLocalError('Por favor, informe seu usuário ou e-mail e sua senha.');
      return;
    }

    setLocalError(null);
    setResendStatusMsg(null);
    setIsSubmitting(true);
    try {
      const deviceToken = getOrCreateDeviceToken();
      const deviceName = getBrowserDeviceName();

      const res = await login({
        username: username.trim(),
        password,
        deviceToken,
        deviceName,
        preferredChannel: 'whatsapp',
      });

      if (res.requires2FA) {
        setTwoFactorTempToken(res.twoFactorTempToken || '');
        setMaskedDestination(res.maskedDestination || 'seus contatos cadastrados');
        setTwoFactorCode('');
        setStep('2fa');
      } else if (res.mustChangePassword && res.user && res.token) {
        setPendingUser(res.user);
        setPendingToken(res.token);
        setAuthToken(res.token);
        setStep('must_change_password');
      }
    } catch (err: any) {
      const errorMsg =
        err?.message === 'BACKEND_HTML_FALLBACK' || err?.message?.includes('HTML')
          ? 'Conectando ao banco de dados no Google Firebase. Tente novamente em instantes.'
          : (err?.message || 'Credenciais inválidas. Verifique seu usuário e senha.');
      setLocalError(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reenviar Código 2FA
  const handleResend2FA = async (channel: 'whatsapp' | 'email' = 'whatsapp') => {
    if (!twoFactorTempToken || isResending) return;
    setIsResending(true);
    setLocalError(null);
    try {
      const res = await api.resend2FA({ tempToken: twoFactorTempToken, channel });
      setResendStatusMsg(res.message || `Código reenviado com sucesso.`);
      addToast({
        type: 'info',
        title: 'Código Reenviado',
        message: `Novo código despachado via ${channel === 'whatsapp' ? 'WhatsApp' : 'E-mail'}.`,
      });
    } catch (err: any) {
      setLocalError(err.message || 'Falha ao reenviar código.');
    } finally {
      setIsResending(false);
    }
  };

  // Submissão do Step 2 (Código 2FA)
  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (twoFactorCode.length !== 6) {
      setLocalError('O código deve conter exatamente 6 dígitos.');
      return;
    }

    setLocalError(null);
    setIsSubmitting(true);
    try {
      const deviceToken = getOrCreateDeviceToken();
      const deviceName = getBrowserDeviceName();

      const res = await complete2FA({
        tempToken: twoFactorTempToken,
        code: twoFactorCode,
        deviceToken,
        deviceName,
        rememberDevice,
      });

      if (res.mustChangePassword && res.user && res.token) {
        setPendingUser(res.user);
        setPendingToken(res.token);
        setAuthToken(res.token);
        setStep('must_change_password');
      }
    } catch (err: any) {
      setLocalError(err.message || 'Código de verificação incorreto ou expirado.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submissão do Step 3 (Troca de Senha)
  const handleMustChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setLocalError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError('A confirmação não confere com a nova senha digitada.');
      return;
    }

    setLocalError(null);
    setIsSubmitting(true);
    try {
      await api.changePassword({ newPassword });
      addToast({
        type: 'success',
        title: 'Senha Criada com Sucesso',
        message: 'Bem-vindo ao NexusMeta AI!',
      });
      if (pendingUser && pendingToken) {
        completeLogin({ ...pendingUser, must_change_password: false }, pendingToken);
      }
    } catch (err: any) {
      setLocalError(err.message || 'Erro ao registrar sua nova senha.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const loading = isSubmitting || propLoading;
  const activeError = localError || propError;

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-[var(--bg-canvas)] relative overflow-hidden text-[var(--text-primary)] transition-colors">
      {/* Luz ambiente de fundo (Glow sutil da cor de destaque) */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[var(--accent)]/10 rounded-full blur-[150px] pointer-events-none" />

      {/* Alternador de Tema Discreto no Canto Superior */}
      <div className="absolute top-5 right-5 z-20 flex items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-sm backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setTheme('light')}
          className={`flex h-7 w-7 items-center justify-center rounded-xl transition-all cursor-pointer ${
            theme === 'light'
              ? 'bg-[var(--accent)] text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          title="Modo Claro"
        >
          <Sun className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setTheme('dark')}
          className={`flex h-7 w-7 items-center justify-center rounded-xl transition-all cursor-pointer ${
            theme === 'dark'
              ? 'bg-[var(--accent)] text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          title="Modo Escuro"
        >
          <Moon className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setTheme('system')}
          className={`flex h-7 w-7 items-center justify-center rounded-xl transition-all cursor-pointer ${
            theme === 'system'
              ? 'bg-[var(--accent)] text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
          title="Acompanhar Sistema"
        >
          <Laptop className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Cartão de Login Moderno e Limpo */}
      <div className="w-full max-w-[420px] rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 sm:p-9 shadow-2xl backdrop-blur-2xl relative z-10 transition-all">
        {/* Cabeçalho */}
        <div className="flex flex-col items-center text-center space-y-3 pb-6 border-b border-[var(--border-subtle)]">
          <div className="flex items-center justify-center p-2 rounded-2xl bg-[var(--accent)]/10 border border-[var(--accent)]/20 shadow-xs">
            <NexusLogo size={42} variant="icon-only" />
          </div>

          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {step === 'credentials' && 'NexusMeta AI'}
              {step === '2fa' && 'Verificação de Segurança'}
              {step === 'must_change_password' && 'Definir Nova Senha'}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {step === 'credentials' && 'Plataforma Unificada Meta Graph & WhatsApp'}
              {step === '2fa' && `Código enviado para: ${maskedDestination}`}
              {step === 'must_change_password' && 'Crie sua senha de acesso definitiva'}
            </p>
          </div>
        </div>

        {/* Mensagem de Erro */}
        {activeError && (
          <div className="mt-5">
            <HeroAlert variant="danger" title="Atenção">
              {activeError}
            </HeroAlert>
          </div>
        )}

        {/* =========================================================================
            ETAPA 1: CREDENCIAIS (USUÁRIO E SENHA)
            ========================================================================= */}
        {step === 'credentials' && (
          <form onSubmit={handleCredentialsSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                Usuário, E-mail ou Telefone
              </label>
              <div className="relative flex items-center">
                <User className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="usuario ou email@exemplo.com"
                  disabled={loading}
                  autoFocus
                  className="w-full h-11 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-4 text-xs font-medium text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none transition-colors disabled:opacity-50"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="text-xs font-bold text-[var(--text-primary)]">
                  Senha de Acesso
                </label>
                <button
                  type="button"
                  onClick={() => setIsForgotPasswordOpen(true)}
                  className="text-xs text-[var(--accent)] hover:underline font-semibold transition-colors cursor-pointer"
                >
                  Esqueceu a senha?
                </button>
              </div>
              <div className="relative flex items-center">
                <Lock className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  disabled={loading}
                  className="w-full h-11 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-11 text-xs font-medium text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none transition-colors disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors focus:outline-none cursor-pointer"
                  title={showPassword ? 'Ocultar senha' : 'Ver senha'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <HeroButton
              variant="primary"
              size="lg"
              type="submit"
              isLoading={loading}
              className="w-full mt-2 h-11 rounded-2xl bg-[var(--accent)] text-[var(--accent-foreground)] font-bold shadow-md hover:opacity-90 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Entrar no Painel</span>
            </HeroButton>

            <div className="pt-4 text-center">
              <button
                type="button"
                onClick={() => setIsForgotPasswordOpen(true)}
                className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
              >
                Problemas para acessar? <span className="font-semibold text-[var(--accent)]">Recuperar conta</span>
              </button>
            </div>
          </form>
        )}

        {/* =========================================================================
            ETAPA 2: VERIFICAÇÃO EM DUAS ETAPAS (2FA)
            ========================================================================= */}
        {step === '2fa' && (
          <form onSubmit={handleTwoFactorSubmit} className="mt-6 space-y-5">
            <div className="flex flex-col items-center justify-center space-y-3">
              <label className="text-xs font-bold text-[var(--text-primary)] text-center">
                Digite o Código de 6 Dígitos
              </label>

              <div className="flex justify-center">
                <InputOTP
                  maxLength={6}
                  value={twoFactorCode}
                  onChange={(val: string) => setTwoFactorCode(val.replace(/\D/g, ''))}
                  aria-label="Código de Autenticação em 2 Etapas"
                  className="gap-2"
                >
                  <InputOTP.Group className="gap-1.5">
                    <InputOTP.Slot index={0} className="w-11 h-13 text-xl font-bold font-mono rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs focus:border-[var(--accent)]" />
                    <InputOTP.Slot index={1} className="w-11 h-13 text-xl font-bold font-mono rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs focus:border-[var(--accent)]" />
                    <InputOTP.Slot index={2} className="w-11 h-13 text-xl font-bold font-mono rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs focus:border-[var(--accent)]" />
                  </InputOTP.Group>
                  <InputOTP.Separator className="text-[var(--text-tertiary)] font-bold mx-1" />
                  <InputOTP.Group className="gap-1.5">
                    <InputOTP.Slot index={3} className="w-11 h-13 text-xl font-bold font-mono rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs focus:border-[var(--accent)]" />
                    <InputOTP.Slot index={4} className="w-11 h-13 text-xl font-bold font-mono rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs focus:border-[var(--accent)]" />
                    <InputOTP.Slot index={5} className="w-11 h-13 text-xl font-bold font-mono rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs focus:border-[var(--accent)]" />
                  </InputOTP.Group>
                </InputOTP>
              </div>
            </div>

            {/* Checkbox: Lembrar deste Dispositivo */}
            <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-start gap-3">
              <input
                id="remember-device"
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[var(--border-subtle)] text-[var(--accent)] focus:ring-[var(--accent)] cursor-pointer"
              />
              <label htmlFor="remember-device" className="text-xs text-[var(--text-primary)] cursor-pointer select-none">
                <span className="font-bold block">Lembrar deste computador</span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Não solicitar código de segurança nos próximos acessos neste navegador.
                </span>
              </label>
            </div>

            {resendStatusMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="text-[11px] font-medium">{resendStatusMsg}</span>
              </div>
            )}

            <HeroButton
              variant="primary"
              size="lg"
              type="submit"
              isLoading={loading}
              disabled={twoFactorCode.length !== 6}
              className="w-full h-11 rounded-2xl bg-[var(--accent)] text-[var(--accent-foreground)] font-bold shadow-md hover:opacity-90 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Confirmar e Acessar</span>
            </HeroButton>

            {/* Reenvio Rápido */}
            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleResend2FA('whatsapp')}
                  disabled={isResending}
                  className="text-xs text-[var(--accent)] hover:underline font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  title="Reenviar pelo WhatsApp"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>WhatsApp</span>
                </button>
                <span className="text-xs text-[var(--text-tertiary)]">&bull;</span>
                <button
                  type="button"
                  onClick={() => handleResend2FA('email')}
                  disabled={isResending}
                  className="text-xs text-[var(--accent)] hover:underline font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  title="Reenviar por E-mail"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>E-mail</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setStep('credentials');
                  setTwoFactorCode('');
                  setLocalError(null);
                  setResendStatusMsg(null);
                }}
                className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Voltar</span>
              </button>
            </div>
          </form>
        )}

        {/* =========================================================================
            ETAPA 3: TROCA OBRIGATÓRIA DE SENHA (PRIMEIRO ACESSO)
            ========================================================================= */}
        {step === 'must_change_password' && (
          <form onSubmit={handleMustChangePasswordSubmit} className="mt-6 space-y-4">
            <HeroAlert variant="info" title="Primeiro Acesso Detectado">
              Por segurança, você deve definir sua senha pessoal antes de acessar o painel.
            </HeroAlert>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                Nova Senha (mínimo 6 caracteres)
              </label>
              <div className="relative flex items-center">
                <Lock className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Defina sua nova senha forte"
                  disabled={loading}
                  className="w-full h-11 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-11 text-xs font-medium text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none transition-colors disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3.5 p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors focus:outline-none cursor-pointer"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-primary)] mb-1.5">
                Confirmar Nova Senha
              </label>
              <div className="relative flex items-center">
                <Lock className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  disabled={loading}
                  className="w-full h-11 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-4 text-xs font-medium text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none transition-colors disabled:opacity-50"
                />
              </div>
            </div>

            <HeroButton
              variant="primary"
              size="lg"
              type="submit"
              isLoading={loading}
              className="w-full mt-2 h-11 rounded-2xl bg-[var(--accent)] text-[var(--accent-foreground)] font-bold shadow-md hover:opacity-90 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <KeyRound className="h-4 w-4" />
              <span>Salvar Senha e Entrar</span>
            </HeroButton>
          </form>
        )}
      </div>

      {/* Modal de Recuperação de Senha */}
      <ForgotPasswordModal
        isOpen={isForgotPasswordOpen}
        onClose={() => setIsForgotPasswordOpen(false)}
        onSuccess={() => {
          setIsForgotPasswordOpen(false);
          addToast({
            type: 'success',
            title: 'Senha Redefinida',
            message: 'Agora você pode entrar com sua nova senha.',
          });
        }}
      />
    </div>
  );
};
