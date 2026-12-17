import type { PaymentEntity } from '../payments/interfaces/payment-dependencies.interfaces';
import type {
  BillerEntity,
  BillerServiceEntity,
  CreateBillerDto,
  CreateServiceDto,
  DailyFinancialReport,
  RuntimePolicyConfig,
  UpdateBillerDto,
  UpdateServiceDto,
} from './biller-catalog.types';

export const BILLER_CATALOG_SERVICE = Symbol('BILLER_CATALOG_SERVICE');
export const ADMIN_REPORTING_SERVICE = Symbol('ADMIN_REPORTING_SERVICE');
export const PAYMENT_REPORT_REPOSITORY = Symbol('PAYMENT_REPORT_REPOSITORY');

export interface IBillerCatalogService {
  createBiller(dto: CreateBillerDto): BillerEntity;
  updateBiller(code: string, dto: UpdateBillerDto): BillerEntity;
  setBillerActive(code: string, isActive: boolean): BillerEntity;
  addService(billerCode: string, dto: CreateServiceDto): BillerServiceEntity;
  updateService(
    billerCode: string,
    serviceCode: string,
    dto: UpdateServiceDto,
  ): BillerServiceEntity;
  setServiceActive(
    billerCode: string,
    serviceCode: string,
    isActive: boolean,
  ): BillerServiceEntity;
  updateRuntimePolicy(
    billerCode: string,
    patch: Partial<RuntimePolicyConfig>,
  ): RuntimePolicyConfig;
  getRuntimePolicy(billerCode: string): RuntimePolicyConfig;
  getBillerByCode(code: string): BillerEntity;
  listBillers(includeDisabled?: boolean): BillerEntity[];
  assertCanPay(
    billerCode: string,
    amount: number,
    serviceCode?: string,
  ): BillerEntity;
}

export interface TimestampedPaymentEntity extends PaymentEntity {
  readonly createdAt?: Date;
}

export interface IPaymentReportRepository {
  findAllForReport(): Promise<ReadonlyArray<TimestampedPaymentEntity>>;
}

export interface IAdminReportingService {
  getDailyTotals(
    dateUtc: string,
    paymentsInput?: ReadonlyArray<TimestampedPaymentEntity>,
  ): Promise<DailyFinancialReport>;
}
