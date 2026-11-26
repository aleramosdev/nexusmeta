import { generateWAMessageFromContent, proto } from '@whiskeysockets/baileys';
import { botSafetyGuardService } from './botSafetyGuardService.js';
import { sendQueue } from './sendQueue.js';

export type InteractiveMenuStyle = 'native_buttons' | 'poll_menu' | 'clean_card';

export interface InteractiveQuickButton {
  id: string;
  label: string;
  kind?: 'quick_reply' | 'cta_url';
  url?: string;
}

export interface InteractiveCardPayload {
  headerTitle: string;
  body: string;
  footer?: string;
  buttons: InteractiveQuickButton[];
  fallbackText: string;
}

export interface InteractiveSendResult {
  key: any;
  modeUsed: InteractiveMenuStyle;
  edited: boolean;
}

/**
 * Monta o payload Protobuf de InteractiveMessage (nativeFlowMessage) compatível com Baileys v7,
 * renderizando cartões com botões clicáveis de resposta rápida ("↩") no estilo de alertas oficiais.
 */
export function buildNativeFlowInteractiveMessage(card: InteractiveCardPayload): proto.IMessage {
  const nativeButtons: proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton[] = card.buttons
    .slice(0, 4)
    .map((btn) => {
      if (btn.kind === 'cta_url' && btn.url) {
        return {
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({
            display_text: btn.label.slice(0, 25),
            url: btn.url,
            merchant_url: btn.url,
          }),
        };
      }
      return {
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({
          display_text: btn.label.slice(0, 25),
          id: btn.id,
        }),
      };
    });

  const interactiveMessage: proto.Message.IInteractiveMessage = {
    header: card.headerTitle
      ? {
          title: card.headerTitle.slice(0, 60),
          hasMediaAttachment: false,
        }
      : undefined,
    body: {
      text: card.body,
    },
    footer: card.footer ? { text: card.footer.slice(0, 80) } : undefined,
    nativeFlowMessage: {
      buttons: nativeButtons,
      messageParamsJson: '',
    },
  };

  return {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        interactiveMessage,
      },
    },
  };
}

/**
 * Envia um cartão interativo no WhatsApp usando o estilo escolhido para o grupo:
 * 1. `native_buttons`: cartão limpo + botões clicáveis `↩` (`nativeFlowMessage` via `relayMessage` + `biz` node),
 *    com fallback automático para `clean_card` caso o cliente/protocolo recuse.
 * 2. `poll_menu`: enquete nativa clicável (100% garantida em iOS/Android/Web em grupos).
 * 3. `clean_card`: cartão limpo editado in-place (sem poluir o chat).
 */
export async function sendInteractiveCard(params: {
  instanceId: string;
  tenantId: string;
  sock: any;
  jid: string;
  card: InteractiveCardPayload;
  style?: InteractiveMenuStyle;
  editKey?: any;
  quoted?: any;
  preferEditInPlace?: boolean;
}): Promise<InteractiveSendResult | null> {
  const { instanceId, tenantId, sock, jid, card, editKey, quoted, preferEditInPlace } = params;
  if (!sock || !jid) return null;
  if (await botSafetyGuardService.isGloballyPaused(tenantId)) return null;

  const requestedStyle: InteractiveMenuStyle = params.style || 'native_buttons';

  // Modo 1: Cartão com Botões Clicáveis Nativos (`↩`) estilo Defesa Civil Alertas
  if (requestedStyle === 'native_buttons' && card.buttons.length > 0 && typeof sock.relayMessage === 'function') {
    try {
      const sent = await sendQueue.enqueue(
        instanceId,
        async () => {
          const protoMsg = buildNativeFlowInteractiveMessage(card);
          const waMsg = generateWAMessageFromContent(jid, protoMsg, {
            userJid: sock?.user?.id || sock?.authState?.creds?.me?.id || jid,
            quoted: quoted || undefined,
          });
          if (!waMsg?.message || !waMsg?.key?.id) {
            throw new Error('Falha ao montar envelope interactiveMessage');
          }
          await sock.relayMessage(jid, waMsg.message, {
            messageId: waMsg.key.id,
            additionalNodes: [
              {
                tag: 'biz',
                attrs: {},
                content: [
                  {
                    tag: 'interactive',
                    attrs: { type: 'native_flow', v: '1' },
                    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
                  },
                ],
              },
            ],
          });
          return waMsg;
        },
        { minDelayMs: 220, maxDelayMs: 480, tenantId }
      );
      if (sent?.key?.id) {
        return { key: sent.key, modeUsed: 'native_buttons', edited: false };
      }
    } catch {
      // Fallback automático e silencioso para cartão limpo editável
    }
  }

  // Modo 2: Enquete Nativa Clicável (100% compatível em qualquer iOS/Android/Web em grupos)
  if (requestedStyle === 'poll_menu' && card.buttons.length >= 2 && typeof sock.sendMessage === 'function') {
    try {
      const pollTitle = `${card.headerTitle}\n${card.body}`.slice(0, 255);
      const pollValues = card.buttons.slice(0, 12).map((b) => b.label.slice(0, 95));
      const sent = await sendQueue.enqueue(
        instanceId,
        async () =>
          await sock.sendMessage(
            jid,
            {
              poll: {
                name: pollTitle,
                values: pollValues,
                selectableCount: 1,
              },
            },
            quoted ? { quoted } : undefined
          ),
        { minDelayMs: 220, maxDelayMs: 480, tenantId }
      );
      if (sent?.key?.id) {
        return { key: sent.key, modeUsed: 'poll_menu', edited: false };
      }
    } catch {
      // Fallback seguro para cartão limpo editável
    }
  }

  // Modo 3 (ou fallback automático): Cartão Limpo Editável In-Place (0 poluição)
  if (typeof sendQueue.editOrSendText === 'function') {
    const res = await sendQueue.editOrSendText(instanceId, sock, jid, card.fallbackText, {
      editKey: preferEditInPlace !== false ? editKey : undefined,
      quoted: editKey ? undefined : quoted,
      tenantId,
    });
    if (!res) return null;
    return { key: res.key, modeUsed: 'clean_card', edited: res.edited };
  }
  const res = await sendQueue.sendHumanizedText(instanceId, sock, jid, card.fallbackText, {
    quoted,
    tenantId,
  });
  if (!res) return null;
  return { key: res?.key, modeUsed: 'clean_card', edited: false };
}
