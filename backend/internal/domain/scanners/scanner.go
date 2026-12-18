package scanners

import "screener/backend/internal/usecase/filtering"

type Scanner struct {
	ID          string                `json:"id"`
	Name        string                `json:"name"`
	Description string                `json:"description"`
	Conditions  []filtering.Condition `json:"conditions"`
}
