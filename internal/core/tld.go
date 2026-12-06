package core

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// DefaultTLD adalah akhiran domain lokal bawaan. Sumber kebenaran ada di berkas <root>/server/tld (ditulis `lab domain set`).
const DefaultTLD = "lab"

// TLDRe: satu sampai tiga label huruf kecil (mis. lab, test, home.arpa). Sama dengan TLD_RE di cli/labcli/domain.py.
var TLDRe = regexp.MustCompile(`^[a-z]([a-z0-9-]{0,18}[a-z0-9])?(\.[a-z]([a-z0-9-]{0,18}[a-z0-9])?){0,2}\z`)

func readTLDFile(root, name string) string {
	b, err := os.ReadFile(filepath.Join(root, "server", name))
	if err != nil {
		return ""
	}
	v := strings.ToLower(strings.TrimSpace(string(b)))
	if len(v) > 40 || !TLDRe.MatchString(v) {
		return ""
	}
	return v
}

// ReadTLD membaca akhiran domain lokal yang berlaku; berkas hilang atau isinya tidak sah jatuh ke "lab".
func ReadTLD(root string) string {
	if v := readTLDFile(root, "tld"); v != "" {
		return v
	}
	return DefaultTLD
}

// ActiveTLDs: akhiran yang sedang dilayani, yang utama lebih dulu. Selama migrasi akhiran lama (server/tld-old) ikut dilayani.
func ActiveTLDs(root string) []string {
	out := []string{ReadTLD(root)}
	if old := readTLDFile(root, "tld-old"); old != "" && old != out[0] {
		out = append(out, old)
	}
	return out
}
