package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"regexp"

	"github.com/theb20/FILTER/backend/pkg/apperr"
	"github.com/theb20/FILTER/backend/services/gateway/internal/api"
)

const (
	maxImageBytes = 5 << 20
	maxVideoBytes = 25 << 20
)

var fileNameRE = regexp.MustCompile(`^[a-f0-9]{32}\.(png|jpg|webp|mp4|webm)$`)

// sniffMedia : le format est déduit du contenu, jamais du nom ni du type annoncé.
func sniffMedia(b []byte) (ext, contentType string, ok bool) {
	switch http.DetectContentType(b) {
	case "image/png":
		return "png", "image/png", true
	case "image/jpeg":
		return "jpg", "image/jpeg", true
	case "image/webp":
		return "webp", "image/webp", true
	case "video/webm":
		return "webm", "video/webm", true
	}
	if len(b) >= 4 && bytes.Equal(b[:4], []byte{0x1a, 0x45, 0xdf, 0xa3}) {
		return "webm", "video/webm", true
	}
	if len(b) >= 12 && string(b[4:8]) == "ftyp" {
		switch string(b[8:12]) {
		case "isom", "iso2", "mp41", "mp42", "avc1", "M4V ":
			return "mp4", "video/mp4", true
		}
	}
	return "", "", false
}

// AdminUploadImage enregistre un média du personnel sous un nom dérivé de son contenu (SHA-256) : un même fichier n'est stocké qu'une fois,
// et le nom ne dépend jamais de ce que l'utilisateur a envoyé.
func (h *handler) AdminUploadImage(_ context.Context, req *api.ImageUpload) (api.AdminUploadImageRes, error) {
	data, err := base64.StdEncoding.DecodeString(req.DataBase64)
	if err != nil {
		return nil, apperr.Validation("média illisible", apperr.Field{Pointer: "/dataBase64", Code: apperr.CodeValidation, Message: "contenu base64 invalide"})
	}
	if len(data) == 0 {
		return nil, apperr.Validation("média vide", apperr.Field{Pointer: "/dataBase64", Code: apperr.CodeValidation, Message: "le fichier ne peut pas être vide"})
	}
	ext, _, ok := sniffMedia(data)
	if !ok {
		return nil, apperr.Validation("format non pris en charge", apperr.Field{Pointer: "/dataBase64", Code: apperr.CodeValidation, Message: "PNG, JPEG, WebP, MP4 ou WebM uniquement"})
	}
	maxBytes := maxImageBytes
	if ext == "mp4" || ext == "webm" {
		maxBytes = maxVideoBytes
	}
	if len(data) > maxBytes {
		message := "5 Mo maximum pour une image, 25 Mo pour une vidéo"
		return nil, apperr.Validation("média trop lourd", apperr.Field{Pointer: "/dataBase64", Code: apperr.CodeValidation, Message: message})
	}
	sum := sha256.Sum256(data)
	name := hex.EncodeToString(sum[:16]) + "." + ext
	dir := h.srv.cfg.UploadDir
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return nil, apperr.Internal(err)
	}
	dst := filepath.Join(dir, name)
	if _, err := os.Stat(dst); errors.Is(err, os.ErrNotExist) {
		tmp, err := os.CreateTemp(dir, ".up-*")
		if err != nil {
			return nil, apperr.Internal(err)
		}
		_, werr := tmp.Write(data)
		cerr := tmp.Close()
		if werr != nil || cerr != nil {
			_ = os.Remove(tmp.Name())
			return nil, apperr.Internal(errors.Join(werr, cerr))
		}
		if err := os.Rename(tmp.Name(), dst); err != nil {
			_ = os.Remove(tmp.Name())
			return nil, apperr.Internal(err)
		}
	}
	return &api.ImageUploaded{URL: "/v1/files/" + name}, nil
}

// GetUploadedImage sert un média téléversé. Le nom est contrôlé par l'expression du contrat ET ici.
func (h *handler) GetUploadedImage(_ context.Context, p api.GetUploadedImageParams) (api.GetUploadedImageRes, error) {
	if !fileNameRE.MatchString(p.Name) {
		return nil, apperr.NotFound("média introuvable")
	}
	b, err := os.ReadFile(filepath.Join(h.srv.cfg.UploadDir, p.Name)) // ≤ 25 Mo : lue en entier, aucun descripteur laissé ouvert
	if err != nil {
		return nil, apperr.NotFound("média introuvable")
	}
	f := bytes.NewReader(b)
	cache := api.NewOptString("public, max-age=31536000, immutable") // le nom est le hash du contenu : il ne change jamais
	switch filepath.Ext(p.Name) {
	case ".png":
		return &api.GetUploadedImageOKImagePNGHeaders{CacheControl: cache, Response: api.GetUploadedImageOKImagePNG{Data: f}}, nil
	case ".webp":
		return &api.GetUploadedImageOKImageWEBPHeaders{CacheControl: cache, Response: api.GetUploadedImageOKImageWEBP{Data: f}}, nil
	case ".mp4":
		return &api.GetUploadedImageOKVideoMP4Headers{CacheControl: cache, Response: api.GetUploadedImageOKVideoMP4{Data: f}}, nil
	case ".webm":
		return &api.GetUploadedImageOKVideoWebmHeaders{CacheControl: cache, Response: api.GetUploadedImageOKVideoWebm{Data: f}}, nil
	}
	return &api.GetUploadedImageOKImageJpegHeaders{CacheControl: cache, Response: api.GetUploadedImageOKImageJpeg{Data: f}}, nil
}
