import { Controller, Get } from '@nestjs/common';

export interface HealthCheckResponse {
  readonly status: 'ok';
  readonly service: 'paylink';
  readonly timestamp: string;
  readonly uptimeSeconds: number;
}

@Controller('health')
export class HealthController {
  @Get()
  check(): HealthCheckResponse {
    return {
      status: 'ok',
      service: 'paylink',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}