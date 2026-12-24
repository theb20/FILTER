package domain

import "testing"

func TestAdresseDImage(t *testing.T) {
	for u, ok := range map[string]bool{
		"/v1/files/0123456789abcdef0123456789abcdef.jpg": true, "https://cdn.exemple.com/a.png": true,
		"http://exemple.com/a.png": false, "javascript:alert(1)": false, "data:image/png;base64,AAA": false, "//evil.com/a.png": false, "/v1/files/../secret": false, "": false,
	} {
		if mediaURL(u) != ok {
			t.Errorf("mediaURL(%q) = %v", u, !ok)
		}
	}
}

func TestValidationMediasAvis(t *testing.T) {
	field := Field{Name: "media", Type: "media"}
	withinLimit := make([]any, 30)
	for i := range withinLimit {
		withinLimit[i] = "https://cdn.example.com/review.mp4"
	}
	overLimit := append(withinLimit, "https://cdn.example.com/extra.jpg")
	for _, tt := range []struct {
		name string
		val  any
		ok   bool
	}{
		{"images and videos", []any{"/v1/files/0123456789abcdef0123456789abcdef.jpg", "https://cdn.example.com/review.mp4"}, true},
		{"30 items", withinLimit, true},
		{"non-https URL", []any{"http://cdn.example.com/review.mp4"}, false},
		{"invalid local extension", []any{"/v1/files/0123456789abcdef0123456789abcdef.svg"}, false},
		{"31 items", overLimit, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, err := field.check(tt.val)
			if (err == nil) != tt.ok {
				t.Fatalf("check(%v) error = %v, want valid=%v", tt.val, err, tt.ok)
			}
		})
	}
}
