export function websocketUrl(apiUrl: string, origin: string): string {
  const base = apiUrl === "" ? origin : apiUrl;
  return `${base.replace(/^http/, "ws")}/api/v1/ws`;
}
