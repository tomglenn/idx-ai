const API_BASE = '/api';
// IMAGE_SIZE is defined in ble.js (= 64)

// ─── State ──────────────────────────────────────────────────────────

let baseImageBlob = null;   // Original AI-generated image (no clock)
let baseRgb = null;         // Raw RGB of base image (64*64*3)
let history = [];
let favorites = [];
let activeHistoryIndex = -1;
let activeTab = 'recents';  // 'recents' | 'favorites'
let clockEnabled = false;
let clockFormat = '24'; // '24' | '12'
let clockTimer = null;
let sending = false;
let brightness = 100;
let currentMode = 'ai';  // 'ai' | 'weather' | 'spotify' | 'visualizer'

// Weather state
let weatherData = null;
let weatherEnabled = false;
let weatherMode = 'overlay'; // 'overlay' | 'fullscreen'
let weatherLocation = null; // { lat, lng } or null for geolocation
let weatherTimer = null;
let weatherUnit = 'C'; // 'C' | 'F'
let visualizerDeviceId = null; // Selected microphone device ID

// Visualizer state
let visualizerEnabled = false;
const visualizerDisplayMode = 'overlay'; // Only overlay mode is supported

// Spotify state
let spotifyConnected = false;
let spotifyNowPlaying = null;
let spotifyPollTimer = null;
let lastSpotifyTrackId = null;
let spotifyMarqueeOffset = 0;
let spotifyMarqueeTimer = null;

// ─── Storage Keys ───────────────────────────────────────────────────

const STORE = {
    HISTORY: 'idx_history',
    FAVORITES: 'idx_favorites',
    PROMPT: 'idx_prompt',
    CLOCK: 'idx_clock',
    BRIGHTNESS: 'idx_brightness',
    MODE: 'idx_mode',
    WEATHER_MODE: 'idx_weather_mode',
};

// ─── 3×5 Pixel Font ────────────────────────────────────────────────

const GLYPHS = {
    '0': [0b111, 0b101, 0b101, 0b101, 0b111],
    '1': [0b010, 0b110, 0b010, 0b010, 0b111],
    '2': [0b111, 0b001, 0b111, 0b100, 0b111],
    '3': [0b111, 0b001, 0b111, 0b001, 0b111],
    '4': [0b101, 0b101, 0b111, 0b001, 0b001],
    '5': [0b111, 0b100, 0b111, 0b001, 0b111],
    '6': [0b111, 0b100, 0b111, 0b101, 0b111],
    '7': [0b111, 0b001, 0b001, 0b001, 0b001],
    '8': [0b111, 0b101, 0b111, 0b101, 0b111],
    '9': [0b111, 0b101, 0b111, 0b001, 0b111],
    ':': [0b000, 0b010, 0b000, 0b010, 0b000],
    'A': [0b111, 0b101, 0b111, 0b101, 0b101],
    'B': [0b110, 0b101, 0b110, 0b101, 0b110],
    'C': [0b111, 0b100, 0b100, 0b100, 0b111],
    'D': [0b110, 0b101, 0b101, 0b101, 0b110],
    'E': [0b111, 0b100, 0b110, 0b100, 0b111],
    'F': [0b111, 0b100, 0b110, 0b100, 0b100],
    'G': [0b111, 0b100, 0b101, 0b101, 0b111],
    'H': [0b101, 0b101, 0b111, 0b101, 0b101],
    'I': [0b111, 0b010, 0b010, 0b010, 0b111],
    'J': [0b111, 0b001, 0b001, 0b101, 0b111],
    'K': [0b101, 0b101, 0b110, 0b101, 0b101],
    'L': [0b100, 0b100, 0b100, 0b100, 0b111],
    'M': [0b101, 0b111, 0b111, 0b101, 0b101],
    'N': [0b101, 0b111, 0b111, 0b111, 0b101],
    'O': [0b111, 0b101, 0b101, 0b101, 0b111],
    'P': [0b110, 0b101, 0b110, 0b100, 0b100],
    'Q': [0b111, 0b101, 0b101, 0b111, 0b011],
    'R': [0b110, 0b101, 0b110, 0b101, 0b101],
    'S': [0b111, 0b100, 0b111, 0b001, 0b111],
    'T': [0b111, 0b010, 0b010, 0b010, 0b010],
    'U': [0b101, 0b101, 0b101, 0b101, 0b111],
    'V': [0b101, 0b101, 0b101, 0b101, 0b010],
    'W': [0b101, 0b101, 0b111, 0b111, 0b101],
    'X': [0b101, 0b101, 0b010, 0b101, 0b101],
    'Y': [0b101, 0b101, 0b010, 0b010, 0b010],
    'Z': [0b111, 0b001, 0b010, 0b100, 0b111],
    ' ': [0b000, 0b000, 0b000, 0b000, 0b000], // Space
    '.': [0b000, 0b000, 0b000, 0b000, 0b010], // Period
    '-': [0b000, 0b000, 0b111, 0b000, 0b000], // Hyphen
    "'": [0b010, 0b010, 0b000, 0b000, 0b000], // Apostrophe
};

// ─── Persistence ────────────────────────────────────────────────────

function saveState() {
    try {
        const historyData = history.map(h => ({
            dataUrl: h.dataUrl,
            prompt: h.prompt,
            timestamp: h.timestamp,
        }));
        const favData = favorites.map(f => ({
            dataUrl: f.dataUrl,
            prompt: f.prompt,
            timestamp: f.timestamp,
        }));
        localStorage.setItem(STORE.HISTORY, JSON.stringify(historyData));
        localStorage.setItem(STORE.FAVORITES, JSON.stringify(favData));
        localStorage.setItem(STORE.PROMPT, document.getElementById('prompt-input').value);
        localStorage.setItem(STORE.CLOCK, JSON.stringify(clockEnabled));
        localStorage.setItem('idx_clock_format', clockFormat);
        localStorage.setItem(STORE.BRIGHTNESS, JSON.stringify(brightness));
        localStorage.setItem(STORE.MODE, currentMode);
        localStorage.setItem(STORE.WEATHER_MODE, weatherMode);
        localStorage.setItem('idx_weather_enabled', JSON.stringify(weatherEnabled));
        localStorage.setItem('idx_weather_unit', weatherUnit);
        localStorage.setItem('idx_visualizer_enabled', JSON.stringify(visualizerEnabled));
        // visualizerDisplayMode is always 'overlay', no need to persist
        localStorage.setItem('idx_visualizer_device_id', visualizerDeviceId || '');
    } catch (e) {
        console.warn('[App] Failed to save state:', e.message);
    }
}

function loadState() {
    try {
        const savedPrompt = localStorage.getItem(STORE.PROMPT);
        if (savedPrompt != null) {
            const promptInput = document.getElementById('prompt-input');
            if (promptInput) promptInput.value = savedPrompt;
        }

        const savedClock = localStorage.getItem(STORE.CLOCK);
        if (savedClock != null) {
            clockEnabled = JSON.parse(savedClock);
            const clockCheckbox = document.getElementById('clock-enabled');
            if (clockCheckbox) clockCheckbox.checked = clockEnabled;
        }

        const savedClockFormat = localStorage.getItem('idx_clock_format');
        if (savedClockFormat) {
            clockFormat = savedClockFormat;
            const formatRadio = document.querySelector(`input[name="clock-format"][value="${clockFormat}"]`);
            if (formatRadio) formatRadio.checked = true;
        }

        const savedBrightness = localStorage.getItem(STORE.BRIGHTNESS);
        if (savedBrightness != null) {
            brightness = JSON.parse(savedBrightness);
            const brightnessSlider = document.getElementById('brightness-slider');
            const brightnessValue = document.getElementById('brightness-value');
            if (brightnessSlider) brightnessSlider.value = brightness;
            if (brightnessValue) brightnessValue.textContent = `${brightness}%`;
        }

        const savedHistory = localStorage.getItem(STORE.HISTORY);
        if (savedHistory) {
            try {
                history = JSON.parse(savedHistory);
                console.log(`[App] Loaded ${history.length} history items`);
            } catch (e) {
                console.warn('[App] Failed to parse history:', e.message);
                history = [];
            }
        } else {
            console.log('[App] No saved history found');
        }

        const savedFavorites = localStorage.getItem(STORE.FAVORITES);
        if (savedFavorites) {
            try {
                favorites = JSON.parse(savedFavorites);
                console.log(`[App] Loaded ${favorites.length} favorites`);
            } catch (e) {
                console.warn('[App] Failed to parse favorites:', e.message);
                favorites = [];
            }
        } else {
            console.log('[App] No saved favorites found');
        }

        const savedWeatherMode = localStorage.getItem(STORE.WEATHER_MODE);
        if (savedWeatherMode) {
            weatherMode = savedWeatherMode;
            // Update radio buttons
            document.querySelectorAll('input[name="weather-mode"]').forEach(radio => {
                radio.checked = radio.value === weatherMode;
            });
        }

        renderHistory();
    } catch (e) {
        console.error('[App] Failed to load state:', e);
        // Ensure arrays are initialized even on error
        if (!history) history = [];
        if (!favorites) favorites = [];
    }
}

