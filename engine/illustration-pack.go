package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Check the last successfully opened installation even when the new kit
// is on another volume or its folder has been renamed.
func imageKitCandidates(kit, state string) []string {
	var dirs []string
	if data, err := os.ReadFile(filepath.Join(state, "active-launcher")); err == nil {
		launcher := strings.TrimRight(string(data), "\r\n")
		if filepath.IsAbs(launcher) {
			dirs = append(dirs, filepath.Dir(launcher))
		}
	}
	parent := filepath.Dir(filepath.Clean(kit))
	entries, _ := os.ReadDir(parent)
	for _, entry := range entries {
		if entry.IsDir() && strings.HasPrefix(entry.Name(), "TD-Desk") {
			dir := filepath.Join(parent, entry.Name())
			if len(dirs) == 0 || dirs[0] != dir {
				dirs = append(dirs, dir)
			}
		}
	}
	return dirs
}

// An ordinary launch only adopts verified local weights. Only the opt-in command may fetch them.
func prepareIllustration(kit, state string, download bool) error {
	dir := filepath.Join(kit, "models")
	assets, err := asset6(kit)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	unlock, err := studioLock(dir, "illustration", true)
	if err != nil {
		return errors.New("Another image model check is already running.")
	}
	defer unlock()
	candidates := imageKitCandidates(kit, state)
	for _, target := range imageFiles {
		var file catalogAsset
		for _, a := range assets {
			if a.Name == target.Name && a.Group == "image" && a.Size == target.Size && validID(a.SHA256) && strings.HasPrefix(a.URL, "https://huggingface.co/") {
				file = catalogAsset{Name: a.Name, Size: a.Size, SHA: a.SHA256, URL: a.URL}
				break
			}
		}
		if file.Name == "" {
			return fmt.Errorf("Missing image model entry for %s", target.Name)
		}
		dst := filepath.Join(dir, file.Name)
		if verifyModelAsset(state, dst, file.Size, file.SHA) == nil {
			continue
		}
		if existsFile(dst) {
			return fmt.Errorf("The saved %s did not verify. Move it aside, then reopen Download Image Model.command.", file.Name)
		}
		adopted := false
		for _, previous := range candidates {
			src := filepath.Join(previous, "models", file.Name)
			if filepath.Clean(src) == filepath.Clean(dst) || verifyModelAsset(state, src, file.Size, file.SHA) != nil {
				continue
			}
			if err = os.Link(src, dst); err != nil {
				tmp, e := os.MkdirTemp(dir, ".image-import-")
				if e != nil {
					return e
				}
				candidate := filepath.Join(tmp, file.Name)
				digest, e := copy6(src, candidate)
				if e == nil && digest == file.SHA {
					e = os.Rename(candidate, dst)
				} else if e == nil {
					e = errors.New("Image model changed during copy")
				}
				os.RemoveAll(tmp)
				if e != nil {
					return e
				}
			}
			fmt.Println("Reused", file.Name)
			adopted = true
			break
		}
		if adopted {
			continue
		}
		if !download {
			return errors.New("Optional image model is not installed")
		}
		fmt.Println("Preparing", file.Name)
		if err = fetchPackFile(context.Background(), dir, file); err != nil {
			return err
		}
	}
	if download {
		fmt.Println("Image model verified. Reopen TD Desk and choose Moon, then Local image.")
	}
	return nil
}
