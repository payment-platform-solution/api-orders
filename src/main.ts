import 'reflect-metadata';
import './config/env.js';
import { setupSwagger } from './config/swagger.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule);
app.enableShutdownHooks();
setupSwagger(app);
await app.listen(Number(process.env.PORT ?? 3002));
