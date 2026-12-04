package system

import (
	"os"
	"path/filepath"
	"testing"
)

func writeCfg(t *testing.T, home, name, body string) {
	t.Helper()
	d := filepath.Join(home, ".config/macminiops")
	if err := os.MkdirAll(d, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(d, name), []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestBackupScheduleReadsConf(t *testing.T) {
	h := t.TempDir()
	if a, e := backupSchedule(h); !a || e != 1 {
		t.Fatalf("tanpa berkas: aktif harian, dapat %v %d", a, e)
	}
	writeCfg(t, h, "backup.conf", "KEEP=4\nENABLED=1\nEVERY_DAYS=7\n")
	if a, e := backupSchedule(h); !a || e != 7 {
		t.Fatalf("mingguan aktif: %v %d", a, e)
	}
	writeCfg(t, h, "backup.conf", "ENABLED=0\nEVERY_DAYS=7\n")
	if a, _ := backupSchedule(h); a {
		t.Fatal("ENABLED=0 harus nonaktif")
	}
	writeCfg(t, h, "backup.conf", "EVERY_DAYS=99\n")
	if _, e := backupSchedule(h); e != 1 {
		t.Fatalf("di luar 1-30 diabaikan, dapat %d", e)
	}
}

func TestOffsiteInfoStates(t *testing.T) {
	h := t.TempDir()
	if o := offsiteInfo(h, 1000); o.Configured {
		t.Fatal("tanpa tujuan: tidak terkonfigurasi")
	}
	// DIR harus berawalan /Volumes; gunakan path nyata di bawah /Volumes untuk jalur "terkonfigurasi" tanpa disk
	writeCfg(t, h, "backup-dest.conf", "OFFSITE_DIR=/Volumes/zz-tidak-ada/mm\n")
	o := offsiteInfo(h, 1000)
	if !o.Configured || o.OK || o.Error != "belum pernah tersalin" {
		t.Fatalf("belum pernah tersalin: %+v", o)
	}
	writeCfg(t, h, "offsite-last.json", `{"ok":false,"dir":"/Volumes/zz-tidak-ada/mm","at":900,"error":"disk /Volumes/zz-tidak-ada tidak terpasang"}`)
	if o := offsiteInfo(h, 1000); o.OK || o.Error != "disk /Volumes/zz-tidak-ada tidak terpasang" {
		t.Fatalf("gagal harus membawa alasan yang dicatat skrip: %+v", o)
	}
	writeCfg(t, h, "offsite-last.json", `{"ok":true,"name":"20261204-020000","dir":"/Volumes/disk-lain/mm","at":900}`)
	if o := offsiteInfo(h, 1000); o.OK || o.Error != "belum pernah tersalin" {
		t.Fatalf("catatan untuk tujuan lain harus diabaikan: %+v", o)
	}
	writeCfg(t, h, "offsite-last.json", `{"ok":true,"name":"20261204-020000","dir":"/Volumes/zz-tidak-ada/mm","at":900}`)
	if o := offsiteInfo(h, 1000); o.OK {
		t.Fatalf("salinan tidak ada di disk: tidak boleh ok: %+v", o)
	}
	if o := offsiteInfo(h, 900+15*86400); o.OK || o.Error != "salinan terakhir lebih dari 14 hari lalu" {
		t.Fatalf("basi: %+v", o)
	}
}
