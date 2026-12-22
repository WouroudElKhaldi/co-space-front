import { z } from "zod";
import { AppError } from "@/lib/errors";

// A small MCP server over Streamable HTTP, without sessions: every POST is one JSON-RPC message and gets one JSON answer.

export type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };
export type Tool<Ctx> = {
  name: string;
  description: string;
  input: z.ZodObject;
  /** Tools that change something. The caller gives them a preview first. */
  writes?: boolean;
  /** For changing tools: says in words what the call would do, without doing it. */
  preview?: (ctx: Ctx, args: Record<string, unknown>) => Promise<string>;
  run: (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;
};

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

export const textResult = (value: unknown, isError = false): ToolResult => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });

type Message = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const rpcError = (id: Message["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/**
 * Handles one JSON-RPC message (or a batch). `authorize` runs for every request that is not a notification, so a key that
 * was revoked a second ago stops working at once. Returns null when nothing is to be sent back.
 */
export async function handleMcp<Ctx>(input: {
  body: unknown;
  serverName: string;
  instructions: string;
  authorize: () => Promise<Ctx>;
  /** Check the caller already at initialize, so an app learns it must sign in before anything else. */
  authorizeAtInitialize?: boolean;
  tools: (ctx: Ctx) => Tool<Ctx>[];
  call: (ctx: Ctx, tool: Tool<Ctx>, args: Record<string, unknown>) => Promise<ToolResult>;
}): Promise<unknown> {
  const one = async (message: Message): Promise<unknown> => {
    if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") return rpcError(message?.id, -32600, "Invalid request");
    const isNotification = message.id === undefined;
    if (isNotification) return null;
    try {
      if (message.method === "initialize") {
        if (input.authorizeAtInitialize) await input.authorize();
        const asked = String(message.params?.protocolVersion ?? "");
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: { protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: input.serverName, version: "1.0.0" }, instructions: input.instructions },
        };
      }
      if (message.method === "ping") return { jsonrpc: "2.0", id: message.id, result: {} };
      const ctx = await input.authorize();
      const tools = input.tools(ctx);
      if (message.method === "tools/list") {
        return { jsonrpc: "2.0", id: message.id, result: { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: z.toJSONSchema(t.input, { io: "input" }), annotations: { readOnlyHint: !t.writes, destructiveHint: Boolean(t.writes) } })) } };
      }
      if (message.method === "tools/call") {
        const tool = tools.find((t) => t.name === message.params?.name);
        if (!tool) return rpcError(message.id, -32602, "Unknown tool");
        const parsed = tool.input.safeParse(message.params?.arguments ?? {});
        if (!parsed.success) return { jsonrpc: "2.0", id: message.id, result: textResult(`Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`, true) };
        return { jsonrpc: "2.0", id: message.id, result: await input.call(ctx, tool, parsed.data as Record<string, unknown>) };
      }
      return rpcError(message.id, -32601, "Method not found");
    } catch (error) {
      if (error instanceof McpAuthError) throw error;
      if (error instanceof AppError) return rpcError(message.id, -32000, error.message);
      return rpcError(message.id, -32603, "Something went wrong");
    }
  };

  if (Array.isArray(input.body)) {
    const answers = (await Promise.all(input.body.map(one))).filter((a) => a !== null);
    return answers.length ? answers : null;
  }
  return one(input.body as Message);
}

/** The caller is not allowed in at all: the HTTP answer is 401, not a JSON-RPC error. */
export class McpAuthError extends Error {}
