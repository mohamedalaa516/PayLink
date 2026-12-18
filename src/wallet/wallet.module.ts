import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Account } from '../../database/entities/account.entity';
import { Agent } from '../../database/entities/agent.entity';
import { BillerService } from '../../database/entities/biller-service.entity';
import { Biller } from '../../database/entities/biller.entity';
import { Commission } from '../../database/entities/commission.entity';
import { Customer } from '../../database/entities/customer.entity';
import { Hold } from '../../database/entities/hold.entity';
import { IdempotencyKey } from '../../database/entities/idempotency-key.entity';
import { LedgerEntry } from '../../database/entities/ledger-entry.entity';
import { Payment } from '../../database/entities/payment.entity';
import { TopUp } from '../../database/entities/top-up.entity';
import { Wallet } from '../../database/entities/wallet.entity';
import { HoldService } from './hold.service';
import { WALLET_LEDGER_SERVICE } from './interfaces/wallet-ledger.interface';
import { LedgerService } from './ledger.service';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Account,
      Customer,
      Agent,
      Biller,
      BillerService,
      IdempotencyKey,
      TopUp,
      Wallet,
      LedgerEntry,
      Hold,
      Payment,
      Commission,
    ]),
  ],
  controllers: [WalletController],
  providers: [
    LedgerService,
    WalletService,
    HoldService,
    {
      provide: WALLET_LEDGER_SERVICE,
      useExisting: HoldService,
    },
  ],
  exports: [
    LedgerService,
    WalletService,
    HoldService,
    WALLET_LEDGER_SERVICE,
  ],
})
export class WalletModule {}
