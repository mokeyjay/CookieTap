package cookietap

import (
	_ "embed"
	"encoding/json"
)

//go:embed version.json
var versionJSON []byte

// Version 与扩展共用根目录的版本文件，编译后无需外部配置。
var Version = func() string {
	var release struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(versionJSON, &release); err != nil || release.Version == "" {
		panic("版本配置无效")
	}
	return release.Version
}()
