import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env.js';
import { exec, query } from '../../../BD/connection.js';
import { logService } from '../audit/logService.js';
import { emailService } from '../emailService.js';
import { cryptoService } from '../security/cryptoService.js';
import { escapeHtml } from '../security/urlSafety.js';
import { tenantService } from '../tenantService.js';

class PaymentService {
  private async resolveSuperAdminProviderSecret(provider: 'mercadopago' | 'paypal' | 'paypal_secret'): Promise<string> {
    const rows = await query<any>(
      `SELECT c.encrypted_key
       FROM tenant_api_credentials c
       INNER JOIN tenants t ON t.id = c.tenant_id
       INNER JOIN users u ON u.id = t.owner_user_id
       WHERE u.role = 'SUPER_ADMIN' AND c.provider = ? AND c.is_active = TRUE
       ORDER BY c.updated_at DESC LIMIT 1`,
      [provider]
    ).catch(() => []);
    if (rows.length > 0 && rows[0].encrypted_key) {
      return cryptoService.decrypt(rows[0].encrypted_key);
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

    const ownerRows = await query<any>(
      `SELECT u.email
       FROM tenants t
       INNER JOIN users u ON u.id = t.owner_user_id
       WHERE t.id = ? LIMIT 1`,
      [tenantId]
    ).catch(() => []);
    if (ownerRows.length > 0 && this.isPublicDeliverableEmail(ownerRows[0].email)) {
      return this.extractBareEmail(ownerRows[0].email);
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
    const res = await fetch(`${this.getPayPalBaseUrl()}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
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
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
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

      const res = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(body),
      });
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

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency,
        qr_code, qr_code_base64, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'mercadopago', 'pix', ?, 'pending', ?, 'BRL', ?, ?, ?, ?)`,
      [
        paymentId,
        params.tenantId,
        params.planId,
        String(mpData.id),
        amount,
        qrCode,
        qrBase64,
        ticketUrl,
        JSON.stringify({
          mpStatus: mpData.status,
          expiresAt: expiresAtDate.toISOString(),
          prorataDiscount: prorata.unusedCredit,
          originalAmount: Number(plan.price_monthly),
        }),
      ]
    );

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

  public async calculateProrata(tenantId: string, targetPlanId: string) {
    const targetRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [targetPlanId]);
    if (!targetRows.length) throw new Error('Plano de destino não encontrado.');
    const targetPlan = targetRows[0];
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
    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, metadata_json, paid_at
      ) VALUES (?, ?, ?, 'manual', 'manual', ?, 'approved', 0.00, 'BRL', ?, NOW())`,
      [
        paymentId,
        tenantId,
        targetPlanId,
        `prorata-${paymentId.slice(0, 8)}`,
        JSON.stringify({ type: 'prorata_switch', ...prorata }),
      ]
    );
    await exec(`UPDATE tenants SET plan_id = ? WHERE id = ?`, [targetPlanId, tenantId]);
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

    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];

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
        const preRes = await fetch('https://api.mercadopago.com/preapproval', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(preBody),
        });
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

      const res = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `${paymentId}-${uuidv4()}`,
        },
        body: JSON.stringify(payBody),
      });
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
    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, metadata_json, paid_at
      ) VALUES (?, ?, ?, 'mercadopago', ?, ?, ?, ?, 'BRL', ?, ${dbStatus === 'approved' ? 'NOW()' : 'NULL'})`,
      [
        paymentId,
        params.tenantId,
        params.planId,
        methodCol,
        externalId,
        dbStatus,
        chargeAmount,
        JSON.stringify({
          type: usedPreapproval ? 'transparent_preapproval' : 'transparent_card',
          cardType,
          paymentMethodId: params.paymentMethodId || null,
          lastFourDigits: params.lastFourDigits || null,
          statusDetail: mpStatusDetail || null,
          prorataDiscount: prorata.unusedCredit,
          originalAmount: Number(plan.price_monthly),
        }),
      ]
    );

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
        await exec(`UPDATE tenants SET subscription_status = 'PAST_DUE' WHERE id = ?`, [params.tenantId]);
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
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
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

    const res = await fetch('https://api.mercadopago.com/preapproval', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(preapprovalBody),
    });

