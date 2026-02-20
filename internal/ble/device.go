package ble

import (
	"encoding/binary"
	"fmt"
	"image"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

// Device represents a discovered BLE device
type Device struct {
	Address string `json:"address"`
	Name    string `json:"name"`
}

// Manager handles BLE connections to iDotMatrix devices
type Manager struct {
	mu        sync.RWMutex
	connected bool
	address   string
	// Use go-idot binary for actual BLE communication
}

func NewManager() *Manager {
	return &Manager{}
}

func (m *Manager) Scan() ([]Device, error) {
	// Try to use go-idot binary if available
	if devices, err := m.scanWithGoIDot(); err == nil && len(devices) > 0 {
		return devices, nil
	}

	// Fallback: Try macOS system_profiler
	if devices, err := m.scanWithSystemProfiler(); err == nil && len(devices) > 0 {
		return devices, nil
	}

	// If both fail, return empty list (user can manually enter address)
	return []Device{}, nil
}

func (m *Manager) scanWithGoIDot() ([]Device, error) {
	// Try to find go-idot binary
	cmd := exec.Command("go-idot", "btscan", "--scan-time", "5")
	output, err := cmd.CombinedOutput()
	if err != nil {
		return nil, fmt.Errorf("go-idot not found: %w", err)
	}

	// Parse go-idot output
	// Format: Address:XX:XX:XX:XX:XX:XX  RSSI:-XX  Name:IDM-XXXXXX
	devices := []Device{}
	lines := strings.Split(string(output), "\n")
	re := regexp.MustCompile(`Address:([0-9A-Fa-f:]{17})\s+RSSI:-\d+\s+Name:(.+)`)
	
	for _, line := range lines {
		matches := re.FindStringSubmatch(line)
		if len(matches) == 3 {
			devices = append(devices, Device{
				Address: matches[1],
				Name:    strings.TrimSpace(matches[2]),
			})
		}
	}

	return devices, nil
}

func (m *Manager) scanWithSystemProfiler() ([]Device, error) {
	// Use macOS system_profiler to find BLE devices
	cmd := exec.Command("system_profiler", "SPBluetoothDataType", "-xml")
	output, err := cmd.CombinedOutput()
	if err != nil {
		return nil, fmt.Errorf("system_profiler failed: %w", err)
	}

	// Parse XML output for devices with "IDM" in the name
	// This is a simplified parser - system_profiler XML is complex
	devices := []Device{}
	outputStr := string(output)
	
	// Look for IDM- pattern in the output
	re := regexp.MustCompile(`IDM-[\w]+`)
	names := re.FindAllString(outputStr, -1)
	
	// Also try to find MAC addresses near IDM names
	// This is a heuristic approach since system_profiler XML is complex
	macRe := regexp.MustCompile(`([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}`)
	macs := macRe.FindAllString(outputStr, -1)
	
	// Create devices from found names (use first MAC if available)
	for i, name := range names {
		addr := ""
		if i < len(macs) {
			addr = strings.ReplaceAll(macs[i], "-", ":")
		}
		if addr == "" {
			addr = fmt.Sprintf("unknown-%d", i) // Placeholder if no MAC found
		}
		devices = append(devices, Device{
			Address: addr,
			Name:    name,
		})
	}

	return devices, nil
}

func (m *Manager) Connect(address string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	// Verify go-idot is available
	if !m.hasGoIDot() {
		// If go-idot not available, still allow "connection" for testing
		// but mark it as a stub connection
		m.address = address
		m.connected = true
		return fmt.Errorf("go-idot not found - connection is simulated. Install go-idot for actual BLE communication")
	}

	// Test connection by trying to get device info
	// go-idot doesn't have a dedicated connect command, connection happens on first use
	// So we'll verify by trying a simple command
	cmd := exec.Command("go-idot", "showclock", "--target", address, "--off")
	output, err := cmd.CombinedOutput()
	if err != nil {
		// If command fails, device might not be reachable
		return fmt.Errorf("failed to communicate with device %s: %v (output: %s)", address, err, string(output))
	}

	m.address = address
	m.connected = true
	return nil
}

func (m *Manager) Disconnect() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.connected = false
	m.address = ""
}

func (m *Manager) IsConnected() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.connected
}

func (m *Manager) GetAddress() string {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.address
}

func (m *Manager) SendImage(imageData []byte) error {
	m.mu.RLock()
	connected := m.connected
	address := m.address
	m.mu.RUnlock()

	if !connected {
		return fmt.Errorf("not connected to device")
	}

	if address == "" {
		return fmt.Errorf("no device address set")
	}

	// Check if go-idot is available
	if !m.hasGoIDot() {
		return fmt.Errorf("go-idot not found. Please install go-idot to send images. See: https://github.com/nj-designs/go-idot")
	}

	// Save image to temporary file
	tmpFile, err := os.CreateTemp("", "idotmatrix-*.png")
	if err != nil {
		return fmt.Errorf("failed to create temp file: %w", err)
	}
	defer os.Remove(tmpFile.Name())
	defer tmpFile.Close()

	if _, err := tmpFile.Write(imageData); err != nil {
		return fmt.Errorf("failed to write temp file: %w", err)
	}
	tmpFile.Close()

	// Use go-idot to send the image
	cmd := exec.Command("go-idot", "showimage", "--target", address, "--file", tmpFile.Name())
	output, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("failed to send image: %v (output: %s)", err, string(output))
	}

	return nil
}

func (m *Manager) HasGoIDot() bool {
	return m.hasGoIDot()
}

func (m *Manager) hasGoIDot() bool {
	// Check if go-idot is in PATH
	cmd := exec.Command("which", "go-idot")
	if err := cmd.Run(); err == nil {
		return true
	}

	// Also check common installation locations
	homeDir, err := os.UserHomeDir()
	if err == nil {
		commonPaths := []string{
			filepath.Join(homeDir, "go", "bin", "go-idot"),
			filepath.Join(homeDir, ".local", "bin", "go-idot"),
			"/usr/local/bin/go-idot",
			"/opt/homebrew/bin/go-idot",
		}
		for _, path := range commonPaths {
			if _, err := os.Stat(path); err == nil {
				return true
			}
		}
	}

	return false
}

// encodeImageForIDotMatrix converts an image to the format expected by iDotMatrix
// The iDotMatrix expects a 64x64 image in RGB565 format (2 bytes per pixel)
func encodeImageForIDotMatrix(img image.Image) []byte {
	bounds := img.Bounds()
	width := bounds.Dx()
	height := bounds.Dy()

	// Ensure image is 64x64
	if width != 64 || height != 64 {
		// Resize if needed (should already be 64x64 from processing pipeline)
		// For now, assume it's already 64x64
	}

	// Allocate buffer for RGB565 data (64 * 64 * 2 bytes)
	data := make([]byte, 64*64*2)
	idx := 0

	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			// Get pixel color
			c := img.At(x, y)
			r, g, b, _ := c.RGBA()

			// Convert to RGB565 (5 bits red, 6 bits green, 5 bits blue)
			r5 := uint16((r >> 8) >> 3)
			g6 := uint16((g >> 8) >> 2)
			b5 := uint16((b >> 8) >> 3)

			rgb565 := (r5 << 11) | (g6 << 5) | b5

			// Write as little-endian
			binary.LittleEndian.PutUint16(data[idx:idx+2], rgb565)
			idx += 2
		}
	}

	// TODO: Wrap in iDotMatrix protocol packet format
	// The actual protocol may have headers, checksums, etc.
	// This will be determined by examining go-idot's implementation
	
	return data
}
