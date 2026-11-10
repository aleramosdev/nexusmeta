import dotenv from 'dotenv';
dotenv.config();

import { unifiedPaymentService } from '../src/services/unifiedPayment.service.js';

async function run() {
  console.log('\n--- TESTANDO CRIAÇÃO DE PEDIDO PAYPAL COM CREDENCIAIS REAIS ---');

  try {
    // 1. Pedido de Crédito 1x (Mês Avulso) via PayPal
    const sessionCredit = await unifiedPaymentService.createPaymentSession({
      userId: '00000000-0000-4000-8000-000000000001',
      userName: 'Ale Ramos Oliveira',
      userEmail: 'ale.ramos.oliveira@hotmail.com',
      userPhone: '5521991661881',
      planName: 'Licença Admin NexusMeta AI',
      planValue: 97.00,
      method: 'credit_card',
      billingMode: 'single_month',
      provider: 'paypal',
    });

    console.log('✅ Sessão de Cartão de Crédito 1x via PayPal criada com sucesso!');
    console.log('ID do Pedido PayPal:', sessionCredit.paymentId);
    console.log('Link de Pagamento / Checkout:', sessionCredit.checkoutUrl);

    // 2. Pedido de Débito (Mês Avulso) via PayPal
    const sessionDebit = await unifiedPaymentService.createPaymentSession({
      userId: '00000000-0000-4000-8000-000000000001',
      userName: 'Ale Ramos Oliveira',
      userEmail: 'ale.ramos.oliveira@hotmail.com',
      userPhone: '5521991661881',
      planName: 'Licença Admin NexusMeta AI',
      planValue: 97.00,
      method: 'debit_card',
      billingMode: 'single_month',
      provider: 'paypal',
    });

    console.log('✅ Sessão de Cartão de Débito via PayPal criada com sucesso!');
    console.log('ID do Pedido Débito PayPal:', sessionDebit.paymentId);
    console.log('Link de Pagamento Débito:', sessionDebit.checkoutUrl);

    console.log('\n🎯 TODAS AS ORDENS DO PAYPAL FORAM GERADAS E INTEGRADAS COM SUCESSO!\n');
    process.exit(0);
  } catch (err: any) {
    console.error('❌ Erro no teste do PayPal:', err);
    process.exit(1);
  }
}

run();
