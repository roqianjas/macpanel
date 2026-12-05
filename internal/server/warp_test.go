package server_test

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/roqianjas/macpanel/internal/core"
	"github.com/roqianjas/macpanel/internal/testenv"
	"github.com/roqianjas/macpanel/internal/warp"
)

func TestWarpStatusPassesThroughAndIsReadable(t *testing.T) {
	o := testenv.NewWarpEnv(t)
	c, b := o.GetJSON("/api/warp")
	if c != 200 {
		t.Fatalf("%d %s", c, b)
	}
	var r struct {
		State     string `json:"state"`
		Mode      string `json:"mode"`
		ModeSafe  bool   `json:"mode_safe"`
		DockerURL string `json:"docker_proxy_url"`
	}
	if err := json.Unmarshal([]byte(b), &r); err != nil || r.State != "connected" || r.Mode != "proxy" || !r.ModeSafe || r.DockerURL == "" {
		t.Fatalf("status tidak lengkap: %s (%v)", b, err)
	}
}

// Dua lapis: daftar mode aman di panel harus sama dengan yang ditegakkan lab (cli/labcli/warp.py SAFE_MODES).
func TestWarpSafeModesMatchLab(t *testing.T) {
	if !reflect.DeepEqual(warp.SafeModes, []string{"proxy", "doh", "dot"}) {
		t.Fatalf("SafeModes berubah tanpa disengaja: %v", warp.SafeModes)
	}
}

func TestWarpFullTunnelModesNeverReachLab(t *testing.T) {
	o := testenv.NewWarpEnv(t)
	o.Stepup()
	before := o.Calls()
	for _, m := range []string{"warp", "warp+doh", "warp+dot", "tunnel_only", "", "PROXY", "proxy;id", "../x", " proxy"} {
		body, _ := json.Marshal(map[string]string{"mode": m})
		if c, _ := o.Post("/api/warp/mode", string(body)); c != 400 {
			t.Errorf("mode %q harus 400, dapat %d", m, c)
		}
	}
	if o.Calls() != before {
		t.Fatalf("mode berbahaya tidak boleh sampai ke lab: %s", o.Calls())
	}
}

