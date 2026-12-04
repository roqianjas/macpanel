package docker

import (
	"net/http"
	"regexp"
	"time"

	"github.com/roqianjas/macpanel/internal/core"
	"github.com/roqianjas/macpanel/internal/store"
)

// Katalog aplikasi Docker (manifest di sisi lab). Semua nilai dari lab divalidasi lagi di sini.

var (
	appIDRE   = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,29}$`)
	appRefRE  = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._/-]{0,60}$`)
	appSiteRE = regexp.MustCompile(`^([a-z0-9][a-z0-9.-]{0,60})?$`)
	appStates = map[string]bool{"not_installed": true, "stopped": true, "running": true, "removed": true}
)

type AppInfo struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Desc       string `json:"desc"`
	State      string `json:"state"`
	Ref        string `json:"ref"`
	Site       string `json:"site"`
	Containers int    `json:"containers"`
	Running    int    `json:"running"`
	DataKept   bool   `json:"data_kept"`
}

type AppRef struct {
	Ref  string `json:"ref"`
	Kind string `json:"kind"`
}

func appID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("id")
	if !appIDRE.MatchString(id) {
		core.WriteError(w, 400, "id aplikasi tidak valid")
		return "", false
	}
	return id, true
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

func DockerApps(a *core.App, w http.ResponseWriter, r *http.Request, _ *store.Session) {
	res := a.RunLabTimeout([]string{"docker", "app", "list"}, "", 40*time.Second)
	var in struct {
		Apps []AppInfo `json:"apps"`
	}
	if res.Code != 0 || !core.ParseLabJSON(res.Out, &in) {
		core.WriteError(w, 502, "gagal membaca katalog aplikasi")
		return
	}
	out := []AppInfo{}
	for _, x := range in.Apps {
		if !appIDRE.MatchString(x.ID) || !appStates[x.State] {
			continue
		}
		if !appSiteRE.MatchString(x.Site) {
			x.Site = ""
		}
		if x.Ref != "" && !appRefRE.MatchString(x.Ref) {
			x.Ref = ""
		}
		x.Name, x.Desc = clip(x.Name, 60), clip(x.Desc, 400)
		if x.Containers < 0 || x.Running < 0 {
			x.Containers, x.Running = 0, 0
		}
		out = append(out, x)
	}
	core.WriteJSON(w, 200, map[string]any{"apps": out})
}

func DockerAppVersions(a *core.App, w http.ResponseWriter, r *http.Request, _ *store.Session) {
	id, ok := appID(w, r)
	if !ok {
		return
	}
	res := a.RunLabTimeout([]string{"docker", "app", "versions", id}, "", 110*time.Second)
	var in struct {
		Refs    []AppRef `json:"refs"`
		Current string   `json:"current"`
	}
	if res.Code != 0 || !core.ParseLabJSON(res.Out, &in) {
		core.WriteError(w, 502, "gagal membaca daftar versi (periksa koneksi ke GitHub)")
		return
	}
	refs := []AppRef{}
	for _, x := range in.Refs {
		if appRefRE.MatchString(x.Ref) && (x.Kind == "tag" || x.Kind == "branch") {
			refs = append(refs, x)
		}
	}
	if in.Current != "" && !appRefRE.MatchString(in.Current) {
		in.Current = ""
	}
	core.WriteJSON(w, 200, map[string]any{"refs": refs, "current": in.Current})
}

func DockerAppInstall(a *core.App, w http.ResponseWriter, r *http.Request, ss *store.Session) {
	id, ok := appID(w, r)
	if !ok {
		return
	}
	var in struct {
		Ref string `json:"ref"`
	}
	if !core.DecodeJSON(w, r, &in) {
		return
	}
	if !appRefRE.MatchString(in.Ref) {
		core.WriteError(w, 400, "versi tidak valid")
		return
	}
	if !a.RequireStepUp(w, ss) {
		return
	}
	core.RespondAsync(w, a.StartAsync(ss, a.ClientIP(r), "docker_app_install", id, []string{"docker", "app", "install", id, "--ref", in.Ref}, ""))
}

func DockerAppRemove(a *core.App, w http.ResponseWriter, r *http.Request, ss *store.Session) {
	id, ok := appID(w, r)
	if !ok {
		return
	}
	var in struct {
		DeleteData bool   `json:"delete_data"`
		Confirm    string `json:"confirm"`
	}
	if !core.DecodeJSON(w, r, &in) {
		return
	}
	if in.DeleteData && in.Confirm != id { // menghapus data tidak bisa dibatalkan: ketik ulang id aplikasi
		core.WriteError(w, 400, "ketik ulang id aplikasi untuk menghapus data")
		return
	}
	if !a.RequireStepUp(w, ss) {
		return
	}
	args := []string{"docker", "app", "remove", id}
	kind := "docker_app_remove"
	if in.DeleteData {
		args = append(args, "--delete-data", "--yes")
		kind = "docker_app_remove_data"
	}
	core.RespondAsync(w, a.StartAsync(ss, a.ClientIP(r), kind, id, args, ""))
}
