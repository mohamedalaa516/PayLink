import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns ok status with service name, ISO timestamp, and non-negative uptime', () => {
    const controller = new HealthController();
    const result = controller.check();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('paylink');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});