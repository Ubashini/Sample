/**
 * MQTT Telemetry Ingestion Service
 * Receives telemetry from vehicles via MQTT and stores in database
 */

import mqtt from 'mqtt';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { query, testConnection } from '../utils/database.js';
import { parseTelemetryPacket, validateTelemetry } from '../protocol/parser.js';
import { createClient } from 'redis';

const redisClient = createClient({
  socket: {
    host: config.redis.host,
    port: config.redis.port,
  },
});

let mqttClient: mqtt.MqttClient;
let stats = {
  messagesReceived: 0,
  messagesProcessed: 0,
  messagesFailed: 0,
  startTime: Date.now(),
};

async function saveTelemetry(packet: ReturnType<typeof parseTelemetryPacket>) {
  if (!packet) return;

  const timestamp = new Date(packet.timestamp * 1000).toISOString();

const insertQuery = `
    INSERT INTO telemetry (
        time, date, vehicle_id, speed_kmh, battery_soc,
        latitude, longitude, heading, flags,
        ignition_on, charging, gps_valid, low_battery, speeding, emergency
    ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
    )
`;

const date = timestamp.split('T')[0]; // Extract YYYY-MM-DD from ISO string

const values = [
    timestamp,
    date,
    packet.vehicleId,
    packet.speedKmh,
    packet.batterySoc,
    packet.latitude,
    packet.longitude,
    packet.heading,
    packet.flags,
    packet.ignitionOn,
    packet.charging,
    packet.gpsValid,
    packet.lowBattery,
    packet.speeding,
    packet.emergency,
];

  const values = [
    timestamp,
    packet.vehicleId,
    packet.speedKmh,
    packet.batterySoc,
    packet.latitude,
    packet.longitude,
    packet.heading,
    packet.flags,
    packet.ignitionOn,
    packet.charging,
    packet.gpsValid,
    packet.lowBattery,
    packet.speeding,
    packet.emergency,
  ];

  await query(insertQuery, values);

  // Publish to Redis for real-time updates
  await redisClient.publish(
    `telemetry:${packet.vehicleId}`,
    JSON.stringify({
      vehicleId: packet.vehicleId,
      timestamp: packet.timestamp,
      speedKmh: packet.speedKmh,
      batterySoc: packet.batterySoc,
      position: {
        lat: packet.latitude,
        lon: packet.longitude,
      },
      heading: packet.heading,
      flags: {
        ignitionOn: packet.ignitionOn,
        charging: packet.charging,
        gpsValid: packet.gpsValid,
        lowBattery: packet.lowBattery,
        speeding: packet.speeding,
        emergency: packet.emergency,
      },
    })
  );

  // Create alerts if needed
  if (packet.lowBattery || packet.speeding || packet.emergency) {
    await createAlert(packet);
  }
}