function dataURLToBlob(dataUrl) {
    const parts = dataUrl.split(',');
    const match = parts[0].match(/:(.*?);/);
    const mime = match ? match[1] : 'image/png';
    const b64 = atob(parts[1]);
    const arr = new Uint8Array(b64.length);
    for (let i = 0; i < b64.length; i++) arr[i] = b64.charCodeAt(i);
    return new Blob([arr], { type: mime });
}

function blobToDataURL(blob) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
    });
}

// ─── Spotify Text Overlay ────────────────────────────────────────────

function applySpotifyTextOverlay(rgb) {
    if (currentMode !== 'spotify' || !spotifyNowPlaying || !spotifyNowPlaying.playing) {
        return rgb;
    }

    const data = new Uint8Array(rgb);
    const glyphWidth = 3;
    const glyphHeight = 5;
    const spacing = 1;
    const lineSpacing = 7; // Space between lines
    
    // Get track name and artist
    let trackName = spotifyNowPlaying.trackName || '';
    let artistName = spotifyNowPlaying.artistName || '';
    
    // Calculate max chars that fit on screen (~18 chars for 64px width)
    const maxChars = 18;
    const trackNameFull = trackName;
    const artistNameFull = artistName;
    
    // Check if track name needs scrolling
    const trackNeedsScroll = trackName.length > maxChars;
    const artistNeedsScroll = artistName.length > maxChars;
    
    // Position at top-left (clock is bottom-right, weather is bottom-left)
    const startX = 2;
    const startY = 2;
    
    // Helper to calculate character width
    const charWidth = (ch) => {
        return GLYPHS[ch.toUpperCase()] ? glyphWidth + spacing : glyphWidth + spacing;
    };
    
    // Helper to calculate total string width
    const calculateWidth = (str) => {
        let width = 0;
        for (const ch of str) {
            width += charWidth(ch);
        }
        return width - spacing; // Remove last spacing
    };
    
    // Helper to get visible substring for marquee
    const getVisibleText = (str, maxWidth, offset) => {
        if (!str) return '';
        const fullWidth = calculateWidth(str);
        if (fullWidth <= maxWidth) return str; // Fits, no scrolling needed
        
        // Find how many characters fit in maxWidth
        let visibleChars = 0;
        let currentWidth = 0;
        for (let i = 0; i < str.length; i++) {
            const w = charWidth(str[i]);
            if (currentWidth + w > maxWidth) break;
            currentWidth += w;
            visibleChars++;
        }
        
        // Get the substring starting from offset (in pixels, convert to character index)
        // Offset is in pixels, we need to find which character that corresponds to
        let pixelOffset = 0;
        let startIdx = 0;
        for (let i = 0; i < str.length; i++) {
            const w = charWidth(str[i]);
            if (pixelOffset + w > offset) {
                startIdx = i;
                break;
            }
            pixelOffset += w;
            startIdx = i + 1;
        }
        
        // Get visible portion starting from startIdx, constrained to maxWidth
        let visibleWidth = 0;
        let endIdx = startIdx;
        for (let i = startIdx; i < str.length; i++) {
            const w = charWidth(str[i]);
            if (visibleWidth + w > maxWidth) break;
            visibleWidth += w;
            endIdx = i + 1;
        }
        
        return str.substring(startIdx, endIdx);
    };
    
    // Dark overlay has 1px margin on all sides, text has 1px padding inside overlay
    // Overlay: startX-1 to startX+maxWidth+1 (1px margin on each side)
    // Text: startX to startX+maxWidth (1px padding inside overlay on each side)
    // So textMaxWidth = IMAGE_SIZE - startX - 2 (1px padding right + 1px margin right)
    const textStartX = startX; // 1px padding from overlay left edge (overlay starts at startX - 1)
    const textMaxWidth = IMAGE_SIZE - startX - 2; // 1px padding right + 1px margin right
    const trackVisible = getVisibleText(trackNameFull, textMaxWidth, spotifyMarqueeOffset);
    const artistVisible = getVisibleText(artistNameFull, textMaxWidth, 0); // Artist doesn't scroll for now
    
    // Calculate dimensions for background
    const trackWidth = calculateWidth(trackVisible);
    const artistWidth = calculateWidth(artistVisible);
    const maxWidth = Math.max(trackWidth, artistWidth);
    const totalHeight = (trackVisible ? lineSpacing : 0) + (artistVisible ? glyphHeight : 0);
    
    // Draw dark background for entire text area
    // Background: startX-1 to startX+maxWidth+1 (1px margin on each side)
    // When text is at max width, background should extend exactly to IMAGE_SIZE-1 (1px right margin)
    // Check if text is at or near maximum width (within 2px to account for rounding)
    const isMaxed = (maxWidth >= textMaxWidth - 2);
    const bgRight = isMaxed ? IMAGE_SIZE - 1 : Math.min(startX + maxWidth + 1, IMAGE_SIZE - 1);
    const bgWidth = bgRight - (startX - 1);
    
    for (let dy = -1; dy <= totalHeight; dy++) {
        for (let dx = 0; dx < bgWidth; dx++) {
            const px = startX - 1 + dx;
            const py = startY + dy;
            if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
            const idx = (py * IMAGE_SIZE + px) * 3;
            data[idx] = data[idx] >> 2;
            data[idx + 1] = data[idx + 1] >> 2;
            data[idx + 2] = data[idx + 2] >> 2;
        }
    }
    
    // Helper function to render a string (with 1px padding inside overlay)
    const renderString = (str, yPos) => {
        let cursorX = textStartX; // Start with 1px padding from overlay left edge
        for (const ch of str) {
            const upperCh = ch.toUpperCase();
            const rows = GLYPHS[upperCh];
            if (!rows) {
                cursorX += glyphWidth + spacing;
                continue;
            }
            
            // Draw glyph in white
            for (let row = 0; row < rows.length; row++) {
                for (let col = 0; col < glyphWidth; col++) {
                    if (rows[row] & (1 << (glyphWidth - 1 - col))) {
                        const px = cursorX + col;
                        const py = yPos + row;
                        if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
                        const idx = (py * IMAGE_SIZE + px) * 3;
                        data[idx] = 255;
                        data[idx + 1] = 255;
                        data[idx + 2] = 255;
                    }
                }
            }
            cursorX += glyphWidth + spacing;
        }
    };
    
    // Render track name on first line (with scrolling if needed)
    if (trackVisible) {
        renderString(trackVisible, startY);
    }
    
    // Render artist name on second line
    if (artistVisible) {
        renderString(artistVisible, startY + lineSpacing);
    }
    
    return data;
}

// Start/stop marquee scrolling for Spotify track names
function startSpotifyMarquee() {
    stopSpotifyMarquee();
    if (currentMode !== 'spotify' || !spotifyNowPlaying || !spotifyNowPlaying.playing) return;
    
    const trackName = spotifyNowPlaying.trackName || '';
    const startX = 2;
    const maxDisplayWidth = IMAGE_SIZE - startX - 1; // 1px margin on right
    const fullWidth = calculateTextWidth(trackName);
    
    if (fullWidth <= maxDisplayWidth) return; // No scrolling needed
    
    spotifyMarqueeOffset = 0;
    spotifyMarqueeTimer = setInterval(() => {
        spotifyMarqueeOffset += 1; // Scroll 1 pixel at a time
        const maxOffset = fullWidth - maxDisplayWidth;
        if (spotifyMarqueeOffset >= maxOffset) {
            spotifyMarqueeOffset = 0; // Loop back
        }
        if (currentMode === 'spotify') {
            updatePreview();
            if (isBluetoothConnected()) {
                sendCurrentImage();
            }
        }
    }, 200); // Update every 200ms for smooth scrolling
}

function stopSpotifyMarquee() {
    if (spotifyMarqueeTimer) {
        clearInterval(spotifyMarqueeTimer);
        spotifyMarqueeTimer = null;
    }
    spotifyMarqueeOffset = 0;
}

function calculateTextWidth(str) {
    if (!str) return 0;
    let width = 0;
    const glyphWidth = 3;
    const spacing = 1;
    for (const ch of str) {
        if (GLYPHS[ch.toUpperCase()]) {
            width += glyphWidth + spacing;
        } else {
            width += glyphWidth + spacing;
        }
    }
    return width - spacing;
}

// ─── Visualizer Overlay ────────────────────────────────────────────

