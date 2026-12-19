package privatemedia

import (
	"io/fs"
	"os"
	"syscall"
)

func privateDirectory(s fs.FileInfo) bool {
	st, ok := s.Sys().(*syscall.Stat_t)
	return ok && s.IsDir() && s.Mode().Perm() == 0700 && st.Uid == uint32(os.Geteuid())
}
