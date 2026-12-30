import { HttpErrorResponse } from '@angular/common/http';

export function extractApiError(err: unknown): string {
  const httpError = err instanceof HttpErrorResponse ? err : null;
  const body = httpError?.error as { error?: unknown } | string | null | undefined;
  if (typeof body === 'string' && body.trim() && !body.trimStart().startsWith('<')) return body;
  if (body && typeof body === 'object') {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    const inner = body.error;
    if (typeof inner === 'string') return inner;
    if (inner && typeof inner === 'object') {
      const flattened = inner as { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
      const fieldMessages = Object.entries(flattened.fieldErrors ?? {}).map(
        ([field, messages]) => `${field}: ${messages.join(', ')}`,
      );
      const all = [...(flattened.formErrors ?? []), ...fieldMessages];
      if (all.length) return all.join('; ');
    }
  }
  if (httpError?.status) return `Request failed (${httpError.status})`;
  return err instanceof Error ? err.message : 'Unknown error';
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
