import { AdminReportingController } from './admin-reporting.controller';
import { AdminReportingService } from './admin-reporting.service';

describe('AdminReportingController', () => {
  it('returns daily totals for explicit or default UTC date', async () => {
    const service = new AdminReportingService({
      create: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
      findAllForReport: jest.fn().mockResolvedValue([]),
    });
    const controller = new AdminReportingController(service);

    const explicit = await controller.getDailyTotals('2026-12-18');
    expect(explicit.date).toBe('2026-12-18');
    expect(explicit.completedCount).toBe(0);

    const fallback = await controller.getDailyTotals();
    expect(fallback.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