function applyVisualizerOverlay(rgb) {
    if (!visualizerEnabled) return rgb;
    if (typeof window !== 'undefined' && typeof window.getCurrentVisualizerFrame === 'function') {
        const vizFrame = window.getCurrentVisualizerFrame();
        if (!vizFrame) {
            return rgb;
        }
        
        // Blend visualizer on top of base image
        // Where visualizer has content, lerp towards the visualizer color based on its brightness
        // Where visualizer is black, keep original pixel unchanged
        const data = new Uint8Array(rgb);
        for (let i = 0; i < data.length; i += 3) {
            const vr = vizFrame[i], vg = vizFrame[i + 1], vb = vizFrame[i + 2];
            if (vr > 0 || vg > 0 || vb > 0) {
                // Use the brightest channel to determine blend strength (0..1)
                const intensity = Math.max(vr, vg, vb) / 255;
                // Boost the blend so visualizer colors are more opaque
                const alpha = Math.min(1, intensity * 1.8);
                data[i]     = Math.round(data[i]     * (1 - alpha) + vr * alpha);
                data[i + 1] = Math.round(data[i + 1] * (1 - alpha) + vg * alpha);
                data[i + 2] = Math.round(data[i + 2] * (1 - alpha) + vb * alpha);
            }
        }
        return data;
    }
    return rgb;
}

// ─── Clock Overlay ──────────────────────────────────────────────────

function applyClockOverlay(rgb) {
    if (!clockEnabled) return rgb;

    const data = new Uint8Array(rgb);
    const now = new Date();
    let hours = now.getHours();
    let timeStr;
    
    if (clockFormat === '12') {
        const period = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12;
        if (hours === 0) hours = 12;
        timeStr = String(hours).padStart(2, '0') + ':' +
                  String(now.getMinutes()).padStart(2, '0') + period;
    } else {
        timeStr = String(hours).padStart(2, '0') + ':' +
                  String(now.getMinutes()).padStart(2, '0');
    }
    const glyphWidth = 3;
    const glyphHeight = 5;
    const spacing = 1;
    const totalWidth = timeStr.length * (glyphWidth + spacing) - spacing;
    const startX = IMAGE_SIZE - totalWidth - 2;
    const startY = IMAGE_SIZE - glyphHeight - 2;

    // Dark background padding
    for (let dy = -1; dy <= glyphHeight; dy++) {
        for (let dx = -1; dx <= totalWidth; dx++) {
            const px = startX + dx;
            const py = startY + dy;
            if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
            const idx = (py * IMAGE_SIZE + px) * 3;
            data[idx]     = data[idx]     >> 2;
            data[idx + 1] = data[idx + 1] >> 2;
            data[idx + 2] = data[idx + 2] >> 2;
        }
    }

    // Draw glyphs in white
    let cursorX = startX;
    for (const ch of timeStr) {
        const rows = GLYPHS[ch];
        if (!rows) continue;
        for (let row = 0; row < rows.length; row++) {
            for (let col = 0; col < glyphWidth; col++) {
                if (rows[row] & (1 << (glyphWidth - 1 - col))) {
                    const px = cursorX + col;
                    const py = startY + row;
                    if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
                    const idx = (py * IMAGE_SIZE + px) * 3;
                    data[idx]     = 255;
                    data[idx + 1] = 255;
                    data[idx + 2] = 255;
                }
            }
        }
        cursorX += glyphWidth + spacing;
    }

    return data;
}

// ─── Weather Icons (8x8 pixel sprites) ──────────────────────────────

const WEATHER_ICONS = {
    sun: [
        0b00011000,
        0b00111100,
        0b01111110,
        0b11111111,
        0b11111111,
        0b01111110,
        0b00111100,
        0b00011000,
    ],
    cloud_sun: [
        0b00011000,
        0b00111100,
        0b01111110,
        0b11111111,
        0b11111111,
        0b01111110,
        0b00111100,
        0b00011000,
    ],
    cloud: [
        0b00000000,
        0b00111100,
        0b01111110,
        0b11111111,
        0b11111111,
        0b01111110,
        0b00111100,
        0b00000000,
    ],
    cloud_rain: [
        0b00000000,
        0b00111100,
        0b01111110,
        0b11111111,
        0b11111111,
        0b01111110,
        0b00111100,
        0b00000000,
    ],
    cloud_drizzle: [
        0b00000000,
        0b00111100,
        0b01111110,
        0b11111111,
        0b11111111,
        0b01111110,
        0b00111100,
        0b00000000,
    ],
    snow: [
        0b00100100,  // Snowflake pattern
        0b01011010,
        0b00100100,
        0b01011010,
        0b00100100,
        0b01011010,
        0b00100100,
        0b00000000,
    ],
    storm: [  // cloud_lightning -> storm
        0b00000000,
        0b00111100,
        0b01111110,
        0b11111111,
        0b11111111,
        0b01111110,
        0b00111100,
        0b00000000,
    ],
    cloud_lightning: [  // Lightning bolt
        0b00000000,
        0b00010000,
        0b00110000,
        0b01111100,
        0b00111000,
        0b00011000,
        0b00010000,
        0b00000000,
    ],
    fog: [
        0b00000000,
        0b00000000,
        0b11111111,
        0b00000000,
        0b11111111,
        0b00000000,
        0b11111111,
        0b00000000,
    ],
};

// Weather state variables moved to top of file

// ─── Weather Rendering ────────────────────────────────────────────────

function renderWeatherOverlay(rgb) {
    if (!weatherData || !weatherEnabled || weatherMode !== 'overlay') return rgb;

    const data = new Uint8Array(rgb);
    // Convert temperature based on unit
    let temp = weatherData.temperature;
    if (weatherUnit === 'F') {
        temp = (temp * 9/5) + 32;
    }
    const tempNum = Math.round(temp).toString();
    const glyphWidth = 3;
    const glyphHeight = 5;
    const spacing = 1;
    
    // Calculate where content actually ends (we'll calculate this after drawing, but need it for background)
    // This is just for tempTextWidth calculation - we'll recalculate properly below
    let tempTextWidth = 0;
    for (const ch of tempNum) {
        tempTextWidth += glyphWidth + spacing;
    }
    tempTextWidth -= spacing; // Remove last spacing after numbers
    tempTextWidth += 2; // Add space for 2x2 dot
    
    // Position at bottom-left, vertically aligned with clock (same Y position)
    const startX = 2;
    const startY = IMAGE_SIZE - glyphHeight - 2; // Same Y as clock for consistency
    
    // Temperature text position (1px padding inside overlay)
    const tempX = startX; // 1px padding from overlay left edge (overlay starts at startX - 1)
    const tempY = startY;
    
    // Calculate where content actually ends
    // After drawing numbers, cursorX will be at: startX + (sum of glyphWidth + spacing for each char) - spacing
    // Then dot is drawn starting at cursorX and extends 2px to the right
    // So we need to calculate the actual end position
    let numbersWidth = 0;
    for (const ch of tempNum) {
        numbersWidth += glyphWidth + spacing;
    }
    numbersWidth -= spacing; // Remove last spacing after numbers
    const dotStartX = startX + numbersWidth;
    const contentEndX = dotStartX + 2; // Dot is 2px wide
    
    // Background: startX - 1 to contentEndX + 1 (1px margin + 1px padding + content + 1px padding + 1px margin)
    const bgLeft = startX - 1;
    const bgRight = contentEndX + 1; // 1px padding after content
    const bgWidth = bgRight - bgLeft;
    const totalHeight = glyphHeight; // Same height as text
    
    // Draw dark background (same darkness as clock and spotify overlays)
    // Background has 1px margin on all sides, 1px padding inside
    // Draw from bgLeft to bgRight inclusive
    for (let dy = -1; dy <= totalHeight; dy++) {
        for (let dx = 0; dx <= bgWidth; dx++) {
            const px = bgLeft + dx;
            const py = startY + dy;
            if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
            const idx = (py * IMAGE_SIZE + px) * 3;
            data[idx] = data[idx] >> 2;
            data[idx + 1] = data[idx + 1] >> 2;
            data[idx + 2] = data[idx + 2] >> 2;
        }
    }

    // Draw temperature (numbers + dot for degrees)
    let cursorX = tempX;
    for (const ch of tempNum) {
        const rows = GLYPHS[ch];
        if (!rows) continue;
        for (let row = 0; row < rows.length; row++) {
            for (let col = 0; col < glyphWidth; col++) {
                if (rows[row] & (1 << (glyphWidth - 1 - col))) {
                    const px = cursorX + col;
                    const py = tempY + row;
                    if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
                    const idx = (py * IMAGE_SIZE + px) * 3;
                    data[idx] = 255;
                    data[idx + 1] = 255;
                    data[idx + 2] = 255;
                }
            }
        }
        cursorX += glyphWidth + spacing;
    }
    
    // Draw small dot for degrees symbol (2x2 pixels, positioned after last digit, slightly above center)
    const dotX = cursorX;
    const dotY = tempY + 1; // Slightly below top for better visibility
    if (dotX < IMAGE_SIZE && dotY < IMAGE_SIZE) {
        // Draw a small 2x2 dot
        for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
                const px = dotX + dx;
                const py = dotY + dy;
                if (px < IMAGE_SIZE && py < IMAGE_SIZE) {
                    const dotIdx = (py * IMAGE_SIZE + px) * 3;
                    data[dotIdx] = 255;
                    data[dotIdx + 1] = 255;
                    data[dotIdx + 2] = 255;
                }
            }
        }
    }

    return data;
}

