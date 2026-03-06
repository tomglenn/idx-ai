// Web Bluetooth API implementation for iDotMatrix
//
// Protocol matched exactly to working implementation:
//   https://grot.wardbekker.com/static/js/matrix.js

// ─── Configuration (from working implementation) ────────────────────

const SERVICE_UUID = '000000fa-0000-1000-8000-00805f9b34fb';
const WRITE_CHAR_UUID = '0000fa02-0000-1000-8000-00805f9b34fb';
const BLE_PACKET_SIZE = 509;
const MAX_CHUNK_PAYLOAD = 4096;
const HEADER_SIZE = 9;
const IMAGE_SIZE = 64;

const OPTIONAL_SERVICES = [
    SERVICE_UUID,
    0x00fa,
    0xae00,
    '0000ae00-0000-1000-8000-00805f9b34fb',
];
for (let i = 0xAE00; i <= 0xAE3F; i++) OPTIONAL_SERVICES.push(i);
for (let i = 0xFA00; i <= 0xFA0F; i++) OPTIONAL_SERVICES.push(i);
for (let i = 0xFE00; i <= 0xFFFF; i++) OPTIONAL_SERVICES.push(i);

// ─── State ──────────────────────────────────────────────────────────

let bluetoothDevice = null;
let bluetoothServer = null;
let writeChar = null;
let allCharacteristics = [];

// ─── Helpers ────────────────────────────────────────────────────────

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function toHex(data, maxLen = 16) {
    const arr = Array.from(data instanceof Uint8Array ? data : new Uint8Array(data));
    const hex = arr.slice(0, maxLen).map(b => b.toString(16).padStart(2, '0')).join(' ');
    return arr.length > maxLen ? hex + ` ... (${arr.length} total)` : hex;
}

function isWebBluetoothSupported() {
    return navigator && 'bluetooth' in navigator;
}

function isBluetoothConnected() {
    return !!(bluetoothDevice && bluetoothDevice.gatt &&
              bluetoothDevice.gatt.connected && writeChar);
}

function getBluetoothDeviceInfo() {
    if (!isBluetoothConnected()) return null;
    return {
        id: bluetoothDevice.id,
        name: bluetoothDevice.name || 'Unknown',
        address: bluetoothDevice.id,
    };
}

// ─── Connection ─────────────────────────────────────────────────────

// Core connection logic — takes a BluetoothDevice and connects GATT + sets up write char
async function connectDevice(device) {
    bluetoothDevice = device;
    device.addEventListener('gattserverdisconnected', onDisconnected);

    console.log(`[BLE] Connecting to GATT server (${device.name})...`);
    bluetoothServer = await Promise.race([
        device.gatt.connect(),
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Connection timed out (10s) — try toggling Bluetooth off/on')), 10000)
        ),
    ]);

    const service = await bluetoothServer.getPrimaryService(SERVICE_UUID);
    writeChar = await service.getCharacteristic(WRITE_CHAR_UUID);

    // SetDrawMode(1) — sent ONCE on connect (matching working code)
    await writeChar.writeValueWithResponse(new Uint8Array([5, 0, 4, 1, 1]));

    console.log(`[BLE] ✓ Connected to ${device.name}, SetDrawMode(1) sent`);

    return {
        id: device.id,
        name: device.name || 'Unknown Device',
        address: device.id,
        characteristic: writeChar.uuid,
    };
}

// Manual scan: shows system Bluetooth picker
async function scanAndConnect() {
    if (!isWebBluetoothSupported()) {
        throw new Error('Web Bluetooth API is not supported. Use Chrome or Edge.');
    }

    disconnectBluetoothDevice();

    console.log('[BLE] Requesting device...');
    const device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'IDM-' }],
        optionalServices: OPTIONAL_SERVICES,
    });

    console.log(`[BLE] Device selected: ${device.name} (id: ${device.id})`);
    return connectDevice(device);
}

