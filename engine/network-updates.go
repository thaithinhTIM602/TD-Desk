package main

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"regexp"
	"strconv"
	"syscall"
	"time"
)

var powerPercent = regexp.MustCompile(`(?:^|[[:space:]])([0-9]{1,3})%;`)

func refreshPowerOK(report string) bool {
	first, _, _ := strings.Cut(report, "\n")
	if strings.Contains(first, "'AC Power'") {
		return true
	}
	if !strings.Contains(first, "'Battery Power'") {
		return false
	}
	match := powerPercent.FindStringSubmatch(report)
	if match == nil {
		return false
	}
	level, err := strconv.Atoi(match[1])
	return err == nil && level >= 50 && level <= 100
}

func refreshPower(ctx context.Context) bool {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	data, err := exec.CommandContext(ctx, "/usr/bin/pmset", "-g", "batt").Output()
	return err == nil && refreshPowerOK(string(data))
}

func startDailyCheck(ctx context.Context, dir string, manual bool) (func(), string, error) {
	return claimDailyCheck(ctx, dir, manual, time.Now(), refreshPower, activeWifi)
}

func claimDailyCheck(ctx context.Context, dir string, manual bool, now time.Time, powered func(context.Context) bool, wifi func() bool) (func(), string, error) {
	unlock, err := studioLock(dir, "daily-updates", true)
	if errors.Is(err, syscall.EWOULDBLOCK) {
		return nil, "An update is already running.", nil
	}
	if err != nil {
		return nil, "", err
	}
	keep := false
	defer func() {
		if !keep {
			unlock()
		}
	}()
	stamp := filepath.Join(dir, "daily-update-day.json")
	var last string
	if !manual {
		if !prefsAt(dir).Auto {
			return nil, "Automatic updates are paused.", nil
		}
		if err := readJSON(stamp, &last); err != nil && !os.IsNotExist(err) {
			return nil, "", err
		}
		if last == "" && existsFile(filepath.Join(dir, "reference-cache.json")) {
			previous := cacheAt(dir).Attempt
			if !previous.IsZero() {
				last = previous.Local().Format(time.DateOnly)
			}
		}
		if last >= now.Format(time.DateOnly) {
			return nil, "The daily update has already run.", nil
		}
		if !powered(ctx) {
			return nil, "Automatic updates need AC power or a battery reading of at least 50%.", nil
		}
		if !prefsAt(dir).Ethernet && !wifi() {
			return nil, "Waiting for Wi-Fi.", nil
		}
	}
	if err = atomicValue(dir, "daily-update-day.json", now.Format(time.DateOnly)); err != nil {
		return nil, "", err
	}
	keep = true
	return unlock, "", nil
}
