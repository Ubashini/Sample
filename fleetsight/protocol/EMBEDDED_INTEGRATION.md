# FleetSight Embedded Device Integration Guide

## Overview

This document provides complete integration instructions for embedded developers to connect their vehicle telemetry systems to the FleetSight backend.

## System Requirements

### Embedded Device Minimum Specs
- **MCU**: ARM Cortex-M3 or higher (or equivalent)
- **RAM**: 64KB minimum (128KB+ recommended)
- **Flash**: 256KB minimum
- **Connectivity**: Cellular modem (LTE-M, NB-IoT, or Cat-1)
- **MQTT Client Library**: Eclipse Paho Embedded C, mosquitto, or similar
- **Optional**: Hardware CRC accelerator, secure element for credentials

### Supported Protocols
- **Primary**: MQTT v3.1.1 over TCP
- **Transport**: TCP (development), TLS 1.2+ (production)
- **Encoding**: Binary protocol (24 bytes fixed size)
- **QoS**: QoS 1 (At least once) recommended

## Binary Protocol Specification

### Telemetry Packet Structure (24 bytes)

```
+--------+------+------------------+----------+-------------------------+
| Offset | Size | Field            | Type     | Description             |
+--------+------+------------------+----------+-------------------------+
| 0      | 4    | vehicle_id       | uint32_t | Unique vehicle ID       |
| 4      | 4    | timestamp        | uint32_t | Unix epoch (UTC seconds)|
| 8      | 2    | speed_kmh_x10    | uint16_t | Speed * 10 (0.1 km/h)  |
| 10     | 1    | battery_soc      | uint8_t  | Battery SOC (0-100%)    |
| 11     | 4    | latitude_e7      | int32_t  | Latitude * 10^7         |
| 15     | 4    | longitude_e7     | int32_t  | Longitude * 10^7        |
| 19     | 2    | heading_deg_x10  | uint16_t | Heading * 10 (0-3600)   |
| 21     | 1    | flags            | uint8_t  | Status flags bitmap     |
| 22     | 2    | crc16            | uint16_t | CRC-16-CCITT checksum   |
+--------+------+------------------+----------+-------------------------+

All multi-byte fields are LITTLE-ENDIAN
```

### Status Flags Bitmap (Byte 21)

```c
#define FLAG_IGNITION_ON    (1 << 0)  // Bit 0: Ignition status
#define FLAG_CHARGING       (1 << 1)  // Bit 1: Charging active
#define FLAG_GPS_VALID      (1 << 2)  // Bit 2: GPS fix valid
#define FLAG_LOW_BATTERY    (1 << 3)  // Bit 3: Battery <20%
#define FLAG_SPEEDING       (1 << 4)  // Bit 4: Speed limit exceeded
// Bits 5-6: Reserved
#define FLAG_EMERGENCY      (1 << 7)  // Bit 7: Emergency/SOS
```

### CRC Calculation (CRC-16-CCITT)

```c
/**
 * Calculate CRC-16-CCITT for telemetry packet
 * Polynomial: 0x1021, Initial value: 0xFFFF
 * @param data Pointer to packet data
 * @param len Length to calculate (22 bytes - excludes CRC field itself)
 * @return Calculated CRC-16 value
 */
uint16_t crc16_ccitt(const uint8_t *data, size_t len) {
    uint16_t crc = 0xFFFF;
    
    for (size_t i = 0; i < len; i++) {
        crc ^= (uint16_t)data[i] << 8;
        for (int j = 0; j < 8; j++) {
            if (crc & 0x8000) {
                crc = (crc << 1) ^ 0x1021;
            } else {
                crc <<= 1;
            }
        }
    }
    
    return crc;
}
```

## Complete C Implementation Example

### Header File (telemetry.h)

```c
#ifndef TELEMETRY_H
#define TELEMETRY_H

#include <stdint.h>
#include <stdbool.h>

// Telemetry packet structure (24 bytes, packed)
typedef struct __attribute__((packed)) {
    uint32_t vehicle_id;
    uint32_t timestamp;
    uint16_t speed_kmh_x10;
    uint8_t  battery_soc;
    int32_t  latitude_e7;
    int32_t  longitude_e7;
    uint16_t heading_deg_x10;
    uint8_t  flags;
    uint16_t crc16;
} telemetry_packet_t;

// Status flags
#define FLAG_IGNITION_ON    (1 << 0)
#define FLAG_CHARGING       (1 << 1)
#define FLAG_GPS_VALID      (1 << 2)
#define FLAG_LOW_BATTERY    (1 << 3)
#define FLAG_SPEEDING       (1 << 4)
#define FLAG_EMERGENCY      (1 << 7)

// Function prototypes
uint16_t telemetry_calculate_crc(const uint8_t *data, size_t len);
bool telemetry_build_packet(telemetry_packet_t *pkt, 
                             uint32_t vehicle_id,
                             uint32_t timestamp,
                             float speed_kmh,
                             uint8_t battery_soc,
                             double latitude,
                             double longitude,
                             float heading_deg,
                             uint8_t flags);
bool telemetry_send_mqtt(const telemetry_packet_t *pkt);

#endif // TELEMETRY_H
```

