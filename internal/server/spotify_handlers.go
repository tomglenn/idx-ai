package server

import (
	"encoding/json"
	"log"
	"net/http"

	"idx-ai/internal/spotify"
)

func (s *Server) handleSpotifyAuth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.spotifyOAuth == nil {
		http.Error(w, "Spotify not configured", http.StatusInternalServerError)
		return
	}

	state, err := spotify.GenerateState()
	if err != nil {
		http.Error(w, "Failed to generate state", http.StatusInternalServerError)
		return
	}

	// Store state in session/cookie (simplified: store in memory for now)
	// In production, use proper session management
	authURL := s.spotifyOAuth.GetAuthURL(state)

	// Return JSON with auth URL for frontend to redirect
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"authUrl": authURL,
	})
}

func (s *Server) handleSpotifyCallback(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.spotifyOAuth == nil {
		http.Error(w, "Spotify not configured", http.StatusInternalServerError)
		return
	}

	code := r.URL.Query().Get("code")
	if code == "" {
		http.Error(w, "Missing authorization code", http.StatusBadRequest)
		return
	}

	_, err := s.spotifyOAuth.ExchangeCode(code)
	if err != nil {
		log.Printf("Spotify OAuth error: %v", err)
		http.Error(w, "Failed to exchange code", http.StatusInternalServerError)
		return
	}

	// Redirect to frontend with success
	redirectURL := "/?spotify=connected"
	http.Redirect(w, r, redirectURL, http.StatusFound)
}

func (s *Server) handleSpotifyNowPlaying(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.spotifyClient == nil {
		http.Error(w, "Spotify not configured", http.StatusInternalServerError)
		return
	}

	nowPlaying, err := s.spotifyClient.GetNowPlaying()
	if err != nil {
		// Check if it's an auth error
		if err.Error() == "not authenticated" {
			w.WriteHeader(http.StatusUnauthorized)
			json.NewEncoder(w).Encode(map[string]string{
				"error": "not_authenticated",
			})
			return
		}

		log.Printf("Spotify now playing error: %v", err)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	if !nowPlaying.Playing {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(nowPlaying)
}
