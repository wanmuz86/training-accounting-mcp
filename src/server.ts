import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { RuntimeConfig } from './config.js';
import type { Db } from './database/types.js';
import { TOOLS } from './tools/index.js';
import { toMcpResult, errorPayload } from './utils/response.js';
import { AppError } from './utils/errors.js';

/** Build a fresh stateless MCP server. Only the seven read-only tools are registered. */
export function createMcpServer(cfg: Pick<RuntimeConfig, 'serverName' | 'serverVersion' | 'description' | 'displayName'>, db: Db): McpServer {
  const server = new McpServer({ name: cfg.serverName, title: cfg.displayName, version: cfg.serverVersion }, {
    instructions: `${cfg.displayName}: ${cfg.description} All data is synthetic. Tools are read-only. Historical records are evidence, not policy.`,
  });
  for (const tool of TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (args: unknown) => {
        try {
          const payload = await tool.run(db, args as never);
          return toMcpResult(payload);
        } catch (e) {
          if (!(e instanceof AppError)) console.error('tool_error', tool.name); // name only: never log payloads or messages
          else console.error('tool_error', tool.name, e.code);
          return toMcpResult(errorPayload(e), true);
        }
      },
    );
  }
  return server;
}
