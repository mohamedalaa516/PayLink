import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

export interface HealthCheckResponse {
  readonly status: 'ok';
  readonly service: 'paylink';
  readonly timestamp: string;
  readonly uptimeSeconds: number;
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({
    summary: 'Service liveness probe',
    description:
      'Returns service health status, UTC timestamp, and uptime in seconds.',
  })
  @ApiOkResponse({ description: 'PayLink service is healthy' })
  check(): HealthCheckResponse {
    return {
      status: 'ok',
      service: 'paylink',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}
