package core

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// loopbackPortRE: port yang diterbitkan compose hanya ke loopback ("127.0.0.1:8787:8080"). Hanya port inilah yang bisa
// dituju nginx, jadi hanya inilah yang menghubungkan sebuah situs dengan proyek Docker.
var loopbackPortRE = regexp.MustCompile(`127\.0\.0\.1:(\d{2,5}):\d`)

var composeNames = []string{"docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"}

const composeMaxBytes = 256 << 10

// ComposeProject: satu folder di wwwroot yang berisi berkas compose utama, dengan port loopback yang diterbitkannya.
type ComposeProject struct {
	Name  string   `json:"name"`
	Ports []string `json:"ports"`
}

// ComposeProjects membaca berkas compose utama (bukan symlink, maksimal 256 KB) tiap folder di wwwroot. Tidak memerlukan Docker hidup.
func ComposeProjects(wwwroot string) []ComposeProject {
	ents, err := os.ReadDir(wwwroot)
	if err != nil {
		return nil
	}
	var out []ComposeProject
	for _, e := range ents {
		if !e.IsDir() || !SiteRE.MatchString(e.Name()) {
			continue
		}
		dir := filepath.Join(wwwroot, e.Name())
		if fi, err := os.Lstat(dir); err != nil || fi.Mode()&os.ModeSymlink != 0 {
			continue
		}
		for _, n := range composeNames {
			f := filepath.Join(dir, n)
			fi, err := os.Lstat(f)
			if err != nil || !fi.Mode().IsRegular() || fi.Size() > composeMaxBytes {
				continue
			}
			b, err := os.ReadFile(f)
			if err != nil {
				break
			}
			seen := map[string]bool{}
			p := ComposeProject{Name: e.Name(), Ports: []string{}}
			for _, m := range loopbackPortRE.FindAllStringSubmatch(string(b), -1) {
				if !seen[m[1]] {
					seen[m[1]] = true
					p.Ports = append(p.Ports, m[1])
				}
			}
			sort.Strings(p.Ports)
			out = append(out, p)
			break
		}
	}
	return out
}

// ComposePortOwners: port loopback -> nama proyek compose yang menerbitkannya.
func ComposePortOwners(wwwroot string) map[string]string {
	out := map[string]string{}
	for _, p := range ComposeProjects(wwwroot) {
		for _, port := range p.Ports {
			if _, dup := out[port]; !dup {
				out[port] = p.Name
			}
		}
	}
	return out
}

var proxyPassRE = regexp.MustCompile(`proxy_pass\s+http://127\.0\.0\.1:(\d{2,5})`)

// ProxySiteHosts: port loopback -> nama host situs nginx (nama.<akhiran>) yang meneruskan ke port itu. Hanya berkas *.conf
// (situs yang dijeda tidak dihitung), bukan symlink, maksimal 256 KB. Hanya membaca; dipakai agar paket docker tidak perlu mengimpor sites.
func ProxySiteHosts(sitesDir, tld string) map[string][]string {
	files, _ := filepath.Glob(filepath.Join(sitesDir, "*.conf"))
	sort.Strings(files)
	out := map[string][]string{}
	for _, f := range files {
		name := strings.TrimSuffix(filepath.Base(f), ".conf")
		fi, err := os.Lstat(f)
		if !SiteRE.MatchString(name) || err != nil || !fi.Mode().IsRegular() || fi.Size() > composeMaxBytes {
			continue
		}
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		seen := map[string]bool{}
		for _, m := range proxyPassRE.FindAllStringSubmatch(string(b), -1) {
			if !seen[m[1]] {
				seen[m[1]] = true
				out[m[1]] = append(out[m[1]], name+"."+tld)
			}
		}
	}
	return out
}
