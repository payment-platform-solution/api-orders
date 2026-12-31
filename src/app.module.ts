import { classes } from '@automapper/classes';
import { AutomapperModule } from '@automapper/nestjs';
import { Module, ValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { jwtSecret } from './config/env.js';
import { databaseOptions } from './database/database.options.js';
import { OrdersModule } from './orders/orders.module.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useFactory: databaseOptions }),
    AutomapperModule.forRoot({ strategyInitializer: classes() }),
    JwtModule.registerAsync({
      global: true,
      useFactory: () => ({ secret: jwtSecret(), verifyOptions: { algorithms: ['HS256'] } }),
    }),
    OrdersModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }),
    },
  ],
})
export class AppModule {}
