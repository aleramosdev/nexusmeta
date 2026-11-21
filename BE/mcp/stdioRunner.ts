import { buildNexusWaMcpManifests } from './nexuswaMcpRegistry.js';
import { startMcpStdioServer } from './shared/mcpProtocol.js';

const argServer = process.argv.find((a) => a.startsWith('--server='))?.split('=')[1] || 'nexuswa-whatsapp-mcp';
const manifests = buildNexusWaMcpManifests();
const selected = manifests.find((m) => m.id === argServer) || manifests[0];

if (process.argv.includes('--list')) {
  process.stdout.write(`${JSON.stringify(manifests.map((m) => ({ id: m.id, name: m.name, tools: m.tools.map((t) => t.name) })), null, 2)}\n`);
  process.exit(0);
}

startMcpStdioServer(selected);