    const data: any = await res.json();
    if (!res.ok || !data?.init_point) {
      // Fallback para Checkout Pro (que aceita Debito, Credito e Pix) caso conta MP exija
      return this.createMercadoPagoCheckoutPro({ ...params, cardType });
    }

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'mercadopago', ?, ?, 'pending', ?, 'BRL', ?, ?)`,
      [
        paymentId,
        params.tenantId,
        params.planId,
        cardType === 'debit' ? 'debit_subscription' : 'subscription',
        String(data.id),
        amount,
        data.init_point,
        JSON.stringify({ type: 'preapproval', cardType }),
      ]
    );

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
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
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
      const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(buildPrefBody(includeAutoReturn)),
      });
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

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'mercadopago', ?, ?, 'pending', ?, 'BRL', ?, ?)`,
      [
        paymentId,
        params.tenantId,
        params.planId,
        cardType === 'debit' ? 'debit_card' : 'credit_card',
        String(data.id),
        amount,
        data.init_point,
        JSON.stringify({ type: 'checkout_pro', cardType }),
      ]
    );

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
    const planRows = await query<any>(`SELECT * FROM plans WHERE id = ? LIMIT 1`, [params.planId]);
    if (!planRows.length) throw new Error('Plano não encontrado.');
    const plan = planRows[0];
    const amount = Number(plan.price_monthly).toFixed(2);
    const paymentId = uuidv4();

    const res = await fetch(`${this.getPayPalBaseUrl()}/v2/checkout/orders`, {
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
    });

    const data: any = await res.json();
    if (!res.ok ||!data?.id) {
      throw new Error(data?.message || 'Erro ao criar pedido no PayPal');
    }

    const approveLink = (data.links || []).find((l: any) => l.rel === 'approve')?.href || null;

    await exec(
      `INSERT INTO payments (
        id, tenant_id, plan_id, gateway, method, external_id, status, amount, currency, checkout_url, metadata_json
      ) VALUES (?, ?, ?, 'paypal', 'credit_card', ?, 'pending', ?, ?, ?, ?)`,
      [paymentId, params.tenantId, params.planId, data.id, Number(amount), plan.currency || 'BRL', approveLink, JSON.stringify({ paypalStatus: data.status })]
    );

    return {
      paymentId,
      externalId: data.id,
      amount: Number(amount),
      checkoutUrl: approveLink,
    };
  }

  public async capturePayPalOrder(orderId: string) {
    const token = await this.getPayPalAccessToken();
    const res = await fetch(`${this.getPayPalBaseUrl()}/v2/checkout/orders/${orderId}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const data: any = await res.json();
    if (!res.ok || data.status!== 'COMPLETED') {
      throw new Error(data?.message || 'Pagamento PayPal ainda não foi concluído.');
    }

    const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [orderId]);
    if (payRows.length > 0 && payRows[0].status!== 'approved') {
      await this.markPaymentApproved(payRows[0].id, orderId);
    }
    return { success: true, status: data.status };
  }

  public async verifyAndApprovePayPalOrder(orderId: string): Promise<boolean> {
    if (!orderId) return false;
    const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [orderId]);
    if (!payRows.length || payRows[0].status === 'approved') return false;

    const token = await this.getPayPalAccessToken();
    const res = await fetch(`${this.getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const data: any = await res.json();
    if (data?.status === 'COMPLETED') {
      await this.markPaymentApproved(payRows[0].id, orderId);
      return true;
    }
    return false;
  }

  public async checkMercadoPagoPaymentStatus(paymentId: string) {
    const rows = await query<any>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
    if (!rows.length) throw new Error('Pagamento não encontrado.');
    const pay = rows[0];
    if (pay.status === 'approved') return { status: 'approved', paid: true };

    const mpToken = await this.getMercadoPagoToken();
    if (!mpToken || !pay.external_id) {
      return { status: pay.status, paid: false };
    }

    if (pay.method === 'subscription') {
      const res = await fetch(`https://api.mercadopago.com/preapproval/${pay.external_id}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      const data: any = await res.json();
      if (data?.status === 'authorized' || data?.status === 'active') {
        await this.markPaymentApproved(pay.id, pay.external_id, true);
        return { status: 'approved', paid: true };
      }
      return { status: data?.status || pay.status, paid: false };
    }

    const res = await fetch(`https://api.mercadopago.com/v1/payments/${pay.external_id}`, {
      headers: { Authorization: `Bearer ${mpToken}` },
    });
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
        const res = await fetch(`https://api.mercadopago.com/v1/payments/${resourceId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        const mp: any = await res.json();
        if (mp?.status === 'approved') {
          let payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [String(resourceId)]);
          if (!payRows.length && mp.external_reference) {
            const parts = String(mp.external_reference).split(':');
            const refId = parts.length === 3 ? parts[2] : mp.external_reference;
            payRows = await query<any>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [refId]);
          }
          if (payRows.length > 0) {
            await this.markPaymentApproved(payRows[0].id, String(resourceId));
          } else if (mp.external_reference && String(mp.external_reference).includes(':')) {
            const [tenantId, planId] = String(mp.external_reference).split(':');
            await this.activateTenantPlan(tenantId, planId, 'mercadopago', String(resourceId), false);
          }
        }
      } else if (topic === 'subscription_preapproval' || topic === 'preapproval') {
        const res = await fetch(`https://api.mercadopago.com/preapproval/${resourceId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        const pre: any = await res.json();
        if (pre?.status === 'authorized' || pre?.status === 'active') {
          const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [String(resourceId)]);
          if (payRows.length > 0) {
            await this.markPaymentApproved(payRows[0].id, String(resourceId), true);
          } else if (pre.external_reference && String(pre.external_reference).includes(':')) {
            const [tenantId, planId] = String(pre.external_reference).split(':');
            await this.activateTenantPlan(tenantId, planId, 'mercadopago', String(resourceId), true);
          }
        }
      } else if (topic === 'subscription_authorized_payment') {
        const res = await fetch(`https://api.mercadopago.com/authorized_payments/${resourceId}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        const authPay: any = await res.json();
        const preapprovalId = String(authPay?.preapproval_id || '');
        if (
          preapprovalId &&
          (authPay?.status === 'authorized' || authPay?.payment?.status === 'approved')
        ) {
          const payRows = await query<any>(`SELECT * FROM payments WHERE external_id = ? LIMIT 1`, [preapprovalId]);
          if (payRows.length > 0) {
            if (payRows[0].status !== 'approved') {
              await this.markPaymentApproved(payRows[0].id, preapprovalId, true);
            } else {
              await this.activateTenantPlan(payRows[0].tenant_id, payRows[0].plan_id, 'mercadopago', preapprovalId, true);
            }
          }
        }
      }
    } catch (err: any) {
      console.error('[PaymentService] Erro webhook MercadoPago:', err?.message || err);
    }
  }

  public async markPaymentApproved(paymentId: string, externalId?: string, autoRenew = false): Promise<void> {
    const rows = await query<any>(`SELECT * FROM payments WHERE id = ? LIMIT 1`, [paymentId]);
    if (!rows.length) return;
    const pay = rows[0];
    if (pay.status === 'approved') return;

    await exec(
      `UPDATE payments SET status = 'approved', paid_at = NOW(), external_id = COALESCE(?, external_id) WHERE id = ?`,
      [externalId || null, paymentId]
    );

    await this.activateTenantPlan(pay.tenant_id, pay.plan_id, pay.gateway, externalId || pay.external_id, autoRenew);
  }

  public async activateTenantPlan(
    tenantId: string,
    planId: string,
    gateway: 'mercadopago' | 'paypal' | 'manual',
    subscriptionId: string | null,
    autoRenew: boolean,
    days = 30
  ): Promise<void> {
    await exec(
      `UPDATE tenants
       SET plan_id = ?,
           subscription_status = 'ACTIVE',
           payment_gateway = ?,
           gateway_subscription_id = COALESCE(?, gateway_subscription_id),
           auto_renew = ?,
           current_period_end = DATE_ADD(GREATEST(NOW(), COALESCE(current_period_end, NOW())), INTERVAL ? DAY)
       WHERE id = ?`,
      [planId, gateway, subscriptionId, autoRenew, days, tenantId]
    );

    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'action',
      title: `Assinatura ativada/renovada por ${days} dias (${gateway})`,
      actionTaken: 'subscription_activated',
      details: { planId, gateway, subscriptionId, autoRenew },
    });

    const data = await tenantService.getById(tenantId);
    if (data) {
      const owners = await query<any>(`SELECT email, name FROM users WHERE id = ? LIMIT 1`, [data.tenant.ownerUserId]);
      if (owners.length && owners[0].email) {
        await emailService.sendMail(
          owners[0].email,
          'Assinatura NexusWA Ativada!',
          `<p>Olá <strong>${escapeHtml(owners[0].name)}</strong>,</p><p>Seu pagamento foi confirmado e seu plano foi ativado/estendido por mais ${days} dias! Seus bots já estão liberados.</p>`
        );
      }
    }
  }

  public async deleteUnpaidPayment(tenantId: string, paymentId: string): Promise<{ deleted: boolean }> {
    const rows = await query<any>(
      `SELECT id, status FROM payments WHERE id = ? AND tenant_id = ? LIMIT 1`,
      [paymentId, tenantId]
    );
    if (!rows.length) {
      throw new Error('Fatura não encontrada.');
    }
    if (rows[0].status === 'approved') {
      throw new Error('Faturas já pagas não podem ser excluídas do histórico.');
    }
    await exec(`DELETE FROM payments WHERE id = ? AND tenant_id = ?`, [paymentId, tenantId]);
    await logService.record({
      tenantId,
      category: 'billing',
      severity: 'info',
      title: `Fatura não paga (${rows[0].status}) removida do histórico`,
      actionTaken: 'invoice_deleted',
      details: { paymentId, status: rows[0].status },
    });
    return { deleted: true };
  }

  public async cancelTenantSubscription(tenantId: string, reason?: string): Promise<{ canceled: boolean; message: string }> {
    const rows = await query<any>(
      `SELECT payment_gateway, gateway_subscription_id FROM tenants WHERE id = ? LIMIT 1`,
      [tenantId]
    );
    const subId = rows[0]?.gateway_subscription_id;
    const gateway = rows[0]?.payment_gateway;

    if (subId && gateway === 'mercadopago') {
      const mpToken = await this.getMercadoPagoToken();
      if (mpToken) {
        await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(String(subId))}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${mpToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ status: 'cancelled' }),
        }).catch(() => undefined);
      }
    }

    const cleanReason = reason ? String(reason).trim().slice(0, 200) : null;
    await exec(
      `UPDATE tenants
       SET auto_renew = 0,
           subscription_status = 'CANCELLED',
           billing_notes = COALESCE(?, billing_notes)
       WHERE id = ?`,
      [cleanReason ? `Cancelamento: ${cleanReason}` : null, tenantId]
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
