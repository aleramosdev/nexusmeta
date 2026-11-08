import { storage } from '../storage.js';
import { aiAnalyzer } from './analyzer.js';
import OpenAI from 'openai';

export interface VisionInspectionResult {
    isMalicious: boolean;
    detectedType: 'clean' | 'pix_qrcode' | 'scam_banner' | 'adult_content' | 'phishing';
    confidence: number;
    reason: string;
}

export class VisionInspectorService {
    public static async inspectImageBuffer(
        imageBuffer: Buffer,
        mimeType = 'image/jpeg'
    ): Promise<VisionInspectionResult> {
        try {
            const config = await storage.getConfig();
            const activeProvider = config?.ai?.activeProvider || 'gemini';
            const providerConfig = config?.ai?.providers?.[activeProvider];

            if (!providerConfig || !providerConfig.apiKey) {
                // Se nao houver chave de IA configurada, permite passar com seguranca
                return {
                    isMalicious: false,
                    detectedType: 'clean',
                    confidence: 0,
                    reason: 'IA Vision desabilitada ou chave de API ausente.',
                };
            }

            const prompt = `
Voce e um sistema inteligente de ciberseguranca e moderacao automatica de grupos de WhatsApp.
Analise a imagem enviada por um membro de grupo e determine se ela viola as politicas de seguranca.

DIRETRIZ CRITICA DE PROTECAO CONTRA FALSOS POSITIVOS (PRIORIDADE MAXIMA):
Membros de comunidades e grupos de divulgacao compartilham livremente fotos de produtos, panfletos de servicos, consultas espirituais, oraculos, tabelas de precos, catalogos de roupas, comida, veiculos, cursos, comprovantes normais de pagamento e memes.
NUNCA marque como maliciosa uma foto comercial normal, anuncio legitimo, panfleto ou foto pessoal!

Classifique como isMalicious: true UNICA E EXCLUSIVAMENTE se for:
1. GOLPE FINANCEIRO EXPLICITO: promessas absurdas de multiplicacao instantanea de dinheiro ("envie 50 receba 500 no Pix em 5 minutos", "robo do Pix que hackeia o Banco Central", "urubu do Pix", piramides financeiras).
2. PHISHING OU ROUBO DE CONTAS: paginas simulando login de bancos, Serasa falso ou tentativa de roubo do codigo SMS de 6 digitos do WhatsApp.
3. CONTEUDO ADULTO EXPLICITO: pornografia explicita, nudez total ou mutilacao/violencia severa.

Se a imagem for uma venda normal, divulgacao de trabalho, oraculo, servico, produto comercial, meme ou conversa habitual, defina SEMPRE:
isMalicious: false e detectedType: "clean".

Responda ESTRITAMENTE em formato JSON valido, sem blocos markdown ou explicacoes externas, com a seguinte estrutura:
{
  "isMalicious": boolean,
  "detectedType": "clean" | "pix_qrcode" | "scam_banner" | "adult_content" | "phishing",
  "confidence": number (entre 0.0 e 1.0),
  "reason": "Explicacao concisa em portugues da deteccao"
}
`.trim();

            if (activeProvider === 'gemini') {
                return await this.inspectWithGemini(imageBuffer, mimeType, providerConfig.apiKey, prompt);
            } else if (activeProvider === 'openai') {
                return await this.inspectWithOpenAI(imageBuffer, mimeType, providerConfig.apiKey, prompt);
            } else {
                // Fallback para provedores sem multimodal direto
                return {
                    isMalicious: false,
                    detectedType: 'clean',
                    confidence: 0,
                    reason: `Provedor ${activeProvider} nao suporta analise multimodal de visao computacional.`,
                };
            }
        } catch (error: any) {
            console.error('[VISION INSPECTOR] Erro ao inspecionar imagem:', error?.message || error);
            return {
                isMalicious: false,
                detectedType: 'clean',
                confidence: 0,
                reason: `Erro na analise visual: ${error?.message || 'Falha de processamento'}`,
            };
        }
    }

    private static async inspectWithGemini(
        buffer: Buffer,
        mimeType: string,
        apiKey: string,
        prompt: string
    ): Promise<VisionInspectionResult> {
        const base64Data = buffer.toString('base64');
        const configuredModel = storage.getConfig()?.ai?.providers?.gemini?.model || 'gemini-3.8-flash';
        const models = aiAnalyzer.resolveGeminiEndpointModels(configuredModel);

        for (const model of models) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);

            try {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
                const res = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [
                            {
                                parts: [
                                    { text: prompt },
                                    {
                                        inline_data: {
                                            mime_type: mimeType,
                                            data: base64Data,
                                        },
                                    },
                                ],
                            },
                        ],
                        generationConfig: {
                            temperature: 0.1,
                            responseMimeType: 'application/json',
                        },
                    }),
                    signal: controller.signal,
                });
                clearTimeout(timeout);

                if (!res.ok) {
                    continue;
                }

                const data: any = await res.json();
                const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
                if (!rawText) continue;

                const parsed = JSON.parse(rawText.replace(/```json/g, '').replace(/```/g, '').trim());
                return {
                    isMalicious: Boolean(parsed.isMalicious),
                    detectedType: parsed.detectedType || (parsed.isMalicious ? 'scam_banner' : 'clean'),
                    confidence: Number(parsed.confidence) || 0.9,
                    reason: parsed.reason || 'Deteccao visual automatizada por IA Gemini',
                };
            } catch (err) {
                clearTimeout(timeout);
                continue;
            }
        }

        return {
            isMalicious: false,
            detectedType: 'clean',
            confidence: 0,
            reason: 'Nao foi possivel obter analise do Gemini Vision.',
        };
    }

    private static async inspectWithOpenAI(
        buffer: Buffer,
        mimeType: string,
        apiKey: string,
        prompt: string
    ): Promise<VisionInspectionResult> {
        const openai = new OpenAI({ apiKey });
        const base64Data = buffer.toString('base64');
        const dataUrl = `data:${mimeType};base64,${base64Data}`;

        const response = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [
                {
                    role: 'user',
                    content: [
                        { type: 'text', text: prompt },
                        {
                            type: 'image_url',
                            image_url: { url: dataUrl },
                        },
                    ],
                },
            ],
            response_format: { type: 'json_object' },
            temperature: 0.1,
            max_tokens: 300,
        });

        const raw = response.choices[0]?.message?.content;
        if (!raw) {
            throw new Error('Resposta vazia da OpenAI Vision.');
        }

        const parsed = JSON.parse(raw);
        return {
            isMalicious: Boolean(parsed.isMalicious),
            detectedType: parsed.detectedType || (parsed.isMalicious ? 'scam_banner' : 'clean'),
            confidence: Number(parsed.confidence) || 0.9,
            reason: parsed.reason || 'Deteccao visual automatizada por IA GPT-4o mini',
        };
    }
}
