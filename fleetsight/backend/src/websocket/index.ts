/**
 * WebSocket Server
 * Provides real-time telemetry updates to connected clients
 */

import { WebSocketServer, WebSocket } from 'ws';
import { createClient } from 'redis';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

const redisClient = createClient({
  socket: {
    host: config.redis.host,
    port: config.redis.port,
  },
});

const redisSub = createClient({
  socket: {
    host: config.redis.host,
    port: config.redis.port,
  },
});

interface Client {
  ws: WebSocket;
  subscribedVehicles: Set<number>;
}

const clients: Set<Client> = new Set();

async function startWebSocketServer() {
  await redisClient.connect();
  await redisSub.connect();

  logger.info('Redis clients connected');

  const wss = new WebSocketServer({
    host: config.websocket.host,
    port: config.websocket.port,
  });

  // Subscribe to all telemetry updates
  await redisSub.pSubscribe('telemetry:*', (message, channel) => {
    const vehicleId = parseInt(channel.split(':')[1]);
    const telemetryData = JSON.parse(message);

    // Broadcast to subscribed clients
    clients.forEach((client) => {
      if (
        client.ws.readyState === WebSocket.OPEN &&
        (client.subscribedVehicles.size === 0 || client.subscribedVehicles.has(vehicleId))
      ) {
        client.ws.send(
          JSON.stringify({
            type: 'telemetry',
            data: telemetryData,
          })
        );
      }
    });
  });

  wss.on('connection', (ws) => {
    const client: Client = {
      ws,
      subscribedVehicles: new Set(),
    };

    clients.add(client);
    logger.info('WebSocket client connected', { totalClients: clients.size });

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());

        if (message.type === 'subscribe') {
          // Subscribe to specific vehicles
          if (Array.isArray(message.vehicles)) {
            message.vehicles.forEach((vehicleId: number) => {
              client.subscribedVehicles.add(vehicleId);
            });
            logger.debug('Client subscribed to vehicles', {
              vehicles: Array.from(client.subscribedVehicles),
            });
          }
        } else if (message.type === 'unsubscribe') {
          // Unsubscribe from specific vehicles
          if (Array.isArray(message.vehicles)) {
            message.vehicles.forEach((vehicleId: number) => {
              client.subscribedVehicles.delete(vehicleId);
            });
            logger.debug('Client unsubscribed from vehicles', {
              vehicles: Array.from(client.subscribedVehicles),
            });
          }
        } else if (message.type === 'subscribe_all') {
          // Subscribe to all vehicles (clear specific subscriptions)
          client.subscribedVehicles.clear();
          logger.debug('Client subscribed to all vehicles');
        }
      } catch (error) {
        logger.error('Error parsing WebSocket message', {
          error: (error as Error).message,
        });
      }
    });

    ws.on('close', () => {
      clients.delete(client);
      logger.info('WebSocket client disconnected', { totalClients: clients.size });
    });

    ws.on('error', (error) => {
      logger.error('WebSocket error', { error: error.message });
    });

    // Send welcome message
    ws.send(
      JSON.stringify({
        type: 'connected',
        message: 'Connected to FleetSight real-time telemetry',
        timestamp: new Date().toISOString(),
      })
    );
  });

  logger.info('WebSocket server started', {
    host: config.websocket.host,
    port: config.websocket.port,
    url: `ws://${config.websocket.host}:${config.websocket.port}`,
  });

  // Heartbeat to keep connections alive
  setInterval(() => {
    clients.forEach((client) => {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      }
    });
  }, 30000);
}

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Shutting down WebSocket server');
  await redisClient.quit();
  await redisSub.quit();
  process.exit(0);
});

startWebSocketServer().catch((error) => {
  logger.error('Fatal error starting WebSocket server', { error: error.message });
  process.exit(1);
});
