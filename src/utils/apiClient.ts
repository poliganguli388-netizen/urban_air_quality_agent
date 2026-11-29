export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const res = await fetch(input, init);
  let payload: (T & { error?: string }) | null = null;
  try {
    payload = (await res.json()) as T & { error?: string };
  } catch {
    if (!res.ok) {
      throw new ApiError(`Request failed (${res.status})`, res.status);
    }
    throw new ApiError('Server returned invalid JSON.', res.status);
  }

  if (!res.ok) {
    const message =
      payload && typeof payload === 'object' && typeof payload.error === 'string' && payload.error
        ? payload.error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return payload as T;
}
