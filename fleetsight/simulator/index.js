/**
 * Vehicle Telemetry Simulator
 * Simulates embedded devices sending telemetry data via MQTT
 */

const mqtt = require('mqtt');

// Configuration
const MQTT_BROKER = process.env.MQTT_BROKER || 'mqtt://localhost:1883';
const NUM_VEHICLES = parseInt(process.env.NUM_VEHICLES || '5');
const INTERVAL_MS = parseInt(process.env.INTERVAL_MS || '2000');

// San Francisco Bay Area bounds for realistic GPS simulation
const GPS_BOUNDS = {
  minLat: 37.7,
  maxLat: 37.85,
  minLon: -122.5,
  maxLon: -122.35,
};

class VehicleSimulator {
  constructor(vehicleId) {
    this.vehicleId = vehicleId;
    this.speed = 0;
    this.battery = 80 + Math.random() * 20; // 80-100%
    this.latitude = GPS_BOUNDS.minLat + Math.random() * (GPS_BOUNDS.maxLat - GPS_BOUNDS.minLat);
    this.longitude = GPS_BOUNDS.minLon + Math.random() * (GPS_BOUNDS.maxLon - GPS_BOUNDS.minLon);
    this.heading = Math.random() * 360;
    this.ignitionOn = Math.random() > 0.3; // 70% chance vehicle is on
    this.charging = false;
  }

  simulate() {
    // Simulate movement and battery
    if (this.ignitionOn) {
      // Moving vehicle
      const targetSpeed = 30 + Math.random() * 60; // 30-90 km/h
      this.speed += (targetSpeed - this.speed) * 0.1;

      // Update position based on speed and heading
      const distanceKm = (this.speed / 3600) * (INTERVAL_MS / 1000);
      const latChange = (distanceKm / 111) * Math.cos((this.heading * Math.PI) / 180);
      const lonChange = (distanceKm / (111 * Math.cos((this.latitude * Math.PI) / 180))) * Math.sin((this.heading * Math.PI) / 180);

      this.latitude += latChange + (Math.random() - 0.5) * 0.0001;
      this.longitude += lonChange + (Math.random() - 0.5) * 0.0001;

      // Keep within bounds
      this.latitude = Math.max(GPS_BOUNDS.minLat, Math.min(GPS_BOUNDS.maxLat, this.latitude));
      this.longitude = Math.max(GPS_BOUNDS.minLon, Math.min(GPS_BOUNDS.maxLon, this.longitude));

      // Gradually change heading
      this.heading += (Math.random() - 0.5) * 10;
      this.heading = (this.heading + 360) % 360;

      // Drain battery
      this.battery -= 0.01;

      // Randomly turn off
      if (Math.random() > 0.995) {
        this.ignitionOn = false;
        this.speed = 0;
      }
    } else {
      // Stationary vehicle
      this.speed = 0;

      // Maybe start charging
      if (this.battery < 50 && Math.random() > 0.9) {
        this.charging = true;
      }

      // Charge battery
      if (this.charging) {
        this.battery += 0.1;
        if (this.battery >= 100) {
          this.battery = 100;
          this.charging = false;
        }
      }

      // Randomly turn on
      if (Math.random() > 0.98) {
        this.ignitionOn = true;
        this.charging = false;
      }
    }

    // Ensure battery doesn't go negative
    if (this.battery < 0) this.battery = 0;
  }

  createTelemetryPacket() {
    const buffer = Buffer.alloc(24);

    // Populate packet
    buffer.writeUInt32LE(this.vehicleId, 0);
    buffer.writeUInt32LE(Math.floor(Date.now() / 1000), 4);
    buffer.writeUInt16LE(Math.round(this.speed * 10), 8);
    buffer.writeUInt8(Math.round(this.battery), 10);
    buffer.writeInt32LE(Math.round(this.latitude * 10000000), 11);
    buffer.writeInt32LE(Math.round(this.longitude * 10000000), 15);
    buffer.writeUInt16LE(Math.round(this.heading * 10), 19);

    // Flags
    let flags = 0;
    if (this.ignitionOn) flags |= 1 << 0;
    if (this.charging) flags |= 1 << 1;
    flags |= 1 << 2; // GPS valid
    if (this.battery < 20) flags |= 1 << 3; // Low battery
    if (this.speed > 100) flags |= 1 << 4; // Speeding

    buffer.writeUInt8(flags, 21);

    // Calculate CRC-16-CCITT
    const crc = this.calculateCRC16(buffer, 22);
    buffer.writeUInt16LE(crc, 22);

    return buffer;
  }

  calculateCRC16(data, length) {
    let crc = 0xffff;

    for (let i = 0; i < length; i++) {
      crc ^= data[i] << 8;
      for (let j = 0; j < 8; j++) {
        if (crc & 0x8000) {
          crc = (crc << 1) ^ 0x1021;
        } else {
          crc <<= 1;
        }
      }
    }

    return crc & 0xffff;
  }

  getStatus() {
    return {
      vehicleId: this.vehicleId,
      speed: this.speed.toFixed(1),
      battery: this.battery.toFixed(1),
      position: `${this.latitude.toFixed(6)}, ${this.longitude.toFixed(6)}`,
      ignition: this.ignitionOn ? 'ON' : 'OFF',
      charging: this.charging ? 'YES' : 'NO',
    };
  }
}

// Main simulation
console.log('🚗 FleetSight Vehicle Simulator');
console.log(`Connecting to MQTT broker: ${MQTT_BROKER}`);
console.log(`Simulating ${NUM_VEHICLES} vehicles`);
console.log(`Update interval: ${INTERVAL_MS}ms\n`);

const mqttClient = mqtt.connect(MQTT_BROKER, {
  clientId: 'fleetsight-simulator',
});

const vehicles = [];
for (let i = 0; i < NUM_VEHICLES; i++) {
  vehicles.push(new VehicleSimulator(1001 + i));
}

mqttClient.on('connect', () => {
  console.log('✅ Connected to MQTT broker\n');

  // Send telemetry periodically
  setInterval(() => {
    vehicles.forEach((vehicle) => {
      vehicle.simulate();

      const packet = vehicle.createTelemetryPacket();
      const topic = `fleet/telemetry/${vehicle.vehicleId}`;

      mqttClient.publish(topic, packet, { qos: 1 }, (err) => {
        if (err) {
          console.error(`❌ Failed to publish for vehicle ${vehicle.vehicleId}:`, err.message);
        }
      });
    });

    // Log status every 10 seconds
    if (Date.now() % 10000 < INTERVAL_MS) {
      console.log('\n📊 Vehicle Status:');
      vehicles.forEach((v) => {
        const status = v.getStatus();
        console.log(`  Vehicle ${status.vehicleId}: ${status.speed} km/h | Battery: ${status.battery}% | ${status.position} | Ignition: ${status.ignition}`);
      });
    }
  }, INTERVAL_MS);

  // Send heartbeats every 60 seconds
  setInterval(() => {
    vehicles.forEach((vehicle) => {
      const topic = `fleet/heartbeat/${vehicle.vehicleId}`;
      const payload = JSON.stringify({
        vehicleId: vehicle.vehicleId,
        timestamp: Math.floor(Date.now() / 1000),
      });
      mqttClient.publish(topic, payload, { qos: 1 });
    });
  }, 60000);
});

mqttClient.on('error', (error) => {
  console.error('❌ MQTT error:', error.message);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n\nShutting down simulator...');
  mqttClient.end();
  process.exit(0);
});
