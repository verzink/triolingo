import { describe, expect, test } from "bun:test";
import { launchAgentPlist } from "./launch-agent";

const bun = "/opt/homebrew/bin/bun";
const logFile = "/Users/test/Library/Logs/Triolingo/server.log";

describe("launchAgentPlist", () => {
  test("runs the server with the repo's .env and keeps it alive", () => {
    const plist = launchAgentPlist({ bun, repo: "/Users/test/triolingo", logFile });

    expect(plist).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.triolingo.server</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/bun</string>
    <string>--env-file=/Users/test/triolingo/.env</string>
    <string>/Users/test/triolingo/apps/server/src/main.ts</string>
  </array>
  <key>WorkingDirectory</key>
  <string>/Users/test/triolingo/apps/server</string>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/Users/test/Library/Logs/Triolingo/server.log</string>
  <key>StandardErrorPath</key>
  <string>/Users/test/Library/Logs/Triolingo/server.log</string>
</dict>
</plist>
`);
  });

  test("escapes XML in the repo path", () => {
    const plist = launchAgentPlist({ bun, repo: `/Users/test/Tom & Jerry's "<work>"`, logFile });
    const repo = "/Users/test/Tom &amp; Jerry&apos;s &quot;&lt;work&gt;&quot;";

    expect(plist).toContain(`<string>--env-file=${repo}/.env</string>`);
    expect(plist).toContain(`<string>${repo}/apps/server/src/main.ts</string>`);
    expect(plist).toContain(`<string>${repo}/apps/server</string>`);
  });
});