// Auto-connect: tries to reconnect to a previously paired IDM- device
async function autoConnect() {
    if (!isWebBluetoothSupported()) {
        console.log('[BLE] Auto-connect: Web Bluetooth not supported');
        return null;
    }
    if (!navigator.bluetooth.getDevices) {
        console.log('[BLE] Auto-connect: getDevices() not available — enable chrome://flags/#enable-web-bluetooth-new-permissions-backend');
        return null;
    }

    console.log('[BLE] Auto-connect: checking for paired devices...');
    const devices = await navigator.bluetooth.getDevices();
    console.log(`[BLE] Auto-connect: getDevices() returned ${devices.length} device(s)`, devices.map(d => d.name));
    const idmDevices = devices.filter(d => d.name && d.name.startsWith('IDM-'));

    if (idmDevices.length === 0) {
        console.log('[BLE] Auto-connect: no paired IDM- devices found');
        return null;
    }

    for (const device of idmDevices) {
        console.log(`[BLE] Auto-connect: trying ${device.name} (id: ${device.id})...`);
        try {
            // Try watchAdvertisements first (confirms device is nearby)
            if (device.watchAdvertisements) {
                const abortController = new AbortController();
                try {
                    await device.watchAdvertisements({ signal: abortController.signal });
                    const found = await new Promise((resolve) => {
                        const timeout = setTimeout(() => resolve(false), 4000);
                        device.addEventListener('advertisementreceived', () => {
                            clearTimeout(timeout);
                            resolve(true);
                        }, { once: true });
                    });
                    abortController.abort();
                    if (!found) {
                        console.log(`[BLE] Auto-connect: ${device.name} not in range (no advertisement in 4s)`);
                        continue;
                    }
                    console.log(`[BLE] Auto-connect: ${device.name} is nearby`);
                } catch (watchErr) {
                    console.log(`[BLE] Auto-connect: watchAdvertisements not supported, trying direct connect`);
                    try { abortController.abort(); } catch (_) {}
                }
            }

            // Try direct GATT connect
            console.log(`[BLE] Auto-connect: connecting to ${device.name}...`);
            return await connectDevice(device);
        } catch (e) {
            console.log(`[BLE] Auto-connect: ${device.name} failed:`, e.message);
        }
    }

    console.log('[BLE] Auto-connect: no devices could be reached');
    return null;
}

function onDisconnected(event) {
    console.log('[BLE] Device disconnected:', event.target?.name || 'Unknown');
    bluetoothServer = null;
    writeChar = null;
}

function disconnectBluetoothDevice() {
    if (bluetoothDevice && bluetoothDevice.gatt && bluetoothDevice.gatt.connected) {
        try { bluetoothDevice.gatt.disconnect(); } catch (e) { /* ignore */ }
    }
    bluetoothDevice = null;
    bluetoothServer = null;
    writeChar = null;
    allCharacteristics = [];
}

// ─── Image Packet Encoding (from working code lines 1170-1201) ──────
//
// Header format (9 bytes):
//   [0-1]  uint16 LE  packetLen = chunkPayloadSize + HEADER_SIZE
//   [2]    uint8      0x00
//   [3]    uint8      0x00
//   [4]    uint8      0x00 (first chunk) or 0x02 (continuation)
//   [5-8]  uint32 LE  totalPayload (total RGB byte count)

function encodeImagePackets(rgb) {
    const totalPayload = rgb.length;
    let offset = 0;
    let chunkIndex = 0;
    const groups = [];

    while (offset < totalPayload) {
        const remaining = totalPayload - offset;
        const chunkPayloadSize = Math.min(MAX_CHUNK_PAYLOAD, remaining);
        const packetLen = chunkPayloadSize + HEADER_SIZE;

        // Build full chunk: 9-byte header + chunk data
        const fullChunk = new Uint8Array(packetLen);
        fullChunk[0] = packetLen & 0xFF;
        fullChunk[1] = (packetLen >> 8) & 0xFF;
        fullChunk[2] = 0;
        fullChunk[3] = 0;
        fullChunk[4] = chunkIndex > 0 ? 2 : 0;
        fullChunk[5] = totalPayload & 0xFF;
        fullChunk[6] = (totalPayload >> 8) & 0xFF;
        fullChunk[7] = (totalPayload >> 16) & 0xFF;
        fullChunk[8] = (totalPayload >> 24) & 0xFF;
        fullChunk.set(rgb.slice(offset, offset + chunkPayloadSize), HEADER_SIZE);

        // Split into BLE-sized packets
        const packets = [];
        let pOffset = 0;
        while (pOffset < fullChunk.length) {
            const end = Math.min(pOffset + BLE_PACKET_SIZE, fullChunk.length);
            packets.push(fullChunk.slice(pOffset, end));
            pOffset = end;
        }
        groups.push(packets);

        offset += chunkPayloadSize;
        chunkIndex++;
    }

    return groups;
}

// ─── BLE Send (from working code lines 1134-1146) ──────────────────
//
// For each group of BLE packets:
//   - All packets EXCEPT the last: writeValueWithoutResponse (fast)
//   - Last packet: writeValueWithResponse (flow control sync point)

