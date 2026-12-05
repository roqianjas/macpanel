package core

import (
	"fmt"
	"strings"
	"testing"
)

func TestLimitedBufKeepsFinalResultAfterHugeProgress(t *testing.T) {
	var b limitedBuf
	for i := 0; i < 20000; i++ {
		fmt.Fprintf(&b, " 591bf1e28ed5 Downloading %d.00MB\n", i%90)
		if i%500 == 0 {
			fmt.Fprintf(&b, " 3283c267bbe2 Pull complete %d\n", i)
		}
	}
	b.Write([]byte("OK: Uptime Kuma 2 terpasang di https://kuma.lab\n"))
	got := b.String()
	if len(got) > MaxOutput {
		t.Fatalf("melebihi batas: %d", len(got))
	}
	if !strings.HasSuffix(got, "terpasang di https://kuma.lab\n") {
		t.Fatalf("pesan akhir hilang: %q", got[max(0, len(got)-120):])
	}
	if strings.Count(got, "591bf1e28ed5 Downloading") != 1 {
		t.Fatalf("progres tidak dipadatkan: %d baris", strings.Count(got, "591bf1e28ed5 Downloading"))
	}
	if strings.Contains(got, "bagian tengah dipotong") {
		t.Fatal("pemotongan tidak perlu: setelah dipadatkan harusnya muat")
	}
}

func TestLimitedBufKeepsHeadAndTailWhenOutputIsPlainlyHuge(t *testing.T) {
	var b limitedBuf
	b.Write([]byte("AWAL-PENTING\n"))
	line := strings.Repeat("x", 99) + "\n"
	for i := 0; i < 8000; i++ { // 800 KB tanpa baris progres
		b.Write([]byte(line))
	}
	b.Write([]byte("AKHIR-PENTING\n"))
	got := b.String()
	if len(got) > MaxOutput {
		t.Fatalf("melebihi batas: %d", len(got))
	}
	if !strings.HasPrefix(got, "AWAL-PENTING") || !strings.HasSuffix(got, "AKHIR-PENTING\n") || !strings.Contains(got, "bagian tengah dipotong") {
		t.Fatalf("awal/akhir/penanda salah: %q ... %q", got[:20], got[len(got)-20:])
	}
}

func TestLimitedBufSmallOutputUntouched(t *testing.T) {
	var b limitedBuf
	b.Write([]byte("satu\ndua\n"))
	if b.String() != "satu\ndua\n" {
		t.Fatalf("%q", b.String())
	}
	if n, err := b.Write([]byte("x")); n != 1 || err != nil {
		t.Fatal(n, err)
	}
}