function renderWeatherFullscreen() {
    if (!weatherData || weatherMode !== 'fullscreen') return null;

    const rgb = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * 3);
    
    // Background color based on temperature
    const temp = weatherData.temperature;
    let bgR, bgG, bgB;
    if (temp < 0) {
        // Cold - blue
        bgR = 0; bgG = 50; bgB = 150;
    } else if (temp < 10) {
        // Cool - light blue
        bgR = 50; bgG = 100; bgB = 200;
    } else if (temp < 20) {
        // Mild - green
        bgR = 50; bgG = 150; bgB = 100;
    } else if (temp < 30) {
        // Warm - orange
        bgR = 200; bgG = 150; bgB = 50;
    } else {
        // Hot - red
        bgR = 200; bgG = 50; bgB = 50;
    }

    // Fill background
    for (let i = 0; i < rgb.length; i += 3) {
        rgb[i] = bgR;
        rgb[i + 1] = bgG;
        rgb[i + 2] = bgB;
    }

    // Draw icon centered
    const icon = WEATHER_ICONS[weatherData.icon] || WEATHER_ICONS.cloud;
    const iconSize = 16;
    const iconX = (IMAGE_SIZE - iconSize) / 2;
    const iconY = 12;

    for (let row = 0; row < iconSize; row++) {
        for (let col = 0; col < iconSize; col++) {
            const srcRow = Math.floor((row / iconSize) * 8);
            const srcCol = Math.floor((col / iconSize) * 8);
            if (icon[srcRow] & (1 << (7 - srcCol))) {
                const px = iconX + col;
                const py = iconY + row;
                if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
                const idx = (py * IMAGE_SIZE + px) * 3;
                rgb[idx] = 255;
                rgb[idx + 1] = weatherData.icon === 'sun' ? 200 : 255;
                rgb[idx + 2] = weatherData.icon === 'sun' ? 0 : 255;
            }
        }
    }

    // Draw temperature below icon
    const tempStr = Math.round(weatherData.temperature).toString() + '°';
    const tempWidth = tempStr.length * 4;
    const tempX = (IMAGE_SIZE - tempWidth) / 2;
    const tempY = iconY + iconSize + 8;
    let cursorX = tempX;
    for (const ch of tempStr) {
        if (ch === '°') continue;
        const rows = GLYPHS[ch];
        if (!rows) continue;
        for (let row = 0; row < rows.length; row++) {
            for (let col = 0; col < 3; col++) {
                if (rows[row] & (1 << (2 - col))) {
                    const px = cursorX + col;
                    const py = tempY + row;
                    if (px < 0 || px >= IMAGE_SIZE || py < 0 || py >= IMAGE_SIZE) continue;
                    const idx = (py * IMAGE_SIZE + px) * 3;
                    rgb[idx] = 255;
                    rgb[idx + 1] = 255;
                    rgb[idx + 2] = 255;
                }
            }
        }
        cursorX += 4;
    }

    return rgb;
}

// ─── Weather API ─────────────────────────────────────────────────────

async function loadWeather() {
    if (!weatherEnabled) return;
    
    let lat, lng;

    if (weatherLocation) {
        lat = weatherLocation.lat;
        lng = weatherLocation.lng;
    } else {
        // Try to get from localStorage first
        const savedLoc = localStorage.getItem('idx_weather_location');
        if (savedLoc) {
            try {
                const loc = JSON.parse(savedLoc);
                lat = loc.lat;
                lng = loc.lng;
            } catch (e) {
                // Invalid saved location, try geolocation
            }
        }

        if (!lat || !lng) {
            // Use browser geolocation
            try {
                const position = await new Promise((resolve, reject) => {
                    navigator.geolocation.getCurrentPosition(resolve, reject);
                });
                lat = position.coords.latitude;
                lng = position.coords.longitude;
                // Save for next time
                localStorage.setItem('idx_weather_location', JSON.stringify({ lat, lng }));
            } catch (e) {
                console.warn('[App] Geolocation failed:', e.message);
                weatherData = null;
                return;
            }
        }
    }

    try {
        const response = await fetch(`${API_BASE}/weather?lat=${lat}&lng=${lng}`);
        if (!response.ok) throw new Error('Weather fetch failed');
        
        weatherData = await response.json();
        console.log('[App] Weather loaded:', weatherData);
    } catch (error) {
        console.error('[App] Weather load error:', error);
        weatherData = null;
    }
}

function updateWeatherDisplay() {
    // Weather display is now handled by overlay rendering, no UI element needed
    if (!weatherData) return;
    console.log('[App] Weather updated:', weatherData);
}

function renderWeather() {
    if (!weatherEnabled) return;
    
    if (weatherMode === 'fullscreen') {
        const rgb = renderWeatherFullscreen();
        if (rgb) {
            baseRgb = rgb;
            updatePreview();
            if (isBluetoothConnected()) {
                sendCurrentImage();
            }
        }
    } else {
        // Overlay mode - render on top of existing image or create blank
        if (!baseRgb) {
            // Create a simple gradient background
            baseRgb = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * 3);
            for (let i = 0; i < baseRgb.length; i += 3) {
                baseRgb[i] = 20;
                baseRgb[i + 1] = 20;
                baseRgb[i + 2] = 30;
            }
        }
        updatePreview();
        if (isBluetoothConnected()) {
            sendCurrentImage();
        }
    }
}

// ─── Image Conversion Helpers ───────────────────────────────────────

function blobToRGB(blob) {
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
        img.src = URL.createObjectURL(blob);
    });
}

