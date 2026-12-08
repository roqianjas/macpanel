package server_test

import (
	"strings"
	"testing"

	"github.com/roqianjas/macpanel/internal/testenv"
)

func TestBackupListAndLocationsCarryLocationFields(t *testing.T) {
	o := testenv.NewOpsEnv(t, testenv.FakeDev)
	code, body := o.As(o.Cookie, o.Csrf, "GET", "/api/backups", "")
	if code != 200 || !strings.Contains(body, `"loc":"internal"`) || !strings.Contains(body, `"available":true`) || !strings.Contains(body, `"active":"internal"`) {
		t.Fatalf("GET /api/backups: %d %s", code, body)
	}
	code, body = o.As(o.Cookie, o.Csrf, "GET", "/api/backups/locations", "")
	if code != 200 || !strings.Contains(body, `"locations"`) || !strings.Contains(body, `"weak_perms"`) || !strings.Contains(body, `"active":"internal"`) {
		t.Fatalf("GET /api/backups/locations: %d %s", code, body)
	}
}

func TestBackupLocationSetValidatesAndNeedsStepUp(t *testing.T) {
	o := testenv.NewOpsEnv(t, testenv.FakeDev)
	for _, bad := range []string{`{"loc":""}`, `{"loc":"/tmp/x"}`, `{"loc":"/Volumes/../etc"}`, `{"loc":"/Volumes/a/../b"}`, `{"loc":"internal; rm -rf /"}`, `{"loc":"internal\n"}`, `{"loc":"/Volumes/a/b/c/d/e"}`, `{"loc":"/Volumes/"}`, `{}`} {
		if code, _ := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/location", bad); code != 400 {
			t.Errorf("%s harus 400, dapat %d", bad, code)
		}
	}
	if strings.Contains(o.Calls(), "[loc][set]") {
		t.Fatalf("masukan tidak valid tidak boleh sampai ke lab: %q", o.Calls())
	}
	if code, _ := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/location", `{"loc":"/Volumes/SSD - Ext"}`); code == 200 {
		t.Fatal("tanpa step-up tidak boleh berhasil")
	}
	o.Stepup()
	for _, ok := range []string{`{"loc":"internal"}`, `{"loc":"/Volumes/SSD - Ext"}`, `{"loc":"/Volumes/Seagate/macpanel"}`} {
		if code, body := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/location", ok); code != 200 {
			t.Fatalf("%s: %d %s", ok, code, body)
		}
	}
	c := o.Calls()
	for _, want := range []string{"[backup][loc][set][--loc][internal]", "[backup][loc][set][--loc][/Volumes/SSD - Ext]", "[--loc][/Volumes/Seagate/macpanel]"} {
		if !strings.Contains(c, want) {
			t.Errorf("hilang %s di %q", want, c)
		}
	}
}

func TestBackupMoveValidatesNamesAndRunsAsJob(t *testing.T) {
	o := testenv.NewOpsEnv(t, testenv.FakeDev)
	many := make([]string, 11)
	for i := range many {
		many[i] = `"20260101-0200` + string(rune('0'+i/10)) + string(rune('0'+i%10)) + `"`
	}
	for _, bad := range []string{`{"names":[]}`, `{}`, `{"names":["../../x"]}`, `{"names":["20260101-020000","20260101-020000"]}`, `{"names":["20260101-02000"]}`, `{"names":[` + strings.Join(many, ",") + `]}`} {
		if code, _ := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/move", bad); code != 400 {
			t.Errorf("%.60s harus 400, dapat %d", bad, code)
		}
	}
	if code, _ := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/move", `{"names":["20260101-020000"]}`); code == 202 || code == 200 {
		t.Fatal("tanpa step-up tidak boleh memulai pemindahan")
	}
	if strings.Contains(o.Calls(), "[loc][move]") {
		t.Fatalf("tanpa step-up lab tidak boleh dipanggil: %q", o.Calls())
	}
	o.Stepup()
	code, body := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/move", `{"names":["20260101-020000","20260102-020000"]}`)
	if code != 202 {
		t.Fatalf("move: %d %s", code, body)
	}
	if !waitCall(t, o, "[backup][loc][move][--names][20260101-020000][20260102-020000]") {
		t.Fatalf("argumen salah: %q", o.Calls())
	}
}

func TestBackupLocationForgetValidatesAndNeedsStepUp(t *testing.T) {
	o := testenv.NewOpsEnv(t, testenv.FakeDev)
	for _, bad := range []string{`{"loc":""}`, `{"loc":"internal"}`, `{"loc":"/tmp/x"}`, `{"loc":"/Volumes/../etc"}`, `{"loc":"/Volumes/a/b/c/d/e"}`, `{}`} {
		if code, _ := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/location/forget", bad); code != 400 {
			t.Errorf("%s harus 400, dapat %d", bad, code)
		}
	}
	if code, _ := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/location/forget", `{"loc":"/Volumes/HDD - RA"}`); code == 200 {
		t.Fatal("tanpa step-up tidak boleh berhasil")
	}
	if strings.Contains(o.Calls(), "[loc][forget]") {
		t.Fatalf("tanpa step-up atau dengan masukan salah, lab tidak boleh dipanggil: %q", o.Calls())
	}
	o.Stepup()
	if code, body := o.As(o.Cookie, o.Csrf, "POST", "/api/backups/location/forget", `{"loc":"/Volumes/HDD - RA"}`); code != 200 {
		t.Fatalf("forget: %d %s", code, body)
	}
	if !strings.Contains(o.Calls(), "[backup][loc][forget][--loc][/Volumes/HDD - RA]") {
		t.Fatalf("argumen salah: %q", o.Calls())
	}
}
