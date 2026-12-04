//go:build darwin

package fwhelper

import (
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Uji dengan socket Unix NYATA dan LOCAL_PEERCRED NYATA: uid pemanggil dibaca kernel, bukan klaim klien.
func serveReal(t *testing.T, allow int) (*Server, string) {
	t.Helper()
	d, err := os.MkdirTemp("/tmp", "fwt")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.RemoveAll(d) })
	s, _, _ := newServer(t)
	s.AllowUID = allow
	sock := filepath.Join(d, "s")
	ln, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go s.Handle(c, PeerUID)
		}
	}()
	return s, sock
}

func callReal(t *testing.T, sock, req string) Response {
	t.Helper()
	c, err := net.DialTimeout("unix", sock, 3*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(5 * time.Second))
	_, _ = c.Write([]byte(req + "\n"))
	var r Response
	_ = json.NewDecoder(c).Decode(&r)
	return r
}

func TestRealSocketAllowsOwnerAndRejectsOtherUID(t *testing.T) {
	me := os.Getuid()
	_, sock := serveReal(t, me)
	if r := callReal(t, sock, `{"op":"status"}`); !r.OK {
		t.Fatalf("pemilik harus diterima: %+v", r)
	}
	s2, sock2 := serveReal(t, me+1)
	if r := callReal(t, sock2, `{"op":"set","port":8080,"mode":"none"}`); r.OK || r.Error != "tidak diizinkan" {
		t.Fatalf("uid berbeda harus ditolak oleh kernel-backed peercred: %+v", r)
	}
	if _, err := os.Stat(s2.PortsFile); err == nil {
		t.Fatal("penolakan tidak boleh mengubah berkas")
	}
}
