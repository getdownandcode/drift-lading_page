package razorpay

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"
)

// VerifyWebhookSignature verifies X-Razorpay-Signature against the raw unparsed request body
// using HMAC-SHA256 and constant-time hmac.Equal.
func VerifyWebhookSignature(rawBody []byte, signatureHeader, webhookSecret string) bool {
	secret := strings.TrimSpace(webhookSecret)
	sig := strings.TrimSpace(signatureHeader)
	if secret == "" || sig == "" {
		return false
	}

	provided, err := hex.DecodeString(sig)
	if err != nil || len(provided) != sha256.Size {
		return false
	}

	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(rawBody)
	expected := mac.Sum(nil)

	return hmac.Equal(expected, provided)
}

// VerifyOrderPaymentSignature verifies Razorpay Checkout's order_id|payment_id HMAC-SHA256 signature.
func VerifyOrderPaymentSignature(orderID, paymentID, signature, keySecret string) bool {
	if strings.TrimSpace(orderID) == "" || strings.TrimSpace(paymentID) == "" {
		return false
	}
	return verifyHMACString(strings.TrimSpace(orderID)+"|"+strings.TrimSpace(paymentID), signature, keySecret)
}

// VerifySubscriptionPaymentSignature verifies Razorpay Checkout's payment_id|subscription_id HMAC-SHA256 signature.
func VerifySubscriptionPaymentSignature(paymentID, subscriptionID, signature, keySecret string) bool {
	if strings.TrimSpace(paymentID) == "" || strings.TrimSpace(subscriptionID) == "" {
		return false
	}
	return verifyHMACString(strings.TrimSpace(paymentID)+"|"+strings.TrimSpace(subscriptionID), signature, keySecret)
}

func verifyHMACString(payload, signature, secret string) bool {
	sec := strings.TrimSpace(secret)
	sig := strings.TrimSpace(signature)
	if sec == "" || sig == "" {
		return false
	}
	provided, err := hex.DecodeString(sig)
	if err != nil || len(provided) != sha256.Size {
		return false
	}
	mac := hmac.New(sha256.New, []byte(sec))
	mac.Write([]byte(payload))
	expected := mac.Sum(nil)
	return hmac.Equal(expected, provided)
}
