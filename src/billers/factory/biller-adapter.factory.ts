import { BadRequestException, Inject, Injectable, Optional } from '@nestjs/common';
import type { IBillerAdapterFactory } from '../../payments/interfaces/payment-dependencies.interfaces';
import {
  BILLER_ADAPTERS,
  type IExtendedBillerAdapter,
} from '../interfaces/biller-integration.interfaces';

@Injectable()
export class BillerAdapterFactory implements IBillerAdapterFactory {
  private readonly registry = new Map<string, IExtendedBillerAdapter>();

  constructor(
    @Optional()
    @Inject(BILLER_ADAPTERS)
    adapters: IExtendedBillerAdapter[] = [],
  ) {
    for (const adapter of adapters) {
      this.registerAdapter(adapter);
    }
  }

  registerAdapter(adapter: IExtendedBillerAdapter): void {
    const normalized = this.normalize(adapter.billerCode);
    this.registry.set(normalized, adapter);
  }

  getAdapter(billerCode: string): IExtendedBillerAdapter {
    const normalized = this.normalize(billerCode);
    const adapter = this.registry.get(normalized);
    if (!adapter) {
      throw new BadRequestException(
        `Unsupported biller: "${billerCode}". Supported billers: ${this.getSupportedBillers().join(', ') || 'none'}`,
      );
    }
    return adapter;
  }

  getSupportedBillers(): string[] {
    return Array.from(this.registry.keys());
  }

  private normalize(code: string): string {
    return code.trim().toUpperCase();
  }
}