function drawPreview(rgb) {
    const canvas = document.getElementById('preview-canvas');
    const ctx = canvas.getContext('2d');
    const imageData = ctx.createImageData(IMAGE_SIZE, IMAGE_SIZE);
    for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
        imageData.data[j]     = rgb[i];
        imageData.data[j + 1] = rgb[i + 1];
        imageData.data[j + 2] = rgb[i + 2];
        imageData.data[j + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
    canvas.style.display = 'block';
    document.getElementById('preview-placeholder').style.display = 'none';
    document.getElementById('preview-wrapper').classList.add('has-image');
}

function updatePreview() {
    let displayRgb = baseRgb;
    if (!displayRgb) return;
    
    // Apply visualizer overlay if enabled - BEFORE text overlays
    if (visualizerEnabled) {
        displayRgb = applyVisualizerOverlay(displayRgb);
    }
    
    // Apply text overlays (always on top): Spotify, Weather, Clock
    displayRgb = applySpotifyTextOverlay(displayRgb);
    if (weatherEnabled && weatherMode === 'overlay') {
        displayRgb = renderWeatherOverlay(displayRgb);
    }
    displayRgb = applyClockOverlay(displayRgb);
    
    drawPreview(displayRgb);
}

// ─── Send Image with Clock Overlay ──────────────────────────────────

async function sendCurrentImage() {
    if (!isBluetoothConnected() || sending) return;
    
    let rgbToSend = baseRgb;
    if (!rgbToSend) return;

    sending = true;

    try {
        // Apply visualizer overlay if enabled - BEFORE text overlays
        let sendRgb = rgbToSend;
        if (visualizerEnabled) {
            sendRgb = applyVisualizerOverlay(sendRgb);
        }
        
        // Apply text overlays (always on top): Spotify, Weather, Clock
        sendRgb = applySpotifyTextOverlay(sendRgb);
        if (weatherEnabled && weatherMode === 'overlay') {
            sendRgb = renderWeatherOverlay(sendRgb);
        }
        sendRgb = applyClockOverlay(sendRgb);
        updatePreview();

        console.log(`[App] Sending ${sendRgb.byteLength}B RGB...`);
        const groups = encodeImagePackets(sendRgb);
        const totalPackets = groups.reduce((sum, g) => sum + g.length, 0);
        console.log(`[App] ${groups.length} chunks, ${totalPackets} BLE packets`);

        const t0 = performance.now();
        await sendPacketGroups(groups);
        const elapsed = (performance.now() - t0).toFixed(0);

        console.log(`[App] ✓ Sent in ${elapsed}ms`);
        updateDeviceStatus(`Sent! (${elapsed}ms)`, 'connected');
    } catch (error) {
        console.error('[App] Send error:', error);
        updateDeviceStatus(`Send error: ${error.message}`, 'error');
    } finally {
        sending = false;
    }
}

// ─── Send Brightness ────────────────────────────────────────────────

let brightnessDebounceTimer = null;

async function sendBrightness() {
    // No `sending` guard — brightness is a tiny 5-byte command that shouldn't
    // block or be blocked by image sends.  Matches reference implementation.
    if (!isBluetoothConnected()) return;

    try {
        await setBrightness(brightness);
        console.log(`[App] ✓ Brightness set to ${brightness}%`);
        updateDeviceStatus(`Brightness: ${brightness}%`, 'connected');
    } catch (err) {
        console.warn('[App] Brightness send failed:', err.message);
        // Don't show error in status — transient BLE contention is expected
    }
}

function sendBrightnessDebounced() {
    if (brightnessDebounceTimer) clearTimeout(brightnessDebounceTimer);
    brightnessDebounceTimer = setTimeout(() => sendBrightness(), 200);
}

// ─── Clock Smart Sync ───────────────────────────────────────────────

function msUntilNextMinute() {
    const now = new Date();
    return (60 - now.getSeconds()) * 1000 - now.getMilliseconds();
}

function scheduleNextClockTick() {
    if (!clockEnabled) return;

    const delay = msUntilNextMinute();
    console.log(`[App] Clock: next tick in ${(delay / 1000).toFixed(1)}s`);

    clockTimer = setTimeout(async () => {
        updatePreview();
        if (!sending && baseRgb && isBluetoothConnected()) {
            console.log('[App] Clock tick — sending update');
            await sendCurrentImage();
        }
        scheduleNextClockTick();
    }, delay);
}

function startClockTimer() {
    stopClockTimer();
    if (!clockEnabled) return;
    console.log('[App] Clock smart sync started');
    scheduleNextClockTick();
}

function stopClockTimer() {
    if (clockTimer) {
        console.log('[App] Clock timer stopped');
        clearTimeout(clockTimer);
        clockTimer = null;
    }
}

// ─── Device Status ──────────────────────────────────────────────────

function updateDeviceStatus(text, state) {
    const pill = document.getElementById('device-status-indicator');
    const textEl = document.getElementById('device-status-text');
    textEl.textContent = text;
    pill.className = 'status-pill' + (state ? ` ${state}` : '');
}

function showConnected(deviceInfo) {
    updateDeviceStatus(deviceInfo.name, 'connected');
}

// ─── Favorites ──────────────────────────────────────────────────────

function isFavorited(dataUrl) {
    return favorites.some(f => f.dataUrl === dataUrl);
}

function updateFavButton() {
    const btn = document.getElementById('fav-btn');
    if (!baseImageBlob) {
        btn.disabled = true;
        btn.classList.remove('favorited');
        btn.title = 'Add to favorites';
        return;
    }
    btn.disabled = false;
    // Check current image against favorites
    const currentItem = getCurrentImageItem();
    if (currentItem && isFavorited(currentItem.dataUrl)) {
        btn.classList.add('favorited');
        btn.title = 'Remove from favorites';
    } else {
        btn.classList.remove('favorited');
        btn.title = 'Add to favorites';
    }
}

function getCurrentImageItem() {
    // If viewing recents tab
    if (activeTab === 'recents' && activeHistoryIndex >= 0 && activeHistoryIndex < history.length) {
        return history[activeHistoryIndex];
    }
    // If viewing favorites tab
    if (activeTab === 'favorites' && activeHistoryIndex >= 0 && activeHistoryIndex < favorites.length) {
        return favorites[activeHistoryIndex];
    }
    // Fallback: find in history by checking most recent
    if (history.length > 0 && activeHistoryIndex === 0) {
        return history[0];
    }
    return null;
}

function toggleFavorite() {
    const item = getCurrentImageItem();
    if (!item) return;

    const idx = favorites.findIndex(f => f.dataUrl === item.dataUrl);
    if (idx >= 0) {
        // Remove from favorites
        favorites.splice(idx, 1);
    } else {
        // Add to favorites
        favorites.unshift({
            dataUrl: item.dataUrl,
            prompt: item.prompt,
            timestamp: item.timestamp || Date.now(),
        });
    }
    updateFavButton();
    renderHistory();
    saveState();
}

// ─── History ────────────────────────────────────────────────────────

async function addToHistory(blob, prompt) {
    const dataUrl = await blobToDataURL(blob);
    history.unshift({
        dataUrl,
        prompt,
        timestamp: Date.now(),
    });
    if (history.length > 20) history.pop();
    activeTab = 'recents';
    activeHistoryIndex = 0;
    renderHistory();
    updateFavButton();
    saveState();
}

function renderHistory() {
    const list = document.getElementById('history-list');
    const bar = document.getElementById('history-bar');
    const countEl = document.getElementById('history-count');

    list.innerHTML = '';

    // Update tab button styles
    document.getElementById('tab-recents').classList.toggle('active', activeTab === 'recents');
    document.getElementById('tab-favorites').classList.toggle('active', activeTab === 'favorites');

    const items = activeTab === 'recents' ? history : favorites;
    const hasAny = history.length > 0 || favorites.length > 0;

    if (!hasAny) {
        bar.classList.add('empty');
        document.body.classList.remove('has-history');
        return;
    }

    bar.classList.remove('empty');
    document.body.classList.add('has-history');

    if (activeTab === 'recents') {
        countEl.textContent = `${history.length} image${history.length !== 1 ? 's' : ''}`;
    } else {
        countEl.textContent = `${favorites.length} saved`;
    }

    if (items.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'history-empty-msg';
        empty.textContent = activeTab === 'recents' ? 'No images yet' : 'No favorites yet';
        list.appendChild(empty);
        return;
    }

    items.forEach((item, index) => {
        const div = document.createElement('div');
        div.className = 'history-item' + (index === activeHistoryIndex ? ' active' : '');
        div.title = item.prompt;

        const img = document.createElement('img');
        img.src = item.dataUrl;
        img.alt = item.prompt;
        div.appendChild(img);

        // Show star badge on recents that are favorited
        if (activeTab === 'recents' && isFavorited(item.dataUrl)) {
            const badge = document.createElement('span');
            badge.className = 'star-badge';
            badge.textContent = '★';
            div.appendChild(badge);
        }

        div.addEventListener('click', () => selectHistoryItem(index));
        list.appendChild(div);
    });
}

async function selectHistoryItem(index) {
    const items = activeTab === 'recents' ? history : favorites;
    const item = items[index];
    if (!item) return;

    const blob = dataURLToBlob(item.dataUrl);
    baseImageBlob = blob;
    baseRgb = await blobToRGB(blob);
    activeHistoryIndex = index;
    document.getElementById('prompt-input').value = item.prompt;

    // Switch back to AI Art mode when selecting from history/favorites
    if (currentMode !== 'ai') {
        switchMode('ai');
    }

    updatePreview();
    updateFavButton();
    renderHistory();
    saveState();

    // Auto-send if connected
    if (isBluetoothConnected()) {
        await sendCurrentImage();
        startClockTimer();
    }
}

// ─── Restore Last Image ────────────────────────────────────────────

async function restoreLastImage() {
    if (history.length === 0) return;

    const lastItem = history[0];
    try {
        const blob = dataURLToBlob(lastItem.dataUrl);
        baseImageBlob = blob;
        baseRgb = await blobToRGB(blob);
        activeHistoryIndex = 0;
        updatePreview();
        updateFavButton();
        renderHistory();
    } catch (e) {
        console.warn('[App] Failed to restore last image:', e.message);
    }
}

// ─── Init & Auto-connect ───────────────────────────────────────────

async function init() {
    loadState();
    loadMode();
    await restoreLastImage();

    // Auto-connect to previously paired device
    try {
        updateDeviceStatus('Searching...', 'info');
        console.log('[App] Starting auto-connect...');
        const deviceInfo = await autoConnect();
        if (deviceInfo) {
            console.log('[App] Auto-connect successful:', deviceInfo.name);
            showConnected(deviceInfo);

            // Always send brightness on connect
            await sendBrightness();

            // Re-send last image
            if (baseRgb) {
                await sendCurrentImage();
                startClockTimer();
            }
        } else {
            console.log('[App] Auto-connect: no device found or connection failed');
            updateDeviceStatus('Not connected', '');
        }
    } catch (e) {
        console.error('[App] Auto-connect error:', e);
        updateDeviceStatus('Auto-connect failed: ' + e.message, 'error');
    }
}

// Initialize app with error handling
(async () => {
    try {
        await init();
    } catch (error) {
        console.error('[App] Initialization error:', error);
        updateDeviceStatus('Initialization error - check console', 'error');
    }
})();

// ─── Scan Button ────────────────────────────────────────────────────

const scanBtn = document.getElementById('scan-btn');
if (!scanBtn) {
    console.error('[App] Scan button not found!');
} else {
    scanBtn.addEventListener('click', async () => {
        updateDeviceStatus('Opening picker...', 'info');
    scanBtn.disabled = true;

    try {
        if (!isWebBluetoothSupported()) {
            throw new Error('Web Bluetooth not supported. Use Chrome or Edge.');
        }

        const deviceInfo = await scanAndConnect();
        showConnected(deviceInfo);

        // Always send brightness on connect
        await sendBrightness();

        // Send current image if we have one
        if (baseRgb) {
            await sendCurrentImage();
            startClockTimer();
        }
    } catch (error) {
        if (error.name === 'NotFoundError') {
            updateDeviceStatus('Scan cancelled', '');
        } else {
            console.error('[App] Connection error:', error);
            updateDeviceStatus(error.message, 'error');
        }
    } finally {
        scanBtn.disabled = false;
    }
    });
}

// ─── Disconnect Button ──────────────────────────────────────────────

document.getElementById('disconnect-btn').addEventListener('click', () => {
    stopClockTimer();
    disconnectBluetoothDevice();
    updateDeviceStatus('Disconnected', '');
});

// ─── Generate Button ────────────────────────────────────────────────

document.getElementById('generate-btn').addEventListener('click', generateImage);

document.getElementById('prompt-input').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        generateImage();
    }
});

