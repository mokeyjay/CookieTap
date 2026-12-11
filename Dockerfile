# syntax=docker/dockerfile:1
FROM golang:1.27.5-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY version.go version.json ./
ARG TARGETOS=linux
ARG TARGETARCH
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/cookietap ./cmd/cookietap \
    && mkdir -p /data && chown 65532:65532 /data

FROM scratch
COPY --from=build /out/cookietap /cookietap
COPY --from=build --chown=65532:65532 /data /data
COPY docs/third-party-server.txt /THIRD_PARTY_NOTICES.txt
COPY LICENSE /LICENSE
USER 65532:65532
ENV TAP_LISTEN=0.0.0.0:8787
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD ["/cookietap", "healthcheck"]
ENTRYPOINT ["/cookietap"]