async function sendPacketGroups(groups) {
    // Flatten all packets from all chunks into a single sequence.
    // Only the very last packet uses writeValueWithResponse as a single
    // end-to-end sync point. Everything else is fire-and-forget (fast path).
    // Web Bluetooth guarantees ordering and provides backpressure automatically,
    // so we don't need per-chunk sync points.
    const allPackets = groups.flat();
    for (let i = 0; i < allPackets.length; i++) {
        if (i === allPackets.length - 1) {
            await writeChar.writeValueWithResponse(allPackets[i]);
        } else {
            await writeChar.writeValueWithoutResponse(allPackets[i]);
        }
    }
}

// ─── Image Conversion ──────────────────────────────────────────────

function imageToRGB(imageBlob) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const canvas = document.createElement('canvas');
        canvas.width = IMAGE_SIZE;
        canvas.height = IMAGE_SIZE;
        const ctx = canvas.getContext('2d');

        img.onload = () => {
            ctx.drawImage(img, 0, 0, IMAGE_SIZE, IMAGE_SIZE);
            const imageData = ctx.getImageData(0, 0, IMAGE_SIZE, IMAGE_SIZE);
            const rgb = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * 3);
            for (let i = 0, j = 0; i < imageData.data.length; i += 4, j += 3) {
                rgb[j]     = imageData.data[i];
                rgb[j + 1] = imageData.data[i + 1];
                rgb[j + 2] = imageData.data[i + 2];
            }
            URL.revokeObjectURL(img.src);
            resolve(rgb);
        };

        img.onerror = () => {
            URL.revokeObjectURL(img.src);
            reject(new Error('Failed to load image'));
        };
        img.src = URL.createObjectURL(imageBlob);
    });
}

// ─── Public API ─────────────────────────────────────────────────────

async function sendImageToDevice(imageBlob) {
    if (!isBluetoothConnected()) {
        throw new Error('Not connected to device');
    }

    const rgb = await imageToRGB(imageBlob);
    console.log(`[BLE] RGB: ${rgb.byteLength} bytes`);

    const groups = encodeImagePackets(rgb);
    const totalPackets = groups.reduce((sum, g) => sum + g.length, 0);
    console.log(`[BLE] Sending ${groups.length} chunks, ${totalPackets} BLE packets`);
    console.log(`[BLE] Header[0]: ${toHex(groups[0][0].slice(0, HEADER_SIZE))}`);

    const t0 = performance.now();
    await sendPacketGroups(groups);
    const elapsed = (performance.now() - t0).toFixed(0);

    console.log(`[BLE] ✓ Sent in ${elapsed}ms`);
    return true;
}

async function setBrightness(percent) {
    if (!isBluetoothConnected()) throw new Error('Not connected');

    // Device expects raw 0-100 value (NOT 0-255)
    // Matches reference: writeChar.writeValueWithResponse(new Uint8Array([5, 0, 4, 128, val]))
    const val = Math.max(0, Math.min(100, Math.round(percent)));
    const cmd = new Uint8Array([0x05, 0x00, 0x04, 0x80, val]);
    console.log(`[BLE] Sending brightness ${val}%: ${toHex(cmd)}`);

    await writeChar.writeValueWithResponse(cmd);
    console.log(`[BLE] ✓ Brightness set to ${val}%`);
}

async function testConnection(r = 255, g = 0, b = 0) {
    if (!isBluetoothConnected()) throw new Error('Not connected');

    const rgb = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * 3);
    for (let i = 0; i < rgb.length; i += 3) {
        rgb[i] = r;
        rgb[i + 1] = g;
        rgb[i + 2] = b;
    }

    console.log(`[BLE] Test: solid (${r},${g},${b})...`);
    const groups = encodeImagePackets(rgb);
    const t0 = performance.now();
    await sendPacketGroups(groups);
    console.log(`[BLE] ✓ Test sent in ${(performance.now() - t0).toFixed(0)}ms`);
}

async function runDiagnostic() {
    if (!isBluetoothConnected()) throw new Error('Not connected');
    const results = [];
    results.push(`Write char: ${writeChar.uuid}`);
    results.push('Sending solid red test...');
    try {
        await testConnection(255, 0, 0);
        results.push('✓ Sent successfully');
    } catch (e) {
        results.push(`✗ Error: ${e.message}`);
    }
    return results;
}
