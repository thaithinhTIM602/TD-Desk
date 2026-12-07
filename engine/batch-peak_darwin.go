package main

import (
	"errors"
	"syscall"
	"unsafe"
)

func processFootprintPeak(pid int) (uint64, error) {
	// XNU proc_info_private.h and resource.h define PIDRUSAGE and the V4 layout.
	const callPIDRusage = 9
	const rusageInfoV4 = 4
	const lifetimeMaxPhysFootprint = 30
	var usage [38]uint64
	_, _, err := syscall.Syscall6(syscall.SYS_PROC_INFO, callPIDRusage, uintptr(pid), rusageInfoV4, 0, uintptr(unsafe.Pointer(&usage)), unsafe.Sizeof(usage))
	if err != 0 {
		return 0, err
	}
	if usage[lifetimeMaxPhysFootprint] == 0 {
		return 0, errors.New("macOS returned no physical footprint high-water mark")
	}
	return usage[lifetimeMaxPhysFootprint], nil
}
