//go:build !darwin

package fwhelper

import (
	"errors"
	"net"
)

// PeerUID hanya didukung di macOS; di tempat lain permintaan selalu ditolak (fail closed).
func PeerUID(net.Conn) (int, error) {
	return -1, errors.New("pemeriksaan pemanggil hanya didukung di macOS")
}
