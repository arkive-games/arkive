//go:build !linux

package privatemedia

import "io/fs"

// Unix permission bits do not establish a private Windows ACL.
func privateDirectory(fs.FileInfo) bool { return false }