### Implementation (telemetry.c)

```c
#include "telemetry.h"
#include "mqtt_client.h"  // Your MQTT implementation
#include <string.h>
#include <stdio.h>

uint16_t telemetry_calculate_crc(const uint8_t *data, size_t len) {
    uint16_t crc = 0xFFFF;
    
    for (size_t i = 0; i < len; i++) {
        crc ^= (uint16_t)data[i] << 8;
        for (int j = 0; j < 8; j++) {
            if (crc & 0x8000) {
                crc = (crc << 1) ^ 0x1021;
            } else {
                crc <<= 1;
            }
        }
    }
    
    return crc;
}

bool telemetry_build_packet(telemetry_packet_t *pkt,
                             uint32_t vehicle_id,
                             uint32_t timestamp,
                             float speed_kmh,
                             uint8_t battery_soc,
                             double latitude,
                             double longitude,
                             float heading_deg,
                             uint8_t flags) {
    // Input validation
    if (!pkt) return false;
    if (speed_kmh < 0 || speed_kmh > 300) return false;
    if (battery_soc > 100) return false;
    if (latitude < -90 || latitude > 90) return false;
    if (longitude < -180 || longitude > 180) return false;
    if (heading_deg < 0 || heading_deg > 360) return false;
    
    // Populate packet
    pkt->vehicle_id = vehicle_id;
    pkt->timestamp = timestamp;
    pkt->speed_kmh_x10 = (uint16_t)(speed_kmh * 10.0f);
    pkt->battery_soc = battery_soc;
    pkt->latitude_e7 = (int32_t)(latitude * 10000000.0);
    pkt->longitude_e7 = (int32_t)(longitude * 10000000.0);
    pkt->heading_deg_x10 = (uint16_t)(heading_deg * 10.0f);
    pkt->flags = flags;
    
    // Calculate CRC on first 22 bytes (exclude CRC field)
    pkt->crc16 = telemetry_calculate_crc((const uint8_t*)pkt, 22);
    
    return true;
}

bool telemetry_send_mqtt(const telemetry_packet_t *pkt) {
    char topic[64];
    snprintf(topic, sizeof(topic), "fleet/telemetry/%lu", pkt->vehicle_id);
    
    // Publish binary packet with QoS 1
    return mqtt_publish(topic, (const uint8_t*)pkt, sizeof(*pkt), 1, false);
}
```

### Usage Example (main.c)

```c
#include "telemetry.h"
#include "can_bus.h"      // Your CAN driver
#include "gps_module.h"   // Your GPS driver
#include "battery_mgmt.h" // Your BMS interface
#include "rtc.h"          // Real-time clock

#define MY_VEHICLE_ID 1001
#define SPEED_LIMIT_KMH 100.0f

void telemetry_task(void) {
    telemetry_packet_t pkt;
    uint32_t last_send_time = 0;
    
    while (1) {
        // Read current time
        uint32_t current_time = rtc_get_unix_time();
        
        // Read sensor data
        float speed_kmh = can_read_speed();
        uint8_t battery_soc = battery_get_soc();
        double latitude = gps_get_latitude();
        double longitude = gps_get_longitude();
        float heading = gps_get_heading();
        
        // Build status flags
        uint8_t flags = 0;
        if (ignition_is_on()) flags |= FLAG_IGNITION_ON;
        if (battery_is_charging()) flags |= FLAG_CHARGING;
        if (gps_has_valid_fix()) flags |= FLAG_GPS_VALID;
        if (battery_soc < 20) flags |= FLAG_LOW_BATTERY;
        if (speed_kmh > SPEED_LIMIT_KMH) flags |= FLAG_SPEEDING;
        
        // Determine transmission interval based on vehicle state
        uint32_t interval;
        if (!ignition_is_on()) {
            interval = 60;  // 60s when off
        } else if (speed_kmh < 5.0f) {
            interval = 10;  // 10s when idle
        } else {
            interval = 2;   // 2s when moving
        }
        
        // Send telemetry if interval elapsed
        if (current_time - last_send_time >= interval) {
            if (telemetry_build_packet(&pkt, MY_VEHICLE_ID, current_time,
                                        speed_kmh, battery_soc, latitude,
                                        longitude, heading, flags)) {
                if (telemetry_send_mqtt(&pkt)) {
                    last_send_time = current_time;
                    printf("Telemetry sent: Speed=%.1f Battery=%d%%\n", 
                           speed_kmh, battery_soc);
                } else {
                    printf("Failed to send telemetry\n");
                }
            }
        }
        
        // Check for emergency condition
        if (emergency_button_pressed()) {
            flags |= FLAG_EMERGENCY;
            telemetry_build_packet(&pkt, MY_VEHICLE_ID, current_time,
                                   speed_kmh, battery_soc, latitude,
                                   longitude, heading, flags);
            telemetry_send_mqtt(&pkt);  // Send immediately
        }
        
        // Sleep until next sample
        delay_ms(200);  // Sample at 5 Hz
    }
}
```

