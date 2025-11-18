# FleetSight - Quick Start Guide

## ✅ Implementation Complete!

The complete FleetSight system has been implemented with:
- ✅ MQTT ingestion service
- ✅ REST API server
- ✅ WebSocket real-time server
- ✅ React dashboard with live map
- ✅ Vehicle simulator
- ✅ PostgreSQL + TimescaleDB schemas
- ✅ Complete embedded device protocol

## 📂 Project Structure

```
fleetsight/
├── backend/                          # Node.js backend services
│   ├── src/
│   │   ├── config/                   # Configuration
│   │   ├── utils/                    # Database, logger utilities
│   │   ├── protocol/                 # Binary protocol parser
│   │   ├── ingestion/                # MQTT telemetry ingestion
│   │   ├── api/                      # REST API server
│   │   └── websocket/                # Real-time WebSocket server
│   ├── database/
│   │   └── init.sql                  # Database initialization
│   ├── package.json
│   ├── tsconfig.json
│   └── .env                          # Environment config
│
├── frontend/                         # React dashboard
│   ├── src/
│   │   ├── services/                 # API & WebSocket clients
│   │   ├── App.tsx                   # Main dashboard component
│   │   ├── main.tsx                  # React entry point
│   │   └── index.css                 # Global styles
│   ├── package.json
│   ├── vite.config.ts
│   └── index.html
│
├── simulator/                        # Vehicle telemetry simulator
│   ├── index.js                      # Simulates 5 vehicles
│   └── package.json
│
├── protocol/
│   └── EMBEDDED_INTEGRATION.md       # Complete C integration guide
│
├── docker/
│   └── mosquitto/
│       └── mosquitto.conf            # MQTT broker config
│
├── docker-compose.yml                # Infrastructure services
├── package.json                      # Root package.json
└── README.md                         # Main documentation
```

## 🚀 Installation Steps

### Option 1: With Docker (Recommended)

**Prerequisites:**
- Docker Desktop for Windows
- Node.js 18+

**Steps:**

1. **Install Docker Desktop**
   - Download from: https://www.docker.com/products/docker-desktop/
   - Install and restart your computer
   - Verify: `docker --version`

2. **Start Infrastructure**
```powershell
cd c:\Git\Training\fleetsight
docker-compose up -d
```

This starts:
- PostgreSQL + TimescaleDB (port 5432)
- MQTT Broker Mosquitto (ports 1883, 9001)
- Redis (port 6379)

3. **Install Dependencies**
```powershell
# Backend
cd backend
npm install

# Frontend
cd ..\frontend
npm install

# Simulator
cd ..\simulator
npm install
```

4. **Start Services (3 terminals)**

**Terminal 1 - Backend:**
```powershell
cd c:\Git\Training\fleetsight\backend
npm run dev
```

**Terminal 2 - Frontend:**
```powershell
cd c:\Git\Training\fleetsight\frontend
npm run dev
```

**Terminal 3 - Simulator:**
```powershell
cd c:\Git\Training\fleetsight\simulator
npm start
```

5. **Access Dashboard**: http://localhost:3000

### Option 2: Without Docker (Manual Setup)

**Prerequisites:**
- Node.js 18+
- PostgreSQL 15+ with TimescaleDB extension
- Mosquitto MQTT broker
- Redis server

**Steps:**

1. **Install PostgreSQL with TimescaleDB**
   - Download PostgreSQL: https://www.postgresql.org/download/windows/
   - Install TimescaleDB: https://docs.timescale.com/install/latest/self-hosted/installation-windows/

2. **Install Mosquitto**
   - Download: https://mosquitto.org/download/
   - Install as Windows service

3. **Install Redis**
   - Download: https://github.com/microsoftarchive/redis/releases
   - Or use WSL: `wsl -e redis-server`

4. **Setup Database**
```powershell
# Create database
psql -U postgres
CREATE DATABASE fleetsight;
CREATE USER fleetsight WITH PASSWORD 'fleetsight123';
GRANT ALL PRIVILEGES ON DATABASE fleetsight TO fleetsight;
\c fleetsight
CREATE EXTENSION timescaledb;
\q

# Initialize schema
psql -U fleetsight -d fleetsight -f backend\database\init.sql
```