async function createAlert(packet: ReturnType<typeof parseTelemetryPacket>) {
  if (!packet) return;

  let alertType = '';
  let severity = 'medium';
  let message = '';

  if (packet.emergency) {
    alertType = 'emergency';
    severity = 'critical';
    message = 'Emergency SOS activated';
  } else if (packet.lowBattery) {
    alertType = 'low_battery';
    severity = 'high';
    message = `Battery level low: ${packet.batterySoc}%`;
  } else if (packet.speeding) {
    alertType = 'speeding';
    severity = 'medium';
    message = `Speed limit exceeded: ${packet.speedKmh.toFixed(1)} km/h`;
  }

  if (alertType) {
    const insertAlert = `
      INSERT INTO alerts (vehicle_id, alert_type, severity, message, latitude, longitude)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;
    await query(insertAlert, [
      packet.vehicleId,
      alertType,
      severity,
      message,
      packet.latitude,
      packet.longitude,
    ]);

    logger.warn('Alert created', { vehicleId: packet.vehicleId, alertType, severity });
  }
}

function handleTelemetryMessage(topic: string, payload: Buffer) {
  stats.messagesReceived++;

  try {
    // Parse vehicle ID from topic: fleet/telemetry/{vehicle_id}
    const vehicleId = parseInt(topic.split('/')[2]);

    // Parse binary packet
    const packet = parseTelemetryPacket(payload);

    if (!packet) {
      logger.error('Invalid packet format or CRC mismatch', { vehicleId });
      stats.messagesFailed++;
      return;
    }

    // Validate data ranges
    if (!validateTelemetry(packet)) {
      logger.error('Invalid telemetry data ranges', { vehicleId, packet });
      stats.messagesFailed++;
      return;
    }

    // Save to database
    saveTelemetry(packet)
      .then(() => {
        stats.messagesProcessed++;
        logger.debug('Telemetry saved', {
          vehicleId: packet.vehicleId,
          speed: packet.speedKmh,
          battery: packet.batterySoc,
        });
      })
      .catch((error) => {
        logger.error('Failed to save telemetry', {
          vehicleId: packet.vehicleId,
          error: error.message,
        });
        stats.messagesFailed++;
      });
  } catch (error) {
    logger.error('Error processing message', { error: (error as Error).message });
    stats.messagesFailed++;
  }
}

function handleHeartbeat(topic: string, payload: Buffer) {
  const vehicleId = parseInt(topic.split('/')[2]);
  logger.debug('Heartbeat received', { vehicleId });

  // Update vehicle status in Redis
  redisClient.set(`vehicle:${vehicleId}:heartbeat`, Date.now().toString(), {
    EX: 120, // Expire after 2 minutes
  });
}

async function startIngestion() {
  // Test database connection
  const dbConnected = await testConnection();
  if (!dbConnected) {
    logger.error('Cannot start ingestion service: database not available');
    process.exit(1);
  }

  // Connect to Redis
  await redisClient.connect();
  logger.info('Redis connected');

  // Connect to MQTT broker
  mqttClient = mqtt.connect(config.mqtt.brokerUrl, {
    clientId: config.mqtt.clientId,
    clean: true,
    reconnectPeriod: 5000,
  });

  mqttClient.on('connect', () => {
    logger.info('MQTT broker connected', { broker: config.mqtt.brokerUrl });

    // Subscribe to topics
    mqttClient.subscribe(config.mqtt.topics.telemetry, (err) => {
      if (err) {
        logger.error('Failed to subscribe to telemetry topic', { error: err.message });
      } else {
        logger.info('Subscribed to telemetry topic', { topic: config.mqtt.topics.telemetry });
      }
    });

    mqttClient.subscribe(config.mqtt.topics.heartbeat, (err) => {
      if (err) {
        logger.error('Failed to subscribe to heartbeat topic', { error: err.message });
      } else {
        logger.info('Subscribed to heartbeat topic', { topic: config.mqtt.topics.heartbeat });
      }
    });
  });

  mqttClient.on('message', (topic, payload) => {
    if (topic.startsWith('fleet/telemetry/')) {
      handleTelemetryMessage(topic, payload);
    } else if (topic.startsWith('fleet/heartbeat/')) {
      handleHeartbeat(topic, payload);
    }
  });

  mqttClient.on('error', (error) => {
    logger.error('MQTT error', { error: error.message });
  });

  mqttClient.on('disconnect', () => {
    logger.warn('MQTT broker disconnected');
  });

  // Log stats periodically
  setInterval(() => {
    const uptime = Math.floor((Date.now() - stats.startTime) / 1000);
    const rate = stats.messagesProcessed / uptime;
    logger.info('Ingestion stats', {
      uptime: `${uptime}s`,
      received: stats.messagesReceived,
      processed: stats.messagesProcessed,
      failed: stats.messagesFailed,
      rate: `${rate.toFixed(2)} msg/s`,
    });
  }, 30000);
}

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Shutting down ingestion service');
  if (mqttClient) {
    mqttClient.end();
  }
  await redisClient.quit();
  process.exit(0);
});

// Start the service
startIngestion().catch((error) => {
  logger.error('Fatal error starting ingestion service', { error: error.message });
  process.exit(1);
});
