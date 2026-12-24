package restapi

import (
	"net/http"
	"net/netip"
	"slices"
	"strings"
)

const ipv6ClientBits = 64

func clientAddress(r *http.Request, trustedProxies []netip.Prefix) string {
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	address := peer.Addr().Unmap()
	trusted := slices.ContainsFunc(trustedProxies, func(proxy netip.Prefix) bool {
		return proxy.Contains(address)
	})
	if forwarded, ok := lastForwardedFor(r); trusted && ok {
		address = forwarded
	}
	if address.Is6() {
		return netip.PrefixFrom(address.WithZone(""), ipv6ClientBits).Masked().String()
	}
	return address.String()
}

func lastForwardedFor(r *http.Request) (netip.Addr, bool) {
	values := r.Header.Values("X-Forwarded-For")
	if len(values) == 0 {
		return netip.Addr{}, false
	}
	last := values[len(values)-1]
	last = last[strings.LastIndex(last, ",")+1:]
	address, err := netip.ParseAddr(strings.TrimSpace(last))
	return address.Unmap(), err == nil
}
