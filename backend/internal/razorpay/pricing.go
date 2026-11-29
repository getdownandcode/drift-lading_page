package razorpay

import (
	"fmt"
	"strings"
)

// Plan tiers supported by Drift billing.
const (
	TierMonthly    = "monthly"
	TierYearly     = "yearly"
	TierLifetime   = "lifetime"
	TierAdminGrant = "admin_grant"
)

// Supported currencies in minor units (paise / cents).
const (
	CurrencyINR = "INR"
	CurrencyUSD = "USD"
)

// BaseAmountMinor returns the canonical list price in minor units (paise for INR, cents for USD).
func BaseAmountMinor(tier, currency string) (int, error) {
	normTier := strings.ToLower(strings.TrimSpace(tier))
	normCurrency := strings.ToUpper(strings.TrimSpace(currency))

	switch normTier {
	case TierMonthly:
		switch normCurrency {
		case CurrencyINR:
			return 19900, nil
		case CurrencyUSD:
			return 399, nil
		}
	case TierYearly:
		switch normCurrency {
		case CurrencyINR:
			return 149900, nil
		case CurrencyUSD:
			return 2400, nil
		}
	case TierLifetime:
		switch normCurrency {
		case CurrencyINR:
			return 349900, nil
		case CurrencyUSD:
			return 4900, nil
		}
	}
	return 0, fmt.Errorf("unsupported plan_tier %q or currency %q", tier, currency)
}

// ComputeDiscount calculates saved and final minor-unit prices for percent or fixed discounts.
func ComputeDiscount(baseAmountMinor int, discountType string, percentOff, amountMinor *int) (savedMinor int, finalMinor int, err error) {
	if baseAmountMinor < 0 {
		return 0, 0, fmt.Errorf("base amount must be non-negative")
	}

	switch strings.ToLower(strings.TrimSpace(discountType)) {
	case "percent":
		if percentOff == nil || *percentOff < 1 || *percentOff > 100 {
			return 0, 0, fmt.Errorf("percent_off must be between 1 and 100")
		}
		saved := (baseAmountMinor * (*percentOff)) / 100
		if saved > baseAmountMinor {
			saved = baseAmountMinor
		}
		return saved, baseAmountMinor - saved, nil
	case "fixed":
		if amountMinor == nil || *amountMinor <= 0 {
			return 0, 0, fmt.Errorf("amount_minor must be positive")
		}
		saved := *amountMinor
		if saved > baseAmountMinor {
			saved = baseAmountMinor
		}
		return saved, baseAmountMinor - saved, nil
	default:
		return 0, 0, fmt.Errorf("unsupported discount_type %q", discountType)
	}
}

// MinorToMajor converts minor currency units (paise/cents) to major units (rupees/dollars).
func MinorToMajor(amountMinor int) float64 {
	return float64(amountMinor) / 100.0
}
