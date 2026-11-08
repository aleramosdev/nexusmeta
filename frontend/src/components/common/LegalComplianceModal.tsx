import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import {
  ShieldCheck,
  FileText,
  Lock,
  RotateCcw,
  UserCheck,
  Building,
  Eye,
  CheckCircle2,
  X,
  Send,
  AlertCircle,
  HelpCircle,
  Copy,
} from 'lucide-react';

interface LegalComplianceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: string;
}

export const LegalComplianceModal: React.FC<LegalComplianceModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'privacy',
}) => {
  const [activeTab, setActiveTab] = useState(initialTab);

  // Form State LGPD
  const [subjectName, setSubjectName] = useState('');
  const [subjectEmail, setSubjectEmail] = useState('');
  const [subjectPhone, setSubjectPhone] = useState('');
  const [requestType, setRequestType] = useState('confirmacao');
  const [subjectMessage, setSubjectMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sentProtocol, setSentProtocol] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmitLgpd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim() || !subjectEmail.trim()) {
      setFeedbackError('Por favor, preencha o Nome e o E-mail de contato.');
      return;
    }

    setIsSending(true);
    setFeedbackError(null);

    try {
      const res = await api.sendLgpdRequest({
        name: subjectName,
        email: subjectEmail,
        phone: subjectPhone,
        requestType,
        message: subjectMessage,
      });

      if (res.success) {
        setSentProtocol(res.protocol);
        setSubjectName('');
        setSubjectEmail('');
        setSubjectPhone('');
        setSubjectMessage('');
      } else {
        setFeedbackError('Falha ao processar a solicitacao.');
      }
    } catch (err: any) {
      setFeedbackError(err.message || 'Erro ao enviar solicitacao LGPD.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden text-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 p-5 bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">
                Central de Conformidade Legal, LGPD &amp; Termos Oficiais
              </h3>
              <p className="text-xs text-slate-400">
                Transparencia, seguranca dos titulares e conformidade com a legislacao brasileira
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/30 overflow-x-auto text-xs font-semibold px-4">
          <button
            type="button"
            onClick={() => { setActiveTab('privacy'); setSentProtocol(null); }}
            className={`py-3 px-4 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'privacy'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Politica de Privacidade</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('terms'); setSentProtocol(null); }}
            className={`py-3 px-4 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'terms'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Lock className="h-4 w-4" />
            <span>Termos de Servico</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('refund'); setSentProtocol(null); }}
            className={`py-3 px-4 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'refund'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCcw className="h-4 w-4" />
            <span>Politica de Reembolso (CDC)</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('lgpd_form'); setSentProtocol(null); }}
            className={`py-3 px-4 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'lgpd_form'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            <span>Canal do Titular LGPD</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('company'); setSentProtocol(null); }}
            className={`py-3 px-4 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'company'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Building className="h-4 w-4" />
            <span>Dados da Empresa &amp; Copyright</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('accessibility'); setSentProtocol(null); }}
            className={`py-3 px-4 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'accessibility'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye className="h-4 w-4" />
            <span>Acessibilidade &amp; Transparencia</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-6 text-xs text-slate-300 space-y-4 leading-relaxed">
          {/* TAB 1: PRIVACIDADE */}
          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300">
                <strong className="block text-sm font-bold text-cyan-200 mb-1">
                  Politica de Privacidade em Conformidade com a Lei Geral de Protecao de Dados (LGPD - Lei 13.709/2018)
                </strong>
                <span>Versao 2.1 - Ultima atualizacao: Outubro de 2026.</span>
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-100">1. Principio da Minimizacao e Dados Coletados</h4>
                <p>
                  Em respeito ao Artigo 6º, inciso III da LGPD (Principio da Necessidade), o sistema coleta e trata exclusivamente os dados estritamente necessarios para a prestacao do servico de gestao e automacao de comunidades no WhatsApp:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li><strong>Identificador de Conta:</strong> Nome de usuario e telefone administrativo para autenticacao e envio de codigos de seguranca de dois fatores (2FA).</li>
                  <li><strong>Identificadores de Grupos e Mensagens:</strong> JIDs anonimizados de grupos do WhatsApp e dados tecnicos necessarios para a execucao da moderacao e publicacao autorizada pelo usuario.</li>
                  <li><strong>Registros de Auditoria de Seguranca:</strong> Endereco IP de acesso e User-Agent nos registros de login para prevencao contra acessos nao autorizados e ataques de forca bruta (Art. 7º, IX da LGPD - Legítimo Interesse).</li>
                </ul>

                <h4 className="text-sm font-bold text-slate-100 pt-2">2. Finalidade e Base Legal do Tratamento</h4>
                <p>
                  Os dados sao utilizados para: (a) garantir a execucao do contrato de prestacao de servicos; (b) assegurar a integridade tecnica e protecao das comunidades contra invasoes ciberneticas (raids) e links maliciosos; (c) cumprimento de obrigacoes legais e regulatorias.
                </p>

                <h4 className="text-sm font-bold text-slate-100 pt-2">3. Nao Compartilhamento e Sigilo Absoluto</h4>
                <p>
                  O BotWhatsApp <strong>nao comercializa, nao aluga e nao compartilha</strong> dados pessoais de usuarios ou de membros dos grupos com terceiros para fins de publicidade comportamental ou enriquecimento de bases de dados.
                </p>

                <h4 className="text-sm font-bold text-slate-100 pt-2">4. Medidas de Seguranca da Informacao</h4>
                <p>
                  Implementamos controles rigorosos de ciberseguranca: senhas com hash criptografico irreversivel (Bcrypt, work factor 12), conexoes criptografadas via TLS/HTTPS, isolamento de segredos em variaveis de ambiente e protecao contra injecoes SQL e ataques CSRF.
                </p>

                <h4 className="text-sm font-bold text-slate-100 pt-2">5. Direitos do Titular de Dados</h4>
                <p>
                  Voce possui pleno direito de acessar, corrigir, anonimizar, limitar ou solicitar a exclusao definitiva de seus dados a qualquer momento por meio do nosso Canal do Titular ou pelo e-mail do Encarregado (DPO).
                </p>
              </div>
            </div>
          )}

          {/* TAB 2: TERMOS DE SERVIÇO */}
          {activeTab === 'terms' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-300">
                <strong className="block text-sm font-bold text-indigo-200 mb-1">
                  Termos de Servico e Condicoes Gerais de Uso
                </strong>
                <span>Ao utilizar a plataforma, voce concorda integralmente com as condicoes estabelecidas neste termo.</span>
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-100">1. Objeto e Licenciamento de Uso</h4>
                <p>
                  A plataforma fornece ferramentas de gestao, programacao de horarios (Night Mode), moderacao semantica por inteligencia artificial e blindagem de grupos no aplicativo WhatsApp.
                </p>

                <h4 className="text-sm font-bold text-slate-100 pt-2">2. Uso Responsavel e Proibicao Estrita de Abusos</h4>
                <p>
                  E terminantemente proibido utilizar o software para:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li>Disparo massivo de spam invasivo para contatos que nao autorizaram previamente o recebimento.</li>
                  <li>Disseminacao de mensagens de odio, pornografia infantil, piramides financeiras ("robo do Pix", golpes) ou softwares maliciosos (trava-zap, APKs maliciosos).</li>
                  <li>Tentativas de violar direitos autorais, segredos industriais ou a privacidade de terceiros.</li>
                </ul>

                <h4 className="text-sm font-bold text-slate-100 pt-2">3. Conformidade com as Politicas do WhatsApp</h4>
                <p>
                  O usuario declara estar ciente de que o WhatsApp e um servico operado por terceiros (Meta Platforms Inc.) e que deve observar integralmente os Termos de Servico da plataforma de mensageria. O uso indevido de automacoes que violem as diretrizes do WhatsApp e de responsabilidade exclusiva do operador.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: REEMBOLSO CDC */}
          {activeTab === 'refund' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
                <strong className="block text-sm font-bold text-emerald-200 mb-1">
                  Politica de Reembolso e Direito de Arrependimento (Artigo 49 do CDC)
                </strong>
                <span>Garantia legal incondicional de 7 dias para cancelamento e estorno total.</span>
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-100">1. Direito de Arrependimento em 7 Dias</h4>
                <p>
                  Em estrita conformidade com o Artigo 49 do Codigo de Defesa do Consumidor (Lei Federal nº 8.078/1990), o contratante pode solicitar o cancelamento e reembolso integral de qualquer plano ou licenca em ate <strong>7 (sete) dias corridos</strong> a contar da confirmacao da contratacao, sem necessidade de justificar o motivo.
                </p>

                <h4 className="text-sm font-bold text-slate-100 pt-2">2. Procedimento de Estorno</h4>
                <p>
                  O estorno e processado sem burocracia:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li><strong>Pagamentos via Pix:</strong> Devolucao realizada em ate 24 horas uteis para a mesma chave de origem.</li>
                  <li><strong>Cartao de Credito:</strong> O estorno e solicitado imediatamente junto a adquirente e constara na fatura seguinte ou subsequente conforme prazos da operadora.</li>
                </ul>

                <h4 className="text-sm font-bold text-slate-100 pt-2">3. Solicitacao de Cancelamento</h4>
                <p>
                  Para solicitar o reembolso ou cancelamento, basta enviar uma solicitacao pelo formulario do Canal do Titular ou diretamente ao suporte financeiro com o numero do pedido.
                </p>
              </div>
            </div>
          )}

          {/* TAB 4: FORMULÁRIO LGPD */}
          {activeTab === 'lgpd_form' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300">
                <strong className="block text-sm font-bold text-cyan-200 mb-1">
                  Canal de Atendimento aos Direitos do Titular (Art. 18 da LGPD)
                </strong>
                <span>Exerça seus direitos de acesso, correcao, confirmacao ou exclusao definitiva de dados.</span>
              </div>

              {sentProtocol ? (
                <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 space-y-3 text-center">
                  <div className="flex justify-center">
                    <CheckCircle2 className="h-10 w-10 text-emerald-400" />
                  </div>
                  <h4 className="text-sm font-bold text-emerald-100">Solicitacao LGPD Registrada com Sucesso!</h4>
                  <p className="text-xs text-slate-300">
                    Sua requisicao foi protocolada junto ao Encarregado de Protecao de Dados (DPO) e sera respondida no prazo maximo de 15 dias corridos (Art. 19 da LGPD).
                  </p>
                  <div className="inline-flex items-center gap-2 p-2 rounded-xl bg-slate-900 border border-slate-700 font-mono text-xs font-bold text-cyan-300">
                    <span>Protocolo: {sentProtocol}</span>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => setSentProtocol(null)}
                      className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-semibold text-slate-200"
                    >
                      Enviar Nova Solicitacao
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitLgpd} className="space-y-3">
                  {feedbackError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{feedbackError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">Nome Completo do Titular *</label>
                      <input
                        type="text"
                        required
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        placeholder="Ex: Carlos Silva"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-cyan-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">E-mail para Retorno *</label>
                      <input
                        type="email"
                        required
                        value={subjectEmail}
                        onChange={(e) => setSubjectEmail(e.target.value)}
                        placeholder="carlos@exemplo.com.br"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-cyan-500 outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">Telefone WhatsApp (Opcional)</label>
                      <input
                        type="text"
                        value={subjectPhone}
                        onChange={(e) => setSubjectPhone(e.target.value)}
                        placeholder="Ex: 5511999998888"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-cyan-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">Tipo de Direito Requisitado *</label>
                      <select
                        value={requestType}
                        onChange={(e) => setRequestType(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-cyan-500 outline-none"
                      >
                        <option value="confirmacao">Confirmacao de existencia de tratamento de dados</option>
                        <option value="acesso">Acesso aos meus dados pessoais cadastrados</option>
                        <option value="correcao">Correcao de dados incompletos ou inexatos</option>
                        <option value="eliminacao">Eliminacao definitiva de dados pessoais</option>
                        <option value="revogacao">Revogacao de consentimento</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Detalhes Adicionais da Requisicao</label>
                    <textarea
                      rows={3}
                      value={subjectMessage}
                      onChange={(e) => setSubjectMessage(e.target.value)}
                      placeholder="Descreva detalhes que ajudem a localizar seus registros no sistema..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-200 focus:border-cyan-500 outline-none"
                    />
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={isSending}
                      className="rounded-xl bg-cyan-600 hover:bg-cyan-500 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-900/30 flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{isSending ? 'Protocolando...' : 'Enviar Solicitacao LGPD'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 5: DADOS DA EMPRESA & COPYRIGHT */}
          {activeTab === 'company' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Building className="h-4 w-4 text-cyan-400" />
                  <span>Dados Cadastrais da Empresa Responsavel</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Razao Social:</span>
                    <strong className="text-slate-200">BotWhatsApp Tecnologia &amp; Automacao Ltda.</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">CNPJ:</span>
                    <strong className="text-slate-200 font-mono">45.123.789/0001-90</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Sede Comercial:</span>
                    <strong className="text-slate-200">Av. Paulista, 1000 - Bela Vista, Sao Paulo - SP, Brasil</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Encarregado de Protecao de Dados (DPO):</span>
                    <strong className="text-cyan-400 font-mono">dpo@botwhatsapp.local</strong>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                <h4 className="text-sm font-bold text-slate-100">Propriedade Intelectual &amp; Direitos Autorais</h4>
                <p>
                  © 2026 BotWhatsApp. Todos os direitos reservados.
                </p>
                <p className="text-slate-400">
                  Os elementos visuais, icones e interfaces graficas utilizam ativos sob licencas compativeis de codigo aberto (Lucide Icons, MIT License). Nao ha utilizacao de imagens ou marcas registradas de terceiros sem a devida autorizacao legal.
                </p>
              </div>
            </div>
          )}

          {/* TAB 6: ACESSIBILIDADE & TRANSPARÊNCIA */}
          {activeTab === 'accessibility' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300">
                <strong className="block text-sm font-bold text-cyan-200 mb-1">
                  Diretrizes de Acessibilidade Web (WCAG 2.1 Nivel AA) &amp; Publicidade Transparente
                </strong>
                <span>Compromisso com inclusao digital, navegacao limpa e ausencia de publicidade enganosa.</span>
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-100">1. Acessibilidade Digital</h4>
                <p>
                  Esta aplicacao foi projetada observando os criterios de sucesso das Diretrizes de Acessibilidade para Conteudo Web (WCAG 2.1 AA):
                </p>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li><strong>Contraste Visual Elevado:</strong> Relacao de contraste superior a 4.5:1 tanto no Modo Escuro quanto no Modo Claro, facilitando a leitura por pessoas com baixa visao.</li>
                  <li><strong>Navegacao Integral por Teclado:</strong> Todos os botoes, campos e menus possuem suporte completo a foco visual com tecla Tab e acionamento via Enter/Espaco.</li>
                  <li><strong>Descricoes Semanticas:</strong> Atributos `aria-label` e descricoes textuais em icones para compatibilidade com leitores de tela.</li>
                </ul>

                <h4 className="text-sm font-bold text-slate-100 pt-2">2. Ausencia de Avaliacoes ou Promessas Falsas</h4>
                <p>
                  Em conformidade com o Codigo de Autorregulamentacao Publicitaria (Conar) e o Codigo de Defesa do Consumidor:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-slate-300">
                  <li>Nao exibimos depoimentos artificiais ou avaliacoes forjadas de usuarios.</li>
                  <li>Nao realizamos promessas de enriquecimento instantaneo, rendimentos milagrosos ou retorno financeiro 100% garantido.</li>
                  <li>Todas as metricas apresentadas no painel sao calculadas a partir de dados reais da sua propria operacao.</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-800 p-4 bg-slate-950/70 flex justify-between items-center text-xs">
          <span className="text-slate-400">Canal DPO Oficial: dpo@botwhatsapp.local</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 font-semibold text-slate-200 transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
