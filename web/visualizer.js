// ─── Sound Visualizer ────────────────────────────────────────────────
// Web Audio API FFT-based visualizer for 64x64 LED panel

// IMAGE_SIZE should be defined in ble.js (= 64), use it or fallback
const VIZ_IMAGE_SIZE = typeof IMAGE_SIZE !== 'undefined' ? IMAGE_SIZE : 64;

let audioContext = null;
let analyser = null;
let microphone = null;
let microphoneStream = null; // Keep reference to stream
let gainNode = null; // Gain node to keep audio graph active
let animationFrame = null;
let isVisualizing = false;
let lastSendTime = 0;
let visualizerMode = 'bars';  // 'bars' | 'radial' | 'pulse'
let visualizerTheme = 'neon';  // 'neon' | 'warm' | 'cool' | 'rainbow'
let currentVisualizerFrame = null; // Store current frame for overlay mode

// Color themes
const THEMES = {
    neon: {
        low: [0, 255, 0],      // Green
        mid: [255, 255, 0],    // Yellow
        high: [255, 0, 255],   // Magenta
    },
    warm: {
        low: [255, 100, 0],    // Orange
        mid: [255, 200, 0],    // Yellow
        high: [255, 50, 0],    // Red
    },
    cool: {
        low: [0, 100, 255],    // Blue
        mid: [0, 255, 255],    // Cyan
        high: [100, 0, 255],   // Purple
    },
    rainbow: null, // Special handling
};

// ─── Initialization ─────────────────────────────────────────────────

async function startVisualizer(deviceId = null) {
    if (isVisualizing) return;

    try {
        // Request microphone access with specific constraints
        const constraints = {
            audio: {
                deviceId: deviceId ? { exact: deviceId } : undefined,
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false
            }
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        microphoneStream = stream; // Keep reference
        
        console.log('[Visualizer] Microphone access granted');
        console.log('[Visualizer] Stream active:', stream.active);
        console.log('[Visualizer] Audio tracks:', stream.getAudioTracks().length);
        
        // Check audio tracks
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length === 0) {
            throw new Error('No audio tracks found in stream');
        }
        
        const track = audioTracks[0];
        console.log('[Visualizer] Audio track enabled:', track.enabled);
        console.log('[Visualizer] Audio track muted:', track.muted);
        console.log('[Visualizer] Audio track readyState:', track.readyState);
        console.log('[Visualizer] Audio track settings:', track.getSettings());
        console.log('[Visualizer] Audio track label:', track.label);
        
        // Ensure track is enabled
        if (!track.enabled) {
            track.enabled = true;
            console.log('[Visualizer] Enabled audio track');
        }
        
        // Listen for track ended event
        track.onended = () => {
            console.warn('[Visualizer] Audio track ended!');
        };
        
        track.onmute = () => {
            console.warn('[Visualizer] Audio track muted!');
        };
        
        track.onunmute = () => {
            console.log('[Visualizer] Audio track unmuted');
        };
        
        // Create audio context
        audioContext = new (window.AudioContext || window.webkitAudioContext)({
            sampleRate: 44100
        });
        
        // Resume audio context if suspended (required after user interaction)
        if (audioContext.state === 'suspended') {
            console.log('[Visualizer] Audio context suspended, resuming...');
            await audioContext.resume();
            console.log('[Visualizer] Audio context resumed, new state:', audioContext.state);
        }
        
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256; // 128 frequency bins
        analyser.smoothingTimeConstant = 0.3; // Lower for more responsive visualization
        analyser.minDecibels = -90;
        analyser.maxDecibels = -10;
        
        // Create gain node to keep audio graph active (some browsers need a destination)
        gainNode = audioContext.createGain();
        gainNode.gain.value = 0; // Mute output, we only want to analyze
        
        // Create source from stream
        microphone = audioContext.createMediaStreamSource(stream);
        
        // Connect: microphone -> analyser -> gain -> destination
        // This ensures the audio graph is complete and active
        microphone.connect(analyser);
        analyser.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        // Verify connection
        console.log('[Visualizer] Audio context sample rate:', audioContext.sampleRate);
        console.log('[Visualizer] Analyser frequency bin count:', analyser.frequencyBinCount);
        console.log('[Visualizer] Analyser fft size:', analyser.fftSize);
        console.log('[Visualizer] Stream active:', stream.active);
        console.log('[Visualizer] Number of audio tracks:', stream.getAudioTracks().length);
        
        // Test if we can get any data immediately
        setTimeout(() => {
            const testData = new Uint8Array(analyser.frequencyBinCount);
            analyser.getByteFrequencyData(testData);
            const maxTest = Math.max(...testData);
            console.log('[Visualizer] Initial test (after 100ms):', maxTest);
        }, 100);
        
        isVisualizing = true;
        lastSendTime = 0;
        currentVisualizerFrame = null; // Reset frame
        
        // Start rendering loop
        renderLoop();
        
        console.log('[Visualizer] Started successfully, audio context state:', audioContext.state);
        return true;
    } catch (error) {
        console.error('[Visualizer] Failed to start:', error);
        throw error;
    }
}

