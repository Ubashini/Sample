/**
 * REST API Server
 * Provides HTTP endpoints for querying vehicle data
 */

import express from 'express';
import cors from 'cors';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { query, testConnection } from '../utils/database.js';

const app = express();

app.use(cors());
app.use(express.json());

// Health check
app.get('/health', async (req, res) => {
  const dbHealthy = await testConnection();
  res.json({
    status: dbHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    service: 'fleetsight-api',
  });
});

// Get all vehicles
app.get('/api/vehicles', async (req, res) => {
  try {
    const result = await query(`
      SELECT 
        v.*,
        t.time as last_seen,
        t.speed_kmh,
        t.battery_soc,
        t.latitude,
        t.longitude,
        t.ignition_on,
        t.charging
      FROM vehicles v
      LEFT JOIN LATERAL (
        SELECT * FROM telemetry
        WHERE vehicle_id = v.vehicle_id
        ORDER BY time DESC
        LIMIT 1
      ) t ON true
      ORDER BY v.vehicle_id
    `);

    res.json({
      vehicles: result.rows,
      count: result.rows.length,
    });
  } catch (error) {
    logger.error('Error fetching vehicles', { error: (error as Error).message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single vehicle details
app.get('/api/vehicles/:id', async (req, res) => {
  try {
    const vehicleId = parseInt(req.params.id);

    const vehicleResult = await query(
      `SELECT * FROM vehicles WHERE vehicle_id = $1`,
      [vehicleId]
    );

    if (vehicleResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    const latestTelemetry = await query(
      `SELECT * FROM telemetry WHERE vehicle_id = $1 ORDER BY time DESC LIMIT 1`,
      [vehicleId]
    );

    res.json({
      vehicle: vehicleResult.rows[0],
      latest: latestTelemetry.rows[0] || null,
    });
  } catch (error) {
    logger.error('Error fetching vehicle', { error: (error as Error).message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get vehicle telemetry history
app.get('/api/vehicles/:id/telemetry', async (req, res) => {
  try {
    const vehicleId = parseInt(req.params.id);
    const limit = parseInt(req.query.limit as string) || 100;
    const from = req.query.from as string;
    const to = req.query.to as string;

    let queryText = `
      SELECT * FROM telemetry
      WHERE vehicle_id = $1
    `;
    const params: any[] = [vehicleId];

    if (from) {
      params.push(from);
      queryText += ` AND time >= $${params.length}`;
    }

    if (to) {
      params.push(to);
      queryText += ` AND time <= $${params.length}`;
    }

    queryText += ` ORDER BY time DESC LIMIT $${params.length + 1}`;
    params.push(limit);

    const result = await query(queryText, params);

    res.json({
      vehicleId,
      telemetry: result.rows,
      count: result.rows.length,
    });
  } catch (error) {
    logger.error('Error fetching telemetry', { error: (error as Error).message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get vehicle route for a specific date
app.get('/api/vehicles/:id/route', async (req, res) => {
  try {
    const vehicleId = parseInt(req.params.id);
    const date = req.query.date as string || new Date().toISOString().split('T')[0];

    const result = await query(
      `
      SELECT time, latitude, longitude, speed_kmh, heading
      FROM telemetry
      WHERE vehicle_id = $1
        AND time >= $2::date
        AND time < ($2::date + INTERVAL '1 day')
        AND gps_valid = true
      ORDER BY time ASC
    `,
      [vehicleId, date]
    );

    res.json({
      vehicleId,
      date,
      route: result.rows,
      points: result.rows.length,
    });
  } catch (error) {
    logger.error('Error fetching route', { error: (error as Error).message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get fleet statistics
app.get('/api/fleet/stats', async (req, res) => {
  try {
    const statsResult = await query(`
      SELECT 
        COUNT(DISTINCT v.vehicle_id) as total_vehicles,
        COUNT(DISTINCT CASE WHEN t.ignition_on = true THEN v.vehicle_id END) as active_vehicles,
        COUNT(DISTINCT CASE WHEN t.battery_soc < 20 THEN v.vehicle_id END) as low_battery_vehicles,
        COUNT(DISTINCT CASE WHEN t.charging = true THEN v.vehicle_id END) as charging_vehicles,
        AVG(t.battery_soc) as avg_battery_soc,
        AVG(t.speed_kmh) as avg_speed
      FROM vehicles v
      LEFT JOIN LATERAL (
        SELECT * FROM telemetry
        WHERE vehicle_id = v.vehicle_id
        ORDER BY time DESC
        LIMIT 1
      ) t ON true
    `);

    res.json(statsResult.rows[0]);
  } catch (error) {
    logger.error('Error fetching fleet stats', { error: (error as Error).message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get active alerts
app.get('/api/alerts', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const acknowledged = req.query.acknowledged === 'true';

    const result = await query(
      `
      SELECT a.*, v.name as vehicle_name
      FROM alerts a
      JOIN vehicles v ON a.vehicle_id = v.vehicle_id
      WHERE acknowledged = $1
      ORDER BY created_at DESC
      LIMIT $2
    `,
      [acknowledged, limit]
    );

    res.json({
      alerts: result.rows,
      count: result.rows.length,
    });
  } catch (error) {
    logger.error('Error fetching alerts', { error: (error as Error).message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Acknowledge alert
app.post('/api/alerts/:id/acknowledge', async (req, res) => {
  try {
    const alertId = parseInt(req.params.id);

    await query(
      `UPDATE alerts SET acknowledged = true, acknowledged_at = NOW() WHERE alert_id = $1`,
      [alertId]
    );

    res.json({ success: true });
  } catch (error) {
    logger.error('Error acknowledging alert', { error: (error as Error).message });
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Start server
async function startServer() {
  const dbConnected = await testConnection();
  if (!dbConnected) {
    logger.error('Cannot start API server: database not available');
    process.exit(1);
  }

  app.listen(config.api.port, config.api.host, () => {
    logger.info('API server started', {
      host: config.api.host,
      port: config.api.port,
      url: `http://${config.api.host}:${config.api.port}`,
    });
  });
}

startServer().catch((error) => {
  logger.error('Fatal error starting API server', { error: error.message });
  process.exit(1);
});
