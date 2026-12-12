# Content notes: "What happens when you type a URL" track

## Uncertain items (mirrors each concept's `uncertain` array)

### ip-address
- NAT is described in simplified form. Carrier-grade NAT (100.64.0.0/10) and IPv6 networks that need no NAT also exist.
- "Identifies a device" is a simplification: strictly, an address belongs to a network interface, and one device can have several addresses.
- Routers usually send an ICMP "Time Exceeded" message when they drop a packet whose TTL ran out (traceroute relies on this). That detail is left out of the answer.

### dns
- Cache layers differ by OS and browser. Some browsers run their own resolver or use DNS over HTTPS, and the hosts file is checked at different points on different systems.
- People often say there are "13 root servers". There are 13 root server identities (a to m), each served by many anycast instances worldwide.
- DNS over UDP: RFC 1035 sets a 512-byte UDP limit, but EDNS(0) (RFC 6891) lets bigger UDP responses through. DNS over TLS/HTTPS/QUIC use other ports and transports.
- A resolver may cap or shorten TTLs, so "cached for exactly the TTL" is a simplification.

### ports
- The ephemeral port range depends on the OS. Linux often defaults to 32768-60999, which differs from IANA's suggested 49152-65535.
- Standard ports are conventions. A server can run HTTPS on any port (for example 8443) if the URL includes it.
- HTTP/3 also uses port 443, but over UDP, so "443" alone does not tell you TCP or UDP.

### tcp-udp
- TCP Fast Open (RFC 7413) can send data in the SYN, which skips the handshake round trip on repeat connections. It is rarely deployed for web traffic.
- DNS can also run over TCP, and video streaming such as YouTube or Netflix often uses TCP or QUIC rather than raw UDP. The "UDP for streaming" rule of thumb is a simplification.
- Congestion control algorithms (Reno, CUBIC, BBR) vary by OS and configuration.

### tls
- Round trips depend on the version: TLS 1.3 needs 1 RTT, TLS 1.2 needs 2, and a TLS 1.3 HelloRetryRequest (the client guessed the wrong key group) adds one more. Resumption can be 1-RTT or 0-RTT.
- An eavesdropper can usually see the server name in plain text through SNI unless Encrypted Client Hello (ECH) is used, plus the server IP and DNS queries unless DNS is encrypted. The mcq leaves these out on purpose.
- The ALPN and SNI details in the curl example were not checked against an RFC in this pass. curl -v output also changes between versions, so the snippet is illustrative.
- The TLS 1.3 handshake steps are simplified. EncryptedExtensions and CertificateVerify messages are left out.

### http
- HTTP/2 and HTTP/3 have no Host header. They use the :authority pseudo-header instead, so the Host rule is specific to HTTP/1.1.
- MDN's HTTP overview still calls QUIC an experiment. That text is out of date: QUIC is RFC 9000 and HTTP/3 is RFC 9114.
- HTTP/2 removed HTTP-level head-of-line blocking but not TCP-level blocking. HTTP/3 over QUIC removes the TCP-level kind too (RFC 9114 section 1.1).

### url-full-flow
- Real browsers overlap and skip steps: they reuse open connections, pre-resolve DNS, preconnect, and may serve the page from cache or a service worker. The order question shows a cold first visit.
- Happy Eyeballs (RFC 8305): when a name has both IPv6 and IPv4 addresses, clients race connection attempts (a 250 ms stagger is recommended) instead of trying one at a time. Implementations vary.
- Without HSTS, typing a bare example.com may start on http:// and get redirected to https://, which costs an extra request. Some browsers now try HTTPS first by default; this depends on the browser and version.
- HTTP/3 discovery also happens through DNS HTTPS/SVCB records (RFC 9460), not only Alt-Svc. Which method a browser uses depends on the browser.
- The curl timings are made-up example numbers, chosen to be plausible.
- Rendering is heavily simplified. The alex/what-happens-when repo covers parsing, layout, painting and GPU compositing in more depth.

