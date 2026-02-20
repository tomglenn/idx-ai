package spotify

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
)

// NowPlaying represents the currently playing track
type NowPlaying struct {
	Playing     bool   `json:"playing"`
	TrackName   string `json:"trackName"`
	ArtistName  string `json:"artistName"`
	AlbumArtURL string `json:"albumArtUrl"`
}

// Client handles Spotify Web API requests
type Client struct {
	httpClient *http.Client
	oauth      *OAuthConfig
}

// NewClient creates a new Spotify client
func NewClient(oauth *OAuthConfig) *Client {
	return &Client{
		oauth: oauth,
	}
}

// GetNowPlaying fetches the currently playing track
func (c *Client) GetNowPlaying() (*NowPlaying, error) {
	client, err := c.oauth.GetClient()
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequest("GET", "https://api.spotify.com/v1/me/player/currently-playing", nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create request: %w", err)
	}

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch now playing: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNoContent {
		// Nothing is playing
		return &NowPlaying{Playing: false}, nil
	}

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("spotify API returned status %d: %s", resp.StatusCode, string(body))
	}

	var result struct {
		IsPlaying bool `json:"is_playing"`
		Item      struct {
			Name    string `json:"name"`
			Artists []struct {
				Name string `json:"name"`
			} `json:"artists"`
			Album struct {
				Images []struct {
					URL    string `json:"url"`
					Height int    `json:"height"`
					Width  int    `json:"width"`
				} `json:"images"`
			} `json:"album"`
		} `json:"item"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return nil, fmt.Errorf("failed to decode response: %w", err)
	}

	// Get the smallest album art (usually 64x64 or similar)
	var albumArtURL string
	if len(result.Item.Album.Images) > 0 {
		// Images are sorted by size (largest first), so get the last one
		albumArtURL = result.Item.Album.Images[len(result.Item.Album.Images)-1].URL
	}

	artistName := ""
	if len(result.Item.Artists) > 0 {
		artistName = result.Item.Artists[0].Name
	}

	return &NowPlaying{
		Playing:     result.IsPlaying,
		TrackName:   result.Item.Name,
		ArtistName:  artistName,
		AlbumArtURL: albumArtURL,
	}, nil
}
