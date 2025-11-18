/**
 * Binary Telemetry Protocol Parser
 * Parses 24-byte telemetry packets from embedded devices
 */

export interface TelemetryPacket {
  vehicleId: number;
  timestamp: number;
  speedKmh: number;
  batterySoc: number;
  latitude: number;
  longitude: number;
  heading: number;
  flags: number;
  ignitionOn: boolean;
  charging: boolean;
  gpsValid: boolean;
  lowBattery: boolean;
  speeding: boolean;
  emergency: boolean;
  crc16: number;
}

// Status flag bit positions
const FLAGS = {
  IGNITION_ON: 1 << 0,
  CHARGING: 1 << 1,
  GPS_VALID: 1 << 2,
  LOW_BATTERY: 1 << 3,
  SPEEDING: 1 << 4,
  EMERGENCY: 1 << 7,
};

/**
 * CRC-16-CCITT calculation
 */
function crc16Ccitt(data: Buffer, length: number): number {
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

/**
 * Parse binary telemetry packet
 */
export function parseTelemetryPacket(buffer: Buffer): TelemetryPacket | null {
  // Validate packet size
  if (buffer.length < 24) {
    return null;
  }

  // Extract fields (little-endian)
  const vehicleId = buffer.readUInt32LE(0);
  const timestamp = buffer.readUInt32LE(4);
  const speedKmhX10 = buffer.readUInt16LE(8);
  const batterySoc = buffer.readUInt8(10);
  const latitudeE7 = buffer.readInt32LE(11);
  const longitudeE7 = buffer.readInt32LE(15);
  const headingX10 = buffer.readUInt16LE(19);
  const flags = buffer.readUInt8(21);
  const receivedCrc = buffer.readUInt16LE(22);

  // Verify CRC
  const calculatedCrc = crc16Ccitt(buffer, 22);
  if (calculatedCrc !== receivedCrc) {
    return null;
  }

  // Convert to standard units
  const speedKmh = speedKmhX10 / 10.0;
  const latitude = latitudeE7 / 10000000.0;
  const longitude = longitudeE7 / 10000000.0;
  const heading = headingX10 / 10.0;

  // Parse flags
  const ignitionOn = (flags & FLAGS.IGNITION_ON) !== 0;
  const charging = (flags & FLAGS.CHARGING) !== 0;
  const gpsValid = (flags & FLAGS.GPS_VALID) !== 0;
  const lowBattery = (flags & FLAGS.LOW_BATTERY) !== 0;
  const speeding = (flags & FLAGS.SPEEDING) !== 0;
  const emergency = (flags & FLAGS.EMERGENCY) !== 0;

  return {
    vehicleId,
    timestamp,
    speedKmh,
    batterySoc,
    latitude,
    longitude,
    heading,
    flags,
    ignitionOn,
    charging,
    gpsValid,
    lowBattery,
    speeding,
    emergency,
    crc16: receivedCrc,
  };
}

/**
 * Validate telemetry data ranges
 */
export function validateTelemetry(packet: TelemetryPacket): boolean {
  // Speed validation (0-300 km/h)
  if (packet.speedKmh < 0 || packet.speedKmh > 300) return false;

  // Battery SOC validation (0-100%)
  if (packet.batterySoc < 0 || packet.batterySoc > 100) return false;

  // GPS coordinate validation
  if (packet.latitude < -90 || packet.latitude > 90) return false;
  if (packet.longitude < -180 || packet.longitude > 180) return false;

  // Heading validation (0-360°)
  if (packet.heading < 0 || packet.heading > 360) return false;

  // Timestamp validation (not too far in future)
  const now = Math.floor(Date.now() / 1000);
  if (packet.timestamp > now + 300) return false; // Max 5 min future

  return true;
}
