import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const config = new DocumentBuilder()
    .setTitle('PayLink API')
    .setDescription(
      'PayLink bill payment API. Account-scoped endpoints are shown with JWT bearer authentication; '
        + 'biller callbacks and the health probe are unauthenticated machine endpoints. '
        + 'No payment endpoints are published because no payment controller exists in this codebase.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'JWT',
    )
    .addTag('health', 'Liveness probe')
    .addTag('accounts', 'Customer account registration and lookup')
    .addTag('wallets', 'Ledger-derived wallet balances')
    .addTag('billers', 'Bill previews and asynchronous biller callbacks')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
