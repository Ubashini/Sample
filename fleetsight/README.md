# FleetSight

Real-time vehicle telemetry visualization system for fleet operators.

## 🚀 Quick Start

### 1. Start Infrastructure (Docker)

```powershell
cd c:\Git\Training\fleetsight
docker-compose up -d
```

This starts:
- PostgreSQL + TimescaleDB (port 5432)
- MQTT Broker (ports 1883, 9001)
- Redis (port 6379)

### 2. Install Dependencies

```powershell
# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ..\frontend
npm install

# Install simulator dependencies
cd ..\simulator
npm install
```

### 3. Configure Environment

```powershell
cd c:\Git\Training\fleetsight\backend
Copy-Item .env.example .env
```

Edit `.env` if needed (defaults should work for local development).

### 4. Initialize Database

```powershell
# Database is automatically initialized via init.sql in docker-entrypoint-initdb.d
# To manually run migrations:
cd c:\Git\Training\fleetsight\backend
npm run migrate
```

### 5. Start All Services

Open **3 separate PowerShell terminals**:

**Terminal 1 - Backend Services:**
```powershell
cd c:\Git\Training\fleetsight\backend
npm run dev
```

This starts:
- MQTT Ingestion Service (processes telemetry)
- REST API Server (port 3001)
- WebSocket Server (port 3002)

**Terminal 2 - Frontend:**
```powershell
cd c:\Git\Training\fleetsight\frontend
npm run dev
```

Dashboard will be available at: http://localhost:3000

**Terminal 3 - Vehicle Simulator:**
```powershell
cd c:\Git\Training\fleetsight\simulator
npm start
```

This simulates 5 vehicles sending telemetry data.

## 📊 Access the Dashboard

Open your browser to: **http://localhost:3000**

You should see:
- Real-time map with 5 simulated vehicles
- Live telemetry updates every 2 seconds
- Fleet statistics dashboard
- Vehicle list with battery and speed indicators

## 🔧 Embedded Device Integration

### Binary Protocol Specification

Your embedded device should send **24-byte packets** to:
- **MQTT Broker**: `mqtt://your-server:1883`
- **Topic**: `fleet/telemetry/{vehicle_id}`
- **QoS**: 1 (at least once delivery)

**Packet Structure (Little-Endian):**

```c
typedef struct __attribute__((packed)) {
    uint32_t vehicle_id;      // Offset 0: Your unique ID
    uint32_t timestamp;       // Offset 4: Unix epoch (UTC)
    uint16_t speed_kmh_x10;   // Offset 8: Speed * 10
    uint8_t  battery_soc;     // Offset 10: Battery 0-100%
    int32_t  latitude_e7;     // Offset 11: Latitude * 10000000
    int32_t  longitude_e7;    // Offset 15: Longitude * 10000000
    uint16_t heading_deg_x10; // Offset 19: Heading * 10
    uint8_t  flags;           // Offset 21: Status flags
    uint16_t crc16;           // Offset 22: CRC-16-CCITT
} telemetry_packet_t;
```

**Status Flags (byte 21):**
- Bit 0: Ignition ON
- Bit 1: Charging active
- Bit 2: GPS fix valid
- Bit 3: Low battery (<20%)
- Bit 4: Speeding
- Bit 7: Emergency/SOS

### Example C Code

```c
#include <stdint.h>

uint16_t crc16_ccitt(uint8_t *data, size_t len) {
    uint16_t crc = 0xFFFF;
    for (size_t i = 0; i < len; i++) {
        crc ^= (uint16_t)data[i] << 8;
        for (int j = 0; j < 8; j++) {
            if (crc & 0x8000)
                crc = (crc << 1) ^ 0x1021;
            else
                crc <<= 1;
        }
    }
    return crc;
}

void send_telemetry(uint32_t vehicle_id, float speed, uint8_t battery,
                    double lat, double lon, float heading, uint8_t flags) {
    telemetry_packet_t pkt;
    
    pkt.vehicle_id = vehicle_id;
    pkt.timestamp = get_current_time();
    pkt.speed_kmh_x10 = (uint16_t)(speed * 10);
    pkt.battery_soc = battery;
    pkt.latitude_e7 = (int32_t)(lat * 10000000);
    pkt.longitude_e7 = (int32_t)(lon * 10000000);
    pkt.heading_deg_x10 = (uint16_t)(heading * 10);
    pkt.flags = flags;
    
    // Calculate CRC on first 22 bytes
    pkt.crc16 = crc16_ccitt((uint8_t*)&pkt, 22);
    
    // Publish via MQTT
    mqtt_publish("fleet/telemetry/1001", (uint8_t*)&pkt, sizeof(pkt), 1);
}
```