function stopVisualizer() {
    if (!isVisualizing) return;
    
    isVisualizing = false;
    
    if (animationFrame) {
        cancelAnimationFrame(animationFrame);
        animationFrame = null;
    }
    
    if (microphone) {
        microphone.disconnect();
        microphone = null;
    }
    
    if (gainNode) {
        gainNode.disconnect();
        gainNode = null;
    }
    
    if (analyser) {
        analyser.disconnect();
        analyser = null;
    }
    
    if (microphoneStream) {
        // Stop all tracks
        microphoneStream.getTracks().forEach(track => track.stop());
        microphoneStream = null;
    }
    
    if (audioContext) {
        audioContext.close();
        audioContext = null;
    }
    
    currentVisualizerFrame = null; // Clear stale frame data
    
    console.log('[Visualizer] Stopped');
}

// ─── Rendering ─────────────────────────────────────────────────────

function renderLoop() {
    if (!isVisualizing) return;
    
    if (!analyser) {
        console.error('[Visualizer] Analyser not available');
        return;
    }
    
    // Check audio context state
    if (audioContext && audioContext.state !== 'running') {
        console.warn('[Visualizer] Audio context not running:', audioContext.state);
        if (audioContext.state === 'suspended') {
            audioContext.resume().catch(err => console.error('[Visualizer] Failed to resume:', err));
        }
    }
    
    // Check stream and track status
    if (microphoneStream) {
        const tracks = microphoneStream.getAudioTracks();
        if (tracks.length > 0) {
            const track = tracks[0];
            if (track.readyState !== 'live') {
                console.warn('[Visualizer] Audio track not live:', track.readyState);
            }
            if (track.muted) {
                console.warn('[Visualizer] Audio track is muted!');
            }
            // Check if stream is still active
            if (!microphoneStream.active) {
                console.warn('[Visualizer] Stream is not active!');
            }
        }
    }
    
    // Get frequency data (128 bins with fftSize=256)
    const frequencyData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(frequencyData);
    
    // Get time domain data for amplitude - use Float32Array for better precision
    const timeDataFloat = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatTimeDomainData(timeDataFloat);
    
    // Also get byte version for comparison
    const timeData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(timeData);
    
    // Calculate average amplitude from float data (more accurate)
    let sum = 0;
    for (let i = 0; i < timeDataFloat.length; i++) {
        sum += Math.abs(timeDataFloat[i]);
    }
    const amplitude = sum / timeDataFloat.length;
    
    // Debug: Log max frequency value occasionally (every 60 frames ~1 second at 60fps)
    if (Math.random() < 0.016) {
        const maxFreq = Math.max(...frequencyData);
        const avgFreq = frequencyData.reduce((a, b) => a + b, 0) / frequencyData.length;
        const maxTime = Math.max(...timeData);
        const minTime = Math.min(...timeData);
        const maxTimeFloat = Math.max(...Array.from(timeDataFloat).map(Math.abs));
        console.log(`[Visualizer] Max freq: ${maxFreq}, Avg freq: ${avgFreq.toFixed(1)}, Amplitude: ${amplitude.toFixed(4)}, Time range: ${minTime}-${maxTime}, Time float max: ${maxTimeFloat.toFixed(4)}, Context state: ${audioContext ? audioContext.state : 'null'}`);
        
        // If all zeros, try to diagnose
        if (maxFreq === 0 && amplitude < 0.001 && maxTimeFloat < 0.001) {
            console.warn('[Visualizer] No audio detected! Check:');
            console.warn('  - Microphone permissions granted?');
            console.warn('  - Microphone not muted in system settings?');
            console.warn('  - Audio context state:', audioContext ? audioContext.state : 'null');
            if (microphoneStream) {
                const tracks = microphoneStream.getAudioTracks();
                if (tracks.length > 0) {
                    console.warn('  - Track muted:', tracks[0].muted);
                    console.warn('  - Track enabled:', tracks[0].enabled);
                    console.warn('  - Track readyState:', tracks[0].readyState);
                }
            }
        }
    }
    
    // Render based on mode
    let rgb;
    switch (visualizerMode) {
        case 'bars':
            rgb = renderBars(frequencyData);
            break;
        case 'radial':
            rgb = renderRadial(frequencyData);
            break;
        default:
            rgb = renderBars(frequencyData);
    }
    
    // Store current frame for overlay mode
    currentVisualizerFrame = rgb;
    
    // Update preview (always smooth)
    if (rgb && typeof window !== 'undefined' && typeof window.drawPreview === 'function') {
        window.drawPreview(rgb);
    }
    
    // Send to panel (throttled to ~1-2 FPS) - only for fullscreen mode
    // Overlay mode is handled by app.js applyVisualizerOverlay
    const now = Date.now();
    if (now - lastSendTime > 800 && rgb) {
        if (typeof window !== 'undefined' && 
            typeof window.isBluetoothConnected === 'function' && 
            window.isBluetoothConnected() &&
            typeof window.sendVisualizerFrame === 'function' &&
            typeof window.visualizerDisplayMode !== 'undefined' &&
            window.visualizerDisplayMode === 'fullscreen') {
            window.sendVisualizerFrame(rgb).then(() => {
                lastSendTime = now;
            }).catch(err => {
                console.warn('[Visualizer] Send error:', err);
            });
        } else if (typeof window !== 'undefined' && 
                   typeof window.visualizerDisplayMode !== 'undefined' &&
                   window.visualizerDisplayMode === 'overlay') {
            // For overlay mode, trigger preview update and send to device if connected
            if (typeof window.updatePreview === 'function') {
                window.updatePreview();
            }
            // Also send to device if connected (throttled to avoid flooding)
            if (window.isBluetoothConnected && window.isBluetoothConnected() && 
                typeof window.sendCurrentImage === 'function') {
                window.sendCurrentImage().catch(err => {
                    console.warn('[Visualizer] Send error:', err);
                });
            }
        }
    }
    
    animationFrame = requestAnimationFrame(renderLoop);
}

