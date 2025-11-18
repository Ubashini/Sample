const API_BASE = '/api';

export interface Vehicle {
  vehicle_id: number;
  name: string;
  model: string;
  year: number;
  vin: string;
  license_plate: string;
  status: string;
  last_seen?: string;
  speed_kmh?: number;
  battery_soc?: number;
  latitude?: number;
  longitude?: number;
  ignition_on?: boolean;
  charging?: boolean;
}

export interface Telemetry {
  time: string;
  vehicle_id: number;
  speed_kmh: number;
  battery_soc: number;
  latitude: number;
  longitude: number;
  heading: number;
  ignition_on: boolean;
  charging: boolean;
  gps_valid: boolean;
}

export interface FleetStats {
  total_vehicles: number;
  active_vehicles: number;
  low_battery_vehicles: number;
  charging_vehicles: number;
  avg_battery_soc: number;
  avg_speed: number;
}

export interface Alert {
  alert_id: number;
  vehicle_id: number;
  vehicle_name: string;
  alert_type: string;
  severity: string;
  message: string;
  latitude?: number;
  longitude?: number;
  created_at: string;
  acknowledged: boolean;
}

export const api = {
  async getVehicles(): Promise<Vehicle[]> {
    const res = await fetch(`${API_BASE}/vehicles`);
    const data = await res.json();
    return data.vehicles;
  },

  async getVehicle(id: number): Promise<{ vehicle: Vehicle; latest: Telemetry | null }> {
    const res = await fetch(`${API_BASE}/vehicles/${id}`);
    return res.json();
  },

  async getTelemetry(id: number, params?: { from?: string; to?: string; limit?: number }): Promise<Telemetry[]> {
    const query = new URLSearchParams();
    if (params?.from) query.set('from', params.from);
    if (params?.to) query.set('to', params.to);
    if (params?.limit) query.set('limit', params.limit.toString());

    const res = await fetch(`${API_BASE}/vehicles/${id}/telemetry?${query}`);
    const data = await res.json();
    return data.telemetry;
  },

  async getFleetStats(): Promise<FleetStats> {
    const res = await fetch(`${API_BASE}/fleet/stats`);
    return res.json();
  },

  async getAlerts(): Promise<Alert[]> {
    const res = await fetch(`${API_BASE}/alerts`);
    const data = await res.json();
    return data.alerts;
  },

  async acknowledgeAlert(id: number): Promise<void> {
    await fetch(`${API_BASE}/alerts/${id}/acknowledge`, { method: 'POST' });
  },
};
