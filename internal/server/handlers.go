package server

import (
	"encoding/json"
	"log"
	"net/http"
	"strconv"

	"idx-ai/internal/ble"
)

type ScanResponse struct {
	Devices []ble.Device `json:"devices"`
}

type ConnectRequest struct {
	Address string `json:"address"`
}

type StatusResponse struct {
	Connected bool   `json:"connected"`
	HasImage  bool   `json:"hasImage"`
	StatusMsg string `json:"statusMsg,omitempty"`
}

type GenerateRequest struct {
	Prompt string `json:"prompt"`
}

func (s *Server) handleScan(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	devices, err := s.bleManager.Scan()
	if err != nil {
		log.Printf("Scan error (non-fatal): %v", err)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(ScanResponse{Devices: devices})
}

func (s *Server) handleConnect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req ConnectRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if err := s.bleManager.Connect(req.Address); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleDisconnect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	s.bleManager.Disconnect()
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	s.mu.RLock()
	hasImage := len(s.currentImage) > 0
	s.mu.RUnlock()

	status := StatusResponse{
		Connected: s.bleManager.IsConnected(),
		HasImage:  hasImage,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(status)
}

func (s *Server) handleGenerate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req GenerateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if req.Prompt == "" {
		http.Error(w, "Prompt is required", http.StatusBadRequest)
		return
	}

	// Generate image with OpenAI (returns 64x64 PNG)
	imageData, err := s.openaiClient.GenerateImage(req.Prompt)
	if err != nil {
		log.Printf("Error generating image: %v", err)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	// Store image
	s.mu.Lock()
	s.currentImage = imageData
	s.mu.Unlock()

	// Return the base image as PNG (clock overlay is applied client-side)
	w.Header().Set("Content-Type", "image/png")
	w.Write(imageData)
}

func (s *Server) handleSend(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	s.mu.RLock()
	imageData := s.currentImage
	s.mu.RUnlock()

	if len(imageData) == 0 {
		http.Error(w, "No image to send", http.StatusBadRequest)
		return
	}

	if err := s.bleManager.SendImage(imageData); err != nil {
		log.Printf("Error sending image: %v", err)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleWeather(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Parse query parameters
	latStr := r.URL.Query().Get("lat")
	lngStr := r.URL.Query().Get("lng")

	if latStr == "" || lngStr == "" {
		http.Error(w, "lat and lng query parameters are required", http.StatusBadRequest)
		return
	}

	lat, err := strconv.ParseFloat(latStr, 64)
	if err != nil {
		http.Error(w, "Invalid lat parameter", http.StatusBadRequest)
		return
	}

	lng, err := strconv.ParseFloat(lngStr, 64)
	if err != nil {
		http.Error(w, "Invalid lng parameter", http.StatusBadRequest)
		return
	}

	// Fetch weather data
	weatherData, err := s.weatherClient.GetWeather(lat, lng)
	if err != nil {
		log.Printf("Error fetching weather: %v", err)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(weatherData)
}
