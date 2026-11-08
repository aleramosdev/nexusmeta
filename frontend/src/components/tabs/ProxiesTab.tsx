import React, { useState, useEffect } from 'react';
import {
  Globe,
  Plus,
  Play,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  Clock,
  Shield,
  Server,
  Activity,
  X,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../services/api';
import type { NetworkProxy } from '../../types';
import { StepGuide } from '../common/StepGuide';
import { useApp } from '../../context/AppContext';

export const ProxiesTab: React.FC = () => {
  const { addToast, showConfirm } = useApp();
  const [proxies, setProxies] = useState<NetworkProxy[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<'socks5' | 'http' | 'https'>('socks5');
  const [host, setHost] = useState('');
  const [port, setPort] = useState<number>(1080);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchProxies = async () => {
    setIsLoading(true);
    try {
      const data = await api.getProxies();
      setProxies(data);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Carregar', message: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProxies();
  }, []);

  const handleOpenCreate = () => {
    setEditingId(null);
    setName('');
    setProtocol('socks5');
    setHost('');
    setPort(1080);
    setUsername('');
    setPassword('');
    setIsActive(true);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (p: NetworkProxy) => {
    setEditingId(p.id);
    setName(p.name);
    setProtocol(p.protocol);
    setHost(p.host);
    setPort(p.port);
    setUsername(p.username || '');
    setPassword('');
    setIsActive(p.isActive);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !host.trim() || !port) {
      addToast({ type: 'warn', title: 'Campos Obrigatorios', message: 'Preencha o nome, host e porta do proxy.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        name: name.trim(),
        protocol,
        host: host.trim(),
        port: Number(port),
        username: username.trim() || undefined,
        isActive,
      };
      if (password) {
        payload.password = password;
      }

      if (editingId) {
        await api.updateProxy(editingId, payload);
        addToast({ type: 'success', title: 'Proxy Atualizado', message: 'As alteracoes foram salvas com sucesso.' });
      } else {
        await api.createProxy(payload);
        addToast({ type: 'success', title: 'Proxy Cadastrado', message: 'Novo proxy registrado na infraestrutura.' });
      }

      setIsModalOpen(false);
      fetchProxies();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Salvar', message: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id: string, proxyName: string) => {
    showConfirm({
      title: 'Excluir Proxy',
      message: `Tem certeza que deseja remover o proxy "${proxyName}"? Conexoes associadas a ele voltarao ao IP padrao.`,
      confirmLabel: 'Excluir Definitivamente',
      isDanger: true,
      onConfirm: async () => {
        try {
          await api.deleteProxy(id);
          addToast({ type: 'success', title: 'Proxy Removido', message: 'Configuracao de proxy excluida.' });
          fetchProxies();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Remover', message: err.message });
        }
      },
    });
  };

  const handleTestProxy = async (id: string) => {
    setTestingId(id);
    try {
      const res = await api.testProxy(id);
      if (res.success) {
        addToast({
          type: 'success',
          title: 'Teste Concluido com Sucesso',
          message: `Proxy online. IP de saida detectado: ${res.ipDetected} (${res.latencyMs}ms)`,
        });
      } else {
        addToast({
          type: 'error',
          title: 'Falha no Teste de Conexao',
          message: res.message || 'Nao foi possivel estabelecer conexao atraves do proxy.',
        });
      }
      fetchProxies();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro no Teste', message: err.message });
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-slate-100">
      <StepGuide
        title="Gestor de Proxies Residenciais & Moveis Anti-Ban"
        subtitle="Roteamento seguro de rede para evitar que a Meta bloqueie por IP de Datacenter ou VPS"
        steps={[
          {
            number: 1,
            title: 'Cadastre seu Proxy Residencial ou Movel',
            description: 'Insira os dados do seu proxy SOCKS5 ou HTTP fornecido pelo provedor (BrightData, IPRoyal, Oxylabs, etc.).',
          },
          {
            number: 2,
            title: 'Execute o Teste de Conexao & IP',
            description: 'Clique em "Testar Conexao" para medir a latencia em milissegundos e verificar qual IP externo publico e detectado.',
          },
          {
            number: 3,
            title: 'Vinculo Automatico com as Instancias',
            description: 'O proxy ativo sera utilizado na inicializacao do socket do WhatsApp, simulando uma conexao domestica regular.',
          },
        ]}
        tip="Dica de Blindagem: Proxies moveis (4G/5G) e residenciais rotativos oferecem a maior taxa de confianca contra heuristica de rede da Meta."
      />

      {/* Top Bar com Acoes */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="h-5 w-5 text-emerald-500" />
            <span>Infraestrutura de Rede & Proxies ({proxies.length})</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gerenciamento centralizado de IPs e tuneis seguros de comunicacao
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchProxies}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Proxy</span>
          </button>
        </div>
      </div>

      {/* Grid de Proxies */}
      {proxies.length === 0 && !isLoading ? (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-12 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Globe className="h-6 w-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Nenhum Proxy Configurado</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Sem proxies ativos, o WhatsApp conecta diretamente pelo IP local do servidor. Adicione um proxy residencial ou movel para blindagem maxima.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Cadastrar Primeiro Proxy</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {proxies.map((p) => {
            const isTesting = testingId === p.id;
            return (
              <div
                key={p.id}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 shadow-xs dark:shadow-none space-y-4 transition-all"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
                      <Server className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{p.name}</h4>
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                        {p.protocol}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                      p.lastStatus === 'online'
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : p.lastStatus === 'offline'
                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        p.lastStatus === 'online'
                          ? 'bg-emerald-500'
                          : p.lastStatus === 'offline'
                          ? 'bg-rose-500'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span>{p.lastStatus === 'online' ? 'Online' : p.lastStatus === 'offline' ? 'Offline' : 'Nao testado'}</span>
                  </span>
                </div>

                <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Host / IP:</span>
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-200">
                      {p.host}:{p.port}
                    </span>
                  </div>

                  {p.username && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Autenticacao:</span>
                      <span className="font-mono text-slate-700 dark:text-slate-300">{p.username}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">IP Publico Detectado:</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {p.lastIpDetected || 'Aguardando teste'}
                    </span>
                  </div>

                  {p.lastLatencyMs !== null && p.lastLatencyMs !== undefined && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Latencia:</span>
                      <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">{p.lastLatencyMs} ms</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleTestProxy(p.id)}
                    disabled={isTesting}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <Activity className={`h-3.5 w-3.5 text-cyan-500 ${isTesting ? 'animate-spin' : ''}`} />
                    <span>{isTesting ? 'Testando...' : 'Testar Conexao'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(p)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      title="Editar"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id, p.name)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Cadastro / Edicao */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-6 shadow-2xl backdrop-blur-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Globe className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {editingId ? 'Editar Proxy' : 'Cadastrar Novo Proxy'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Configuracao de tunel e autenticacao de rede</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome Amigavel / Provedor
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: BrightData Residencial Brasil #1"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Protocolo
                  </label>
                  <select
                    value={protocol}
                    onChange={(e: any) => setProtocol(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
                  >
                    <option value="socks5">SOCKS5</option>
                    <option value="http">HTTP</option>
                    <option value="https">HTTPS</option>
                  </select>
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Host / Endereco IP
                  </label>
                  <input
                    type="text"
                    required
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    placeholder="Ex: br.smartproxy.com ou 185.123.45.6"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Porta
                  </label>
                  <input
                    type="number"
                    required
                    value={port}
                    onChange={(e) => setPort(Number(e.target.value))}
                    placeholder="1080"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Usuario (Opcional)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Usuario"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Senha (Opcional)
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editingId ? 'Manter atual' : 'Senha'}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="proxy-active"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <label htmlFor="proxy-active" className="text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  Proxy habilitado para roteamento de WhatsApp
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Salvando...' : editingId ? 'Atualizar Proxy' : 'Salvar Proxy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
