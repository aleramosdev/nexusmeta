import React, { useState } from 'react';
import {
  KeyRound,
  ShieldCheck,
  Send,
  ArrowLeft,
  X,
  Lock,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../../services/api';
import { InputOTP } from '../ui/HeroUIComponents';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setErrorMessage('Informe seu nome de usuario ou numero de WhatsApp cadastrado.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await api.forgotPassword(identifier.trim());
      setMaskedPhone(res.maskedPhone);
      setSuccessMessage(res.message);
      setStep(2);
    } catch (err: any) {
      setErrorMessage(err.message || 'Falha ao solicitar codigo por WhatsApp.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.trim().length !== 6) {
      setErrorMessage('O codigo de verificacao deve conter exatamente 6 digitos.');
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage('A nova senha deve ter no minimo 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('A confirmacao de senha nao coincide com a nova senha digitada.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      await api.resetPassword({
        identifier: identifier.trim(),
        otp: otp.trim(),
        newPassword,
      });
      setSuccessMessage('Senha redefinida com sucesso. Faca login com suas novas credenciais.');
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 2000);
    } catch (err: any) {
      setErrorMessage(err.message || 'Falha ao validar codigo de seguranca.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    setStep(1);
    setIdentifier('');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setErrorMessage(null);
    setSuccessMessage(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in text-slate-100">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/95 p-6 shadow-2xl backdrop-blur-xl">
        {/* Cabecalho */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Recuperacao de Senha
              </h2>
              <p className="text-xs text-slate-400">
                Verificacao criptografica via WhatsApp
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mensagens de Feedback */}
        <div className="py-4 space-y-4">
          {errorMessage && (
            <div className="p-3 text-xs rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 text-xs rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{successMessage}</span>
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400 space-y-1">
                <p className="font-semibold text-slate-200">Como funciona:</p>
                <p>
                  Por motivos de seguranca avancada e protecao contra invasoes, o codigo de verificacao e enviado exclusivamente para o seu WhatsApp cadastrado no banco de dados.
                </p>
              </div>

              <div>
                <label htmlFor="otp-identifier" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Usuario ou Telefone WhatsApp
                </label>
                <div className="relative flex items-center">
                  <Smartphone className="absolute left-3.5 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    id="otp-identifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Ex: admin ou 5522981555004"
                    disabled={isLoading}
                    autoFocus
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition-all focus:border-emerald-500 focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isLoading ? (
                  <span>Enviando codigo...</span>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>Enviar Codigo de Seguranca</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 space-y-1">
                <p className="font-semibold text-emerald-400">Codigo enviado com sucesso</p>
                <p className="text-slate-300">
                  Verifique a mensagem recebida no WhatsApp vinculado ({maskedPhone}).
                </p>
              </div>

              <div className="flex flex-col items-center justify-center py-2 space-y-2.5">
                <label htmlFor="otp-code" className="block text-xs font-semibold text-slate-300 text-center">
                  Código de Verificação (6 dígitos)
                </label>
                <div className="flex justify-center">
                  <InputOTP
                    maxLength={6}
                    value={otp}
                    onChange={(val: string) => setOtp(val.replace(/\D/g, '').slice(0, 6))}
                    aria-label="Código OTP"
                    className="gap-2"
                  >
                    <InputOTP.Group className="gap-1.5">
                      <InputOTP.Slot index={0} className="w-10 h-12 text-lg font-bold font-mono rounded-xl border border-slate-700 bg-slate-950/80 text-emerald-400 shadow-xs focus:ring-2 focus:ring-emerald-500" />
                      <InputOTP.Slot index={1} className="w-10 h-12 text-lg font-bold font-mono rounded-xl border border-slate-700 bg-slate-950/80 text-emerald-400 shadow-xs focus:ring-2 focus:ring-emerald-500" />
                      <InputOTP.Slot index={2} className="w-10 h-12 text-lg font-bold font-mono rounded-xl border border-slate-700 bg-slate-950/80 text-emerald-400 shadow-xs focus:ring-2 focus:ring-emerald-500" />
                    </InputOTP.Group>
                    <InputOTP.Separator className="text-slate-500 font-bold mx-1" />
                    <InputOTP.Group className="gap-1.5">
                      <InputOTP.Slot index={3} className="w-10 h-12 text-lg font-bold font-mono rounded-xl border border-slate-700 bg-slate-950/80 text-emerald-400 shadow-xs focus:ring-2 focus:ring-emerald-500" />
                      <InputOTP.Slot index={4} className="w-10 h-12 text-lg font-bold font-mono rounded-xl border border-slate-700 bg-slate-950/80 text-emerald-400 shadow-xs focus:ring-2 focus:ring-emerald-500" />
                      <InputOTP.Slot index={5} className="w-10 h-12 text-lg font-bold font-mono rounded-xl border border-slate-700 bg-slate-950/80 text-emerald-400 shadow-xs focus:ring-2 focus:ring-emerald-500" />
                    </InputOTP.Group>
                  </InputOTP>
                </div>
              </div>

              <div>
                <label htmlFor="new-password" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Nova Senha
                </label>
                <div className="relative flex items-center">
                  <Lock className="absolute left-3.5 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    id="new-password"
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimo 6 caracteres"
                    disabled={isLoading}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition-all focus:border-emerald-500 focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="confirm-new-password" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Confirmar Nova Senha
                </label>
                <div className="relative flex items-center">
                  <Lock className="absolute left-3.5 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    id="confirm-new-password"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a nova senha"
                    disabled={isLoading}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition-all focus:border-emerald-500 focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={isLoading}
                  className="py-2.5 px-4 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Voltar</span>
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-lg shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isLoading ? 'Redefinindo...' : 'Confirmar e Redefinir'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Rodape */}
        <div className="pt-3 border-t border-slate-800 text-center">
          <p className="text-[11px] text-slate-500">
            Protegido com criptografia SHA-256 e Bcrypt Work Factor 12.
          </p>
        </div>
      </div>
    </div>
  );
};
