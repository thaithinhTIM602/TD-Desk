package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"syscall"
	"time"
)

type assetIdentity struct {
	Device, Inode                         uint64
	Size, Modified, ChangeSec, ChangeNsec int64
}
type assetReceipt struct {
	Identity assetIdentity
	Digest   string
	Verified time.Time
}

func identifyAsset(info os.FileInfo) (assetIdentity, bool) {
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return assetIdentity{}, false
	}
	sec, nsec := assetChangeTime(stat)
	id := assetIdentity{uint64(stat.Dev), uint64(stat.Ino), info.Size(), info.ModTime().UnixNano(), sec, nsec}
	// Filesystems reporting only seconds cannot reliably distinguish two fast writes.
	return id, id.Inode != 0 && sec > 0 && (nsec != 0 || info.ModTime().Nanosecond() != 0)
}
func verifyModelAsset(state, path string, size int64, expected string) error {
	if !validID(expected) || size <= 0 {
		return errors.New("invalid expected model checksum or size")
	}
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() != size {
		return errors.New("model size does not match")
	}
	id, cacheable := identifyAsset(info)
	dir := filepath.Join(state, "Verified Models")
	var prior assetReceipt
	if cacheable && readJSON(filepath.Join(dir, expected+".json"), &prior) == nil && prior.Identity == id && prior.Digest == expected {
		age := time.Since(prior.Verified)
		if age >= 0 && age < 7*24*time.Hour {
			return nil
		}
	}
	fmt.Fprintln(os.Stderr, "Verifying", filepath.Base(path)+"…")
	hash := sha256.New()
	written, err := io.Copy(hash, f)
	if err != nil {
		return err
	}
	if written != size || fmt.Sprintf("%x", hash.Sum(nil)) != expected {
		return errors.New("model checksum does not match")
	}
	current, err := os.Stat(path)
	if err != nil {
		return err
	}
	fresh, _ := identifyAsset(current)
	if !os.SameFile(info, current) || fresh != id {
		return errors.New("model file changed during verification")
	}
	if cacheable {
		// A read-only state folder still permits a launch after full verification.
		_ = atomicValue(dir, expected+".json", assetReceipt{id, expected, time.Now().UTC()})
	}
	return nil
}
