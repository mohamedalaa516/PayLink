import 'reflect-metadata';
import { DataSource } from 'typeorm';

const AppDataSource = new DataSource({
  type: 'postgres',

  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5432),

  username: process.env.DB_USERNAME ?? 'paylink',
  password: process.env.DB_PASSWORD ?? 'password',
  database: process.env.DB_DATABASE ?? 'paylink',

  entities: [__dirname + '/entities/*{.ts,.js}'],
  
  migrations: [__dirname + '/migrations/*{.ts,.js}'],

  migrationsTableName: 'migrations',

  synchronize: false,
  migrationsRun: false,
});

export default AppDataSource;
