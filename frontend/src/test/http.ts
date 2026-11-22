import { HttpResponse } from "msw";

import { API_URL } from "../api/client";

export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

export function apiError(status: number, code: string, message: string = code) {
  return HttpResponse.json({ error: { code, message } }, { status });
}
