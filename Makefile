# =============================================================================
# 墨帖 motie — 自动化构建 & 发版
# =============================================================================

.PHONY: all help check-env \
        build build-frontend build-frontend-force test test-backend test-frontend \
        lint fmt fmt-check generate check-contract package-contract \
        run dist clean version ci release release-commit release-check \
        gen-assets gen-resources gen-windows-resources gen-linux-icons swift-ui \
        package app app-macos app-windows app-linux \
        native-linux native-windows \
        goreleaser goreleaser-snapshot

BINARY_NAME := motie
BIN_DIR     := bin
DIST_DIR    := dist-desktop
VERSION     ?= $(shell (cat VERSION 2>/dev/null || git describe --tags --abbrev=0 2>/dev/null || echo "0.0.1") | tr -d '\r\n ' | sed 's/^v//')
GIT_COMMIT  ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo "dev")
BUILD_DATE  ?= $(shell date -u +%Y-%m-%dT%H:%M:%SZ)
# main.* 与 internal/version.* 双包同注入，保证启动日志 / REST 元信息 / updater 口径一致
# 版本注入键集合单一真相源为 internal/buildinfo.XKeys；由 cmd/buildldflags 统一生成，
# Makefile、cmd/packager 与打包脚本共用，杜绝多处手工拼装漂移。
LDFLAGS      := $(shell go run ./cmd/buildldflags -version "$(VERSION)" -commit "$(GIT_COMMIT)" -date "$(BUILD_DATE)")

