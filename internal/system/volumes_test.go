package system

import (
	"testing"
	"time"
)

func TestVolCacheServesFreshThenRefetchesWhenStale(t *testing.T) {
	var c volCache
	calls := 0
	fetch := func() ([]Volume, bool) { calls++; return []Volume{{Name: "A", Total: 10}}, true }
	t0 := time.Unix(1_800_000_000, 0)
	c.get(t0, fetch)
	c.get(t0.Add(volumesTTL-time.Second), fetch)
	if calls != 1 {
		t.Fatalf("dalam TTL tidak boleh memanggil lab lagi: %d", calls)
	}
	c.get(t0.Add(volumesTTL+time.Second), fetch)
	if calls != 2 {
		t.Fatalf("setelah TTL harus mengambil ulang: %d", calls)
	}
}

func TestVolCacheKeepsLastGoodOnFailureAndRetriesSoon(t *testing.T) {
	var c volCache
	ok := true
	calls := 0
	fetch := func() ([]Volume, bool) {
		calls++
		if ok {
			return []Volume{{Name: "HDD - RA"}}, true
		}
		return nil, false
	}
	t0 := time.Unix(1_800_000_000, 0)
	c.get(t0, fetch)
	ok = false
	got := c.get(t0.Add(2*volumesTTL), fetch)
	if len(got) != 1 || got[0].Name != "HDD - RA" {
		t.Fatalf("gagal membaca tidak boleh menghilangkan disk dari layar: %v", got)
	}
	n := calls
	c.get(t0.Add(2*volumesTTL+3*time.Second), fetch)
	if calls != n {
		t.Fatal("setelah gagal jangan menembak lab tiap permintaan")
	}
	ok = true
	c.get(t0.Add(2*volumesTTL+11*time.Second), fetch)
	if calls != n+1 {
		t.Fatal("harus mencoba lagi sekitar 10 detik setelah gagal")
	}
}

func TestVolCacheFirstFailureReturnsNilAndDoesNotPoisonCache(t *testing.T) {
	var c volCache
	if got := c.get(time.Unix(1, 0), func() ([]Volume, bool) { return nil, false }); got != nil {
		t.Fatalf("gagal pertama harus nil: %v", got)
	}
	if got := c.get(time.Unix(2, 0), func() ([]Volume, bool) { return []Volume{{Name: "X"}}, true }); len(got) != 1 {
		t.Fatal("setelah gagal pertama, percobaan berikutnya harus langsung jalan")
	}
}