async function generateImage() {
    const prompt = document.getElementById('prompt-input').value.trim();
    if (!prompt) return;

    const statusEl = document.getElementById('generate-status');
    const btn = document.getElementById('generate-btn');
    const loading = document.getElementById('preview-loading');

    btn.disabled = true;
    btn.classList.add('loading');
    statusEl.textContent = 'Generating...';
    statusEl.className = 'status-msg info';
    loading.classList.remove('hidden');

    // Save prompt immediately
    saveState();

    try {
        const res = await fetch(`${API_BASE}/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt })
        });

        if (!res.ok) {
            const errText = await res.text();
            throw new Error(errText || 'Generation failed');
        }

        const blob = await res.blob();
        baseImageBlob = blob;
        baseRgb = await blobToRGB(blob);

        // Animate the new image in
        const canvas = document.getElementById('preview-canvas');
        canvas.classList.remove('animate-in');
        void canvas.offsetWidth; // force reflow
        canvas.classList.add('animate-in');

        updatePreview();
        await addToHistory(blob, prompt);
        updateFavButton();

        statusEl.textContent = 'Done!';
        statusEl.className = 'status-msg success';

        // Auto-send to device
        if (isBluetoothConnected()) {
            await sendCurrentImage();
            startClockTimer();
        }
    } catch (error) {
        statusEl.textContent = error.message;
        statusEl.className = 'status-msg error';
    } finally {
        btn.disabled = false;
        btn.classList.remove('loading');
        loading.classList.add('hidden');
    }
}

// ─── Favorite Button ────────────────────────────────────────────────

document.getElementById('fav-btn').addEventListener('click', toggleFavorite);

// ─── History Tabs ───────────────────────────────────────────────────

document.getElementById('tab-recents').addEventListener('click', () => {
    if (activeTab === 'recents') return;
    activeTab = 'recents';
    activeHistoryIndex = -1;
    renderHistory();
});

document.getElementById('tab-favorites').addEventListener('click', () => {
    if (activeTab === 'favorites') return;
    activeTab = 'favorites';
    activeHistoryIndex = -1;
    renderHistory();
});

// ─── Clock Toggle ───────────────────────────────────────────────────

document.getElementById('clock-enabled').addEventListener('change', (e) => {
    clockEnabled = e.target.checked;
    updatePreview();
    saveState();

    if (clockEnabled && baseRgb && isBluetoothConnected()) {
        sendCurrentImage();
        startClockTimer();
    } else if (!clockEnabled) {
        stopClockTimer();
        if (baseRgb && isBluetoothConnected()) {
            sendCurrentImage();
        }
    }
});

// Clock format (24/12 hour)
document.querySelectorAll('input[name="clock-format"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
        clockFormat = e.target.value;
        saveState();
        updatePreview();
        if (isBluetoothConnected() && baseRgb) {
            sendCurrentImage();
        }
    });
});

// ─── Settings Modal ─────────────────────────────────────────────────

document.getElementById('settings-btn').addEventListener('click', () => {
    document.getElementById('settings-overlay').classList.remove('hidden');
});

document.getElementById('settings-close').addEventListener('click', () => {
    document.getElementById('settings-overlay').classList.add('hidden');
});

document.getElementById('settings-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
        document.getElementById('settings-overlay').classList.add('hidden');
    }
});

// Brightness slider — send debounced on every input for responsive feel
document.getElementById('brightness-slider').addEventListener('input', (e) => {
    brightness = parseInt(e.target.value, 10);
    document.getElementById('brightness-value').textContent = `${brightness}%`;
    saveState(); // Save immediately for persistence
    sendBrightnessDebounced();
});

// Brightness slider — save & send immediately on final release
document.getElementById('brightness-slider').addEventListener('change', (e) => {
    brightness = parseInt(e.target.value, 10);
    document.getElementById('brightness-value').textContent = `${brightness}%`;
    saveState();
    if (brightnessDebounceTimer) clearTimeout(brightnessDebounceTimer);
    sendBrightness();
});

// Clear history
document.getElementById('clear-history-btn').addEventListener('click', () => {
    if (!confirm('Clear all recent history?')) return;
    history = [];
    activeHistoryIndex = -1;
    renderHistory();
    saveState();
});

// Clear favorites
document.getElementById('clear-favorites-btn').addEventListener('click', () => {
    if (!confirm('Clear all favorites?')) return;
    favorites = [];
    activeHistoryIndex = -1;
    updateFavButton();
    renderHistory();
    saveState();
});

// ─── Mode Switching ────────────────────────────────────────────────

function switchMode(mode) {
    if (currentMode === mode) return;
    
    // Update tab states
    document.querySelectorAll('.mode-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.mode === mode);
    });
    
    // Update panel visibility
    document.querySelectorAll('.mode-panel').forEach(panel => {
        panel.classList.toggle('active', panel.dataset.mode === mode);
    });
    
    currentMode = mode;
    saveState();
    
    // Mode-specific initialization (weather and visualizer are now overlays, not modes)
    if (mode === 'spotify') {
        checkSpotifyStatus();
        startSpotifyPolling();
        startSpotifyMarquee();
    } else if (mode === 'visualizer') {
        // Visualizer mode - show controls, but visualizer runs as overlay
        stopSpotifyPolling();
        stopSpotifyMarquee();
    } else {
        stopSpotifyPolling();
        stopSpotifyMarquee();
    }
}

// Mode tab event listeners
document.querySelectorAll('.mode-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        switchMode(tab.dataset.mode);
    });
});

// Load saved mode on init
function loadMode() {
    // IMPORTANT: Restore overlay toggle states BEFORE switchMode(),
    // because switchMode() calls saveState() which would overwrite them with defaults.
    
    const savedWeatherEnabled = localStorage.getItem('idx_weather_enabled');
    if (savedWeatherEnabled !== null) {
        weatherEnabled = JSON.parse(savedWeatherEnabled);
        const checkbox = document.getElementById('weather-enabled');
        if (checkbox) checkbox.checked = weatherEnabled;
        if (weatherEnabled) {
            loadWeather();
            startWeatherPolling();
        }
    }
    
    const savedWeatherUnit = localStorage.getItem('idx_weather_unit');
    if (savedWeatherUnit) {
        weatherUnit = savedWeatherUnit;
        const unitRadio = document.querySelector(`input[name="weather-unit"][value="${weatherUnit}"]`);
        if (unitRadio) unitRadio.checked = true;
    }
    
    const savedVisualizerDeviceId = localStorage.getItem('idx_visualizer_device_id');
    if (savedVisualizerDeviceId) {
        visualizerDeviceId = savedVisualizerDeviceId;
        const deviceSelect = document.getElementById('visualizer-input-device');
        if (deviceSelect) deviceSelect.value = visualizerDeviceId;
    }
    
    const savedVizMode = localStorage.getItem('idx_visualizer_viz_mode');
    if (savedVizMode) {
        const vizModeSelect = document.getElementById('visualizer-viz-mode');
        if (vizModeSelect) vizModeSelect.value = savedVizMode;
        if (typeof window !== 'undefined' && typeof window.setVisualizerMode === 'function') {
            window.setVisualizerMode(savedVizMode);
        }
    }
    
    const savedVizTheme = localStorage.getItem('idx_visualizer_theme');
    if (savedVizTheme) {
        const vizThemeSelect = document.getElementById('visualizer-theme');
        if (vizThemeSelect) vizThemeSelect.value = savedVizTheme;
        if (typeof window !== 'undefined' && typeof window.setVisualizerTheme === 'function') {
            window.setVisualizerTheme(savedVizTheme);
        }
    }
    
    const savedVisualizerEnabled = localStorage.getItem('idx_visualizer_enabled');
    if (savedVisualizerEnabled !== null) {
        visualizerEnabled = JSON.parse(savedVisualizerEnabled);
        const checkbox = document.getElementById('visualizer-enabled');
        if (checkbox) checkbox.checked = visualizerEnabled;
        if (visualizerEnabled && typeof window !== 'undefined' && typeof window.startVisualizer === 'function' && typeof window.isVisualizerRunning === 'function' && !window.isVisualizerRunning()) {
            window.startVisualizer(visualizerDeviceId || undefined).catch(err => {
                console.error('[App] Failed to auto-start visualizer:', err);
                visualizerEnabled = false;
                if (checkbox) checkbox.checked = false;
                saveState();
            });
        }
    }
    
    // Now safe to switch mode (which calls saveState)
    const savedMode = localStorage.getItem(STORE.MODE);
    if (savedMode && ['ai', 'spotify', 'visualizer'].includes(savedMode)) {
        switchMode(savedMode);
    }
}

// loadWeather is already defined above in the Weather API section

// Spotify state variables moved to top of file

// ─── Spotify API ─────────────────────────────────────────────────────

async function connectSpotify() {
    try {
        const response = await fetch(`${API_BASE}/spotify/auth`);
        if (!response.ok) throw new Error('Failed to get auth URL');
        
        const data = await response.json();
        
        // Open OAuth in popup window
        const width = 500;
        const height = 600;
        const left = (screen.width - width) / 2;
        const top = (screen.height - height) / 2;
        
        const popup = window.open(
            data.authUrl,
            'Spotify Auth',
            `width=${width},height=${height},left=${left},top=${top}`
        );
        
        // Poll for popup to close (OAuth callback will close it)
        const checkClosed = setInterval(() => {
            if (popup.closed) {
                clearInterval(checkClosed);
                checkSpotifyStatus();
            }
        }, 500);
        
        // Also listen for message from popup (if callback page sends it)
        window.addEventListener('message', (event) => {
            if (event.data === 'spotify-connected') {
                popup.close();
                checkSpotifyStatus();
            }
        }, { once: true });
        
    } catch (error) {
        console.error('[App] Spotify connect error:', error);
        updateSpotifyStatus('Failed to connect: ' + error.message);
    }
}

async function checkSpotifyStatus() {
    try {
        const response = await fetch(`${API_BASE}/spotify/now-playing`);
        
        if (response.status === 401) {
            // Not authenticated
            spotifyConnected = false;
            updateSpotifyUI();
            return;
        }
        
        if (response.status === 204) {
            // Nothing playing
            spotifyConnected = true;
            spotifyNowPlaying = null;
            updateSpotifyUI();
            return;
        }
        
        if (!response.ok) {
            throw new Error('Failed to fetch now playing');
        }
        
        const data = await response.json();
        spotifyConnected = true;
        
        // Check if track changed
        const currentTrackId = data.trackName + data.artistName;
        const trackChanged = currentTrackId !== lastSpotifyTrackId;
        
        if (trackChanged) {
            lastSpotifyTrackId = currentTrackId;
            spotifyNowPlaying = data;
            await loadSpotifyAlbumArt(data.albumArtUrl);
            // Start marquee scrolling for long track names
            startSpotifyMarquee();
        } else {
            // Same track, just update the data (might have playback state changes)
            spotifyNowPlaying = data;
        }
        
        updateSpotifyUI();
        updatePreview(); // Always update preview to show text overlay
        
        // Auto-send to panel if connected and track changed
        if (trackChanged && isBluetoothConnected()) {
            await sendCurrentImage();
        }
        
    } catch (error) {
        console.error('[App] Spotify status error:', error);
        if (error.message.includes('not authenticated')) {
            spotifyConnected = false;
            updateSpotifyUI();
        }
    }
}

async function loadSpotifyAlbumArt(albumArtUrl) {
    if (!albumArtUrl) return;
    
    try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        
        await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = albumArtUrl;
        });
        
        // Convert to RGB
        const canvas = document.createElement('canvas');
        canvas.width = IMAGE_SIZE;
        canvas.height = IMAGE_SIZE;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, IMAGE_SIZE, IMAGE_SIZE);
        
        const imageData = ctx.getImageData(0, 0, IMAGE_SIZE, IMAGE_SIZE);
        const rgb = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * 3);
        for (let i = 0, j = 0; i < imageData.data.length; i += 4, j += 3) {
            rgb[j] = imageData.data[i];
            rgb[j + 1] = imageData.data[i + 1];
            rgb[j + 2] = imageData.data[i + 2];
        }
        
        baseRgb = rgb;
        updatePreview();
        
    } catch (error) {
        console.error('[App] Failed to load album art:', error);
    }
}

function updateSpotifyUI() {
    const statusEl = document.getElementById('spotify-status');
    const nowPlayingEl = document.getElementById('spotify-now-playing');
    
    if (!statusEl || !nowPlayingEl) return; // Elements not ready yet
    
    if (!spotifyConnected) {
        statusEl.innerHTML = '<button id="spotify-connect-btn" class="btn btn-primary">Connect Spotify</button>';
        nowPlayingEl.classList.add('hidden');
        // Remove any "nothing playing" message
        statusEl.parentElement.querySelector('.spotify-not-playing')?.remove();
        // Re-attach event listener
        const btn = document.getElementById('spotify-connect-btn');
        if (btn) {
            btn.addEventListener('click', connectSpotify);
        }
        return;
    }
    
    statusEl.innerHTML = '<div style="color: var(--success); font-size: 0.75rem;">✓ Connected</div>';
    
    if (spotifyNowPlaying && spotifyNowPlaying.playing) {
        nowPlayingEl.classList.remove('hidden');
        nowPlayingEl.querySelector('.spotify-not-playing')?.remove();
        const trackNameEl = document.getElementById('spotify-track-name');
        const trackArtistEl = document.getElementById('spotify-track-artist');
        const albumArtEl = document.getElementById('spotify-album-art');
        if (trackNameEl) trackNameEl.textContent = spotifyNowPlaying.trackName;
        if (trackArtistEl) trackArtistEl.textContent = spotifyNowPlaying.artistName;
        if (albumArtEl && spotifyNowPlaying.albumArtUrl) {
            albumArtEl.src = spotifyNowPlaying.albumArtUrl;
            albumArtEl.alt = spotifyNowPlaying.trackName;
            albumArtEl.style.display = 'block';
        } else if (albumArtEl) {
            albumArtEl.style.display = 'none';
        }
    } else {
        nowPlayingEl.classList.add('hidden');
        // Show "nothing playing" message below the connect status
        let notPlaying = statusEl.parentElement.querySelector('.spotify-not-playing');
        if (!notPlaying) {
            notPlaying = document.createElement('div');
            notPlaying.className = 'spotify-not-playing';
            notPlaying.textContent = 'Nothing playing right now.';
            statusEl.parentElement.appendChild(notPlaying);
        }
    }
}

function updateSpotifyStatus(msg) {
    const statusEl = document.getElementById('spotify-status');
    if (statusEl) {
        statusEl.innerHTML = `<div style="color: var(--danger); font-size: 0.75rem;">${msg}</div>`;
    }
}

function startSpotifyPolling() {
    stopSpotifyPolling();
    if (currentMode !== 'spotify') return;
    
    checkSpotifyStatus(); // Check immediately
    spotifyPollTimer = setInterval(() => {
        if (currentMode === 'spotify' && spotifyConnected) {
            checkSpotifyStatus();
        }
    }, 5000); // Every 5 seconds
}

function stopSpotifyPolling() {
    if (spotifyPollTimer) {
        clearInterval(spotifyPollTimer);
        spotifyPollTimer = null;
    }
}

// ─── Weather Toggle ────────────────────────────────────────────────

document.getElementById('weather-enabled').addEventListener('change', (e) => {
    weatherEnabled = e.target.checked;
    saveState();
    
    if (weatherEnabled) {
        // Ensure weather mode is overlay (we removed fullscreen from UI)
        weatherMode = 'overlay';
        loadWeather().then(() => {
            startWeatherPolling();
            updatePreview();
            if (isBluetoothConnected() && baseRgb) {
                sendCurrentImage();
            }
        }).catch(err => {
            console.error('[App] Failed to load weather:', err);
            updatePreview();
        });
    } else {
        stopWeatherPolling();
        updatePreview();
        if (isBluetoothConnected() && baseRgb) {
            sendCurrentImage();
        }
    }
});

// Weather unit (C/F)
document.querySelectorAll('input[name="weather-unit"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
        weatherUnit = e.target.value;
        saveState();
        updatePreview();
        if (isBluetoothConnected() && baseRgb) {
            sendCurrentImage();
        }
    });
});

// Start weather polling when weather is enabled
function startWeatherPolling() {
    stopWeatherPolling();
    if (!weatherEnabled) return;
    
    loadWeather(); // Load immediately
    weatherTimer = setInterval(() => {
        if (weatherEnabled) {
            loadWeather();
        }
    }, 30 * 60 * 1000); // Every 30 minutes
}

function stopWeatherPolling() {
    if (weatherTimer) {
        clearInterval(weatherTimer);
        weatherTimer = null;
    }
}

// ─── Spotify Controls ─────────────────────────────────────────────

// Initial Spotify connect button (if it exists on page load)
const spotifyConnectBtn = document.getElementById('spotify-connect-btn');
if (spotifyConnectBtn) {
    spotifyConnectBtn.addEventListener('click', connectSpotify);
}

// Initialize Spotify UI on page load (after DOM is ready)
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateSpotifyUI);
} else {
    // DOM already loaded
    updateSpotifyUI();
}

// ─── Visualizer Toggle ───────────────────────────────────────────────

const visualizerEnabledCheckbox = document.getElementById('visualizer-enabled');
if (visualizerEnabledCheckbox) {
    visualizerEnabledCheckbox.addEventListener('change', async (e) => {
        visualizerEnabled = e.target.checked;
        saveState();
        
        if (visualizerEnabled) {
            // Start visualizer if not already running
            if (typeof window !== 'undefined' && typeof window.isVisualizerRunning === 'function' && !window.isVisualizerRunning()) {
                try {
                    if (typeof window.startVisualizer === 'function') {
                        await window.startVisualizer(visualizerDeviceId || undefined);
                    }
                } catch (error) {
                    alert('Failed to start visualizer: ' + error.message + '\n\nMake sure to allow microphone access.');
                    visualizerEnabled = false;
                    e.target.checked = false;
                    saveState();
                }
            }
            updatePreview();
        } else {
            // Stop visualizer if running
            if (typeof window !== 'undefined' && typeof window.stopVisualizer === 'function' && typeof window.isVisualizerRunning === 'function' && window.isVisualizerRunning()) {
                window.stopVisualizer();
            }
            // After stopping, re-send the base image to the device.
            // Use a short delay to allow any in-flight BLE send to complete first.
            updatePreview();
            if (isBluetoothConnected() && baseRgb) {
                setTimeout(() => {
                    sendCurrentImage();
                }, 500);
            }
        }
    });
}

// ─── Visualizer Controls ────────────────────────────────────────────

// Visualizer start/stop buttons
const visualizerStartBtn = document.getElementById('visualizer-start-btn');
if (visualizerStartBtn) {
    visualizerStartBtn.addEventListener('click', async () => {
        try {
            if (typeof window !== 'undefined' && typeof window.startVisualizer === 'function') {
                await window.startVisualizer(visualizerDeviceId || undefined);
                visualizerEnabled = true;
                const checkbox = document.getElementById('visualizer-enabled');
                if (checkbox) checkbox.checked = true;
                saveState();
                const startBtn = document.getElementById('visualizer-start-btn');
                const stopBtn = document.getElementById('visualizer-stop-btn');
                if (startBtn) startBtn.classList.add('hidden');
                if (stopBtn) stopBtn.classList.remove('hidden');
            } else {
                throw new Error('Visualizer functions not available');
            }
        } catch (error) {
            alert('Failed to start visualizer: ' + error.message + '\n\nMake sure to allow microphone access.');
        }
    });
}

const visualizerStopBtn = document.getElementById('visualizer-stop-btn');
if (visualizerStopBtn) {
    visualizerStopBtn.addEventListener('click', () => {
        if (typeof window !== 'undefined' && typeof window.stopVisualizer === 'function') {
            window.stopVisualizer();
        }
        visualizerEnabled = false;
        const checkbox = document.getElementById('visualizer-enabled');
        if (checkbox) checkbox.checked = false;
        saveState();
        const startBtn = document.getElementById('visualizer-start-btn');
        const stopBtn = document.getElementById('visualizer-stop-btn');
        if (startBtn) startBtn.classList.remove('hidden');
        if (stopBtn) stopBtn.classList.add('hidden');
        updatePreview();
        if (isBluetoothConnected() && baseRgb) {
            sendCurrentImage();
        }
    });
}

// Visualizer input device selector
const visualizerDeviceSelect = document.getElementById('visualizer-input-device');
if (visualizerDeviceSelect) {
    let deviceEnumerationAttempted = false;
    
    // Enumerate devices and populate selector
    async function enumerateDevices(forceRefresh = false) {
        try {
            // Request permission first (this is required for device labels to appear)
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            // Stop the stream immediately - we just needed permission
            stream.getTracks().forEach(track => track.stop());
            
            // Wait a bit for device list to update
            await new Promise(resolve => setTimeout(resolve, 100));
            
            const devices = await navigator.mediaDevices.enumerateDevices();
            const audioInputs = devices.filter(device => device.kind === 'audioinput');
            
            console.log('[App] Found audio input devices:', audioInputs.map(d => ({ id: d.deviceId, label: d.label })));
            
            if (audioInputs.length === 0) {
                visualizerDeviceSelect.innerHTML = '<option value="">No audio inputs found</option>';
                return;
            }
            
            visualizerDeviceSelect.innerHTML = '<option value="">Default Microphone</option>';
            audioInputs.forEach((device, index) => {
                const option = document.createElement('option');
                option.value = device.deviceId;
                // Use label if available, otherwise show device ID and index
                if (device.label && device.label.trim() !== '') {
                    option.textContent = device.label;
                } else {
                    // Show partial device ID for identification (first 8 chars)
                    const shortId = device.deviceId.substring(0, 8);
                    option.textContent = `Microphone ${index + 1} (${shortId}...)`;
                    console.warn('[App] Device has no label:', device.deviceId);
                }
                visualizerDeviceSelect.appendChild(option);
            });
            
            // Log all devices for debugging
            console.log('[App] Populated device selector with', audioInputs.length, 'devices');
            
            // Restore saved selection
            if (visualizerDeviceId) {
                const optionExists = Array.from(visualizerDeviceSelect.options).some(opt => opt.value === visualizerDeviceId);
                if (optionExists) {
                    visualizerDeviceSelect.value = visualizerDeviceId;
                } else {
                    console.warn('[App] Saved device ID not found in list:', visualizerDeviceId);
                }
            }
            
            deviceEnumerationAttempted = true;
        } catch (error) {
            console.warn('[App] Failed to enumerate devices:', error);
            // Show error in dropdown
            visualizerDeviceSelect.innerHTML = '<option value="">Click to grant microphone permission</option>';
        }
    }
    
    // Enumerate on page load (will request permission)
    enumerateDevices();
    
    // Re-enumerate when device selector is clicked/focused (to refresh list)
    visualizerDeviceSelect.addEventListener('focus', () => {
        enumerateDevices(true);
    });
    
    // Also add a click handler to refresh on click
    visualizerDeviceSelect.addEventListener('click', () => {
        enumerateDevices(true);
    });
    
    // Listen for device changes (when devices are added/removed)
    navigator.mediaDevices.addEventListener('devicechange', () => {
        console.log('[App] Audio devices changed, refreshing list...');
        enumerateDevices(true);
    });
    
    visualizerDeviceSelect.addEventListener('change', (e) => {
        visualizerDeviceId = e.target.value || null;
        saveState();
        console.log('[App] Selected device:', visualizerDeviceId, e.target.options[e.target.selectedIndex]?.textContent);
        // If visualizer is running, restart with new device
        if (visualizerEnabled && typeof window !== 'undefined' && typeof window.isVisualizerRunning === 'function' && window.isVisualizerRunning()) {
            window.stopVisualizer();
            window.startVisualizer(visualizerDeviceId || undefined).catch(err => {
                console.error('[App] Failed to restart visualizer with new device:', err);
                alert('Failed to switch to selected device: ' + err.message);
            });
        }
    });
}

// Visualizer visualization mode selector (bars/radial/pulse)
const visualizerVizModeSelect = document.getElementById('visualizer-viz-mode');
if (visualizerVizModeSelect) {
    visualizerVizModeSelect.addEventListener('change', (e) => {
        if (typeof window !== 'undefined' && typeof window.setVisualizerMode === 'function') {
            window.setVisualizerMode(e.target.value);
        }
        localStorage.setItem('idx_visualizer_viz_mode', e.target.value);
    });
}

// Visualizer theme selector
const visualizerThemeSelect = document.getElementById('visualizer-theme');
if (visualizerThemeSelect) {
    visualizerThemeSelect.addEventListener('change', (e) => {
        if (typeof window !== 'undefined' && typeof window.setVisualizerTheme === 'function') {
            window.setVisualizerTheme(e.target.value);
        }
        localStorage.setItem('idx_visualizer_theme', e.target.value);
    });
}

// Helper function for visualizer to send frames
async function sendVisualizerFrame(rgb) {
    if (!isBluetoothConnected() || sending) return;
    
    sending = true;
    try {
        // Apply clock overlay if enabled
        let sendRgb = rgb;
        if (clockEnabled) {
            sendRgb = applyClockOverlay(sendRgb);
        }
        
        const groups = encodeImagePackets(sendRgb);
        await sendPacketGroups(groups);
    } catch (error) {
        console.error('[App] Visualizer send error:', error);
    } finally {
        sending = false;
    }
}

// Expose to visualizer
window.sendVisualizerFrame = sendVisualizerFrame;
window.isBluetoothConnected = isBluetoothConnected;
window.drawPreview = drawPreview;
window.updatePreview = updatePreview;
window.sendCurrentImage = sendCurrentImage;
// Expose visualizer display mode so visualizer knows when to send vs just update
Object.defineProperty(window, 'visualizerDisplayMode', {
    get: () => visualizerDisplayMode,
    enumerable: true,
    configurable: true
});
// getCurrentVisualizerFrame is exposed by visualizer.js

// ─── Status Polling ─────────────────────────────────────────────────

setInterval(() => {
    const pill = document.getElementById('device-status-indicator');
    if (pill.classList.contains('error') || pill.classList.contains('info')) return;
    const connected = isBluetoothConnected();
    const info = getBluetoothDeviceInfo();
    if (connected && info) {
        updateDeviceStatus(info.name, 'connected');
    } else if (!pill.classList.contains('connected')) {
        // Don't overwrite "Disconnected" with "Not connected" immediately
    }
}, 5000);

// Preview clock tick (even without BLE connection)
(function previewClockTick() {
    setTimeout(() => {
        if (clockEnabled && baseRgb && !clockTimer) updatePreview();
        previewClockTick();
    }, msUntilNextMinute());
})();
