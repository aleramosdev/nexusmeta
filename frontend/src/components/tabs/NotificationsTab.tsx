import React, { useState, useEffect } from 'react';
import {
  Bell,
  Send,
  MessageSquare,
  ShieldAlert,
  Save,
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCcw,
  Info,
  ExternalLink,
  Laptop,
  Check,
  Mail,
  Smartphone,
  RefreshCw,
  Server,
  Lock,
} from 'lucide-react';
import { api } from '../../services/api';
import type { SystemNotificationsConfig } from '../../types';
import { StepGuide } from '../common/StepGuide';
import { HeroCard, HeroButton, HeroBadge, HeroSwitch } from '../ui';
import { useApp } from '../../context/AppContext';

export const NotificationsTab: React.FC = () => {
  const { addToast } = useApp();
  const [config, setConfig] = useState<SystemNotificationsConfig | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  // Form State: Alertas Push (Telegram & Discord)
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramBotToken, setTelegramBotToken] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');

  const [discordEnabled, setDiscordEnabled] = useState(false);
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState('');

  const [notifyDisconnect, setNotifyDisconnect] = useState(true);
  const [notifyRaidAttack, setNotifyRaidAttack] = useState(true);
  const [notifyUserLock, setNotifyUserLock] = useState(true);
  const [notifyQueueFinished, setNotifyQueueFinished] = useState(true);

  // Canais Oficiais de Notificacoes e 2FA (WhatsApp Cloud, Microsoft SMTP, Google SMTP, Twilio SMS)
  const [channelsStatus, setChannelsStatus] = useState<any>(null);
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [testingChannel, setTestingChannel] = useState<string | null>(null);
  const [channelTestResults, setChannelTestResults] = useState<Record<string, { success: boolean; message: string; details?: any }>>({});
  const [testWaRecipient, setTestWaRecipient] = useState('+5521991661881');
  const [testMicrosoftRecipient, setTestMicrosoftRecipient] = useState('ale.ramos.oliveira@hotmail.com');
  const [testGoogleRecipient, setTestGoogleRecipient] = useState('ale.ramos.oliveira@gmail.com');
  const [testTwilioRecipient, setTestTwilioRecipient] = useState('+5521991661881');
  const [testBrevoRecipient, setTestBrevoRecipient] = useState('ale.ramos.oliveira@gmail.com');

  const fetchConfig = async () => {
    setIsLoading(true);
    try {
      const data = await api.getSystemNotifications();
      setConfig(data);
      setTelegramEnabled(data.telegramEnabled);
      setTelegramBotToken(data.telegramBotToken || '');
      setTelegramChatId(data.telegramChatId || '');
      setDiscordEnabled(data.discordEnabled);
      setDiscordWebhookUrl(data.discordWebhookUrl || '');
      setNotifyDisconnect(data.notifyDisconnect);
      setNotifyRaidAttack(data.notifyRaidAttack);
      setNotifyUserLock(data.notifyUserLock);
      setNotifyQueueFinished(data.notifyQueueFinished);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Carregar', message: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  const fetchChannelsStatus = async () => {
    setLoadingChannels(true);
    try {
      const res = await api.getChannelsStatus();
      if (res && res.success) {
        setChannelsStatus(res.channels);
      }
    } catch (err: any) {
      console.warn('Falha ao obter status dos canais:', err.message);
    } finally {
      setLoadingChannels(false);
    }
  };

  useEffect(() => {
    fetchConfig();
    fetchChannelsStatus();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await api.updateSystemNotifications({
        telegramEnabled,
        telegramBotToken: telegramBotToken.trim(),
        telegramChatId: telegramChatId.trim(),
        discordEnabled,
        discordWebhookUrl: discordWebhookUrl.trim(),
        notifyDisconnect,
        notifyRaidAttack,
        notifyUserLock,
        notifyQueueFinished,
      });
      setConfig(updated);
      addToast({
        type: 'success',
        title: 'Notificacoes Salvas',
        message: 'Canais de alerta e gatilhos atualizados com sucesso.',
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTest = async (channel: 'all' | 'telegram' | 'discord') => {
    setIsTesting(true);
    try {
      const res = await api.testNotification(channel);
      if (res.results.telegram || res.results.discord) {
        addToast({
          type: 'success',
          title: 'Alerta Enviado',
          message: 'Mensagem de teste entregue com sucesso no seu canal de comunicacao.',
        });
      } else {
        addToast({
          type: 'warn',
          title: 'Falha no Envio do Teste',
          message: 'Verifique se o bot do Telegram ou o Webhook do Discord estao com os tokens e URLs corretos.',
        });
      }
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro no Teste', message: err.message });
    } finally {
      setIsTesting(false);
    }
  };

  const handleTestOfficialChannel = async (channelKey: string, recipient: string) => {
    setTestingChannel(channelKey);
    try {
      const res = await api.testNotificationChannel(channelKey, recipient);
      setChannelTestResults((prev) => ({
        ...prev,
        [channelKey]: {
          success: res.success,
          message: res.message,
          details: res.details,
        },
      }));
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Teste Enviado',
          message: res.message,
        });
      } else {
        addToast({
          type: 'warn',
          title: 'Resultado do Teste',
          message: res.message,
        });
      }
    } catch (err: any) {
      setChannelTestResults((prev) => ({
        ...prev,
        [channelKey]: {
          success: false,
          message: err.message,
        },
      }));
      addToast({
        type: 'error',
        title: 'Erro de Disparo',
        message: err.message,
      });
    } finally {
      setTestingChannel(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-slate-100">
      <StepGuide
        title="Hub Oficial de Notificacoes, 2FA e Alertas em Tempo Real"
        subtitle="Disparo confiavel de codigos de seguranca via WhatsApp Cloud API Oficial, Microsoft SMTP, Google SMTP e Twilio SMS"
        steps={[
          {
            number: 1,
            title: 'WhatsApp Cloud API Oficial (Meta)',
            description: 'Envio direto via Meta Graph API v21.0 sem necessidade de escanear QR Code ou manter aparelho sincronizado.',
          },
          {
            number: 2,
            title: 'Provedores de E-mail Microsoft & Google',
            description: 'Conexoes SMTP nativas para Hotmail/Outlook e Gmail com criptografia TLS/STARTTLS.',
          },
          {
            number: 3,
            title: 'Twilio SMS Internacional',
            description: 'Transmissao direta de SMS no padrao internacional E.164 com alta taxa de entrega.',
          },
        ]}
        tip="Garantia Operacional: Caso as chaves de API externas nao estejam preenchidas, o sistema ativa automaticamente o Hub 2FA de Contingencia na tela de login, garantindo que o operador nunca fique bloqueado."
      />

      {/* SECAO: CANAIS OFICIAIS DE NOTIFICACAO E 2FA */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Server className="h-5 w-5 text-indigo-500" />
              <span>Canais Oficiais de Entrega de Codigos 2FA e Mensagens</span>
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Integracoes diretas via APIs oficiais sem necessidade de sincronizacao por QR code
            </p>
          </div>

          <HeroButton
            variant="secondary"
            size="sm"
            onClick={fetchChannelsStatus}
            loading={loadingChannels}
          >
            <RefreshCw className={`h-3.5 w-3.5 text-indigo-500 ${loadingChannels ? 'animate-spin' : ''}`} />
            <span>Atualizar Status</span>
          </HeroButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* CARD 1: META WHATSAPP CLOUD API */}
          <HeroCard className="p-5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">WhatsApp Cloud API</h3>
                    <span className="text-[11px] text-[var(--text-tertiary)]">Meta Graph API v21.0 Oficial (Sem QR Code)</span>
                  </div>
                </div>

                <HeroBadge
                  variant={channelsStatus?.whatsapp_cloud?.configured ? 'success' : 'warning'}
                  size="sm"
                >
                  {channelsStatus?.whatsapp_cloud?.configured ? 'Configurado' : 'Pendente'}
                </HeroBadge>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                Dispara codigos 2FA e notificacoes diretamente pelos servidores da Meta atraves do Phone Number ID e Access Token do sistema.
              </p>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Numero para Teste (DDI + DDD + Numero)
                </label>
                <input
                  type="text"
                  value={testWaRecipient}
                  onChange={(e) => setTestWaRecipient(e.target.value)}
                  placeholder="+5521991661881"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-emerald-500"
                />
              </div>

              {channelTestResults['whatsapp_cloud'] && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] ${
                    channelTestResults['whatsapp_cloud'].success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <p className="font-semibold">{channelTestResults['whatsapp_cloud'].message}</p>
                </div>
              )}
            </div>

            <div className="pt-4 mt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[10px] text-[var(--text-tertiary)] font-mono">META_WA_PHONE_ID &amp; TOKEN</span>
              <HeroButton
                variant="primary"
                size="sm"
                onClick={() => handleTestOfficialChannel('whatsapp_cloud', testWaRecipient)}
                loading={testingChannel === 'whatsapp_cloud'}
                className="bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)]"
              >
                <Send className="h-3 w-3" />
                <span>Testar WhatsApp</span>
              </HeroButton>
            </div>
          </HeroCard>

          {/* CARD 2: MICROSOFT SMTP (HOTMAIL / OUTLOOK) */}
          <HeroCard className="p-5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Microsoft SMTP</h3>
                    <span className="text-[11px] text-[var(--text-tertiary)]">Hotmail, Outlook e Office 365 (Porta 587)</span>
                  </div>
                </div>

                <HeroBadge
                  variant={channelsStatus?.microsoft_smtp?.configured ? 'success' : 'warning'}
                  size="sm"
                >
                  {channelsStatus?.microsoft_smtp?.configured ? 'Configurado' : 'Pendente'}
                </HeroBadge>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                Entrega de codigos e alertas via host smtp-mail.outlook.com com conexao criptografada STARTTLS.
              </p>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  E-mail Destinatario para Teste
                </label>
                <input
                  type="email"
                  value={testMicrosoftRecipient}
                  onChange={(e) => setTestMicrosoftRecipient(e.target.value)}
                  placeholder="ale.ramos.oliveira@hotmail.com"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-sky-500"
                />
              </div>

              {channelTestResults['microsoft_smtp'] && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] ${
                    channelTestResults['microsoft_smtp'].success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <p className="font-semibold">{channelTestResults['microsoft_smtp'].message}</p>
                </div>
              )}
            </div>

            <div className="pt-4 mt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[10px] text-[var(--text-tertiary)] font-mono">MICROSOFT_SMTP_USER &amp; PASS</span>
              <HeroButton
                variant="primary"
                size="sm"
                onClick={() => handleTestOfficialChannel('microsoft_smtp', testMicrosoftRecipient)}
                loading={testingChannel === 'microsoft_smtp'}
                className="bg-sky-600 hover:bg-sky-500"
              >
                <Send className="h-3 w-3" />
                <span>Testar Hotmail</span>
              </HeroButton>
            </div>
          </HeroCard>

          {/* CARD 3: GOOGLE GMAIL SMTP */}
          <HeroCard className="p-5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Google Gmail SMTP</h3>
                    <span className="text-[11px] text-[var(--text-tertiary)]">smtp.gmail.com (Senha de App de 16 Digitos)</span>
                  </div>
                </div>

                <HeroBadge
                  variant={channelsStatus?.google_smtp?.configured ? 'success' : 'warning'}
                  size="sm"
                >
                  {channelsStatus?.google_smtp?.configured ? 'Configurado' : 'Pendente'}
                </HeroBadge>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                Envio confiavel para contas Google Workspace ou Gmail utilizando App Passwords com SSL/TLS.
              </p>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  E-mail Destinatario para Teste
                </label>
                <input
                  type="email"
                  value={testGoogleRecipient}
                  onChange={(e) => setTestGoogleRecipient(e.target.value)}
                  placeholder="ale.ramos.oliveira@gmail.com"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-rose-500"
                />
              </div>

              {channelTestResults['google_smtp'] && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] ${
                    channelTestResults['google_smtp'].success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <p className="font-semibold">{channelTestResults['google_smtp'].message}</p>
                </div>
              )}
            </div>

            <div className="pt-4 mt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[10px] text-[var(--text-tertiary)] font-mono">GOOGLE_SMTP_USER &amp; PASS</span>
              <HeroButton
                variant="primary"
                size="sm"
                onClick={() => handleTestOfficialChannel('google_smtp', testGoogleRecipient)}
                loading={testingChannel === 'google_smtp'}
                className="bg-rose-600 hover:bg-rose-500"
              >
                <Send className="h-3 w-3" />
                <span>Testar Gmail</span>
              </HeroButton>
            </div>
          </HeroCard>

          {/* CARD 4: TWILIO SMS API */}
          <HeroCard className="p-5 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Twilio SMS API</h3>
                    <span className="text-[11px] text-[var(--text-tertiary)]">Twilio REST Messages Oficial (E.164)</span>
                  </div>
                </div>

                <HeroBadge
                  variant={channelsStatus?.twilio_sms?.configured ? 'success' : 'warning'}
                  size="sm"
                >
                  {channelsStatus?.twilio_sms?.configured ? 'Configurado' : 'Pendente'}
                </HeroBadge>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                Disparo instantaneo de SMS diretamente para chips de qualquer operadora no formato internacional.
              </p>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Telefone Destinatario para Teste
                </label>
                <input
                  type="text"
                  value={testTwilioRecipient}
                  onChange={(e) => setTestTwilioRecipient(e.target.value)}
                  placeholder="+5521991661881"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-indigo-500"
                />
              </div>

              {channelTestResults['twilio_sms'] && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] ${
                    channelTestResults['twilio_sms'].success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <p className="font-semibold">{channelTestResults['twilio_sms'].message}</p>
                </div>
              )}
            </div>

            <div className="pt-4 mt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[10px] text-[var(--text-tertiary)] font-mono">TWILIO_ACCOUNT_SID &amp; TOKEN</span>
              <HeroButton
                variant="primary"
                size="sm"
                onClick={() => handleTestOfficialChannel('twilio_sms', testTwilioRecipient)}
                loading={testingChannel === 'twilio_sms'}
                className="bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)]"
              >
                <Send className="h-3 w-3" />
                <span>Testar SMS</span>
              </HeroButton>
            </div>
          </HeroCard>

          {/* CARD: BREVO EMAIL VIA HTTPS */}
          <HeroCard className="p-5 flex flex-col justify-between md:col-span-2">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20">
                    <Mail className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Brevo E-mail (HTTPS)</h3>
                    <span className="text-[11px] text-[var(--text-tertiary)]">Plano gratuito: 300 e-mails por dia, porta 443</span>
                  </div>
                </div>
                <HeroBadge
                  variant={channelsStatus?.brevo_email?.configured ? 'success' : 'warning'}
                  size="sm"
                >
                  {channelsStatus?.brevo_email?.configured ? 'Configurado' : 'Pendente'}
                </HeroBadge>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Use este canal quando sua rede ou provedor de internet bloquear as portas SMTP (25, 465, 587). O envio acontece pela mesma porta usada para abrir sites, entao nao e bloqueado. O sistema tenta este canal primeiro e usa Microsoft/Google SMTP como reserva.
              </p>
              <div>
                <label htmlFor="test-brevo-recipient" className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  E-mail Destinatario para Teste
                </label>
                <input
                  id="test-brevo-recipient"
                  type="email"
                  value={testBrevoRecipient}
                  onChange={(e) => setTestBrevoRecipient(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-teal-500"
                />
              </div>
              {channelTestResults['brevo_email'] && (
                <div
                  role="status"
                  className={`p-2.5 rounded-xl border text-[11px] ${
                    channelTestResults['brevo_email'].success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <p className="font-semibold">{channelTestResults['brevo_email'].message}</p>
                </div>
              )}
            </div>
            <div className="pt-4 mt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[10px] text-[var(--text-tertiary)] font-mono">BREVO_API_KEY &amp; SENDER</span>
              <HeroButton
                variant="primary"
                size="sm"
                onClick={() => handleTestOfficialChannel('brevo_email', testBrevoRecipient)}
                loading={testingChannel === 'brevo_email'}
                className="bg-teal-600 hover:bg-teal-500"
              >
                <Send className="h-3 w-3" aria-hidden="true" />
                <span>Testar Brevo</span>
              </HeroButton>
            </div>
          </HeroCard>
        </div>

        {/* BANNER INFORMATIVO: HUB DE CONTINGENCIA */}
        <HeroCard className="p-4 bg-emerald-500/5 border border-emerald-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                Hub 2FA de Contingencia Universal Ativo
              </h4>
              <p className="text-[11px] text-[var(--text-secondary)]">
                O operador nunca fica bloqueado: os codigos gerados sao sincronizados no painel do login com auto-preenchimento ou copia em 1 clique mesmo enquanto as chaves de API externas estiverem em calibracao.
              </p>
            </div>
          </div>
          <HeroBadge variant="success" size="sm">
            Ativo
          </HeroBadge>
        </HeroCard>
      </div>

      <hr className="border-[var(--border-subtle)]" />

      {/* SECAO: ALERTAS OPERACIONAIS EM TEMPO REAL (TELEGRAM & DISCORD) */}
      <form onSubmit={handleSave} className="space-y-6">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Bell className="h-5 w-5 text-emerald-500" />
              <span>Alertas Operacionais Push (Telegram &amp; Discord)</span>
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Notificacoes push instantaneas no celular para desconexao, ataques de raid ou bloqueios
            </p>
          </div>

          <div className="flex items-center gap-2">
            <HeroButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleSendTest('all')}
              loading={isTesting}
              disabled={!telegramEnabled && !discordEnabled}
            >
              <Send className="h-3.5 w-3.5 text-cyan-500" />
              <span>Enviar Teste</span>
            </HeroButton>

            <HeroButton
              type="submit"
              variant="primary"
              size="sm"
              loading={isSaving}
              className="bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)]"
            >
              <Save className="h-4 w-4" />
              <span>Salvar Alertas</span>
            </HeroButton>
          </div>
        </div>

        {/* Grid de Canais: Telegram e Discord */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* CARD: TELEGRAM BOT */}
          <HeroCard className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
                  <Send className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Telegram Bot API</h3>
                  <span className="text-[11px] text-[var(--text-tertiary)]">Notificacoes diretas no chat do operador</span>
                </div>
              </div>

              <HeroSwitch
                checked={telegramEnabled}
                onChange={setTelegramEnabled}
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Telegram Bot Token
                </label>
                <input
                  type="text"
                  value={telegramBotToken}
                  onChange={(e) => setTelegramBotToken(e.target.value)}
                  placeholder="Ex: 123456789:ABCdefGHIjklMNOpqrSTUvwxYZ"
                  disabled={!telegramEnabled}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] font-mono placeholder-[var(--text-tertiary)] focus:border-emerald-500 focus:outline-none disabled:opacity-50"
                />
                <span className="block text-[10px] text-[var(--text-tertiary)] mt-1">
                  Gerado pelo @BotFather ao criar um novo bot.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Chat ID do Operador
                </label>
                <input
                  type="text"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="Ex: 987654321"
                  disabled={!telegramEnabled}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] font-mono placeholder-[var(--text-tertiary)] focus:border-emerald-500 focus:outline-none disabled:opacity-50"
                />
                <span className="block text-[10px] text-[var(--text-tertiary)] mt-1">
                  Obtenha iniciando conversa com o bot @userinfobot no Telegram.
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <HeroButton
                variant="ghost"
                size="sm"
                onClick={() => handleSendTest('telegram')}
                disabled={isTesting || !telegramEnabled || !telegramBotToken || !telegramChatId}
                className="text-cyan-600 dark:text-cyan-400 font-semibold"
              >
                Disparar Teste Isolado no Telegram &rarr;
              </HeroButton>
            </div>
          </HeroCard>

          {/* CARD: DISCORD WEBHOOK */}
          <HeroCard className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                  <Laptop className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Discord Webhook</h3>
                  <span className="text-[11px] text-[var(--text-tertiary)]">Alertas em canais de monitoramento do servidor</span>
                </div>
              </div>

              <HeroSwitch
                checked={discordEnabled}
                onChange={setDiscordEnabled}
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Webhook URL do Canal
                </label>
                <input
                  type="url"
                  value={discordWebhookUrl}
                  onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  disabled={!discordEnabled}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] font-mono placeholder-[var(--text-tertiary)] focus:border-emerald-500 focus:outline-none disabled:opacity-50"
                />
                <span className="block text-[10px] text-[var(--text-tertiary)] mt-1">
                  Copie a URL em Integracoes &gt; Webhooks nas configuracoes do seu canal do Discord.
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <HeroButton
                variant="ghost"
                size="sm"
                onClick={() => handleSendTest('discord')}
                disabled={isTesting || !discordEnabled || !discordWebhookUrl}
                className="text-indigo-600 dark:text-indigo-400 font-semibold"
              >
                Disparar Teste Isolado no Discord &rarr;
              </HeroButton>
            </div>
          </HeroCard>
        </div>

        {/* Card: Gatilhos de Notificacoes */}
        <HeroCard className="p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Gatilhos de Eventos Criticos
              </h3>
              <span className="text-[11px] text-[var(--text-secondary)]">
                Selecione quais eventos geram notificacao imediata para o operador
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <div>
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Desconexao do WhatsApp
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)]">
                  Avisa quando o socket cair ou precisar de novo QR Code
                </span>
              </div>
              <HeroSwitch
                checked={notifyDisconnect}
                onChange={setNotifyDisconnect}
              />
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <div>
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Ataques de Raid / Bots em Grupos
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)]">
                  Avisa quando a defesa automatica neutralizar invasores
                </span>
              </div>
              <HeroSwitch
                checked={notifyRaidAttack}
                onChange={setNotifyRaidAttack}
              />
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <div>
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Bloqueios por Forca Bruta no MySQL
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)]">
                  Avisa quando uma conta de operador for travada apos 5 erros
                </span>
              </div>
              <HeroSwitch
                checked={notifyUserLock}
                onChange={setNotifyUserLock}
              />
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              <div>
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Fim de Ciclo de Campanhas
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)]">
                  Avisa quando a fila de disparos programados for concluida
                </span>
              </div>
              <HeroSwitch
                checked={notifyQueueFinished}
                onChange={setNotifyQueueFinished}
              />
            </div>
          </div>
        </HeroCard>
      </form>
    </div>
  );
};