5. **Configure Environment**
```powershell
cd c:\Git\Training\fleetsight\backend
# Edit .env file with your database credentials
```

6. **Install & Run** (same as Option 1, steps 3-5)

## 🧪 Testing the System

### 1. Check Infrastructure

```powershell
# Check Docker containers (if using Docker)
docker ps

# You should see:
# - fleetsight-db (PostgreSQL)
# - fleetsight-mqtt (Mosquitto)
# - fleetsight-redis (Redis)
```

### 2. Test Database Connection

```powershell
cd c:\Git\Training\fleetsight\backend
npm run dev:ingestion
# Look for: "Database connection successful"
```

### 3. Verify MQTT Broker

```powershell
# Install MQTT client tool
npm install -g mqtt

# Test publish
mqtt pub -h localhost -t test/topic -m "Hello FleetSight"

# Test subscribe
mqtt sub -h localhost -t test/topic
```

### 4. Start Simulator

The simulator creates 5 vehicles (IDs 1001-1005) that:
- Drive around San Francisco Bay Area
- Send telemetry every 2 seconds
- Simulate realistic battery drain
- Random ignition on/off
- Random charging states

```powershell
cd c:\Git\Training\fleetsight\simulator
npm start

# You should see:
# ✅ Connected to MQTT broker
# 📊 Vehicle Status updates every 10 seconds
```

### 5. Access Dashboard

Open browser: http://localhost:3000

You should see:
- **Header**: Fleet statistics (5 vehicles, active count, battery status)
- **Map**: OpenStreetMap with 5 vehicle markers in San Francisco
- **Sidebar**: List of vehicles with real-time speed and battery
- **Real-time updates**: Markers move, values update every 2-5 seconds

## 🔍 Verify Everything is Working

### Backend Services

```powershell
# Terminal 1: Ingestion service should show
[info] MQTT broker connected
[info] Subscribed to telemetry topic
[info] Database connection successful
[info] Telemetry saved { vehicleId: 1001, speed: 65.5, battery: 78 }

# Every 30 seconds:
[info] Ingestion stats { uptime: "30s", received: 75, processed: 75, failed: 0, rate: "2.50 msg/s" }
```

### Frontend Dashboard

- Vehicle markers appear on map
- Click a vehicle → map centers on it
- Vehicle sidebar shows:
  - Green dot = ignition ON
  - Gray dot = ignition OFF
  - Battery percentage with colored bar
  - Real-time speed updates
- Statistics update in header

### API Endpoints Test

```powershell
# Get all vehicles
Invoke-WebRequest http://localhost:3001/api/vehicles | Select-Object -Expand Content

# Get fleet stats
Invoke-WebRequest http://localhost:3001/api/fleet/stats | Select-Object -Expand Content

# Get specific vehicle
Invoke-WebRequest http://localhost:3001/api/vehicles/1001 | Select-Object -Expand Content
```

## 📊 Expected Output

### Simulator Console

```
🚗 FleetSight Vehicle Simulator
Connecting to MQTT broker: mqtt://localhost:1883
Simulating 5 vehicles
Update interval: 2000ms

✅ Connected to MQTT broker

📊 Vehicle Status:
  Vehicle 1001: 45.3 km/h | Battery: 89.2% | 37.774944, -122.419400 | Ignition: ON
  Vehicle 1002: 0.0 km/h | Battery: 65.8% | 37.789012, -122.431567 | Ignition: OFF
  Vehicle 1003: 72.1 km/h | Battery: 92.5% | 37.761234, -122.407890 | Ignition: ON
  Vehicle 1004: 28.7 km/h | Battery: 45.3% | 37.795678, -122.445123 | Ignition: ON
  Vehicle 1005: 0.0 km/h | Battery: 98.9% | 37.768901, -122.423456 | Ignition: OFF
```

### Backend Logs

```
[info] API server started { host: "0.0.0.0", port: 3001, url: "http://0.0.0.0:3001" }
[info] WebSocket server started { host: "0.0.0.0", port: 3002 }
[info] MQTT broker connected { broker: "mqtt://localhost:1883" }
[debug] Telemetry saved { vehicleId: 1001, speed: 45.3, battery: 89 }
[info] WebSocket client connected { totalClients: 1 }
```

