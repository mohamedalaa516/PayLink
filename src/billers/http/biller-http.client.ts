import { Injectable } from '@nestjs/common';

@Injectable()
export class BillerHttpClient {
  async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === 'AbortError';
  }
}