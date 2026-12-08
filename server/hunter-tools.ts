import { hunterConfig, hunterRequest } from "./free-route-hunter";

type Config = NonNullable<ReturnType<typeof hunterConfig>>;
export type FunctionTool = { type: "function"; function: { name: string; description: string; parameters: object } };
const definitions: Record<string, FunctionTool> = {
  json_check: { type: "function", function: { name: "hunter_json_check", description: "Check JSON syntax using the free central gateway. No schema validation.",
    parameters: { type: "object", properties: { text: { type: "string", maxLength: 12000 } }, required: ["text"], additionalProperties: false } } },
  context_chunk: { type: "function", function: { name: "hunter_context_chunk", description: "Split text into bounded overlapping chunks using the free central gateway.",
    parameters: { type: "object", properties: { text: { type: "string", maxLength: 12000 }, max_chars: { type: "integer", minimum: 128, maximum: 4096 }, overlap_chars: { type: "integer", minimum: 0, maximum: 1024 } }, required: ["text"], additionalProperties: false } } },
};
function same(a: Config | null, b: Config): boolean {
  return a?.base === b.base && a.key === b.key && a.model === b.model;
}
async function read(response: Response): Promise<unknown> {
  if (!response.ok) { await response.body?.cancel(); throw Error("Hunter tool unavailable"); }
  const reader = response.body?.getReader();
  if (!reader) throw Error("Hunter tool response missing");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 128 * 1024) throw Error("Hunter tool response too large");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
}
type Session = { tools: FunctionTool[]; execute: (name: string, args: unknown) => Promise<unknown> };
export async function discoverHunterTools(fetcher: typeof fetch = fetch): Promise<Session | null> {
  const config = hunterConfig();
  if (!config) return null;
  try {
    const data = await read(await hunterRequest(config, "/v1/tools", fetcher, undefined, 5000)) as { schema_version?: unknown; tools?: unknown };
    if (data?.schema_version !== 1 || !Array.isArray(data.tools) || data.tools.length > 100) return null;
    const ids = new Set<string>();
    for (const row of data.tools) {
      if (row && typeof row.id === "string" && Object.prototype.hasOwnProperty.call(definitions, row.id) && row.cost === 0 && row.free_only === true) ids.add(row.id);
    }
    if (!same(hunterConfig(), config) || !ids.size) return null;
    return {
      tools: Array.from(ids, id => definitions[id]),
      async execute(name, raw) {
        const id = name.startsWith("hunter_") ? name.slice(7) : "";
        if (!ids.has(id) || !same(hunterConfig(), config)) throw Error("Hunter tool not authorized");
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Invalid Hunter tool arguments");
        const args = raw as Record<string, unknown>;
        if (typeof args.text !== "string" || args.text.length > 12000 ||
            Object.keys(args).some(k => !(id === "json_check" ? ["text"] : ["text","max_chars","overlap_chars"]).includes(k))) throw Error("Invalid Hunter tool arguments");
        if (id === "context_chunk") {
          const size = args.max_chars ?? 1024, overlap = args.overlap_chars ?? 0;
          if (typeof size !== "number" || !Number.isInteger(size) || size < 128 || size > 4096 ||
              typeof overlap !== "number" || !Number.isInteger(overlap) || overlap < 0 || overlap > Math.floor(size / 4)) throw Error("Invalid chunk bounds");
        }
        const data = await read(await hunterRequest(config, "/v1/tools/execute", fetcher, { tool: id, arguments: args }, 5000)) as { tool?: unknown; cost?: unknown; free_only?: unknown; result?: {valid?: unknown; chunks?: unknown} };
        if (data?.tool !== id || data.cost !== 0 || data.free_only !== true || !data.result) throw Error("Invalid Hunter tool evidence");
        if (id === "json_check" && typeof data.result.valid === "boolean") return { valid: data.result.valid };
        if (id === "context_chunk" && Array.isArray(data.result.chunks) && data.result.chunks.length <= 512 &&
            data.result.chunks.every(c => typeof c === "string" && c.length <= (typeof args.max_chars === "number" ? args.max_chars : 1024))) return { chunks: data.result.chunks };
        throw Error("Invalid Hunter tool result");
      }
    };
  } catch { return null; }
}
