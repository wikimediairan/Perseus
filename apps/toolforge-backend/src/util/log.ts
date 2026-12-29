import manifest from "../../package.json" with { type: "json" };

export const version = manifest.version;

type Service = "api" | "worker" | "migrate";
type Fields = Record<string, string | number | undefined>;

export function log(
  service: Service,
  level: "info" | "warn" | "error",
  event: string,
  fields: Fields = {},
): void {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    service: `perseus-${service}`,
    version,
    level,
    event,
    ...fields,
  });
  if (level === "error") console.error(line);
  else console.log(line);
}

// Driver and provider errors can contain credentials, SQL or user content.
export function errorCode(error: unknown): string {
  const code = error instanceof Error && "code" in error ? error.code : "";
  return typeof code === "string" &&
    /^(?:ER_|E[A-Z])[A-Z0-9_]{2,48}$/.test(code)
    ? code
    : "INTERNAL_ERROR";
}