## MQTT Configuration

### Connection Parameters

```c
#define MQTT_BROKER_HOST    "fleetsight.example.com"
#define MQTT_BROKER_PORT    1883  // Use 8883 for TLS
#define MQTT_CLIENT_ID      "vehicle_1001"
#define MQTT_USERNAME       "vehicle_1001"
#define MQTT_PASSWORD       "your_secure_token_here"
#define MQTT_KEEP_ALIVE     60    // seconds
```

### Topic Structure

```c
// Telemetry publishing
sprintf(topic, "fleet/telemetry/%d", vehicle_id);

// Heartbeat (send every 60s)
sprintf(topic, "fleet/heartbeat/%d", vehicle_id);

// Events/Alerts (immediate)
sprintf(topic, "fleet/events/%d", vehicle_id);
```

### MQTT Client Initialization

```c
mqtt_client_config_t config = {
    .host = MQTT_BROKER_HOST,
    .port = MQTT_BROKER_PORT,
    .client_id = MQTT_CLIENT_ID,
    .username = MQTT_USERNAME,
    .password = MQTT_PASSWORD,
    .keepalive = MQTT_KEEP_ALIVE,
    .clean_session = true,
};

if (!mqtt_client_init(&config)) {
    printf("Failed to initialize MQTT client\n");
    return -1;
}

// Set up connection callback
mqtt_client_on_connect(on_mqtt_connected);
mqtt_client_on_disconnect(on_mqtt_disconnected);

// Connect to broker
if (!mqtt_client_connect()) {
    printf("Failed to connect to MQTT broker\n");
    return -1;
}
```

## Data Transmission Strategy

### Adaptive Sampling Rates

| Vehicle State | Speed Sample | GPS Sample | Battery Sample | Transmit Rate |
|--------------|-------------|------------|----------------|---------------|
| OFF (Ignition OFF) | 5s | 60s | 30s | Every 60s |
| IDLE (Speed = 0, Ignition ON) | 1s | 5s | 10s | Every 10s |
| SLOW (<50 km/h) | 200ms | 2s | 10s | Every 2s |
| FAST (>50 km/h) | 200ms | 1s | 10s | Every 1s |
| EMERGENCY | Immediate | Immediate | Immediate | Immediate |

### Buffering Strategy

```c
#define TELEMETRY_BUFFER_SIZE 300  // 5 minutes @ 1Hz
#define STALE_DATA_THRESHOLD  600  // 10 minutes

telemetry_packet_t buffer[TELEMETRY_BUFFER_SIZE];
uint16_t buffer_head = 0;
uint16_t buffer_tail = 0;

void telemetry_buffer_add(const telemetry_packet_t *pkt) {
    buffer[buffer_head] = *pkt;
    buffer_head = (buffer_head + 1) % TELEMETRY_BUFFER_SIZE;
    
    // Drop oldest if full
    if (buffer_head == buffer_tail) {
        buffer_tail = (buffer_tail + 1) % TELEMETRY_BUFFER_SIZE;
    }
}

void telemetry_buffer_flush(void) {
    uint32_t current_time = rtc_get_unix_time();
    
    while (buffer_tail != buffer_head) {
        telemetry_packet_t *pkt = &buffer[buffer_tail];
        
        // Drop stale data
        if ((current_time - pkt->timestamp) > STALE_DATA_THRESHOLD) {
            buffer_tail = (buffer_tail + 1) % TELEMETRY_BUFFER_SIZE;
            continue;
        }
        
        // Try to send
        if (telemetry_send_mqtt(pkt)) {
            buffer_tail = (buffer_tail + 1) % TELEMETRY_BUFFER_SIZE;
        } else {
            break;  // Network unavailable, try again later
        }
    }
}
```

### Network Retry Logic

```c
typedef enum {
    RETRY_IMMEDIATE = 0,
    RETRY_FAST = 5,
    RETRY_MEDIUM = 10,
    RETRY_SLOW = 30,
    RETRY_VERY_SLOW = 60
} retry_delay_t;

uint8_t retry_count = 0;
const retry_delay_t retry_schedule[] = {
    RETRY_IMMEDIATE, RETRY_FAST, RETRY_FAST, 
    RETRY_MEDIUM, RETRY_SLOW, RETRY_VERY_SLOW
};

bool send_with_retry(const telemetry_packet_t *pkt) {
    for (retry_count = 0; retry_count < 6; retry_count++) {
        if (telemetry_send_mqtt(pkt)) {
            retry_count = 0;  // Reset on success
            return true;
        }
        
        // Wait before retry
        delay_seconds(retry_schedule[retry_count]);
    }
    
    return false;  // Failed after all retries
}
```

