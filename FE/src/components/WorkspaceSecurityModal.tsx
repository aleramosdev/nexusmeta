import React, { useEffect, useState } from 'react';
import { Button, Chip, Input, Switch } from '@heroui/react';
import { motion } from 'motion/react';
import { apiFetch } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';

interface WorkspaceSecurityModalProps {
  open: boolean;
  onClose: () => void;
}

export function WorkspaceSecurityModal({ open, onClose }: WorkspaceSecurityModalProps) {
  const { refreshSession, user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorMethod, setTwoFactorMethod] = useState<'email' | 'totp'>('email');
  const [totpQr, setTotpQr] = useState<string | null>(null);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [secPassword, setSecPassword] = useState('');

  const [customBrandName, setCustomBrandName] = useState('');
  const [customLogoUrl, setCustomLogoUrl] = useState('');
  const [alertWhatsappPhone, setAlertWhatsappPhone] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(true);

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setLoading(true);
    apiFetch<{ security: any }>('/api/auth/security-settings')
      .then((res) => {
        const s = res.security || {};
        setTwoFactorEnabled(Boolean(s.twoFactorEnabled));
        setTwoFactorMethod(s.twoFactorMethod === 'totp' ? 'totp' : 'email');
        setCustomBrandName(s.customBrandName || '');
        setCustomLogoUrl(s.customLogoUrl || '');
        setAlertWhatsappPhone(s.alertWhatsappPhone || '');
        setAlertsEnabled(s.alertsEnabled !== false);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const handleGenerateTotp = async () => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ secret: string; qrCodeDataUrl: string }>('/api/auth/2fa/setup-totp', {
        method: 'POST',
      });
      setTotpSecret(res.secret);
      setTotpQr(res.qrCodeDataUrl);
      setTwoFactorMethod('totp');
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar QR Code TOTP.' });
    }
  };

  const handleSave2FA = async (enableNext: boolean) => {
    setFeedback(null);
    if (!secPassword) {
      setFeedback({ type: 'err', text: 'Digite sua senha atual para confirmar alteração de 2FA.' });
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ twoFactorEnabled: boolean; twoFactorMethod: 'email' | 'totp' }>(
        '/api/auth/2fa/toggle',
        {
          method: 'POST',
          body: JSON.stringify({
            enabled: enableNext,
            method: twoFactorMethod,
            currentPassword: secPassword,
            code: totpCode,
          }),
        }
      );
      setTwoFactorEnabled(res.twoFactorEnabled);
      setSecPassword('');
      setTotpCode('');
      setFeedback({
        type: 'ok',
        text: res.twoFactorEnabled
          ? `2FA ativado com sucesso (${res.twoFactorMethod === 'totp' ? 'Aplicativo TOTP' : 'E-mail'}).`
          : 'Autenticação em 2 etapas desativada.',
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar 2FA.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWorkspace = async (sendTestAlert = false) => {
    setFeedback(null);
    setSaving(true);
    try {
      await apiFetch('/api/auth/workspace-settings', {
        method: 'PUT',
        body: JSON.stringify({
          customBrandName,
          customLogoUrl,
          alertWhatsappPhone,
          alertsEnabled,
          sendTestAlert,
        }),
      });
      await refreshSession();
      setFeedback({
        type: 'ok',
        text: sendTestAlert
          ? 'Configurações salvas e alerta de teste disparado para o WhatsApp informado.'
          : 'Marca White-Label e Alertas Proativos salvos com sucesso.',
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar preferências do workspace.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400 * 1024) {
      setFeedback({ type: 'err', text: 'A imagem deve ter no máximo 400KB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleChangePassword = async () => {
    setFeedback(null);
    if (!curPass || newPass.length < 6) {
      setFeedback({ type: 'err', text: 'Preencha a senha atual e uma nova senha (min. 6 caracteres).' });
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPass, newPassword: newPass }),
      });
      setCurPass('');
      setNewPass('');
      setFeedback({ type: 'ok', text: 'Senha alterada com sucesso.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao alterar senha.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-3xl rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden my-auto"
      >
        <div className="px-6 py-4 border-b border-[var(--separator)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AnimatedIconsax name="shieldSecurity" size={20} className="text-[var(--accent)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)]">
                Segurança (2FA), Alertas Proativos & White-Label
              </h3>
              <p className="text-[11px] text-[var(--muted)]">
                Proteja sua conta, configure alertas de queda de chip e personalize sua marca.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <AnimatedIconsax name="close" size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {feedback && (
            <div
              className={`px-4 py-2.5 rounded-xl border text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-500'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {loading ? (
            <div className="text-xs text-[var(--muted)] py-8 text-center">Carregando configurações de segurança...</div>
          ) : (
            <>
              {/* 2FA */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[var(--foreground)]">
                      Autenticação em 2 Etapas (2FA)
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Exige código de 6 dígitos após a senha no login (E-mail ou App Autenticador).
                    </div>
                  </div>
                  <Chip size="sm" color={twoFactorEnabled ? 'success' : 'default'} variant="soft">
                    {twoFactorEnabled ? '2FA Ativo' : 'Desativado'}
                  </Chip>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTwoFactorMethod('email')}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      twoFactorMethod === 'email'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--foreground)]'
                        : 'border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    Código por E-mail
                  </button>
                  <button
                    type="button"
                    onClick={() => setTwoFactorMethod('totp')}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      twoFactorMethod === 'totp'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--foreground)]'
                        : 'border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    App Autenticador (TOTP)
                  </button>
                  {twoFactorMethod === 'totp' && (
                    <Button size="sm" variant="secondary" onPress={handleGenerateTotp} className="text-xs rounded-lg">
                      Gerar QR Code TOTP
                    </Button>
                  )}
                </div>

                {totpQr && twoFactorMethod === 'totp' && (
                  <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                    <img src={totpQr} alt="QR 2FA" className="w-28 h-28 rounded-lg bg-white p-1" />
                    <div className="space-y-1.5 text-xs flex-1 min-w-[200px]">
                      <div className="font-semibold text-[var(--foreground)]">
                        Escaneie no Google Authenticator ou Authy:
                      </div>
                      <div className="text-[11px] text-[var(--muted)] font-mono break-all">
                        Chave manual: {totpSecret}
                      </div>
                      <Input
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder="Digite o código de 6 dígitos gerado"
                        className="nwa-input"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    type="password"
                    value={secPassword}
                    onChange={(e) => setSecPassword(e.target.value)}
                    placeholder="Senha atual para confirmar 2FA"
                    className="nwa-input flex-1 min-w-[200px]"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    isDisabled={saving}
                    onPress={() => handleSave2FA(true)}
                    className="rounded-lg text-xs font-semibold"
                  >
                    Ativar / Atualizar 2FA
                  </Button>
                  {twoFactorEnabled && (
                    <Button
                      size="sm"
                      variant="danger"
                      isDisabled={saving}
                      onPress={() => handleSave2FA(false)}
                      className="rounded-lg text-xs font-semibold"
                    >
                      Desativar 2FA
                    </Button>
                  )}
                </div>
              </div>

              {/* Alertas Proativos + White-Label */}
              {user?.role !== 'TENANT_MODERATOR' && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-[var(--foreground)]">
                        Alertas Proativos & White-Label do Workspace
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Receba avisos no WhatsApp se um chip cair ou API falhar, e personalize logo/nome da marca.
                      </div>
                    </div>
                    <Switch isSelected={alertsEnabled} onChange={setAlertsEnabled} size="sm">
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                    </Switch>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-medium text-[var(--muted)] block mb-1">
                        WhatsApp do Proprietário para Alertas (DDI+DDD+Num)
                      </label>
                      <Input
                        value={alertWhatsappPhone}
                        onChange={(e) => setAlertWhatsappPhone(e.target.value)}
                        placeholder="Ex: 5511999998888"
                        className="nwa-input"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-[var(--muted)] block mb-1">
                        Nome da Marca (White-Label no Painel)
                      </label>
                      <Input
                        value={customBrandName}
                        onChange={(e) => setCustomBrandName(e.target.value)}
                        placeholder="Padrão: NexusWA"
                        className="nwa-input"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="text-[11px] font-medium text-[var(--muted)] block mb-1">
                        URL da Logomarca ou Enviar PNG Sem Fundo
                      </label>
                      <Input
                        value={customLogoUrl}
                        onChange={(e) => setCustomLogoUrl(e.target.value)}
                        placeholder="/nexuswa-logo.png ou https://..."
                        className="nwa-input"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--foreground)] cursor-pointer hover:bg-[var(--surface-secondary)]">
                        Upload PNG
                        <input type="file" accept="image/png,image/webp,image/svg+xml" className="hidden" onChange={handleUploadLogoFile} />
                      </label>
                      {customLogoUrl && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onPress={() => setCustomLogoUrl('')}
                          className="text-xs text-rose-500"
                        >
                          Restaurar Padrão
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="primary"
                      isDisabled={saving}
                      onPress={() => handleSaveWorkspace(false)}
                      className="rounded-lg text-xs font-semibold"
                    >
                      Salvar Marca & Alertas
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      isDisabled={saving || !alertWhatsappPhone}
                      onPress={() => handleSaveWorkspace(true)}
                      className="rounded-lg text-xs font-semibold"
                    >
                      Salvar e Testar Alerta no WhatsApp
                    </Button>
                  </div>
                </div>
              )}

              {/* Alterar Senha */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/40 p-4 space-y-2.5">
                <div className="text-xs font-bold text-[var(--foreground)]">Alterar Senha de Acesso</div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    type="password"
                    value={curPass}
                    onChange={(e) => setCurPass(e.target.value)}
                    placeholder="Senha atual"
                    className="nwa-input flex-1 min-w-[160px]"
                  />
                  <Input
                    type="password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="Nova senha (min 6 dígitos)"
                    className="nwa-input flex-1 min-w-[160px]"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={saving}
                    onPress={handleChangePassword}
                    className="rounded-lg text-xs font-semibold"
                  >
                    Atualizar Senha
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
