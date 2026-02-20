package weather

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// WeatherData represents the weather information
type WeatherData struct {
	Temperature float64 `json:"temperature"`
	Condition   string  `json:"condition"`
	Icon        string  `json:"icon"`
	Description string  `json:"description"`
}

// Client handles weather API requests with caching
type Client struct {
	mu          sync.RWMutex
	cache       map[string]*cacheEntry
	cacheExpiry time.Duration
}

type cacheEntry struct {
	data      *WeatherData
	timestamp time.Time
}

// NewClient creates a new weather client
func NewClient() *Client {
	return &Client{
		cache:       make(map[string]*cacheEntry),
		cacheExpiry: 15 * time.Minute,
	}
}

// GetWeather fetches weather data for the given coordinates
// Uses Open-Meteo API (free, no API key required)
func (c *Client) GetWeather(lat, lng float64) (*WeatherData, error) {
	// Create cache key from coordinates (rounded to 2 decimal places)
	cacheKey := fmt.Sprintf("%.2f,%.2f", lat, lng)

	// Check cache first
	c.mu.RLock()
	if entry, ok := c.cache[cacheKey]; ok {
		if time.Since(entry.timestamp) < c.cacheExpiry {
			c.mu.RUnlock()
			return entry.data, nil
		}
	}
	c.mu.RUnlock()

	// Fetch from API
	data, err := c.fetchFromAPI(lat, lng)
	if err != nil {
		return nil, err
	}

	// Update cache
	c.mu.Lock()
	c.cache[cacheKey] = &cacheEntry{
		data:      data,
		timestamp: time.Now(),
	}
	c.mu.Unlock()

	return data, nil
}

func (c *Client) fetchFromAPI(lat, lng float64) (*WeatherData, error) {
	// Open-Meteo API endpoint for current weather
	url := fmt.Sprintf("https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,weather_code&timezone=auto", lat, lng)

	resp, err := http.Get(url)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch weather: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("weather API returned status %d", resp.StatusCode)
	}

	var result struct {
		Current struct {
			Temperature2m float64 `json:"temperature_2m"`
			WeatherCode   int     `json:"weather_code"`
		} `json:"current"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return nil, fmt.Errorf("failed to decode weather response: %w", err)
	}

	// Map WMO weather code to condition and icon
	condition, icon, description := mapWeatherCode(result.Current.WeatherCode)

	return &WeatherData{
		Temperature: result.Current.Temperature2m,
		Condition:   condition,
		Icon:        icon,
		Description: description,
	}, nil
}

// mapWeatherCode maps WMO weather code to condition, icon, and description
// Based on WMO Weather interpretation codes (WW)
func mapWeatherCode(code int) (condition, icon, description string) {
	switch {
	case code == 0:
		return "clear", "sun", "Clear sky"
	case code == 1 || code == 2:
		return "partly_cloudy", "cloud_sun", "Partly cloudy"
	case code == 3:
		return "overcast", "cloud", "Overcast"
	case code >= 45 && code <= 48:
		return "fog", "fog", "Fog"
	case code >= 51 && code <= 55:
		return "drizzle", "cloud_drizzle", "Drizzle"
	case code >= 56 && code <= 57:
		return "freezing_drizzle", "cloud_snow", "Freezing drizzle"
	case code >= 61 && code <= 65:
		return "rain", "cloud_rain", "Rain"
	case code >= 66 && code <= 67:
		return "freezing_rain", "cloud_snow", "Freezing rain"
	case code >= 71 && code <= 77:
		return "snow", "snow", "Snow"
	case code >= 80 && code <= 82:
		return "rain_showers", "cloud_rain", "Rain showers"
	case code >= 85 && code <= 86:
		return "snow_showers", "snow", "Snow showers"
	case code >= 95:
		return "thunderstorm", "cloud_lightning", "Thunderstorm"
	default:
		return "unknown", "cloud", "Unknown"
	}
}
