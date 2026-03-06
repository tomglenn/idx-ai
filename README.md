# iDotMatrix AI Art Generator

A local web application for generating AI art and displaying it on an iDotMatrix 64x64 LED panel, with real-time overlays for clock, weather, Spotify, and sound visualization.

![iDotMatrix AI Art Generator](screenshot.png)

## Features

### Core Features
- **AI Art Generation**: Generate images from text prompts using OpenAI DALL-E 3
- **Web Bluetooth**: Connect to iDotMatrix devices directly from your browser (no drivers needed)
- **Image History**: Browse and re-send previously generated images (20 most recent)
- **Favorites**: Star images to permanently save them beyond the history limit
- **Auto-Connect**: Automatically reconnects to your last paired device on page reload
- **Brightness Control**: Adjustable display brightness (5-100%)

### Overlays
- **Clock**: Pixel-perfect 3×5 font clock overlay with smart sync — updates exactly on minute boundaries
  - Supports 12-hour (AM/PM) and 24-hour formats
  - Positioned at bottom-right corner
- **Weather**: Real-time temperature overlay from your location
  - Automatic location detection
  - Celsius or Fahrenheit units
  - Positioned at bottom-left corner
- **Spotify Now Playing**: Display currently playing track with album art
  - Shows track name and artist in pixel font
  - Marquee scrolling for long track names
  - Album art displayed on device (64×64 pixelated)
  - Positioned at top-left corner
- **Sound Visualizer**: Real-time audio visualization from your microphone
  - Multiple visualization modes: Bars, Radial
  - Color themes: Neon, Warm, Cool, Rainbow
  - Selectable audio input device
  - Overlays on top of any base image

### UI Features
- **Modern Dark Theme**: Clean, polished interface with glass effects and animations
- **Mode Switching**: Toggle between AI Art, Spotify, and Visualizer modes
- **Persistent Settings**: All preferences (clock format, weather unit, visualizer settings, brightness) are saved locally
- **Live Preview**: See exactly what will be sent to the device before it's displayed

## Requirements

- **Go 1.21 or later**
- **OpenAI API key** (for AI art generation)
- **Spotify API credentials** (optional, for Spotify integration):
  - Spotify Client ID
  - Spotify Client Secret
  - Redirect URI must be set to `http://127.0.0.1:8080/api/spotify/callback` in your Spotify app settings
- **Chrome or Edge browser** (Web Bluetooth API support required)
- **iDotMatrix 64x64 LED panel**

## Setup

1. **Clone or download this repository**
   ```bash
   git clone <repository-url>
   cd idx-ai
   ```

2. **Set up environment variables**

   Create a `.env` file in the project root:
   ```bash
   OPENAI_API_KEY=your-openai-api-key-here
   
   # Optional: Spotify integration
   SPOTIFY_CLIENT_ID=your-spotify-client-id
   SPOTIFY_CLIENT_SECRET=your-spotify-client-secret
   ```

   **Note**: The `.env` file is gitignored and will not be committed.

   Alternatively, you can export environment variables:
   ```bash
   export OPENAI_API_KEY="your-api-key-here"
   export SPOTIFY_CLIENT_ID="your-client-id"
   export SPOTIFY_CLIENT_SECRET="your-client-secret"
   ```

3. **Install dependencies**
   ```bash
   go mod download
   ```

4. **Build and run**
   ```bash
   go run main.go
   ```
   
   Or build a binary:
   ```bash
   go build -o idx-ai main.go
   ./idx-ai
   ```
   
   The server will start on `http://localhost:8080` by default. You can specify a different port:
   ```bash
   go run main.go -port 3000
   ```

## Usage

1. **Open the app**: Navigate to `http://localhost:8080` in **Chrome** or **Edge**

2. **Connect to your device**:
   - Click **Scan** — a system Bluetooth picker will appear
   - Select your iDotMatrix panel (e.g. `IDM-C40D33`)
   - The app will auto-connect on future page loads

3. **Generate AI Art**:
   - Enter a text prompt (e.g. "Dark Angels Warhammer Assault Intercessor")
   - Click **Generate** — the image is automatically sent to the device when ready
   - Browse history in the bottom bar to re-send previous images
   - Click the star icon to favorite images you want to keep permanently

4. **Enable Overlays** (in the right sidebar):
   - **Clock**: Toggle the clock overlay, choose 12/24-hour format
   - **Weather**: Toggle weather display, choose Celsius/Fahrenheit
   - **Visualizer**: Toggle sound visualization, select input device, choose mode and theme
   - **Brightness**: Adjust display brightness with the slider

5. **Spotify Integration** (optional):
   - Switch to **Spotify** mode
   - Click **Connect Spotify** to authenticate
   - Currently playing track and album art will display automatically
   - Track name scrolls if it's too long to fit

## How It Works

### BLE Communication

BLE is handled entirely in the browser via the **Web Bluetooth API**:
- **Service**: `000000fa-0000-1000-8000-00805f9b34fb`
- **Write characteristic**: `0000fa02-0000-1000-8000-00805f9b34fb`
- Images are sent as **raw RGB** (64×64×3 = 12,288 bytes) with a 9-byte protocol header per 4,096-byte chunk
- BLE packets are 509 bytes (MTU 512 − 3 ATT header)
- Flow control: all packets except the last per chunk use `writeValueWithoutResponse`; the final packet uses `writeValueWithResponse` as a sync barrier

### Overlay Rendering

All overlays are rendered client-side in JavaScript on the RGB pixel data:
- **Clock**: 3×5 pixel font with semi-transparent dark background, positioned bottom-right
- **Weather**: Temperature text with dark background, positioned bottom-left
- **Spotify**: Track/artist name in pixel font with dark background, positioned top-left. Album art is fetched and pixelated to 64×64
- **Visualizer**: Real-time audio analysis using Web Audio API, rendered as colored bars or radial patterns, blended on top of base images

### Backend

The Go backend handles:
- Serving the web UI (embedded via `go:embed`)
- Proxying OpenAI DALL-E 3 API calls
- Resizing generated images from 1024×1024 to 64×64 (Lanczos)
- Weather API integration (Open-Meteo)
- Spotify OAuth flow and Now Playing API
- Loading API keys from `.env` via godotenv

### State Persistence

All user preferences are saved to browser `localStorage`:
- Image history and favorites
- Last generated prompt and image
- Clock enabled state and format
- Weather enabled state and unit
- Visualizer enabled state, mode, theme, and input device
- Brightness level
- Current mode (AI/Spotify/Visualizer)

## Project Structure

```
idx-ai/
  main.go                    # Entry point, embedded web assets
  .env                       # Environment variables (not committed)
  .gitignore                 # Git ignore rules
  internal/
    server/                  # HTTP server, routes, handlers
      handlers.go            # API endpoints (generate, scan, etc.)
      server.go              # Server setup and routing
      spotify_handlers.go    # Spotify OAuth and API handlers
    openai/                  # DALL-E 3 image generation
    imgproc/                 # Image resizing (Lanczos)
    ble/                     # BLE manager (stub — real BLE is in browser)
    weather/                 # Weather API client (Open-Meteo)
    spotify/                 # Spotify OAuth and API client
  web/
    index.html               # UI structure
    style.css                # Styling and animations
    app.js                   # App logic, overlays, state management
    ble.js                   # Web Bluetooth + iDotMatrix protocol
    visualizer.js            # Sound visualizer (Web Audio API)
```

## Development

The web assets are embedded into the Go binary using `go:embed`. After making changes to HTML/CSS/JS files, you must **restart the server** for changes to take effect.

## License

MIT
