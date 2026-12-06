package docker

import (
	"reflect"
	"testing"
)

func TestBuildDependentsGroupsRunningAndMapsSites(t *testing.T) {
	cs := []overviewContainer{
		{Name: "scopeweaver-app-1", State: "running", Project: "scopeweaver"},
		{Name: "scopeweaver-postgres-1", State: "running", Project: "scopeweaver"},
		{Name: "phpmyadmin-app-1", State: "exited", Project: "phpmyadmin"},
		{Name: "lepas", State: "running"},
		{Name: "", State: "running"},
	}
	owners := map[string]string{"8787": "scopeweaver", "8081": "phpmyadmin"}
	rows := map[string][]string{
		"8787": {"scopeweaver.lab", "alias.lab", "scopeweaver.lab"},
		"8081": {"pma.lab"},
		"9999": {"lain.lab"},
	}
	d := buildDependents(cs, owners, rows)
	if d.Running != 4 {
		t.Fatalf("running=%d", d.Running)
	}
	want := []Dependent{
		{Name: "lepas", Kind: "container", Running: 1, Sites: []string{}},
		{Name: "scopeweaver", Kind: "project", Running: 2, Sites: []string{"alias.lab", "scopeweaver.lab"}},
	}
	if !reflect.DeepEqual(d.Items, want) {
		t.Fatalf("got %+v", d.Items)
	}
}

func TestBuildDependentsEmptyAndCapped(t *testing.T) {
	d := buildDependents(nil, nil, nil)
	if d.Running != 0 || d.Items == nil || len(d.Items) != 0 {
		t.Fatalf("kosong harus [] bukan null: %+v", d)
	}
	var cs []overviewContainer
	for i := 0; i < maxDependents+50; i++ {
		cs = append(cs, overviewContainer{Name: "c" + string(rune('a'+i%26)) + string(rune('a'+i/26%26)) + string(rune('a'+i/676)), State: "running"})
	}
	d = buildDependents(cs, nil, nil)
	if len(d.Items) != maxDependents || d.Running != maxDependents+50 {
		t.Fatalf("daftar dibatasi %d tetapi jumlah berjalan tetap benar: items=%d running=%d", maxDependents, len(d.Items), d.Running)
	}
}
