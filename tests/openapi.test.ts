import { readFileSync } from "node:fs";
import { globSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildOpenApi, operations } from "@/lib/openapi";

// Every exported handler of every route under src/app/api/v1, as "get /spaces/{slug}".
function routeFiles() {
  const found: string[] = [];
  for (const file of globSync("src/app/api/v1/**/route.ts")) {
    if (file.includes("[...path]")) continue; // the JSON 404 for unknown paths is not an endpoint
    const path = file.replace(/\\/g, "/").replace("src/app/api/v1", "").replace("/route.ts", "").replace(/\[(\w+)\]/g, "{$1}") || "/";
    for (const m of readFileSync(file, "utf8").matchAll(/^export const (GET|POST|PUT|PATCH|DELETE)\b/gm)) found.push(`${m[1]!.toLowerCase()} ${path}`);
  }
  return found.sort();
}

describe("the OpenAPI file", () => {
  it("has an entry for every route, and no entry for a route that is gone", () => {
    expect(operations.map((o) => `${o.method} ${o.path}`).sort()).toEqual(routeFiles());
  });

  it("is up to date: run npm run openapi after changing a route or a schema", () => {
    expect(JSON.parse(readFileSync("docs/openapi.json", "utf8"))).toEqual(JSON.parse(JSON.stringify(buildOpenApi())));
  });

  it("describes bodies and queries", () => {
    const doc = buildOpenApi() as { paths: Record<string, Record<string, { requestBody?: unknown; parameters?: { name: string }[] }>> };
    expect(doc.paths["/bookings"]!.post!.requestBody).toBeDefined();
    expect(doc.paths["/events"]!.get!.parameters!.map((p) => p.name)).toEqual(expect.arrayContaining(["from", "to", "kind", "city"]));
    expect(doc.paths["/spaces/{slug}/save"]!.put!.parameters![0]!.name).toBe("slug");
  });
});
