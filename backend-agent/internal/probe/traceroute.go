package probe

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

type TraceHop struct {
	Hop       int      `json:"hop"`
	IP        string   `json:"ip"`
	Hostname  string   `json:"hostname"`
	RTTs      []string `json:"rtts"`
	AvgRTTMs  float64  `json:"avg_rtt_ms"`
	TimedOut  bool     `json:"timed_out"`
	IsPrivate bool     `json:"is_private"`
	Country   string   `json:"country"`
	City      string   `json:"city"`
	Lat       float64  `json:"lat"`
	Lon       float64  `json:"lon"`
	ASN       string   `json:"asn"`
	ISP       string   `json:"isp"`
}

type TraceResult struct {
	Target    string     `json:"target"`
	Origin    *TraceHop  `json:"origin,omitempty"`
	Hops      []TraceHop `json:"hops"`
	Timestamp string     `json:"timestamp"`
}

type ipApiBatchItem struct {
	Status  string  `json:"status"`
	Query   string  `json:"query"`
	Country string  `json:"country"`
	City    string  `json:"city"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
	AS      string  `json:"as"`
	ISP     string  `json:"isp"`
}

var (
	validTargetRegex = regexp.MustCompile(`^[a-zA-Z0-9.-]+$`)
	hopLineRegex     = regexp.MustCompile(`^\s*(\d+)\s+(.+)$`)
	rttRegex         = regexp.MustCompile(`(<\d+|\d+(?:\.\d+)?)\s*ms`)
	ipv4Regex        = regexp.MustCompile(`(\d{1,3}(?:\.\d{1,3}){3})`)

	originOnce   sync.Once
	cachedOrigin *TraceHop
)

func GetOriginNode() *TraceHop {
	originOnce.Do(func() {
		client := &http.Client{Timeout: 4 * time.Second}
		resp, err := client.Get("http://ip-api.com/json/?fields=status,query,country,city,lat,lon,as,isp")
		if err != nil {
			return
		}
		defer resp.Body.Close()

		var item ipApiBatchItem
		if err := json.NewDecoder(resp.Body).Decode(&item); err == nil && item.Status == "success" {
			cachedOrigin = &TraceHop{
				Hop:     0,
				IP:      item.Query,
				Country: item.Country,
				City:    item.City,
				Lat:     item.Lat,
				Lon:     item.Lon,
				ASN:     item.AS,
				ISP:     item.ISP,
			}
		}
	})
	return cachedOrigin
}

func RunTraceroute(rawTarget string) (*TraceResult, error) {
	target := SanitizeTarget(rawTarget)
	if !validTargetRegex.MatchString(target) {
		return nil, fmt.Errorf("objetivo inválido: %s", rawTarget)
	}

	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.Command("tracert", "-d", "-h", "20", "-w", "800", target)
	} else {
		cmd = exec.Command("traceroute", "-n", "-m", "20", "-w", "1", target)
	}

	out, err := cmd.Output()
	if err != nil && len(out) == 0 {
		return nil, fmt.Errorf("error ejecutando traceroute: %w", err)
	}

	hops := parseTraceOutput(string(out))

	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		enrichHopsWithGeo(hops)
	}()
	go func() {
		defer wg.Done()
		enrichHopsWithRDNS(hops)
	}()
	wg.Wait()

	return &TraceResult{
		Target:    target,
		Origin:    GetOriginNode(),
		Hops:      hops,
		Timestamp: time.Now().UTC().Format(time.RFC3339),
	}, nil
}

func parseTraceOutput(output string) []TraceHop {
	var hops []TraceHop
	lines := strings.Split(output, "\n")

	for _, line := range lines {
		line = strings.TrimSpace(line)
		match := hopLineRegex.FindStringSubmatch(line)
		if match == nil {
			continue
		}

		hopNum, _ := strconv.Atoi(match[1])
		rest := match[2]

		ipMatch := ipv4Regex.FindStringSubmatch(rest)
		if ipMatch == nil {
			hops = append(hops, TraceHop{
				Hop:      hopNum,
				IP:       "*",
				RTTs:     []string{"*", "*", "*"},
				AvgRTTMs: -1,
				TimedOut: true,
				Country:  "Sin respuesta",
			})
			continue
		}

		ip := ipMatch[1]
		rttMatches := rttRegex.FindAllStringSubmatch(rest, -1)

		var rtts []string
		var sum float64
		var count float64

		for _, m := range rttMatches {
			rtts = append(rtts, m[1]+" ms")
			cleanVal := strings.TrimPrefix(m[1], "<")
			if v, err := strconv.ParseFloat(cleanVal, 64); err == nil {
				sum += v
				count++
			}
		}

		avg := 0.0
		if count > 0 {
			avg = round2(sum / count)
		}

		isPriv := isPrivateOrCGNAT(ip)
		country := ""
		isp := ""
		if isPriv {
			country = "Red Local / ISP"
			isp = "Enrutamiento Interno (RFC1918 / CGNAT)"
		}

		hops = append(hops, TraceHop{
			Hop:       hopNum,
			IP:        ip,
			RTTs:      rtts,
			AvgRTTMs:  avg,
			TimedOut:  false,
			IsPrivate: isPriv,
			Country:   country,
			ISP:       isp,
		})
	}

	return hops
}

func enrichHopsWithRDNS(hops []TraceHop) {
	var wg sync.WaitGroup
	for i := range hops {
		if hops[i].TimedOut || hops[i].IP == "" {
			continue
		}
		wg.Add(1)
		go func(idx int, ip string) {
			defer wg.Done()
			ctx, cancel := context.WithTimeout(context.Background(), 1200*time.Millisecond)
			defer cancel()

			names, err := net.DefaultResolver.LookupAddr(ctx, ip)
			if err == nil && len(names) > 0 {
				hops[idx].Hostname = strings.TrimSuffix(names[0], ".")
			}
		}(i, hops[i].IP)
	}
	wg.Wait()
}

func enrichHopsWithGeo(hops []TraceHop) {
	var publicIPs []string
	seen := make(map[string]bool)

	for _, h := range hops {
		if !h.TimedOut && !h.IsPrivate && h.IP != "" && !seen[h.IP] {
			publicIPs = append(publicIPs, h.IP)
			seen[h.IP] = true
		}
	}

	if len(publicIPs) == 0 {
		return
	}

	payload, _ := json.Marshal(publicIPs)
	client := &http.Client{Timeout: 4 * time.Second}
	resp, err := client.Post(
		"http://ip-api.com/batch?fields=status,query,country,city,lat,lon,as,isp",
		"application/json",
		bytes.NewBuffer(payload),
	)
	if err != nil {
		return
	}
	defer resp.Body.Close()

	var results []ipApiBatchItem
	if err := json.NewDecoder(resp.Body).Decode(&results); err != nil {
		return
	}

	geoMap := make(map[string]ipApiBatchItem)
	for _, item := range results {
		if item.Status == "success" {
			geoMap[item.Query] = item
		}
	}

	for i := range hops {
		if info, ok := geoMap[hops[i].IP]; ok {
			hops[i].Country = info.Country
			hops[i].City = info.City
			hops[i].Lat = info.Lat
			hops[i].Lon = info.Lon
			hops[i].ASN = info.AS
			hops[i].ISP = info.ISP
		}
	}
}

func isPrivateOrCGNAT(ipStr string) bool {
	ip := net.ParseIP(ipStr)
	if ip == nil {
		return false
	}
	cidrs := []string{
		"10.0.0.0/8",
		"172.16.0.0/12",
		"192.168.0.0/16",
		"100.64.0.0/10",
		"127.0.0.0/8",
	}
	for _, cidr := range cidrs {
		_, block, _ := net.ParseCIDR(cidr)
		if block.Contains(ip) {
			return true
		}
	}
	return false
}
