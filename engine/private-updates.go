package main

import (
	"crypto/ed25519"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func decodePublic(raw []byte) ([]byte, error) {
	p, e := hex.DecodeString(strings.TrimSpace(string(raw)))
	if e != nil || len(p) != ed25519.PublicKeySize {
		return nil, errors.New("Invalid publisher key")
	}
	return p, nil
}
func configurePrivateChannel(state, kit, folder, confirmed string, c *releaseConfig) error {
	if kit == "" {
		return errors.New("Reopen the launcher before connecting the folder.")
	}
	if folder == "" {
		folder = defaultChannel()
	}
	if !filepath.IsAbs(folder) {
		return errors.New("Choose an absolute folder path.")
	}
	folder = filepath.Clean(folder)
	raw, e := os.ReadFile(filepath.Join(folder, "publisher.pub"))
	var fp string
	if errors.Is(e, os.ErrNotExist) {
		entries, err := os.ReadDir(folder)
		if err != nil && !os.IsNotExist(err) {
			return err
		}
		for _, f := range entries {
			if !strings.HasPrefix(f.Name(), ".") {
				return errors.New("Choose an empty edition folder or one containing a signed TD Desk release.")
			}
		}
		fp, e = publishKit(state, kit, folder)
	} else if e == nil {
		var key []byte
		key, e = decodePublic(raw)
		if e == nil {
			fp = publicFingerprint(key)
			priv, _ := os.ReadFile(filepath.Join(state, "publisher-signing.key"))
			own := len(priv) == ed25519.PrivateKeySize && publicFingerprint(priv[32:]) == fp
			if !own && confirmed != fp && c.Fingerprint != fp {
				return errors.New("Confirm this publisher fingerprint from your publishing Mac: " + fp)
			}
			_, e = signedRelease(folder, fp)
		}
	}
	if e != nil {
		return e
	}
	if c.Fingerprint != fp || c.Folder != folder {
		c.Sequence = 0
		c.Pending = ""
	}
	c.Enabled = true
	c.Folder = folder
	c.Root = kit
	c.Fingerprint = fp
	c.Checked = time.Time{}
	c.Message = "Private feature updates connected. New signed releases install on the next launch."
	return nil
}

// Once the owner has trusted a publishing Mac, opening a newer downloaded
// kit on it makes that edition available to its paired Macs.
func refreshPrivateFolder(state string) {
	p := prefsAt(state)
	if !p.Auto || (!p.Ethernet && !activeWifi()) {
		return
	}
	if existsFile(filepath.Join(state, "private-publisher-check.json")) {
		var when time.Time
		if readJSON(filepath.Join(state, "private-publisher-check.json"), &when) == nil && time.Since(when) < 15*time.Minute {
			return
		}
	}
	lock, e := studioLock(state, "release-channel", true)
	if e != nil {
		return
	}
	defer lock()
	c := channelStatus(state)
	if c.Root == "" || readVersion(c.Root) == "" {
		return
	}
	if c.Fingerprint != "" && !c.Enabled {
		return
	}
	if c.Folder == "" {
		folder := defaultChannel()
		cloud := filepath.Dir(filepath.Dir(folder))
		if st, e := os.Stat(cloud); e != nil || !st.IsDir() {
			return
		}
		if e = configurePrivateChannel(state, c.Root, folder, "", &c); e != nil {
			c.Message = e.Error()
			_ = saveChannel(state, c)
			_ = atomicValue(state, "private-publisher-check.json", time.Now())
			return
		}
		_ = saveChannel(state, c)
	} else {
		// Re-publish only an explicitly launched newer installation and only when this
		// account owns the already-pinned private key for that edition.
		priv, e := os.ReadFile(filepath.Join(state, "publisher-signing.key"))
		if e == nil && len(priv) == 64 && publicFingerprint(priv[32:]) == c.Fingerprint {
			m, e := signedRelease(c.Folder, c.Fingerprint)
			if e == nil && releaseNum(readVersion(c.Root)) > releaseNum(m.Version) {
				if _, e = publishKit(state, c.Root, c.Folder); e == nil {
					c.Message = "New installed edition published to your private folder."
					_ = saveChannel(state, c)
				}
			}
		}
	}
	_ = atomicValue(state, "private-publisher-check.json", time.Now())
}
