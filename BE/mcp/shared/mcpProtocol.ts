import readline from 'node:readline';

export interface McpToolDefinition {
  name: string;
  serverId: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
  handler: (args: Record<string, any>, ctx?: { tenantId?: string; actorName?: string }) => Promise<any>;
}

export interface McpServerManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  scriptPath: string;
  tools: McpToolDefinition[];
}

/**
 * Executa um servidor MCP compatível com JSON-RPC 2.0 via stdin/stdout (--mcp-stdio).
 */
export function startMcpStdioServer(manifest: McpServerManifest): void {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });

  const writeResponse = (id: any, result?: any, error?: { code: number; message: string }) => {
    const payload: Record<string, any> = { jsonrpc: '2.0', id };
    if (error) payload.error = error;
    else payload.result = result;
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  };

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg: any;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }

    const id = msg?.id;
    const method = String(msg?.method || '');

    if (method === 'notifications/initialized') return;

    if (method === 'initialize') {
      writeResponse(id, {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: manifest.id, version: manifest.version },
      });
      return;
    }

    if (method === 'tools/list') {
      writeResponse(id, {
        tools: manifest.tools.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        })),
      });
      return;
    }

    if (method === 'tools/call') {
      const toolName = String(msg?.params?.name || '');
      const toolArgs = (msg?.params?.arguments && typeof msg.params.arguments === 'object'
        ? msg.params.arguments
        : {}) as Record<string, any>;
      const tool = manifest.tools.find((t) => t.name === toolName);
      if (!tool) {
        writeResponse(id, undefined, { code: -32601, message: `Tool não encontrada: ${toolName}` });
        return;
      }
      try {
        const result = await tool.handler(toolArgs, {
          tenantId: toolArgs.tenantId,
          actorName: 'mcp-stdio-client',
        });
        writeResponse(id, {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        });
      } catch (err: any) {
        writeResponse(id, {
          isError: true,
          content: [{ type: 'text', text: err?.message || 'Erro ao executar ferramenta MCP.' }],
        });
      }
      return;
    }

    if (id !== undefined) {
      writeResponse(id, undefined, { code: -32601, message: `Método não suportado: ${method}` });
    }
  });
}
