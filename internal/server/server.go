package server

import (
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"sync"

	"idx-ai/internal/ble"
	"idx-ai/internal/openai"
	"idx-ai/internal/spotify"
	"idx-ai/internal/weather"
)

type Server struct {
	*http.Server
	bleManager    *ble.Manager
	openaiClient  *openai.Client
	weatherClient *weather.Client
	spotifyOAuth  *spotify.OAuthConfig
	spotifyClient *spotify.Client
	mu            sync.RWMutex
	currentImage  []byte
	webFS         fs.FS
}

func NewServer(port int, webFS fs.FS) *Server {
	openaiKey := os.Getenv("OPENAI_API_KEY")
	if openaiKey == "" {
		log.Fatal("OPENAI_API_KEY environment variable is required")
	}

	s := &Server{
		bleManager:    ble.NewManager(),
		openaiClient:  openai.NewClient(openaiKey),
		weatherClient: weather.NewClient(),
		webFS:         webFS,
	}

	// Initialize Spotify if credentials are provided
	spotifyClientID := os.Getenv("SPOTIFY_CLIENT_ID")
	spotifyClientSecret := os.Getenv("SPOTIFY_CLIENT_SECRET")
	if spotifyClientID != "" && spotifyClientSecret != "" {
		// Use the server's port for redirect URL
		// Spotify requires 127.0.0.1 instead of localhost
		redirectURL := fmt.Sprintf("http://127.0.0.1:%d/api/spotify/callback", port)
		s.spotifyOAuth = spotify.NewOAuthConfig(spotifyClientID, spotifyClientSecret, redirectURL)
		s.spotifyClient = spotify.NewClient(s.spotifyOAuth)
		log.Printf("Spotify OAuth configured (redirect: %s)", redirectURL)
	} else {
		log.Println("Spotify not configured (SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET not set)")
	}

	mux := http.NewServeMux()

	// Web UI
	mux.Handle("/", http.FileServer(http.FS(webFS)))

	// API routes
	mux.HandleFunc("/api/scan", s.handleScan)
	mux.HandleFunc("/api/connect", s.handleConnect)
	mux.HandleFunc("/api/disconnect", s.handleDisconnect)
	mux.HandleFunc("/api/status", s.handleStatus)
	mux.HandleFunc("/api/generate", s.handleGenerate)
	mux.HandleFunc("/api/send", s.handleSend)
	mux.HandleFunc("/api/weather", s.handleWeather)
	mux.HandleFunc("/api/spotify/auth", s.handleSpotifyAuth)
	mux.HandleFunc("/api/spotify/callback", s.handleSpotifyCallback)
	mux.HandleFunc("/api/spotify/now-playing", s.handleSpotifyNowPlaying)

	s.Server = &http.Server{
		Addr:    fmt.Sprintf(":%d", port),
		Handler: mux,
	}

	return s
}
