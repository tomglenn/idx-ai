package spotify

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"net/http"
	"sync"

	"golang.org/x/oauth2"
)

// TokenStorage handles OAuth token storage in memory
type TokenStorage struct {
	mu    sync.RWMutex
	token *oauth2.Token
}

func NewTokenStorage() *TokenStorage {
	return &TokenStorage{}
}

func (ts *TokenStorage) GetToken() *oauth2.Token {
	ts.mu.RLock()
	defer ts.mu.RUnlock()
	return ts.token
}

func (ts *TokenStorage) SetToken(token *oauth2.Token) {
	ts.mu.Lock()
	defer ts.mu.Unlock()
	ts.token = token
}

// OAuthConfig holds Spotify OAuth configuration
type OAuthConfig struct {
	config       *oauth2.Config
	tokenStorage *TokenStorage
}

// NewOAuthConfig creates a new OAuth configuration
func NewOAuthConfig(clientID, clientSecret, redirectURL string) *OAuthConfig {
	config := &oauth2.Config{
		ClientID:     clientID,
		ClientSecret: clientSecret,
		RedirectURL:  redirectURL,
		Scopes:       []string{"user-read-currently-playing", "user-read-playback-state"},
		Endpoint: oauth2.Endpoint{
			AuthURL:  "https://accounts.spotify.com/authorize",
			TokenURL: "https://accounts.spotify.com/api/token",
		},
	}

	return &OAuthConfig{
		config:       config,
		tokenStorage: NewTokenStorage(),
	}
}

// GetAuthURL generates the authorization URL
func (oc *OAuthConfig) GetAuthURL(state string) string {
	return oc.config.AuthCodeURL(state, oauth2.AccessTypeOffline)
}

// ExchangeCode exchanges authorization code for tokens
func (oc *OAuthConfig) ExchangeCode(code string) (*oauth2.Token, error) {
	token, err := oc.config.Exchange(oauth2.NoContext, code)
	if err != nil {
		return nil, fmt.Errorf("failed to exchange code: %w", err)
	}

	oc.tokenStorage.SetToken(token)
	return token, nil
}

// GetClient returns an HTTP client with valid token
func (oc *OAuthConfig) GetClient() (*http.Client, error) {
	token := oc.tokenStorage.GetToken()
	if token == nil {
		return nil, fmt.Errorf("not authenticated")
	}

	// Check if token needs refresh
	if !token.Valid() && token.RefreshToken != "" {
		newToken, err := oc.config.TokenSource(oauth2.NoContext, token).Token()
		if err != nil {
			return nil, fmt.Errorf("failed to refresh token: %w", err)
		}
		oc.tokenStorage.SetToken(newToken)
		token = newToken
	}

	if !token.Valid() {
		return nil, fmt.Errorf("token invalid and no refresh token available")
	}

	return oc.config.Client(oauth2.NoContext, token), nil
}

// GenerateState generates a random state string for OAuth
func GenerateState() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.URLEncoding.EncodeToString(b), nil
}
