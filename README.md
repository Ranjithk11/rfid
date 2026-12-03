# Beauty Box Mini

A local checkout for a beauty box. The USB UHF reader watches the tags inside the box. When a product is taken out, this screen shows its name, its price, and a Razorpay QR the customer scans to pay.

Built with Next.js, React, and Material UI. The reader speaks the same RCP frames as **RFID Reader Demo** (device type QW0A): frames that start with `CC FF FF 20 05`.

## What you need

- Node.js 18 or newer
- The reader plugged in by USB
- RFID Reader Demo **closed** (it keeps the USB device to itself)
- Razorpay Key ID and Key Secret

## Run it

```bash
cd Rfid
npm install
copy .env.example .env.local
```

Edit `.env.local` and paste your keys:

```
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxx
RAZORPAY_KEY_SECRET=your_key_secret
```

```bash
npm run dev
```

Open http://localhost:3000 . A tablet on the same Wi-Fi can use the network address printed in the terminal.

## Use the box

1. Open **Live inventory**. The reader should appear as **RFID Reader USB** (HID `04D8:033F` or `04D8:003F`). Connect, then **Start inventory**. Baud does not apply to USB HID.
2. If Windows is in CDC mode, it also appears as a COM port. Use baud **115200**, then **9600** if the port stays quiet.
3. Open **Products**. The ten EPCs from your reader screenshot are already loaded with sample names and prices. Edit each one so the name and rupee price match the real product.
4. Open **Checkout** and press **Arm the box** while every product is inside. The app spends two seconds learning which tags are present.
5. Take a product out. After it has been missing for about 2.5 seconds, its price and a Razorpay QR appear. The customer scans the QR. The screen changes to **Paid** when Razorpay confirms it.
6. Put the product back and it can be sold again later. **Not a sale** clears the QR without charging.

**Item is scanned at the door** is the other mode: arm the box with the field empty, and a newly scanned tag is what gets charged. Use that if the antenna sits on the opening rather than reading the whole box.

## Demo without the reader

On **Live inventory**, press **Use demo reader**. Arm the box, then press **Take** next to a product. **Simulate payment** marks it paid so you can see the whole flow before the keys or the reader are ready.

## How the reader is read

Host commands use header `7C`, address `FF FF`, and a two's-complement checksum:

| Action | Frame |
| --- | --- |
| Reader info | `7C FF FF 82 32 00 D2` |
| Read settings | `7C FF FF 81 32 00 D3` |
| Identify multiple tags | `7C FF FF 11 32 00 43` |

Starting inventory reads the 28-byte settings block and writes it back with work mode **Active**, read type **EPC multi**, and same-tag interval **0**, so the reader streams auto frames. Stopping writes the original settings back. If the settings block does not come back, the app polls the identify-multiple command instead.

An auto frame from your log:

```
CC FF FF 20 05 10 00 30 00 E2 80 69 15 00 00 50 1D A9 12 11 EA BC 12
```

`3000` is the PC word (12-byte EPC). The EPC is `E28069150000501DA91211EA`. The RSSI byte `BC` is shown as **-51 dBm**, matching the demo software (`byte - 239`).

Check the parser against those frames:

```bash
npm run test:rcp
```

## Where data lives

`data/store.json` holds products and paid sales. Nothing is sent anywhere except Razorpay, and only when a QR is created or its status is checked.

The Razorpay secret stays on this computer. The browser only receives the payment-link URL that becomes the QR.

## Folder map

```
server.js            Next.js plus the WebSocket at /ws
lib/rcp.js           Frame parser and reader commands
lib/hub.js           USB HID or COM port, box logic, cart, payment polling
lib/hidReader.js     USB HID 04D8:033F and 04D8:003F, same framing as RFID Demo
lib/db.js            data/store.json
lib/razorpay.js      Payment links
lib/api.js           REST routes
app/                 React screens
components/          Checkout, inventory, products, sales
```

## REST

- `GET /api/ports` `POST /api/reader` — connect, disconnect, start, stop, demo
- `GET /api/products` `POST /api/products` — create, update, or `{ "action": "delete", "epc" }`
- `POST /api/box` — arm, disarm, mode, demo take
- `POST /api/checkout` — dismiss, retry, or simulate payment
- WebSocket `/ws` — live tags, cart, and payment status