## Power Optimization

### Sleep Mode Recommendations

```c
void power_management_task(void) {
    if (!ignition_is_on() && !battery_is_charging()) {
        // Enter deep sleep, wake on CAN activity or timer
        configure_wakeup_sources(WAKEUP_CAN | WAKEUP_TIMER);
        set_wakeup_timer(60);  // Wake every 60s for heartbeat
        enter_deep_sleep();
    } else if (speed_kmh < 5.0f) {
        // Light sleep between samples
        enter_light_sleep_ms(900);  // Sleep 900ms, sample at 1Hz
    }
    // No sleep when moving
}
```

### Data Usage Optimization

- **Binary protocol**: 24 bytes vs. 200+ bytes JSON
- **Compression**: Not needed with binary
- **Batching**: Up to 10 packets when stationary (241 bytes total)
- **Differential updates**: Only send changed values (future enhancement)

## Security Implementation

### Development (Minimum)

```c
mqtt_client_config_t config = {
    .use_tls = false,
    .username = "vehicle_1001",
    .password = "dev_password_123",
};
```

### Production (Recommended)

```c
const char* ca_cert = "-----BEGIN CERTIFICATE-----\n...";
const char* client_cert = "-----BEGIN CERTIFICATE-----\n...";
const char* client_key = "-----BEGIN PRIVATE KEY-----\n...";

mqtt_client_config_t config = {
    .use_tls = true,
    .tls_version = TLS_V1_2,
    .ca_cert = ca_cert,
    .client_cert = client_cert,
    .client_key = client_key,
    .verify_peer = true,
    .cert_pinning = true,
};
```

### Application-Level Encryption (Lightweight)

If TLS is too resource-intensive:

```c
#include "aes.h"  // AES-128-CTR

// Pre-shared key (provisioned per device)
const uint8_t psk[16] = { /* 128-bit key */ };

void encrypt_sensitive_fields(telemetry_packet_t *pkt) {
    uint8_t iv[16] = {0};
    memcpy(iv, &pkt->timestamp, 4);  // Use timestamp as IV
    
    // Encrypt GPS coordinates only
    aes_ctr_encrypt(&pkt->latitude_e7, 8, psk, iv);
}
```

## Testing & Validation

### Packet Validation Checklist

- [ ] Vehicle ID is unique and registered
- [ ] Timestamp is recent (within 5 min of server time)
- [ ] Speed is realistic (0-300 km/h)
- [ ] Battery SOC is 0-100%
- [ ] GPS coordinates are valid (-90 to 90 lat, -180 to 180 lon)
- [ ] Heading is 0-360°
- [ ] CRC-16 matches calculated value
- [ ] Packet size is exactly 24 bytes

### Test Vectors

```c
// Test packet with known CRC
telemetry_packet_t test_pkt = {
    .vehicle_id = 1001,
    .timestamp = 1700000000,
    .speed_kmh_x10 = 655,  // 65.5 km/h
    .battery_soc = 78,
    .latitude_e7 = 377494400,  // 37.74944 (San Francisco)
    .longitude_e7 = -1224194000, // -122.4194
    .heading_deg_x10 = 900,  // 90.0 degrees (East)
    .flags = FLAG_IGNITION_ON | FLAG_GPS_VALID,
    .crc16 = 0  // Calculate this
};

test_pkt.crc16 = telemetry_calculate_crc((uint8_t*)&test_pkt, 22);
// Expected CRC: Verify against backend parser
```

## Troubleshooting

### Common Issues

**CRC Mismatch**
- Ensure little-endian byte order
- CRC calculated on first 22 bytes only
- Use polynomial 0x1021 with initial value 0xFFFF

**Connection Drops**
- Implement keep-alive (60s recommended)
- Handle reconnection in MQTT client
- Buffer data during disconnection

**High Latency**
- Check cellular signal strength
- Use QoS 1 (not QoS 2)
- Avoid large message sizes

**Data Not Appearing**
- Verify topic format: `fleet/telemetry/{vehicle_id}`
- Check vehicle ID is registered in database
- Validate packet structure with test vectors

## Support & Resources

- **Backend API**: http://your-server:3001/api
- **MQTT Broker**: mqtt://your-server:1883
- **Dashboard**: http://your-server:3000
- **Protocol Version**: 1.0
- **Last Updated**: November 2025

For technical support: support@fleetsight.example.com
