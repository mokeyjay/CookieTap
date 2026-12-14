package audit

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

type Log struct {
	ID              int64    `json:"id"`
	Timestamp       int64    `json:"timestamp"`
	BrowserID       string   `json:"browserId,omitempty"`
	BrowserAlias    string   `json:"browserAlias,omitempty"`
	KeyHash         string   `json:"keyHash,omitempty"`
	KeyName         string   `json:"keyName,omitempty"`
	MatchedPolicies []string `json:"matchedPolicies"`
	ReturnedCookies []string `json:"returnedCookies"`
	CallerIP        string   `json:"callerIp"`
	UserAgent       string   `json:"userAgent"`
	Status          string   `json:"status"`
	LatencyMS       int64    `json:"latencyMs"`
	Operation       string   `json:"operation,omitempty"`
}
type Query struct {
	BrowserID     string
	KeyHashes     []string
	KeyName       string
	Status        string
	From, To      int64
	Limit, Offset int
}
type Page struct {
	Total int   `json:"total"`
	Logs  []Log `json:"logs"`
}
type Store struct {
	mu   sync.Mutex
	db   *sql.DB
	rows []Log
	next int64
}

func Open(path string) (*Store, error) {
	s := &Store{rows: make([]Log, 0, 2000)}
	if path == "" {
		return s, nil
	}
	if err := restrictFile(path); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, browser_id TEXT NOT NULL, timestamp INTEGER NOT NULL, key_hash TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS audit_browser_time ON audit(browser_id,timestamp DESC);`)
	if err != nil {
		db.Close()
		return nil, err
	}
	s.db = db
	return s, nil
}

// restrictFile 让审计库仅所有者可读写。SQLite 的 -wal / -shm 文件沿用主库权限，
// 因此只需在打开前创建或收紧主库文件；已有文件收紧失败（如非所有者）时不阻止启动。
func restrictFile(path string) error {
	file, err := os.OpenFile(path, os.O_RDWR|os.O_CREATE|os.O_EXCL, 0o600)
	if err == nil {
		return file.Close()
	}
	if !errors.Is(err, fs.ErrExist) {
		return err
	}
	info, err := os.Stat(path)
	if err != nil {
		return err
	}
	if info.Mode().IsRegular() && info.Mode().Perm()&0o077 != 0 {
		_ = os.Chmod(path, info.Mode().Perm()&0o700)
	}
	return nil
}
func (s *Store) Close() error {
	if s.db != nil {
		return s.db.Close()
	}
	return nil
}
func (s *Store) Add(row Log) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if row.Timestamp == 0 {
		row.Timestamp = time.Now().UnixMilli()
	}
	if row.MatchedPolicies == nil {
		row.MatchedPolicies = []string{}
	}
	if row.ReturnedCookies == nil {
		row.ReturnedCookies = []string{}
	}
	if s.db != nil {
		data, err := json.Marshal(row)
		if err != nil {
			return err
		}
		_, err = s.db.Exec("INSERT INTO audit(browser_id,timestamp,key_hash,status,data) VALUES(?,?,?,?,?)", row.BrowserID, row.Timestamp, row.KeyHash, row.Status, string(data))
		return err
	}
	s.next++
	row.ID = s.next
	if len(s.rows) == 2000 {
		copy(s.rows, s.rows[1:])
		s.rows[len(s.rows)-1] = row
	} else {
		s.rows = append(s.rows, row)
	}
	return nil
}
func (s *Store) Query(q Query) (Page, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	page := Page{Logs: []Log{}}
	if q.Limit <= 0 || q.Limit > 200 {
		q.Limit = 50
	}
	if q.Offset < 0 {
		q.Offset = 0
	}
	accept := func(row Log) bool {
		if row.BrowserID != q.BrowserID || q.KeyName != "" && !strings.Contains(row.KeyName, q.KeyName) || q.Status != "" && row.Status != q.Status || q.From > 0 && row.Timestamp < q.From || q.To > 0 && row.Timestamp >= q.To {
			return false
		}
		if len(q.KeyHashes) > 0 {
			for _, key := range q.KeyHashes {
				if key == row.KeyHash {
					return true
				}
			}
			return false
		}
		return true
	}
	collect := func(row Log) {
		if !accept(row) {
			return
		}
		if page.Total >= q.Offset && len(page.Logs) < q.Limit {
			page.Logs = append(page.Logs, row)
		}
		page.Total++
	}
	if s.db == nil {
		for i := len(s.rows) - 1; i >= 0; i-- {
			collect(s.rows[i])
		}
		return page, nil
	}
	// 先按浏览器与时间筛选，历史查询不依赖当前 Key 是否存在。
	rows, err := s.db.Query("SELECT id,data FROM audit WHERE browser_id=? AND (?=0 OR timestamp>=?) AND (?=0 OR timestamp<?) ORDER BY timestamp DESC,id DESC", q.BrowserID, q.From, q.From, q.To, q.To)
	if err != nil {
		return page, err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var data string
		if err = rows.Scan(&id, &data); err != nil {
			return page, err
		}
		var row Log
		if err = json.Unmarshal([]byte(data), &row); err != nil {
			return page, err
		}
		row.ID = id
		collect(row)
	}
	return page, rows.Err()
}
