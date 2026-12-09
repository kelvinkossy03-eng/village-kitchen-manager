# Village Kitchen Local Hub

This is the first local-server foundation for the offline restaurant workflow. It is a separate process from the Vercel-hosted Director portal and uses a durable SQLite database on the restaurant's central device.

## Intended deployment

Run this on a dedicated Raspberry Pi or small Linux mini-PC connected to the restaurant router by Ethernet. Waiter and manager phones/tablets connect to the same Wi-Fi and send orders to this hub. Do not use a waiter's phone as the central server.

The Director dashboard remains online on Vercel. The local hub keeps accepting orders if the internet connection is unavailable. A later sync worker will transfer its outbox to the cloud when internet returns.

## Requirements

- Node.js 22.5 or newer
- Linux recommended for the central device
- CUPS installed and running
- Thermal printers paired/configured on the central device and visible as CUPS printer queues

## Install

```sh
cd local-hub
npm install
cp .env.example .env
```

Set `HUB_API_TOKEN` to a long random secret (at least 32 characters). Set `KITCHEN_PRINTER` and `BAR_PRINTER` to the exact CUPS queue names. Configure `HTTPS_KEY_PATH` and `HTTPS_CERT_PATH` with a certificate whose SAN matches the hub address used on staff devices. The certificate authority must be trusted by those devices; otherwise browsers will reject the connection. Keep the SQLite file on persistent storage and back it up.

Start it with:

```sh
npm start
```

The health endpoint is `https://CENTRAL-DEVICE-HOST:8787/health` when TLS is configured. Use that same HTTPS address in each staff device's **Connect central Wi-Fi device** panel. All /api endpoints require `Authorization: Bearer HUB_API_TOKEN`. HTTP mode is only suitable for local development; modern browsers block it from the production HTTPS staff app.

## Current API

- `GET /health` — service health (no secret required)
- `GET /api/orders?branchId=village-kitchen-1` — latest local orders
- `POST /api/orders` — atomically stores an order and creates one print job per station; repeated order IDs are idempotent
- `GET /api/print-jobs?branchId=...` — inspect print queue and failures
- `POST /api/print-jobs/:id/retry` — retry a failed or waiting ticket
- `PATCH /api/orders/:id` — update order status
- `GET /api/sync/outbox` — pending events for the future cloud sync worker
- `POST /api/sync/ack` — acknowledge events only after cloud sync succeeds

Each order line can specify `station: "kitchen"` or `station: "bar"`. Until menu station assignment is added to the staff UI, omitted/unknown stations safely default to kitchen. The server never silently marks a failed print as successful.

## Bluetooth printing

Bluetooth pairing is performed on the central Linux device, not in the waiter browser. Configure the paired thermal printer as a CUPS queue and enter that queue name in the environment file. This avoids relying on inconsistent browser Bluetooth support and keeps printing centralised. The first implementation invokes CUPS `lp`; printer-specific ESC/POS formatting and paper-width tuning will be added after the actual printer models are confirmed.

## Security and rollout

- Keep the hub on the private restaurant LAN; do not expose port 8787 to the public internet.
- Use a strong random token and restrict the Wi-Fi to staff devices.
- Configure a fixed LAN IP or DHCP reservation for the hub.
- Back up the SQLite database daily.
- This local service is a foundation, not yet connected to the existing waiter UI or Neon sync. The next integration step is to add local-first sign-in/order submission and an authenticated cloud sync worker without replacing existing Neon records.