// ─── Visualization Modes ───────────────────────────────────────────

function renderBars(frequencyData) {
    const rgb = new Uint8Array(VIZ_IMAGE_SIZE * VIZ_IMAGE_SIZE * 3);
    const theme = THEMES[visualizerTheme];
    
    // Only use the lower portion of frequency bins (upper bins are mostly empty high frequencies)
    // With fftSize=256 and 44.1kHz sample rate, 128 bins cover 0-22kHz
    // Most musical energy is below ~8kHz (bins 0-46), so use bottom 50% (~0-11kHz)
    const usefulBins = Math.ceil(frequencyData.length * 0.5);
    
    // Each column represents one frequency bin (spread across full width)
    for (let x = 0; x < VIZ_IMAGE_SIZE; x++) {
        // Quadratic mapping: t^2 stretches low bins across more pixels
        // x=0 → bin 0, x=32 → bin 16, x=48 → bin 36, x=63 → bin 63
        const t = x / VIZ_IMAGE_SIZE;
        const binIndex = Math.min(Math.floor(t * t * usefulBins), usefulBins - 1);
        
        // Average nearby bins for smoother look (avoids aliasing from many pixels → same bin)
        let rawValue = frequencyData[binIndex];
        if (binIndex + 1 < frequencyData.length) {
            rawValue = Math.max(rawValue, frequencyData[binIndex + 1]);
        }
        
        // Simple normalization: raw byte values are 0-255 from getByteFrequencyData
        const normalizedValue = rawValue / 255;
        const barHeight = Math.max(rawValue > 5 ? 1 : 0, Math.floor(normalizedValue * VIZ_IMAGE_SIZE));
        
        // Color interpolation based on screen position
        const freqRatio = x / VIZ_IMAGE_SIZE;
        let r, g, b;
        
        if (visualizerTheme === 'rainbow') {
            const hue = (freqRatio * 360) % 360;
            [r, g, b] = hslToRgb(hue / 360, 1, 0.5);
        } else {
            if (freqRatio < 0.33) {
                const tt = freqRatio / 0.33;
                r = Math.round(theme.low[0] * (1 - tt) + theme.mid[0] * tt);
                g = Math.round(theme.low[1] * (1 - tt) + theme.mid[1] * tt);
                b = Math.round(theme.low[2] * (1 - tt) + theme.mid[2] * tt);
            } else {
                const tt = (freqRatio - 0.33) / 0.67;
                r = Math.round(theme.mid[0] * (1 - tt) + theme.high[0] * tt);
                g = Math.round(theme.mid[1] * (1 - tt) + theme.high[1] * tt);
                b = Math.round(theme.mid[2] * (1 - tt) + theme.high[2] * tt);
            }
        }
        
        // Draw bar from bottom
        for (let y = 0; y < barHeight; y++) {
            const py = VIZ_IMAGE_SIZE - 1 - y;
            const idx = (py * VIZ_IMAGE_SIZE + x) * 3;
            rgb[idx] = r;
            rgb[idx + 1] = g;
            rgb[idx + 2] = b;
        }
    }
    
    return rgb;
}