BLUE    := \033[0;34m
GREEN   := \033[0;32m
YELLOW  := \033[0;33m
RED     := \033[0;31m
CYAN    := \033[0;36m
RESET   := \033[0m

# -----------------------------------------------------------------------------
# 环境检查（与 go.mod / 构建工具链对齐）
# -----------------------------------------------------------------------------

check-env:
	@command -v go >/dev/null 2>&1 || (echo "$(RED)[ERROR]$(RESET) 未检测到 Go 编译器（要求 >= 1.27，与 go.mod 同步）"; exit 1)
	@GO_MINOR=$$(go version | sed 's/go version go//' | cut -d. -f2); \
	if [ "$$GO_MINOR" -lt 27 ]; then \
		echo "$(RED)[ERROR]$(RESET) 当前 Go 版本 ($$(go version)) 过低，要求 >= 1.27（与 go.mod 同步）"; exit 1; \
	fi
	@command -v node >/dev/null 2>&1 || (echo "$(RED)[ERROR]$(RESET) 未检测到 Node.js"; exit 1)
	@command -v npm >/dev/null 2>&1 || (echo "$(RED)[ERROR]$(RESET) 未检测到 npm"; exit 1)
	@echo "$(GREEN)[OK]$(RESET) 开发环境就绪: Go $$(go version | awk '{print $$3}'), Node $$(node -v), npm $$(npm --version)"

all: build

help:
	@echo ""
	@echo "$(CYAN)=================== 墨帖 motie — 可用命令 ===================$(RESET)"
	@echo ""
	@echo "  $(GREEN)[开发]$(RESET)"
	@echo "    make build            构建二进制到 bin/（前端变动自动重新打包）"
	@echo "    make build-frontend   仅构建前端静态产物"
	@echo "    make build-frontend-force  清空后全新全量编译（打包前防陈旧 embed）"
	@echo "    make run              构建并启动桌面应用"
	@echo ""
	@echo "    make check-env        检查开发环境（Go / Node / npm）"
	@echo "  $(GREEN)[质量]$(RESET)"
	@echo "    make test             全量测试（Go -race + 前端 vitest）"
	@echo "    make test-backend     仅 Go 测试"
	@echo "    make test-frontend    仅前端测试"
	@echo "    make lint             Go 静态检查（go vet）"
	@echo "    make fmt              格式化 Go 代码（gofmt -l -w）"
	@echo "    make fmt-check        只读格式检查（CI 用，未通过则报错）"
	@echo "    make generate         生成前后端契约（typegen）"
	@echo "    make check-contract   只读校验契约无漂移（对提交态，先于 generate 跑才有意义）"
	@echo "    make package-contract 打包前置契约：check-contract 通过后 generate（防自证）"
	@echo ""
	@echo "  $(GREEN)[打包发版]$(RESET)"
	@echo "    make gen-assets       仅生成品牌资产（appicon.png / app.ico / app.manifest）"
	@echo "    make gen-resources    生成全部打包资源（品牌资产 / Windows syso / Linux 图标）"
	@echo "    make native-linux     构建 Linux 原生壳 build/motie-shell（需目标机 GTK3 + WebKit2GTK）"
	@echo "    make native-windows   构建 Windows 原生壳 build/motie-shell.exe（需目标机 .NET 8 SDK）"
	@echo "    make app              生成本机调试 .app（dist-desktop/Motie.app，跳过 DMG/公证）"
	@echo "    make app-macos        打包 macOS（Motie.app zip + dmg，分架构）"
	@echo "    make app-windows      打包 Windows（GUI exe + 便携 zip + NSIS 安装器）"
	@echo "    make app-linux        打包 Linux 二进制（amd64/arm64；Linux 宿主附 AppImage）"
	@echo "    make package          本机可打包的全部目标（macOS 本机 + Windows + Linux）"
	@echo "    make goreleaser-snapshot  快照打包（不发布，产物 .goreleaser-dist/）"
	@echo "    make goreleaser       正式发版（需已打 tag）"
	@echo "    make release          发版向导（默认 dry-run；真实发布: make release ARGS=--commit）"
	@echo "    make release-commit   同 release 但默认带 --commit（写盘 / 提交 / 打 tag 前仍需确认）"
	@echo ""
	@echo "  $(GREEN)[其他]$(RESET)"
	@echo "    make dist             交叉编译三平台二进制到 $(DIST_DIR)/"
	@echo "    make version          显示当前版本号"
	@echo "    make ci               发版前完整检查（fmt + lint + contract + test + build）"
	@echo "    make release-check    ci + goreleaser-snapshot"
	@echo "    make clean            清理全部构建产物"
	@echo ""

# -----------------------------------------------------------------------------
# 构建
# -----------------------------------------------------------------------------

build: check-env build-frontend
	@mkdir -p $(BIN_DIR)
	@tmp_bin=$$(mktemp "/tmp/motie_bin.XXXXXX"); \
	go build -ldflags="$(LDFLAGS)" -o $$tmp_bin .; \
	if [ "$$(uname -s)" = "Darwin" ]; then \
		codesign --force --options runtime --sign - $$tmp_bin 2>/dev/null || true; \
	fi; \
	mv -f $$tmp_bin $(BIN_DIR)/$(BINARY_NAME)
	@echo "$(GREEN)[OK]$(RESET) 构建完成: ./$(BIN_DIR)/$(BINARY_NAME)"

# 前置 gen-assets：tools/build.js 需复制 build/appicon.png → dist/icon.png，
# 而该图由脚本生成且 build/ 不入库（本地残留会掩盖缺失，干净环境必须先生成）。
# 前置 generate：dist 内嵌 web/src/generated/*（samples.json 参与运行时默认值），
# 必须由当前 Go 源码生成后再打包，否则分发包会静默内嵌陈旧契约产物；
# 同时消除 make -j 下「vite 读 generated」与「typegen 写 generated」的竞态。
build-frontend: gen-assets generate
	@echo "$(BLUE)[INFO]$(RESET) 编译前端静态产物 (离线 vendor 模式)..."
	@if [ ! -d node_modules ]; then \
		echo "   $(BLUE)[INFO]$(RESET) 安装前端依赖 (npm install)..."; \
		npm install; \
	fi
	@if [ ! -s web/vendor/hanzi-writer.min.js ] || [ ! -s web/vendor/pinyin-pro.esm.js ]; then \
		echo "   $(BLUE)[INFO]$(RESET) 下载本地 vendor 资源 (npm run vendor)..."; \
		npm run vendor; \
	fi
	@npm run build -- --vendor
	@test -s dist/index.html || (echo "$(RED)[ERROR]$(RESET) 前端产物 dist/index.html 缺失！"; exit 1)
	@test -s lite/index.html || (echo "$(RED)[ERROR]$(RESET) lite 产物 lite/index.html 缺失！"; exit 1)
	@test -s dist/vendor/hanzi-writer.min.js || (echo "$(RED)[ERROR]$(RESET) 离线资源 dist/vendor/ 缺失！"; exit 1)

# 全新全量编译：先清空 embed 产物再重建，杜绝旧 chunk / 旧 vendor 混入分发包
build-frontend-force:
	@echo "$(BLUE)[INFO]$(RESET) 清空前端产物后全新构建..."
	@rm -rf dist lite
	@$(MAKE) --no-print-directory build-frontend

run: build
	@MOTIE_NO_WINDOW=$${MOTIE_NO_WINDOW:-} ./$(BIN_DIR)/$(BINARY_NAME)

# -----------------------------------------------------------------------------
# 质量
# -----------------------------------------------------------------------------

test: test-backend test-frontend

test-backend:
	@echo "$(BLUE)[INFO]$(RESET) Go 全量测试（-race）..."
	@go test -race ./...

test-frontend: build-frontend
	@echo "$(BLUE)[INFO]$(RESET) 前端测试（node 脚本 + vitest）..."
	@npm test

# macOS 壳「关窗过度释放」回归守护：仅本机 macOS 可跑（依赖 swiftc/AppKit），
# 不挂进 ci。用法：make shell-crash-regression [ROUNDS=40]
shell-crash-regression:
	@echo "$(BLUE)[INFO]$(RESET) macOS 壳关窗回归守护..."
	@scripts/macos-shell-crash-regression.sh "$(ROUNDS:-40)"

lint:
	@echo "$(BLUE)[INFO]$(RESET) go vet ./...（另含三平台交叉 vet）..."
	@go vet ./...
	@CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go vet ./...
	@CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go vet ./...

fmt:
	@gofmt -l -w .

# 只读格式检查（CI 用）：列出的文件需先 gofmt
fmt-check:
	@out=$$(gofmt -l .); if [ -n "$$out" ]; then echo "$(RED)[ERROR]$(RESET) 以下文件未按 gofmt 格式化："; echo "$$out"; exit 1; fi

generate:
	@go run ./cmd/typegen

check-contract:
	@go run ./cmd/typegen -check

# 打包前置契约（对齐 slidev 的 package-contract）：**先只读校验提交态，再重新生成类型镜像**。
# 顺序不可颠倒：typegen 非 -check 分支会先写盘，若 generate 在前，check 只是把刚写的内容
# 读回来比对（恒通过），闸形同虚设；且 app-* 的 build-frontend-force 已内置 generate，
# 若这里先 generate，check 同样失效。check 在前时提交态漂移会立即中止打包。
package-contract: check-contract generate

# -----------------------------------------------------------------------------
# 打包资源
# -----------------------------------------------------------------------------

gen-assets:
	@echo "$(BLUE)[INFO]$(RESET) 代码化生成品牌资产 (appicon.png, app.ico, app.manifest)..."
	@go run ./scripts/gen-assets.go

gen-windows-resources:
	@./scripts/gen-windows-resources.sh

gen-linux-icons:
	@./scripts/gen-linux-icons.sh

gen-resources: gen-assets gen-windows-resources gen-linux-icons

swift-ui:
	@command -v swiftc >/dev/null 2>&1 || (echo "$(RED)[ERROR]$(RESET) 未检测到 swiftc（仅 macOS 可用）"; exit 1)
	@mkdir -p build/swift-ui
	@swiftc -O -o build/swift-ui/motie-shell native_macos/main.swift
	@echo "$(GREEN)[OK]$(RESET) 原生窗口启动器: build/swift-ui/motie-shell"

# Linux / Windows 原生壳需在对应平台构建（本机 macOS 无法编译）：
# 产物与内核同目录，内核按 <exeDir>/motie-shell(.exe) 自动拉起。详见 doc/native-shells.md
native-linux:
	@native_linux/build-linux-shell.sh

native-windows:
	@powershell -ExecutionPolicy Bypass -File native_windows/build-windows-shell.ps1

# -----------------------------------------------------------------------------
# 打包发版
# -----------------------------------------------------------------------------

# 打包主干由 cmd/packager 承载（版本注入键集合见 internal/buildinfo）；
# 前置 build-frontend-force 全新全量编译后再复用，保证 embed 与分发包同源。
# package-contract 必须排在 build-frontend-force 之前：前者含只读 check（提交态漂移即中止），
# 后者内置 generate 刷新产物并全量重建 dist——反过来会让 check 退化为自证。
package: check-env package-contract build-frontend-force gen-assets
	@go run ./cmd/packager --target=all --skip-frontend

app-macos: check-env package-contract build-frontend-force gen-assets
	@go run ./cmd/packager --target=macos --skip-frontend

app-windows: check-env package-contract build-frontend-force gen-assets
	@go run ./cmd/packager --target=windows --skip-frontend

app-linux: check-env package-contract build-frontend-force gen-resources
	@go run ./cmd/packager --target=linux --skip-frontend

# 本机调试 .app：跳过 DMG / zip / 公证，直接产出 dist-desktop/Motie.app
app: check-env package-contract build-frontend gen-assets
	@go run ./cmd/packager --target=macos --debug --skip-frontend

# 只需前置 generate：.goreleaser.yaml before hooks 会自行 npm run build -- --vendor
# （CI release 不走本 Makefile，完全依赖 hooks），此处再 build-frontend 属重复构建。
goreleaser-snapshot: check-env generate
	@command -v goreleaser >/dev/null 2>&1 || (echo "$(RED)[ERROR]$(RESET) 未检测到 goreleaser: https://goreleaser.com/install/"; exit 1)
	@goreleaser release --clean --snapshot
	@rm -f motie_windows_*.syso
	@echo "$(GREEN)[OK]$(RESET) 快照构建完成，产物位于 .goreleaser-dist/"

# 发版向导：默认只推导版本 / 校验 / 打印待执行命令；ARGS="--commit" 才写盘并提交
release:
	@bash scripts/release.sh $(ARGS)

# release 的显式提交入口：写 VERSION / package.json、提交并打 tag 前仍需在向导中确认
release-commit:
	@bash scripts/release.sh --commit

goreleaser: check-env generate
	@command -v goreleaser >/dev/null 2>&1 || (echo "$(RED)[ERROR]$(RESET) 未检测到 goreleaser: https://goreleaser.com/install/"; exit 1)
	@goreleaser release --clean
	@rm -f motie_windows_*.syso

# -----------------------------------------------------------------------------
# 交叉编译（快速验证）
# -----------------------------------------------------------------------------

dist: check-env build-frontend gen-resources
	@mkdir -p $(DIST_DIR)
	@rm -f $(DIST_DIR)/motie-*
	@CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -ldflags="$(LDFLAGS) -H=windowsgui" -o $(DIST_DIR)/motie-$(VERSION)-windows-amd64.exe .
	@rm -f motie_windows_*.syso
	@CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="$(LDFLAGS)" -o $(DIST_DIR)/motie-$(VERSION)-linux-amd64 .
	@CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -ldflags="$(LDFLAGS)" -o $(DIST_DIR)/motie-$(VERSION)-linux-arm64 .
	@if [ "$$(uname -s)" = "Darwin" ]; then \
		CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -ldflags="$(LDFLAGS)" -o $(DIST_DIR)/motie-$(VERSION)-darwin-arm64 .; \
		codesign --force --options runtime --sign - $(DIST_DIR)/motie-$(VERSION)-darwin-arm64 2>/dev/null || true; \
	fi
	@echo "$(GREEN)[OK]$(RESET) $(DIST_DIR)/ 交叉编译完成（正式版请用 make app-macos / app-windows / app-linux）"

# -----------------------------------------------------------------------------
# 汇总检查
# -----------------------------------------------------------------------------

version:
	@echo "$(VERSION)"

ci: fmt-check lint check-contract test-backend test-frontend build

release-check: ci goreleaser-snapshot

# -----------------------------------------------------------------------------
# 清理
# -----------------------------------------------------------------------------

clean:
	@rm -rf $(BIN_DIR) $(DIST_DIR) build .goreleaser-dist
	@rm -f motie_windows_*.syso
	@echo "$(GREEN)[OK]$(RESET) 构建产物已清理"
