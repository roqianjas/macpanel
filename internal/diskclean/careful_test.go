package diskclean

import (
	"os"
	"regexp"
	"testing"
)

// Setiap entri tingkat Hati-hati di katalog Python yang idnya tetap harus dikenali careful(); kalau tidak, panel tidak mengirim
// --confirm-careful dan tombol hapusnya diam-diam "dilewati".
func TestCarefulStaticMatchesCatalog(t *testing.T) {
	b, err := os.ReadFile("../../cli/labcli/clean.py")
	if err != nil {
		t.Fatal(err)
	}
	re := regexp.MustCompile(`(?s)E\(\s*"([a-z0-9-]+)",\s*"[^"]*",\s*"careful"`)
	found := map[string]bool{}
	for _, m := range re.FindAllStringSubmatch(string(b), -1) {
		found[m[1]] = true
	}
	if len(found) == 0 {
		t.Fatal("tidak ada entri careful bernama tetap yang terbaca; pola tes perlu diperbarui")
	}
	for id := range found {
		if len(careful([]string{id})) != 1 {
			t.Errorf("entri careful %q di katalog tidak dikenali careful() di Go", id)
		}
	}
	for id := range carefulStatic {
		if !found[id] {
			t.Errorf("carefulStatic memuat %q yang bukan careful di katalog", id)
		}
	}
}
