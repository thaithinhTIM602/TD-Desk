package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

const bundledRuntime = "llama-b12909"
const runtimeArchiveSHA = "13b33f7ce475c97b9030c3873a8d1d0bbbfee70544ea2d177395fb962edddd73"
const runtimeTreeSHA = "093c54249a8553bfdf0d09f54e860213dde960bffd7c75d00523115bf87aff14"

// Hash the sorted file names, file types, contents and link destinations of the
// released runtime. On macOS, user approval and quarantine are file metadata.
// Verification only reads the installed files.
func verifiedRuntime(dir string) (bool, error) {
	root, err := os.Lstat(dir)
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if !root.IsDir() {
		return false, nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return false, err
	}
	tree := sha256.New()
	for _, entry := range entries {
		info, err := entry.Info()
		if err != nil {
			return false, err
		}
		name := entry.Name()
		if name == ".DS_Store" && info.Mode().IsRegular() {
			continue
		}
		path := filepath.Join(dir, name)
		kind, value := "file", ""
		switch {
		case info.Mode().IsRegular():
			if info.Mode().Perm()&0100 != 0 {
				kind = "exec"
			}
			value, err = digestOf(path)
		case info.Mode()&os.ModeSymlink != 0:
			kind = "link"
			value, err = os.Readlink(path)
		default:
			return false, nil
		}
		if err != nil {
			return false, err
		}
		fmt.Fprintf(tree, "%s\x00%s\x00%s\x00", name, kind, value)
	}
	return hex.EncodeToString(tree.Sum(nil)) == runtimeTreeSHA, nil
}

func prepareMacRuntime(kit, state string) (string, error) {
	cache := filepath.Join(state, "Runtimes")
	unlock, err := studioLock(cache, "install", false)
	if err != nil {
		return "", err
	}
	defer unlock()
	dest := filepath.Join(cache, bundledRuntime)
	server := filepath.Join(dest, "llama-server")
	ok, err := verifiedRuntime(dest)
	if err != nil {
		return "", err
	}
	if ok {
		return server, nil
	}

	archive := filepath.Join(kit, "engine", bundledRuntime+"-bin-macos-arm64.tar.gz")
	sum, err := digestOf(archive)
	if err != nil {
		return "", err
	}
	if sum != runtimeArchiveSHA {
		return "", errors.New("The bundled Mac engine did not match the published checksum. Download a fresh copy of the TD Desk installer.")
	}
	stage, err := os.MkdirTemp(cache, ".install-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(stage)
	// Use the same system extractor as the original Mac launcher. Move the
	// verified directory on the same volume, keeping its file attributes.
	cmd := exec.Command("/usr/bin/tar", "-xzf", archive, "-C", stage)
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("extract the bundled Mac engine: %w", err)
	}
	candidate := filepath.Join(stage, bundledRuntime)
	ok, err = verifiedRuntime(candidate)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", errors.New("The extracted Mac engine did not match the published release.")
	}

	var prior string
	if _, err := os.Lstat(dest); err == nil {
		backup, err := os.MkdirTemp(cache, "Previous-")
		if err != nil {
			return "", err
		}
		prior = filepath.Join(backup, bundledRuntime)
		if err := os.Rename(dest, prior); err != nil {
			return "", err
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	if err := os.Rename(candidate, dest); err != nil {
		if prior != "" {
			if restoreErr := os.Rename(prior, dest); restoreErr != nil {
				return "", fmt.Errorf("install engine: %v; previous copy is at %s: %w", err, prior, restoreErr)
			}
		}
		return "", err
	}
	if prior != "" {
		fmt.Fprintln(os.Stderr, "Restored the verified engine. The earlier copy is in", prior)
	}
	return server, nil
}
