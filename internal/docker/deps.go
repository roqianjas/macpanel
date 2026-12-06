package docker

import (
	"encoding/json"
	"net/http"
	"sort"
	"time"

	"github.com/roqianjas/macpanel/internal/core"
	"github.com/roqianjas/macpanel/internal/store"
)

// Dependent: sesuatu yang ikut berhenti saat Docker dimatikan. Sites berisi situs nginx yang meneruskan ke port proyek itu.
type Dependent struct {
	Name    string   `json:"name"`
	Kind    string   `json:"kind"` // project | container
	Running int      `json:"running"`
	Sites   []string `json:"sites"`
}

type dependents struct {
	Running int         `json:"running"`
	Items   []Dependent `json:"items"`
}

const maxDependents = 200

// buildDependents menggabungkan container yang sedang berjalan (dikelompokkan per proyek compose) dengan situs yang
// bergantung padanya lewat port loopback. Murni (tanpa I/O) supaya mudah diuji.
func buildDependents(cs []overviewContainer, owners map[string]string, hostsByPort map[string][]string) dependents {
	by := map[string]*Dependent{}
	order := []string{}
	get := func(kind, name string) *Dependent {
		k := kind + "|" + name
		if d, ok := by[k]; ok {
			return d
		}
		d := &Dependent{Name: name, Kind: kind, Sites: []string{}}
		by[k] = d
		order = append(order, k)
		return d
	}
	out := dependents{Items: []Dependent{}}
	for _, c := range cs {
		if c.State != "running" {
			continue
		}
		out.Running++
		if c.Project != "" {
			get("project", c.Project).Running++
		} else if c.Name != "" {
			get("container", c.Name).Running++
		}
	}
	for port, hosts := range hostsByPort {
		if p, ok := owners[port]; ok {
			if dep, ok := by["project|"+p]; ok {
				dep.Sites = append(dep.Sites, hosts...)
			}
		}
	}
	sort.Strings(order)
	for _, k := range order {
		if len(out.Items) >= maxDependents {
			break
		}
		d := by[k]
		sort.Strings(d.Sites)
		d.Sites = dedupe(d.Sites)
		out.Items = append(out.Items, *d)
	}
	return out
}

type overviewContainer struct {
	Name    string `json:"name"`
	State   string `json:"state"`
	Project string `json:"project"`
}

// DockerDependents: apa yang ikut berhenti bila Docker dimatikan sekarang (hanya membaca).
func DockerDependents(a *core.App, w http.ResponseWriter, r *http.Request, _ *store.Session) {
	res := a.RunLabTimeout([]string{"docker", "overview"}, "", 40*time.Second)
	var ov struct {
		Containers []overviewContainer `json:"containers"`
	}
	if res.Code != 0 || json.Unmarshal([]byte(res.Out), &ov) != nil {
		core.WriteError(w, 502, "gagal membaca Docker")
		return
	}
	core.WriteJSON(w, 200, buildDependents(ov.Containers, core.ComposePortOwners(a.Wwwroot), core.ProxySiteHosts(a.SitesDir, a.TLD)))
}

func dedupe(s []string) []string {
	out := make([]string, 0, len(s))
	for i, v := range s {
		if i == 0 || v != s[i-1] {
			out = append(out, v)
		}
	}
	return out
}
