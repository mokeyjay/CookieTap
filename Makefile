.PHONY: test build browser docker start docs mcp mcp-browser mcp-smoke release

release:
	$(MAKE) build
	$(MAKE) mcp
	node scripts/checksums.mjs

mcp-smoke: release
	node tests/mcp-smoke.mjs

mcp:
	node scripts/build-mcp.mjs

mcp-browser: mcp
	cd extension && npm run build
	node tests/mcp-browser.mjs

start:
	./start.sh

docs:
	node scripts/verify-docs.mjs

test:
	node --test tests/release-version.test.mjs
	go test -race ./...
	go vet ./...
	cd extension && npm test && npx tsc --noEmit
	node scripts/verify-docs.mjs

build:
	bash scripts/build.sh

browser:
	go build -o dist/cookietap ./cmd/cookietap
	cd extension && npm run build
	node tests/browser.mjs

docker:
	docker build -t cookietap:local .