func TestWarpModeNeedsStepUpThenMapsToLab(t *testing.T) {
	o := testenv.NewWarpEnv(t)
	before := o.Calls()
	if c, _ := o.Post("/api/warp/mode", `{"mode":"proxy"}`); c == 200 || o.Calls() != before {
		t.Fatalf("tanpa step-up harus ditolak: %d", c)
	}
	o.Stepup()
	for _, m := range []string{"proxy", "doh", "dot"} {
		if c, b := o.Post("/api/warp/mode", `{"mode":"`+m+`"}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][mode]["+m+"]") {
			t.Fatalf("%s: %d %s %s", m, c, b, o.Calls())
		}
	}
}

func TestWarpSysProxyNeedsStepUpAndMapsOnOff(t *testing.T) {
	o := testenv.NewWarpEnv(t)
	before := o.Calls()
	if c, _ := o.Post("/api/warp/sysproxy", `{"enabled":true}`); c == 200 || o.Calls() != before {
		t.Fatalf("tanpa step-up harus ditolak: %d", c)
	}
	o.Stepup()
	if c, _ := o.Post("/api/warp/sysproxy", `{"enabled":true}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][sysproxy][on]") {
		t.Fatalf("on: %s", o.Calls())
	}
	if c, _ := o.Post("/api/warp/sysproxy", `{"enabled":false}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][sysproxy][off]") {
		t.Fatalf("off: %s", o.Calls())
	}
	for _, bad := range []string{`{}`, `{"enabled":"yes"}`, `{"enabled":true,"x":1}`, `nope`} {
		if c, _ := o.Post("/api/warp/sysproxy", bad); c == 200 && bad != `{}` {
			t.Errorf("masukan salah harus ditolak: %s", bad)
		}
	}
}

func TestWarpConnectDisconnectAndIPCheck(t *testing.T) {
	o := testenv.NewWarpEnv(t)
	if c, _ := o.Post("/api/warp/connect", `{}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][connect]") {
		t.Fatalf("connect: %s", o.Calls())
	}
	if c, _ := o.Post("/api/warp/disconnect", `{}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][disconnect]") {
		t.Fatalf("disconnect: %s", o.Calls())
	}
	c, b := o.Post("/api/warp/ip", `{}`)
	if c != 200 || !strings.Contains(b, `"hidden":true`) || !strings.Contains(b, "109.123.*.*") {
		t.Fatalf("ip: %d %s", c, b)
	}
	if c, _ := o.Post("/api/warp/connect", `{"x":1}`); c != 400 {
		t.Fatal("body asing harus ditolak")
	}
}

func TestWarpInstallUninstallNeedStepUpAndSaneInput(t *testing.T) {
	for _, ep := range []string{"install", "uninstall"} {
		o := testenv.NewWarpEnv(t)
		resetSudoLimiter()
		before := o.Calls()
		if c, _ := o.Post("/api/warp/"+ep, `{"password":"rahasia"}`); c == 200 || o.Calls() != before {
			t.Fatalf("%s tanpa step-up harus ditolak: %d", ep, c)
		}
		o.Stepup()
		for _, body := range []string{`{}`, `{"password":""}`, `{"password":"a\nb"}`, `{"password":"` + strings.Repeat("x", 257) + `"}`, `{"password":"x","extra":1}`, `nope`} {
			if c, _ := o.Post("/api/warp/"+ep, body); c != 400 {
				t.Errorf("%s harus 400: %.40s -> %d", ep, body, c)
			}
		}
		if strings.Contains(o.Calls(), "["+ep+"]") {
			t.Fatalf("lab terpanggil oleh masukan tak sah: %s", o.Calls())
		}
	}
}

func TestWarpPasswordGoesViaStdinOnlyAndIsRedacted(t *testing.T) {
	for _, ep := range []string{"install", "uninstall"} {
		resetSudoLimiter()
		o := testenv.NewWarpEnv(t)
		o.Stepup()
		c, b := o.Post("/api/warp/"+ep, `{"password":"Sandi-Rahasia-123"}`)
		if c != 200 {
			t.Fatalf("%s: %d %s", ep, c, b)
		}
		if !strings.Contains(o.Calls(), "CALL:[warp]["+ep+"][--password-stdin]") {
			t.Fatalf("argumen salah: %s", o.Calls())
		}
		if strings.Contains(strings.SplitN(o.Calls(), " STDIN=", 2)[0], "Sandi-Rahasia-123") {
			t.Fatal("password tidak boleh ada di argumen proses")
		}
		if strings.Contains(b, "Sandi-Rahasia-123") || !strings.Contains(b, "[disembunyikan]") {
			t.Fatalf("password harus disamarkan dari jawaban: %s", b)
		}
	}
}

// Satu anggaran percobaan dipakai bersama dengan helper firewall: menebak lewat fitur lain tidak menambah jatah.
func TestWarpWrongPasswordLockoutIsSharedWithFirewallInstall(t *testing.T) {
	resetSudoLimiter()
	o := testenv.NewWarpEnv(t)
	o.Stepup()
	for i := 0; i < 3; i++ {
		if c, _ := o.Post("/api/warp/install", `{"password":"salah"}`); c != 403 {
			t.Fatalf("percobaan %d: harus 403, dapat %d", i+1, c)
		}
	}
	for i := 0; i < 2; i++ {
		if c, _ := o.Post("/api/firewall/install", `{"password":"salah"}`); c != 403 {
			t.Fatalf("firewall percobaan %d: harus 403, dapat %d", i+1, c)
		}
	}
	n := strings.Count(o.Calls(), "--password-stdin")
	if c, _ := o.Post("/api/warp/uninstall", `{"password":"Sandi-Benar"}`); c != 429 {
		t.Fatalf("setelah 5 salah gabungan harus 429, dapat %d", c)
	}
	if strings.Count(o.Calls(), "--password-stdin") != n {
		t.Fatal("saat dikunci, password tidak boleh diteruskan ke sudo")
	}
	resetSudoLimiter()
	if c, _ := o.Post("/api/warp/uninstall", `{"password":"Sandi-Benar"}`); c != 200 {
		t.Fatalf("setelah jendela berlalu harus bisa lagi: %d", c)
	}
}

func resetSudoLimiter() { core.SudoPass.ResetAll() }

func TestWarpAppsStatusPassesThrough(t *testing.T) {
	o := testenv.NewWarpEnv(t)
	c, b := o.GetJSON("/api/warp/apps")
	if c != 200 || !strings.Contains(b, `"id":"scopeweaver"`) || !strings.Contains(b, `"reachable":true`) {
		t.Fatalf("%d %s", c, b)
	}
}

func TestWarpSetAppNeedsStepUpValidIdAndMapsToLab(t *testing.T) {
	o := testenv.NewWarpEnv(t)
	before := o.Calls()
	if c, _ := o.Post("/api/warp/apps", `{"id":"scopeweaver","enabled":true}`); c == 200 || o.Calls() != before {
		t.Fatalf("tanpa step-up harus ditolak: %d", c)
	}
	o.Stepup()
	for _, id := range []string{"", "Scope", "a b", "../x", "x;id", "-x", strings.Repeat("a", 62), "Zz_ext", "zz ext", "zz.ext"} {
		body, _ := json.Marshal(map[string]any{"id": id, "enabled": true})
		if c, _ := o.Post("/api/warp/apps", string(body)); c != 400 {
			t.Errorf("id %q harus 400, dapat %d", id, c)
		}
	}
	if strings.Contains(o.Calls(), "[app]") {
		t.Fatalf("id tak sah tidak boleh sampai ke lab: %s", o.Calls())
	}
	// nama proyek compose yang sah (garis bawah, di luar aturan nama situs) harus lolos
	if c, _ := o.Post("/api/warp/apps", `{"id":"my_project-2","enabled":true}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][app][on][my_project-2]") {
		t.Fatalf("nama proyek compose sah ditolak: %s", o.Calls())
	}
	if c, _ := o.Post("/api/warp/apps", `{"id":"scopeweaver","enabled":true}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][app][on][scopeweaver]") {
		t.Fatalf("on: %s", o.Calls())
	}
	if c, _ := o.Post("/api/warp/apps", `{"id":"scopeweaver","enabled":false}`); c != 200 || !strings.Contains(o.Calls(), "CALL:[warp][app][off][scopeweaver]") {
		t.Fatalf("off: %s", o.Calls())
	}
}
