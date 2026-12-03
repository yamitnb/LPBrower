import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatProxyUrlLine, parseProxyLineInput } from "./parseProxyLine.ts";

describe("SOCKS5 and HTTP universal proxy line parser", () => {
  it("parses socks5://, socks5h://, socks:// and passwords containing @ or :", () => {
    for (const raw of [
      "socks5://alice:p@ss:w0rd@gate.example.com:1080",
      "socks5h://alice:p%40ss%3Aw0rd@gate.example.com:1080/",
      "SOCKS://alice:p@ss:w0rd@gate.example.com:1080 # US Residential",
    ]) {
      const parsed = parseProxyLineInput(raw, "http");
      assert.deepEqual(parsed, {
        kind: "socks5",
        host: "gate.example.com",
        port: "1080",
        username: "alice",
        password: "p@ss:w0rd",
      });
    }
  });

  it("parses host:port@user:pass, host:port:user:pass, and user:pass:host:port", () => {
    assert.deepEqual(parseProxyLineInput("103.10.20.30:1080@vipuser:8888", "socks5"), {
      kind: "socks5",
      host: "103.10.20.30",
      port: "1080",
      username: "vipuser",
      password: "8888",
    });

    assert.deepEqual(parseProxyLineInput("103.10.20.30:1080:alice:pw:part2", "socks5"), {
      kind: "socks5",
      host: "103.10.20.30",
      port: "1080",
      username: "alice",
      password: "pw:part2",
    });

    assert.deepEqual(parseProxyLineInput("alice:secret123:gate.example.com:9050", "socks5"), {
      kind: "socks5",
      host: "gate.example.com",
      port: "9050",
      username: "alice",
      password: "secret123",
    });
  });

  it("parses and formats IPv6 SOCKS5 endpoints cleanly", () => {
    const parsed = parseProxyLineInput("socks5://u:p@[2001:db8::1]:1080", "http");
    assert.deepEqual(parsed, {
      kind: "socks5",
      host: "2001:db8::1",
      port: "1080",
      username: "u",
      password: "p",
    });
    assert.equal(
      formatProxyUrlLine("socks5", "2001:db8::1", "1080", "u", "p"),
      "socks5://u:p@[2001:db8::1]:1080",
    );
  });
});
