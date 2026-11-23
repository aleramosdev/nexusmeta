import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env.js';
import { billingRepository } from '../../repositories/billingRepository.js';
import { inboxRepository } from '../../repositories/inboxRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { logService } from '../audit/logService.js';
import { emailService } from '../emailService.js';
import { cryptoService } from '../security/cryptoService.js';
import { escapeHtml } from '../security/urlSafety.js';
import { tenantService } from '../tenantService.js';

class PaymentService {
  private async resolveSuperAdminProviderSecret(provider: 'mercadopago' | 'paypal' | 'paypal_secret'): Promise<string> {
    const enc = await billingRepository.findSuperAdminProviderEncryptedKey(provider).catch(() => null);
    if (enc) {
      return cryptoService.decrypt(enc);
    }
    return '';
  }

  private async getMercadoPagoToken(): Promise<string> {
    return (await this.resolveSuperAdminProviderSecret('mercadopago')) || env.mercadoPagoAccessToken;
  }

  private getMercadoPagoNotificationUrl(): string | undefined {
    const raw =
      env.mercadoPagoWebhookUrl ||
      (env.publicAppUrl ? `${env.publicAppUrl.replace(/\/$/, '')}/api/billing/webhook/mercadopago` : '');
    if (!raw) return undefined;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' || /^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname)) {
        return undefined;
      }
      return parsed.toString();
    } catch {
      return undefined;
    }
  }

  private extractBareEmail(raw?: string | null): string {
    const str = String(raw || '').trim();
    const angle = str.match(/<([^>\s]+@[^>\s]+)>/);
    return (angle ? angle[1] : str).trim().toLowerCase();
  }

  private isPublicDeliverableEmail(email?: string | null): boolean {
    const clean = this.extractBareEmail(email);
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(clean)) {
      return false;
    }
    const domain = clean.split('@')[1] || '';
    if (/(^|\.)(local|localhost|internal|invalid|test|example|lan)$/i.test(domain)) {
      return false;
    }
    if (/^(example|test|localhost|invalid)\./i.test(domain)) {
      return false;
    }
    return true;
  }

  private async resolveMercadoPagoPayerEmail(tenantId: string, preferredEmail?: string | null): Promise<string> {
    if (this.isPublicDeliverableEmail(preferredEmail)) {
      return this.extractBareEmail(preferredEmail);
    }

    const owner = await billingRepository.findTenantOwnerEmail(tenantId).catch(() => null);
    if (owner?.email && this.isPublicDeliverableEmail(owner.email)) {
      return this.extractBareEmail(owner.email);
    }

    const envCandidates = [env.adminInitialSecondaryEmail, env.smtpFrom, env.smtpUser];
    for (const candidate of envCandidates) {
      if (this.isPublicDeliverableEmail(candidate)) {
        return this.extractBareEmail(candidate);
      }
    }

    return 'pagamentos@nexuswa.com.br';
  }

  private getPayPalBaseUrl(): string {
    return env.paypalMode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  }

  public async getPayPalAccessToken(): Promise<string> {
    const clientId = (await this.resolveSuperAdminProviderSecret('paypal')) || env.paypalClientId;
    const clientSecret = (await this.resolveSuperAdminProviderSecret('paypal_secret')) || env.paypalClientSecret;
    if (!clientId || !clientSecret) {
      throw new Error('Credenciais PayPal não configuradas no sistema ou ambiente.');
    }
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await resilientFetch(
      'paypal-oauth',
      `${this.getPayPalBaseUrl()}/v1/oauth2/token`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
      },
      { timeoutMs: 12000, retries: 1 }
    );
    const data: any = await res.json();
    if (!res.ok ||!data.access_token) {
      throw new Error(data.error_description || 'Falha ao autenticar no PayPal');
    }
    return data.access_token;
  }

  public async createMercadoPagoPix(params: {
    tenantId: string;
    planId: string;
    payerEmail: string;
    payerName: string;
  }) {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken) {
      throw new Error('Token do Mercado Pago não configurado.');
    }
    const plan = await billingRepository.findPlanById(params.planId);
    if (!plan) throw new Error('Plano não encontrado.');
    const prorata = await this.calculateProrata(params.tenantId, params.planId);
    if (prorata.isPlanSwitch && prorata.proratedAmount === 0) {
      throw new Error('Seu crédito proporcional atual já cobre o novo plano. Use a troca imediata gratuita.');
    }
    const amount = prorata.isPlanSwitch ? Math.max(1, prorata.proratedAmount) : Number(plan.price_monthly);
    const paymentId = uuidv4();
    const expiresAtDate = new Date(Date.now() + 10 * 60 * 1000);
    const mpExpiration = expiresAtDate.toISOString().replace('Z', '+00:00');

    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const nameParts = String(params.payerName || 'Cliente NexusWA')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const firstName = nameParts[0] || 'Cliente';
    const lastName = nameParts.slice(1).join(' ') || 'NexusWA';

    const notificationUrl = this.getMercadoPagoNotificationUrl();
    const sendPixRequest = async (emailToSend: string, idempotencyKey: string) => {
      const body: Record<string, any> = {
        transaction_amount: amount,
        description: `Assinatura NexusWA - Plano ${plan.name} (Mensal)`,
        payment_method_id: 'pix',
        external_reference: `${paymentId}:${idempotencyKey.slice(0, 8)}`,
        date_of_expiration: mpExpiration,
        payer: {
          email: emailToSend,
          first_name: firstName,
          last_name: lastName,
        },
      };
      if (notificationUrl) {
        body.notification_url = notificationUrl;
      }

      const res = await resilientFetch(
        'mercadopago-payments',
        'https://api.mercadopago.com/v1/payments',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(body),
        },
        { timeoutMs: 15000, retries: 0 }
      );
      const mpData: any = await res.json();
      return { res, mpData };
    };

    let { res, mpData } = await sendPixRequest(payerEmail, `${paymentId}-${uuidv4()}`);
    if (!res.ok && payerEmail !== 'pagamentos@nexuswa.com.br') {
      const rawErr = `${mpData?.message || ''} ${JSON.stringify(mpData?.cause || [])}`.toLowerCase();
      if (rawErr.includes('email') || rawErr.includes('payer')) {
        ({ res, mpData } = await sendPixRequest('pagamentos@nexuswa.com.br', `${paymentId}-${uuidv4()}`));
      }
    }

    if (!res.ok) {
      const causeDesc = Array.isArray(mpData?.cause)
        ? mpData.cause.map((c: any) => c?.description || c?.code).filter(Boolean).join('; ')
        : '';
      console.error('[PaymentService] Erro PIX Mercado Pago:', res.status, mpData?.message, causeDesc);
      throw new Error(causeDesc || mpData?.message || 'Erro ao gerar cobrança PIX no Mercado Pago.');
    }

    const qrCode = mpData?.point_of_interaction?.transaction_data?.qr_code || null;
    const qrBase64 = mpData?.point_of_interaction?.transaction_data?.qr_code_base64 || null;
    const ticketUrl = mpData?.point_of_interaction?.transaction_data?.ticket_url || null;
    if (!qrCode && !qrBase64) {
      console.error('[PaymentService] PIX Mercado Pago retornou sem QR Code:', mpData?.id, mpData?.status_detail);
      throw new Error('Mercado Pago não retornou o código PIX. Verifique se há uma chave PIX cadastrada na conta recebedora.');
    }

    await billingRepository.insertPayment({
      id: paymentId,
      tenantId: params.tenantId,
      planId: params.planId,
      gateway: 'mercadopago',
      method: 'pix',
      externalId: String(mpData.id),
      status: 'pending',
      amount,
      currency: 'BRL',
      qrCode,
      qrCodeBase64: qrBase64,
      checkoutUrl: ticketUrl,
      metadataJson: JSON.stringify({
        mpStatus: mpData.status,
        expiresAt: expiresAtDate.toISOString(),
        prorataDiscount: prorata.unusedCredit,
        originalAmount: Number(plan.price_monthly),
      }),
    });

    return {
      paymentId,
      externalId: String(mpData.id),
      amount,
      qrCode,
      qrBase64,
      qrCodeBase64: qrBase64,
      checkoutUrl: ticketUrl,
      expiresAt: expiresAtDate.toISOString(),
    };
  }

  public async createGroupRentalPix(params: {
    tenantId: string;
    groupJid: string;
    groupName: string;
    amount: number;
    days?: number;
    payerEmail?: string | null;
    payerName?: string | null;
  }): Promise<{
    paymentId: string;
    externalId: string | null;
    amount: number;
    qrCode: string;
    qrCodeBase64: string | null;
    checkoutUrl: string | null;
    expiresAt: string;
    isLiveMercadoPago: boolean;
  }> {
    const cleanAmount = Math.max(1, Number(Number(params.amount || 30).toFixed(2)));
    const days = Math.max(1, Math.min(365, Number(params.days || 30)));
    const paymentId = uuidv4();
    const expiresAtDate = new Date(Date.now() + 30 * 60 * 1000);
    const tenantData = await tenantService.getById(params.tenantId).catch(() => null);
    const planId = tenantData?.tenant?.planId || tenantData?.plan?.id || 'starter';
    const mpToken = await this.getMercadoPagoToken();

    if (!mpToken) {
      const staticCode = `00020126580014BR.GOV.BCB.PIX0136nexuswa-aluguel-${paymentId.slice(0, 8)}5204000053039865405${cleanAmount.toFixed(2)}5802BR5913NEXUSWA BOT6009SAO PAULO62070503***6304ABCD`;
      return {
        paymentId,
        externalId: null,
        amount: cleanAmount,
        qrCode: staticCode,
        qrCodeBase64: null,
        checkoutUrl: null,
        expiresAt: expiresAtDate.toISOString(),
        isLiveMercadoPago: false,
      };
    }

    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const notificationUrl = this.getMercadoPagoNotificationUrl();
    const body: Record<string, any> = {
      transaction_amount: cleanAmount,
      description: `Renovação Aluguel Grupo (${params.groupName.slice(0, 45)}) - ${days} dias`,
      payment_method_id: 'pix',
      external_reference: `rental:${paymentId}`,
      date_of_expiration: expiresAtDate.toISOString().replace('Z', '+00:00'),
      payer: {
        email: payerEmail,
        first_name: (params.payerName || 'Grupo').split(/\s+/)[0] || 'Grupo',
        last_name: 'NexusWA',
      },
    };
    if (notificationUrl) body.notification_url = notificationUrl;

    const res = await resilientFetch(
      'mercadopago-rental-pix',
      'https://api.mercadopago.com/v1/payments',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `rental-${paymentId}`,
        },
        body: JSON.stringify(body),
      },
      { timeoutMs: 15000, retries: 0 }
    );
    const mpData: any = await res.json();
    if (!res.ok) {
      throw new Error(mpData?.message || 'Erro ao gerar PIX de renovação do grupo no Mercado Pago.');
    }

    const qrCode = String(mpData?.point_of_interaction?.transaction_data?.qr_code || '');
    const qrBase64 = mpData?.point_of_interaction?.transaction_data?.qr_code_base64
      ? String(mpData.point_of_interaction.transaction_data.qr_code_base64)
      : null;
    const ticketUrl = mpData?.point_of_interaction?.transaction_data?.ticket_url || null;

    await billingRepository.insertPayment({
      id: paymentId,
      tenantId: params.tenantId,
      planId,
      gateway: 'mercadopago',
      method: 'group_rental_pix',
      externalId: String(mpData.id),
      status: 'pending',
      amount: cleanAmount,
      currency: 'BRL',
      qrCode: qrCode || null,
      qrCodeBase64: qrBase64,
      checkoutUrl: ticketUrl,
      metadataJson: JSON.stringify({
        type: 'group_rental',
        groupJid: params.groupJid,
        groupName: params.groupName,
        days,
        expiresAt: expiresAtDate.toISOString(),
      }),
    });

    return {
      paymentId,
      externalId: String(mpData.id),
      amount: cleanAmount,
      qrCode,
      qrCodeBase64: qrBase64,
      checkoutUrl: ticketUrl,
      expiresAt: expiresAtDate.toISOString(),
      isLiveMercadoPago: true,
    };
  }

  public async calculateProrata(tenantId: string, targetPlanId: string) {
    const targetPlan = await billingRepository.findPlanById(targetPlanId);
    if (!targetPlan) throw new Error('Plano de destino não encontrado.');
    const targetPrice = Number(targetPlan.price_monthly);

    const tenantData = await tenantService.getById(tenantId);
    const currentPlan = tenantData?.plan;
    const tenant = tenantData?.tenant;

    if (
      tenant &&
      currentPlan &&
      tenant.subscriptionStatus === 'ACTIVE' &&
      tenant.currentPeriodEnd &&
      tenant.planId !== targetPlanId
    ) {
      const endMs = new Date(tenant.currentPeriodEnd).getTime();
      const nowMs = Date.now();
      if (endMs > nowMs) {
        const daysRemaining = Math.max(0, Math.min(30, Math.ceil((endMs - nowMs) / 86400000)));
        const currentPrice = Number(currentPlan.priceMonthly || 0);
        const unusedCredit = Number(((currentPrice / 30) * daysRemaining).toFixed(2));
        const proratedAmount = Number(Math.max(0, targetPrice - unusedCredit).toFixed(2));
        return {
          isPlanSwitch: true,
          currentPlanId: currentPlan.id,
          currentPlanName: currentPlan.name,
          currentPrice,
          targetPlanId: targetPlan.id,
          targetPlanName: targetPlan.name,
          targetPrice,
          daysRemaining,
          unusedCredit,
          proratedAmount,
        };
      }
    }

    return {
      isPlanSwitch: false,
      currentPlanId: currentPlan?.id || null,
      currentPlanName: currentPlan?.name || null,
      currentPrice: Number(currentPlan?.priceMonthly || 0),
      targetPlanId: targetPlan.id,
      targetPlanName: targetPlan.name,
      targetPrice,
      daysRemaining: 0,
      unusedCredit: 0,
      proratedAmount: targetPrice,
    };
  }

  public async switchTenantPlanWithCredit(tenantId: string, targetPlanId: string) {
    const prorata = await this.calculateProrata(tenantId, targetPlanId);
    if (!prorata.isPlanSwitch || prorata.proratedAmount > 0) {
      throw new Error('A troca sem custo só está disponível quando o crédito proporcional cobre o valor do plano.');
    }
    const paymentId = uuidv4();
    await billingRepository.switchPlanWithProrataTx({
      paymentId,
      tenantId,
      targetPlanId,
      externalId: `prorata-${paymentId.slice(0, 8)}`,
      metadataJson: JSON.stringify({ type: 'prorata_switch', ...prorata }),
    });
    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'action',
      title: `Plano alterado para ${prorata.targetPlanName} utilizando crédito proporcional`,
      actionTaken: 'plan_switched_prorata',
      details: prorata,
    });
    return { switched: true, paymentId, prorata };
  }

  private translateMercadoPagoCardRejection(statusDetail?: string): string {
    const map: Record<string, string> = {
      cc_rejected_bad_filled_card_number: 'Número do cartão incorreto. Verifique os dígitos e tente novamente.',
      cc_rejected_bad_filled_date: 'Data de validade do cartão inválida.',
      cc_rejected_bad_filled_other: 'Dados do cartão inválidos. Confira as informações preenchidas.',
      cc_rejected_bad_filled_security_code: 'Código de segurança (CVV) inválido.',
      cc_rejected_blacklist: 'Cartão não autorizado para esta transação.',
      cc_rejected_call_for_authorize: 'É necessário autorizar a compra junto ao banco emissor do cartão.',
      cc_rejected_card_disabled: 'Cartão desabilitado. Entre em contato com o banco emissor.',
      cc_rejected_duplicated_payment: 'Pagamento duplicado detectado. Aguarde alguns instantes.',
      cc_rejected_high_risk: 'Pagamento recusado por política antifraude do emissor.',
      cc_rejected_insufficient_amount: 'Saldo ou limite insuficiente no cartão.',
      cc_rejected_invalid_installments: 'Parcelamento não suportado para este cartão.',
      cc_rejected_max_attempts: 'Limite de tentativas excedido para este cartão.',
      cc_rejected_other_reason: 'Pagamento recusado pelo banco emissor. Tente outro cartão.',
    };
    return map[String(statusDetail || '')] || 'Pagamento não autorizado pelo banco emissor. Confira os dados ou tente outro cartão.';
  }

  public async processMercadoPagoTransparentCard(params: {
    tenantId: string;
    planId: string;
    cardType: 'credit' | 'debit';
    cardTokenId: string;
    paymentMethodId?: string;
    issuerId?: string;
    payerEmail: string;
    payerName: string;
    identificationType?: string;
    identificationNumber?: string;
    lastFourDigits?: string;
  }) {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken) {
      throw new Error('Token do Mercado Pago não configurado.');
    }
    if (!params.cardTokenId) {
      throw new Error('Token do cartão não gerado. Preencha os dados do cartão no formulário.');
    }

    const plan = await billingRepository.findPlanById(params.planId);
    if (!plan) throw new Error('Plano não encontrado.');

    const prorata = await this.calculateProrata(params.tenantId, params.planId);
    if (prorata.isPlanSwitch && prorata.proratedAmount === 0) {
      const switched = await this.switchTenantPlanWithCredit(params.tenantId, params.planId);
      return {
        paymentId: switched.paymentId,
        externalId: switched.paymentId,
        status: 'approved',
        amount: 0,
        method: 'manual',
        cardType: params.cardType,
        message: 'Plano alterado imediatamente usando o crédito proporcional do ciclo atual!',
      };
    }

    const chargeAmount = prorata.isPlanSwitch ? Math.max(1, prorata.proratedAmount) : Number(plan.price_monthly);
    const paymentId = uuidv4();
    const cardType = params.cardType === 'debit' ? 'debit' : 'credit';
    const methodCol = cardType === 'debit' ? 'debit_card' : 'credit_card';
    const cardLabel = cardType === 'debit' ? 'Cartão de Débito' : 'Cartão de Crédito';
    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const notificationUrl = this.getMercadoPagoNotificationUrl();
    const nameParts = String(params.payerName || 'Cliente NexusWA').trim().split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] || 'Cliente';
    const lastName = nameParts.slice(1).join(' ') || 'NexusWA';
    const cleanDoc = String(params.identificationNumber || '').replace(/\D/g, '');

    let mpStatus = 'pending';
    let mpStatusDetail = '';
    let externalId = '';
    let usedPreapproval = false;

    // Para Cartão de Crédito sem desconto pró-rata divergente, tenta assinatura recorrente nativa /preapproval com card_token_id (100% interno)
    if (cardType === 'credit' && !prorata.isPlanSwitch) {
      const preBody: Record<string, any> = {
        reason: `Assinatura Mensal NexusWA (${cardLabel}) - Plano ${plan.name}`,
        external_reference: `${params.tenantId}:${params.planId}:${paymentId}`,
        payer_email: payerEmail,
        card_token_id: params.cardTokenId,
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: chargeAmount,
          currency_id: 'BRL',
        },
        status: 'authorized',
      };
      try {
        const preRes = await resilientFetch(
          'mercadopago-preapproval',
          'https://api.mercadopago.com/preapproval',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${mpToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(preBody),
          },
          { timeoutMs: 15000, retries: 0 }
        );
        const preData: any = await preRes.json();
        if (preRes.ok && preData?.id && (preData.status === 'authorized' || preData.status === 'active')) {
          usedPreapproval = true;
          externalId = String(preData.id);
          mpStatus = 'approved';
        }
      } catch {
        // Segue para cobrança direta transparente /v1/payments
      }
    }

    if (!usedPreapproval) {
      const payBody: Record<string, any> = {
        transaction_amount: chargeAmount,
        token: params.cardTokenId,
        description: `Assinatura Mensal NexusWA (${cardLabel}) - Plano ${plan.name}`,
        installments: 1,
        external_reference: `${params.tenantId}:${params.planId}:${paymentId}`,
        payer: {
          email: payerEmail,
          first_name: firstName,
          last_name: lastName,
          ...(cleanDoc
            ? {
                identification: {
                  type: params.identificationType || (cleanDoc.length > 11 ? 'CNPJ' : 'CPF'),
                  number: cleanDoc,
                },
              }
            : {}),
        },
      };
      if (params.paymentMethodId) {
        payBody.payment_method_id = params.paymentMethodId;
      }
      if (params.issuerId) {
        payBody.issuer_id = params.issuerId;
      }
      if (notificationUrl) {
        payBody.notification_url = notificationUrl;
      }

      const res = await resilientFetch(
        'mercadopago-payments',
        'https://api.mercadopago.com/v1/payments',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `${paymentId}-${uuidv4()}`,
          },
          body: JSON.stringify(payBody),
        },
        { timeoutMs: 15000, retries: 0 }
      );
      const mpData: any = await res.json();
      if (!res.ok) {
        const causeDesc = Array.isArray(mpData?.cause)
          ? mpData.cause.map((c: any) => c?.description || c?.code).filter(Boolean).join('; ')
          : '';
        throw new Error(causeDesc || mpData?.message || 'Erro ao processar pagamento com cartão no Mercado Pago.');
      }

      externalId = String(mpData.id);
      mpStatus = String(mpData.status || 'pending');
      mpStatusDetail = String(mpData.status_detail || '');
    }

    const dbStatus = mpStatus === 'approved' ? 'approved' : mpStatus === 'rejected' ? 'rejected' : 'pending';
    await billingRepository.insertPayment({
      id: paymentId,
      tenantId: params.tenantId,
      planId: params.planId,
      gateway: 'mercadopago',
      method: methodCol,
      externalId,
      status: dbStatus,
      amount: chargeAmount,
      currency: 'BRL',
      paidAt: dbStatus === 'approved' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
      metadataJson: JSON.stringify({
        type: usedPreapproval ? 'transparent_preapproval' : 'transparent_card',
        cardType,
        paymentMethodId: params.paymentMethodId || null,
        lastFourDigits: params.lastFourDigits || null,
        statusDetail: mpStatusDetail || null,
        prorataDiscount: prorata.unusedCredit,
        originalAmount: Number(plan.price_monthly),
      }),
    });

    if (dbStatus === 'approved') {
      await this.activateTenantPlan(params.tenantId, params.planId, 'mercadopago', externalId, true);
      return {
        paymentId,
        externalId,
        status: 'approved',
        amount: chargeAmount,
        method: methodCol,
        cardType,
        message: `Pagamento via ${cardLabel} aprovado! Sua assinatura mensal está ativa.`,
      };
    }

    if (dbStatus === 'rejected') {
      const tenantData = await tenantService.getById(params.tenantId);
      if (tenantData?.tenant.subscriptionStatus === 'ACTIVE') {
        await billingRepository.setTenantSubscriptionStatus(params.tenantId, 'PAST_DUE');
      }
      throw new Error(this.translateMercadoPagoCardRejection(mpStatusDetail));
    }

    return {
      paymentId,
      externalId,
      status: 'pending',
      amount: chargeAmount,
      method: methodCol,
      cardType,
      message: `Pagamento via ${cardLabel} em análise pelo emissor. Assim que aprovado, o plano será liberado automaticamente.`,
    };
  }

  public async createMercadoPagoCardSubscription(params: {
    tenantId: string;
    planId: string;
    payerEmail: string;
    backUrl: string;
    cardType?: 'credit' | 'debit';
  }) {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken) {
      throw new Error('Token do Mercado Pago não configurado.');
    }
    const plan = await billingRepository.findPlanById(params.planId);
    if (!plan) throw new Error('Plano não encontrado.');
    const prorata = await this.calculateProrata(params.tenantId, params.planId);
    if (prorata.isPlanSwitch && prorata.proratedAmount === 0) {
      throw new Error('Seu crédito proporcional atual já cobre o novo plano. Use a troca imediata gratuita.');
    }
    const amount = prorata.isPlanSwitch ? Math.max(1, prorata.proratedAmount) : Number(plan.price_monthly);
    const paymentId = uuidv4();
    const cardType = params.cardType === 'debit' ? 'debit' : 'credit';
    const cardLabel = cardType === 'debit' ? 'Cartão de Débito' : 'Cartão de Crédito';

    // Cria assinatura recorrente automatica mensal (Cartao de Credito ou Debito)
    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const isPublicHttpsBackUrl = /^https:\/\/(?!localhost\b|127\.0\.0\.1\b)/i.test(params.backUrl);
    if (!isPublicHttpsBackUrl) {
      return this.createMercadoPagoCheckoutPro({ ...params, cardType });
    }

    const preapprovalBody = {
      reason: `Assinatura Mensal NexusWA (${cardLabel}) - Plano ${plan.name}`,
      external_reference: `${params.tenantId}:${params.planId}:${paymentId}`,
      payer_email: payerEmail,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: amount,
        currency_id: 'BRL',
      },
      back_url: params.backUrl,
      status: 'pending',
    };

    const res = await resilientFetch(
      'mercadopago-preapproval',
      'https://api.mercadopago.com/preapproval',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(preapprovalBody),
      },
      { timeoutMs: 15000, retries: 0 }
    );

    const data: any = await res.json();
    if (!res.ok || !data?.init_point) {
      // Fallback para Checkout Pro (que aceita Debito, Credito e Pix) caso conta MP exija
      return this.createMercadoPagoCheckoutPro({ ...params, cardType });
    }

    await billingRepository.insertPayment({
      id: paymentId,
      tenantId: params.tenantId,
      planId: params.planId,
      gateway: 'mercadopago',
      method: cardType === 'debit' ? 'debit_subscription' : 'subscription',
      externalId: String(data.id),
      status: 'pending',
      amount,
      currency: 'BRL',
      checkoutUrl: data.init_point,
      metadataJson: JSON.stringify({ type: 'preapproval', cardType }),
    });

    return {
      paymentId,
      externalId: String(data.id),
      amount,
      checkoutUrl: data.init_point,
      method: cardType === 'debit' ? 'debit_subscription' : 'subscription',
    };
  }

  public async createMercadoPagoCheckoutPro(params: {
    tenantId: string;
    planId: string;
    payerEmail: string;
    backUrl: string;
    cardType?: 'credit' | 'debit';
  }) {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken) {
      throw new Error('Token do Mercado Pago não configurado.');
    }
    const plan = await billingRepository.findPlanById(params.planId);
    if (!plan) throw new Error('Plano não encontrado.');
    const prorata = await this.calculateProrata(params.tenantId, params.planId);
    if (prorata.isPlanSwitch && prorata.proratedAmount === 0) {
      throw new Error('Seu crédito proporcional atual já cobre o novo plano. Use a troca imediata gratuita.');
    }
    const amount = prorata.isPlanSwitch ? Math.max(1, prorata.proratedAmount) : Number(plan.price_monthly);
    const paymentId = uuidv4();
    const cardType = params.cardType === 'debit' ? 'debit' : 'credit';
    const cardLabel = cardType === 'debit' ? 'Cartão de Débito' : 'Cartão de Crédito';

    const sep = params.backUrl.includes('?') ? '&' : '?';
    const payerEmail = await this.resolveMercadoPagoPayerEmail(params.tenantId, params.payerEmail);
    const notificationUrl = this.getMercadoPagoNotificationUrl();
    const isPublicHttpsBackUrl = /^https:\/\/(?!localhost\b|127\.0\.0\.1\b)/i.test(params.backUrl);

    const buildPrefBody = (includeAutoReturn: boolean): Record<string, any> => {
      const body: Record<string, any> = {
        items: [
          {
            id: plan.id,
            title: `Assinatura Mensal NexusWA (${cardLabel}) - Plano ${plan.name}`,
            quantity: 1,
            currency_id: 'BRL',
            unit_price: amount,
          },
        ],
        payer: { email: payerEmail },
        external_reference: `${params.tenantId}:${params.planId}:${paymentId}`,
        back_urls: {
          success: `${params.backUrl}${sep}payment=success`,
          pending: `${params.backUrl}${sep}payment=pending`,
          failure: `${params.backUrl}${sep}payment=failure`,
        },
      };
      if (includeAutoReturn) {
        body.auto_return = 'approved';
      }
      if (notificationUrl) {
        body.notification_url = notificationUrl;
      }
      return body;
    };

    const sendPref = async (includeAutoReturn: boolean) => {
      const res = await resilientFetch(
        'mercadopago-checkout',
        'https://api.mercadopago.com/checkout/preferences',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(buildPrefBody(includeAutoReturn)),
        },
        { timeoutMs: 15000, retries: 0 }
      );
      const data: any = await res.json();
      return { res, data };
    };

    let { res, data } = await sendPref(isPublicHttpsBackUrl);
    if (!res.ok && isPublicHttpsBackUrl && String(data?.message || '').toLowerCase().includes('auto_return')) {
      ({ res, data } = await sendPref(false));
    }
    if (!res.ok || !data?.init_point) {
      throw new Error(data?.message || 'Erro ao gerar checkout de pagamento.');
    }

    await billingRepository.insertPayment({
      id: paymentId,
      tenantId: params.tenantId,
      planId: params.planId,
      gateway: 'mercadopago',
      method: cardType === 'debit' ? 'debit_card' : 'credit_card',
      externalId: String(data.id),
      status: 'pending',
      amount,
      currency: 'BRL',
      checkoutUrl: data.init_point,
      metadataJson: JSON.stringify({ type: 'checkout_pro', cardType }),
    });

    return {
      paymentId,
      externalId: String(data.id),
      amount,
      checkoutUrl: data.init_point,
      method: 'checkout_pro',
    };
  }

  public async createPayPalOrder(params: {
    tenantId: string;
    planId: string;
    returnUrl: string;
    cancelUrl: string;
  }) {
    const token = await this.getPayPalAccessToken();
    const plan = await billingRepository.findPlanById(params.planId);
    if (!plan) throw new Error('Plano não encontrado.');
    const amount = Number(plan.price_monthly).toFixed(2);
    const paymentId = uuidv4();

    const res = await resilientFetch(
      'paypal-orders',
      `${this.getPayPalBaseUrl()}/v2/checkout/orders`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: paymentId,
              custom_id: `${params.tenantId}:${params.planId}:${paymentId}`,
              description: `NexusWA SaaS - Plano ${plan.name}`,
              amount: { currency_code: plan.currency || 'BRL', value: amount },
            },
          ],
          application_context: {
            return_url: params.returnUrl,
            cancel_url: params.cancelUrl,
          },
        }),
      },
      { timeoutMs: 15000, retries: 0 }
    );

    const data: any = await res.json();
    if (!res.ok ||!data?.id) {
      throw new Error(data?.message || 'Erro ao criar pedido no PayPal');
    }

    const approveLink = (data.links || []).find((l: any) => l.rel === 'approve')?.href || null;

    await billingRepository.insertPayment({
      id: paymentId,
      tenantId: params.tenantId,
      planId: params.planId,
      gateway: 'paypal',
      method: 'credit_card',
      externalId: data.id,
      status: 'pending',
      amount: Number(amount),
      currency: plan.currency || 'BRL',
      checkoutUrl: approveLink,
      metadataJson: JSON.stringify({ paypalStatus: data.status }),
    });

    return {
      paymentId,
      externalId: data.id,
      amount: Number(amount),
      checkoutUrl: approveLink,
    };
  }

  public async capturePayPalOrder(orderId: string) {
    const token = await this.getPayPalAccessToken();
    const res = await resilientFetch(
      'paypal-capture',
      `${this.getPayPalBaseUrl()}/v2/checkout/orders/${orderId}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
      { timeoutMs: 15000, retries: 0 }
    );
    const data: any = await res.json();
    if (!res.ok || data.status!== 'COMPLETED') {
      throw new Error(data?.message || 'Pagamento PayPal ainda não foi concluído.');
    }

    const pay = await billingRepository.findPaymentByExternalId(orderId);
    if (pay && pay.status !== 'approved') {
      await this.markPaymentApproved(pay.id, orderId);
    }
    return { success: true, status: data.status };
  }

  public async verifyAndApprovePayPalOrder(orderId: string): Promise<boolean> {
    if (!orderId) return false;
    const pay = await billingRepository.findPaymentByExternalId(orderId);
    if (!pay || pay.status === 'approved') return false;

    const token = await this.getPayPalAccessToken();
    const res = await resilientFetch(
      'paypal-orders-get',
      `${this.getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
      { timeoutMs: 8000, retries: 1 }
    );
    if (!res.ok) return false;
    const data: any = await res.json();
    if (data?.status === 'COMPLETED') {
      await this.markPaymentApproved(pay.id, orderId);
      return true;
    }
    return false;
  }

  public async checkMercadoPagoPaymentStatus(paymentId: string) {
    const pay = await billingRepository.findPaymentById(paymentId);
    if (!pay) throw new Error('Pagamento não encontrado.');
    if (pay.status === 'approved') return { status: 'approved', paid: true };

    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken || !pay.external_id) {
      return { status: pay.status, paid: false };
    }

    if (pay.method === 'subscription') {
      const res = await resilientFetch(
        'mercadopago-preapproval-get',
        `https://api.mercadopago.com/preapproval/${pay.external_id}`,
        { headers: { Authorization: `Bearer ${mpToken}` } },
        { timeoutMs: 10000, retries: 1 }
      );
      const data: any = await res.json();
      if (data?.status === 'authorized' || data?.status === 'active') {
        await this.markPaymentApproved(pay.id, pay.external_id, true);
        return { status: 'approved', paid: true };
      }
      return { status: data?.status || pay.status, paid: false };
    }

    const res = await resilientFetch(
      'mercadopago-payments-get',
      `https://api.mercadopago.com/v1/payments/${pay.external_id}`,
      { headers: { Authorization: `Bearer ${mpToken}` } },
      { timeoutMs: 10000, retries: 1 }
    );
    const mp: any = await res.json();
    if (mp?.status === 'approved') {
      await this.markPaymentApproved(pay.id, pay.external_id);
      return { status: 'approved', paid: true };
    }
    return { status: mp?.status || pay.status, paid: false };
  }

  public async handleMercadoPagoWebhook(topic: string, resourceId: string): Promise<void> {
    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken || !resourceId) return;
    try {
      if (topic === 'payment') {
        const res = await resilientFetch(
          'mercadopago-payments-get',
          `https://api.mercadopago.com/v1/payments/${resourceId}`,
          { headers: { Authorization: `Bearer ${mpToken}` } },
          { timeoutMs: 10000, retries: 1 }
        );
        const mp: any = await res.json();
        if (mp?.status === 'approved') {
          let pay = await billingRepository.findPaymentByExternalId(String(resourceId));
          if (!pay && mp.external_reference) {
            const parts = String(mp.external_reference).split(':');
            const refId =
              parts[0] === 'rental' && parts[1]
                ? parts[1]
                : parts.length === 3
                ? parts[2]
                : mp.external_reference;
            pay = await billingRepository.findPaymentById(refId);
          }
          if (pay) {
            await this.markPaymentApproved(pay.id, String(resourceId));
          } else if (mp.external_reference && String(mp.external_reference).includes(':')) {
            const [tenantId, planId] = String(mp.external_reference).split(':');
            await this.activateTenantPlan(tenantId, planId, 'mercadopago', String(resourceId), false);
          }
        }
      } else if (topic === 'subscription_preapproval' || topic === 'preapproval') {
        const res = await resilientFetch(
          'mercadopago-preapproval-get',
          `https://api.mercadopago.com/preapproval/${resourceId}`,
          { headers: { Authorization: `Bearer ${mpToken}` } },
          { timeoutMs: 10000, retries: 1 }
        );
        const pre: any = await res.json();
        if (pre?.status === 'authorized' || pre?.status === 'active') {
          const pay = await billingRepository.findPaymentByExternalId(String(resourceId));
          if (pay) {
            await this.markPaymentApproved(pay.id, String(resourceId), true);
          } else if (pre.external_reference && String(pre.external_reference).includes(':')) {
            const [tenantId, planId] = String(pre.external_reference).split(':');
            await this.activateTenantPlan(tenantId, planId, 'mercadopago', String(resourceId), true);
          }
        }
      } else if (topic === 'subscription_authorized_payment') {
        const res = await resilientFetch(
          'mercadopago-authorized-payments',
          `https://api.mercadopago.com/authorized_payments/${resourceId}`,
          { headers: { Authorization: `Bearer ${mpToken}` } },
          { timeoutMs: 10000, retries: 1 }
        );
        const authPay: any = await res.json();
        const preapprovalId = String(authPay?.preapproval_id || '');
        if (
          preapprovalId &&
          (authPay?.status === 'authorized' || authPay?.payment?.status === 'approved')
        ) {
          const pay = await billingRepository.findPaymentByExternalId(preapprovalId);
          if (pay) {
            if (pay.status !== 'approved') {
              await this.markPaymentApproved(pay.id, preapprovalId, true);
            } else {
              await this.activateTenantPlan(pay.tenant_id, pay.plan_id, 'mercadopago', preapprovalId, true);
            }
          }
        }
      }
    } catch (err: any) {
      console.error('[PaymentService] Erro webhook MercadoPago:', err?.message || err);
    }
  }

  public async markPaymentApproved(paymentId: string, externalId?: string, autoRenew = false): Promise<void> {
    const pay = await billingRepository.findPaymentById(paymentId);
    if (!pay || pay.status === 'approved') return;

    let meta: any = {};
    try {
      meta = JSON.parse(pay.metadata_json || '{}');
    } catch {}

    if (pay.method === 'group_rental_pix' || meta?.type === 'group_rental') {
      const groupJid = String(meta?.groupJid || '');
      const groupName = String(meta?.groupName || groupJid);
      const days = Math.max(1, Number(meta?.days || 30));
      const changed = await billingRepository.approveOnlyPayment(paymentId, externalId || pay.external_id);
      if (!changed) return;
      if (groupJid.startsWith('vip-plan:')) {
        const { vipClubService } = await import('./vipClubService.js');
        await vipClubService.handlePaymentConfirmed(paymentId).catch(() => {});
        return;
      }
      if (groupJid) {
        const renewRes = await inboxRepository.renewGroupRentalTx({
          tenantId: pay.tenant_id,
          groupJid,
          groupName,
          paymentId,
          provider: 'mercadopago',
          amount: Number(pay.amount || 0),
          daysAdded: days,
          renewedBy: 'webhook_pix',
        });
        await logService.record({
          tenantId: pay.tenant_id,
          category: 'billing',
          severity: 'action',
          groupJid,
          groupName,
          title: `Aluguel do grupo "${groupName}" renovado via PIX por +${days} dias`,
          actionTaken: 'group_rental_renewed_pix',
          details: { paymentId, newExpiresAt: renewRes.newExpiresAt, amount: pay.amount },
        });
      }
      return;
    }

    const approved = await billingRepository.approvePaymentAndActivatePlanTx({
      paymentId,
      tenantId: pay.tenant_id,
      planId: pay.plan_id,
      gateway: pay.gateway,
      externalId: externalId || pay.external_id,
      autoRenew,
      days: 30,
    });
    if (!approved) return;

    await this.postActivationEffects(pay.tenant_id, pay.plan_id, pay.gateway, externalId || pay.external_id, autoRenew, 30);
  }

  private async postActivationEffects(
    tenantId: string,
    planId: string,
    gateway: 'mercadopago' | 'paypal' | 'manual',
    subscriptionId: string | null,
    autoRenew: boolean,
    days = 30
  ): Promise<void> {
    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'action',
      title: `Assinatura ativada/renovada por ${days} dias (${gateway})`,
      actionTaken: 'subscription_activated',
      details: { planId, gateway, subscriptionId, autoRenew },
    });

    const owner = await billingRepository.findTenantOwnerEmail(tenantId).catch(() => null);
    if (owner?.email) {
      await emailService.sendMail(
        owner.email,
        'Assinatura NexusWA Ativada!',
        `<p>Olá <strong>${escapeHtml(owner.name || 'Cliente')}</strong>,</p><p>Seu pagamento foi confirmado e seu plano foi ativado/estendido por mais ${days} dias! Seus bots já estão liberados.</p>`
      );
    }
  }

  public async activateTenantPlan(
    tenantId: string,
    planId: string,
    gateway: 'mercadopago' | 'paypal' | 'manual',
    subscriptionId: string | null,
    autoRenew: boolean,
    days = 30
  ): Promise<void> {
    await billingRepository.activateTenantPlanTx({
      tenantId,
      planId,
      gateway,
      subscriptionId,
      autoRenew,
      days,
    });
    await this.postActivationEffects(tenantId, planId, gateway, subscriptionId, autoRenew, days);
  }

  public async deleteUnpaidPayment(tenantId: string, paymentId: string): Promise<{ deleted: boolean }> {
    const pay = await billingRepository.findPaymentSummaryForDelete(paymentId, tenantId);
    if (!pay) {
      throw new Error('Fatura não encontrada.');
    }
    if (pay.status === 'approved') {
      throw new Error('Faturas já pagas não podem ser excluídas do histórico.');
    }
    await billingRepository.deletePaymentById(paymentId, tenantId);
    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'info',
      title: `Fatura não paga (${pay.status}) removida do histórico`,
      actionTaken: 'invoice_deleted',
      details: { paymentId, status: pay.status },
    });
    return { deleted: true };
  }

  public async cancelTenantSubscription(tenantId: string, reason?: string): Promise<{ canceled: boolean; message: string }> {
    const gwRow = await billingRepository.findTenantGatewaySubscription(tenantId);
    const subId = gwRow?.gateway_subscription_id;
    const gateway = gwRow?.payment_gateway;

    if (subId && gateway === 'mercadopago') {
      const mpToken = await this.getMercadoPagoToken();
      if (mpToken) {
        await resilientFetch(
          'mercadopago-preapproval-cancel',
          `https://api.mercadopago.com/preapproval/${encodeURIComponent(String(subId))}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${mpToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ status: 'cancelled' }),
          },
          { timeoutMs: 10000, retries: 0 }
        ).catch(() => undefined);
      }
    }

    const cleanReason = reason ? String(reason).trim().slice(0, 200) : null;
    await billingRepository.setTenantSubscriptionStatus(
      tenantId,
      'CANCELLED',
      cleanReason ? `Cancelamento: ${cleanReason}` : null,
      false
    );

    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'info',
      title: 'Assinatura cancelada pelo cliente (sem fidelidade)',
      actionTaken: 'subscription_canceled',
      details: { gateway, subscriptionId: subId || null, reason: cleanReason },
    });

    return {
      canceled: true,
      message: 'Assinatura cancelada com sucesso. Não haverá novas cobranças automáticas.',
    };
  }
}

export const paymentService = new PaymentService();
