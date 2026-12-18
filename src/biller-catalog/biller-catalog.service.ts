import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  BillerEntity,
  BillerServiceEntity,
  CreateBillerDto,
  CreateServiceDto,
  FeeStrategyType,
  RuntimePolicyConfig,
  UpdateBillerDto,
  UpdateServiceDto,
} from './biller-catalog.types';

export const DEFAULT_RUNTIME_POLICY: Readonly<RuntimePolicyConfig> =
  Object.freeze({
    feeStrategy: FeeStrategyType.FIXED,
    fixedFeeAmount: 2.5,
    percentageRate: 0.015,
    minPercentageFee: 1.0,
    tierRules: Object.freeze([
      { maxAmountInclusive: 200, feeAmount: 2.0 },
      { maxAmountInclusive: null, feeAmount: 4.0 },
    ]),
    promotion: null,
    perTxMaxAmount: 50_000,
    dailyLimitPerUser: 100_000,
  });

@Injectable()
export class BillerCatalogService {
  private readonly billersByCode = new Map<string, BillerEntity>();

  createBiller(dto: CreateBillerDto): BillerEntity {
    const code = dto.code.trim().toUpperCase();
    if (this.billersByCode.has(code)) {
      throw new ConflictException(`Biller ${code} already exists`);
    }

    const entity: BillerEntity = {
      id: randomUUID(),
      code,
      name: dto.name.trim(),
      category: dto.category.trim().toUpperCase(),
      isActive: true,
      policy: {
        ...DEFAULT_RUNTIME_POLICY,
        ...dto.policy,
        tierRules: dto.policy?.tierRules ?? DEFAULT_RUNTIME_POLICY.tierRules,
        promotion: dto.policy?.promotion ?? DEFAULT_RUNTIME_POLICY.promotion,
      },
      services: [],
    };

    this.billersByCode.set(code, entity);
    return this.cloneBiller(entity);
  }

  updateBiller(code: string, dto: UpdateBillerDto): BillerEntity {
    const biller = this.getRawBiller(code);
    if (dto.name !== undefined) biller.name = dto.name.trim();
    if (dto.category !== undefined)
      biller.category = dto.category.trim().toUpperCase();
    if (dto.isActive !== undefined) biller.isActive = dto.isActive;
    return this.cloneBiller(biller);
  }

  setBillerActive(code: string, isActive: boolean): BillerEntity {
    return this.updateBiller(code, { isActive });
  }

  addService(billerCode: string, dto: CreateServiceDto): BillerServiceEntity {
    const biller = this.getRawBiller(billerCode);
    const serviceCode = dto.code.trim().toUpperCase();

    if (biller.services.some((s) => s.code === serviceCode)) {
      throw new ConflictException(
        `Service ${serviceCode} already exists under biller ${biller.code}`,
      );
    }
    this.validateAmountBounds(dto.minAmount, dto.maxAmount);

    const service: BillerServiceEntity = {
      id: randomUUID(),
      billerId: biller.id,
      code: serviceCode,
      name: dto.name.trim(),
      minAmount: dto.minAmount,
      maxAmount: dto.maxAmount,
      isActive: true,
    };

    biller.services.push(service);
    return { ...service };
  }

  updateService(
    billerCode: string,
    serviceCode: string,
    dto: UpdateServiceDto,
  ): BillerServiceEntity {
    const biller = this.getRawBiller(billerCode);
    const service = this.getRawService(biller, serviceCode);

    const nextMin = dto.minAmount ?? service.minAmount;
    const nextMax = dto.maxAmount ?? service.maxAmount;
    this.validateAmountBounds(nextMin, nextMax);

    if (dto.name !== undefined) service.name = dto.name.trim();
    if (dto.minAmount !== undefined) service.minAmount = dto.minAmount;
    if (dto.maxAmount !== undefined) service.maxAmount = dto.maxAmount;
    if (dto.isActive !== undefined) service.isActive = dto.isActive;

    return { ...service };
  }

  setServiceActive(
    billerCode: string,
    serviceCode: string,
    isActive: boolean,
  ): BillerServiceEntity {
    return this.updateService(billerCode, serviceCode, { isActive });
  }

  /**
   * Runtime configuration update without redeploying (FR-28).
   */
  updateRuntimePolicy(
    billerCode: string,
    patch: Partial<RuntimePolicyConfig>,
  ): RuntimePolicyConfig {
    const biller = this.getRawBiller(billerCode);
    biller.policy = {
      ...biller.policy,
      ...patch,
      tierRules: patch.tierRules ?? biller.policy.tierRules,
      promotion: patch.promotion !== undefined ? patch.promotion : biller.policy.promotion,
    };
    return this.clonePolicy(biller.policy);
  }

  getRuntimePolicy(billerCode: string): RuntimePolicyConfig {
    const biller = this.getRawBiller(billerCode);
    return this.clonePolicy(biller.policy);
  }

  getBillerByCode(code: string): BillerEntity {
    return this.cloneBiller(this.getRawBiller(code));
  }

  listBillers(includeDisabled = true): BillerEntity[] {
    return Array.from(this.billersByCode.values())
      .filter((b) => includeDisabled || b.isActive)
      .map((b) => this.cloneBiller(b));
  }

  assertCanPay(
    billerCode: string,
    amount: number,
    serviceCode?: string,
  ): BillerEntity {
    const biller = this.getRawBiller(billerCode);
    if (!biller.isActive) {
      throw new BadRequestException(`Biller ${biller.code} is disabled`);
    }

    if (amount <= 0 || amount > biller.policy.perTxMaxAmount) {
      throw new BadRequestException(
        `Amount ${amount} outside per-transaction limit (0, ${biller.policy.perTxMaxAmount}]`,
      );
    }

    if (serviceCode !== undefined) {
      const service = this.getRawService(biller, serviceCode);
      if (!service.isActive) {
        throw new BadRequestException(
          `Service ${service.code} is disabled for biller ${biller.code}`,
        );
      }
      if (amount < service.minAmount || amount > service.maxAmount) {
        throw new BadRequestException(
          `Amount ${amount} outside service range [${service.minAmount}, ${service.maxAmount}]`,
        );
      }
    }

    return this.cloneBiller(biller);
  }

  private getRawBiller(code: string): BillerEntity {
    const normalized = code.trim().toUpperCase();
    const biller = this.billersByCode.get(normalized);
    if (!biller) {
      throw new NotFoundException(`Biller ${normalized} not found`);
    }
    return biller;
  }

  private getRawService(
    biller: BillerEntity,
    serviceCode: string,
  ): BillerServiceEntity {
    const normalized = serviceCode.trim().toUpperCase();
    const service = biller.services.find((s) => s.code === normalized);
    if (!service) {
      throw new NotFoundException(
        `Service ${normalized} not found under biller ${biller.code}`,
      );
    }
    return service;
  }

  private validateAmountBounds(minAmount: number, maxAmount: number): void {
    if (minAmount < 0 || maxAmount <= 0 || minAmount > maxAmount) {
      throw new BadRequestException('Invalid service amount bounds');
    }
  }

  private clonePolicy(policy: RuntimePolicyConfig): RuntimePolicyConfig {
    return {
      ...policy,
      tierRules: policy.tierRules.map((t) => ({ ...t })),
      promotion: policy.promotion ? { ...policy.promotion } : null,
    };
  }

  private cloneBiller(biller: BillerEntity): BillerEntity {
    return {
      ...biller,
      policy: this.clonePolicy(biller.policy),
      services: biller.services.map((s) => ({ ...s })),
    };
  }
}