function renderRadial(frequencyData) {
    const rgb = new Uint8Array(VIZ_IMAGE_SIZE * VIZ_IMAGE_SIZE * 3);
    const centerX = VIZ_IMAGE_SIZE / 2;
    const centerY = VIZ_IMAGE_SIZE / 2;
    const maxRadius = VIZ_IMAGE_SIZE / 2;
    const theme = THEMES[visualizerTheme];
    
    // Only use the lower portion of frequency bins (where musical energy is)
    const usefulBins = Math.ceil(frequencyData.length * 0.5);
    
    // Pre-compute petal radii for each angle slice to avoid recalculating per pixel
    // Divide the circle into slices (one per useful bin, mapped via quadratic)
    const numSlices = 64;
    const petalRadii = new Float32Array(numSlices);
    for (let s = 0; s < numSlices; s++) {
        const t = s / numSlices;
        const binIndex = Math.min(Math.floor(t * t * usefulBins), usefulBins - 1);
        let rawValue = frequencyData[binIndex];
        if (binIndex + 1 < frequencyData.length) {
            rawValue = Math.max(rawValue, frequencyData[binIndex + 1]);
        }
        petalRadii[s] = (rawValue / 255) * maxRadius;
    }
    
    // Map frequency bins to radial angles
    for (let y = 0; y < VIZ_IMAGE_SIZE; y++) {
        for (let x = 0; x < VIZ_IMAGE_SIZE; x++) {
            const dx = x - centerX;
            const dy = y - centerY;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance > maxRadius) continue;
            
            const angle = Math.atan2(dy, dx);
            // Map angle to slice index (0 to numSlices-1)
            const normalizedAngle = (angle + Math.PI) / (2 * Math.PI);
            const sliceIndex = Math.floor(normalizedAngle * numSlices) % numSlices;
            
            const petalRadius = Math.max(2, petalRadii[sliceIndex]);
            if (distance <= petalRadius) {
                const freqRatio = normalizedAngle;
                let r, g, b;
                
                if (visualizerTheme === 'rainbow') {
                    const hue = (freqRatio * 360) % 360;
                    [r, g, b] = hslToRgb(hue / 360, 1, 0.5);
                } else {
                    if (freqRatio < 0.33) {
                        const t = freqRatio / 0.33;
                        r = Math.round(theme.low[0] * (1 - t) + theme.mid[0] * t);
                        g = Math.round(theme.low[1] * (1 - t) + theme.mid[1] * t);
                        b = Math.round(theme.low[2] * (1 - t) + theme.mid[2] * t);
                    } else {
                        const t = (freqRatio - 0.33) / 0.67;
                        r = Math.round(theme.mid[0] * (1 - t) + theme.high[0] * t);
                        g = Math.round(theme.mid[1] * (1 - t) + theme.high[1] * t);
                        b = Math.round(theme.mid[2] * (1 - t) + theme.high[2] * t);
                    }
                }
                
                const idx = (y * VIZ_IMAGE_SIZE + x) * 3;
                rgb[idx] = r;
                rgb[idx + 1] = g;
                rgb[idx + 2] = b;
            }
        }
    }
    
    return rgb;
}

