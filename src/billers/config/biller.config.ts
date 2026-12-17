export const BILLER_CONFIG = Symbol('BILLER_CONFIG');

export interface BillerConfig {
  readonly electroCoBaseUrl: string;
  readonly electroCoApiVersion: 'v1' | 'v2';
  readonly electroCoHmacSecret: string;
  readonly aquaCoBaseUrl: string;
  readonly topUpNetBaseUrl: string;
  readonly callbackBaseUrl: string;
  readonly timeoutMs: number;
}

export function loadBillerConfig(
  env: NodeJS.ProcessEnv = process.env,
): BillerConfig {
  const parsedTimeout = Number(env.BILLER_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 10000;

  return {
    electroCoBaseUrl: env.ELECTROCO_BASE_URL || 'http://electroco:4001',
    electroCoApiVersion: env.ELECTROCO_API_VERSION === 'v1' ? 'v1' : 'v2',
    electroCoHmacSecret: env.ELECTROCO_HMAC_SECRET || 'electroco-v2-secret',
    aquaCoBaseUrl: env.AQUACO_BASE_URL || 'http://aquaco:4002',
    topUpNetBaseUrl: env.TOPUPNET_BASE_URL || 'http://topupnet:4003',
    callbackBaseUrl: env.PAYLINK_CALLBACK_BASE_URL || 'http://app:3000',
    timeoutMs,
  };
}