package store

import (
	"database/sql"
	"os"
)

// HistoryStat: jumlah baris dan waktu tertua satu tabel riwayat.
type HistoryStat struct {
	Table  string `json:"id"`
	Rows   int64  `json:"rows"`
	Oldest int64  `json:"oldest"`
}

// histTables: tabel riwayat dan nama kolom waktunya. Nama tetap di kode (bukan masukan), jadi aman dirangkai ke SQL.
var histTables = []struct{ Table, Col string }{{"audit", "at"}, {"jobs", "at"}, {"metrics", "t"}, {"netm", "t"}, {"netq", "t"}, {"hw", "t"}}

// HistoryStats: hanya membaca. Tabel kosong memberi Oldest 0.
func (s *Store) HistoryStats() []HistoryStat {
	out := make([]HistoryStat, 0, len(histTables))
	for _, t := range histTables {
		var n, old int64
		_ = s.DB.QueryRow("SELECT COUNT(*), COALESCE(MIN("+t.Col+"),0) FROM "+t.Table).Scan(&n, &old)
		out = append(out, HistoryStat{Table: t.Table, Rows: n, Oldest: old})
	}
	return out
}

// DiskBytes: ukuran berkas database dan WAL. 0 bila tidak terbaca (jangan menebak).
func (s *Store) DiskBytes() (db, wal int64) {
	var file string
	rows, err := s.DB.Query("PRAGMA database_list")
	if err != nil {
		return 0, 0
	}
	defer rows.Close()
	for rows.Next() {
		var seq int
		var name string
		var f sql.NullString
		if rows.Scan(&seq, &name, &f) == nil && name == "main" && f.Valid {
			file = f.String
		}
	}
	if file == "" {
		return 0, 0
	}
	if st, err := os.Stat(file); err == nil {
		db = st.Size()
	}
	if st, err := os.Stat(file + "-wal"); err == nil {
		wal = st.Size()
	}
	return db, wal
}