function renderPulse(amplitude, frequencyData) {
    const rgb = new Uint8Array(VIZ_IMAGE_SIZE * VIZ_IMAGE_SIZE * 3);
    
    // Find dominant frequency
    let maxValue = 0;
    let dominantBin = 0;
    for (let i = 0; i < frequencyData.length; i++) {
        if (frequencyData[i] > maxValue) {
            maxValue = frequencyData[i];
            dominantBin = i;
        }
    }
    
    const freqRatio = dominantBin / frequencyData.length;
    // Amplify amplitude and ensure minimum visibility
    const pulseIntensity = Math.max(0.1, Math.min(1, amplitude * 3)) * 255;
    
    let r, g, b;
    if (visualizerTheme === 'rainbow') {
        const hue = (freqRatio * 360 + Date.now() / 50) % 360;
        [r, g, b] = hslToRgb(hue / 360, 1, 0.5);
    } else {
        const theme = THEMES[visualizerTheme];
        if (freqRatio < 0.33) {
            const t = freqRatio / 0.33;
            r = Math.round(theme.low[0] * (1 - t) + theme.mid[0] * t);
            g = Math.round(theme.low[1] * (1 - t) + theme.mid[1] * t);
            b = Math.round(theme.low[2] * (1 - t) + theme.mid[2] * t);
        } else {
            const t = (freqRatio - 0.33) / 0.67;
            r = Math.round(theme.mid[0] * (1 - t) + theme.high[0] * t);
            g = Math.round(theme.mid[1] * (1 - t) + theme.high[1] * t);
            b = Math.round(theme.mid[2] * (1 - t) + theme.high[2] * t);
        }
    }
    
    // Scale by amplitude
    r = Math.round(r * (amplitude * 0.5 + 0.5));
    g = Math.round(g * (amplitude * 0.5 + 0.5));
    b = Math.round(b * (amplitude * 0.5 + 0.5));
    
    // Fill entire screen
    for (let i = 0; i < rgb.length; i += 3) {
        rgb[i] = r;
        rgb[i + 1] = g;
        rgb[i + 2] = b;
    }
    
    return rgb;
}

// ─── Helpers ───────────────────────────────────────────────────────

function hslToRgb(h, s, l) {
    let r, g, b;
    
    if (s === 0) {
        r = g = b = l;
    } else {
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1/6) return p + (q - p) * 6 * t;
            if (t < 1/2) return q;
            if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
            return p;
        };
        
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1/3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1/3);
    }
    
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

// ─── Public API ───────────────────────────────────────────────────

function setVisualizerMode(mode) {
    visualizerMode = mode;
}

function setVisualizerTheme(theme) {
    visualizerTheme = theme;
}

function isVisualizerRunning() {
    return isVisualizing;
}

function getCurrentVisualizerFrame() {
    return currentVisualizerFrame;
}

// Expose to app.js
if (typeof window !== 'undefined') {
    window.startVisualizer = startVisualizer;
    window.stopVisualizer = stopVisualizer;
    window.isVisualizerRunning = isVisualizerRunning;
    window.setVisualizerMode = setVisualizerMode;
    window.setVisualizerTheme = setVisualizerTheme;
    window.getCurrentVisualizerFrame = getCurrentVisualizerFrame;
}
