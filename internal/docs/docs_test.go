package docs

import (
	"os"
	"path/filepath"
	"testing"
)

func write(t *testing.T, p, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestDocsDirPicksLanguageFolderWithSafeFallback(t *testing.T) {
	root := t.TempDir()
	write(t, filepath.Join(root, "docs", "01-a.md"), "# Satu\n")
	write(t, filepath.Join(root, "docs", "en", "01-a.md"), "# One\n")
	write(t, filepath.Join(root, "docs", "fr", "README.txt"), "bukan dokumen")
	if err := os.Symlink(filepath.Join(root, "docs", "en"), filepath.Join(root, "docs", "de")); err != nil {
		t.Fatal(err)
	}
	cases := []struct{ lang, want string }{
		{"", "id"}, {"id", "id"}, {"en", "en"},
		{"fr", "id"},  // folder ada tetapi tanpa .md
		{"de", "id"},  // symlink ditolak
		{"zz", "id"},  // tidak ada
		{"../", "id"}, // bukan dua huruf kecil
		{"EN", "id"},  // huruf besar ditolak
		{"en/x", "id"},
		{"en\x00", "id"},
	}
	for _, c := range cases {
		_, got := docsDir(root, c.lang)
		if got != c.want {
			t.Errorf("lang %q: dilayani %q, mau %q", c.lang, got, c.want)
		}
	}
	d, _ := docsDir(root, "en")
	items := listDocs(d)
	if len(items) != 1 || items[0].Title != "One" || items[0].Name != "01-a" {
		t.Fatalf("isi en salah: %+v", items)
	}
	d, _ = docsDir(root, "id")
	if it := listDocs(d); len(it) != 1 || it[0].Title != "Satu" {
		t.Fatalf("isi id salah: %+v", it)
	}
}

func TestListDocsIgnoresBadNamesAndNonRegularFiles(t *testing.T) {
	dir := t.TempDir()
	write(t, filepath.Join(dir, "01-ok.md"), "# Ok\n")
	write(t, filepath.Join(dir, "README.md"), "# Tidak\n")
	write(t, filepath.Join(dir, "1-x.md"), "# Tidak\n")
	write(t, filepath.Join(dir, "02-Besar.md"), "# Tidak\n")
	if err := os.Symlink(filepath.Join(dir, "01-ok.md"), filepath.Join(dir, "03-link.md")); err != nil {
		t.Fatal(err)
	}
	got := listDocs(dir)
	if len(got) != 1 || got[0].Name != "01-ok" {
		t.Fatalf("%+v", got)
	}
}
