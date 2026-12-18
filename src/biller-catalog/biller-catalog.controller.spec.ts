import { BillerCatalogController } from './biller-catalog.controller';
import { BillerCatalogService } from './biller-catalog.service';
import { FeeStrategyType } from './biller-catalog.types';

describe('BillerCatalogController', () => {
  let controller: BillerCatalogController;

  beforeEach(() => {
    controller = new BillerCatalogController(new BillerCatalogService());
  });

  it('creates, lists, updates billers, services, and runtime policies', () => {
    const created = controller.createBiller({
      code: 'NETCO',
      name: 'NetCo',
      category: 'INTERNET',
    });
    expect(created.code).toBe('NETCO');
    expect(controller.getBiller('NETCO').name).toBe('NetCo');
    expect(controller.listBillers('false')).toHaveLength(1);

    const updated = controller.updateBiller('NETCO', { isActive: false });
    expect(updated.isActive).toBe(false);
    expect(controller.listBillers('false')).toHaveLength(0);
    expect(controller.listBillers('true')).toHaveLength(1);

    const svc = controller.addService('NETCO', {
      code: 'DSL',
      name: 'Home DSL',
      minAmount: 50,
      maxAmount: 2000,
    });
    expect(svc.code).toBe('DSL');

    const updatedSvc = controller.updateService('NETCO', 'DSL', {
      maxAmount: 3000,
    });
    expect(updatedSvc.maxAmount).toBe(3000);

    const policy = controller.updatePolicy('NETCO', {
      feeStrategy: FeeStrategyType.TIERED,
      perTxMaxAmount: 5000,
    });
    expect(policy.feeStrategy).toBe(FeeStrategyType.TIERED);
    expect(policy.perTxMaxAmount).toBe(5000);
  });
});
