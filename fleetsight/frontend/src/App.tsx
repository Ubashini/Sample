import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { DivIcon } from 'leaflet';
import { api, Vehicle } from './services/api';
import { wsService } from './services/websocket';

function App() {
  const [selectedVehicle, setSelectedVehicle] = useState<number | null>(null);
  const [vehiclePositions, setVehiclePositions] = useState<Map<number, any>>(new Map());

  const { data: vehicles = [], refetch: refetchVehicles } = useQuery({
    queryKey: ['vehicles'],
    queryFn: api.getVehicles,
    refetchInterval: 10000,
  });

  const { data: stats } = useQuery({
    queryKey: ['fleet-stats'],
    queryFn: api.getFleetStats,
    refetchInterval: 5000,
  });

  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: api.getAlerts,
    refetchInterval: 5000,
  });

  useEffect(() => {
    wsService.connect();

    const unsubscribe = wsService.on('telemetry', (data) => {
      setVehiclePositions((prev) => {
        const updated = new Map(prev);
        updated.set(data.vehicleId, data);
        return updated;
      });
    });

    return () => {
      unsubscribe();
      wsService.disconnect();
    };
  }, []);

  const getVehicleData = (vehicle: Vehicle) => {
    const realtimeData = vehiclePositions.get(vehicle.vehicle_id);
    if (realtimeData) {
      return {
        ...vehicle,
        speed_kmh: realtimeData.speedKmh,
        battery_soc: realtimeData.batterySoc,
        latitude: realtimeData.position.lat,
        longitude: realtimeData.position.lon,
        ignition_on: realtimeData.flags.ignitionOn,
        charging: realtimeData.flags.charging,
      };
    }
    return vehicle;
  };

  const center: [number, number] = [37.7749, -122.4194]; // San Francisco

  return (
    <div className="app">
      <header className="header">
        <h1>🚗 FleetSight</h1>
        {stats && (
          <div className="stats-bar">
            <div className="stat">
              <div className="stat-label">Total Vehicles</div>
              <div className="stat-value">{stats.total_vehicles}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Active</div>
              <div className="stat-value" style={{ color: '#4caf50' }}>
                {stats.active_vehicles}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Low Battery</div>
              <div className="stat-value" style={{ color: stats.low_battery_vehicles > 0 ? '#ff9800' : '#666' }}>
                {stats.low_battery_vehicles}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Avg Speed</div>
              <div className="stat-value">{stats.avg_speed?.toFixed(1) || 0} km/h</div>
            </div>
          </div>
        )}
      </header>

      <div className="main-content">
        <div className="map-container">
          <MapContainer center={center} zoom={12} style={{ height: '100%', width: '100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {vehicles.map((vehicle) => {
              const vehicleData = getVehicleData(vehicle);
              if (!vehicleData.latitude || !vehicleData.longitude) return null;

              return (
                <Marker
                  key={vehicle.vehicle_id}
                  position={[vehicleData.latitude, vehicleData.longitude]}
                  icon={
                    new DivIcon({
                      className: '',
                      html: `<div class="custom-marker ${selectedVehicle === vehicle.vehicle_id ? 'selected' : ''}">🚗</div>`,
                      iconSize: [32, 32],
                      iconAnchor: [16, 16],
                    })
                  }
                  eventHandlers={{
                    click: () => setSelectedVehicle(vehicle.vehicle_id),
                  }}
                >
                  <Popup>
                    <div>
                      <strong>{vehicle.name}</strong>
                      <br />
                      Speed: {vehicleData.speed_kmh?.toFixed(1) || 0} km/h
                      <br />
                      Battery: {vehicleData.battery_soc || 0}%
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>
        </div>

        <div className="sidebar">
          <div className="sidebar-header">
            <h2>Fleet Vehicles ({vehicles.length})</h2>
          </div>

          <div className="vehicle-list">
            {vehicles.map((vehicle) => {
              const vehicleData = getVehicleData(vehicle);
              const batteryLevel = vehicleData.battery_soc || 0;
              const batteryClass = batteryLevel < 20 ? 'critical' : batteryLevel < 50 ? 'low' : '';

              return (
                <div
                  key={vehicle.vehicle_id}
                  className={`vehicle-item ${selectedVehicle === vehicle.vehicle_id ? 'selected' : ''}`}
                  onClick={() => setSelectedVehicle(vehicle.vehicle_id)}
                >
                  <div className="vehicle-header">
                    <div className="vehicle-name">{vehicle.name}</div>
                    <div className="vehicle-status">
                      <div className={`status-indicator ${vehicleData.ignition_on ? 'active' : 'inactive'}`} />
                    </div>
                  </div>

                  <div className="vehicle-details">
                    <div className="detail-item">
                      <span>⚡ {vehicleData.speed_kmh?.toFixed(1) || 0} km/h</span>
                    </div>
                    <div className="detail-item">
                      <span>🔋 {batteryLevel}%</span>
                      <div className="battery-indicator">
                        <div
                          className={`battery-fill ${batteryClass}`}
                          style={{ width: `${batteryLevel}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {vehicleData.charging && (
                    <div style={{ fontSize: '0.75rem', color: '#4caf50', marginTop: '0.5rem' }}>
                      ⚡ Charging...
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {alerts.length > 0 && (
            <div className="sidebar-header">
              <h2>Active Alerts ({alerts.length})</h2>
            </div>
          )}

          {alerts.slice(0, 5).map((alert) => (
            <div key={alert.alert_id} className={`alert-item ${alert.severity === 'critical' ? 'critical' : ''}`}>
              <strong>{alert.vehicle_name}</strong>
              <div>{alert.message}</div>
              <div style={{ fontSize: '0.7rem', marginTop: '0.25rem', opacity: 0.7 }}>
                {new Date(alert.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default App;