## 📡 API Endpoints

### REST API (Port 3001)

```
GET  /api/vehicles                   - List all vehicles
GET  /api/vehicles/:id               - Get vehicle details
GET  /api/vehicles/:id/telemetry     - Get telemetry history
GET  /api/vehicles/:id/route         - Get daily route
GET  /api/fleet/stats                - Fleet statistics
GET  /api/alerts                     - Active alerts
POST /api/alerts/:id/acknowledge     - Acknowledge alert
```

### WebSocket (Port 3002)

Connect to: `ws://localhost:3002`

**Subscribe to vehicles:**
```json
{"type": "subscribe", "vehicles": [1001, 1002]}
```

**Subscribe to all:**
```json
{"type": "subscribe_all"}
```

**Receive telemetry:**
```json
{
  "type": "telemetry",
  "data": {
    "vehicleId": 1001,
    "speedKmh": 65.5,
    "batterySoc": 78,
    "position": {"lat": 37.7749, "lon": -122.4194}
  }
}
```

## 🗄️ Database Schema

### Tables

- **vehicles**: Vehicle registry
- **telemetry**: Time-series telemetry data (TimescaleDB hypertable)
- **alerts**: Active alerts and notifications
- **events**: Heartbeats and status changes

### Key Features

- **Automatic compression**: Data older than 7 days
- **Retention policy**: 90 days of raw data
- **Continuous aggregates**: Hourly statistics pre-computed
- **Indexes**: Optimized for time-range and vehicle queries

## 🔒 Security Notes

**Development (Current):**
- No authentication required
- Unencrypted MQTT (port 1883)

**Production Recommendations:**
- Enable TLS for MQTT (port 8883)
- Client certificate authentication
- API key authentication for REST API
- Rate limiting
- Firewall rules

## 📈 Performance Targets

| Metric | Target | Notes |
|--------|--------|-------|
| End-to-end latency | <3s | Vehicle to dashboard |
| Ingestion throughput | 10,000 msg/s | Per backend instance |
| Concurrent vehicles | 10,000 | Phase 1 capacity |
| Dashboard update | 2-5s | Real-time updates |

## 🐛 Troubleshooting

**MQTT connection fails:**
```powershell
# Check if Mosquitto is running
docker ps
# Check logs
docker logs fleetsight-mqtt
```

**Database connection fails:**
```powershell
# Check PostgreSQL status
docker ps
# Test connection
docker exec -it fleetsight-db psql -U fleetsight -d fleetsight
```

**Frontend not updating:**
- Check WebSocket connection in browser DevTools (Network tab)
- Verify backend WebSocket server is running
- Check Redis connection

**No telemetry data:**
- Ensure simulator is running
- Check MQTT broker logs
- Verify ingestion service is processing messages

## 📝 Development Commands

```powershell
# Backend
npm run dev              # Start all backend services
npm run dev:ingestion    # Start ingestion only
npm run dev:api          # Start API only
npm run dev:websocket    # Start WebSocket only
npm run build            # Build TypeScript
npm run typecheck        # Type checking

# Frontend
npm run dev              # Start Vite dev server
npm run build            # Build for production
npm run preview          # Preview production build

# Simulator
npm start                # Start with default settings
NUM_VEHICLES=10 npm start     # Simulate 10 vehicles
INTERVAL_MS=1000 npm start    # Update every 1 second
```

## 🎯 Next Steps

1. **Add authentication**: Implement JWT tokens
2. **Alerts system**: Email/SMS notifications
3. **Historical replay**: Playback past routes
4. **Geofencing**: Define zones and trigger alerts
5. **Reports**: Generate PDF/CSV reports
6. **Mobile app**: React Native companion app
7. **OTA updates**: Remote firmware updates for devices

## 📄 License

MIT

---

**For embedded integration questions, see `/protocol/EMBEDDED_INTEGRATION.md`**
