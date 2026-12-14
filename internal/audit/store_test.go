package audit

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestPersistenceAndFilters(t *testing.T) {
	path := filepath.Join(t.TempDir(), "audit.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range []Log{{BrowserID: "a", KeyHash: "deleted-hash", KeyName: "已删除密钥", Timestamp: 10, Status: "ok"}, {BrowserID: "a", KeyHash: "other-hash", KeyName: "保留密钥", Timestamp: 20, Status: "empty"}, {BrowserID: "b", KeyHash: "deleted-hash", KeyName: "其他浏览器密钥", Timestamp: 30, Status: "ok"}} {
		if err = s.Add(row); err != nil {
			t.Fatal(err)
		}
	}
	s.Close()
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	page, err := s.Query(Query{BrowserID: "a", KeyHashes: []string{"deleted-hash"}, From: 10, To: 20})
	if err != nil || page.Total != 1 || page.Logs[0].KeyHash != "deleted-hash" || page.Logs[0].KeyName != "已删除密钥" {
		t.Fatal(page, err)
	}
	page, err = s.Query(Query{BrowserID: "a", Limit: 1})
	if err != nil || page.Total != 2 || len(page.Logs) != 1 || page.Logs[0].Timestamp != 20 {
		t.Fatal(page, err)
	}
}
func TestMemoryRing(t *testing.T) {
	s, _ := Open("")
	for i := 0; i < 2005; i++ {
		s.Add(Log{BrowserID: "a"})
	}
	page, err := s.Query(Query{BrowserID: "a", Limit: 200, Offset: 1999})
	if err != nil || page.Total != 2000 || len(page.Logs) != 1 || page.Logs[0].ID != 6 {
		t.Fatal(page, err)
	}
}

func TestKeyNameFilterAndBrowserIsolation(t *testing.T) {
	for _, path := range []string{"", filepath.Join(t.TempDir(), "names.db")} {
		t.Run(path, func(t *testing.T) {
			s, err := Open(path)
			if err != nil {
				t.Fatal(err)
			}
			defer s.Close()
			for _, row := range []Log{
				{BrowserID: "a", KeyName: "开发 Agent", KeyHash: "deleted-hash", Status: "ok"},
				{BrowserID: "a", KeyName: "测试 Agent", KeyHash: "other-hash", Status: "ok"},
				{BrowserID: "b", KeyName: "开发 Agent", KeyHash: "deleted-hash", Status: "ok"},
			} {
				if err = s.Add(row); err != nil {
					t.Fatal(err)
				}
			}
			page, err := s.Query(Query{BrowserID: "a", KeyName: "开发"})
			if err != nil || page.Total != 1 || page.Logs[0].KeyName != "开发 Agent" || page.Logs[0].BrowserID != "a" {
				t.Fatal(page, err)
			}
			page, err = s.Query(Query{BrowserID: "a", KeyName: "不存在"})
			if err != nil || page.Total != 0 {
				t.Fatal(page, err)
			}
		})
	}
}

func TestDatabaseFilesAreOwnerOnly(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows 不使用 Unix 权限位")
	}
	dir := t.TempDir()
	created := filepath.Join(dir, "new.db")
	store, err := Open(created)
	if err != nil {
		t.Fatal(err)
	}
	if err := store.Add(Log{BrowserID: "b", Status: "ok"}); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{created, created + "-wal", created + "-shm"} {
		info, err := os.Stat(name)
		if err != nil {
			t.Fatal(err)
		}
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("%s 权限为 %o，应为 600", filepath.Base(name), mode)
		}
	}
	store.Close()

	existing := filepath.Join(dir, "existing.db")
	if err := os.WriteFile(existing, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(existing, 0o644); err != nil {
		t.Fatal(err)
	}
	store, err = Open(existing)
	if err != nil {
		t.Fatal(err)
	}
	store.Close()
	if info, _ := os.Stat(existing); info.Mode().Perm() != 0o600 {
		t.Fatalf("已有审计库权限为 %o，应收紧为 600", info.Mode().Perm())
	}
}
