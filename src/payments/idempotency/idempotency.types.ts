export enum IdempotencyStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}

export interface IdempotencyRecord<TResponse = unknown> {
  readonly key: string;
  readonly userId: string;
  readonly payloadHash: string;
  readonly status: IdempotencyStatus;
  readonly responsePayload: TResponse | null;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

export type IdempotencyCheckResult<TResponse = unknown> =
  | { readonly status: 'NEW' }
  | { readonly status: 'CACHED'; readonly response: TResponse };

export type AcquireResult<TResponse = unknown> =
  | { readonly acquired: true; readonly record: IdempotencyRecord<TResponse> }
  | { readonly acquired: false; readonly existing: IdempotencyRecord<TResponse> };