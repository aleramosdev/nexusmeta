import React, { useEffect, useState } from 'react';
import { Button, Chip, Input } from '@heroui/react';
import { apiFetch } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedSheet,
  AnimatedSwitch,
  AnimatedTabs,
} from '@/components/animate-ui/components/AnimatedPrimitives';

interface WorkspaceSecurityModalProps {
  open: boolean;
  onClose: () => void;
}

export function WorkspaceSecurityModal({ open, onClose }: WorkspaceSecurityModalProps) {
  const { refreshSession, user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [secTab, setSecTab] = useState<'2fa' | 'alerts' | 'sessions'>('2fa');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorMethod, setTwoFactorMethod] = useState<'email' | 'totp'>('totp');
  const [hasTotpConfigured, setHasTotpConfigured] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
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

  const [sessions, setSessions] = useState<any[]>([]);
  const [oauthProviders, setOauthProviders] = useState<Array<{ id: string; label: string }>>([]);
  const [linkedOAuth, setLinkedOAuth] = useState<any[]>([]);
  const [oauthClients, setOauthClients] = useState<any[]>([]);
  const [newClientName, setNewClientName] = useState('');
  const [newClientRedirects, setNewClientRedirects] = useState('');
  const [newClientScopes, setNewClientScopes] = useState('openid profile email gateway:read gateway:write');
  const [createdSecretBanner, setCreatedSecretBanner] = useState<{ clientId: string; clientSecret: string } | null>(null);

  const loadAdvancedSecurityData = async () => {
    const canManageClients = user?.role === 'SUPER_ADMIN' || user?.role === 'TENANT_OWNER';
    const [sessRes, provRes, linkRes, clientsRes] = await Promise.allSettled([
      apiFetch<{ sessions?: any[] }>('/api/auth/sessions'),
      apiFetch<{ providers?: Array<{ id: string; label: string }> }>('/api/auth/oauth/providers', { skipAuth: true }),
      apiFetch<{ accounts?: any[] }>('/api/auth/oauth/linked'),
      canManageClients ? apiFetch<{ clients?: any[] }>('/api/oauth/clients') : Promise.resolve({ clients: [] }),
    ]);
    if (sessRes.status === 'fulfilled') setSessions(sessRes.value.sessions || []);
    if (provRes.status === 'fulfilled') setOauthProviders(provRes.value.providers || []);
    if (linkRes.status === 'fulfilled') setLinkedOAuth(linkRes.value.accounts || []);
    if (clientsRes.status === 'fulfilled') setOauthClients(clientsRes.value.clients || []);
  };

  useEffect(() => {
    if (!open) return;
    setSecTab('2fa');
    setFeedback(null);
    setCreatedSecretBanner(null);
    setLoading(true);
    Promise.all([
      apiFetch<{ security: any }>('/api/auth/security-settings')
        .then((res) => {
          const s = res.security || {};
          const enabled = Boolean(s.twoFactorEnabled);
          setTwoFactorEnabled(enabled);
          setTwoFactorMethod(enabled ? (s.twoFactorMethod === 'totp' ? 'totp' : 'email') : 'totp');
          setHasTotpConfigured(Boolean(s.hasTotpConfigured));
          setUserEmail(s.userEmail || '');
          setEmailCodeSent(false);
          setCustomBrandName(s.customBrandName || '');
          setCustomLogoUrl(s.customLogoUrl || '');
          setAlertWhatsappPhone(s.alertWhatsappPhone || '');
          setAlertsEnabled(s.alertsEnabled !== false);
        })
        .catch(() => {}),
      loadAdvancedSecurityData(),
    ]).finally(() => setLoading(false));
  }, [open, user?.role]);

  const handleGenerateTotp = async () => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ secret: string; qrCodeDataUrl: string }>('/api/auth/2fa/setup-totp', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setTotpSecret(res.secret);
      setTotpQr(res.qrCodeDataUrl);
      setHasTotpConfigured(true);
      setTwoFactorMethod('totp');
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar QR Code TOTP.' });
    }
  };

  const handleSendEmail2FATestCode = async () => {
    setFeedback(null);
    setSendingEmailCode(true);
    try {
      const res = await apiFetch<{ message?: string }>('/api/auth/2fa/send-email-code', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setEmailCodeSent(true);
      setFeedback({
        type: 'ok',
        text: res.message || 'Código de teste enviado para seu e-mail. Digite os 6 dígitos recebidos abaixo.',
      });
    } catch (err: any) {
      setEmailCodeSent(false);
      setFeedback({
        type: 'err',
        text: err?.message || 'Falha ao enviar código de teste por e-mail. Use o App Autenticador (TOTP).',
      });
    } finally {
      setSendingEmailCode(false);
    }
  };

  const handleSave2FA = async (enableNext: boolean) => {
    setFeedback(null);
    if (!secPassword) {
      setFeedback({ type: 'err', text: 'Digite sua senha atual para confirmar alteração de 2FA.' });
      return;
    }
    const cleanCode = totpCode.replace(/[\s-]/g, '').trim();
    if (enableNext && twoFactorMethod === 'totp' && cleanCode.length < 6) {
      setFeedback({ type: 'err', text: 'Digite o código de 6 dígitos do seu aplicativo autenticador.' });
      return;
    }
    if (enableNext && twoFactorMethod === 'email' && !twoFactorEnabled && cleanCode.length < 6) {
      setFeedback({
        type: 'err',
        text: 'Primeiro clique em "Enviar Código de Teste" e informe o código de 6 dígitos recebido no seu e-mail.',
      });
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
            code: cleanCode,
          }),
        }
      );
      setTwoFactorEnabled(res.twoFactorEnabled);
      setSecPassword('');
      setTotpCode('');
      setEmailCodeSent(false);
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

  const handleRevokeSession = async (id: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadAdvancedSecurityData();
      setFeedback({ type: 'ok', text: 'Sessão revogada com sucesso.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao revogar sessão.' });
    }
  };

  const handleLogoutAllSessions = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      await apiFetch('/api/auth/logout-all', { method: 'POST', body: JSON.stringify({}) });
      await loadAdvancedSecurityData();
      setFeedback({ type: 'ok', text: 'Todas as outras sessões e refresh tokens foram invalidados.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao invalidar sessões.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUnlinkOAuth = async (provider: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/auth/oauth/${encodeURIComponent(provider)}`, { method: 'DELETE' });
      await loadAdvancedSecurityData();
      setFeedback({ type: 'ok', text: `Conta ${provider.toUpperCase()} desvinculada.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao desvincular provedor OAuth.' });
    }
  };

  const handleCreateOAuthClient = async () => {
    setFeedback(null);
    if (!newClientName.trim()) {
      setFeedback({ type: 'err', text: 'Informe o nome do aplicativo OAuth 2.0.' });
      return;
    }
    setSaving(true);
    try {
      const redirectUris = newClientRedirects
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ client: { clientId: string; clientSecret: string } }>('/api/oauth/clients', {
        method: 'POST',
        body: JSON.stringify({ name: newClientName.trim(), redirectUris, scopes: newClientScopes.trim() }),
      });
      setCreatedSecretBanner({
        clientId: res.client.clientId,
        clientSecret: res.client.clientSecret,
      });
      setNewClientName('');
      setNewClientRedirects('');
      await loadAdvancedSecurityData();
      setFeedback({ type: 'ok', text: 'Aplicativo OAuth 2.0 criado. Guarde o clientSecret exibido abaixo.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao registrar aplicativo OAuth 2.0.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOAuthClient = async (id: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/oauth/clients/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadAdvancedSecurityData();
      setFeedback({ type: 'ok', text: 'Aplicativo OAuth revogado.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao remover aplicativo OAuth.' });
    }
  };

  const canEditBrand = user?.role !== 'TENANT_MODERATOR';
  const tabs: Array<{ id: '2fa' | 'alerts' | 'sessions'; label: string; icon: 'lock' | 'notification' | 'key' }> = [
    { id: '2fa', label: '2FA & Senha', icon: 'lock' },
    ...(canEditBrand ? [{ id: 'alerts' as const, label: 'Alertas & Marca', icon: 'notification' as const }] : []),
    { id: 'sessions', label: 'Sessões & OAuth', icon: 'key' },
  ];

  return (
    <AnimatedSheet
      open={open}
      onClose={onClose}
      size="xl"
      icon="shieldSecurity"
      title="Segurança (2FA), Alertas Proativos & White-Label"
      subtitle="Proteja sua conta, configure alertas de queda de chip e personalize sua marca."
      headerExtra={<AnimatedTabs value={secTab} onChange={setSecTab} tabs={tabs} />}
      footer={
        <>
          <span className="text-[11px] text-[var(--muted)]">
            Protegido com JWT Rotativo, 2FA e OAuth 2.0 / PKCE
          </span>
          <RippleButton type="button" variant="secondary" onClick={onClose}>
            <span>Fechar</span>
          </RippleButton>
        </>
      }
    >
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
        <div className="text-xs text-[var(--muted)] py-10 text-center">
          Carregando configurações de segurança...
        </div>
      ) : (
        <div className="space-y-4">
          {secTab === '2fa' && (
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
                    onClick={() => {
                      setTwoFactorMethod('totp');
                      setTotpCode('');
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      twoFactorMethod === 'totp'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--foreground)]'
                        : 'border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    App Autenticador (TOTP · Recomendado)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFactorMethod('email');
                      setTotpCode('');
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      twoFactorMethod === 'email'
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--foreground)]'
                        : 'border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    Código por E-mail
                  </button>
                  {twoFactorMethod === 'totp' && (
                    <Button size="sm" variant="secondary" onPress={handleGenerateTotp} className="text-xs rounded-lg">
                      {totpQr || hasTotpConfigured ? 'Gerar Novo QR Code TOTP' : 'Gerar QR Code TOTP'}
                    </Button>
                  )}
                </div>

                {twoFactorMethod === 'totp' && (totpQr || hasTotpConfigured) && (
                  <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                    {totpQr && <img src={totpQr} alt="QR 2FA" className="w-28 h-28 rounded-lg bg-white p-1" />}
                    <div className="space-y-1.5 text-xs flex-1 min-w-[200px]">
                      <div className="font-semibold text-[var(--foreground)]">
                        {totpQr
                          ? 'Escaneie no Google Authenticator, Authy ou Microsoft Authenticator:'
                          : 'Autenticador TOTP já configurado — digite o código de 6 dígitos para confirmar ou gere um novo QR:'}
                      </div>
                      {totpSecret && (
                        <div className="text-[11px] text-[var(--muted)] font-mono break-all">
                          Chave manual: {totpSecret}
                        </div>
                      )}
                      <Input
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder="Digite o código de 6 dígitos gerado"
                        className="nwa-input font-mono tracking-widest"
                      />
                    </div>
                  </div>
                )}

                {twoFactorMethod === 'email' && (
                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2 text-xs">
                    <div className="text-[11px] text-[var(--muted)]">
                      Para evitar bloqueio da conta caso o servidor SMTP não entregue e-mails, confirme primeiro o recebimento de um código em{' '}
                      <strong className="text-[var(--foreground)]">{userEmail || 'seu e-mail cadastrado'}</strong>.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={sendingEmailCode}
                        onPress={handleSendEmail2FATestCode}
                        className="text-xs rounded-lg"
                      >
                        {sendingEmailCode ? 'Testando envio...' : '1. Enviar Código de Teste por E-mail'}
                      </Button>
                      <Input
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder={emailCodeSent ? '2. Digite os 6 dígitos recebidos' : 'Código de 6 dígitos do e-mail'}
                        className="nwa-input flex-1 min-w-[190px] font-mono tracking-widest"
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

          {secTab === 'alerts' && canEditBrand && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/40 p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[var(--foreground)]">
                    Alertas Proativos & White-Label do Workspace
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    Receba avisos no WhatsApp se um chip cair ou API falhar, e personalize logo/nome da marca.
                  </div>
                </div>
                <div className="shrink-0">
                  <AnimatedSwitch
                    checked={alertsEnabled}
                    onCheckedChange={setAlertsEnabled}
                    label={alertsEnabled ? 'Alertas Ativos' : 'Alertas Pausados'}
                  />
                </div>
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

          {secTab === 'sessions' && (
            <>
              {/* Sessões JWT Ativas & Contas OAuth Vinculadas */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AnimatedIconsax name="key" size={16} className="text-[var(--accent)]" />
                    <span className="text-xs font-bold text-[var(--foreground)]">
                      Sessões Ativas ({sessions.length}) & SSO / OAuth
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    isDisabled={saving}
                    onPress={handleLogoutAllSessions}
                    className="text-[11px] text-rose-500 font-semibold"
                  >
                    <AnimatedIconsax name="logout" size={13} />
                    <span>Encerrar Todas as Sessões</span>
                  </Button>
                </div>

                {sessions.length === 0 ? (
                  <p className="text-[11px] text-[var(--muted)]">Nenhuma sessão de refresh token registrada no momento.</p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--foreground)] truncate">
                            {s.user_agent || 'Navegador / API Client'}
                          </div>
                          <div className="text-[10px] text-[var(--muted)]">
                            IP: {s.ip_address || '-'} · Expira: {new Date(s.expires_at).toLocaleDateString('pt-BR')}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onPress={() => handleRevokeSession(s.id)}
                          className="text-[11px] text-rose-500 shrink-0"
                        >
                          Revogar
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                {oauthProviders.length > 0 && (
                  <div className="pt-2 border-t border-[var(--separator)] flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-[var(--muted)] mr-1">Vincular conta OAuth:</span>
                    {oauthProviders.map((p) => {
                      const linked = linkedOAuth.find((acc) => acc.provider === p.id);
                      return linked ? (
                        <Chip key={p.id} size="sm" variant="soft" className="text-[11px] gap-1.5">
                          <span>{p.label}: {linked.email || linked.display_name || 'Conectado'}</span>
                          <button
                            type="button"
                            onClick={() => handleUnlinkOAuth(p.id)}
                            className="text-rose-500 inline-flex items-center ml-1 cursor-pointer"
                            title={`Desvincular ${p.label}`}
                          >
                            <AnimatedIconsax name="close" size={12} />
                          </button>
                        </Chip>
                      ) : (
                        <Button
                          key={p.id}
                          size="sm"
                          variant="secondary"
                          onPress={async () => {
                            try {
                              const r = await apiFetch<{ authorizeUrl: string }>(
                                `/api/auth/oauth/${encodeURIComponent(p.id)}/link?mode=json&redirect=/`
                              );
                              if (r.authorizeUrl) window.location.href = r.authorizeUrl;
                            } catch (err: any) {
                              setFeedback({ type: 'err', text: err?.message || 'Erro ao iniciar vínculo OAuth.' });
                            }
                          }}
                          className="text-[11px] rounded-lg"
                        >
                          <AnimatedIconsax name="link" size={12} />
                          <span>Conectar {p.label}</span>
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Aplicativos OAuth 2.0 / OIDC (Authorization Code + PKCE & Client Credentials) */}
              {(user?.role === 'SUPER_ADMIN' || user?.role === 'TENANT_OWNER') && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AnimatedIconsax name="code" size={16} className="text-[var(--accent)]" />
                      <div>
                        <div className="text-xs font-bold text-[var(--foreground)]">
                          Servidor OAuth 2.0 / OIDC (Aplicativos M2M & PKCE)
                        </div>
                        <div className="text-[10px] text-[var(--muted)]">
                          Discovery em /.well-known/openid-configuration · Tokens válidos também no /api/gateway/*
                        </div>
                      </div>
                    </div>
                  </div>

                  {createdSecretBanner && (
                    <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-[11px] space-y-1">
                      <div className="font-bold text-emerald-500">
                        Credencial gerada (copie o clientSecret agora — não será exibido novamente):
                      </div>
                      <div className="font-mono break-all text-[var(--foreground)]">
                        client_id: {createdSecretBanner.clientId}
                      </div>
                      <div className="font-mono break-all text-[var(--foreground)]">
                        client_secret: {createdSecretBanner.clientSecret}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      placeholder="Nome do App (ex: ERP / n8n)"
                      className="nwa-input"
                    />
                    <Input
                      value={newClientRedirects}
                      onChange={(e) => setNewClientRedirects(e.target.value)}
                      placeholder="Redirect URIs (opcional, vírgula)"
                      className="nwa-input"
                    />
                    <div className="flex gap-2">
                      <Input
                        value={newClientScopes}
                        onChange={(e) => setNewClientScopes(e.target.value)}
                        placeholder="Escopos OAuth"
                        className="nwa-input flex-1"
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        isDisabled={saving}
                        onPress={handleCreateOAuthClient}
                        className="rounded-lg text-xs font-semibold shrink-0"
                      >
                        Criar App
                      </Button>
                    </div>
                  </div>

                  {oauthClients.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {oauthClients.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--foreground)]">
                              {c.name} <span className="font-mono text-[10px] text-[var(--muted)]">({c.clientId})</span>
                            </div>
                            <div className="text-[10px] text-[var(--muted)] truncate">Scopes: {c.scopes}</div>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onPress={() => handleDeleteOAuthClient(c.id)}
                            className="text-[11px] text-rose-500 shrink-0"
                          >
                            Revogar
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </AnimatedSheet>
  );
}
