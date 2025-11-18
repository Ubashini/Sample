import { config as dotenvConfig } from 'dotenv';

dotenvConfig();

export const config = {
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME || 'fleetsight',
    user: process.env.DB_USER || 'fleetsight',
    password: process.env.DB_PASSWORD || 'fleetsight123',
    max: 20,
    idleTimeoutMillis: 30000,
  },
  mqtt: {
    brokerUrl: process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883',
    clientId: process.env.MQTT_CLIENT_ID || 'fleetsight-ingestion',
    topics: {
      telemetry: 'fleet/telemetry/+',
      events: 'fleet/events/+',
      heartbeat: 'fleet/heartbeat/+',
    },
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
  },
  api: {
    port: parseInt(process.env.API_PORT || '3001'),
    host: process.env.API_HOST || '0.0.0.0',
  },
  websocket: {
    port: parseInt(process.env.WS_PORT || '3002'),
    host: process.env.WS_HOST || '0.0.0.0',
  },
  logging: {
    level: process.env.LOG_LEVEL || 'info',
  },
  env: process.env.NODE_ENV || 'development',
};
