-- FleetSight Database Initialization Script

-- Enable TimescaleDB extension
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- Vehicles table
CREATE TABLE IF NOT EXISTS vehicles (
    vehicle_id BIGINT PRIMARY KEY,
    name VARCHAR(255),
    model VARCHAR(255),
    year INTEGER,
    vin VARCHAR(17),
    license_plate VARCHAR(20),
    status VARCHAR(50) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Telemetry table (time-series data)
CREATE TABLE IF NOT EXISTS telemetry (
    time TIMESTAMPTZ NOT NULL,
    vehicle_id BIGINT NOT NULL,
    speed_kmh NUMERIC(5,1),
    battery_soc SMALLINT,
    latitude NUMERIC(10,7),
    longitude NUMERIC(10,7),
    heading NUMERIC(5,1),
    flags SMALLINT,
    ignition_on BOOLEAN,
    charging BOOLEAN,
    gps_valid BOOLEAN,
    low_battery BOOLEAN,
    speeding BOOLEAN,
    emergency BOOLEAN
);

-- Convert telemetry to hypertable
SELECT create_hypertable('telemetry', 'time', if_not_exists => TRUE);

-- Create indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_telemetry_vehicle_time ON telemetry (vehicle_id, time DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_flags ON telemetry (flags) WHERE flags > 0;

-- Alerts table
CREATE TABLE IF NOT EXISTS alerts (
    alert_id SERIAL PRIMARY KEY,
    vehicle_id BIGINT NOT NULL,
    alert_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) DEFAULT 'medium',
    message TEXT,
    latitude NUMERIC(10,7),
    longitude NUMERIC(10,7),
    acknowledged BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    acknowledged_at TIMESTAMPTZ,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(vehicle_id)
);

CREATE INDEX IF NOT EXISTS idx_alerts_vehicle ON alerts (vehicle_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_unack ON alerts (acknowledged, created_at DESC) WHERE NOT acknowledged;

-- Events table (heartbeats, status changes)
CREATE TABLE IF NOT EXISTS events (
    event_id SERIAL PRIMARY KEY,
    vehicle_id BIGINT NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    event_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_vehicle ON events (vehicle_id, created_at DESC);

-- Create continuous aggregates for performance
CREATE MATERIALIZED VIEW IF NOT EXISTS telemetry_hourly
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', time) AS bucket,
    vehicle_id,
    AVG(speed_kmh) AS avg_speed,
    MAX(speed_kmh) AS max_speed,
    AVG(battery_soc) AS avg_battery,
    MIN(battery_soc) AS min_battery,
    COUNT(*) AS reading_count
FROM telemetry
GROUP BY bucket, vehicle_id
WITH NO DATA;

-- Refresh policy for continuous aggregate
SELECT add_continuous_aggregate_policy('telemetry_hourly',
    start_offset => INTERVAL '3 hours',
    end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '1 hour',
    if_not_exists => TRUE
);

-- Retention policy (keep raw data for 90 days)
SELECT add_retention_policy('telemetry', INTERVAL '90 days', if_not_exists => TRUE);

-- Compression policy (compress data older than 7 days)
ALTER TABLE telemetry SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'vehicle_id'
);

SELECT add_compression_policy('telemetry', INTERVAL '7 days', if_not_exists => TRUE);

-- Insert sample vehicles
INSERT INTO vehicles (vehicle_id, name, model, year, vin, license_plate) VALUES
    (1001, 'Fleet Vehicle 001', 'Tesla Model 3', 2023, '5YJ3E1EA0LF000001', 'FLT-001'),
    (1002, 'Fleet Vehicle 002', 'Tesla Model Y', 2023, '5YJ3E1EB0LF000002', 'FLT-002'),
    (1003, 'Fleet Vehicle 003', 'Rivian R1T', 2024, '7JRBR0E01MG000003', 'FLT-003'),
    (1004, 'Fleet Vehicle 004', 'Ford F-150 Lightning', 2023, '1FTFW1E80NF000004', 'FLT-004'),
    (1005, 'Fleet Vehicle 005', 'Chevrolet Bolt EV', 2023, '1G1FZ6S00L4000005', 'FLT-005')
ON CONFLICT (vehicle_id) DO NOTHING;

-- Function to update vehicle timestamp
CREATE OR REPLACE FUNCTION update_vehicle_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_vehicles_timestamp
    BEFORE UPDATE ON vehicles
    FOR EACH ROW
    EXECUTE FUNCTION update_vehicle_timestamp();

-- Grant permissions
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO fleetsight;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO fleetsight;
