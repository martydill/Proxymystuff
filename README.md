# Proxy My Stuff

A lightweight Go reverse proxy and traffic inspector. Point any client at it and inspect every request and response — headers, bodies, status codes and timings — in a live web UI with light and dark themes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img alt="Proxymystuff traffic inspector showing a list of proxied requests and the details of a POST request" src="docs/screenshot-light.png">
</picture>

## Running

```bash
go run .
```

Then open the UI at:

```
http://localhost:8080/ui/
```

### Configure the target

Pick one of the following options per request:

- **Header**: `X-Proxy-Target: https://example.com`
- **Query parameter**: `?target=https://example.com`
- **Path**: `/proxy/<url-encoded-target>`
- **Default target**: `go run . --default-target https://example.com`

Examples:

```bash
curl -H "X-Proxy-Target: https://httpbin.org" http://localhost:8080/anything
curl "http://localhost:8080/anything?target=https://httpbin.org"
curl "http://localhost:8080/proxy/https%3A%2F%2Fhttpbin.org%2Fanything"
```
