import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const config = new DocumentBuilder()
    .setTitle('PayLink API')
    .setDescription(
      'PayLink digital wallet and utility bill-payment backend API. Account-scoped and administrative endpoints accept JWT bearer authentication; biller callbacks and the health probe are machine endpoints.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'JWT',
    )
    .addTag('health', 'Service liveness probe')
    .addTag('accounts', 'Customer account registration and lookup')
    .addTag('wallets', 'Ledger-derived wallet balances')
    .addTag('payments', 'Bill payment execution, lookup, and unknown retry orchestration')
    .addTag('billers', 'Live bill inquiries and asynchronous biller callbacks')
    .addTag('biller-catalog', 'Biller and service catalog administration and runtime policies')
    .addTag('fees-commissions', 'Strategy-based fee calculation and agent commission ledger')
    .addTag('notifications-reconciliation', 'Event-driven notification deliveries and nightly settlement reconciliation')
    .addTag('admin-reporting', 'Daily financial and operational admin totals')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