### Dashboard Console (Browser DevTools)

```
WebSocket connected
GET /api/vehicles 200 OK
GET /api/fleet/stats 200 OK
Telemetry update: Vehicle 1001
```

## 🐛 Troubleshooting

### "Cannot connect to database"

```powershell
# Check if PostgreSQL is running
docker ps  # Look for fleetsight-db

# Or manually:
psql -U fleetsight -d fleetsight -c "SELECT version();"
```

### "MQTT broker not available"

```powershell
# Check Mosquitto
docker logs fleetsight-mqtt

# Or test manually:
mqtt sub -h localhost -p 1883 -t "fleet/telemetry/#"
```

### "No telemetry data appearing"

1. Check simulator is running: `npm start` in simulator folder
2. Check ingestion logs for "Telemetry saved" messages
3. Verify MQTT topic in browser Network tab WebSocket frames

### "Frontend not updating"

1. Check WebSocket connection in DevTools → Network → WS
2. Verify backend WebSocket server is running on port 3002
3. Check browser console for connection errors

### "TypeScript errors in backend"

```powershell
cd backend
npm install @types/node --save-dev
npm run typecheck
```

## 📝 Next Steps

### For Embedded Developers

1. **Read Integration Guide**: `protocol/EMBEDDED_INTEGRATION.md`
2. **Implement Binary Protocol**: Use C code examples provided
3. **Test with Simulator**: Compare your packets with simulator output
4. **Deploy**: Point your device to production MQTT broker

### For System Administrators

1. **Deploy to Cloud**: AWS, Azure, or GCP
2. **Setup TLS**: Enable MQTT over TLS (port 8883)
3. **Add Authentication**: Implement client certificates
4. **Scale**: Add load balancer, multiple backend instances
5. **Monitor**: Setup Prometheus + Grafana

### For Developers

1. **Add Features**:
   - Historical route playback
   - Geofencing alerts
   - PDF report generation
   - Email/SMS notifications
   - Vehicle command & control

2. **Enhance UI**:
   - Dark mode
   - Advanced filters
   - Custom dashboards
   - Mobile responsive improvements

3. **Optimize**:
   - Add caching layer
   - Implement batch inserts
   - Optimize database queries
   - Add connection pooling

## 📚 Documentation

- **Main README**: `README.md`
- **Embedded Integration**: `protocol/EMBEDDED_INTEGRATION.md`
- **API Documentation**: See REST API section in README
- **Database Schema**: `backend/database/init.sql`

## 🎯 Success Criteria

✅ All Docker containers running
✅ Backend services started without errors
✅ Frontend loads at http://localhost:3000
✅ 5 vehicles visible on map
✅ Real-time position updates
✅ Battery and speed values changing
✅ Fleet statistics updating
✅ No console errors

## 🚀 Production Deployment

### Environment Variables (Production)

```env
NODE_ENV=production
DB_HOST=your-postgres-server.com
DB_PASSWORD=strong_password_here
MQTT_BROKER_URL=mqtts://your-mqtt-broker.com:8883
API_PORT=443
WS_PORT=443
```

### Security Checklist

- [ ] Enable TLS for MQTT
- [ ] Implement client certificates
- [ ] Use environment variables for secrets
- [ ] Enable CORS restrictions
- [ ] Add rate limiting
- [ ] Implement authentication/authorization
- [ ] Setup firewall rules
- [ ] Enable database encryption
- [ ] Regular backups
- [ ] Monitoring & alerting

## 💡 Tips

- **Development**: Use HTTP, no auth, local database
- **Staging**: Use HTTPS, basic auth, cloud database
- **Production**: Full TLS, certificates, distributed systems

## 📧 Support

For questions or issues:
- Check troubleshooting section
- Review logs in backend console
- Inspect browser DevTools console
- Verify Docker container health

---

**System Status**: ✅ Fully Implemented & Ready for Testing

**Next Action**: Install Docker Desktop → Run `docker-compose up -d` → Start services
