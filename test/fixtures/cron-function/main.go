// Fixture for test/integration/full.test.ts: the smallest function that
// can be published and scheduled as a cron job. As a job it reads the job
// info from stdin and exits 0; invoked over HTTP it answers 200 "ok".
//
// Rebuild from this directory:
//
//	GOOS=wasip1 GOARCH=wasm go build -trimpath -ldflags="-s -w" -o cron-function.wasm main.go
package main

import (
	"io"
	"os"
)

func main() {
	io.Copy(io.Discard, os.Stdin)
	os.Stdout.Write([]byte(`{"status":200,"headers":{"content-type":"text/plain"},"body":"ok"}`))
}