## Verification status

Checked by fetching the primary source (WebFetch) on 2026-12-12:
- RFC 9293 (TCP): 3-way handshake, why it exists, reliable in-order byte stream.
- RFC 768 (UDP): delivery and duplicate protection not guaranteed.
- RFC 8446 (TLS 1.3): 1-RTT handshake, 0-RTT weaker guarantees and replay, the three properties, data length not hidden.
- RFC 9000 (QUIC): carried in UDP, integrates TLS, streams, 0-RTT.
- RFC 9114 (HTTP/3): Alt-Svc "h3" discovery, TCP fallback when UDP is blocked, head-of-line blocking.
- RFC 9112 (HTTP/1.1): Host MUST be sent, 400 if missing, request-line grammar, persistent connections by default.
- RFC 1035 (DNS): UDP/TCP port 53, 512-byte UDP limit, TC bit, TTL meaning.
- RFC 8200 (IPv6): 32 to 128 bits, Hop Limit decrement.
- RFC 1918: the three private blocks.
- RFC 8305 (Happy Eyeballs v2): 250 ms connection attempt delay, 50 ms resolution delay.
- IANA port registry: 0-1023 / 1024-49151 / 49152-65535.
- MDN How browsers work: "TLS 1.3 one round trip ... TLS 1.2 two"; "two round trips (TLS 1.3) or three (TLS 1.2)" for TCP plus TLS.
- MDN What is a URL: URL parts, default ports 80/443, fragment never sent to the server.
- MDN HTTP overview: stateless plus cookies, message format, HTTP/2 framing and multiplexing, status classes.
- MDN HSTS: http to https upgrade, preload list, first-visit weakness.
- MDN IP Address glossary: definition, IPv4 32-bit.
- alex/what-happens-when (CC0): overall step sequence.
- curl man page (local `man curl`): time_* write-out values are measured from the start, so they are cumulative.

Verified only through search-result excerpts. Cloudflare Learning Center pages return HTTP 403 to WebFetch, and direct curl was not permitted:
- Cloudflare "What is DNS?": the 8-step uncached lookup, browser/OS stub resolver/recursive resolver cache layers, 13 root server identities.
- Cloudflare "What happens in a TLS handshake?": the TLS 1.3 handshake flow, plus the Cloudflare blog for 1 RTT vs 2 RTT and HelloRetryRequest.
- Cloudflare "What is a computer port?": port 80/443, layer 4 concept, 16-bit / 65,000+ ports.
Re-check these pages in a browser before publishing.

## Claims not directly verified from a fetched source (stated from general knowledge, kept cautious)

- NAT behaviour of home routers (ip-address kp-ip-nat). No NAT RFC (e.g. RFC 3022) was fetched.
- IPv6 notation example "2001:db8::1" and IPv4 "about 4.3 billion": standard facts, not quoted from a fetched page.
- ICMP Time Exceeded on TTL expiry (in uncertain only).
- Ephemeral source ports and the 4-tuple connection identity (ports kp-port-ephemeral, kp-port-socket). Standard TCP behaviour, but the exact RFC section was not fetched.
- SSH on port 22 (ports kp-port-wellknown). In the IANA registry, but that specific row was not read.
- SNI, ALPN and ECH details (tls question 6 and uncertain).
- Linux default ephemeral range 32768-60999 (uncertain).
- TCP Fast Open (RFC 7413), EDNS(0) (RFC 6891), DNS HTTPS/SVCB records (RFC 9460), HTTP/2 and HTTP/3 :authority pseudo-header: mentioned only in uncertain notes.
- Browsers trying HTTPS first by default (url-full-flow uncertain): this varies by browser and version.

## Illustrative data

All IPs use documentation ranges (192.0.2.0/24) or RFC 1918 private ranges. The dig, ss, curl -v and curl -w outputs are hand-written and trimmed, not captured, and exact formatting varies by tool version.
