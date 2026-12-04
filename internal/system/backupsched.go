package system

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// OffsiteInfo: keadaan salinan offsite (disk eksternal). Sumber kebenaran sama dengan `lab backup dest status`:
// catatan sinkron terakhir dari backup.sh (offsite-last.json) + tujuan di backup-dest.conf.
type OffsiteInfo struct {
	Configured bool   `json:"configured"`
	OK         bool   `json:"ok"`
	Error      string `json:"error,omitempty"`
}

const offsiteMaxStaleDays = 14

var (
	reEvery   = regexp.MustCompile(`(?m)^EVERY_DAYS=(\d{1,2})$`)
	reEnabled = regexp.MustCompile(`(?m)^ENABLED=([01])$`)
	reOffDir  = regexp.MustCompile(`(?m)^OFFSITE_DIR=(/Volumes/.+)$`)
)

// backupSchedule membaca backup.conf: jadwal otomatis aktif atau tidak, dan tiap berapa hari. Rusak/tidak ada = aktif, harian.
func backupSchedule(home string) (auto bool, every int) {
	auto, every = true, 1
	b, err := os.ReadFile(filepath.Join(home, ".config/macminiops/backup.conf"))
	if err != nil {
		return
	}
	if m := reEnabled.FindSubmatch(b); m != nil {
		auto = string(m[1]) == "1"
	}
	if m := reEvery.FindSubmatch(b); m != nil {
		if n, e := strconv.Atoi(string(m[1])); e == nil && n >= 1 && n <= 30 {
			every = n
		}
	}
	return
}

func offsiteInfo(home string, now int64) *OffsiteInfo {
	cfg := filepath.Join(home, ".config/macminiops")
	b, err := os.ReadFile(filepath.Join(cfg, "backup-dest.conf"))
	if err != nil {
		return &OffsiteInfo{}
	}
	m := reOffDir.FindSubmatch(b)
	if m == nil {
		return &OffsiteInfo{}
	}
	dir := strings.TrimSpace(string(m[1]))
	o := &OffsiteInfo{Configured: true}
	var last struct {
		OK    bool   `json:"ok"`
		Name  string `json:"name"`
		Dir   string `json:"dir"`
		At    int64  `json:"at"`
		Error string `json:"error"`
	}
	lb, err := os.ReadFile(filepath.Join(cfg, "offsite-last.json"))
	if err != nil || json.Unmarshal(lb, &last) != nil || last.Dir != dir {
		o.Error = "belum pernah tersalin"
		return o
	}
	if !last.OK {
		o.Error = last.Error
		return o
	}
	if now-last.At > offsiteMaxStaleDays*86400 {
		o.Error = "salinan terakhir lebih dari 14 hari lalu"
		return o
	}
	if st, e := os.Stat(filepath.Join(dir, "macmini-backup", last.Name)); e != nil || !st.IsDir() {
		o.Error = "disk tujuan tidak terpasang atau salinan hilang"
		return o
	}
	o.OK = true
	return o
}
